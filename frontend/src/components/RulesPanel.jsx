import { useState } from 'react'

function PairList({ title, help, pairs, guests, onChange, verb }) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const name = (id) => guests.find((g) => g.id === id)?.name || '(removed guest)'
  const sorted = [...guests].sort((x, y) => x.name.localeCompare(y.name))
  const options = sorted.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)

  return (
    <section className="rule-block">
      <h4>{title}</h4>
      <p className="muted">{help}</p>
      <ul className="pairs">
        {pairs.map(([x, y], i) => (
          <li key={`${x}-${y}-${i}`}>
            <span>{name(x)} <em>{verb}</em> {name(y)}</span>
            <button type="button" className="tag del" aria-label="Remove rule" onClick={() => onChange(pairs.filter((_, j) => j !== i))}>×</button>
          </li>
        ))}
        {!pairs.length && <li className="muted">No rules yet.</li>}
      </ul>
      <div className="pair-add">
        <select value={a} onChange={(e) => setA(e.target.value)} aria-label={`${title}: first guest`}><option value="">Choose a guest…</option>{options}</select>
        <select value={b} onChange={(e) => setB(e.target.value)} aria-label={`${title}: second guest`}><option value="">…and another</option>{options}</select>
        <button type="button" className="btn small" disabled={!a || !b || a === b}
          onClick={() => { onChange([...pairs, [a, b]]); setA(''); setB('') }}>Add</button>
      </div>
    </section>
  )
}

export default function RulesPanel({ rules, guests, onChange, options, onOptions }) {
  const kids = guests.filter((g) => g.tags?.includes('child')).length
  return (
    <div className="panel-body">
      <section className="rule-block">
        <h4>Children</h4>
        <label className="switch">
          <input type="checkbox" checked={!!options.kidsTable} onChange={(e) => onOptions({ ...options, kidsTable: e.target.checked })} />
          <span><strong>🧒 Kids' table</strong>: seat all {kids} children together at their own tables (still away from the door).
            Off: children sit with their parents.</span>
        </label>
      </section>
      <PairList title="Keep apart" verb="≠" help="Never at the same table, like those two uncles." pairs={rules.apart} guests={guests}
        onChange={(apart) => onChange({ ...rules, apart })} />
      <PairList title="Keep together" verb="+" help="Always at the same table, even if they're from different families." pairs={rules.together} guests={guests}
        onChange={(together) => onChange({ ...rules, together })} />
      <section className="rule-block">
        <h4>Always applied</h4>
        <ul className="always">
          <li>👵 Grandparents are never seated by the door; warm tables go to families with grandparents first.</li>
          <li>♿ Wheelchair users sit at accessible tables and take two places.</li>
          <li>⭐ VIP guests (close family, special guests) get the tables near the stage first.</li>
          <li>👨‍👩‍👧 Families sit together where they fit.</li>
          <li>🧒 Small children are kept away from the draught{options.kidsTable ? ', together at the kids\' tables' : ''}.</li>
          <li>✉️ After a late RSVP, as few place cards as possible change.</li>
        </ul>
      </section>
    </div>
  )
}
