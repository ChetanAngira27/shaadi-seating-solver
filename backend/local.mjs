// Run the seating workflow on your laptop (same steps as the AWS Step Functions workflow).
//   node backend/local.mjs        -> http://localhost:5050
// The website's dev server forwards /api/* here when no AWS API URL is configured.
import http from 'node:http'
import crypto from 'node:crypto'
import { validateStep, solveStep, pickStep } from './steps.mjs'

const PORT = Number(process.env.PORT || 5050)
const plans = new Map()

// Mirrors workflow.asl.json: Validate -> Map(solve x4) -> PickBest -> (retry?) -> SavePlan
export async function runWorkflow(payload) {
  let state = validateStep(payload)
  if (!state.ok) return { ok: false, errors: state.errors, warnings: state.warnings }
  for (;;) {
    const attempts = await Promise.all(state.seeds.map((seed) =>
      Promise.resolve().then(() => solveStep({ problem: state.problem, iterations: state.iterations, seed }))))
    state = pickStep({ ...state, attempts })
    if (!state.retry) break
  }
  plans.set(state.planId, state.plan)
  return { ok: true, plan: state.plan }
}

const send = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
  res.end(JSON.stringify(body))
}

http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST' })
      return res.end()
    }
    if (req.method === 'POST' && req.url === '/solve') {
      let raw = ''
      for await (const chunk of req) raw += chunk
      const input = JSON.parse(raw || '{}')
      const started = Date.now()
      const out = await runWorkflow({ input, planId: crypto.randomUUID().slice(0, 8), parentPlanId: input.parentPlanId || null })
      console.log(`solve: ${input.guests?.length ?? 0} guests -> ${out.ok ? `plan ${out.plan.planId}, cost ${out.plan.best.cost}, hard ${out.plan.best.hard}` : 'invalid'} in ${Date.now() - started} ms`)
      return out.ok ? send(res, 200, out.plan) : send(res, 422, { errors: out.errors, warnings: out.warnings })
    }
    const m = req.url.match(/^\/plans\/([a-z0-9-]+)$/)
    if (req.method === 'GET' && m) return plans.has(m[1]) ? send(res, 200, plans.get(m[1])) : send(res, 404, { error: 'No such plan' })
    if (req.url === '/health') return send(res, 200, { ok: true, local: true })
    send(res, 404, { error: 'Not found' })
  } catch (err) {
    console.error(err)
    send(res, err instanceof SyntaxError ? 400 : 500, { error: err.message })
  }
}).listen(PORT, () => console.log(`Local seating API on http://localhost:${PORT}`))
