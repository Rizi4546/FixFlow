import sqlite3 from 'sqlite3'
import { open } from 'sqlite'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { builtinSuperadmin, defaultOrg, DEFAULT_CATEGORIES, SUPERADMIN_ID } from './builtin.js'

// All paths are anchored to this file, not the process working directory, so
// the server, seed script and admin CLI work the same from any folder.
const HERE = path.dirname(fileURLToPath(import.meta.url))
export const ROOT = path.resolve(HERE, '..')
export const DATA_DIR = path.join(HERE, 'data')
export const DB_FILE = path.join(DATA_DIR, 'db.sqlite')
export const UPLOAD_DIR = path.join(HERE, 'uploads')

let db = null
let cache = null
let saveQueue = Promise.resolve()

// Helper to parse JSON safely
function parseJson(value, defaultValue = null) {
  if (value === null || value === undefined) return defaultValue
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return defaultValue
  }
}

// Helper to convert boolean to int
function boolToInt(val) {
  return val ? 1 : 0
}

export async function initDb() {
  if (cache) return cache

  fs.mkdirSync(DATA_DIR, { recursive: true })
  fs.mkdirSync(UPLOAD_DIR, { recursive: true })
  db = await open({
    driver: sqlite3.Database,
    filename: DB_FILE
  })

  await db.exec('PRAGMA journal_mode=WAL')

  // Create tables
  await db.exec(`
    CREATE TABLE IF NOT EXISTS org (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `)

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      passwordHash TEXT NOT NULL,
      role TEXT NOT NULL,
      department TEXT,
      skills TEXT,
      zone TEXT,
      available INTEGER DEFAULT 1,
      shift TEXT,
      createdAt TEXT
    )
  `)

  await db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT
    )
  `)

  await db.exec(`
    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT,
      building TEXT,
      floor TEXT,
      zone TEXT,
      code TEXT
    )
  `)

  await db.exec(`
    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      locationId TEXT,
      requesterId TEXT,
      categoryId TEXT,
      categorySlug TEXT NOT NULL,
      severity TEXT NOT NULL,
      priority TEXT NOT NULL,
      status TEXT NOT NULL,
      assigneeId TEXT,
      createdAt TEXT,
      updatedAt TEXT,
      resolvedAt TEXT,
      closedAt TEXT,
      dueAt TEXT,
      ai TEXT,
      photoUrl TEXT,
      evidence TEXT,
      events TEXT
    )
  `)

  await db.exec(`
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      requestId TEXT NOT NULL,
      kind TEXT,
      title TEXT,
      body TEXT,
      read INTEGER DEFAULT 0,
      at TEXT
    )
  `)

  // Load data into cache. A brand-new (or emptied) database becomes a clean
  // installation: only the built-in Super Admin and default categories, with
  // no demo users, spaces or tickets.
  cache = await loadCache(db)
  protectBuiltins(cache)
  await save()
  return cache
}

/**
 * Enforces the invariants of a clean, safe ledger:
 *  - the built-in Super Admin always exists, with its canonical id, role,
 *    login, password and name, and is the only superadmin account;
 *  - the organisation record and default category taxonomy exist;
 *  - collection fields are arrays.
 * Runs on load and before every save, so an accidental removal in memory or
 * on disk is repaired before anything is persisted.
 */
export function protectBuiltins(db) {
  if (!db) return
  const builtin = builtinSuperadmin()
  const existing = db.users?.find((u) => u.id === SUPERADMIN_ID)
  const others = (db.users || []).filter((u) => u.id !== SUPERADMIN_ID && u.role !== 'superadmin')
  if (existing) {
    Object.assign(existing, builtin, { createdAt: existing.createdAt || builtin.createdAt })
    db.users = [existing, ...others]
  } else {
    db.users = [builtin, ...others]
  }

  const baseOrg = defaultOrg()
  if (!db.org || typeof db.org !== 'object') {
    db.org = baseOrg
  } else {
    db.org = {
      ...baseOrg,
      ...db.org,
      name: db.org.name || baseOrg.name,
      slaHours: { ...baseOrg.slaHours, ...(db.org.slaHours || {}) }
    }
  }

  if (!Array.isArray(db.categories) || db.categories.length === 0) {
    db.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  }
  for (const key of ['locations', 'requests', 'notifications']) {
    if (!Array.isArray(db[key])) db[key] = []
  }
}

/**
 * Replaces the ledger with the demo dataset (npm run seed). Used for demos and
 * development only; production installations start with the clean defaults.
 */
export async function seedDemo() {
  const { buildSeed } = await import('./seed.js')
  if (!db) await initDb()
  const data = buildSeed()
  cache = {
    org: data.org,
    users: data.users,
    categories: data.categories,
    locations: data.locations,
    requests: data.requests,
    notifications: data.notifications
  }
  protectBuiltins(cache)
  await save()
  return cache
}

async function loadCache(database) {
  const orgRow = await database.get('SELECT value FROM org WHERE key = ?', ['org'])
  const org = orgRow ? parseJson(orgRow.value, {}) : {}

  const usersRows = await database.all('SELECT id, name, email, passwordHash, role, department, skills, zone, available, shift, createdAt FROM users')
  const users = usersRows.map(u => ({
    id: u.id,
    name: u.name,
    email: u.email,
    passwordHash: u.passwordHash,
    role: u.role,
    department: u.department,
    skills: parseJson(u.skills, []),
    zone: u.zone,
    available: Boolean(u.available),
    shift: u.shift,
    createdAt: u.createdAt
  }))

  const categoriesRows = await database.all('SELECT id, slug, name, description FROM categories')
  const categories = categoriesRows.map(c => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description
  }))

  const locationsRows = await database.all('SELECT id, name, type, building, floor, zone, code FROM locations')
  const locations = locationsRows.map(l => ({
    id: l.id,
    name: l.name,
    type: l.type,
    building: l.building,
    floor: l.floor,
    zone: l.zone,
    code: l.code
  }))

  const requestsRows = await database.all('SELECT id, title, description, locationId, requesterId, categoryId, categorySlug, severity, priority, status, assigneeId, createdAt, updatedAt, resolvedAt, closedAt, dueAt, ai, photoUrl, evidence, events FROM requests')
  const requests = requestsRows.map(r => ({
    id: r.id,
    title: r.title,
    description: r.description,
    locationId: r.locationId,
    requesterId: r.requesterId,
    categoryId: r.categoryId,
    categorySlug: r.categorySlug,
    severity: r.severity,
    priority: r.priority,
    status: r.status,
    assigneeId: r.assigneeId,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    resolvedAt: r.resolvedAt,
    closedAt: r.closedAt,
    dueAt: r.dueAt,
    ai: parseJson(r.ai, {}),
    photoUrl: r.photoUrl,
    evidence: parseJson(r.evidence, []),
    events: parseJson(r.events, [])
  }))

  const notificationsRows = await database.all('SELECT id, userId, requestId, kind, title, body, read, at FROM notifications')
  const notifications = notificationsRows.map(n => ({
    id: n.id,
    userId: n.userId,
    requestId: n.requestId,
    kind: n.kind,
    title: n.title,
    body: n.body,
    read: Boolean(n.read),
    at: n.at
  }))

  return {
    org,
    users,
    categories,
    locations,
    requests,
    notifications
  }
}

export function getDb() {
  if (!cache) throw new Error('Database not initialised — call initDb() first.')
  return cache
}

/**
 * Persists the whole in-memory ledger inside one transaction. Calls are queued
 * so two overlapping requests can never interleave their writes, and callers
 * can `await save()` before sending a response.
 */
export function save() {
  protectBuiltins(cache)
  const run = saveQueue.then(writeAll)
  saveQueue = run.catch(() => {})
  return run
}

async function writeAll() {
  if (!db || !cache) return

  await db.exec('BEGIN IMMEDIATE')
  try {
    // Save org
    await db.run('INSERT OR REPLACE INTO org (key, value) VALUES (?, ?)', ['org', JSON.stringify(cache.org)])

    // Save users
    await db.run('DELETE FROM users')
    for (const user of cache.users) {
      await db.run(
        'INSERT INTO users (id, name, email, passwordHash, role, department, skills, zone, available, shift, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [user.id, user.name, user.email, user.passwordHash, user.role, user.department, JSON.stringify(user.skills || []), user.zone, user.available ? 1 : 0, user.shift, user.createdAt]
      )
    }

    // Save categories
    await db.run('DELETE FROM categories')
    for (const cat of cache.categories) {
      await db.run(
        'INSERT INTO categories (id, slug, name, description) VALUES (?, ?, ?, ?)',
        [cat.id, cat.slug, cat.name, cat.description]
      )
    }

    // Save locations
    await db.run('DELETE FROM locations')
    for (const loc of cache.locations) {
      await db.run(
        'INSERT INTO locations (id, name, type, building, floor, zone, code) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [loc.id, loc.name, loc.type, loc.building, loc.floor, loc.zone, loc.code]
      )
    }

    // Save requests - with 20 ? placeholders
    await db.run('DELETE FROM requests')
    for (const req of cache.requests) {
      await db.run(
        'INSERT INTO requests (id, title, description, locationId, requesterId, categoryId, categorySlug, severity, priority, status, assigneeId, createdAt, updatedAt, resolvedAt, closedAt, dueAt, ai, photoUrl, evidence, events) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          req.id, req.title, req.description, req.locationId, req.requesterId, req.categoryId,
          req.categorySlug, req.severity, req.priority, req.status, req.assigneeId,
          req.createdAt, req.updatedAt, req.resolvedAt, req.closedAt, req.dueAt,
          JSON.stringify(req.ai || {}), req.photoUrl,
          JSON.stringify(req.evidence || []), JSON.stringify(req.events || [])
        ]
      )
    }

    // Save notifications
    await db.run('DELETE FROM notifications')
    for (const notif of cache.notifications) {
      await db.run(
        'INSERT INTO notifications (id, userId, requestId, kind, title, body, read, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [notif.id, notif.userId, notif.requestId, notif.kind, notif.title, notif.body, notif.read ? 1 : 0, notif.at]
      )
    }

    await db.exec('COMMIT')
  } catch (err) {
    await db.exec('ROLLBACK').catch(() => {})
    throw err
  }
}

export async function closeDb() {
  await saveQueue.catch(() => {})
  if (db) {
    await db.close()
    db = null
    cache = null
  }
}

export function id(prefix = '') {
  return `${prefix}${crypto.randomBytes(6).toString('hex')}`
}

export function now() {
  return new Date().toISOString()
}

/* Session tokens: HMAC-signed, valid for 7 days. The signing secret comes from
   FIXFLOW_SECRET or, when unset, a random key generated once and kept beside
   the database in server/data/.secret (never committed; rotated by reset). */
export const SECRET_FILE = path.join(DATA_DIR, '.secret')
export const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000

let tokenSecret = null

function getTokenSecret() {
  if (tokenSecret) return tokenSecret
  if (process.env.FIXFLOW_SECRET) {
    tokenSecret = process.env.FIXFLOW_SECRET
    return tokenSecret
  }
  try {
    tokenSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim()
  } catch {
    tokenSecret = ''
  }
  if (!tokenSecret || tokenSecret.length < 32) {
    tokenSecret = crypto.randomBytes(32).toString('hex')
    fs.mkdirSync(DATA_DIR, { recursive: true })
    fs.writeFileSync(SECRET_FILE, tokenSecret, { mode: 0o600 })
  }
  return tokenSecret
}

export function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: Date.now() })).toString('base64url')
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payload, sig] = parts
  const expected = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url')
  if (sig.length !== expected.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
  try {
    const { sub, iat } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (!sub || typeof iat !== 'number') return null
    const age = Date.now() - iat
    if (age < 0 || age > TOKEN_TTL_MS) return null
    return sub
  } catch {
    return null
  }
}

export function saveDataUrl(dataUrl, prefix = 'photo') {
  if (typeof dataUrl !== 'string') return null
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/i.exec(dataUrl)
  if (!match) return null
  const ext = match[1].toLowerCase().replace('jpeg', 'jpg')
  const buf = Buffer.from(match[2], 'base64')
  if (buf.length > 6 * 1024 * 1024) return null
  const name = `${prefix}-${crypto.randomBytes(5).toString('hex')}.${ext}`
  fs.mkdirSync(UPLOAD_DIR, { recursive: true })
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf)
  return `/uploads/${name}`
}