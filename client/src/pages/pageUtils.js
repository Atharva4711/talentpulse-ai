/**
 * Shared pure formatting, lookup, filtering, and analytics helpers for page views.
 */

export const CANDIDATE_STATUS_OPTIONS = [
  'applied',
  'screening',
  'interview_scheduled',
  'evaluated',
  'shortlisted',
  'hired',
  'rejected',
]

export const OPENING_STATUS_OPTIONS = ['active', 'closed', 'draft']

const AVATAR_PALETTE = [
  { background: 'rgba(99, 102, 241, 0.14)', color: '#6366f1' },
  { background: 'rgba(139, 92, 246, 0.14)', color: '#8b5cf6' },
  { background: 'rgba(236, 72, 153, 0.14)', color: '#ec4899' },
  { background: 'rgba(6, 182, 212, 0.14)', color: '#0891b2' },
  { background: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  { background: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
]

export function toArray(value) {
  return Array.isArray(value) ? value : []
}

export function getTenantLabel(tenantId) {
  if (tenantId === 'apex_systems') return 'Apex Software Systems'
  if (tenantId === 'govt_polytechnic') return 'Government Polytechnic (PCET)'
  return 'All Organizations'
}

export function getTenantShort(tenantId) {
  if (tenantId === 'apex_systems') return 'Apex Systems'
  if (tenantId === 'govt_polytechnic') return 'Govt Polytechnic'
  return 'All Tenants'
}

export function formatStatusLabel(status = '') {
  if (!status) return 'Unknown'
  return String(status)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export function formatShortDate(value) {
  if (!value) return 'Recent'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'TP'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function getAvatarStyle(seed = '') {
  const str = String(seed || 'TP')
  let hash = 0
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % AVATAR_PALETTE.length
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length]
}

export function matchesSearch(query, ...fields) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  return fields.some((field) => {
    if (Array.isArray(field)) {
      return field.some((item) => String(item || '').toLowerCase().includes(q))
    }
    if (field === null || field === undefined) return false
    return String(field).toLowerCase().includes(q)
  })
}

export function buildJobLookup(openings) {
  const map = new Map()
  for (const job of toArray(openings)) {
    if (job?.opening_id) map.set(job.opening_id, job)
  }
  return map
}

export function buildLookupByCandidate(items) {
  const map = new Map()
  for (const item of toArray(items)) {
    if (!item?.candidate_id) continue
    const existing = map.get(item.candidate_id)
    if (!existing) {
      map.set(item.candidate_id, item)
    } else {
      const prevTime = new Date(existing.createdAt || 0).getTime() || 0
      const currTime = new Date(item.createdAt || 0).getTime() || 0
      if (currTime >= prevTime) {
        map.set(item.candidate_id, item)
      }
    }
  }
  return map
}

/**
 * Computes percentage segments summing cleanly to 100% when total > 0.
 */
export function computeDonutSegments(items, groups) {
  const list = toArray(items)
  const raw = groups.map((group) => ({
    ...group,
    count: list.filter((item) => group.match(item)).length,
  }))
  const total = raw.reduce((sum, g) => sum + g.count, 0)

  if (total === 0) {
    return {
      total: 0,
      segments: raw.map((g) => ({ ...g, pct: 0 })),
    }
  }

  const exact = raw.map((g) => (g.count / total) * 100)
  const floored = exact.map((val) => Math.floor(val))
  let remainder = 100 - floored.reduce((sum, v) => sum + v, 0)

  const order = exact
    .map((val, idx) => ({ idx, frac: val - floored[idx] }))
    .sort((a, b) => b.frac - a.frac)

  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    if (raw[order[i].idx].count > 0) {
      floored[order[i].idx] += 1
      remainder -= 1
    }
  }

  return {
    total,
    segments: raw.map((g, idx) => ({ ...g, pct: floored[idx] })),
  }
}

export function computeAverageAts(candidates) {
  const list = toArray(candidates)
  if (list.length === 0) return 0
  const sum = list.reduce((acc, c) => acc + (Number(c?.ats_score) || 0), 0)
  return Math.round(sum / list.length)
}

export function buildActivityItems({ candidates, evaluations, letters, openings, jobLookup }) {
  const items = []

  for (const letter of toArray(letters)) {
    items.push({
      id: `ltr-${letter.letter_id}`,
      tone: 'green',
      icon: 'Award',
      title: letter.letter_type === 'appointment_order' ? 'Appointment Order Sealed' : 'Offer Letter Sealed',
      desc: `${letter.candidate_name} · ${letter.designation}`,
      time: formatShortDate(letter.createdAt),
      ts: new Date(letter.createdAt || 0).getTime() || 0,
      candidateId: letter.candidate_id,
    })
  }

  for (const ev of toArray(evaluations)) {
    const jobTitle = jobLookup.get(ev.opening_id)?.title || ev.opening_id
    items.push({
      id: `eval-${ev.evaluation_id}`,
      tone: 'purple',
      icon: 'Mic',
      title: `AI Interview Evaluated (${Math.round(Number(ev.composite_score) || 0)}%)`,
      desc: `${ev.candidate_id} · ${jobTitle}`,
      time: formatShortDate(ev.createdAt),
      ts: new Date(ev.createdAt || 0).getTime() || 0,
      candidateId: ev.candidate_id,
    })
  }

  for (const cand of toArray(candidates)) {
    const jobTitle = jobLookup.get(cand.opening_id)?.title || cand.opening_id
    items.push({
      id: `cand-${cand.candidate_id}`,
      tone: 'blue',
      icon: 'FileText',
      title: `${formatStatusLabel(cand.status || 'applied')}: ${cand.full_name}`,
      desc: `${jobTitle} · ${Math.round(Number(cand.ats_score) || 0)}% ATS`,
      time: formatShortDate(cand.createdAt),
      ts: new Date(cand.createdAt || 0).getTime() || 0,
      candidateId: cand.candidate_id,
    })
  }

  for (const job of toArray(openings)) {
    items.push({
      id: `job-${job.opening_id}`,
      tone: 'amber',
      icon: 'Briefcase',
      title: `Opening ${formatStatusLabel(job.status || 'active')}: ${job.title}`,
      desc: `${getTenantShort(job.tenant_id)} · ${job.vacancies || 1} vacancies`,
      time: formatShortDate(job.createdAt),
      ts: new Date(job.createdAt || 0).getTime() || 0,
      candidateId: null,
    })
  }

  return items.sort((a, b) => b.ts - a.ts)
}
