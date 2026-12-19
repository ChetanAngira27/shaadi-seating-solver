// What the plan achieved, what it couldn't do (and why), and how AWS solved it.
export default function Results({ plan, problem, quality }) {
  const e = plan.explanation
  const s = e.stats
  const wheel = problem.guests.filter((g) => g.tags?.includes('wheelchair'))
  const accessible = new Set(problem.tables.filter((t) => t.accessible).map((t) => t.id))
  const wheelOk = wheel.filter((g) => accessible.has(plan.assignment[g.id])).length
  const draughty = new Set(problem.tables.filter((t) => t.zone === 'draughty').map((t) => t.id))
  const elderInDraught = problem.guests.filter((g) => g.tags?.includes('elderly') && draughty.has(plan.assignment[g.id])).length
  const byRound = plan.attempts.reduce((m, a) => m.set(a.round, [...(m.get(a.round) || []), a]), new Map())

  return (
    <section className="results">
      {plan.mode === 'repair' && (
        <div className="repair-banner" role="status">
          <strong>Plan updated.</strong> {e.added.length} new guest{e.added.length === 1 ? '' : 's'} seated · {' '}
          {e.moved.length === 0 ? 'no existing place cards change ✓' : `${e.moved.length} place card${e.moved.length === 1 ? '' : 's'} change:`}
          {e.moved.length > 0 && (
            <ul>{e.moved.map((m) => <li key={m.id}>{m.name}: {m.from} → {m.to}</li>)}</ul>
          )}
        </div>
      )}

      {quality && (
        <div className="quality" role="status">
          <div className="gauge" style={{ '--pct': `${quality.score}%` }} aria-hidden="true"><span>{quality.score}</span></div>
          <div>
            <h3>Seating quality: {quality.score}/100</h3>
            <p className="muted">{quality.happy} of {quality.total} guests got everything they could want. Every guest is scored from 100 (all their needs and
              wishes met) down, and each table is the average. Switch the floor plan to <strong>Happiness heatmap</strong> to see weak spots,
              and click a table, then <strong>Why here?</strong>, for any guest's reasons.</p>
          </div>
        </div>
      )}
      <div className="stats">
        <div className={`stat ${e.broken.length ? 'bad' : 'good'}`}>
          <strong>{e.broken.length === 0 ? '✓' : e.broken.length}</strong>
          <span>{e.broken.length === 0 ? 'All hard rules met' : 'hard rules broken'}</span>
        </div>
        <div className={`stat ${elderInDraught ? 'bad' : 'good'}`}>
          <strong>{s.elderly}</strong>
          <span>grandparents, {elderInDraught ? `${elderInDraught} by the door` : 'none by the door'} · {s.elderlyWarm} at warm tables</span>
        </div>
        <div className="stat"><strong>{s.familiesTogether}/{s.families}</strong><span>families at one table (or the fewest their size allows)</span></div>
        {s.kidsTable && s.children > 0 && <div className="stat good"><strong>{s.children}</strong><span>🧒 children together at {s.kidsTables} kids' table{s.kidsTables === 1 ? '' : 's'}</span></div>}
        {s.vip > 0 && <div className={`stat ${s.vipFront === s.vip ? 'good' : ''}`}><strong>{s.vipFront}/{s.vip}</strong><span>⭐ VIP guests near the stage</span></div>}
        <div className={`stat ${wheelOk === wheel.length ? 'good' : 'bad'}`}><strong>{wheelOk}/{wheel.length}</strong><span>wheelchair users at accessible tables</span></div>
      </div>

      {e.broken.length > 0 && (
        <div className="notice bad"><h4>Rules that couldn't be met</h4><ul>{e.broken.map((b) => <li key={b}>{b}</li>)}</ul></div>
      )}
      {(e.unmet.length > 0 || plan.warnings?.length > 0) && (
        <div className="notice"><h4>Good to know</h4><ul>{[...(plan.warnings || []), ...e.unmet].map((u) => <li key={u}>{u}</li>)}</ul></div>
      )}

      <details className="how">
        <summary>How AWS solved it</summary>
        <p className="muted">
          AWS Step Functions checked the guest list, then ran <strong>{plan.attempts.length}</strong> solver
          attempts as parallel AWS Lambda functions, each starting from a different random seed, kept the best, and saved
          the plan to DynamoDB as <code>{plan.planId}</code>{plan.parentPlanId ? <> (an update of <code>{plan.parentPlanId}</code>)</> : null}.
        </p>
        {[...byRound].map(([round, list]) => (
          <table key={round} className="attempts">
            <caption>{byRound.size > 1 ? `Round ${round}${round > 1 ? ' (3× more search, because a rule was still broken)' : ''}` : 'Parallel attempts'}</caption>
            <thead><tr><th>Seed</th><th>Score (lower is better)</th><th>Rules broken</th><th>Time</th></tr></thead>
            <tbody>
              {list.map((a) => (
                <tr key={`${round}-${a.seed}`} className={a.seed === plan.best.seed && round === Math.max(...byRound.keys()) ? 'best' : ''}>
                  <td>{a.seed}</td><td>{a.cost}</td><td>{a.hard}</td><td>{(a.ms / 1000).toFixed(1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </details>
    </section>
  )
}
