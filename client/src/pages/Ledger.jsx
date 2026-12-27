import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, ROLE_LABEL } from '../api.js'
import { useAuth } from '../App.jsx'
import { Empty, Icon, Panel, SeverityStamp, StatusTag, rel } from '../components.jsx'

const OPEN = ['reported', 'review', 'assigned', 'in_progress', 'reopened']

const COPY = {
  requester: ['Your ledger', 'Every line you have filed, from intake to verification.'],
  technician: ['Job history', 'Everything you have been dispatched to, oldest to newest.'],
  manager: ['The ledger', 'The full record for this organisation. Filter, then open a line.'],
  admin: ['The ledger', 'The full record for this organisation. Filter, then open a line.'],
  superadmin: ['The ledger', 'The full record, every role and every building. Filter, then open a line.']
}

export default function Ledger() {
  const { user, data } = useAuth()
  const navigate = useNavigate()
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [category, setCategory] = useState('all')
  const [q, setQ] = useState('')

  useEffect(() => {
    let alive = true
    api.get('/requests')
      .then((r) => alive && setRequests(r.requests))
      .catch(() => {})
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => requests.filter((r) => {
    if (status === 'open' && !OPEN.includes(r.status)) return false
    if (status !== 'all' && status !== 'open' && r.status !== status) return false
    if (severity !== 'all' && r.severity !== severity) return false
    if (category !== 'all' && r.categorySlug !== category) return false
    if (q && !`${r.id} ${r.title} ${r.description} ${r.location?.name}`.toLowerCase().includes(q.toLowerCase())) return false
    return true
  }), [requests, status, severity, category, q])

  const [title, dek] = COPY[user.role] || COPY.requester

  return (
    <>
      <div className="page-head">
        <div className="page-head-left">
          <span className="label label--accent">02 — Record / {ROLE_LABEL[user.role].toLowerCase()}</span>
          <h1 className="page-title">{title.split(' ')[0]} <em>{title.split(' ').slice(1).join(' ')}</em></h1>
          <p className="page-dek">{dek}</p>
        </div>
        <div className="page-head-right">
          <div style={{ textAlign: 'right' }}>
            <p className="label">On file</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 40, lineHeight: 1 }}>{requests.length}</p>
            <p className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{requests.filter((r) => OPEN.includes(r.status)).length} still open</p>
          </div>
        </div>
      </div>

      <Panel title="Filter the record" label={`${filtered.length} shown`} flush>
        <div className="filters">
          {[['all', 'All'], ['open', 'Open'], ['reported', 'Reported'], ['review', 'Review'], ['assigned', 'Assigned'], ['in_progress', 'Working'], ['resolved', 'Verify'], ['closed', 'Closed'], ['reopened', 'Reopened']].map(([key, label]) => (
            <button key={key} className="filter-btn" aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
          ))}
          <label className="search">
            <Icon name="search" size={13} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ticket, fault or place" aria-label="Search the ledger" />
          </label>
        </div>
        <div className="filters" style={{ borderBottom: '1px solid var(--rule)' }}>
          <span className="label" style={{ padding: '0 12px' }}>Severity</span>
          {['all', 'critical', 'high', 'medium', 'low'].map((s) => (
            <button key={s} className="filter-btn" aria-pressed={severity === s} onClick={() => setSeverity(s)}>{s === 'all' ? 'Any' : s}</button>
          ))}
          <span className="label" style={{ padding: '0 12px', borderLeft: '1px solid var(--rule)' }}>Category</span>
          <select
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            style={{ border: 0, background: 'transparent', padding: '8px 26px 8px 0', width: 'auto', fontFamily: 'var(--mono)', fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', backgroundPosition: 'right 8px center' }}
            aria-label="Filter by category"
          >
            <option value="all">Any</option>
            {data?.categories?.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
          </select>
        </div>

        {loading ? (
          <div style={{ padding: 16 }}><div className="loading-line" /></div>
        ) : filtered.length === 0 ? (
          <Empty title="Nothing matches" sub="Try a different filter" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Severity</th>
                  <th>State</th>
                  <th>Category</th>
                  <th>Reporter</th>
                  <th>Craft</th>
                  <th>Age</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} onClick={() => navigate(`/tickets/${r.id}`)} className={r.severity === 'critical' ? 'row-critical' : ''}>
                    <td>
                      <div className="cell-id">{r.id}{r.overdue ? <span style={{ color: 'var(--crit)' }}> · overdue</span> : null}</div>
                      <div className="cell-title">{r.title}</div>
                      <div className="cell-sub">{r.location?.building} · {r.location?.name}</div>
                    </td>
                    <td><SeverityStamp level={r.severity} flat /></td>
                    <td><StatusTag status={r.status} label={r.statusLabel} /></td>
                    <td><span className="small">{r.category?.name}</span><div className="cell-sub">{Math.round((r.ai?.categoryConfidence || 0) * 100)}% assist</div></td>
                    <td><span className="small">{r.requester?.name}</span></td>
                    <td><span className="small">{r.assignee ? `${r.assignee.name.split(' ')[0]} ${r.assignee.name.split(' ')[1]?.[0] || ''}.` : '—'}</span></td>
                    <td className="cell-num tight">{rel(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <p className="marginalia" style={{ marginTop: 18, maxWidth: '70ch' }}>
        {user.role === 'technician'
          ? 'You only see lines you were dispatched to. Workload and notes are shared with the manager on duty.'
          : 'The ledger keeps every status change, every note and every photograph. Nothing is deleted, only superseded.'}
      </p>
    </>
  )
}
