import { familyColor, has } from '../model.js'

const CELL = 96, R = 27, SEAT_R = 5.5, SEAT_RING = 38
const PAD_X = 64, PAD_TOP = 54, PAD_BOTTOM = 30

// Bird's-eye view of the hall: cold main door on the left, angithis on the right,
// ramp at the front. Each dot around a table is a seat, coloured by family.
export const heatVar = (s) => (s == null ? null : s >= 97 ? 'var(--heat-5)' : s >= 93 ? 'var(--heat-4)' : s >= 88 ? 'var(--heat-3)' : s >= 80 ? 'var(--heat-2)' : 'var(--heat-1)')

export default function FloorPlan({ problem, plan, selected, onSelect, highlight, moved, added, heat }) {
  const byId = new Map(problem.guests.map((g) => [g.id, g]))
  const seated = new Map((plan?.explanation.tables || []).map((t) => [t.id, t.guests]))
  const cols = Math.max(1, ...problem.tables.map((t) => t.x + 1))
  const rows = Math.max(1, ...problem.tables.map((t) => t.y + 1))
  const W = PAD_X * 2 + cols * CELL
  const H = PAD_TOP + rows * CELL + PAD_BOTTOM
  const cx = (t) => PAD_X + t.x * CELL + CELL / 2
  const cy = (t) => PAD_TOP + t.y * CELL + CELL / 2

  return (
    <svg className="floor" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Floor plan with ${problem.tables.length} tables. Main door on the left, heaters on the right.`}>
      <defs>
        <linearGradient id="cold" x1="0" x2="1"><stop offset="0" stopColor="#bcd9ef" /><stop offset="1" stopColor="#bcd9ef" stopOpacity="0" /></linearGradient>
        <linearGradient id="hot" x1="1" x2="0"><stop offset="0" stopColor="#f7b57a" /><stop offset="1" stopColor="#f7b57a" stopOpacity="0" /></linearGradient>
      </defs>
      <rect x="1" y="1" width={W - 2} height={H - 2} rx="18" className="hall" />
      <rect x="2" y="2" width={PAD_X + CELL * 0.6} height={H - 4} rx="16" fill="url(#cold)" />
      <rect x={W - PAD_X - CELL * 0.6 - 2} y="2" width={PAD_X + CELL * 0.6} height={H - 4} rx="16" fill="url(#hot)" />

      <g className="landmark">
        <rect x="0" y={H / 2 - 34} width="10" height="68" rx="3" className="door" />
        <text transform={`translate(28 ${H / 2}) rotate(-90)`} textAnchor="middle">🚪 Main door · ❄ cold draught</text>
        <text transform={`translate(${W - 20} ${H / 2}) rotate(90)`} textAnchor="middle">Angithis (heaters) · warm side</text>
        <text x={W / 2} y="30" textAnchor="middle">🎤 Stage · ⭐ VIP tables near the stage · ♿ ramp to the front row</text>
        {Array.from({ length: rows }, (_, i) => (
          <text key={i} x={W - 48} y={PAD_TOP + i * CELL + CELL / 2 + 6} textAnchor="middle" className="fire" aria-hidden="true">🔥</text>
        ))}
      </g>

      {problem.tables.map((t) => {
        const guests = (seated.get(t.id) || []).map((id) => byId.get(id)).filter(Boolean)
        const slots = []
        let k = 0
        for (const g of guests) { slots.push({ g, k }); k += has(g, 'wheelchair') ? 2 : 1 }
        const angle = (i) => (2 * Math.PI * i) / t.capacity - Math.PI / 2
        const over = k > t.capacity
        const isSel = selected === t.id
        const hit = guests.some((g) => highlight?.has(g.id))
        const names = guests.map((g) => g.name).join(', ')
        return (
          <g key={t.id} className={`tbl zone-${t.zone} ${isSel ? 'sel' : ''} ${hit ? 'hit' : ''}`}
            transform={`translate(${cx(t)} ${cy(t)})`} onClick={() => onSelect(t.id)}
            role="button" tabIndex={0} aria-label={`${t.name}, ${t.zone}${t.accessible ? ', accessible' : ''}${t.nearStage ? ', near the stage' : ''}, ${k} of ${t.capacity} seats used`}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(t.id))}>
            <title>{`${t.name}${heat?.[t.id]?.score != null ? ` · happiness ${heat[t.id].score}/100` : ''} · ${t.zone}${t.accessible ? ' · accessible' : ''}${t.nearStage ? ' · near the stage' : ''} · ${k}/${t.capacity}${names ? `\n${names}` : ''}`}</title>
            <circle r={R + 15} className="halo" />
            <circle r={R} className={`top ${over ? 'over' : ''}`} style={heat?.[t.id]?.score != null ? { fill: heatVar(heat[t.id].score) } : undefined} />
            {heat?.[t.id]?.score != null
              ? <><text className="num small" dy="-5" textAnchor="middle">{t.name.replace(/^Table\s*/i, '')}</text>
                  <text className="num score" dy="12" textAnchor="middle">{heat[t.id].score}</text></>
              : <text className="num" dy="5" textAnchor="middle">{t.name.replace(/^Table\s*/i, '')}</text>}
            {t.accessible && <text className="acc" x={R - 2} y={-R + 4} textAnchor="middle" aria-hidden="true">♿</text>}
            {t.nearStage && <text className="acc" x={-R + 2} y={-R + 4} textAnchor="middle" aria-hidden="true">⭐</text>}
            {Array.from({ length: t.capacity }, (_, i) => (
              <circle key={`e${i}`} r={SEAT_R - 1} cx={SEAT_RING * Math.cos(angle(i))} cy={SEAT_RING * Math.sin(angle(i))} className="seat empty" />
            ))}
            {slots.map(({ g, k: i }) => {
              const wide = has(g, 'wheelchair')
              const a = wide ? (angle(i) + angle(i + 1)) / 2 : angle(i)
              const cls = ['seat', moved?.has(g.id) ? 'moved' : '', added?.has(g.id) ? 'added' : '', highlight?.has(g.id) ? 'found' : ''].join(' ')
              return (
                <circle key={g.id} r={wide ? SEAT_R + 2.5 : SEAT_R} cx={SEAT_RING * Math.cos(a)} cy={SEAT_RING * Math.sin(a)}
                  fill={familyColor(g.family)} className={cls} strokeDasharray={wide ? '2 1.5' : undefined} />
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
