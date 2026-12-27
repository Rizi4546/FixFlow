import crypto from 'node:crypto'

const KEY_LENGTH = 32
const LEGACY_SHA256 = /^[0-9a-f]{64}$/i

/** Hash a password with a random salt (scrypt). Stored as scrypt$<salt>$<hash>. */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(String(password ?? ''), salt, KEY_LENGTH).toString('hex')
  return `scrypt$${salt}$${derived}`
}

/**
 * Check a password against a stored hash. Returns { ok, needsRehash }.
 * Legacy unsalted SHA-256 hashes from older ledgers are still accepted once
 * and flagged so the caller can upgrade them on a successful sign-in.
 */
export function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string' || !stored) {
    return { ok: false, needsRehash: false }
  }

  if (stored.startsWith('scrypt$')) {
    const [, salt, digest] = stored.split('$')
    if (!salt || !digest) return { ok: false, needsRehash: false }
    const expected = Buffer.from(digest, 'hex')
    if (expected.length !== KEY_LENGTH) return { ok: false, needsRehash: false }
    const actual = crypto.scryptSync(password, salt, KEY_LENGTH)
    return { ok: crypto.timingSafeEqual(actual, expected), needsRehash: false }
  }

  if (LEGACY_SHA256.test(stored)) {
    const actual = crypto.createHash('sha256').update(password).digest()
    const expected = Buffer.from(stored, 'hex')
    const ok = actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
    return { ok, needsRehash: ok }
  }

  return { ok: false, needsRehash: false }
}
