import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validate, solve, explain, quality, sampleWedding, lateRsvpFamily } from '../index.js'

const small = () => ({
  guests: [
    { id: 'a', name: 'Dadi', family: 'F1', tags: ['elderly'] },
    { id: 'b', name: 'Papa', family: 'F1' },
    { id: 'c', name: 'Mama ji', family: 'F2' },
    { id: 'd', name: 'Chacha ji', family: 'F3' },
    { id: 'e', name: 'Wheelchair user', family: 'F4', tags: ['wheelchair'] },
    { id: 'f', name: 'Friend 1', family: 'F5' },
    { id: 'g', name: 'Friend 2', family: 'F6' },
  ],
  tables: [
    { id: 'door', name: 'By the door', capacity: 4, zone: 'draughty', accessible: true },
    { id: 'fire', name: 'By the angithi', capacity: 4, zone: 'warm' },
    { id: 'mid', name: 'Middle', capacity: 4, zone: 'mild' },
  ],
  rules: { apart: [['c', 'd']], together: [['f', 'g']] },
})

test('meets every hard rule on a small wedding', () => {
  const v = validate(small())
  assert.equal(v.ok, true)
  const r = solve(v.problem, { seed: 7, iterations: 20000 })
  assert.equal(r.hard, 0)
  const a = r.assignment
  assert.notEqual(a.a, 'door', 'grandparent kept out of the draught')
  assert.equal(a.e, 'door', 'wheelchair user at the only accessible table')
  assert.notEqual(a.c, a.d, 'the two uncles sit apart')
  assert.equal(a.f, a.g, 'the together pair sits together')
})

test('rejects impossible plans with a clear reason', () => {
  const tooMany = small()
  tooMany.tables = [{ id: 't', name: 'Only table', capacity: 4, zone: 'mild', accessible: true }]
  const v1 = validate(tooMany)
  assert.equal(v1.ok, false)
  assert.match(v1.errors.join(' '), /Not enough seats/)

  const contradiction = small()
  contradiction.rules.together.push(['c', 'd'])
  const v2 = validate(contradiction)
  assert.equal(v2.ok, false)
  assert.match(v2.errors.join(' '), /apart and together/)

  const noAccess = small()
  noAccess.tables.forEach((t) => { t.accessible = false })
  assert.match(validate(noAccess).errors.join(' '), /accessible/)
})

test('400-guest sample: no broken rules, most families together', () => {
  const v = validate(sampleWedding())
  assert.equal(v.ok, true)
  assert.equal(v.problem.guests.length, 400)
  const r = solve(v.problem, { seed: 4 })
  assert.equal(r.hard, 0)
  const e = explain(v.problem, r.assignment)
  assert.equal(e.broken.length, 0)
  assert.ok(e.stats.familiesTogether / e.stats.families > 0.8, `families together: ${e.stats.familiesTogether}/${e.stats.families}`)
  assert.equal(e.stats.vip, 25)
  assert.equal(e.stats.vipFront, 25, 'every VIP (bride\'s and groom\'s families) sits near the stage')
})

test("kids' table: children sit together, away from the door", () => {
  const v = validate({ ...sampleWedding(), options: { kidsTable: true } })
  assert.equal(v.ok, true)
  const r = solve(v.problem, { seed: 1 })
  assert.equal(r.hard, 0)
  const e = explain(v.problem, r.assignment)
  const kids = v.problem.guests.filter((g) => g.tags.includes('child'))
  assert.ok(kids.length > 20, `${kids.length} children`)
  assert.ok(e.stats.kidsTables <= Math.ceil(kids.length / 10) + 1, `${kids.length} children at ${e.stats.kidsTables} tables`)
  const draughty = new Set(v.problem.tables.filter((t) => t.zone === 'draughty').map((t) => t.id))
  assert.equal(kids.filter((g) => draughty.has(r.assignment[g.id])).length, 0)
})

test('VIP guests get the tables near the stage first', () => {
  const p = small()
  p.tables.push({ id: 'front', name: 'Near the stage', capacity: 4, zone: 'mild', nearStage: true })
  p.guests.push({ id: 'v1', name: 'Bride\'s mother', family: 'Bride', tags: ['vip'] }, { id: 'v2', name: 'Bride\'s father', family: 'Bride', tags: ['vip'] })
  const v = validate(p)
  assert.equal(v.ok, true)
  const r = solve(v.problem, { seed: 3, iterations: 20000 })
  assert.equal(r.hard, 0)
  assert.equal(r.assignment.v1, 'front')
  assert.equal(r.assignment.v2, 'front')
  const noStage = small()
  noStage.guests.push({ id: 'v1', name: 'VIP', family: 'X', tags: ['vip'] })
  assert.match(validate(noStage).warnings.join(' '), /near the stage/)
})

test('late RSVP: new family seated, almost nobody moved', () => {
  const v = validate(sampleWedding())
  const first = solve(v.problem, { seed: 1 })
  const late = lateRsvpFamily().map((g, i) => ({ ...g, id: `late${i}` }))
  const v2 = validate({ ...v.problem, guests: [...v.problem.guests, ...late], previous: { assignment: first.assignment } })
  assert.equal(v2.ok, true)
  const r = solve(v2.problem, { seed: 1 })
  assert.equal(r.hard, 0)
  const e = explain(v2.problem, r.assignment)
  assert.equal(e.added.length, 6)
  assert.ok(e.moved.length <= 5, `moved ${e.moved.length} guests`)
  const nani = late.find((g) => g.tags.includes('wheelchair'))
  const naniTable = v2.problem.tables.find((t) => t.id === r.assignment[nani.id])
  assert.equal(naniTable.accessible, true)
})

test('a guest who drops out frees their seat without reshuffling others', () => {
  const v = validate(sampleWedding())
  const first = solve(v.problem, { seed: 2 })
  const remaining = v.problem.guests.filter((g) => g.family !== 'Khanna family')
  const v2 = validate({ ...v.problem, guests: remaining, previous: { assignment: first.assignment } })
  const r = solve(v2.problem, { seed: 2 })
  const e = explain(v2.problem, r.assignment)
  assert.equal(r.hard, 0)
  assert.ok(e.moved.length <= 3, `moved ${e.moved.length} guests`)
})

test('quality score explains every seat and drops when a hard rule breaks', () => {
  const v = validate(small())
  const r = solve(v.problem, { seed: 7, iterations: 20000 })
  const q = quality(v.problem, r.assignment)
  assert.ok(q.score >= 80, `score ${q.score}`)
  assert.ok(q.guests.e.good.some((x) => /accessible/.test(x)), 'wheelchair user told why')
  assert.ok(q.guests.c.good.some((x) => /apart from Chacha ji/.test(x)), 'feuding uncle told why')
  const bad = { ...r.assignment, c: r.assignment.d } // put the uncles together
  const q2 = quality(v.problem, bad)
  assert.equal(q2.guests.c.score, 0)
  assert.ok(q2.score < q.score)
})
