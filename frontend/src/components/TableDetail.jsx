import { TAGS, ZONES, familyColor, has } from '../model.js'

// The selected table: who sits there, their needs, and a "can't come" button per guest.
export default function TableDetail({ table, plan, problem, moved, added, onDropOut, onClose }) {
  const byId = new Map(problem.guests.map((g) => [g.id, g]))
  const ids = plan?.explanation.tables.find((t) => t.id === table.id)?.guests || []
  const guests = ids.map((id) => byId.get(id)).filter(Boolean)
  const used = guests.reduce((s, g) => s + (has(g, 'wheelchair') ? 2 : 1), 0)

  return (
    <aside className="table-detail" aria-label={`${table.name} details`}>
      <header>
        <div>
          <h3>{table.name}</h3>
          <p className="muted">{ZONES[table.zone].label}{table.accessible ? ' · ♿ accessible' : ''}{table.nearStage ? ' · ⭐ near the stage' : ''} · {used}/{table.capacity} places</p>
        </div>
        <button type="button" className="tag del" onClick={onClose} aria-label="Close">×</button>
      </header>
      {!plan && <p className="muted">Seat everyone to see who sits here.</p>}
      {plan && !guests.length && <p className="muted">Nobody is seated here.</p>}
      <ul className="seated">
        {guests.map((g) => (
          <li key={g.id} className={moved.has(g.id) ? 'moved' : added.has(g.id) ? 'added' : ''}>
            <span className="swatch" style={{ background: familyColor(g.family) }} />
            <span className="who">
              <span>{g.name} {TAGS.filter(([t]) => has(g, t)).map(([t, icon]) => <span key={t} title={t}>{icon}</span>)}</span>
              <span className="muted">{g.family}{moved.has(g.id) ? ' · moved here' : added.has(g.id) ? ' · new' : ''}</span>
            </span>
            <button type="button" className="link danger" onClick={() => onDropOut(g.id)}>Can't come</button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
