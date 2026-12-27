import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../App.jsx'
import {
  BarRows, Empty, Icon, Panel, SeverityStamp, StatusTag, VolumeChart, rel, titleCase
} from '../components.jsx'

const STATUS_FILTERS = [
  ['open', 'Open'],
  ['reported', 'Reported'],
  ['review', 'Review'],
  ['assigned', 'Assigned'],
  ['in_progress', 'Working'],
  ['resolved', 'Verify'],
  ['closed', 'Closed']
]

const OPEN = ['reported', 'review', 'assigned', 'in_progress', 'reopened']
const SEV = { critical: 3, high: 2, medium: 1, low: 0 }

export default function Dispatch() {
  const navigate = useNavigate()
  const { user, data } = useAuth()
  const [requests, setRequests] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('open')
  const [severity, setSeverity] = useState('all')
  const [q, setQ] = useState('')

  useEffect(() => {
    let alive = true
    Promise.all([api.get('/requests'), api.get('/analytics'), api.get('/activity')])
      .then(([r, a, act]) => {
        if (!alive) return
        setRequests(r.requests)
        setAnalytics(a)
        setActivity(act.activity)
      })
      .catch(() => {})
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => {
    return requests.filter((r) => {
      if (status === 'open' && !OPEN.includes(r.status)) return false
      if (status !== 'open' && status !== 'all' && r.status !== status) return false
      if (severity !== 'all' && r.severity !== severity) return false
      if (q && !`${r.id} ${r.title} ${r.location?.name} ${r.location?.building} ${r.description}`.toLowerCase().includes(q.toLowerCase())) return false
      return true
    })
  }, [requests, status, severity, q])

  const needsDecision = useMemo(
    () => requests
      .filter((r) => ['reported', 'review'].includes(r.status))
      .sort((a, b) => SEV[b.severity] - SEV[a.severity] || new Date(a.createdAt) - new Date(b.createdAt)),
    [requests]
  )

  const k = analytics?.kpis
  const maxOpen = Math.max(1, ...(analytics?.techLoad || []).map((t) => t.open))

  return (
    <>
      <div className="page-head">
        <div className="page-head-left">
          <span className="label label--accent">01 — Dispatch / manager desk</span>
          <h1 className="page-title">The queue, <em>today.</em></h1>
          <p className="page-dek">
            Triage intake, accept or override the assist layer, and put a named technician
            against every open line.
          </p>
        </div>
        <div className="page-head-right">
          <div className="crop-frame" style={{ padding: '8px 14px', border: '1px solid var(--rule-strong)', background: 'var(--paper-soft)' }}>
            <p className="label">Assist coverage</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 26, lineHeight: 1.2 }}>{analytics?.ai?.coverage ?? '—'}<span className="mono" style={{ fontSize: 11 }}>%</span></p>
            <p className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{analytics?.ai?.overrides ?? 0} manager overrides · you are {user.name.split(' ')[0]}</p>
          </div>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi">
          <p className="kpi-label">Open lines</p>
          <p className="kpi-value">{k ? k.open : '—'}</p>
          <p className="kpi-note">Across {data?.locations?.length} spaces</p>
        </div>
        <div className={`kpi ${k?.criticalOpen ? 'kpi--alert' : ''}`}>
          <p className="kpi-label">Critical open</p>
          <p className="kpi-value">{k ? k.criticalOpen : '—'}</p>
          <p className="kpi-note">4-hour dispatch target</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Awaiting triage</p>
          <p className="kpi-value">{k ? k.awaitingReview : '—'}</p>
          <p className="kpi-note">Reported or under review</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Avg. closure</p>
          <p className="kpi-value">{k ? k.avgClosureHours : '—'}<small>hrs</small></p>
          <p className="kpi-note">First resolution, all severities</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Overdue</p>
          <p className="kpi-value" style={{ color: k?.overdue ? 'var(--crit)' : 'inherit' }}>{k ? k.overdue : '—'}</p>
          <p className="kpi-note">Past the SLA clock</p>
        </div>
      </div>

      <div className="grid grid--2">
        <div className="stack" style={{ padding: 14, gridColumn: '1 / 2' }}>
          <Panel title="The queue" label={`${filtered.length} of ${requests.length}`} flush>
            <div className="filters">
              {STATUS_FILTERS.map(([key, label]) => (
                <button key={key} className="filter-btn" aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
              ))}
              <label className="search">
                <Icon name="search" size={13} />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets" aria-label="Search tickets" />
              </label>
            </div>
            <div className="filters" style={{ borderBottom: '1px solid var(--rule)' }}>
              <span className="label" style={{ padding: '0 12px' }}>Severity</span>
              {['all', 'critical', 'high', 'medium', 'low'].map((s) => (
                <button key={s} className="filter-btn" aria-pressed={severity === s} onClick={() => setSeverity(s)}>
                  {s === 'all' ? 'All' : s}
                </button>
              ))}
            </div>

            {loading ? (
              <div style={{ padding: 16 }}><div className="loading-line" /></div>
            ) : filtered.length === 0 ? (
              <Empty title="No lines match" sub="Loosen a filter" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Severity</th>
                      <th>State</th>
                      <th>Assist</th>
                      <th>Craft</th>
                      <th>Age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => navigate(`/tickets/${r.id}`)}
                        className={`${r.severity === 'critical' ? 'row-critical' : ''} ${r.overdue ? 'is-overdue' : ''}`}
                      >
                        <td>
                          <div className="cell-id">{r.id} {r.overdue && <span style={{ color: 'var(--crit)' }}>· overdue</span>}</div>
                          <div className="cell-title">{r.title}</div>
                          <div className="cell-sub">{r.location?.building} · {r.location?.name}</div>
                        </td>
                        <td><SeverityStamp level={r.severity} flat /></td>
                        <td><StatusTag status={r.status} label={r.statusLabel} /></td>
                        <td>
                          <div className="cell-num">{Math.round((r.ai?.categoryConfidence || 0) * 100)}%</div>
                          <div className="cell-sub">{r.category?.name}</div>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {r.assignee ? (
                            <>
                              <div className="small">{r.assignee.name.split(' ')[0]}</div>
                              <div className="cell-sub">{r.assignee.department?.split(' ')[0]}</div>
                            </>
                          ) : (
                            <span className="cell-sub">unassigned</span>
                          )}
                        </td>
                        <td className="cell-num tight">{rel(r.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Waiting on a decision" label={`${needsDecision.length} to triage`} flush>
            {needsDecision.length === 0 ? (
              <Empty title="Triage is clear" sub="Nothing waiting" />
            ) : needsDecision.slice(0, 5).map((r) => (
              <button key={r.id} className="tick-row tick-row--button" onClick={() => navigate(`/tickets/${r.id}`)}>
                <span className={`dot dot--${r.severity}`} />
                <span style={{ minWidth: 0 }}>
                  <span className="tick-title" style={{ display: 'block' }}>{r.title}</span>
                  <span className="tick-sub" style={{ display: 'block' }}>{r.id} · {r.location?.building} · filed {rel(r.createdAt)} ago</span>
                </span>
                <SeverityStamp level={r.severity} flat />
                <Icon name="arrow" size={13} />
              </button>
            ))}
            <div style={{ padding: '10px 14px', borderTop: '1px solid var(--rule)', background: 'var(--paper-soft)', display: 'flex', justifyContent: 'space-between' }}>
              <span className="label">Critical first, then oldest</span>
              <button className="alert-link" onClick={() => setStatus('reported')} style={{ background: 'none', border: 0, cursor: 'pointer' }}>Filter reported</button>
            </div>
          </Panel>

          <Panel title="Craft load" label="Open jobs">
            {analytics?.techLoad?.map((t) => (
              <div key={t.id} style={{ padding: '9px 0', borderBottom: '1px solid var(--rule)' }}>
                <div className="spread" style={{ marginBottom: 5 }}>
                  <span className="small" style={{ fontWeight: 500 }}>
                    <span className={`dot ${t.available ? 'dot--low' : ''}`} style={{ marginRight: 7 }} />{t.name}
                  </span>
                  <span className="bar-count">{t.open}</span>
                </div>
                <div className="meter" style={{ height: 6 }}>
                  <div className="meter-fill" style={{ width: `${(t.open / maxOpen) * 100}%`, background: t.open >= 3 ? 'var(--accent)' : 'var(--ink)' }} />
                </div>
                <p className="mono" style={{ fontSize: 9, color: 'var(--muted)', marginTop: 4, letterSpacing: '0.02em' }}>
                  {t.department} · {t.available ? t.shift : 'off shift'} · {t.resolved} resolved
                </p>
              </div>
            ))}
            <p className="marginalia" style={{ marginTop: 12 }}>
              Workload is part of the dispatch suggestion. A certified technician with six open jobs is not the answer.
            </p>
          </Panel>
        </div>

        <div className="stack" style={{ padding: 14, gridColumn: '2 / -1' }}>
          <Panel title="Filed vs resolved" label="Six weeks" style={{ marginBottom: 0 }}>
            {analytics ? <VolumeChart data={analytics.weekly} /> : <div className="loading-line" />}
          </Panel>
          <Panel title="Where faults live" label="By category" style={{ marginBottom: 0 }}>
            {analytics ? (
              <BarRows
                items={analytics.byCategory.slice(0, 6).map((c) => ({ label: c.name, value: c.count }))}
                tone="accent"
              />
            ) : <div className="loading-line" />}
            <p className="marginalia" style={{ marginTop: 12 }}>
              Every sixth ticket in the estate is HVAC. The same room keeps coming back.
            </p>
          </Panel>
        </div>
      </div>

      <div style={{ marginTop: 18 }}>
        <Panel title="The wire" label="Latest status changes">
          <div>
            {activity.slice(0, 8).map((e) => (
              <button
                key={e.id}
                onClick={() => navigate(`/tickets/${e.ticketId}`)}
                style={{ display: 'grid', gridTemplateColumns: '52px 62px minmax(0, 1fr) auto', gap: 12, alignItems: 'baseline', width: '100%', textAlign: 'left', background: 'none', border: 0, borderBottom: '1px solid var(--rule)', padding: '9px 0', cursor: 'pointer' }}
              >
                <span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{rel(e.at)} ago</span>
                <span className="mono" style={{ fontSize: 9.5, color: 'var(--accent)' }}>{e.ticketId}</span>
                <span className="small" style={{ color: 'var(--ink-soft)' }}>{e.note}</span>
                <span className="label">{e.actor?.name?.split(' ')[0]} · {titleCase(e.type.replace('_', ' '))}</span>
              </button>
            ))}
          </div>
        </Panel>
      </div>
    </>
  )
}