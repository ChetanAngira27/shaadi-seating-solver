import { useEffect, useMemo, useState } from 'react'
import { sampleWedding } from '@solver/sample.js'
import { getPlan, solvePlan } from './api.js'
import { seatingCsv } from './model.js'
import FloorPlan from './components/FloorPlan.jsx'
import GuestsPanel from './components/GuestsPanel.jsx'
import TablesPanel from './components/TablesPanel.jsx'
import RulesPanel from './components/RulesPanel.jsx'
import Results from './components/Results.jsx'
import TableDetail from './components/TableDetail.jsx'
import LateRsvp from './components/LateRsvp.jsx'
import CommandBar from './components/CommandBar.jsx'
import GuestQr from './components/GuestQr.jsx'
import { quality } from '@solver/quality.js'

const SERVICES = ['AWS Amplify', 'Step Functions', 'Lambda', 'DynamoDB']
const sig = (p) => JSON.stringify([p.guests, p.tables, p.rules])

export default function App() {
  const [problem, setProblem] = useState(() => sampleWedding())
  const [plan, setPlan] = useState(null)
  const [tab, setTab] = useState('guests')
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState('')
  const [started, setStarted] = useState(0)
  const [error, setError] = useState(null)
  const [showLate, setShowLate] = useState(false)
  const [find, setFind] = useState('')
  const [view, setView] = useState('zones')
  const [showQr, setShowQr] = useState(false)

  // ?plan=<id> reopens a saved plan from DynamoDB.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('plan')
    if (!id) return
    setBusy('Loading the saved plan…')
    getPlan(id)
      .then((p) => { setProblem(p.problem); setPlan(p) })
      .catch((e) => setError({ message: e.message }))
      .finally(() => setBusy(''))
  }, [])

  const dirty = plan && sig(plan.problem) !== sig(problem)
  const q = useMemo(() => (plan ? quality(plan.problem, plan.assignment) : null), [plan])
  const repair = plan?.mode === 'repair'
  const moved = useMemo(() => new Set(repair ? plan.explanation.moved.map((m) => m.id) : []), [plan, repair])
  const added = useMemo(() => new Set(repair ? plan.explanation.added : []), [plan, repair])
  const highlight = useMemo(() => {
    const q = find.trim().toLowerCase()
    return q.length < 2 ? null : new Set(problem.guests.filter((g) => g.name.toLowerCase().includes(q)).map((g) => g.id))
  }, [find, problem.guests])

  async function run(body, label) {
    setBusy(label); setStarted(Date.now()); setError(null)
    try {
      const p = await solvePlan(body)
      setPlan(p)
      history.replaceState(null, '', `?plan=${p.planId}`)
    } catch (e) {
      setError({ message: e.message, errors: e.errors, warnings: e.warnings })
    } finally {
      setBusy('')
    }
  }

  const seatEveryone = (p = problem) => run(p, 'Seating everyone')
  const keepSeats = (p = problem) => run({ ...p, previous: { assignment: plan.assignment }, parentPlanId: plan.planId }, 'Updating the plan, keeping place cards')

  function onLateRsvp(guests) {
    const next = { ...problem, guests: [...problem.guests, ...guests] }
    setProblem(next); setShowLate(false)
    keepSeats(next)
  }

  function onDropOut(id) {
    const next = {
      ...problem,
      guests: problem.guests.filter((g) => g.id !== id),
      rules: {
        apart: problem.rules.apart.filter((p) => !p.includes(id)),
        together: problem.rules.together.filter((p) => !p.includes(id)),
      },
    }
    setProblem(next)
    if (plan) keepSeats(next)
  }

  // A plain-language command changed the problem (or asked for an action).
  function onCommand(r) {
    if (r.find) { setFind(r.find); return }
    setProblem(r.problem)
    if (r.action === 'seat') seatEveryone(r.problem)
    else if (plan && (r.dropOut || r.added)) keepSeats(r.problem)
  }

  function downloadCsv() {
    const blob = new Blob([seatingCsv(problem, plan)], { type: 'text/csv' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'seating-plan.csv' })
    a.click(); URL.revokeObjectURL(a.href)
  }

  function startOver(empty) {
    setPlan(null); setSelected(null); setError(null)
    history.replaceState(null, '', location.pathname)
    setProblem(empty ? { guests: [], tables: sampleWedding().tables, rules: { apart: [], together: [] }, options: { kidsTable: false } } : sampleWedding())
  }

  const table = problem.tables.find((t) => t.id === selected)

  return (
    <>
      <header className="site">
        <div className="brand">
          <span className="logo" aria-hidden="true">🪔</span>
          <div>
            <h1>Shaadi Seating <em>Solver</em></h1>
            <p>Grandparents out of the draught, room for wheelchairs, the two uncles apart, and calm when the Malhotras RSVP at the last minute.</p>
          </div>
        </div>
        <ul className="services" aria-label="Built with">{SERVICES.map((s) => <li key={s}>{s}</li>)}</ul>
      </header>

      <div className="toolbar">
        <div className="toolbar-main">
          {!plan || !dirty
            ? <button className="btn big" onClick={() => seatEveryone()} disabled={!!busy}>{plan ? '↻ Seat everyone again' : '✨ Seat everyone'}</button>
            : <>
                <button className="btn big" onClick={() => keepSeats()} disabled={!!busy}>Update plan, keep place cards</button>
                <button className="btn ghost" onClick={() => seatEveryone()} disabled={!!busy}>Start the plan fresh</button>
              </>}
          {plan && <button className="btn gold" onClick={() => setShowLate(true)} disabled={!!busy}>💌 Late RSVP</button>}
          {dirty && <span className="dirty">You changed the guest list; the plan below is from before.</span>}
        </div>
        <div className="toolbar-side">
          {plan && <button className="btn ghost small" onClick={downloadCsv}>⬇ Seating CSV</button>}
          {plan && <button className="btn ghost small" onClick={() => window.print()}>🖨 Table lists</button>}
          {plan && <button className="btn ghost small" onClick={() => setShowQr(true)}>📱 Guest QR</button>}
          <button className="btn ghost small" onClick={() => startOver(false)}>Sample wedding</button>
          <button className="btn ghost small" onClick={() => startOver(true)}>Empty guest list</button>
        </div>
      </div>

      {error && (
        <div className="notice bad" role="alert">
          <h4>{error.message}</h4>
          {error.errors?.length > 0 && <ul>{error.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
      )}

      <main className="layout">
        <aside className="sidebar">
          <div className="tabs" role="tablist">
            {[['guests', `Guests (${problem.guests.length})`], ['tables', `Tables (${problem.tables.length})`], ['rules', `Rules (${problem.rules.apart.length + problem.rules.together.length})`]].map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>
          {tab === 'guests' && <GuestsPanel guests={problem.guests} onChange={(guests) => setProblem({ ...problem, guests })} />}
          {tab === 'tables' && <TablesPanel tables={problem.tables} guests={problem.guests} onChange={(tables) => setProblem({ ...problem, tables })} />}
          {tab === 'rules' && <RulesPanel rules={problem.rules} guests={problem.guests} onChange={(rules) => setProblem({ ...problem, rules })}
            options={problem.options || {}} onOptions={(options) => setProblem({ ...problem, options })} />}
        </aside>

        <section className="stage">
          <CommandBar problem={problem} onApply={onCommand} disabled={!!busy} />
          <div className="card plan-card">
            <div className="plan-head">
              <h2>The hall</h2>
              <input className="search" type="search" placeholder="Where is… (type a name)" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a guest on the floor plan" />
              {q && (
                <div className="seg" role="group" aria-label="Colour tables by">
                  <button type="button" className={view === 'zones' ? 'on' : ''} aria-pressed={view === 'zones'} onClick={() => setView('zones')}>Zones</button>
                  <button type="button" className={view === 'heat' ? 'on' : ''} aria-pressed={view === 'heat'} onClick={() => setView('heat')}>Happiness heatmap</button>
                </div>
              )}
              <ul className="legend" aria-label="Legend">
                {view === 'heat' && q
                  ? <><li><span className="key" style={{ background: 'var(--heat-5)' }} />97+</li><li><span className="key" style={{ background: 'var(--heat-4)' }} />93+</li>
                      <li><span className="key" style={{ background: 'var(--heat-3)' }} />88+</li><li><span className="key" style={{ background: 'var(--heat-2)' }} />80+</li>
                      <li><span className="key" style={{ background: 'var(--heat-1)' }} />below 80</li></>
                  : <><li><span className="key warm" />Warm</li><li><span className="key mild" />Mild</li><li><span className="key draughty" />Draughty</li></>}
                <li><span className="key dot" />Seat (colour = family)</li>
                {repair && <li><span className="key moved" />Moved</li>}
                {repair && <li><span className="key added" />New</li>}
              </ul>
            </div>
            <div className="plan-wrap">
              <FloorPlan problem={problem} plan={plan} selected={selected} onSelect={setSelected}
                highlight={highlight} moved={moved} added={added} heat={view === 'heat' && q ? q.tables : null} />
              {busy && (
                <div className="busy" role="status" aria-live="polite">
                  <div className="spinner" aria-hidden="true" />
                  <strong>{busy}…</strong>
                  <span className="muted">AWS Step Functions is running 4 solvers in parallel on Lambda</span>
                  <Elapsed since={started} />
                </div>
              )}
            </div>
            {!plan && !busy && <p className="hint">Press <strong>Seat everyone</strong> to seat all {problem.guests.length} guests. Click any table to see who sits there.</p>}
          </div>

          {table && <TableDetail table={table} plan={plan} problem={problem} moved={moved} added={added} quality={q}
            onDropOut={onDropOut} onClose={() => setSelected(null)} />}

          {plan && <Results plan={plan} problem={plan.problem} quality={q} />}
        </section>
      </main>

      {plan && (
        <section className="print-only" aria-hidden="true">
          <h1>Seating plan</h1>
          {plan.explanation.tables.filter((t) => t.guests.length).map((t) => (
            <div key={t.id} className="print-table">
              <h3>{t.name} <small>({t.zone}{t.accessible ? ', accessible' : ''}{t.nearStage ? ', near the stage' : ''})</small></h3>
              <ol>{t.guests.map((id) => <li key={id}>{plan.problem.guests.find((g) => g.id === id)?.name}</li>)}</ol>
            </div>
          ))}
        </section>
      )}

      {showQr && plan && <GuestQr planId={plan.planId} onClose={() => setShowQr(false)} />}
      {showLate && <LateRsvp busy={!!busy} onSubmit={onLateRsvp} onClose={() => setShowLate(false)} />}

      <footer className="muted">Made for every family that has two uncles who shouldn't share a table.</footer>
    </>
  )
}

function Elapsed({ since }) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t) }, [])
  return <span className="elapsed">{((Date.now() - since) / 1000).toFixed(1)} s</span>
}
