// Deploy everything to AWS (safe to run again: it creates what's missing and updates the rest).
//   node backend/deploy.mjs              backend only (DynamoDB, IAM, Lambda, Step Functions, API URL)
//   node backend/deploy.mjs --frontend   backend + build the website and publish it on AWS Amplify
// Uses the AWS credentials from `aws configure` (or AWS_PROFILE).
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import AdmZip from 'adm-zip'
import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts'
import { IAMClient, GetRoleCommand, CreateRoleCommand, AttachRolePolicyCommand, PutRolePolicyCommand } from '@aws-sdk/client-iam'
import { DynamoDBClient, DescribeTableCommand, CreateTableCommand, waitUntilTableExists } from '@aws-sdk/client-dynamodb'
import {
  LambdaClient, GetFunctionCommand, CreateFunctionCommand, UpdateFunctionCodeCommand,
  UpdateFunctionConfigurationCommand, GetFunctionUrlConfigCommand, CreateFunctionUrlConfigCommand,
  UpdateFunctionUrlConfigCommand, AddPermissionCommand, waitUntilFunctionActiveV2, waitUntilFunctionUpdatedV2,
} from '@aws-sdk/client-lambda'
import { SFNClient, ListStateMachinesCommand, CreateStateMachineCommand, UpdateStateMachineCommand } from '@aws-sdk/client-sfn'
import {
  AmplifyClient, ListAppsCommand, CreateAppCommand, GetBranchCommand, CreateBranchCommand,
  CreateDeploymentCommand, StartDeploymentCommand, GetJobCommand,
} from '@aws-sdk/client-amplify'

const REGION = process.env.AWS_REGION || 'us-east-1'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NAMES = {
  table: 'shaadi-plans',
  lambdaRole: 'shaadi-lambda-role',
  sfnRole: 'shaadi-sfn-role',
  stateMachine: 'shaadi-seating',
  app: 'shaadi-seating-solver',
}
const FUNCTIONS = [
  { name: 'shaadi-validate', handler: 'backend/handlers.validate', memory: 512, timeout: 30 },
  { name: 'shaadi-solve', handler: 'backend/handlers.solve', memory: 1769, timeout: 60 }, // 1769 MB = one full vCPU
  { name: 'shaadi-pick', handler: 'backend/handlers.pick', memory: 1024, timeout: 30 },
  { name: 'shaadi-api', handler: 'backend/handlers.api', memory: 256, timeout: 300 },
]

const cfg = { region: REGION }
const sts = new STSClient(cfg), iam = new IAMClient(cfg), ddb = new DynamoDBClient(cfg)
const lambda = new LambdaClient(cfg), sfn = new SFNClient(cfg), amplify = new AmplifyClient(cfg)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const step = (msg) => console.log(`\n▶ ${msg}`)
const notFound = (e) => ['ResourceNotFoundException', 'NoSuchEntityException', 'NotFoundException'].includes(e.name)

async function ensureRole(name, service, managedPolicies, inlinePolicy) {
  let arn
  try {
    arn = (await iam.send(new GetRoleCommand({ RoleName: name }))).Role.Arn
  } catch (e) {
    if (!notFound(e)) throw e
    arn = (await iam.send(new CreateRoleCommand({
      RoleName: name,
      AssumeRolePolicyDocument: JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { Service: service }, Action: 'sts:AssumeRole' }] }),
    }))).Role.Arn
    console.log(`  created role ${name}`)
    await sleep(10000) // new roles take a few seconds before Lambda/Step Functions can use them
  }
  for (const p of managedPolicies) await iam.send(new AttachRolePolicyCommand({ RoleName: name, PolicyArn: p }))
  await iam.send(new PutRolePolicyCommand({ RoleName: name, PolicyName: `${name}-inline`, PolicyDocument: JSON.stringify(inlinePolicy) }))
  return arn
}

function buildZip() {
  const zip = new AdmZip()
  for (const f of fs.readdirSync(path.join(ROOT, 'solver'))) {
    if (f.endsWith('.js') || f === 'package.json') zip.addLocalFile(path.join(ROOT, 'solver', f), 'solver')
  }
  for (const f of ['handlers.mjs', 'steps.mjs']) zip.addLocalFile(path.join(ROOT, 'backend', f), 'backend')
  return zip.toBuffer()
}

async function ensureFunction(fn, roleArn, code, env) {
  const base = {
    FunctionName: fn.name, Role: roleArn, Handler: fn.handler, Runtime: 'nodejs22.x',
    MemorySize: fn.memory, Timeout: fn.timeout, Architectures: ['arm64'],
    Environment: { Variables: env },
  }
  try {
    await lambda.send(new GetFunctionCommand({ FunctionName: fn.name }))
    await lambda.send(new UpdateFunctionCodeCommand({ FunctionName: fn.name, ZipFile: code, Architectures: ['arm64'] }))
    await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: fn.name })
    const { Architectures, ...config } = base // architecture can only be set with the code
    await lambda.send(new UpdateFunctionConfigurationCommand(config))
    await waitUntilFunctionUpdatedV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: fn.name })
    console.log(`  updated ${fn.name}`)
  } catch (e) {
    if (!notFound(e)) throw e
    for (let i = 0; ; i++) {
      try {
        await lambda.send(new CreateFunctionCommand({ ...base, Code: { ZipFile: code } }))
        break
      } catch (err) {
        // A brand-new role can take a few seconds to be usable by Lambda.
        if (i < 6 && /role|assume/i.test(err.message)) { await sleep(5000); continue }
        throw err
      }
    }
    await waitUntilFunctionActiveV2({ client: lambda, maxWaitTime: 120 }, { FunctionName: fn.name })
    console.log(`  created ${fn.name}`)
  }
  return (await lambda.send(new GetFunctionCommand({ FunctionName: fn.name }))).Configuration.FunctionArn
}

async function ensureFunctionUrl(name) {
  const cors = { AllowOrigins: ['*'], AllowMethods: ['GET', 'POST'], AllowHeaders: ['content-type'], MaxAge: 3600 }
  let url
  try {
    url = (await lambda.send(new GetFunctionUrlConfigCommand({ FunctionName: name }))).FunctionUrl
    await lambda.send(new UpdateFunctionUrlConfigCommand({ FunctionName: name, AuthType: 'NONE', Cors: cors }))
  } catch (e) {
    if (!notFound(e)) throw e
    url = (await lambda.send(new CreateFunctionUrlConfigCommand({ FunctionName: name, AuthType: 'NONE', Cors: cors }))).FunctionUrl
  }
  // Public URL: anyone may call it (the website does). Both permissions are needed.
  const perms = [
    { StatementId: 'public-url', Action: 'lambda:InvokeFunctionUrl', Principal: '*', FunctionUrlAuthType: 'NONE' },
    { StatementId: 'public-url-invoke', Action: 'lambda:InvokeFunction', Principal: '*', InvokedViaFunctionUrl: true },
  ]
  for (const p of perms) {
    try { await lambda.send(new AddPermissionCommand({ FunctionName: name, ...p })) } catch (e) {
      if (e.name !== 'ResourceConflictException') {
        if (p.InvokedViaFunctionUrl) {
          // Older API versions don't know InvokedViaFunctionUrl; fall back to a plain grant.
          const { InvokedViaFunctionUrl, ...plain } = p
          try { await lambda.send(new AddPermissionCommand({ FunctionName: name, ...plain })) } catch (e2) { if (e2.name !== 'ResourceConflictException') throw e2 }
        } else throw e
      }
    }
  }
  return url.replace(/\/$/, '')
}

async function ensureStateMachine(roleArn, definition) {
  const { stateMachines } = await sfn.send(new ListStateMachinesCommand({}))
  const found = stateMachines.find((s) => s.name === NAMES.stateMachine)
  if (found) {
    await sfn.send(new UpdateStateMachineCommand({ stateMachineArn: found.stateMachineArn, definition, roleArn }))
    console.log(`  updated ${NAMES.stateMachine}`)
    return found.stateMachineArn
  }
  for (let i = 0; ; i++) {
    try {
      const out = await sfn.send(new CreateStateMachineCommand({ name: NAMES.stateMachine, type: 'EXPRESS', definition, roleArn }))
      console.log(`  created ${NAMES.stateMachine}`)
      return out.stateMachineArn
    } catch (err) {
      if (i < 6 && /role|assume|not authorized/i.test(err.message)) { await sleep(5000); continue }
      throw err
    }
  }
}

async function deployFrontend(apiUrl) {
  step('Building the website')
  const fe = path.join(ROOT, 'frontend')
  fs.mkdirSync(path.join(fe, 'public'), { recursive: true })
  fs.writeFileSync(path.join(fe, 'public', 'config.json'), JSON.stringify({ apiUrl }, null, 2))
  execSync('npm run build', { cwd: fe, stdio: 'inherit' })

  step('Publishing on AWS Amplify Hosting')
  const { apps } = await amplify.send(new ListAppsCommand({ maxResults: 100 }))
  let app = apps.find((a) => a.name === NAMES.app)
  if (!app) {
    app = (await amplify.send(new CreateAppCommand({
      name: NAMES.app,
      platform: 'WEB',
      customRules: [{ source: '/<*>', target: '/index.html', status: '404-200' }],
    }))).app
    console.log(`  created Amplify app ${app.appId}`)
  }
  try { await amplify.send(new GetBranchCommand({ appId: app.appId, branchName: 'main' })) } catch (e) {
    if (!notFound(e)) throw e
    await amplify.send(new CreateBranchCommand({ appId: app.appId, branchName: 'main', stage: 'PRODUCTION' }))
  }

  const zip = new AdmZip()
  zip.addLocalFolder(path.join(fe, 'dist'))
  const { jobId, zipUploadUrl } = await amplify.send(new CreateDeploymentCommand({ appId: app.appId, branchName: 'main' }))
  const put = await fetch(zipUploadUrl, { method: 'PUT', body: zip.toBuffer(), headers: { 'content-type': 'application/zip' } })
  if (!put.ok) throw new Error(`Upload to Amplify failed: ${put.status}`)
  await amplify.send(new StartDeploymentCommand({ appId: app.appId, branchName: 'main', jobId }))
  for (;;) {
    await sleep(4000)
    const { job } = await amplify.send(new GetJobCommand({ appId: app.appId, branchName: 'main', jobId }))
    process.stdout.write(`  ${job.summary.status}\r`)
    if (job.summary.status === 'SUCCEED') break
    if (['FAILED', 'CANCELLED'].includes(job.summary.status)) throw new Error(`Amplify deployment ${job.summary.status}`)
  }
  return `https://main.${app.defaultDomain}`
}

async function main() {
  const account = (await sts.send(new GetCallerIdentityCommand({}))).Account
  console.log(`Deploying to AWS account ${account} in ${REGION}`)
  const tableArn = `arn:aws:dynamodb:${REGION}:${account}:table/${NAMES.table}`
  const smArn = `arn:aws:states:${REGION}:${account}:stateMachine:${NAMES.stateMachine}`

  step('DynamoDB table for saved plans')
  try { await ddb.send(new DescribeTableCommand({ TableName: NAMES.table })); console.log(`  ${NAMES.table} exists`) } catch (e) {
    if (!notFound(e)) throw e
    await ddb.send(new CreateTableCommand({
      TableName: NAMES.table, BillingMode: 'PAY_PER_REQUEST',
      AttributeDefinitions: [{ AttributeName: 'planId', AttributeType: 'S' }],
      KeySchema: [{ AttributeName: 'planId', KeyType: 'HASH' }],
    }))
    await waitUntilTableExists({ client: ddb, maxWaitTime: 120 }, { TableName: NAMES.table })
    console.log(`  created ${NAMES.table}`)
  }

  step('IAM roles (least privilege)')
  const lambdaRole = await ensureRole(NAMES.lambdaRole, 'lambda.amazonaws.com',
    ['arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole'],
    { Version: '2012-10-17', Statement: [
      { Effect: 'Allow', Action: 'states:StartSyncExecution', Resource: smArn },
      { Effect: 'Allow', Action: 'dynamodb:GetItem', Resource: tableArn },
    ] })
  const sfnRole = await ensureRole(NAMES.sfnRole, 'states.amazonaws.com', [],
    { Version: '2012-10-17', Statement: [
      { Effect: 'Allow', Action: 'lambda:InvokeFunction', Resource: `arn:aws:lambda:${REGION}:${account}:function:shaadi-*` },
      { Effect: 'Allow', Action: 'dynamodb:PutItem', Resource: tableArn },
    ] })

  step('Lambda functions')
  const code = buildZip()
  const arns = {}
  for (const fn of FUNCTIONS) {
    const env = fn.name === 'shaadi-api' ? { STATE_MACHINE_ARN: smArn, TABLE_NAME: NAMES.table } : {}
    arns[fn.name] = await ensureFunction(fn, lambdaRole, code, env)
  }

  step('Step Functions workflow')
  const definition = fs.readFileSync(path.join(ROOT, 'backend', 'workflow.asl.json'), 'utf8')
    .replaceAll('${ValidateArn}', arns['shaadi-validate'])
    .replaceAll('${SolveArn}', arns['shaadi-solve'])
    .replaceAll('${PickArn}', arns['shaadi-pick'])
    .replaceAll('${TableName}', NAMES.table)
  await ensureStateMachine(sfnRole, definition)

  step('Public API URL')
  const apiUrl = await ensureFunctionUrl('shaadi-api')
  fs.mkdirSync(path.join(ROOT, 'frontend', 'public'), { recursive: true })
  fs.writeFileSync(path.join(ROOT, 'frontend', 'public', 'config.json'), JSON.stringify({ apiUrl }, null, 2))
  console.log(`  ${apiUrl}`)

  let site
  if (process.argv.includes('--frontend')) site = await deployFrontend(apiUrl)

  console.log('\n✅ Deployed')
  console.log(`   API:     ${apiUrl}`)
  if (site) console.log(`   Website: ${site}`)
}

main().catch((err) => {
  console.error(`\n❌ ${err.name}: ${err.message}`)
  process.exit(1)
})
