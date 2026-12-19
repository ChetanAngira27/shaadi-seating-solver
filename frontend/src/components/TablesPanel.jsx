import { ZONES, newId } from '../model.js'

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

export default function TablesPanel({ tables, guests = [], onChange }) {
  const update = (id, patch) => onChange(tables.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  const remove = (id) => onChange(tables.filter((t) => t.id !== id))

  function addTable() {
    const cols = Math.max(1, ...tables.map((t) => t.x + 1))
    const taken = new Set(tables.map((t) => `${t.x},${t.y}`))
    let i = 0
    while (taken.has(`${i % cols},${Math.floor(i / cols)}`)) i++
    const x = i % cols, y = Math.floor(i / cols)
    onChange([...tables, { id: newId('t'), name: `Table ${tables.length + 1}`, capacity: 10, zone: 'mild', accessible: false, nearStage: false, x, y }])
  }

  const seats = tables.reduce((s, t) => s + t.capacity, 0)
  const by = (z) => tables.filter((t) => t.zone === z).reduce((s, t) => s + t.capacity, 0)

  return (
    <div className="panel-body">
      <ul className="counts">
        <li><strong>{tables.length}</strong> tables</li>
        <li><strong>{seats}</strong> seats</li>
        <li><strong>{by('warm')}</strong> warm</li>
        <li><strong>{by('draughty')}</strong> draughty</li>
        <li><strong>{tables.filter((t) => t.nearStage).reduce((s, t) => s + t.capacity, 0)}</strong> near stage</li>
      </ul>
      {(() => {
        const need = placesNeeded(guests)
        const fitted = fitTables(tables, guests)
        const diff = fitted.length - tables.length
        const short = seats < need
        return (
          <div className={`fit ${short ? 'short' : diff === 0 ? 'ok' : ''}`} role="status">
            <p>{guests.length} guests need <strong>{need}</strong> places{need > guests.length ? ' (a wheelchair takes 2)' : ''}; the hall has <strong>{seats}</strong> seats.
              {short ? ` ${need - seats} short!` : diff === 0 ? ' Good fit ✓' : ` ${seats - need} spare.`}</p>
            {diff !== 0 && (
              <button type="button" className="btn small" onClick={() => onChange(fitted)}>
                {diff > 0 ? `+ Add ${diff} table${diff === 1 ? '' : 's'} to fit everyone` : `− Remove ${-diff} spare table${diff === -1 ? '' : 's'}`}
              </button>
            )}
          </div>
        )
      })()}
      <p className="muted">Tip: click a table on the floor plan to see who sits there.</p>
      <table className="tables-edit">
        <thead><tr><th>Table</th><th>Seats</th><th>Where</th><th title="Wheelchair-accessible">♿</th><th title="Near the stage (VIP tables)">⭐</th><th /></tr></thead>
        <tbody>
          {tables.map((t) => (
            <tr key={t.id}>
              <td><input value={t.name} onChange={(e) => update(t.id, { name: e.target.value })} aria-label="Table name" /></td>
              <td><input type="number" min="2" max="30" value={t.capacity} onChange={(e) => update(t.id, { capacity: Math.max(2, Math.min(30, Number(e.target.value) || 2)) })} aria-label={`Seats at ${t.name}`} /></td>
              <td>
                <select value={t.zone} onChange={(e) => update(t.id, { zone: e.target.value })} aria-label={`Where is ${t.name}`}>
                  {Object.entries(ZONES).map(([z, { short }]) => <option key={z} value={z}>{short}</option>)}
                </select>
              </td>
              <td><input type="checkbox" checked={t.accessible} onChange={(e) => update(t.id, { accessible: e.target.checked })} aria-label={`${t.name} is wheelchair-accessible`} /></td>
              <td><input type="checkbox" checked={!!t.nearStage} onChange={(e) => update(t.id, { nearStage: e.target.checked })} aria-label={`${t.name} is near the stage`} /></td>
              <td><button type="button" className="tag del" onClick={() => remove(t.id)} aria-label={`Remove ${t.name}`}>×</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn small ghost" onClick={addTable}>+ Add a table</button>
    </div>
  )
}
