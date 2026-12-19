import { useState } from 'react'
import { EXAMPLES, runCommand } from '../commands.js'

// Type what you want in plain English or Hinglish; it becomes a change to the plan.
export default function CommandBar({ problem, onApply, disabled }) {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState(null)

  function submit(value = text) {
    if (!value.trim()) return
    try {
      const r = runCommand(value, problem)
      setMsg({ ok: true, text: r.message })
      setText('')
      onApply(r)
    } catch (e) {
      setMsg({ ok: false, text: e.message })
    }
  }

  return (
    <div className="card command">
      <form onSubmit={(e) => { e.preventDefault(); submit() }}>
        <label htmlFor="cmd" className="cmd-label">💬 Tell the planner</label>
        <input id="cmd" value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} autoComplete="off"
          placeholder='e.g. "keep Bade Mama and Chacha ji apart" or "Aman aur Zoya saath"' />
        <button className="btn" disabled={disabled || !text.trim()}>Do it</button>
      </form>
      <div className="chips" aria-label="Examples">
        {EXAMPLES.map((ex) => <button key={ex} type="button" className="chip" disabled={disabled} onClick={() => setText(ex)}>{ex}</button>)}
      </div>
      {msg && <p className={`cmd-msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
    </div>
  )
}
