/* Builds a whole building of location records.
   Used by the super admin terminal tool and by the API, so one building looks
   the same no matter where it was created. */

const pad2 = (n) => String(n).padStart(2, '0')

export const FLOOR_ORDER_HINT = 'Ground, Floor 1, Floor 2 …'

export function floorNames(count) {
  const n = Math.max(1, Math.min(50, Number(count) || 1))
  return Array.from({ length: n }, (_, i) => {
    if (i === 0) return 'Ground'
    return `Floor ${i}`
  })
}

export function legalPrefix(name = '', existingPrefixes = []) {
  const base = String(name).replace(/[^a-z0-9]/gi, '').slice(-1).toUpperCase() || 'B'
  if (!existingPrefixes.includes(base)) return base
  for (let i = 2; i < 100; i += 1) {
    const next = `${base}${i}`
    if (!existingPrefixes.includes(next)) return next
  }
  return base
}

function roomList({ floor, floorIndex, offices, washrooms, halls, extras, prefix }) {
  const rooms = []

  for (let i = 0; i < halls; i += 1) {
    const name = halls === 1
      ? (floorIndex === 0 ? 'Main Hall' : 'Central Hall')
      : `Hall ${i + 1}`
    rooms.push(['hall', name])
  }

  const washroomNames = ["Men's Washroom", "Women's Washroom", 'Accessible Washroom', 'Staff Washroom']
  for (let i = 0; i < washrooms; i += 1) {
    rooms.push(['washroom', washroomNames[i] || `Washroom ${i + 1}`])
  }

  for (let i = 0; i < offices; i += 1) {
    const n = pad2(i + 1)
    rooms.push(['office', floorIndex === 0 ? `Office G${n}` : `Office ${floorIndex}${n}`])
  }

  for (const [type, name] of extras) {
    rooms.push([type, name])
  }

  return rooms.map(([type, name], i) => ({
    name,
    type,
    floor,
    code: `${prefix}-${floorIndex}-${pad2(i + 1)}`
  }))
}

export function parseExtras(text) {
  if (!text) return []
  const list = Array.isArray(text) ? text : String(text).split(',')
  return list
    .map((raw) => String(raw).trim())
    .filter(Boolean)
    .map((raw) => {
      const [head, tail] = raw.split(':')
      const type = (tail ? head : 'extra').trim().toLowerCase()
      const name = (tail || head).trim()
      return [type, name]
    })
}

export const DEFAULT_EXTRAS = [
  ['reception', 'Reception'],
  ['meeting', 'Meeting Room'],
  ['kitchen', 'Pantry'],
  ['storage', 'Storage Room']
]

/**
 * Adds one building to the ledger object and returns the new locations.
 * Throws an Error with a readable message when the input is not usable.
 */
export function addBuilding(db, options = {}) {
  const name = String(options.name || '').trim()
  if (!name) throw new Error('Give the building a name, for example "Building B".')
  if (db.locations.some((l) => String(l.building).toLowerCase() === name.toLowerCase())) {
    throw new Error(`A building called "${name}" is already on the ledger.`)
  }

  const zone = String(options.zone || 'north').trim().toLowerCase() || 'north'
  const floors = floorNames(options.floors ?? 7)
  const offices = Math.max(0, Math.min(40, Number(options.offices ?? 6) || 0))
  const washrooms = Math.max(0, Math.min(6, Number(options.washrooms ?? 2) || 0))
  const halls = Math.max(0, Math.min(4, Number(options.halls ?? 1) || 0))
  const extras = parseExtras(options.extras).length ? parseExtras(options.extras) : DEFAULT_EXTRAS

  const usedPrefixes = [...new Set(db.locations.map((l) => String(l.code || '').split('-')[0]).filter(Boolean))]
  const prefix = String(options.prefix || legalPrefix(name, usedPrefixes)).toUpperCase()

  let nextId = db.locations.reduce((max, l) => {
    const m = String(l.id).match(/^LOC-(\d+)$/)
    return m ? Math.max(max, Number(m[1])) : max
  }, 0)

  const created = []
  floors.forEach((floor, floorIndex) => {
    for (const room of roomList({ floor, floorIndex, offices, washrooms, halls, extras, prefix })) {
      nextId += 1
      created.push({
        id: `LOC-${nextId}`,
        name: room.name,
        type: room.type,
        building: name,
        floor: room.floor,
        zone,
        code: room.code
      })
    }
  })

  db.locations.push(...created)

  const nextBuildingNumber = new Set(db.locations.map((l) => l.building)).size
  db.meta = {
    ...(db.meta || {}),
    locationsVersion: Number(db.meta?.locationsVersion || 0) + 1,
    lastBuilding: { name, at: new Date().toISOString(), spaces: created.length, order: nextBuildingNumber }
  }

  return { building: name, prefix, spaces: created.length, locations: created }
}
