// Find a seating plan: place families greedily, then improve with simulated annealing
// (try thousands of small moves and swaps; keep the good ones, sometimes accept a worse
// one early on so the search doesn't get stuck).
import { indexProblem, W } from './problem.js'
import { SeatingState } from './state.js'
import { makeRng } from './rng.js'

// Rough cost of putting guest g at table t, used only for the first greedy placement.
function placeCost(ix, g, t, placedAt) {
  const tb = ix.tables[t]
  let c = 0
  if (ix.wheelchair[g] && !tb.accessible) c += W.HARD
  if (ix.elderly[g]) c += tb.zone === 'draughty' ? W.HARD : tb.zone !== 'warm' ? W.ELDER_NOT_WARM : 0
  if (ix.child[g] && tb.zone === 'draughty') c += W.CHILD_DRAUGHT
  if (ix.wantsWarm[g] && tb.zone !== 'warm') c += W.WANTS_WARM
  if (ix.vip[g] && !tb.nearStage) c += W.VIP_NOT_FRONT
  for (const p of ix.apartOf[g]) if (placedAt[p] === t) c += W.HARD
  return c
}

// Families that are hardest to seat go first: wheelchair users, then VIPs (so they get the
// front tables), then grandparents, then big families.
function familyOrder(ix) {
  const difficulty = (ms) =>
    ms.some((g) => ix.wheelchair[g]) * 1e6 + ms.some((g) => ix.vip[g]) * 1e5 + ms.filter((g) => ix.elderly[g]).length * 1e3 + ms.length
  return ix.famMembers.map((ms, f) => f).sort((x, y) => difficulty(ix.famMembers[y]) - difficulty(ix.famMembers[x]))
}

export function greedyPlacement(ix) {
  const T = ix.tables.length
  const placedAt = new Int32Array(ix.guests.length).fill(-1)
  const used = new Int32Array(T)
  const free = (t) => ix.tables[t].capacity - used[t]
  const put = (g, t) => { placedAt[g] = t; used[t] += ix.units[g] }

  // Late RSVP: everyone who already has a seat keeps it to start with.
  for (let g = 0; g < placedAt.length; g++) if (ix.prevAssign[g] >= 0) put(g, ix.prevAssign[g])

  for (const f of familyOrder(ix)) {
    const todo = ix.famMembers[f].filter((g) => placedAt[g] < 0)
    if (!todo.length) continue
    const need = todo.reduce((s, g) => s + ix.units[g], 0)
    // Whole family at one table if any table has room: pick the cheapest.
    let best = -1, bestCost = Infinity
    for (let t = 0; t < T; t++) {
      if (free(t) < need) continue
      const c = todo.reduce((s, g) => s + placeCost(ix, g, t, placedAt), 0)
      if (c < bestCost) { bestCost = c; best = t }
    }
    if (best >= 0) { todo.forEach((g) => put(g, best)); continue }
    // Otherwise seat them one by one, each at the cheapest table with room (or the emptiest).
    for (const g of todo) {
      let bt = -1, bc = Infinity
      for (let t = 0; t < T; t++) {
        if (free(t) < ix.units[g]) continue
        const c = placeCost(ix, g, t, placedAt) - (placedAt.some((p, i) => p === t && ix.famOf[i] === f) ? W.FAMILY_SPLIT : 0)
        if (c < bc) { bc = c; bt = t }
      }
      if (bt < 0) bt = used.indexOf(Math.min(...used))
      put(g, bt)
    }
  }
  return placedAt
}

export function solve(problem, { seed = 1, iterations, maxMs = 20000 } = {}) {
  const started = Date.now()
  const ix = indexProblem(problem)
  const G = ix.guests.length
  const T = ix.tables.length
  const rng = makeRng(seed)
  const s = new SeatingState(ix, greedyPlacement(ix))
  const N = iterations ?? Math.max(100_000, G * 1500) // ~3 s for 400 guests

  let cost = s.totalCost()
  let best = cost
  let bestAssign = Int32Array.from(s.a)
  const T0 = 8, T1 = 0.05

  for (let i = 0; i < N; i++) {
    if ((i & 4095) === 0 && Date.now() - started > maxMs) break
    const temp = T0 * Math.pow(T1 / T0, i / N)
    const r = rng()
    let guests, tables

    if (r < 0.45) {
      // Move one guest to another table.
      const g = Math.floor(rng() * G), from = s.a[g], to = Math.floor(rng() * T)
      if (to === from) continue
      guests = [g]; tables = [from, to]
      const before = s.localCost(guests, tables)
      s.move(g, to)
      const d = s.localCost(guests, tables) - before
      if (d <= 0 || rng() < Math.exp(-d / temp)) { cost += d } else { s.move(g, from) }
    } else if (r < 0.8) {
      // Swap two guests at different tables.
      const g1 = Math.floor(rng() * G), g2 = Math.floor(rng() * G)
      const t1 = s.a[g1], t2 = s.a[g2]
      if (t1 === t2) continue
      guests = [g1, g2]; tables = [t1, t2]
      const before = s.localCost(guests, tables)
      s.move(g1, t2); s.move(g2, t1)
      const d = s.localCost(guests, tables) - before
      if (d <= 0 || rng() < Math.exp(-d / temp)) { cost += d } else { s.move(g1, t1); s.move(g2, t2) }
    } else {
      // Move a guest together with the family members sitting at the same table.
      const g = Math.floor(rng() * G), from = s.a[g], to = Math.floor(rng() * T)
      if (to === from) continue
      const fam = ix.famOf[g]
      guests = [...s.members[from]].filter((x) => ix.famOf[x] === fam)
      tables = [from, to]
      const before = s.localCost(guests, tables)
      guests.forEach((x) => s.move(x, to))
      const d = s.localCost(guests, tables) - before
      if (d <= 0 || rng() < Math.exp(-d / temp)) { cost += d } else { guests.forEach((x) => s.move(x, from)) }
    }
    if (cost < best) { best = cost; bestAssign = Int32Array.from(s.a) }
  }

  const final = new SeatingState(ix, bestAssign)
  return {
    seed,
    assignment: final.assignment(),
    cost: final.totalCost(),
    hard: final.hardCount(),
    iterations: N,
    ms: Date.now() - started,
  }
}
