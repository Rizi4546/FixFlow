#!/usr/bin/env node
/* Super Admin terminal tool.
   Add a whole building to the ledger without opening the web app.

     npm run admin -- add-building --name "Building B" --floors 7 \
       --offices 6 --washrooms 2 --halls 1 --zone north

   Optional: --extras "meeting:Meeting Room,kitchen:Pantry,storage:Storage Room"
   Optional: --prefix B   (room code letter, chosen automatically by default)

     npm run admin -- list

   If the server is running the tool uses the API, so live data stays correct.
   If the server is down the tool writes the SQLite ledger directly. */

import { addBuilding, floorNames, parseExtras, DEFAULT_EXTRAS } from './buildings.js'
import { initDb, save, closeDb } from './store.js'

const API = process.env.FIXFLOW_API || `http://localhost:${process.env.PORT || 5178}`

const HELP = `
FixFlow — Super Admin terminal tool

  npm run admin -- add-building --name "<name>" [options]
      --name        Building name, for example "Building B"       (required)
      --floors      Number of levels, Ground counts as one        (default 7)
      --offices     Offices on every floor                        (default 6)
      --washrooms   Washrooms on every floor                      (default 2)
      --halls       Halls on every floor                          (default 1)
      --extras      Extra rooms: "meeting:Meeting Room,pantry:Pantry"
      --zone        north, south or east                          (default north)
      --prefix      Room code letter                              (automatic)

  npm run admin -- list
      Show every building and how many spaces it has.

  Sign in to the web app as Super Admin with user "admin" and password "admin".
`

function parseFlags(argv) {
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[i + 1]
    if (!next || next.startsWith('--')) flags[key] = true
    else { flags[key] = next; i += 1 }
  }
  return flags
}

function describe(options) {
  const floors = floorNames(options.floors ?? 7)
  const extras = parseExtras(options.extras).length ? parseExtras(options.extras) : DEFAULT_EXTRAS
  const perFloor = Number(options.halls ?? 1) + Number(options.washrooms ?? 2) + Number(options.offices ?? 6) + extras.length
  console.log('')
  console.log(`Building : ${options.name}`)
  console.log(`Floors   : ${floors.length} — ${floors.join(', ')}`)
  console.log(`Per floor: ${perFloor} spaces (${options.halls ?? 1} hall, ${options.washrooms ?? 2} washrooms, ${options.offices ?? 6} offices, ${extras.length} other)`)
  console.log(`Total    : ${floors.length * perFloor} spaces`)
  console.log('')
}

async function serverIsUp() {
  try {
    const res = await fetch(`${API}/api/health`)
    return res.ok
  } catch {
    return false
  }
}

async function viaServer(options) {
  const user = process.env.FIXFLOW_ADMIN_USER || process.env.SUPERADMIN_USER || 'admin'
  const password = process.env.FIXFLOW_ADMIN_PASS || process.env.SUPERADMIN_PASSWORD || 'admin'
  const loginRes = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user, password })
  })
  const login = await loginRes.json().catch(() => ({}))
  if (!loginRes.ok) {
    throw new Error(`The server is running but the Super Admin sign-in failed: ${login.error || loginRes.status}. Set SUPERADMIN_USER / SUPERADMIN_PASSWORD (or FIXFLOW_ADMIN_USER / FIXFLOW_ADMIN_PASS) to match the running server, or stop the server and run the tool again.`)
  }
  const res = await fetch(`${API}/api/admin/buildings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
    body: JSON.stringify(options)
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || `Server said ${res.status}.`)
  return { ...body, live: true }
}

async function viaDatabase(options) {
  const db = await initDb()
  const result = addBuilding(db, options)
  await save()
  return { ...result, live: false }
}

async function listBuildings() {
  const db = await initDb()
  const map = new Map()
  for (const loc of db.locations) {
    if (!map.has(loc.building)) map.set(loc.building, { spaces: 0, floors: new Set() })
    const entry = map.get(loc.building)
    entry.spaces += 1
    entry.floors.add(loc.floor)
  }
  console.log('')
  if (map.size === 0) {
    console.log('No buildings yet. Add one with "npm run admin -- add-building --name \\"Building A\\"".')
  }
  for (const [name, entry] of [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`${name.padEnd(24)} ${String(entry.spaces).padStart(4)} spaces   ${entry.floors.size} floors`)
  }
  console.log('')
}

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  if (!command || command === 'help' || command === '--help' || command === '-h') {
    console.log(HELP)
    return
  }

  if (command === 'list') {
    await listBuildings()
    return
  }

  if (command !== 'add-building') {
    console.log(`Unknown command "${command}".`)
    console.log(HELP)
    process.exitCode = 1
    return
  }

  const flags = parseFlags(rest)
  const options = {
    name: typeof flags.name === 'string' ? flags.name : '',
    floors: flags.floors,
    offices: flags.offices,
    washrooms: flags.washrooms,
    halls: flags.halls,
    extras: typeof flags.extras === 'string' ? flags.extras : '',
    zone: typeof flags.zone === 'string' ? flags.zone : 'north',
    prefix: typeof flags.prefix === 'string' ? flags.prefix : ''
  }

  describe(options)

  const up = await serverIsUp()
  const result = up ? await viaServer(options) : await viaDatabase(options)

  console.log(`Added ${result.building}: ${result.spaces} spaces (code letter ${result.prefix}).`)
  console.log(result.live
    ? 'The running server has the new building. Reload the page to see it.'
    : 'The server was not running. Start it with "npm start" to see the new building.')
  console.log('')
}

main()
  .catch((err) => {
    console.error(`Error: ${err.message}`)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeDb().catch(() => {})
  })
