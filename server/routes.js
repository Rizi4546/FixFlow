import express from 'express'
import crypto from 'node:crypto'
import { getDb, save, signToken, verifyToken, saveDataUrl, now } from './store.js'
import { SUPERADMIN_ID, DEFAULT_USER_PASSWORD } from './builtin.js'
import { hashPassword, verifyPassword } from './passwords.js'
import { analyse, findDuplicates, recommendTechnician } from './ai.js'
import { addBuilding } from './buildings.js'

export const router = express.Router()

// Express 4 does not catch rejected promises from async handlers; this forwards
// them to the error middleware. Mutating handlers await save() before replying.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

const CLOSED = new Set(['closed'])
const OPEN = new Set(['reported', 'review', 'assigned', 'in_progress', 'reopened'])
/* The vendor account. It is not a normal role: it may do every action. */
const isSuper = (user) => user?.role === 'superadmin'
const isStaff = (user) => user?.role === 'manager' || user?.role === 'admin' || isSuper(user)
const ALL_ACTIONS = ['review', 'assign', 'override', 'start', 'resolve', 'note', 'evidence', 'verify', 'reject']
const SEV_RANK = { low: 0, medium: 1, high: 2, critical: 3 }
const STATUS_LABEL = {
  reported: 'Reported',
  review: 'Under review',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
  reopened: 'Reopened'
}

const publicUser = (u) => u && ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  department: u.department,
  skills: u.skills,
  zone: u.zone,
  available: u.available,
  shift: u.shift,
  builtin: u.id === SUPERADMIN_ID
})

function hydrate(r) {
  const db = getDb()
  const loc = db.locations.find((l) => l.id === r.locationId)
  const tech = db.users.find((u) => u.id === r.assigneeId)
  const cat = db.categories.find((c) => c.id === r.categoryId)
  const req = db.users.find((u) => u.id === r.requesterId)
  return {
    ...r,
    statusLabel: STATUS_LABEL[r.status] || r.status,
    location: loc || null,
    category: cat || null,
    requester: publicUser(req),
    assignee: publicUser(tech),
    ageHours: Math.round((Date.now() - new Date(r.createdAt).getTime()) / 3600000),
    overdue: OPEN.has(r.status) && new Date(r.dueAt).getTime() < Date.now()
  }
}

function allowedActions(user, r) {
  const a = []
  if (!user) return a
  if (isSuper(user)) return [...ALL_ACTIONS]
  const staff = isStaff(user)
  if (staff) {
    if (r.status === 'reported') a.push('review')
    if (OPEN.has(r.status)) a.push('assign', 'override')
  }
  if (user.role === 'technician' && r.assigneeId === user.id && OPEN.has(r.status)) {
    if (r.status === 'assigned') a.push('start')
    if (r.status === 'assigned' || r.status === 'in_progress' || r.status === 'reopened') a.push('resolve')
    a.push('note', 'evidence')
  }
  if (user.role === 'requester' && r.requesterId === user.id && r.status === 'resolved') {
    a.push('verify', 'reject')
  }
  return a
}

function logEvent(r, actorId, type, from, to, note, extra = {}) {
  r.events.push({
    id: Math.random().toString(36).slice(2),
    at: now(),
    actorId,
    type,
    from,
    to,
    note,
    ...extra
  })
  r.updatedAt = now()
}

function notify(userId, requestId, kind, title, body) {
  const db = getDb()
  db.notifications.push({
    id: Math.random().toString(36).slice(2),
    userId,
    requestId,
    kind,
    title,
    body,
    read: false,
    at: now()
  })
}

const managers = () => getDb().users.filter((u) => isStaff(u))

/* --------------------------------------------------------------------- auth */

export function authRequired(req, res, next) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const userId = verifyToken(token)
  const user = userId ? getDb().users.find((u) => u.id === userId) : null
  if (!user) return res.status(401).json({ error: 'Not signed in.' })
  req.user = user
  next()
}

/* Password-less demo sign-in is a presentation shortcut and is OFF unless the
   server is explicitly started with FIXFLOW_DEMO=1. In production every
   account signs in with its own password. */
const DEMO_ENABLED = process.env.FIXFLOW_DEMO === '1'

/* Simple in-memory login throttle: 10 failures per account+address in 10 min. */
const LOGIN_WINDOW_MS = 10 * 60 * 1000
const LOGIN_MAX_FAILURES = 10
const loginFailures = new Map()

const loginKey = (req, email) => `${req.ip || ''}|${String(email || '').trim().toLowerCase()}`

function loginBlocked(key) {
  const entry = loginFailures.get(key)
  if (!entry) return false
  if (Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(key)
    return false
  }
  return entry.count >= LOGIN_MAX_FAILURES
}

function recordLoginFailure(key) {
  const entry = loginFailures.get(key)
  if (!entry || Date.now() - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, firstAt: Date.now() })
  } else {
    entry.count += 1
  }
  if (loginFailures.size > 5000) {
    const cutoff = Date.now() - LOGIN_WINDOW_MS
    for (const [k, v] of loginFailures) if (v.firstAt < cutoff) loginFailures.delete(k)
  }
}

router.post('/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {}
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Enter your user name and password.' })
  }
  const key = loginKey(req, email)
  if (loginBlocked(key)) {
    return res.status(429).json({ error: 'Too many failed attempts. Try again in a few minutes.' })
  }
  const db = getDb()
  const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
  const check = user ? verifyPassword(password, user.passwordHash) : { ok: false, needsRehash: false }
  if (!user || !check.ok) {
    recordLoginFailure(key)
    // One message for both cases, so the endpoint does not reveal which accounts exist.
    return res.status(401).json({ error: 'That user name or password is not recognised.' })
  }
  loginFailures.delete(key)
  if (check.needsRehash) {
    // Transparent upgrade of legacy SHA-256 hashes on the next successful sign-in.
    user.passwordHash = hashPassword(password)
    await save()
  }
  res.json({ token: signToken(user.id), user: publicUser(user) })
}))

/* Change your own password. The built-in Super Admin is fixed by env config. */
router.post('/auth/password', authRequired, wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {}
  if (req.user.id === SUPERADMIN_ID) {
    return res.status(400).json({
      error: 'The built-in Super Admin password is set by the SUPERADMIN_PASSWORD environment variable.'
    })
  }
  if (typeof currentPassword !== 'string' || !verifyPassword(currentPassword, req.user.passwordHash).ok) {
    return res.status(400).json({ error: 'Current password is incorrect.' })
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' })
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: 'Choose a password that differs from the current one.' })
  }
  req.user.passwordHash = hashPassword(newPassword)
  await save()
  res.json({ ok: true })
}))

router.get('/auth/demo', (req, res) => {
  if (!DEMO_ENABLED) return res.json({ accounts: [], password: null, enabled: false })
  const db = getDb()
  res.json({
    /* The Super Admin signs in with user and password only. */
    accounts: db.users.filter((u) => u.role !== 'superadmin').map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      department: u.department,
      available: u.available
    })),
    password: DEFAULT_USER_PASSWORD,
    enabled: true
  })
})

router.post('/auth/demo', (req, res) => {
  if (!DEMO_ENABLED) {
    return res.status(403).json({ error: 'Demo sign-in is disabled. Sign in with your user name and password.' })
  }
  const db = getDb()
  const user = db.users.find((u) => u.id === req.body?.userId)
  if (!user) return res.status(404).json({ error: 'Unknown demo account.' })
  if (user.role === 'superadmin') {
    return res.status(403).json({ error: 'Sign in as Super Admin with user and password.' })
  }
  res.json({ token: signToken(user.id), user: publicUser(user) })
})

router.get('/auth/me', authRequired, (req, res) => {
  res.json({ user: publicUser(req.user) })
})

/* ---------------------------------------------------------------- bootstrap */

router.get('/bootstrap', authRequired, (req, res) => {
  const db = getDb()
  res.json({
    org: db.org,
    user: publicUser(req.user),
    locations: db.locations,
    categories: db.categories,
    technicians: db.users.filter((u) => u.role === 'technician').map(publicUser),
    team: db.users.map(publicUser)
  })
})

/* -------------------------------------------------------------- ai preview */

router.post('/ai/analyze', authRequired, (req, res) => {
  const db = getDb()
  const { description = '', locationId } = req.body || {}
  const result = analyse(description)
  const category = db.categories.find((c) => c.slug === result.categorySlug)
  const location = db.locations.find((l) => l.id === locationId)
  const duplicates = findDuplicates(description, db.requests, locationId).map((d) => ({
    id: d.request.id,
    title: d.request.title,
    status: d.request.status,
    statusLabel: STATUS_LABEL[d.request.status],
    similarity: Math.round(d.score * 100)
  }))
  const staff = isStaff(req.user)
  const recommendation = staff
    ? recommendTechnician({
        categorySlug: result.categorySlug,
        location,
        technicians: db.users.filter((u) => u.role === 'technician'),
        requests: db.requests
      })
    : null
  res.json({
    analysis: result,
    category: category ? { id: category.id, name: category.name, slug: category.slug } : null,
    severityLabel: result.severity[0].toUpperCase() + result.severity.slice(1),
    duplicates,
    recommendation: recommendation
      ? {
          technician: publicUser(recommendation.technician),
          reason: recommendation.reason,
          score: recommendation.score,
          load: recommendation.load,
          alternatives: recommendation.alternatives.map((a) => ({ technician: publicUser(a.technician), load: a.load }))
        }
      : null
  })
})

/* ------------------------------------------------------------------ tickets */

router.get('/requests', authRequired, (req, res) => {
  const db = getDb()
  const { scope, status, severity, category, q, assigneeId, locationId } = req.query
  let list = db.requests

  if (req.user.role === 'requester') list = list.filter((r) => r.requesterId === req.user.id)
  else if (req.user.role === 'technician') list = list.filter((r) => r.assigneeId === req.user.id)
  else if (scope === 'unassigned') list = list.filter((r) => !r.assigneeId)

  if (status && status !== 'all') {
    if (status === 'open') list = list.filter((r) => OPEN.has(r.status))
    else list = list.filter((r) => r.status === status)
  }
  if (severity && severity !== 'all') list = list.filter((r) => r.severity === severity)
  if (category && category !== 'all') list = list.filter((r) => r.categorySlug === category)
  if (assigneeId) list = list.filter((r) => r.assigneeId === assigneeId)
  if (locationId) list = list.filter((r) => r.locationId === locationId)
  if (q) {
    const needle = String(q).toLowerCase()
    list = list.filter(
      (r) =>
        r.title.toLowerCase().includes(needle) ||
        r.description.toLowerCase().includes(needle) ||
        r.id.toLowerCase().includes(needle)
    )
  }

  const sorted = [...list].sort((a, b) => {
    const aOpen = OPEN.has(a.status) ? 0 : 1
    const bOpen = OPEN.has(b.status) ? 0 : 1
    if (aOpen !== bOpen) return aOpen - bOpen
    const sev = SEV_RANK[b.severity] - SEV_RANK[a.severity]
    if (sev !== 0 && aOpen === 0) return sev
    return new Date(b.createdAt) - new Date(a.createdAt)
  })

  res.json({ requests: sorted.map(hydrate) })
})

router.post('/requests', authRequired, wrap(async (req, res) => {
  const db = getDb()
  const { description = '', locationId, photoDataUrl } = req.body || {}
  const location = db.locations.find((l) => l.id === locationId)
  if (!location) return res.status(400).json({ error: 'Choose a valid location.' })
  if (String(description).trim().length < 12) {
    return res.status(400).json({ error: 'Describe the problem in at least a sentence (12 characters).' })
  }

  const analysis = analyse(description)
  const category = db.categories.find((c) => c.slug === analysis.categorySlug) || db.categories.at(-1)
  const duplicates = findDuplicates(description, db.requests, locationId)
  const nextNumber = db.requests.reduce((max, r) => Math.max(max, Number(r.id.replace('FF-', '')) || 0), 1023) + 1
  const createdAt = now()
  const dueHours = db.org.slaHours[analysis.severity] ?? 72

  const firstSentence = String(description).trim().split(/[.!?\n]/)[0].trim()
  const shortTitle = firstSentence.length > 68
    ? `${firstSentence.slice(0, 68).replace(/\s+\S*$/, '')}…`
    : firstSentence

  const request = {
    id: `FF-${nextNumber}`,
    title: shortTitle,
    description: String(description).trim(),
    locationId,
    requesterId: req.user.id,
    categoryId: category.id,
    categorySlug: category.slug,
    severity: analysis.severity,
    priority: analysis.severity,
    status: 'reported',
    assigneeId: null,
    createdAt,
    updatedAt: createdAt,
    resolvedAt: null,
    closedAt: null,
    dueAt: new Date(Date.now() + dueHours * 3600000).toISOString(),
    ai: {
      categorySlug: analysis.categorySlug,
      categoryConfidence: analysis.categoryConfidence,
      categorySignals: analysis.categorySignals,
      severity: analysis.severity,
      severityConfidence: analysis.severityConfidence,
      severityReason: analysis.severityReason,
      severitySignals: analysis.severitySignals
    },
    photoUrl: photoDataUrl ? saveDataUrl(photoDataUrl, 'intake') : null,
    evidence: [],
    events: [],
    suggestedDuplicateId: duplicates[0]?.request.id || null
  }

  logEvent(
    request,
    req.user.id,
    'reported',
    null,
    'reported',
    `Submitted through the portal. AI suggested ${category.name} / ${analysis.severity}.`,
    { ai: { category: category.name, severity: analysis.severity, confidence: analysis.categoryConfidence } }
  )

  if (duplicates.length) {
    logEvent(request, req.user.id, 'duplicate_hint', 'reported', 'reported',
      `Similar open ticket ${duplicates[0].request.id} detected (${Math.round(duplicates[0].score * 100)}% match).`)
  }

  db.requests.push(request)

  const managerList = managers()
  for (const m of managerList) {
    notify(
      m.id,
      request.id,
      analysis.severity === 'critical' ? 'critical' : 'intake',
      analysis.severity === 'critical' ? 'Critical intake filed' : 'New request filed',
      `${request.id} — ${location.building}, ${location.name}. ${analysis.severity} severity.`
    )
  }

  await save()
  res.status(201).json({ request: hydrate(request), duplicates: duplicates.map((d) => ({ id: d.request.id, score: d.score })) })
}))

router.get('/requests/:id', authRequired, (req, res) => {
  const db = getDb()
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  const isOwner = request.requesterId === req.user.id
  const isStaffUser = isStaff(req.user)
  const isAssignee = request.assigneeId === req.user.id
  if (!isOwner && !isStaffUser && !isAssignee) return res.status(403).json({ error: 'You cannot view this ticket.' })

  const techs = db.users.filter((u) => u.role === 'technician').map(publicUser)
  const recommendation = recommendTechnician({
    categorySlug: request.categorySlug,
    location: db.locations.find((l) => l.id === request.locationId),
    technicians: db.users.filter((u) => u.role === 'technician'),
    requests: db.requests
  })

  res.json({
    request: hydrate(request),
    actions: allowedActions(req.user, request),
    technicians: isStaffUser ? techs : [],
    recommendation: isStaffUser && recommendation
      ? {
          technician: publicUser(recommendation.technician),
          reason: recommendation.reason,
          load: recommendation.load
        }
      : null,
    related: db.requests
      .filter((r) => r.id !== request.id && r.locationId === request.locationId)
      .slice(-3)
      .map((r) => ({ id: r.id, title: r.title, status: r.status, statusLabel: STATUS_LABEL[r.status] }))
  })
})

router.post('/requests/:id/review', authRequired, wrap(async (req, res) => {
  const db = getDb()
  if (!isStaff(req.user)) {
    return res.status(403).json({ error: 'Only managers can review intake.' })
  }
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  if (request.status !== 'reported') return res.status(400).json({ error: 'Only reported tickets can be taken to review.' })
  logEvent(request, req.user.id, 'review', 'reported', 'review', req.body?.note || 'Taken into review.')
  request.status = 'review'
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

router.post('/requests/:id/assign', authRequired, wrap(async (req, res) => {
  const db = getDb()
  if (!isStaff(req.user)) {
    return res.status(403).json({ error: 'Only managers can assign work.' })
  }
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  if (CLOSED.has(request.status)) return res.status(400).json({ error: 'Closed tickets cannot be reassigned.' })
  const tech = db.users.find((u) => u.id === req.body?.technicianId && u.role === 'technician')
  if (!tech) return res.status(400).json({ error: 'Choose a technician.' })

  const from = request.status
  request.assigneeId = tech.id
  request.status = 'assigned'
  logEvent(
    request,
    req.user.id,
    'assigned',
    from,
    'assigned',
    req.body?.note || `Assigned to ${tech.name} (${tech.department}).`
  )
  notify(tech.id, request.id, 'assigned', 'New assignment', `${request.id} — ${request.title}`)
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

router.post('/requests/:id/status', authRequired, wrap(async (req, res) => {
  const db = getDb()
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  if (request.assigneeId !== req.user.id && !isSuper(req.user)) {
    return res.status(403).json({ error: 'Only the assigned technician can update this job.' })
  }

  const { status } = req.body || {}
  const note = String(req.body?.note || '').trim()
  if (status === 'in_progress' && ['assigned', 'reopened'].includes(request.status)) {
    logEvent(request, req.user.id, 'in_progress', request.status, 'in_progress', note || 'Work started on site.')
    request.status = 'in_progress'
  } else if (status === 'resolved' && request.status === 'in_progress') {
    if (!note) return res.status(400).json({ error: 'Add a short repair note before resolving.' })
    logEvent(request, req.user.id, 'resolved', 'in_progress', 'resolved', note)
    request.status = 'resolved'
    request.resolvedAt = now()
    const reporter = db.users.find((u) => u.id === request.requesterId)
    if (reporter) notify(reporter.id, request.id, 'resolved', 'Repair ready to verify', `${request.id} — ${request.title}. Please confirm the fix.`)
    for (const m of managers()) notify(m.id, request.id, 'resolved', 'Ticket resolved', `${request.id} is with the reporter for verification.`)
  } else {
    return res.status(400).json({ error: `Cannot move a ${STATUS_LABEL[request.status]} ticket to ${status}.` })
  }
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

router.post('/requests/:id/note', authRequired, wrap(async (req, res) => {
  const db = getDb()
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  const allowed = request.assigneeId === req.user.id || isStaff(req.user)
  if (!allowed) return res.status(403).json({ error: 'You cannot add notes to this ticket.' })
  const note = String(req.body?.note || '').trim()
  if (!note) return res.status(400).json({ error: 'Write a note first.' })
  logEvent(request, req.user.id, 'note', request.status, request.status, note)
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

router.post('/requests/:id/evidence', authRequired, wrap(async (req, res) => {
  const db = getDb()
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  if (request.assigneeId !== req.user.id && !isSuper(req.user)) {
    return res.status(403).json({ error: 'Only the assigned technician can attach evidence.' })
  }
  const url = saveDataUrl(req.body?.dataUrl, 'evidence')
  if (!url) return res.status(400).json({ error: 'Attach a PNG, JPG or WebP image.' })
  request.evidence = request.evidence || []
  request.evidence.push({ url, caption: String(req.body?.caption || 'Repair evidence'), at: now(), byId: req.user.id })
  logEvent(request, req.user.id, 'evidence', request.status, request.status, `Evidence attached: ${req.body?.caption || 'repair photo'}`)
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

router.post('/requests/:id/verify', authRequired, wrap(async (req, res) => {
  const db = getDb()
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  if (request.requesterId !== req.user.id && !isSuper(req.user)) {
    return res.status(403).json({ error: 'Only the reporter can verify this ticket.' })
  }
  if (request.status !== 'resolved') return res.status(400).json({ error: 'This ticket is not waiting for verification.' })

  const fixed = Boolean(req.body?.fixed)
  const note = String(req.body?.note || '').trim()
  if (fixed) {
    logEvent(request, req.user.id, 'verified', 'resolved', 'closed', note || 'Reporter verified the repair. Ticket closed.')
    request.status = 'closed'
    request.closedAt = now()
    for (const m of managers()) notify(m.id, request.id, 'closed', 'Ticket verified and closed', `${request.id} — ${request.title}`)
  } else {
    logEvent(request, req.user.id, 'reopened', 'resolved', 'reopened', note || 'Problem not fixed — reopening.')
    request.status = 'reopened'
    request.resolvedAt = null
    for (const m of managers()) notify(m.id, request.id, 'reopened', 'Ticket reopened', `${request.id} — ${request.title}`)
    if (request.assigneeId) notify(request.assigneeId, request.id, 'reopened', 'Job reopened', `${request.id} needs another visit.`)
  }
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

router.patch('/requests/:id', authRequired, wrap(async (req, res) => {
  const db = getDb()
  if (!isStaff(req.user)) {
    return res.status(403).json({ error: 'Only managers can override AI output.' })
  }
  const request = db.requests.find((r) => r.id === req.params.id)
  if (!request) return res.status(404).json({ error: 'No such ticket.' })
  if (CLOSED.has(request.status)) return res.status(400).json({ error: 'Closed tickets cannot be overridden.' })

  const body = req.body || {}
  const changes = []

  // Validate every field before mutating anything.
  if (body.severity !== undefined && body.severity !== request.severity && !Object.hasOwn(SEV_RANK, body.severity)) {
    return res.status(400).json({ error: 'Unknown severity.' })
  }
  if (body.priority !== undefined && body.priority !== request.priority && !Object.hasOwn(SEV_RANK, body.priority)) {
    return res.status(400).json({ error: 'Unknown priority.' })
  }
  const categoryChanged = body.categoryId && body.categoryId !== request.categoryId
  const nextCategory = categoryChanged ? db.categories.find((c) => c.id === body.categoryId) : null
  if (categoryChanged && !nextCategory) {
    return res.status(400).json({ error: 'Unknown category.' })
  }

  if (body.severity && body.severity !== request.severity) {
    changes.push(`severity ${request.severity} → ${body.severity}`)
    request.severity = body.severity
    request.dueAt = new Date(new Date(request.createdAt).getTime() + (db.org.slaHours[body.severity] || 72) * 3600000).toISOString()
  }
  if (body.priority && body.priority !== request.priority) {
    changes.push(`priority ${request.priority} → ${body.priority}`)
    request.priority = body.priority
  }
  if (nextCategory) {
    changes.push(`category ${request.categorySlug} → ${nextCategory.slug}`)
    request.categoryId = nextCategory.id
    request.categorySlug = nextCategory.slug
  }
  if (!changes.length) return res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })

  logEvent(request, req.user.id, 'ai_override', request.status, request.status,
    `Manager override: ${changes.join('; ')}.`, { changes })
  await save()
  res.json({ request: hydrate(request), actions: allowedActions(req.user, request) })
}))

/* ---------------------------------------------------------------- analytics */

function startOfWeek(ms) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  const day = (d.getDay() + 6) % 7
  return d.getTime() - day * 86400000
}

router.get('/analytics', authRequired, (req, res) => {
  if (!isStaff(req.user)) {
    return res.status(403).json({ error: 'Analytics are for managers and administrators.' })
  }
  const db = getDb()
  const all = db.requests
  const openList = all.filter((r) => OPEN.has(r.status))
  const resolvedList = all.filter((r) => r.resolvedAt)
  const closedList = all.filter((r) => r.status === 'closed')
  const closures = resolvedList.map((r) => (new Date(r.resolvedAt) - new Date(r.createdAt)) / 3600000)
  const avgClosure = closures.length ? closures.reduce((a, b) => a + b, 0) / closures.length : 0

  const byCategory = db.categories
    .map((c) => {
      const items = all.filter((r) => r.categorySlug === c.slug)
      return { slug: c.slug, name: c.name, count: items.length, open: items.filter((r) => OPEN.has(r.status)).length }
    })
    .filter((c) => c.count)
    .sort((a, b) => b.count - a.count)

  const byLocation = db.locations
    .map((l) => {
      const items = all.filter((r) => r.locationId === l.id)
      return {
        id: l.id,
        name: l.name,
        building: l.building,
        count: items.length,
        open: items.filter((r) => OPEN.has(r.status)).length
      }
    })
    .filter((l) => l.count)
    .sort((a, b) => b.count - a.count)

  const nowWeek = startOfWeek(Date.now())
  const weekly = Array.from({ length: 6 }, (_, i) => {
    const start = nowWeek - (5 - i) * 7 * 86400000
    const end = start + 7 * 86400000
    const created = all.filter((r) => {
      const t = new Date(r.createdAt).getTime()
      return t >= start && t < end
    }).length
    const resolved = all.filter((r) => {
      if (!r.resolvedAt) return false
      const t = new Date(r.resolvedAt).getTime()
      return t >= start && t < end
    }).length
    return {
      label: new Date(start).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      created,
      resolved
    }
  })

  const repeatMap = {}
  for (const r of all) {
    const key = `${r.locationId}|${r.categorySlug}`
    repeatMap[key] = repeatMap[key] || { locationId: r.locationId, categorySlug: r.categorySlug, count: 0, lastAt: r.createdAt }
    repeatMap[key].count += 1
    if (new Date(r.createdAt) > new Date(repeatMap[key].lastAt)) repeatMap[key].lastAt = r.createdAt
  }
  const repeatOffenders = Object.values(repeatMap)
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((x) => {
      const loc = db.locations.find((l) => l.id === x.locationId)
      const cat = db.categories.find((c) => c.slug === x.categorySlug)
      return {
        location: `${loc?.building}, ${loc?.name}`,
        category: cat?.name,
        count: x.count,
        lastAt: x.lastAt
      }
    })

  const techLoad = db.users
    .filter((u) => u.role === 'technician')
    .map((t) => {
      const assigned = all.filter((r) => r.assigneeId === t.id)
      const done = assigned.filter((r) => r.resolvedAt)
      const hours = done.map((r) => (new Date(r.resolvedAt) - new Date(r.createdAt)) / 3600000)
      return {
        id: t.id,
        name: t.name,
        department: t.department,
        available: t.available,
        shift: t.shift,
        open: assigned.filter((r) => OPEN.has(r.status)).length,
        resolved: done.length,
        avgHours: hours.length ? Math.round(hours.reduce((a, b) => a + b, 0) / hours.length) : null
      }
    })
    .sort((a, b) => b.open - a.open)

  const overrides = all.reduce((n, r) => n + r.events.filter((e) => e.type === 'ai_override').length, 0)
  const aiTickets = all.filter((r) => r.ai?.categoryConfidence).length

  res.json({
    kpis: {
      total: all.length,
      open: openList.length,
      inProgress: all.filter((r) => r.status === 'in_progress').length,
      awaitingReview: all.filter((r) => ['reported', 'review'].includes(r.status)).length,
      resolved: all.filter((r) => ['resolved', 'closed'].includes(r.status)).length,
      criticalOpen: openList.filter((r) => r.severity === 'critical').length,
      overdue: openList.filter((r) => new Date(r.dueAt) < Date.now()).length,
      avgClosureHours: Math.round(avgClosure * 10) / 10,
      reopenRate: Math.round(((all.filter((r) => r.status === 'reopened').length / Math.max(closedList.length + all.filter((r) => r.status === 'reopened').length, 1)) * 100)),
      closed: closedList.length
    },
    byStatus: Object.entries(STATUS_LABEL).map(([key, label]) => ({
      key,
      label,
      count: all.filter((r) => r.status === key).length
    })),
    bySeverity: ['critical', 'high', 'medium', 'low'].map((level) => ({
      level,
      count: all.filter((r) => r.severity === level).length,
      open: openList.filter((r) => r.severity === level).length
    })),
    byCategory,
    byLocation,
    weekly,
    repeatOffenders,
    techLoad,
    ai: {
      coverage: Math.round((aiTickets / Math.max(all.length, 1)) * 100),
      overrides
    }
  })
})

router.get('/activity', authRequired, (req, res) => {
  if (!isStaff(req.user)) {
    return res.status(403).json({ error: 'Managers only.' })
  }
  const db = getDb()
  const feed = []
  for (const r of db.requests) {
    for (const e of r.events) {
      feed.push({
        id: e.id,
        at: e.at,
        type: e.type,
        note: e.note,
        ticketId: r.id,
        ticketTitle: r.title,
        actor: publicUser(db.users.find((u) => u.id === e.actorId))
      })
    }
  }
  feed.sort((a, b) => new Date(b.at) - new Date(a.at))
  res.json({ activity: feed.slice(0, 18) })
})

/* ------------------------------------------------------------ notifications */

router.get('/notifications', authRequired, (req, res) => {
  const db = getDb()
  const mine = db.notifications
    .filter((n) => n.userId === req.user.id)
    .sort((a, b) => new Date(b.at) - new Date(a.at))
  res.json({ notifications: mine, unread: mine.filter((n) => !n.read).length })
})

router.post('/notifications/read', authRequired, wrap(async (req, res) => {
  const db = getDb()
  const { id } = req.body || {}
  for (const n of db.notifications) {
    if (n.userId === req.user.id && (!id || n.id === id)) n.read = true
  }
  await save()
  const mine = db.notifications.filter((n) => n.userId === req.user.id)
  res.json({ unread: mine.filter((n) => !n.read).length })
}))

/* -------------------------------------------------------------------- admin */

router.get('/admin/overview', authRequired, (req, res) => {
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Admins only.' })
  const db = getDb()
  res.json({
    users: db.users.map(publicUser),
    locations: db.locations,
    categories: db.categories,
    audit: db.requests.length
  })
})

/* People and spaces: an administrator may change these, and so may the one
   super admin. Nobody may create a second super admin. */
const canConfigure = (user) => user.role === 'admin' || isSuper(user)

const CONFIG_ROLES = ['requester', 'technician', 'manager', 'admin']

router.post('/admin/users', authRequired, wrap(async (req, res) => {
  if (!canConfigure(req.user)) return res.status(403).json({ error: 'Admins only.' })
  const db = getDb()
  const { name, email, password, role = 'requester', department = '', skills = [], zone = 'north', shift = '09:00–18:00' } = req.body || {}
  const cleanName = String(name || '').trim()
  const cleanEmail = String(email || '').trim()
  if (!cleanName || !cleanEmail) return res.status(400).json({ error: 'Name and email are required.' })
  if (role === 'superadmin') {
    return res.status(400).json({ error: 'There can only be one Super Admin.' })
  }
  if (!CONFIG_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Unknown role.' })
  }
  if (db.users.some((u) => u.email.toLowerCase() === cleanEmail.toLowerCase())) {
    return res.status(400).json({ error: 'That email is already on the ledger.' })
  }
  const hasPassword = password !== undefined && password !== null && password !== ''
  if (hasPassword && (typeof password !== 'string' || password.length < 6)) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' })
  }
  const user = {
    id: `U${db.users.length + 1}-${Math.random().toString(36).slice(2, 5)}`,
    name: cleanName,
    email: cleanEmail,
    passwordHash: hashPassword(hasPassword ? password : DEFAULT_USER_PASSWORD),
    role,
    department,
    skills: Array.isArray(skills) ? skills : [],
    zone,
    available: true,
    shift,
    createdAt: now()
  }
  db.users.push(user)
  await save()
  res.status(201).json({ user: publicUser(user) })
}))

router.patch('/admin/users/:id', authRequired, wrap(async (req, res) => {
  if (!canConfigure(req.user)) return res.status(403).json({ error: 'Admins only.' })
  const db = getDb()
  const user = db.users.find((u) => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'No such user.' })
  // The Super Admin is built into the system: it cannot be edited, disabled,
  // renamed or demoted.
  if (user.id === SUPERADMIN_ID || user.role === 'superadmin') {
    return res.status(400).json({ error: 'The Super Admin is a built-in account and cannot be changed.' })
  }
  const body = req.body || {}
  if (body.role === 'superadmin') {
    return res.status(400).json({ error: 'There can only be one Super Admin.' })
  }
  if (body.role !== undefined && !CONFIG_ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'Unknown role.' })
  }

  // Validate every field before mutating anything.
  let nextName
  let nextEmail
  let nextPasswordHash
  if (body.name !== undefined) {
    nextName = String(body.name).trim()
    if (!nextName) return res.status(400).json({ error: 'Name cannot be empty.' })
  }
  if (body.email !== undefined) {
    nextEmail = String(body.email).trim()
    if (!nextEmail) return res.status(400).json({ error: 'Email cannot be empty.' })
    if (db.users.some((u) => u.id !== user.id && u.email.toLowerCase() === nextEmail.toLowerCase())) {
      return res.status(400).json({ error: 'That email is already on the ledger.' })
    }
  }
  if (body.password !== undefined) {
    if (typeof body.password !== 'string' || body.password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' })
    }
    nextPasswordHash = hashPassword(body.password)
  }

  if (nextName !== undefined) user.name = nextName
  if (nextEmail !== undefined) user.email = nextEmail
  if (nextPasswordHash) user.passwordHash = nextPasswordHash
  if (body.available !== undefined) user.available = Boolean(body.available)
  if (body.shift !== undefined) user.shift = String(body.shift)
  if (body.department !== undefined) user.department = String(body.department)
  if (body.skills !== undefined) user.skills = Array.isArray(body.skills) ? body.skills : []
  if (body.role !== undefined) user.role = body.role
  await save()
  res.json({ user: publicUser(user) })
}))

router.delete('/admin/users/:id', authRequired, wrap(async (req, res) => {
  if (!canConfigure(req.user)) return res.status(403).json({ error: 'Admins only.' })
  const db = getDb()
  const user = db.users.find((u) => u.id === req.params.id)
  if (!user) return res.status(404).json({ error: 'No such user.' })
  if (user.id === SUPERADMIN_ID || user.role === 'superadmin') {
    return res.status(400).json({ error: 'The Super Admin is a built-in account and cannot be removed.' })
  }
  if (user.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot remove your own account.' })
  }
  const openAssigned = db.requests.filter((r) => r.assigneeId === user.id && OPEN.has(r.status))
  if (openAssigned.length) {
    return res.status(400).json({
      error: `${user.name} still has ${openAssigned.length} open ticket${openAssigned.length === 1 ? '' : 's'}. Reassign them before removing the account.`
    })
  }
  db.users = db.users.filter((u) => u.id !== user.id)
  db.notifications = db.notifications.filter((n) => n.userId !== user.id)
  await save()
  res.json({ ok: true, removed: user.id })
}))

router.post('/admin/locations', authRequired, wrap(async (req, res) => {
  if (!canConfigure(req.user)) return res.status(403).json({ error: 'Admins only.' })
  const db = getDb()
  const { name, building, floor = 'Ground', zone = 'north', code = '', type = 'office' } = req.body || {}
  if (!String(name || '').trim() || !String(building || '').trim()) return res.status(400).json({ error: 'Building and space name are required.' })
  const location = { id: `LOC-${db.locations.length + 1}-${Math.random().toString(36).slice(2, 5)}`, name: String(name).trim(), type, building: String(building).trim(), floor, zone, code }
  db.locations.push(location)
  await save()
  res.status(201).json({ location })
}))

router.post('/admin/buildings', authRequired, wrap(async (req, res) => {
  if (!isSuper(req.user)) return res.status(403).json({ error: 'Only the Super Admin can add a whole building.' })
  const db = getDb()
  try {
    const result = addBuilding(db, req.body || {})
    await save()
    res.status(201).json(result)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
}))

router.post('/admin/categories', authRequired, wrap(async (req, res) => {
  if (!canConfigure(req.user)) return res.status(403).json({ error: 'Admins only.' })
  const db = getDb()
  const { name, description = '' } = req.body || {}
  if (!String(name || '').trim()) return res.status(400).json({ error: 'Give the category a name.' })
  const slug = String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  if (!slug) return res.status(400).json({ error: 'Give the category a name with letters or numbers.' })
  if (db.categories.some((c) => c.slug === slug)) {
    return res.status(400).json({ error: 'That category is already on the ledger.' })
  }
  const category = { id: `CAT-${db.categories.length + 1}-${Math.random().toString(36).slice(2, 5)}`, slug, name: String(name).trim(), description }
  db.categories.push(category)
  await save()
  res.status(201).json({ category })
}))
