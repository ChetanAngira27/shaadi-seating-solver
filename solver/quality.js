// Seating quality: a 0-100 happiness score for every guest, every table and the whole plan,
// plus the reasons behind each guest's seat ("Why here?"). Works on any saved plan.
import { indexProblem } from './problem.js'

// Points a guest loses for each unmet wish (100 = everything they could want).
export const LOSS = {
  HARD: 100,          // a hard rule broken for this guest
  FAMILY_AWAY: 25,    // not at their family's main table
  VIP_BACK: 20,       // VIP not near the stage
  CHILD_DOOR: 20,     // child by the cold door
  ELDER_MILD: 15,     // grandparent at a mild (not warm) table
  WARM_MISSED: 10,    // asked for a warm table, didn't get one
  MOVED: 10,          // late RSVP moved their place card
}

export function quality(problem, assignment) {
  const ix = indexProblem(problem)
  const G = ix.guests.length
  const at = ix.guests.map((g) => ix.tIndex.get(assignment[g.id]) ?? -1)
  const tname = (t) => ix.tables[t]?.name ?? 'no table'
  const gname = (g) => ix.guests[g].name

  // Each family's main table(s): where most of them sit (bigger families may need more than one).
  const famCount = ix.famMembers.map((ms) => {
    const m = new Map()
    for (const g of ms) m.set(at[g], (m.get(at[g]) || 0) + 1)
    return m
  })
  const mainTables = famCount.map((m, f) => new Set([...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, ix.famMinTables[f]).map(([t]) => t)))
  const used = new Array(ix.tables.length).fill(0)
  at.forEach((t, g) => { if (t >= 0) used[t] += ix.units[g] })

  const guests = {}
  const scores = new Array(G)
  for (let g = 0; g < G; g++) {
    const t = at[g]
    const tb = ix.tables[t]
    const good = []
    const bad = []
    let loss = 0
    const lose = (pts, why) => { loss += pts; bad.push(why) }
    if (!tb) {
      lose(LOSS.HARD, 'Has no seat.')
    } else {
      const f = ix.famOf[g]
      const fam = ix.famMembers[f]
      const famName = ix.famIds[f].startsWith('solo:') ? null : ix.famIds[f]
      if (fam.length > 1) {
        const here = famCount[f].get(t) || 0
        if (mainTables[f].has(t)) good.push(`Sits with ${here - 1} of the other ${fam.length - 1} from ${famName}.`)
        else {
          const main = [...mainTables[f]].map(tname).join(' / ')
          lose(LOSS.FAMILY_AWAY, `Most of ${famName} is at ${main}; there was no room for everyone together.`)
        }
      }
      if (ix.wheelchair[g]) {
        if (tb.accessible) good.push('Wheelchair-accessible table, with room for the wheelchair.')
        else lose(LOSS.HARD, `Uses a wheelchair but ${tb.name} isn't accessible.`)
      }
      if (ix.elderly[g]) {
        if (tb.zone === 'draughty') lose(LOSS.HARD, 'Grandparent seated in the cold draught by the door.')
        else if (tb.zone === 'warm') good.push('Warm table by the angithi, away from the door.')
        else lose(LOSS.ELDER_MILD, 'Away from the door, but not at a warm table (warm seats went to families with more grandparents).')
      }
      if (ix.child[g]) {
        if (tb.zone === 'draughty') lose(LOSS.CHILD_DOOR, 'Child seated near the cold door.')
        else good.push('Kept away from the cold door.')
        if (ix.kidsTable) {
          const kids = ix.guests.reduce((n, _, h) => n + (h !== g && at[h] === t && ix.child[h] ? 1 : 0), 0)
          if (kids) good.push(`Kids' table with ${kids} other children.`)
        }
      }
      if (ix.wantsWarm[g] && !ix.elderly[g]) {
        if (tb.zone === 'warm') good.push('Asked for a warm table and got one.')
        else lose(LOSS.WARM_MISSED, 'Asked for a warm table; they were all needed for grandparents.')
      }
      if (ix.vip[g]) {
        if (tb.nearStage) good.push('⭐ VIP: near the stage.')
        else lose(LOSS.VIP_BACK, '⭐ VIP, but the tables near the stage were full.')
      }
      for (const p of ix.apartOf[g]) {
        if (at[p] === t) lose(LOSS.HARD, `Must not sit with ${gname(p)}, but shares ${tb.name}.`)
        else good.push(`Kept apart from ${gname(p)} (${tname(at[p])}).`)
      }
      for (const p of ix.togetherOf[g]) {
        if (at[p] === t) good.push(`Sits with ${gname(p)}, as asked.`)
        else lose(LOSS.HARD, `Should sit with ${gname(p)}, who is at ${tname(at[p])}.`)
      }
      if (used[t] > tb.capacity) lose(LOSS.HARD, `${tb.name} is over capacity.`)
      const prev = ix.prevAssign[g]
      if (prev >= 0) {
        if (prev === t) good.push('Place card unchanged since the last plan.')
        else lose(LOSS.MOVED, `Moved from ${tname(prev)} to make room for late guests.`)
      }
    }
    const score = Math.max(0, 100 - loss)
    scores[g] = score
    guests[ix.guests[g].id] = { score, good, bad, table: tb?.id ?? null }
  }

  const tables = {}
  ix.tables.forEach((tb, t) => {
    const members = at.map((x, g) => (x === t ? g : -1)).filter((g) => g >= 0)
    tables[tb.id] = members.length
      ? { score: Math.round(members.reduce((s, g) => s + scores[g], 0) / members.length), guests: members.length,
          unhappy: members.filter((g) => scores[g] < 80).length }
      : { score: null, guests: 0, unhappy: 0 }
  })

  const overall = G ? Math.round(scores.reduce((a, b) => a + b, 0) / G) : 0
  const happy = scores.filter((s) => s === 100).length
  return { score: overall, happy, guests, tables, total: G }
}
