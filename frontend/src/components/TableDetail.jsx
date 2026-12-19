import { useState } from 'react'
import { TAGS, ZONES, familyColor, has } from '../model.js'
import { heatVar } from './FloorPlan.jsx'

// The selected table: who sits there, their needs, and a "can't come" button per guest.
export default function TableDetail({ table, plan, problem, moved, added, quality, onDropOut, onClose }) {
  const [why, setWhy] = useState(null)
  const tq = quality?.tables[table.id]
  const byId = new Map(problem.guests.map((g) => [g.id, g]))
  const ids = plan?.explanation.tables.find((t) => t.id === table.id)?.guests || []
  const guests = ids.map((id) => byId.get(id)).filter(Boolean)
  const used = guests.reduce((s, g) => s + (has(g, 'wheelchair') ? 2 : 1), 0)

  return (
    <aside className="table-detail" aria-label={`${table.name} details`}>
      <header>
        <div>
          <h3>{table.name} {tq?.score != null && <span className="score-pill" style={{ background: heatVar(tq.score) }} title="Average happiness of the guests at this table">{tq.score}/100</span>}</h3>
          <p className="muted">{ZONES[table.zone].label}{table.accessible ? ' · ♿ accessible' : ''}{table.nearStage ? ' · ⭐ near the stage' : ''} · {used}/{table.capacity} places</p>
        </div>
        <button type="button" className="tag del" onClick={onClose} aria-label="Close">×</button>
      </header>
      {!plan && <p className="muted">Seat everyone to see who sits here.</p>}
      {plan && !guests.length && <p className="muted">Nobody is seated here.</p>}
      <ul className="seated">
        {guests.map((g) => {
          const gq = quality?.guests[g.id]
          const open = why === g.id
          return (
          <li key={g.id} className={`${moved.has(g.id) ? 'moved' : added.has(g.id) ? 'added' : ''} ${open ? 'open' : ''}`}>
            <span className="swatch" style={{ background: familyColor(g.family) }} />
            <span className="who">
              <span>{g.name} {TAGS.filter(([t]) => has(g, t)).map(([t, icon]) => <span key={t} title={t}>{icon}</span>)}</span>
              <span className="muted">{g.family}{moved.has(g.id) ? ' · moved here' : added.has(g.id) ? ' · new' : ''}</span>
            </span>
            {gq && <button type="button" className="why-btn" aria-expanded={open} onClick={() => setWhy(open ? null : g.id)}
              title="Why is this guest seated here?"><span className="score-pill" style={{ background: heatVar(gq.score) }}>{gq.score}</span> Why here?</button>}
            <button type="button" className="link danger" onClick={() => onDropOut(g.id)}>Can't come</button>
            {open && gq && (
              <ul className="why">
                {gq.good.map((r) => <li key={r} className="good">✓ {r}</li>)}
                {gq.bad.map((r) => <li key={r} className="bad">✗ {r}</li>)}
                {!gq.good.length && !gq.bad.length && <li className="muted">No special needs; any table is fine.</li>}
              </ul>
            )}
          </li>
          )
        })}
      </ul>
    </aside>
  )
}
