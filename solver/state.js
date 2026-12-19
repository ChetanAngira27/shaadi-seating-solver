// A seating plan being worked on, with fast cost updates for small changes.
// Cost is split into pieces (each table, each family, each "together" pair) so a move
// only re-scores the few pieces it touches.
import { W } from './problem.js'

export class SeatingState {
  constructor(ix, assign) {
    this.ix = ix
    const T = ix.tables.length
    this.a = Int32Array.from(assign)                 // guest -> table
    this.members = Array.from({ length: T }, () => new Set())
    this.used = new Int32Array(T)                    // seat units used per table
    // family -> Map(table -> how many of that family sit there)
    this.famAt = ix.famMembers.map(() => new Map())
    for (let g = 0; g < this.a.length; g++) this._add(g, this.a[g])
  }

  _add(g, t) {
    this.a[g] = t
    this.members[t].add(g)
    this.used[t] += this.ix.units[g]
    const m = this.famAt[this.ix.famOf[g]]
    m.set(t, (m.get(t) || 0) + 1)
  }

  _remove(g) {
    const t = this.a[g]
    this.members[t].delete(g)
    this.used[t] -= this.ix.units[g]
    const m = this.famAt[this.ix.famOf[g]]
    const c = m.get(t) - 1
    if (c === 0) m.delete(t); else m.set(t, c)
  }

  move(g, t) { this._remove(g); this._add(g, t) }

  // ---- cost pieces ----

  memberCost(g, t) {
    const ix = this.ix
    const tb = ix.tables[t]
    let c = 0
    if (ix.wheelchair[g] && !tb.accessible) c += W.HARD
    if (ix.elderly[g]) {
      if (tb.zone === 'draughty') c += W.HARD
      else if (tb.zone !== 'warm') c += W.ELDER_NOT_WARM
    }
    if (ix.child[g] && tb.zone === 'draughty') c += W.CHILD_DRAUGHT
    if (ix.wantsWarm[g] && tb.zone !== 'warm') c += W.WANTS_WARM
    if (ix.vip[g] && !tb.nearStage) c += W.VIP_NOT_FRONT
    if (ix.prevAssign[g] >= 0 && ix.prevAssign[g] !== t) c += W.MOVED
    return c
  }

  tableCost(t) {
    const cap = this.ix.tables[t].capacity
    let c = this.used[t] > cap ? (this.used[t] - cap) * W.HARD : 0
    for (const g of this.members[t]) {
      c += this.memberCost(g, t)
      for (const p of this.ix.apartOf[g]) if (p > g && this.a[p] === t) c += W.HARD
    }
    return c
  }

  // Every family member sitting away from the family's main table(s) costs a little.
  // (A family of 14 at tables of 10 has 2 "main" tables.) Counting members rather than
  // tables gives the search a gentle slope: each member brought back makes it better.
  familyCost(f) {
    const at = this.famAt[f]
    const k = this.ix.famMinTables[f]
    if (at.size <= k) return 0
    const counts = [...at.values()].sort((x, y) => y - x)
    let stray = 0
    for (let i = k; i < counts.length; i++) stray += counts[i]
    return stray * W.FAMILY_SPLIT
  }

  // "together" pairs touching any of these guests (each pair counted once)
  togetherCost(guests) {
    let c = 0
    const seen = new Set()
    for (const g of guests) {
      for (const p of this.ix.togetherOf[g]) {
        const key = g < p ? `${g}:${p}` : `${p}:${g}`
        if (seen.has(key)) continue
        seen.add(key)
        if (this.a[g] !== this.a[p]) c += W.TOGETHER
      }
    }
    return c
  }

  // Cost of everything a change to these guests/tables can affect.
  localCost(guests, tables) {
    let c = 0
    for (const t of tables) c += this.tableCost(t)
    const fams = new Set(guests.map((g) => this.ix.famOf[g]))
    for (const f of fams) c += this.familyCost(f)
    return c + this.togetherCost(guests)
  }

  totalCost() {
    let c = 0
    for (let t = 0; t < this.members.length; t++) c += this.tableCost(t)
    for (let f = 0; f < this.famAt.length; f++) c += this.familyCost(f)
    const all = Array.from({ length: this.a.length }, (_, i) => i)
    return c + this.togetherCost(all)
  }

  // Number of hard-rule breaks (should be 0 in a good plan).
  hardCount() {
    let n = 0
    for (let t = 0; t < this.members.length; t++) {
      const cap = this.ix.tables[t].capacity
      if (this.used[t] > cap) n += this.used[t] - cap
      for (const g of this.members[t]) {
        if (this.ix.wheelchair[g] && !this.ix.tables[t].accessible) n++
        if (this.ix.elderly[g] && this.ix.tables[t].zone === 'draughty') n++
        for (const p of this.ix.apartOf[g]) if (p > g && this.a[p] === t) n++
      }
    }
    for (let g = 0; g < this.a.length; g++) {
      for (const p of this.ix.togetherOf[g]) if (p > g && this.a[p] !== this.a[g]) n++
    }
    return n
  }

  assignment() {
    const out = {}
    this.a.forEach((t, g) => { out[this.ix.guests[g].id] = this.ix.tables[t].id })
    return out
  }
}
