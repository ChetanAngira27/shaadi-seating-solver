import { useMemo, useState } from 'react'
import { TAGS, familyColor, groupByFamily, has, newId } from '../model.js'

export default function GuestsPanel({ guests, onChange }) {
  const [q, setQ] = useState('')
  const [famName, setFamName] = useState('')
  const [names, setNames] = useState('')
  const families = useMemo(() => groupByFamily(guests), [guests])
  const query = q.trim().toLowerCase()

  const toggleTag = (id, tag) => onChange(guests.map((g) => g.id !== id ? g
    : { ...g, tags: has(g, tag) ? g.tags.filter((t) => t !== tag) : [...(g.tags || []), tag] }))
  const remove = (id) => onChange(guests.filter((g) => g.id !== id))
  const removeFamily = (f) => onChange(guests.filter((g) => (g.family || 'No family') !== f))

  function addFamily(e) {
    e.preventDefault()
    const list = names.split('\n').map((s) => s.trim()).filter(Boolean)
    if (!famName.trim() || !list.length) return
    onChange([...guests, ...list.map((name) => ({ id: newId('g'), name, family: famName.trim(), tags: [] }))])
    setFamName(''); setNames('')
  }

  const count = (tag) => guests.filter((g) => has(g, tag)).length

  return (
    <div className="panel-body">
      <ul className="counts">
        <li><strong>{guests.length}</strong> guests</li>
        <li><strong>{families.size}</strong> families</li>
        <li><strong>{count('vip')}</strong> ⭐</li>
        <li><strong>{count('elderly')}</strong> 👵</li>
        <li><strong>{count('wheelchair')}</strong> ♿</li>
      </ul>
      <input className="search" type="search" placeholder="Find a guest or family…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a guest or family" />

      <div className="families">
        {[...families].map(([fam, members]) => {
          const shown = query ? members.filter((g) => g.name.toLowerCase().includes(query) || fam.toLowerCase().includes(query)) : members
          if (!shown.length) return null
          return (
            <details key={fam} open={!!query}>
              <summary>
                <span className="swatch" style={{ background: familyColor(fam) }} />
                <span className="fam-name">{fam}</span>
                <span className="muted">{members.length}{members.some((g) => has(g, 'vip')) ? ' · ⭐' : ''}{members.some((g) => has(g, 'elderly')) ? ' · 👵' : ''}{members.some((g) => has(g, 'wheelchair')) ? ' ♿' : ''}</span>
              </summary>
              <ul className="guest-list">
                {shown.map((g) => (
                  <li key={g.id}>
                    <span className="gname">{g.name}</span>
                    <span className="tags">
                      {TAGS.map(([tag, icon, help]) => (
                        <button key={tag} type="button" className={`tag ${has(g, tag) ? 'on' : ''}`} title={help}
                          aria-pressed={has(g, tag)} aria-label={`${help} for ${g.name}`} onClick={() => toggleTag(g.id, tag)}>{icon}</button>
                      ))}
                      <button type="button" className="tag del" title="Remove guest" aria-label={`Remove ${g.name}`} onClick={() => remove(g.id)}>×</button>
                    </span>
                  </li>
                ))}
              </ul>
              <button type="button" className="link danger" onClick={() => removeFamily(fam)}>Remove whole family</button>
            </details>
          )
        })}
      </div>

      <form className="add-form" onSubmit={addFamily}>
        <h4>Add a family</h4>
        <input placeholder="Family name, e.g. Kapoor family" value={famName} onChange={(e) => setFamName(e.target.value)} aria-label="Family name" />
        <textarea rows={3} placeholder={'One name per line\nKamla Kapoor (Dadi)\nAmit Kapoor'} value={names} onChange={(e) => setNames(e.target.value)} aria-label="Guest names, one per line" />
        <button type="submit" className="btn small">Add family</button>
        <p className="muted">Then tap 👵 ♿ 🧒 🔥 next to a name to mark their needs.</p>
      </form>
    </div>
  )
}
