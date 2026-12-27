/*
 * Database reset tool.
 *
 *   npm run seed         -> demo ledger (30 days of demo users and tickets)
 *   npm run clean        -> clean installation ready for a customer:
 *                           built-in Super Admin + default categories only,
 *                           no users, spaces, tickets, notifications or uploads.
 *
 * Stop the server before running either command.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DB_FILE, UPLOAD_DIR, SECRET_FILE, initDb, seedDemo, closeDb } from './store.js'

const clean = process.argv.includes('--clean')

// Rotate the session secret too, so old sign-ins do not survive a reset.
for (const file of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`, SECRET_FILE]) {
  try {
    fs.unlinkSync(file)
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`Could not reset ${file}: ${err.message}`)
      console.error('Stop the server first, then run the command again.')
      process.exit(1)
    }
  }
}

// Uploaded photos belong to the old ledger; remove them with it.
try {
  for (const entry of fs.readdirSync(UPLOAD_DIR)) {
    fs.rmSync(path.join(UPLOAD_DIR, entry), { recursive: true, force: true })
  }
} catch (err) {
  if (err.code !== 'ENOENT') {
    console.error(`Could not clear ${UPLOAD_DIR}: ${err.message}`)
    console.error('Stop the server first, then run the command again.')
    process.exit(1)
  }
}

const db = await initDb()

if (clean) {
  console.log(`Clean ledger created: 1 built-in Super Admin, ${db.categories.length} default categories, 0 tickets at ${DB_FILE}`)
} else {
  const seeded = await seedDemo()
  console.log(`Demo ledger seeded with ${seeded.requests.length} tickets (${seeded.users.length} users) at ${DB_FILE}`)
}

await closeDb()
