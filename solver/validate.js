// Check a seating problem before solving: catch the impossible early and explain why.
import { hasTag, unitsOf } from './problem.js'

const MAX_GUESTS = 800 // keeps workflow data under the Step Functions 256 KB limit
const MAX_TABLES = 200

export function validate(input) {
  const errors = []   // can't seat everyone: fix these first
  const warnings = [] // will seat everyone, but some wishes can't all be met

  const guests = Array.isArray(input?.guests) ? input.guests : []
  const tables = Array.isArray(input?.tables) ? input.tables : []
  if (!guests.length) errors.push('Add at least one guest.')
  if (!tables.length) errors.push('Add at least one table.')
  if (guests.length > MAX_GUESTS) errors.push(`Up to ${MAX_GUESTS} guests are supported.`)
  if (tables.length > MAX_TABLES) errors.push(`Up to ${MAX_TABLES} tables are supported.`)
  if (errors.length) return { ok: false, errors, warnings, problem: null }

  // Clean the input into the exact shape the solver expects.
  const seenG = new Set()
  const cleanGuests = []
  for (const [i, g] of guests.entries()) {
    const id = String(g.id ?? `g${i + 1}`)
    if (seenG.has(id)) { errors.push(`Guest id "${id}" is used twice.`); continue }
    seenG.add(id)
    cleanGuests.push({
      id,
      name: String(g.name || id).slice(0, 80),
      family: g.family ? String(g.family).slice(0, 80) : '',
      side: g.side ? String(g.side) : '',
      tags: Array.isArray(g.tags) ? g.tags.filter((t) => ['vip', 'elderly', 'wheelchair', 'child', 'prefersWarm'].includes(t)) : [],
    })
  }
  const seenT = new Set()
  const cleanTables = []
  for (const [i, t] of tables.entries()) {
    const id = String(t.id ?? `t${i + 1}`)
    if (seenT.has(id)) { errors.push(`Table id "${id}" is used twice.`); continue }
    seenT.add(id)
    const capacity = Math.max(1, Math.min(30, Math.floor(Number(t.capacity) || 10)))
    cleanTables.push({
      id,
      name: String(t.name || id).slice(0, 40),
      capacity,
      zone: ['warm', 'mild', 'draughty'].includes(t.zone) ? t.zone : 'mild',
      accessible: !!t.accessible,
      nearStage: !!t.nearStage,
      x: Number(t.x) || 0,
      y: Number(t.y) || 0,
    })
  }

  const byId = new Map(cleanGuests.map((g) => [g.id, g]))
  const nameOf = (id) => byId.get(id)?.name || id
  const cleanPairs = (pairs, label) => (Array.isArray(pairs) ? pairs : []).filter((p) => {
    if (!Array.isArray(p) || p.length !== 2) return false
    const [a, b] = p.map(String)
    if (!byId.has(a) || !byId.has(b)) { warnings.push(`A "${label}" rule mentions a guest who isn't on the list, so it was ignored.`); return false }
    return a !== b
  }).map((p) => p.map(String))
  const apart = cleanPairs(input.rules?.apart, 'keep apart')
  const together = cleanPairs(input.rules?.together, 'keep together')

  // ---- Is it possible at all? ----
  const totalCap = cleanTables.reduce((s, t) => s + t.capacity, 0)
  const totalUnits = cleanGuests.reduce((s, g) => s + unitsOf(g), 0)
  if (totalUnits > totalCap) {
    errors.push(`Not enough seats: guests need ${totalUnits} places (a wheelchair takes 2) but tables seat ${totalCap}. Add ${Math.ceil((totalUnits - totalCap) / 10)} more table(s) of 10.`)
  }

  const wheel = cleanGuests.filter((g) => hasTag(g, 'wheelchair'))
  const accessibleCap = cleanTables.filter((t) => t.accessible).reduce((s, t) => s + t.capacity, 0)
  if (wheel.length && wheel.length * 2 > accessibleCap) {
    errors.push(`${wheel.length} wheelchair user(s) need ${wheel.length * 2} places at accessible tables, but accessible tables only have ${accessibleCap}. Mark more tables as accessible.`)
  }

  const elderly = cleanGuests.filter((g) => hasTag(g, 'elderly'))
  const notDraughtyCap = cleanTables.filter((t) => t.zone !== 'draughty').reduce((s, t) => s + t.capacity, 0)
  if (elderly.length > notDraughtyCap) {
    errors.push(`${elderly.length} elderly guests must be away from the draught, but only ${notDraughtyCap} seats are not draughty.`)
  }

  // "Together" groups (linked by together rules) must fit at one table and must not contain an "apart" pair.
  const parent = new Map(cleanGuests.map((g) => [g.id, g.id]))
  const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)))
  for (const [a, b] of together) parent.set(find(a), find(b))
  const maxCap = Math.max(...cleanTables.map((t) => t.capacity))
  const groups = new Map()
  for (const g of cleanGuests) {
    const r = find(g.id)
    if (!groups.has(r)) groups.set(r, [])
    groups.get(r).push(g)
  }
  for (const grp of groups.values()) {
    if (grp.length < 2) continue
    const u = grp.reduce((s, g) => s + unitsOf(g), 0)
    if (u > maxCap) errors.push(`"Keep together" links ${grp.length} people (${grp.slice(0, 3).map((g) => g.name).join(', ')}${grp.length > 3 ? '…' : ''}), more than the biggest table seats (${maxCap}).`)
  }
  for (const [a, b] of apart) {
    if (find(a) === find(b)) errors.push(`${nameOf(a)} and ${nameOf(b)} are asked to sit apart and together at the same time.`)
  }

  // ---- Possible, but not everyone gets their wish ----
  const warmCap = cleanTables.filter((t) => t.zone === 'warm').reduce((s, t) => s + t.capacity, 0)
  const wantWarm = cleanGuests.filter((g) => hasTag(g, 'elderly') || hasTag(g, 'prefersWarm')).length
  if (wantWarm > warmCap) {
    warnings.push(`${wantWarm} guests would like a warm table but warm tables seat only ${warmCap}. Families with grandparents get them first; other grandparents sit with their families at mild tables, never in the draught.`)
  }

  const stageCap = cleanTables.filter((t) => t.nearStage).reduce((s, t) => s + t.capacity, 0)
  const vips = cleanGuests.filter((g) => hasTag(g, 'vip')).length
  if (vips && !stageCap) warnings.push(`${vips} VIP guest(s), but no table is marked "near the stage". Tick ⭐ on the front tables.`)
  else if (vips > stageCap) warnings.push(`${vips} VIP guests but tables near the stage seat only ${stageCap}. Some VIPs will sit further back.`)

  const options = { kidsTable: !!input.options?.kidsTable }
  if (options.kidsTable && !cleanGuests.some((g) => hasTag(g, 'child'))) warnings.push("The kids' table is on, but no guest is marked as a child (🧒).")

  const problem = { guests: cleanGuests, tables: cleanTables, rules: { apart, together }, options }
  if (input.previous?.assignment && typeof input.previous.assignment === 'object') {
    problem.previous = { assignment: Object.fromEntries(
      Object.entries(input.previous.assignment).filter(([g, t]) => byId.has(g) && seenT.has(String(t))).map(([g, t]) => [g, String(t)])) }
  }
  return { ok: errors.length === 0, errors, warnings, problem }
}
