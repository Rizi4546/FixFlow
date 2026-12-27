import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { initDb, closeDb, ROOT, UPLOAD_DIR } from './store.js'
import { router } from './routes.js'

const app = express()
const PORT = Number(process.env.PORT || 5178)

app.disable('x-powered-by')
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'same-origin')
  next()
})
app.use(express.json({ limit: '8mb' }))
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1d' }))
app.use('/api', router)

app.get('/api/health', (req, res) => res.json({ ok: true, at: new Date().toISOString() }))

// Unknown API paths answer in JSON (the client always parses JSON).
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }))

// Serve the built client when it exists (npm run build && npm start).
const dist = path.join(ROOT, 'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h' }))
  app.get(/^\/(?!api|uploads).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body.' })
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request body is too large.' })
  }
  console.error('[fixflow]', err)
  res.status(500).json({ error: 'Something went wrong on the server.' })
})

await initDb()

const server = app.listen(PORT, () => {
  console.log(`FixFlow API listening on http://localhost:${PORT}`)
})

// Finish in-flight saves before exiting so the ledger is never left mid-write.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => {
      closeDb().finally(() => process.exit(0))
    })
    server.closeAllConnections?.()
  })
}
