import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api, getToken, setToken, ROLE_LABEL } from './api.js'
import { Icon, Modal, Field, ToastProvider, PopupProvider, useToast, fmtLongDate, rel } from './components.jsx'
import Login from './pages/Login.jsx'
import Report from './pages/Report.jsx'
import Ledger from './pages/Ledger.jsx'
import Dispatch from './pages/Dispatch.jsx'
import Ticket from './pages/Ticket.jsx'
import RouteSheet from './pages/RouteSheet.jsx'
import Settings from './pages/Settings.jsx'
import Buildings from './pages/Buildings.jsx'

const AuthCtx = createContext(null)
export const useAuth = () => useContext(AuthCtx)

const NAV = {
  requester: [
    { to: '/', end: true, icon: 'plus', word: 'Report', index: '01' },
    { to: '/requests', icon: 'ledger', word: 'Mine', index: '02' }
  ],
  technician: [
    { to: '/route', icon: 'wrench', word: 'Route', index: '01' },
    { to: '/requests', icon: 'ledger', word: 'History', index: '02' }
  ],
  manager: [
    { to: '/dispatch', icon: 'queue', word: 'Dispatch', index: '01' },
    { to: '/requests', icon: 'ledger', word: 'Ledger', index: '02' }
  ],
  admin: [
    { to: '/dispatch', icon: 'queue', word: 'Dispatch', index: '01' },
    { to: '/requests', icon: 'ledger', word: 'Ledger', index: '02' },
    { to: '/settings', icon: 'users', word: 'Admin', index: '03' }
  ],
  superadmin: [
    { to: '/dispatch', icon: 'queue', word: 'Dispatch', index: '01' },
    { to: '/requests', icon: 'ledger', word: 'Ledger', index: '02' },
    { to: '/report', icon: 'plus', word: 'Report', index: '03' },
    { to: '/route', icon: 'wrench', word: 'Route', index: '04' },
    { to: '/settings', icon: 'users', word: 'Admin', index: '05' },
    { to: '/buildings', icon: 'plus', word: 'Buildings', index: '06' }
  ]
}

const HOME = {
  requester: '/',
  technician: '/route',
  manager: '/dispatch',
  admin: '/dispatch',
  superadmin: '/dispatch'
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadSession = useCallback(async () => {
    const boot = await api.get('/bootstrap')
    setUser(boot.user)
    setData(boot)
    return boot
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!getToken()) {
        setLoading(false)
        return
      }
      try {
        await loadSession()
      } catch {
        setToken(null)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [loadSession])

  const signIn = useCallback(async (email, password) => {
    const res = await api.post('/auth/login', { email, password })
    setToken(res.token)
    await loadSession()
  }, [loadSession])

  const signOut = useCallback(() => {
    setToken(null)
    setUser(null)
    setData(null)
  }, [])

  const value = useMemo(() => ({ user, data, loading, signIn, signOut, reload: loadSession }), [user, data, loading, signIn, signOut, loadSession])
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

function LoadingScreen() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', gap: 14 }}>
      <div style={{ width: 260 }}>
        <p className="label" style={{ marginBottom: 10 }}>FixFlow · opening the ledger</p>
        <div className="loading-line" />
      </div>
    </div>
  )
}

function NotificationDrawer({ open, onClose, notifications, unread, onRead, onOpenTicket }) {
  if (!open) return null
  return (
    <>
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" aria-label="Notifications">
        <header className="drawer-head">
          <h2 className="mono" style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase' }}>Notifications</h2>
          <span className="label">{unread} unread</span>
          <div className="row push">
            <button className="btn btn--sm btn--ghost" onClick={onRead}>Mark all read</button>
            <button className="icon-btn" onClick={onClose} aria-label="Close notifications"><Icon name="close" size={14} /></button>
          </div>
        </header>
        <div className="drawer-body">
          {notifications.length === 0 && (
            <div className="empty">
              <p className="empty-title">All quiet</p>
              <p className="empty-sub">No notifications yet</p>
            </div>
          )}
          {notifications.map((n) => (
            <button
              key={n.id}
              className={`notif ${n.read ? '' : 'is-unread'}`}
              style={{ width: '100%', textAlign: 'left', background: n.read ? 'transparent' : '#f7f2e4', border: 0, borderBottom: '1px solid var(--rule)', cursor: n.requestId ? 'pointer' : 'default' }}
              onClick={() => n.requestId && onOpenTicket(n.requestId)}
            >
              <span className={`dot ${n.read ? '' : 'dot--live'}`} />
              <span>
                <span className="notif-title" style={{ display: 'block' }}>{n.title}</span>
                <span className="notif-body" style={{ display: 'block' }}>{n.body}</span>
                <span className="notif-meta" style={{ display: 'block' }}>{n.requestId} · {rel(n.at)} ago</span>
              </span>
            </button>
          ))}
        </div>
      </aside>
    </>
  )
}

function PasswordModal({ open, onClose }) {
  const { user } = useAuth()
  const toast = useToast()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setForm({ current: '', next: '', confirm: '' })
      setError('')
    }
  }, [open])

  if (!user) return null
  const builtin = Boolean(user.builtin)

  const submit = async (e) => {
    e.preventDefault()
    if (form.next.length < 6) {
      setError('New password must be at least 6 characters.')
      return
    }
    if (form.next !== form.confirm) {
      setError('The new passwords do not match.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.post('/auth/password', { currentPassword: form.current, newPassword: form.next })
      toast('Password updated')
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Change password">
      {builtin ? (
        <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-soft)' }}>
          The built-in Super Admin password is fixed by the{' '}
          <span className="mono" style={{ fontSize: 12 }}>SUPERADMIN_PASSWORD</span> environment variable on the server
          (default <span className="mono" style={{ fontSize: 12 }}>admin</span>). Change it there and restart the server.
        </p>
      ) : (
        <form onSubmit={submit}>
          <Field label="Current password" id="pw-current">
            <input id="pw-current" className="input" type="password" autoComplete="current-password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} required />
          </Field>
          <Field label="New password" id="pw-next" hint="At least 6 characters.">
            <input id="pw-next" className="input" type="password" autoComplete="new-password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} required />
          </Field>
          <Field label="Repeat new password" id="pw-confirm">
            <input id="pw-confirm" className="input" type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} required />
          </Field>
          {error && <p className="field-error" style={{ marginTop: 10 }}>{error}</p>}
          <button className="btn btn--primary btn--block" style={{ marginTop: 14 }} disabled={busy}>
            {busy ? 'Saving…' : 'Update password'}
          </button>
        </form>
      )}
    </Modal>
  )
}

function Shell() {
  const { user, data, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [notifOpen, setNotifOpen] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [unread, setUnread] = useState(0)
  const nav = NAV[user.role] || NAV.requester

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications')
      setNotifications(res.notifications)
      setUnread(res.unread)
    } catch { /* silent — the badge is not critical */ }
  }, [])

  useEffect(() => {
    loadNotifications()
    const timer = setInterval(loadNotifications, 45000)
    return () => clearInterval(timer)
  }, [loadNotifications])

  const markAll = async () => {
    await api.post('/notifications/read', {})
    loadNotifications()
  }

  return (
    <div className="shell">
      <aside className="rail">
        <div className="rail-brand">
          FixFlow
          <span>AI</span>
        </div>
        <nav className="rail-nav" aria-label="Primary">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="rail-link">
              <span className="rail-index">{item.index}</span>
              <Icon name={item.icon} size={19} />
              <span className="rail-word">{item.word}</span>
            </NavLink>
          ))}
        </nav>
        <div className="rail-foot">Ledger / {new Date().getFullYear()}</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-org">
            <strong>{data?.org?.name || 'Your Organisation'}</strong>
            <span className="label">Maintenance ledger</span>
          </div>
          <div className="topbar-spacer" />
          <span className="topbar-date">{fmtLongDate()}</span>
          <span className="role-chip">
            <span className="dot" />
            <b>{ROLE_LABEL[user.role]}</b>
            <span className="muted" style={{ textTransform: 'none', letterSpacing: '0.02em' }}>{user.name.split(' ')[0]}</span>
          </span>
          <button className="icon-btn" onClick={() => setPwOpen(true)} aria-label="Change password" title="Change password">
            <Icon name="lock" size={16} />
          </button>
          <button className="icon-btn" onClick={() => setNotifOpen(true)} aria-label={`Notifications, ${unread} unread`}>
            <Icon name="bell" size={16} />
            {unread > 0 && <span className="badge">{unread}</span>}
          </button>
          <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
            <Icon name="out" size={16} />
          </button>
        </header>

        <main className="page" key={location.pathname}>
          <Outlet />
        </main>
      </div>

      <PasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        unread={unread}
        onRead={markAll}
        onOpenTicket={(id) => {
          setNotifOpen(false)
          navigate(`/tickets/${id}`)
        }}
      />
    </div>
  )
}

function Protected({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />
  return children
}

function IndexRoute() {
  const { user } = useAuth()
  if (user.role === 'requester') return <Report />
  return <Navigate to={HOME[user.role] || '/'} replace />
}

function RoleGate({ allow, children }) {
  const { user } = useAuth()
  // The Super Admin can open every page.
  if (user.role !== 'superadmin' && !allow.includes(user.role)) {
    return <Navigate to={HOME[user.role] || '/'} replace />
  }
  return children
}

export default function App() {
  return (
    <ToastProvider>
      <PopupProvider>
        <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <Protected>
                <Shell />
              </Protected>
            }
          >
            <Route index element={<IndexRoute />} />
            <Route path="/requests" element={<Ledger />} />
            <Route path="/report" element={<RoleGate allow={['requester', 'manager', 'admin']}><Report /></RoleGate>} />
            <Route path="/tickets/:id" element={<Ticket />} />
            <Route path="/dispatch" element={<RoleGate allow={['manager', 'admin']}><Dispatch /></RoleGate>} />
            <Route path="/route" element={<RoleGate allow={['technician']}><RouteSheet /></RoleGate>} />
            <Route path="/settings" element={<RoleGate allow={['admin']}><Settings /></RoleGate>} />
            <Route path="/buildings" element={<RoleGate allow={['superadmin']}><Buildings /></RoleGate>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
      </PopupProvider>
    </ToastProvider>
  )
}
