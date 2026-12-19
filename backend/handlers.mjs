// Lambda entry points. One deployment package, four functions:
//   shaadi-validate -> backend/handlers.validate
//   shaadi-solve    -> backend/handlers.solve
//   shaadi-pick     -> backend/handlers.pick
//   shaadi-api      -> backend/handlers.api   (public Function URL the website calls)
import crypto from 'node:crypto'
import { SFNClient, StartSyncExecutionCommand } from '@aws-sdk/client-sfn'
import { DynamoDBClient, GetItemCommand } from '@aws-sdk/client-dynamodb'
import { validateStep, solveStep, pickStep } from './steps.mjs'

export const validate = async (event) => validateStep(event)
export const solve = async (event) => solveStep(event)
export const pick = async (event) => pickStep(event)

const sfn = new SFNClient({})
const ddb = new DynamoDBClient({})
const MAX_BODY = 1_000_000 // 1 MB is plenty for 800 guests

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

// POST /solve        { guests, tables, rules, previous?, parentPlanId? } -> plan
// GET  /plans/{id}   -> a saved plan
export const api = async (event) => {
  const method = event.requestContext?.http?.method || 'GET'
  const path = event.rawPath || '/'
  try {
    if (method === 'POST' && path === '/solve') {
      let raw = event.body || '{}'
      if (event.isBase64Encoded) raw = Buffer.from(raw, 'base64').toString('utf8')
      if (raw.length > MAX_BODY) return json(413, { error: 'Guest list is too large.' })
      const input = JSON.parse(raw)
      const planId = crypto.randomUUID().slice(0, 8)

      const out = await sfn.send(new StartSyncExecutionCommand({
        stateMachineArn: process.env.STATE_MACHINE_ARN,
        name: `plan-${planId}-${Date.now()}`,
        input: JSON.stringify({ input, planId, parentPlanId: input.parentPlanId || null }),
      }))
      if (out.status !== 'SUCCEEDED') {
        console.error('workflow failed', out.error, out.cause)
        return json(502, { error: 'The seating workflow failed. Please try again.', detail: out.error })
      }
      const result = JSON.parse(out.output)
      if (!result.ok) return json(422, { errors: result.errors, warnings: result.warnings })
      return json(200, { ...result.plan, executionArn: out.executionArn, billedMs: out.billingDetails?.billedDurationInMilliseconds })
    }

    const m = path.match(/^\/plans\/([a-z0-9-]{4,40})$/)
    if (method === 'GET' && m) {
      const { Item } = await ddb.send(new GetItemCommand({
        TableName: process.env.TABLE_NAME,
        Key: { planId: { S: m[1] } },
      }))
      if (!Item) return json(404, { error: 'No such plan' })
      return json(200, JSON.parse(Item.plan.S))
    }

    if (method === 'GET' && path === '/health') return json(200, { ok: true })
    return json(404, { error: 'Not found' })
  } catch (err) {
    console.error(err)
    if (err instanceof SyntaxError) return json(400, { error: 'Request body is not valid JSON.' })
    return json(500, { error: 'Something went wrong.' })
  }
}
