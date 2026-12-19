// Plain-language commands for the planner, in English or Hinglish, all in the browser:
//   "keep Bade Mama and Chacha ji apart", "Aman aur Zoya saath", "make the Kapoor family VIP",
//   "Nani uses a wheelchair", "the Mehtas can't come", "add 3 tables", "kids table on",
//   "where is Zoya", "seat everyone".
// runCommand(text, problem) -> { problem?, action?, find?, message } or throws Error(message).
import { fitTables, newId } from './model.js'

export const EXAMPLES = [
  'keep Bade Mama and Chacha ji apart',
  'Aman aur Zoya saath',
  'make the Kapoor family VIP',
  'the Mehta family can\'t come',
  'kids table on',
  'add 3 tables',
  'where is Zoya',
  'seat everyone',
]

const TAG_WORDS = [
  ['vip', /^(an? )?(vip|v\.i\.p\.?|very important|special guests?)$/],
  ['wheelchair', /^(in )?(an? )?wheelchair( users?)?$/],
  ['elderly', /^(an? )?(elderly|old|senior( citizens?)?|grandparents?|dadi|nani|dadaji|nana ji)$/],
  ['child', /^(an? )?(child|children|kids?|bachch?[ae])$/],
  ['prefersWarm', /^(feeling )?(cold|warm)$/],
]
const tagLabel = { vip: '⭐ VIP', wheelchair: '♿ wheelchair user', elderly: '👵 elderly', child: '🧒 child', prefersWarm: '🔥 wants a warm table' }

const clean = (s) => s.toLowerCase().replace(/[’`]/g, "'").replace(/[.!?,;]+$/g, '').replace(/\s+/g, ' ').trim()

// Turn a phrase into guests: a family ("the Kapoor family", "the Kapoors") or one guest ("Zoya").
export function resolve(phrase, guests) {
  let p = clean(phrase).replace(/^(the|all|sab|saare)\s+/, '').replace(/^(mr|mrs|ms|dr)\.? /, '')
  const famWord = /\s+(family|families|parivar|ka parivar|ke log|log|walon|wale)$/
  const wantsFamily = famWord.test(p)
  p = p.replace(famWord, '').replace(/'s$/, '').trim()
  if (!p) throw new Error('Whom do you mean? Try a name, like "Zoya" or "the Kapoor family".')
  const families = [...new Set(guests.map((g) => g.family).filter(Boolean))]
  const famKey = (f) => f.toLowerCase().replace(/ family$/, '')
  const famMatch = (q) => families.filter((f) => famKey(f) === q || famKey(f) === q.replace(/s$/, '') || famKey(f) === q.replace(/es$/, ''))
  const asFamily = (f) => ({ kind: 'family', label: f, ids: guests.filter((g) => g.family === f).map((g) => g.id) })

  if (wantsFamily || /s$/.test(p)) {
    const fs = famMatch(p)
    if (fs.length === 1) return asFamily(fs[0])
  }
  const words = p.split(' ')
  const hits = guests.filter((g) => {
    const n = g.name.toLowerCase()
    return words.every((w) => new RegExp(`(^|[^a-z])${w.replace(/[^a-z0-9]/g, '')}`).test(n))
  })
  if (hits.length === 1) return { kind: 'guest', label: hits[0].name, ids: [hits[0].id] }
  const fs = famMatch(p)
  if (fs.length === 1) return asFamily(fs[0])
  if (!hits.length) throw new Error(`No guest or family called "${phrase.trim()}".`)
  const exact = hits.filter((g) => g.name.toLowerCase() === p)
  if (exact.length === 1) return { kind: 'guest', label: exact[0].name, ids: [exact[0].id] }
  throw new Error(`"${phrase.trim()}" could be ${hits.slice(0, 4).map((g) => g.name).join(', ')}${hits.length > 4 ? ` or ${hits.length - 4} more` : ''}. Add a surname.`)
}

const one = (r, what) => {
  if (r.ids.length !== 1) throw new Error(`For "${what}", name one person rather than a whole family (${r.label}).`)
  return r.ids[0]
}

function addPair(problem, kind, a, b, la, lb) {
  const pairs = problem.rules[kind]
  const other = kind === 'apart' ? 'together' : 'apart'
  const same = ([x, y]) => (x === a && y === b) || (x === b && y === a)
  if (pairs.some(same)) return { problem, message: `${la} and ${lb} already sit ${kind === 'apart' ? 'apart' : 'together'}.` }
  return {
    problem: { ...problem, rules: { ...problem.rules, [kind]: [...pairs, [a, b]], [other]: problem.rules[other].filter((p) => !same(p)) } },
    message: kind === 'apart' ? `✓ ${la} and ${lb} will never share a table.` : `✓ ${la} and ${lb} will sit at the same table.`,
  }
}

function setTag(problem, r, tag, on) {
  const ids = new Set(r.ids)
  const guests = problem.guests.map((g) => {
    if (!ids.has(g.id)) return g
    const tags = (g.tags || []).filter((t) => t !== tag)
    return { ...g, tags: on ? [...tags, tag] : tags }
  })
  const who = r.kind === 'family' ? `all ${r.ids.length} of ${r.label}` : r.label
  return { problem: { ...problem, guests }, message: `✓ ${who} ${on ? 'now marked' : 'no longer marked'} ${tagLabel[tag]}.` }
}

function removeGuests(problem, r) {
  const ids = new Set(r.ids)
  const keep = (p) => !p.some((id) => ids.has(id))
  return {
    problem: {
      ...problem,
      guests: problem.guests.filter((g) => !ids.has(g.id)),
      rules: { apart: problem.rules.apart.filter(keep), together: problem.rules.together.filter(keep) },
    },
    message: `✓ ${r.kind === 'family' ? `${r.label} (${r.ids.length} guests)` : r.label} removed from the guest list.`,
    dropOut: true,
  }
}

export function runCommand(text, problem) {
  // Hinglish to English, so one set of patterns understands both.
  let t = ` ${clean(text)} `
    .replace(/ aur /g, ' and ').replace(/ ko /g, ' ').replace(/ ke saath | ke sath /g, ' with ')
    .replace(/ (alag alag|alag|door door) (bithao|baithao|rakho|karo)? ?/g, ' apart ')
    .replace(/ (saath|sath|ek saath|ek sath) (bithao|baithao|rakho|karo)? ?/g, ' together ')
    .replace(/ nahi aa (rahe|rahi|raha|sakte|sakti|sakta)( hain| hai)? /g, " can't come ")
    .replace(/ kahan (hai|hain|baithe hain|baitha hai|baithi hai) /g, ' where ')
    .replace(/\s+/g, ' ').trim()
  const G = problem.guests
  let m

  if (/^(please )?(seat (every ?one|all|them)|solve|run( it)?|go|sabko bithao|bithao)( now| please)?$/.test(t)) {
    return { problem, action: 'seat', message: 'Seating everyone on AWS…' }
  }
  if ((m = t.match(/^(where is|where's|find|locate|show( me)?) (.+)$/)) || (m = t.match(/^(.+) where$/))) {
    const who = resolve(m[3] ?? m[1], G)
    return { problem, find: who.kind === 'family' ? who.label.replace(/ family$/i, '') : who.label, message: `Showing ${who.label} on the floor plan.` }
  }
  if (/^(turn |switch )?(on )?(the )?kids'? ?tables?( on| please)?$|^(seat )?(the )?(kids|children|bachche|bachchon) together$|^kids'? ?table (on|yes)$/.test(t)) {
    return { problem: { ...problem, options: { ...problem.options, kidsTable: true } }, message: "✓ Kids' table on: children will sit together, away from the door." }
  }
  if (/^(turn |switch )?(off )?(the )?kids'? ?tables? off$|^(seat )?(the )?(kids|children) with (their )?parents$|^no kids'? ?tables?$/.test(t)) {
    return { problem: { ...problem, options: { ...problem.options, kidsTable: false } }, message: "✓ Kids' table off: children sit with their parents." }
  }
  if (/^(fit|resize|adjust|auto[- ]?fit) (the )?tables?( to (the )?guests?( list)?)?$/.test(t)) {
    const tables = fitTables(problem.tables, G)
    const d = tables.length - problem.tables.length
    return { problem: { ...problem, tables }, message: d === 0 ? 'The tables already fit the guest list ✓' : `✓ ${d > 0 ? `Added ${d}` : `Removed ${-d} spare`} table${Math.abs(d) === 1 ? '' : 's'}.` }
  }
  if ((m = t.match(/^add (\d+|an?|one) (more )?tables?$/))) {
    const n = Math.min(50, /^\d+$/.test(m[1]) ? Number(m[1]) : 1)
    const cols = Math.max(1, ...problem.tables.map((x) => x.x + 1))
    const taken = new Set(problem.tables.map((x) => `${x.x},${x.y}`))
    const tables = [...problem.tables]
    let i = 0, num = Math.max(0, ...tables.map((x) => Number(x.name.match(/\d+/)?.[0]) || 0))
    for (let k = 0; k < n; k++) {
      while (taken.has(`${i % cols},${Math.floor(i / cols)}`)) i++
      taken.add(`${i % cols},${Math.floor(i / cols)}`)
      tables.push({ id: newId('t'), name: `Table ${++num}`, capacity: 10, zone: 'mild', accessible: false, nearStage: false, x: i % cols, y: Math.floor(i / cols) })
    }
    return { problem: { ...problem, tables }, message: `✓ Added ${n} table${n === 1 ? '' : 's'} (10 seats each).` }
  }
  if ((m = t.match(/^remove (\d+|an?|one) (spare |empty )?tables?$/))) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1
    const plain = problem.tables.filter((x) => x.zone === 'mild' && !x.accessible && !x.nearStage).sort((a, b) => b.y - a.y || b.x - a.x)
    const drop = new Set(plain.slice(0, n).map((x) => x.id))
    if (!drop.size) throw new Error('Only warm, accessible or near-the-stage tables are left; remove those by hand in the Tables tab.')
    return { problem: { ...problem, tables: problem.tables.filter((x) => !drop.has(x.id)) }, message: `✓ Removed ${drop.size} ordinary table${drop.size === 1 ? '' : 's'} from the back of the hall.` }
  }

  // Keep apart
  if ((m = t.match(/^(?:keep |seat |put )?(.+?) (?:and|&) (.+?) (?:apart|separately|separate|away from each other|at different tables)$/))
    || (m = t.match(/^separate (.+?) (?:and|from) (.+)$/))
    || (m = t.match(/^(.+?) (?:should not|shouldn't|must not|mustn't|can't|cannot|don't|do not|won't) sit (?:together with|with|next to|near) (.+)$/))
    || (m = t.match(/^(.+?) (?:and|&) (.+?) (?:should not|shouldn't|must not|can't|cannot|don't) sit together$/))
    || (m = t.match(/^(.+?) (?:and|&) (.+?) (?:are fighting|fight|don't get along|do not get along|don't talk|are not talking)$/))) {
    const a = resolve(m[1], G), b = resolve(m[2], G)
    return addPair(problem, 'apart', one(a, m[1]), one(b, m[2]), a.label, b.label)
  }
  // Keep together
  if ((m = t.match(/^(?:keep |seat |put )?(.+?) (?:and|&|with) (.+?) (?:together|at the same table|side by side)$/))
    || (m = t.match(/^(?:seat|put) (.+?) (?:with|next to|beside) (.+)$/))
    || (m = t.match(/^(.+?) (?:should|must|wants? to|want to) sit (?:with|next to|together with) (.+)$/))) {
    const a = resolve(m[1], G), b = resolve(m[2], G)
    return addPair(problem, 'together', one(a, m[1]), one(b, m[2]), a.label, b.label)
  }
  // Can't come
  if ((m = t.match(/^(.+?) (?:can't|cannot|can not|won't|will not|isn't|is not|aren't|are not) (?:come|coming|attend|attending)$/))
    || (m = t.match(/^(?:remove|delete|drop|cancel) (.+?)(?: from the (?:guest )?list)?$/))) {
    return removeGuests(problem, resolve(m[1], G))
  }
  // Add a guest: "add Priya Sharma to the Sharma family", "add Ravi (elderly) to Gupta family"
  if ((m = t.match(/^add (?:guest )?(.+?) (?:to|in|into|with) (?:the )?(.+?)$/))) {
    const raw = text.trim().match(/^add (?:guest )?(.+?) (?:to|in|into|with) (?:the )?(.+?)[.!]?$/i)
    let name = (raw?.[1] ?? m[1]).trim()
    const tags = []
    name = name.replace(/\(([^)]*)\)/g, (_, inner) => {
      for (const w of inner.split(/[,\s]+/)) for (const [tag, re] of TAG_WORDS) if (re.test(w.toLowerCase())) tags.push(tag)
      return ''
    }).trim()
    const famPhrase = (raw?.[2] ?? m[2]).trim()
    let family
    try { const r = resolve(/family$/i.test(famPhrase) ? famPhrase : `${famPhrase} family`, G); family = r.kind === 'family' ? r.label : G.find((g) => g.id === r.ids[0]).family }
    catch { family = /family$/i.test(famPhrase) ? famPhrase.replace(/^./, (c) => c.toUpperCase()) : `${famPhrase.replace(/^./, (c) => c.toUpperCase())} family` }
    const guest = { id: newId('g'), name: name.replace(/\b\w/g, (c) => c.toUpperCase()), family, tags: [...new Set(tags)] }
    return { problem: { ...problem, guests: [...G, guest] }, message: `✓ Added ${guest.name} to ${family}${tags.length ? ` (${tags.map((x) => tagLabel[x]).join(', ')})` : ''}.`, added: [guest.id] }
  }
  // Tags: "make the Kapoor family VIP", "Nani uses a wheelchair", "Ravi is not VIP"
  const TAGALT = "vip|v\\.i\\.p\\.?|special guests?|elderly|old|senior(?: citizens?)?|grandparents?|child|children|kids?|cold"
  if ((m = t.match(new RegExp(`^(?:make|mark|set) (.+?) (?:as )?(not |non[- ]?)?(?:an? )?(${TAGALT})$`)))
    || (m = t.match(new RegExp(`^(.+?) (?:is|are) (not |no longer )?(?:an? )?(${TAGALT})$`)))) {
    const word = m[3].trim()
    const tag = TAG_WORDS.find(([, re]) => re.test(word))?.[0]
    if (tag) return setTag(problem, resolve(m[1], G), tag, !m[2])
  }
  if ((m = t.match(/^(.+?) (?:uses|use|needs|need|is in|are in|has|have) (?:a )?wheelchairs?$/))) return setTag(problem, resolve(m[1], G), 'wheelchair', true)
  if ((m = t.match(/^(.+?) (?:wants?|prefers?|likes?|needs?) (?:a )?warm(?: table| seat)?$/))) return setTag(problem, resolve(m[1], G), 'prefersWarm', true)

  throw new Error(`Sorry, I didn't understand "${text.trim()}". Try: ${EXAMPLES.slice(0, 4).map((e) => `"${e}"`).join(', ')}.`)
}
