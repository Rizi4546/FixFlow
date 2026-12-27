import { hashPassword } from './passwords.js'

export const SUPERADMIN_ID = 'U0'

/* Built-in Super Admin credentials. Override with environment variables in production. */
export const SUPERADMIN_USER = (process.env.SUPERADMIN_USER || 'admin').trim() || 'admin'
export const SUPERADMIN_PASSWORD = process.env.SUPERADMIN_PASSWORD || 'admin'

/* The password new accounts start with when no initial password is supplied. */
export const DEFAULT_USER_PASSWORD = 'fixflow'

// The password hash is computed once per process (scrypt is deliberately slow),
// keyed by the configured credentials so tests or tools can change env vars.
let cachedKey = ''
let cachedBase = null

/**
 * The permanent vendor account. It is baked into the application: the store
 * re-creates it on load and before every save, so it can never be deleted,
 * demoted, renamed or locked out by accident.
 */
export function builtinSuperadmin(createdAt = new Date().toISOString()) {
  const key = `${SUPERADMIN_USER}\u0000${SUPERADMIN_PASSWORD}`
  if (key !== cachedKey) {
    cachedKey = key
    cachedBase = {
      id: SUPERADMIN_ID,
      name: 'Super Admin',
      email: SUPERADMIN_USER,
      passwordHash: hashPassword(SUPERADMIN_PASSWORD),
      role: 'superadmin',
      department: 'Vendor',
      skills: [],
      zone: 'north',
      available: true,
      shift: 'always'
    }
  }
  return { ...cachedBase, skills: [], createdAt }
}

/** Organisation defaults for a fresh installation (no demo customer attached). */
export function defaultOrg() {
  return {
    name: (process.env.ORG_NAME || 'Your Organisation').trim() || 'Your Organisation',
    plan: 'Business',
    reference: '',
    slaHours: { critical: 4, high: 24, medium: 72, low: 120 }
  }
}

/** Generic facilities taxonomy shipped with every installation. */
export const DEFAULT_CATEGORIES = [
  ['hvac', 'HVAC', 'Cooling, heating, ventilation and air handling'],
  ['electrical', 'Electrical', 'Power, lighting, sockets, distribution boards'],
  ['plumbing', 'Plumbing', 'Water supply, drainage, leaks and sanitary fittings'],
  ['network', 'Network', 'Connectivity, access points, cabling and printers'],
  ['furniture', 'Furniture', 'Desks, chairs, storage and fittings'],
  ['doors', 'Doors & Windows', 'Access, glazing, locks and closures'],
  ['cleaning', 'Cleaning', 'Housekeeping, waste and hygiene'],
  ['safety', 'Safety', 'Fire, egress, guards and hazard control'],
  ['equipment', 'Equipment', 'Lifts, pumps, motors and appliances'],
  ['other', 'Unclassified', 'Awaiting human categorisation']
].map(([slug, name, description], i) => ({ id: `CAT-${i + 1}`, slug, name, description }))
