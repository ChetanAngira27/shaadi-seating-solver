// Turn a finished plan into what people need to read: per-table lists, broken rules,
// unmet wishes (and why), and for late RSVPs, whose place card changed.
import { indexProblem } from './problem.js'
import { SeatingState } from './state.js'

export function explain(problem, assignment) {
  const ix = indexProblem(problem)
  const s = new SeatingState(ix, ix.guests.map((g) => ix.tIndex.get(assignment[g.id])))
  const name = (g) => ix.guests[g].name
  const tname = (t) => ix.tables[t].name

  const tables = ix.tables.map((tb, t) => ({
    id: tb.id, name: tb.name, zone: tb.zone, accessible: tb.accessible, nearStage: !!tb.nearStage, capacity: tb.capacity,
    used: s.used[t], x: tb.x, y: tb.y,
    guests: [...s.members[t]].sort((a, b) => ix.famOf[a] - ix.famOf[b]).map((g) => ix.guests[g].id),
  }))

  const broken = [] // hard rules that couldn't be met
  const unmet = []  // wishes not met
  for (let t = 0; t < ix.tables.length; t++) {
    const tb = ix.tables[t]
    if (s.used[t] > tb.capacity) broken.push(`${tname(t)} is over capacity (${s.used[t]}/${tb.capacity}).`)
    for (const g of s.members[t]) {
      if (ix.wheelchair[g] && !tb.accessible) broken.push(`${name(g)} uses a wheelchair but ${tname(t)} isn't accessible.`)
      if (ix.elderly[g] && tb.zone === 'draughty') broken.push(`${name(g)} is in the draught at ${tname(t)}.`)
      for (const p of ix.apartOf[g]) if (p > g && s.a[p] === t) broken.push(`${name(g)} and ${name(p)} should be apart but share ${tname(t)}.`)
    }
  }
  for (let g = 0; g < ix.guests.length; g++) {
    for (const p of ix.togetherOf[g]) if (p > g && s.a[p] !== s.a[g]) broken.push(`${name(g)} and ${name(p)} should sit together but are at ${tname(s.a[g])} and ${tname(s.a[p])}.`)
  }

  const vipBack = ix.guests.map((_, g) => g).filter((g) => ix.vip[g] && !ix.tables[s.a[g]].nearStage)
  if (vipBack.length) unmet.push(`${vipBack.length} VIP guest(s) are not at a table near the stage: ${vipBack.slice(0, 6).map(name).join(', ')}${vipBack.length > 6 ? '…' : ''}.`)

  const warmFull = ix.tables.every((tb, t) => tb.zone !== 'warm' || s.used[t] >= tb.capacity)
  const elderNotWarm = ix.guests.map((_, g) => g).filter((g) => ix.elderly[g] && ix.tables[s.a[g]].zone === 'mild')
  if (elderNotWarm.length) {
    unmet.push(`${elderNotWarm.length} elderly guest(s) are at mild tables, away from the door${warmFull ? ' (every warm seat is taken)' : ''}: ${elderNotWarm.slice(0, 6).map(name).join(', ')}${elderNotWarm.length > 6 ? '…' : ''}.`)
  }
  const warmWishes = ix.guests.map((_, g) => g).filter((g) => ix.wantsWarm[g] && !ix.elderly[g])
  const warmWishesMissed = warmWishes.filter((g) => ix.tables[s.a[g]].zone !== 'warm')
  if (warmWishesMissed.length) unmet.push(`${warmWishesMissed.length} of ${warmWishes.length} guests who asked for a warm table didn't get one; warm tables went to families with grandparents first.`)

  const splits = []
  ix.famMembers.forEach((ms, f) => {
    const at = s.famAt[f]
    if (at.size > ix.famMinTables[f] && ms.length > 1) {
      splits.push({ family: ix.famIds[f], tables: [...at.keys()].map(tname), size: ms.length })
    }
  })
  if (splits.length) unmet.push(`${splits.length} famil${splits.length === 1 ? 'y is' : 'ies are'} split across more tables than needed: ${splits.slice(0, 4).map((x) => `${x.family} (${x.tables.join(', ')})`).join('; ')}${splits.length > 4 ? '…' : ''}.`)

  // Late RSVP: whose place card changes.
  const moved = []
  for (let g = 0; g < ix.guests.length; g++) {
    const p = ix.prevAssign[g]
    if (p >= 0 && p !== s.a[g]) moved.push({ id: ix.guests[g].id, name: name(g), from: tname(p), to: tname(s.a[g]) })
  }
  const added = ix.guests.filter((g, i) => problem.previous && ix.prevAssign[i] < 0).map((g) => g.id)

  const stats = {
    guests: ix.guests.length,
    tables: ix.tables.length,
    seatsUsed: s.used.reduce((a, b) => a + b, 0),
    seats: ix.tables.reduce((a, t) => a + t.capacity, 0),
    elderlyWarm: ix.guests.filter((_, g) => ix.elderly[g] && ix.tables[s.a[g]].zone === 'warm').length,
    elderly: ix.elderly.filter(Boolean).length,
    vip: ix.vip.filter(Boolean).length,
    kidsTable: ix.kidsTable,
    children: ix.child.filter(Boolean).length,
    kidsTables: ix.kidsTable ? new Set(ix.guests.map((_, g) => g).filter((g) => ix.child[g]).map((g) => s.a[g])).size : 0,
    vipFront: ix.guests.filter((_, g) => ix.vip[g] && ix.tables[s.a[g]].nearStage).length,
    familiesTogether: ix.famMembers.filter((ms, f) => ms.length > 1 && s.famAt[f].size <= ix.famMinTables[f]).length,
    families: ix.famMembers.filter((ms) => ms.length > 1).length,
  }

  return { tables, broken, unmet, moved, added, stats, cost: s.totalCost(), hard: s.hardCount() }
}
