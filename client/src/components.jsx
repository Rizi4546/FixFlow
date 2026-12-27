import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

/* ------------------------------------------------------------------- icons */

const PATHS = {
  plus: 'M10 3v14M3 10h14',
  ledger: 'M4 3h9l3 3v11H4zM7 7h6M7 10.5h6M7 14h4',
  queue: 'M3 4h14M3 10h14M3 16h9',
  wrench: 'M13.5 3a3.5 3.5 0 0 0-4.4 4.4L4 12.5V16h3.5l5.1-5.1A3.5 3.5 0 0 0 17 6.5L15 8.5 11.5 5z',
  users: 'M7 9a2.6 2.6 0 1 0 0-5.2A2.6 2.6 0 0 0 7 9zM2.5 16c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M13 4.2a2.4 2.4 0 0 1 0 4.6M14 12.2c2 .4 3.5 1.8 3.5 3.8',
  chart: 'M3 17V3M3 17h14M6.5 14V9M10 14V5.5M13.5 14v-3',
  bell: 'M10 3a4 4 0 0 0-4 4v3l-1.4 2.6h10.8L14 10V7a4 4 0 0 0-4-4zM8.2 15.4a2 2 0 0 0 3.6 0',
  out: 'M8 3H4v14h4M12 6.5L15.5 10 12 13.5M15.5 10H8',
  lock: 'M5.5 9.5h9v7h-9zM7.5 9.5V7a2.5 2.5 0 0 1 5 0v2.5M10 12.3v1.8',
  arrow: 'M4 10h11M11 6l4 4-4 4',
  back: 'M16 10H5M9 6l-4 4 4 4',
  search: 'M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12zM13.5 13.5L17 17',
  camera: 'M3 6.5h3l1.2-2h5.6l1.2 2h3v9H3zM10 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  spark: 'M10 2.5l1.6 5.2 5.4 1.8-5.4 1.8L10 17l-1.6-5.7L3 9.5l5.4-1.8z',
  check: 'M4 10.5l4 4 8-9',
  x: 'M5 5l10 10M15 5L5 15',
  clock: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM10 6v4.4l3 1.8',
  pin: 'M10 17s5.5-5 5.5-9a5.5 5.5 0 1 0-11 0c0 4 5.5 9 5.5 9zM10 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
  alert: 'M10 3l7 13H3zM10 8v3.5M10 13.8v.4',
  filter: 'M3 5h14l-5.5 6v5l-3 1v-6z',
  dots: 'M4 10h.01M10 10h.01M16 10h.01',
  chevron: 'M6 8l4 4 4-4',
  close: 'M5 5l10 10M15 5L5 15'
}

export function Icon({ name, size = 17, strokeWidth = 1.4, className = '' }) {
  const d = PATHS[name] || PATHS.dots
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}

/* -------------------------------------------------------------- formatting */

export const fmtTime = (iso) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })

export const fmtDateTime = (iso) => `${fmtDate(iso)} · ${fmtTime(iso)}`

export const fmtLongDate = (d = new Date()) =>
  d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

export function rel(iso) {
  if (!iso) return '—'
  const hours = (Date.now() - new Date(iso).getTime()) / 3600000
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`
  if (hours < 48) return `${Math.round(hours)} h`
  return `${Math.round(hours / 24)} d`
}

export const titleCase = (s = '') => s.charAt(0).toUpperCase() + s.slice(1)

/* ------------------------------------------------------------------ stamps */

export function SeverityStamp({ level, flat = false }) {
  return (
    <span className={`stamp stamp--${level} ${flat ? 'stamp--flat' : ''}`}>
      <span className="dot" style={{ background: 'currentColor' }} />
      {level}
    </span>
  )
}

const STATUS_TONE = {
  reported: 'critical',
  review: 'medium',
  assigned: 'neutral',
  in_progress: 'high',
  resolved: 'low',
  closed: 'neutral',
  reopened: 'critical'
}

export function StatusTag({ status, label }) {
  return (
    <span className="status">
      <span className={`dot dot--${STATUS_TONE[status] || 'low'}`} />
      {label || status.replace('_', ' ')}
    </span>
  )
}

/* ------------------------------------------------------------------ panels */

export function Panel({ title, label, actions, flush = false, tight = false, className = '', children }) {
  return (
    <section className={`panel ${className}`}>
      {(title || label || actions) && (
        <header className="panel-head">
          {title && <h2>{title}</h2>}
          {label && <span className="label">{label}</span>}
          {actions && <div className="row push">{actions}</div>}
        </header>
      )}
      <div className={`panel-body ${flush ? 'panel-body--flush' : ''} ${tight ? 'panel-body--tight' : ''}`}>
        {children}
      </div>
    </section>
  )
}

export function Field({ label, hint, error, children, id }) {
  return (
    <div className="field">
      {label && <label className="label" htmlFor={id}>{label}</label>}
      {children}
      {hint && !error && <span className="field-hint">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </div>
  )
}

export function Empty({ title = 'Nothing on this page', sub = 'The ledger is clear' }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      <p className="empty-sub">{sub}</p>
    </div>
  )
}

/* ------------------------------------------------------------------ charts */

export function VolumeChart({ data = [] }) {
  const W = 560
  const H = 208
  const pad = { l: 30, r: 8, t: 12, b: 26 }
  const innerW = W - pad.l - pad.r
  const innerH = H - pad.t - pad.b
  const max = Math.max(1, ...data.map((d) => Math.max(d.created, d.resolved)))
  const niceSteps = [2, 4, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100]
  const yMax = niceSteps.find((s) => s >= max) || max
  const groupW = innerW / Math.max(data.length, 1)
  const barW = Math.min(15, groupW / 3.1)

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Requests filed and resolved per week">
        {[0, 0.25, 0.5, 0.75, 1].map((p) => {
          const y = pad.t + innerH - innerH * p
          return (
            <g key={p}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke="#cbc2b0" strokeWidth="0.6" strokeDasharray={p === 0 ? '0' : '2 3'} />
              <text x={pad.l - 7} y={y + 3} textAnchor="end" fontFamily="IBM Plex Mono, monospace" fontSize="8.5" fill="#726c5d">
                {Math.round(yMax * p)}
              </text>
            </g>
          )
        })}
        {data.map((d, i) => {
          const cx = pad.l + groupW * i + groupW / 2
          const hCreated = (d.created / yMax) * innerH
          const hResolved = (d.resolved / yMax) * innerH
          return (
            <g key={d.label}>
              <rect x={cx - barW - 1.5} y={pad.t + innerH - hCreated} width={barW} height={hCreated} fill="#17150f" />
              <rect x={cx + 1.5} y={pad.t + innerH - hResolved} width={barW} height={hResolved} fill="#c33f1d" />
              <text x={cx} y={H - 9} textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="8.5" fill="#726c5d">
                {d.label}
              </text>
              <title>{`${d.label}: ${d.created} filed, ${d.resolved} resolved`}</title>
            </g>
          )
        })}
      </svg>
      <div className="chart-legend" style={{ marginTop: 10 }}>
        <span className="legend-item"><span className="legend-swatch" style={{ background: '#17150f' }} />Filed</span>
        <span className="legend-item"><span className="legend-swatch" style={{ background: '#c33f1d' }} />Resolved</span>
      </div>
    </div>
  )
}

export function BarRows({ items, max, tone = 'ink', suffix }) {
  const top = max || Math.max(1, ...items.map((i) => i.value))
  return (
    <div>
      {items.map((item) => (
        <div className="bar-row" key={item.label}>
          <span className="bar-name" title={item.label}>{item.label}</span>
          <span className="bar-track">
            <span className={`bar-fill ${tone === 'accent' ? 'bar-fill--accent' : ''}`} style={{ width: `${(item.value / top) * 100}%` }} />
          </span>
          <span className="bar-count">{item.value}{suffix || ''}</span>
        </div>
      ))}
    </div>
  )
}

export const Sparkline = ({ values = [], width = 96, height = 26 }) => {
  if (!values.length) return null
  const max = Math.max(...values, 1)
  const step = width / Math.max(values.length - 1, 1)
  const points = values.map((v, i) => `${i * step},${height - (v / max) * (height - 4) - 2}`).join(' ')
  return (
    <svg width={width} height={height} aria-hidden="true" style={{ display: 'block' }}>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx={(values.length - 1) * step} cy={height - (values.at(-1) / max) * (height - 4) - 2} r="2" fill="currentColor" />
    </svg>
  )
}

/* ---------------------------------------------------------------- timeline */

const EVENT_LABEL = {
  reported: 'filed',
  review: 'taken to review',
  assigned: 'assigned',
  in_progress: 'work started',
  resolved: 'resolved',
  verified: 'verified',
  closed: 'closed',
  reopened: 'reopened',
  note: 'note',
  evidence: 'evidence',
  ai_override: 'override',
  duplicate_hint: 'duplicate hint'
}

export function Timeline({ events = [], actors = {}, currentUserId }) {
  return (
    <div className="timeline">
      {events.map((e, i) => {
        const actor = actors[e.actorId]
        const isLast = i === events.length - 1
        const accent = ['reopened', 'resolved', 'verified', 'ai_override'].includes(e.type)
        return (
          <div className={`tl-item ${accent ? 'tl-item--accent' : ''}`} key={e.id}>
            <div className="tl-meta">
              <span className="tl-actor">{actor ? actor.name : 'System'}{actor?.id === currentUserId ? ' (you)' : ''}</span>
              <span className="mono" style={{ fontSize: 9, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted)' }}>
                {EVENT_LABEL[e.type] || e.type}
              </span>
              <span className="tl-time push">{fmtDateTime(e.at)}</span>
            </div>
            <p className="tl-note">{e.note}</p>
            {isLast && e.to && e.to !== 'closed' && (
              <span className="label" style={{ display: 'inline-block', marginTop: 6 }}>
                current state — {e.to.replace('_', ' ')}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------- photo input */

async function fileToDataUrl(file, maxSize = 1400) {
  const raw = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
  const img = await new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = raw
  })
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  return canvas.toDataURL(type, 0.82)
}

export function PhotoInput({ value, onChange, label = 'Attach a photograph', hint = 'JPG, PNG or WebP · one image · 6 MB max' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)

  const handle = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setBusy(true)
    try {
      const dataUrl = await fileToDataUrl(file)
      onChange({ dataUrl, name: file.name })
    } catch {
      setError('That file could not be read as an image.')
    } finally {
      setBusy(false)
    }
  }

  if (value) {
    return (
      <div className="photo-frame">
        <img src={value.dataUrl} alt="Attached evidence" />
        <div className="photo-caption">
          <span>{value.name || 'photo'}</span>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => onChange(null)}>Remove</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className={`drop crop-frame`}>
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handle} aria-label={label} />
        <div className="drop-icon"><Icon name="camera" size={22} /></div>
        <p className="drop-title">{busy ? 'Reading image…' : label}</p>
        <p className="drop-sub">{hint}</p>
      </div>
      {error && <p className="field-error" style={{ marginTop: 6 }}>{error}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------- modal */

export function Modal({ open, onClose, title, children, footer, width }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="modal-scrim" onClick={onClose} role="presentation">
      <div className="modal" style={width ? { width } : undefined} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3 className="mono" style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase' }}>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={14} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ popups */

const PopupContext = createContext(null)

export function PopupProvider({ children }) {
  const [popup, setPopup] = useState(null)
  const show = useCallback((title, message, kind = 'ok') => {
    setPopup({ title, message, kind })
  }, [])
  const close = useCallback(() => setPopup(null), [])
  return (
    <PopupContext.Provider value={{ show, close }}>
      {children}
      {popup && (
        <Modal open={true} onClose={close} title={popup.title} footer={
          <button className="btn btn--primary btn--sm" onClick={close}>OK</button>
        }>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-soft)' }}>{popup.message}</p>
        </Modal>
      )}
    </PopupContext.Provider>
  )
}

export const usePopup = () => useContext(PopupContext)

/* ------------------------------------------------------------------ toasts */

const ToastContext = createContext(() => {})

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const push = useCallback((message, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, message, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'error' ? 'toast--error' : ''}`}>{t.message}</div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/* Returns the push(message, kind) function itself, so callers can do toast('…', 'error'). */
export const useToast = () => useContext(ToastContext)
