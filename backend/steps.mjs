// The steps of the seating workflow. AWS Step Functions calls each one as a Lambda function;
// local.mjs runs the same steps in-process for development.
import crypto from 'node:crypto'
import { validate, solve, explain } from '../solver/index.js'

const SEEDS = [1, 2, 3, 4]       // 4 attempts run in parallel (Step Functions Map state)
const MAX_ROUNDS = 2             // if a hard rule is still broken, retry with 3x more search

// Step 1: check the input and say clearly if it can't work.
export function validateStep(event) {
  const { input = {}, planId = crypto.randomUUID().slice(0, 8), parentPlanId = null } = event
  const v = validate(input)
  const G = v.problem?.guests.length || 0
  return {
    ok: v.ok,
    errors: v.errors,
    warnings: v.warnings,
    planId,
    parentPlanId,
    mode: v.problem?.previous ? 'repair' : 'new',
    problem: v.ok ? v.problem : null,
    seeds: SEEDS,
    iterations: Math.max(100_000, G * 1500),
    round: 1,
  }
}

// Step 2 (x4 in parallel): one solver attempt with its own random seed.
export function solveStep({ problem, seed, iterations }) {
  const r = solve(problem, { seed, iterations, maxMs: 45_000 })
  return { seed: r.seed, cost: r.cost, hard: r.hard, ms: r.ms, iterations: r.iterations, assignment: r.assignment }
}

// Step 3: keep the best attempt. Retry with more search if a hard rule is still broken.
export function pickStep(state) {
  const attempts = state.attempts || []
  const best = attempts.reduce((b, a) => (!b || a.hard < b.hard || (a.hard === b.hard && a.cost < b.cost) ? a : b), null)
  const summary = attempts.map(({ seed, cost, hard, ms }) => ({ round: state.round, seed, cost, hard, ms }))
  const history = [...(state.history || []), ...summary]

  if (best.hard > 0 && state.round < MAX_ROUNDS) {
    return {
      ...state,
      attempts: undefined,
      history,
      retry: true,
      round: state.round + 1,
      iterations: state.iterations * 3,
      seeds: SEEDS.map((s) => s + state.round * 10),
    }
  }

  const plan = {
    planId: state.planId,
    parentPlanId: state.parentPlanId,
    mode: state.mode,
    createdAt: new Date().toISOString(),
    problem: state.problem,
    assignment: best.assignment,
    explanation: explain(state.problem, best.assignment),
    warnings: state.warnings,
    attempts: history,
    best: { seed: best.seed, cost: best.cost, hard: best.hard },
  }
  return { retry: false, planId: state.planId, plan }
}
