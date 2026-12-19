import { useEffect, useMemo, useState } from 'react'
import { getPlan } from '../api.js'
import { ZONES, familyColor } from '../model.js'
import FloorPlan from './FloorPlan.jsx'

// The page guests see after scanning the QR code at the entrance (?find=<planId>).
export default function SeatFinder({ planId }) {
  const [plan, setPlan] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(null)

  useEffect(() => {
    getPlan(planId).then(setPlan).catch(() => setError('This seating plan could not be found. Please ask at the entrance.'))
  }, [planId])

  const matches = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!plan || s.length < 2) return []
    return plan.problem.guests.filter((g) => g.name.toLowerCase().includes(s) || g.family?.toLowerCase().includes(s)).slice(0, 8)
  }, [q, plan])

  const guest = plan && pick ? plan.problem.guests.find((g) => g.id === pick) : null
  const table = guest ? plan.problem.tables.find((t) => t.id === plan.assignment[guest.id]) : null
  const mates = table ? plan.problem.guests.filter((g) => g.id !== guest.id && plan.assignment[g.id] === table.id) : []

  return (
    <div className="finder">
      <header className="finder-head">
        <span className="logo" aria-hidden="true">🪔</span>
        <h1>Find your seat</h1>
        <p className="muted">Swagat hai! Type your name to see your table.</p>
      </header>
      {error && <p className="notice bad">{error}</p>}
      {!plan && !error && <p className="muted center">Loading the seating plan…</p>}
      {plan && (
        <>
          <input className="finder-input" type="search" autoFocus placeholder="Your name (e.g. Zoya)" value={q}
            onChange={(e) => { setQ(e.target.value); setPick(null) }} aria-label="Your name" />
          {!guest && q.trim().length >= 2 && (
            <ul className="finder-list">
              {matches.map((g) => (
                <li key={g.id}><button type="button" onClick={() => setPick(g.id)}>
                  <span className="swatch" style={{ background: familyColor(g.family) }} />
                  <span><strong>{g.name}</strong><br /><span className="muted">{g.family}</span></span>
                </button></li>
              ))}
              {!matches.length && <li className="muted">No guest by that name. Please ask at the entrance.</li>}
            </ul>
          )}
          {guest && table && (
            <section className="finder-result" aria-live="polite">
              <p className="muted">{guest.name}, you're at</p>
              <p className="finder-table">{table.name}</p>
              <p className="muted">{ZONES[table.zone]?.label}{table.accessible ? ' · ♿ accessible' : ''}{table.nearStage ? ' · ⭐ near the stage' : ''}</p>
              {mates.length > 0 && <p className="finder-mates">With {mates.slice(0, 6).map((g) => g.name.split(' (')[0]).join(', ')}{mates.length > 6 ? ` and ${mates.length - 6} more` : ''}.</p>}
              <div className="finder-map">
                <FloorPlan problem={plan.problem} plan={plan} selected={table.id} onSelect={() => {}} highlight={new Set([guest.id])} />
              </div>
              <button type="button" className="btn ghost" onClick={() => { setPick(null); setQ('') }}>Find someone else</button>
            </section>
          )}
        </>
      )}
    </div>
  )
}
