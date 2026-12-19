import { useEffect, useRef, useState } from 'react'
import { lateRsvpFamily } from '@solver/sample.js'
import { TAGS, newId } from '../model.js'

const blank = () => ({ name: '', tags: [] })

// "The Malhotras just confirmed!": add a family and fix the plan without reshuffling everyone.
export default function LateRsvp({ onSubmit, onClose, busy }) {
  const [family, setFamily] = useState('')
  const [members, setMembers] = useState([blank(), blank()])
  const ref = useRef(null)
  useEffect(() => { ref.current?.showModal() }, [])

  const fillExample = () => {
    const ex = lateRsvpFamily()
    setFamily(ex[0].family)
    setMembers(ex.map((g) => ({ name: g.name, tags: g.tags })))
  }
  const set = (i, patch) => setMembers(members.map((m, j) => (j === i ? { ...m, ...patch } : m)))
  const toggle = (i, tag) => set(i, { tags: members[i].tags.includes(tag) ? members[i].tags.filter((t) => t !== tag) : [...members[i].tags, tag] })

  function submit(e) {
    e.preventDefault()
    const list = members.filter((m) => m.name.trim())
    if (!family.trim() || !list.length) return
    onSubmit(list.map((m) => ({ id: newId('g'), name: m.name.trim(), family: family.trim(), tags: m.tags })))
  }

  return (
    <dialog ref={ref} className="modal" onClose={onClose} aria-labelledby="late-title">
      <form onSubmit={submit}>
        <header>
          <h3 id="late-title">💌 Late RSVP</h3>
          <button type="button" className="tag del" onClick={() => ref.current.close()} aria-label="Close">×</button>
        </header>
        <p className="muted">A family confirmed at the last minute. We'll seat them and change as few existing place cards as possible.</p>
        <button type="button" className="link" onClick={fillExample}>Use an example: the Malhotra family (6, Nani uses a wheelchair)</button>
        <label className="field">Family name<input value={family} onChange={(e) => setFamily(e.target.value)} placeholder="Malhotra family" required /></label>
        <ul className="members">
          {members.map((m, i) => (
            <li key={i}>
              <input value={m.name} onChange={(e) => set(i, { name: e.target.value })} placeholder={`Guest ${i + 1}`} aria-label={`Guest ${i + 1} name`} />
              {TAGS.map(([tag, icon, help]) => (
                <button key={tag} type="button" className={`tag ${m.tags.includes(tag) ? 'on' : ''}`} title={help}
                  aria-pressed={m.tags.includes(tag)} aria-label={help} onClick={() => toggle(i, tag)}>{icon}</button>
              ))}
            </li>
          ))}
        </ul>
        <button type="button" className="link" onClick={() => setMembers([...members, blank()])}>+ Another person</button>
        <footer>
          <button type="button" className="btn ghost" onClick={() => ref.current.close()}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Updating…' : 'Seat them'}</button>
        </footer>
      </form>
    </dialog>
  )
}
