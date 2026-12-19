// The seating problem: guests, tables, rules. Everything else in solver/ works on this shape.
//
// guest: { id, name, family, side?, tags: ['vip' | 'elderly' | 'wheelchair' | 'child' | 'prefersWarm'] }
// table: { id, name, capacity, zone: 'warm' | 'mild' | 'draughty', accessible: bool, nearStage: bool, x?, y? }
// rules: { apart: [[guestId, guestId]], together: [[guestId, guestId]] }
// options (optional): { kidsTable: bool }: seat all children together at kids' tables
// previous (optional, for late RSVPs): { assignment: { guestId: tableId } }

// How much each problem costs. HARD rules should never be broken; the rest are wishes.
export const W = {
  HARD: 1000,          // over capacity, wheelchair at a non-accessible table, elderly in the draught, feuding pair together
  TOGETHER: 300,       // a "keep together" pair split up
  // Grandparents never go in the draught (HARD). Warm is nicer than mild, but sitting with
  // their family matters more, so warm tables go to families with the most grandparents.
  ELDER_NOT_WARM: 2,   // grandparents at a mild table
  FAMILY_SPLIT: 3,     // each family member seated away from the family's main table(s)
  VIP_NOT_FRONT: 5,    // a VIP guest (close family, special guest) not at a table near the stage
  MOVED: 4,            // late RSVP: a guest who already had a place card is moved
  CHILD_DRAUGHT: 2,    // small children near the door
  WANTS_WARM: 1,       // someone who asked for a warm table didn't get one
}

// A wheelchair user takes the space of 2 chairs (one chair is removed for the wheelchair).
export const WHEELCHAIR_UNITS = 2

export const KIDS_GROUP = "Kids' table"

export const hasTag = (g, tag) => Array.isArray(g.tags) && g.tags.includes(tag)
export const unitsOf = (g) => (hasTag(g, 'wheelchair') ? WHEELCHAIR_UNITS : 1)

// Turn the JSON problem into arrays + indexes the solver can use quickly.
export function indexProblem(problem) {
  const guests = problem.guests
  const tables = problem.tables
  const gIndex = new Map(guests.map((g, i) => [g.id, i]))
  const tIndex = new Map(tables.map((t, i) => [t.id, i]))

  // Kids' table: children form one group of their own (seated together, like a family),
  // instead of sitting with their parents.
  const kidsTable = !!problem.options?.kidsTable
  const groupOf = (g) => (kidsTable && hasTag(g, 'child') ? KIDS_GROUP : g.family || `solo:${g.id}`)
  const famIds = [...new Set(guests.map(groupOf))]
  const famIndex = new Map(famIds.map((f, i) => [f, i]))
  const famOf = guests.map((g) => famIndex.get(groupOf(g)))
  const famMembers = famIds.map(() => [])
  guests.forEach((g, i) => famMembers[famOf[i]].push(i))

  const units = guests.map(unitsOf)
  const maxCap = Math.max(...tables.map((t) => t.capacity))
  // A family of 14 at tables of 10 must use 2 tables; only extra tables count as a split.
  const famMinTables = famMembers.map((ms) => Math.max(1, Math.ceil(ms.reduce((s, i) => s + units[i], 0) / maxCap)))

  const apartOf = guests.map(() => [])
  for (const [a, b] of problem.rules?.apart || []) {
    const i = gIndex.get(a), j = gIndex.get(b)
    if (i === undefined || j === undefined || i === j) continue
    apartOf[i].push(j); apartOf[j].push(i)
  }
  const togetherOf = guests.map(() => [])
  for (const [a, b] of problem.rules?.together || []) {
    const i = gIndex.get(a), j = gIndex.get(b)
    if (i === undefined || j === undefined || i === j) continue
    togetherOf[i].push(j); togetherOf[j].push(i)
  }

  // Previous seat of each guest (late-RSVP repair), or -1.
  const prevAssign = guests.map((g) => {
    const tid = problem.previous?.assignment?.[g.id]
    return tid !== undefined && tIndex.has(tid) ? tIndex.get(tid) : -1
  })

  return {
    problem, guests, tables, kidsTable, gIndex, tIndex, famIds, famOf, famMembers, famMinTables,
    units, apartOf, togetherOf, prevAssign,
    vip: guests.map((g) => hasTag(g, 'vip')),
    elderly: guests.map((g) => hasTag(g, 'elderly')),
    wheelchair: guests.map((g) => hasTag(g, 'wheelchair')),
    child: guests.map((g) => hasTag(g, 'child')),
    wantsWarm: guests.map((g) => hasTag(g, 'prefersWarm')),
  }
}
