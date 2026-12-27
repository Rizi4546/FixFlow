import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../App.jsx'
import { Empty, Icon, Panel, SeverityStamp, StatusTag, rel, useToast, usePopup } from '../components.jsx'

const ACTIVE = ['assigned', 'in_progress', 'reopened']

export default function RouteSheet() {
  const { user } = useAuth()
  const toast = useToast()
  const popup = usePopup()
  const navigate = useNavigate()
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)

  const load = async () => {
    try {
      const res = await api.get('/requests')
      setRequests(res.requests)
    } catch {
      /* handled by empty state */
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const active = useMemo(
    () => requests
      .filter((r) => ACTIVE.includes(r.status))
      .sort((a, b) => {
        const rank = { critical: 3, high: 2, medium: 1, low: 0 }
        return rank[b.severity] - rank[a.severity]
      }),
    [requests]
  )
  const awaitingCheck = requests.filter((r) => r.status === 'resolved')
  const done = requests.filter((r) => r.status === 'closed')

  const startWork = async (r) => {
    setBusyId(r.id)
    try {
      await api.post(`/requests/${r.id}/status`, { status: 'in_progress' })
      popup.show('Work started', `${r.id} started`)
      await load()
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <div className="page-head">
        <div className="page-head-left">
          <span className="label label--accent">01 — Route sheet / technician</span>
          <h1 className="page-title">Your <em>route.</em></h1>
          <p className="page-dek">
            Everything dispatched to you, most severe first. Start the job, then close it with a
            repair note. The reporter still has to agree.
          </p>
        </div>
        <div className="page-head-right">
          <div style={{ textAlign: 'right' }}>
            <span className="label">On shift</span>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 24, lineHeight: 1.2, marginTop: 3 }}>{user.shift}</p>
            <p className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{user.department} · {user.zone} zone · {user.available ? 'available' : 'off shift'}</p>
          </div>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi">
          <p className="kpi-label">Jobs on the route</p>
          <p className="kpi-value">{active.length}</p>
          <p className="kpi-note">Assigned, working or reopened</p>
        </div>
        <div className={`kpi ${active.some((r) => r.overdue) ? 'kpi--alert' : ''}`}>
          <p className="kpi-label">Past the clock</p>
          <p className="kpi-value">{active.filter((r) => r.overdue).length}</p>
          <p className="kpi-note">SLA already breached</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">In progress</p>
          <p className="kpi-value">{requests.filter((r) => r.status === 'in_progress').length}</p>
          <p className="kpi-note">Open on your bench</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">With reporter</p>
          <p className="kpi-value">{awaitingCheck.length}</p>
          <p className="kpi-note">Awaiting verification</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Closed to date</p>
          <p className="kpi-value">{done.length}</p>
          <p className="kpi-note">Verified by requesters</p>
        </div>
      </div>

      <div className="grid grid--2">
        <div className="stack">
          <div className="section-label">
            <span className="label label--ink">Active route · {active.length}</span>
          </div>

          {loading ? (
            <div className="loading-line" />
          ) : active.length === 0 ? (
            <Panel><Empty title="Route is clear" sub="Nothing assigned to you" /></Panel>
          ) : (
            active.map((r, i) => (
              <article className="panel route-card" key={r.id}>
                <div className="route-index">
                  <span className="serif italic">{String(i + 1).padStart(2, '0')}</span>
                  <span className={`dot dot--${r.severity}`} />
                </div>
                <div className="route-body">
                  <div className="row" style={{ marginBottom: 6 }}>
                    <span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.id}</span>
                    <SeverityStamp level={r.severity} flat />
                    <StatusTag status={r.status} label={r.statusLabel} />
                    {r.overdue && <span className="stamp stamp--critical stamp--flat">Late</span>}
                  </div>
                  <h3 style={{ fontFamily: 'var(--serif)', fontSize: 22, lineHeight: 1.15 }}>{r.title}</h3>
                  <p className="small" style={{ color: 'var(--ink-soft)', marginTop: 6, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {r.description}
                  </p>
                  <p className="mono" style={{ fontSize: 9, color: 'var(--muted)', marginTop: 8 }}>
                    {r.location?.building} · {r.location?.floor} · {r.location?.name} — filed {rel(r.createdAt)} ago · {r.requester?.name}
                  </p>
                </div>
                <div className="route-actions">
                  {r.status !== 'in_progress' ? (
                    <button className="btn btn--primary btn--sm" onClick={() => startWork(r)} disabled={busyId === r.id}>
                      {busyId === r.id ? 'Updating…' : 'Start work'}
                    </button>
                  ) : (
                    <button className="btn btn--accent btn--sm" onClick={() => navigate(`/tickets/${r.id}`)}>
                      Resolve
                    </button>
                  )}
                  <button className="btn btn--ghost btn--sm" onClick={() => navigate(`/tickets/${r.id}`)}>
                    Open <Icon name="arrow" size={12} />
                  </button>
                </div>
              </article>
            ))
          )}
        </div>

        <div className="stack">
          <Panel title="With the reporter" label={`${awaitingCheck.length} waiting`} flush>
            {awaitingCheck.length === 0 ? (
              <Empty title="Nothing waiting" sub="No repairs awaiting a check" />
            ) : awaitingCheck.map((r) => (
              <button key={r.id} className="tick-row tick-row--button" onClick={() => navigate(`/tickets/${r.id}`)}>
                <span className="dot dot--low" />
                <span style={{ minWidth: 0 }}>
                  <span className="tick-title" style={{ display: 'block' }}>{r.title}</span>
                  <span className="tick-sub">{r.id} · {r.location?.name} · resolved {rel(r.resolvedAt)} ago</span>
                </span>
                <span />
                <Icon name="arrow" size={13} />
              </button>
            ))}
          </Panel>

          <Panel title="Bench notes" label="How this desk works">
            <div className="steps">
              <div className="step">
                <div>
                  <p className="step-title">Start the clock</p>
                  <p className="step-text">Press start when you are physically on site — the manager sees it immediately.</p>
                </div>
              </div>
              <div className="step">
                <div>
                  <p className="step-title">Write the repair note</p>
                  <p className="step-text">What you replaced, what you tested. This becomes part of the permanent record.</p>
                </div>
              </div>
              <div className="step">
                <div>
                  <p className="step-title">Attach evidence</p>
                  <p className="step-text">A photograph of the finished work ends most disputes before they start.</p>
                </div>
              </div>
              <div className="step">
                <div>
                  <p className="step-title">Wait for verification</p>
                  <p className="step-text">If the reporter says it is not fixed, the job reopens on your route. No arguing in the corridor.</p>
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="History" label={`${done.length} closed`} flush>
            {done.length === 0 ? (
              <Empty title="No history yet" sub="Closed jobs appear here" />
            ) : done.slice(0, 8).map((r) => (
              <button key={r.id} className="tick-row tick-row--button" onClick={() => navigate(`/tickets/${r.id}`)}>
                <span className="dot dot--low" />
                <span style={{ minWidth: 0 }}>
                  <span className="tick-title" style={{ display: 'block', fontSize: 12.5 }}>{r.title}</span>
                  <span className="tick-sub">{r.id} · closed {rel(r.closedAt)} ago</span>
                </span>
                <span />
                <Icon name="arrow" size={12} />
              </button>
            ))}
          </Panel>
        </div>
      </div>
    </>
  )
}
