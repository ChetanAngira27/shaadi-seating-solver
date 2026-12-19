// Small helpers shared by the components.
export const TAGS = [
  ['vip', '⭐', 'VIP (close family, special guest): seated near the stage first'],
  ['elderly', '👵', 'Grandparent / elderly: never in the draught, warm table if possible'],
  ['wheelchair', '♿', 'Wheelchair user: accessible table, takes 2 places'],
  ['child', '🧒', 'Child: kept away from the door'],
  ['prefersWarm', '🔥', 'Asked for a warm table'],
]
export const ZONES = {
  warm: { label: 'Warm (by the angithi)', short: 'Warm' },
  mild: { label: 'Mild', short: 'Mild' },
  draughty: { label: 'Draughty (by the door)', short: 'Draughty' },
}

const PALETTE = ['#c0392b', '#2471a3', '#1e8449', '#b9770e', '#7d3c98', '#117a65', '#a04000', '#2e4053',
  '#c2185b', '#5d6d7e', '#6c3483', '#196f3d', '#b03a2e', '#1a5276', '#9a7d0a', '#4a235a']

export function familyColor(family = '') {
  let h = 0
  for (const ch of family) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

export const has = (g, tag) => g.tags?.includes(tag)
export const newId = (prefix) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function groupByFamily(guests) {
  const map = new Map()
  for (const g of guests) {
    const f = g.family || 'No family'
    if (!map.has(f)) map.set(f, [])
    map.get(f).push(g)
  }
  return map
}

export function seatingCsv(problem, plan) {
  const byId = new Map(problem.guests.map((g) => [g.id, g]))
  const rows = [['Table', 'Guest', 'Family', 'Needs']]
  for (const t of plan.explanation.tables) {
    for (const gid of t.guests) {
      const g = byId.get(gid)
      if (!g) continue
      rows.push([t.name, g.name, g.family, (g.tags || []).join(' ')])
    }
  }
  return rows.map((r) => r.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')
}

const SPARE = 0.08 // keep about 8% empty seats for surprises

// Places needed: a wheelchair takes 2.
export const placesNeeded = (guests) => guests.reduce((s, g) => s + (g.tags?.includes('wheelchair') ? 2 : 1), 0)

// Add or remove tables so the hall fits the guest list. New tables are ordinary (mild) ones.
// Only ordinary tables are removed (never warm, accessible or near-the-stage ones), from the back first.
export function fitTables(tables, guests) {
  const need = Math.ceil(placesNeeded(guests) * (1 + SPARE))
  const seats = tables.reduce((s, t) => s + t.capacity, 0)
  const size = tables.length ? Math.round(seats / tables.length) : 10
  if (seats < need) {
    const out = [...tables]
    const cols = Math.max(1, ...tables.map((t) => t.x + 1), Math.min(11, Math.ceil(Math.sqrt(need / size) * 1.6)))
    const taken = new Set(tables.map((t) => `${t.x},${t.y}`))
    let have = seats, i = 0, n = Math.max(0, ...tables.map((t) => Number(t.name.match(/\d+/)?.[0]) || 0))
    while (have < need) {
      while (taken.has(`${i % cols},${Math.floor(i / cols)}`)) i++
      const x = i % cols, y = Math.floor(i / cols)
      taken.add(`${x},${y}`)
      out.push({ id: newId('t'), name: `Table ${++n}`, capacity: size, zone: 'mild', accessible: false, nearStage: false, x, y })
      have += size
    }
    return out
  }
  const plain = tables.filter((t) => t.zone === 'mild' && !t.accessible && !t.nearStage)
    .sort((a, b) => b.y - a.y || b.x - a.x)
  const drop = new Set()
  let have = seats
  for (const t of plain) {
    if (have - t.capacity < need) break
    drop.add(t.id); have -= t.capacity
  }
  return tables.filter((t) => !drop.has(t.id))
}

