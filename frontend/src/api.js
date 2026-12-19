// Calls to the seating API: the AWS Lambda Function URL from config.json once deployed,
// or the local workflow runner via the dev proxy.
let base

async function apiBase() {
  if (base !== undefined) return base
  try {
    const r = await fetch('/config.json', { cache: 'no-store' })
    base = r.ok ? (await r.json()).apiUrl || '/api' : '/api'
  } catch {
    base = '/api'
  }
  return base
}

export async function solvePlan(body) {
  const res = await fetch(`${await apiBase()}/solve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 422) {
    const err = new Error('This wedding cannot be seated yet.')
    err.errors = data.errors || []
    err.warnings = data.warnings || []
    throw err
  }
  if (!res.ok) throw new Error(data.error || `The server said ${res.status}. Please try again.`)
  return data
}

export async function getPlan(id) {
  const res = await fetch(`${await apiBase()}/plans/${encodeURIComponent(id)}`)
  if (!res.ok) throw new Error('That plan could not be found.')
  return res.json()
}
