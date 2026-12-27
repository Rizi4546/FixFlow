import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, ROLE_LABEL } from '../api.js'
import { useAuth } from '../App.jsx'
import {
  Empty, Field, Icon, Modal, Panel, PhotoInput, SeverityStamp, StatusTag, Timeline,
  fmtDateTime, rel, titleCase, useToast, usePopup
} from '../components.jsx'
import { SpaceBlueprint } from '../components/Blueprint.jsx'

export default function Ticket() {
  const { id } = useParams()
  const { user, data } = useAuth()
  const toast = useToast()
  const popup = usePopup()
  const navigate = useNavigate()

  const [state, setState] = useState({ loading: true, request: null, actions: [], technicians: [], recommendation: null, related: [] })
  const [techId, setTechId] = useState('')
  const [note, setNote] = useState('')
  const [verifyNote, setVerifyNote] = useState('')
  const [resolveNote, setResolveNote] = useState('')
  const [resolveOpen, setResolveOpen] = useState(false)
  const [evidenceOpen, setEvidenceOpen] = useState(false)
  const [evidencePhoto, setEvidencePhoto] = useState(null)
  const [evidenceCaption, setEvidenceCaption] = useState('')
  const [override, setOverride] = useState({ categoryId: '', severity: '', priority: '' })
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/requests/${id}`)
      setState({ ...res, loading: false })
      setOverride({
        categoryId: res.request.categoryId,
        severity: res.request.severity,
        priority: res.request.priority
      })
      if (res.recommendation?.technician && !res.request.assigneeId) {
        setTechId(res.recommendation.technician.id)
      }
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }))
    }
  }, [id])

  useEffect(() => { load() }, [load])

  const r = state.request
  const actions = state.actions || []

  const actors = useMemo(() => {
    const map = {}
    for (const u of data?.team || []) map[u.id] = u
    return map
  }, [data])

  const run = async (fn, message) => {
    setBusy(true)
    try {
      const res = await fn()
      if (res?.request) {
        setState((s) => ({ ...s, request: res.request, actions: res.actions || s.actions }))
      }
      popup.show('Action done', message)
      return res
    } catch (e) {
      toast(e.message, 'error')
      return null
    } finally {
      setBusy(false)
    }
  }

  if (state.loading) {
    return (
      <div style={{ maxWidth: 360 }}>
        <p className="label" style={{ marginBottom: 10 }}>Reading ticket {id}</p>
        <div className="loading-line" />
      </div>
    )
  }

  if (!r) {
    return (
      <>
        <div className="page-head">
          <div>
            <span className="label label--accent">Ticket</span>
            <h1 className="page-title">Not <em>found.</em></h1>
            <p className="page-dek">{state.error || 'That ticket is not on this ledger.'}</p>
          </div>
        </div>
        <Link to="/requests" className="btn btn--ghost">Back to the ledger</Link>
      </>
    )
  }

  const conf = Math.round((r.ai?.categoryConfidence || 0) * 100)
  const sevConf = Math.round((r.ai?.severityConfidence || 0) * 100)
  const isStaff = ['manager', 'admin', 'superadmin'].includes(user.role)

  const takeReview = () => run(() => api.post(`/requests/${id}/review`, {}), `${r.id} moved to review`)
  const startWork = () => run(() => api.post(`/requests/${id}/status`, { status: 'in_progress' }), 'Work started — status updated')
  const assign = () => {
    if (!techId) return toast('Choose a technician first.', 'error')
    return run(() => api.post(`/requests/${id}/assign`, { technicianId: techId }), 'Dispatched and notified')
  }
  const resolve = async () => {
    if (!resolveNote.trim()) return toast('Add a repair note before resolving.', 'error')
    const res = await run(() => api.post(`/requests/${id}/status`, { status: 'resolved', note: resolveNote.trim() }), 'Marked resolved — reporter notified')
    if (res) { setResolveOpen(false); setResolveNote('') }
  }
  const verify = (fixed) => run(
    () => api.post(`/requests/${id}/verify`, { fixed, note: verifyNote.trim() }),
    fixed ? 'Verified and closed. Thank you.' : 'Reopened — the manager and technician are notified'
  )
  const addNote = async () => {
    if (!note.trim()) return
    const res = await run(() => api.post(`/requests/${id}/note`, { note: note.trim() }), 'Note added to the record')
    if (res) setNote('')
  }
  const addEvidence = async () => {
    if (!evidencePhoto?.dataUrl) return toast('Choose an image first.', 'error')
    const res = await run(
      () => api.post(`/requests/${id}/evidence`, { dataUrl: evidencePhoto.dataUrl, caption: evidenceCaption || 'Repair evidence' }),
      'Evidence attached'
    )
    if (res) { setEvidenceOpen(false); setEvidencePhoto(null); setEvidenceCaption('') }
  }
  const saveOverride = () => run(
    () => api.patch(`/requests/${id}`, override),
    'Override recorded in the audit trail'
  )

  return (
    <>
      <div className="spread" style={{ marginBottom: 16 }}>
        <Link to="/requests" className="row" style={{ gap: 7, fontFamily: 'var(--mono)', fontSize: 9.5, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--muted)' }}>
          <Icon name="back" size={13} /> The ledger
        </Link>
        <span className="label">{r.id} · {r.location?.code} · opened {fmtDateTime(r.createdAt)}</span>
      </div>

      <div className="page-head" style={{ alignItems: 'flex-start' }}>
        <div className="page-head-left" style={{ maxWidth: '58ch' }}>
          <span className="label label--accent">{r.category?.name} · {ROLE_LABEL[user.role]} view</span>
          <h1 className="page-title" style={{ fontSize: 'clamp(28px, 3.6vw, 46px)', marginTop: 8 }}>{r.title}</h1>
          <div className="row" style={{ marginTop: 14 }}>
            <SeverityStamp level={r.severity} />
            <StatusTag status={r.status} label={r.statusLabel} />
            {r.overdue && <span className="stamp stamp--critical stamp--flat">Overdue</span>}
            <span className="label">Priority {r.priority}</span>
            <span className="label">Age {rel(r.createdAt)}</span>
          </div>
        </div>
        <div className="page-head-right">
          <div style={{ textAlign: 'right' }}>
            <p className="label">Assigned to</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 24, lineHeight: 1.2, marginTop: 2 }}>{r.assignee ? r.assignee.name : 'Unassigned'}</p>
            <p className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>Due {fmtDateTime(r.dueAt)}</p>
          </div>
        </div>
      </div>

      {r.status === 'reopened' && (
        <div className="alert alert--critical" style={{ marginBottom: 16 }}>
          <Icon name="alert" size={16} />
          <div>
            <strong>Reopened by the reporter.</strong> The earlier repair did not hold. The assignee and the manager have been notified — dispatch a second visit.
          </div>
        </div>
      )}

      {r.suggestedDuplicateId && (
        <div className="alert alert--quiet" style={{ marginBottom: 16 }}>
          <Icon name="dots" size={16} />
          <div>
            <strong>Possible duplicate of {r.suggestedDuplicateId}.</strong> The assist layer flagged a similar open report at this location at intake. Matches are suggestions, never automatic merges.
            <div style={{ marginTop: 6 }}><Link to={`/tickets/${r.suggestedDuplicateId}`} className="alert-link">Open the related ticket</Link></div>
          </div>
        </div>
      )}

      <div className="grid grid--2">
        <div className="stack">
          <Panel title="The report" label={`Filed by ${r.requester?.name}`}>
            <p style={{ fontSize: 15, lineHeight: 1.65, color: 'var(--ink-soft)', fontFamily: 'var(--sans)' }}>{r.description}</p>

            {r.photoUrl && (
              <div className="photo-frame" style={{ marginTop: 16 }}>
                <img src={r.photoUrl} alt="Reported fault" />
                <div className="photo-caption">
                  <span>Attachment · intake</span>
                  <span>{r.id}</span>
                </div>
              </div>
            )}

            <div className="definition" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--rule)' }}>
              <dt>Space</dt>
              <dd>{r.location?.building} · {r.location?.floor} · {r.location?.name} <span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>({r.location?.code})</span></dd>
              <dt>Reporter</dt>
              <dd>{r.requester?.name} <span className="muted small">· {r.requester?.department}</span></dd>
              <dt>Filed</dt>
              <dd>{fmtDateTime(r.createdAt)}</dd>
              <dt>SLA</dt>
              <dd>{fmtDateTime(r.dueAt)} {r.overdue ? <span style={{ color: 'var(--crit)' }}>· breached</span> : <span className="muted">· running</span>}</dd>
            </div>
          </Panel>

          {r.evidence?.length > 0 && (
            <Panel title="Evidence" label={`${r.evidence.length} attachment${r.evidence.length === 1 ? '' : 's'}`}>
              <div className="grid grid--even">
                {r.evidence.map((ev) => (
                  <div className="photo-frame" key={ev.url}>
                    <img src={ev.url} alt={ev.caption} />
                    <div className="photo-caption">
                      <span>{ev.caption}</span>
                      <span>{fmtDateTime(ev.at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}

          <Panel title="The record" label={`${r.events.length} ${r.events.length === 1 ? 'entry' : 'entries'}`}>
            <Timeline events={r.events} actors={actors} currentUserId={user.id} />

            {(actions.includes('note') || isStaff) && r.status !== 'closed' && (
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--rule)' }}>
                <Field label="Add a note to the record" id="note">
                  <textarea
                    id="note"
                    className="textarea"
                    style={{ minHeight: 76 }}
                    placeholder={user.role === 'technician' ? 'What did you find? What did you do?' : 'Context for the next person.'}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </Field>
                <div className="row" style={{ marginTop: 10 }}>
                  <button className="btn btn--sm" onClick={addNote} disabled={busy || !note.trim()}>Add note</button>
                  {actions.includes('evidence') && (
                    <button className="btn btn--sm btn--ghost" onClick={() => setEvidenceOpen(true)}>
                      <Icon name="camera" size={12} /> Attach evidence
                    </button>
                  )}
                </div>
              </div>
            )}
          </Panel>
        </div>

        <div className="stack">
          <div className="ai-panel">
            <div className="ai-head">
              <Icon name="spark" size={13} />
              Assist proposal
              <span className="push" style={{ color: '#b9b1a0', letterSpacing: '0.08em' }}>{conf}% confident</span>
            </div>
            <div className="ai-body">
              <div className="ai-verdict">
                <div>
                  <p className="label" style={{ marginBottom: 4 }}>Category</p>
                  <p className="ai-category">{r.category?.name}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p className="label" style={{ marginBottom: 6 }}>Severity</p>
                  <SeverityStamp level={r.ai?.severity || r.severity} />
                </div>
              </div>

              <div className="confidence">
                <div className="confidence-head"><span>Category fit</span><span>{conf}%</span></div>
                <div className="meter"><div className="meter-fill meter-fill--accent" style={{ width: `${conf}%` }} /></div>
              </div>
              <div className="confidence">
                <div className="confidence-head"><span>Severity fit</span><span>{sevConf}%</span></div>
                <div className="meter"><div className="meter-fill" style={{ width: `${sevConf}%` }} /></div>
              </div>

              <p className="ai-reason">{r.ai?.severityReason}</p>

              {r.ai?.categorySignals?.length > 0 && (
                <div className="ai-signals">
                  {r.ai.categorySignals.map((s) => <span className="signal" key={s}>{s}</span>)}
                </div>
              )}

              <p className="ai-note">
                <Icon name="alert" size={12} /> Recommendations only. Every field below can be overridden, and the override is written to the record.
              </p>

              {isStaff && r.status !== 'closed' && actions.includes('override') && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--ink)' }}>
                  <div className="spread" style={{ marginBottom: 10 }}>
                    <span className="label label--ink">Manager override</span>
                    {override.severity !== r.ai?.severity && <span className="stamp stamp--high stamp--flat">AI overridden</span>}
                  </div>
                  <Field label="Category" id="ov-category">
                    <select id="ov-category" className="select" value={override.categoryId} onChange={(e) => setOverride({ ...override, categoryId: e.target.value })}>
                      {data?.categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                  <div className="grid grid--even" style={{ gap: 10, marginTop: 10 }}>
                    <Field label="Severity" id="ov-sev">
                      <select id="ov-sev" className="select" value={override.severity} onChange={(e) => setOverride({ ...override, severity: e.target.value })}>
                        {['low', 'medium', 'high', 'critical'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                      </select>
                    </Field>
                    <Field label="Priority" id="ov-pri">
                      <select id="ov-pri" className="select" value={override.priority} onChange={(e) => setOverride({ ...override, priority: e.target.value })}>
                        {['low', 'medium', 'high', 'critical'].map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}
                      </select>
                    </Field>
                  </div>
                  <button className="btn btn--sm btn--block" style={{ marginTop: 10 }} onClick={saveOverride} disabled={busy}>Record override</button>
                </div>
              )}
            </div>
          </div>

          <Panel title="Space on the blueprint" label={r.location?.code} flush>
            <SpaceBlueprint locations={data?.locations || []} value={r.locationId} readOnly />
          </Panel>

          {isStaff && r.status !== 'closed' && (
            <Panel title="Dispatch" label={r.assignee ? 'Assigned' : 'Needs a name'}>
              {state.recommendation && (
                <div style={{ padding: 12, border: '1px solid var(--rule-strong)', background: 'var(--paper-soft)', marginBottom: 14 }}>
                  <div className="spread">
                    <span className="label label--ink">Suggested technician</span>
                    <span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{state.recommendation.load} open</span>
                  </div>
                  <p style={{ fontFamily: 'var(--serif)', fontSize: 23, lineHeight: 1.15, marginTop: 4 }}>{state.recommendation.technician.name}</p>
                  <p className="small" style={{ marginTop: 4, color: 'var(--ink-soft)' }}>{state.recommendation.reason}</p>
                </div>
              )}
              <Field label="Assign to" id="tech">
                <select id="tech" className="select" value={techId} onChange={(e) => setTechId(e.target.value)}>
                  <option value="">Choose a technician…</option>
                  {state.technicians.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} — {t.department}{t.available ? '' : ' (off shift)'}</option>
                  ))}
                </select>
              </Field>
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn btn--primary btn--sm" onClick={assign} disabled={busy || !techId}>
                  Dispatch <Icon name="arrow" size={12} />
                </button>
                {actions.includes('review') && (
                  <button className="btn btn--sm btn--ghost" onClick={takeReview} disabled={busy}>Take into review</button>
                )}
              </div>
              {r.assignee && (
                <p className="field-hint" style={{ marginTop: 10 }}>
                  Currently with {r.assignee.name} · {r.assignee.shift} · {r.assignee.department}
                </p>
              )}
            </Panel>
          )}

          {user.role === 'technician' && ['assigned', 'in_progress', 'reopened'].includes(r.status) && (
            <Panel title="Your move" label={r.statusLabel}>
              {r.status !== 'in_progress' ? (
                <button className="btn btn--primary btn--block" onClick={startWork} disabled={busy}>
                  Start work <Icon name="arrow" size={13} />
                </button>
              ) : (
                <button className="btn btn--accent btn--block" onClick={() => setResolveOpen(true)} disabled={busy}>
                  Mark resolved <Icon name="check" size={13} />
                </button>
              )}
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn btn--sm btn--ghost" onClick={() => setEvidenceOpen(true)}><Icon name="camera" size={12} /> Evidence</button>
                <button className="btn btn--sm btn--ghost" onClick={() => document.getElementById('note')?.focus()}>Write a note</button>
              </div>
              <p className="field-hint" style={{ marginTop: 10 }}>
                The reporter must verify the repair. If they reject it, the ticket reopens and returns to your route.
              </p>
            </Panel>
          )}

          {user.role === 'requester' && (
            <Panel title="Your verification" label="Closes the line" className={r.status === 'resolved' ? 'panel--hazard' : ''}>
              {r.status === 'resolved' ? (
                <>
                  <p className="small" style={{ marginBottom: 10, color: 'var(--ink-soft)' }}>
                    {r.assignee?.name?.split(' ')[0]} marked this resolved. Is the fault actually gone?
                  </p>
                  <Field label="Notes (optional)" id="verify-note">
                    <textarea id="verify-note" className="textarea" style={{ minHeight: 66 }} value={verifyNote} onChange={(e) => setVerifyNote(e.target.value)} placeholder="Anything the next visit should know." />
                  </Field>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button className="btn btn--primary btn--sm" onClick={() => verify(true)} disabled={busy}>It is fixed — close it</button>
                    <button className="btn btn--danger btn--sm" onClick={() => verify(false)} disabled={busy}>Not fixed — reopen</button>
                  </div>
                </>
              ) : r.status === 'closed' ? (
                <p className="small muted">Closed and verified. Nothing to do — file a new report if something else breaks.</p>
              ) : (
                <p className="small muted">
                  A technician is still on this. You will be asked to verify the repair once it is marked resolved.
                </p>
              )}
            </Panel>
          )}

          <Panel title="Details" label="Ledger fields">
            <dl className="definition">
              <dt>Ticket</dt><dd className="mono">{r.id}</dd>
              <dt>Category</dt><dd>{r.category?.name}</dd>
              <dt>Severity</dt><dd><SeverityStamp level={r.severity} flat /></dd>
              <dt>Priority</dt><dd>{titleCase(r.priority)}</dd>
              <dt>State</dt><dd><StatusTag status={r.status} label={r.statusLabel} /></dd>
              <dt>Craft</dt><dd>{r.assignee ? `${r.assignee.name} · ${r.assignee.department}` : 'Unassigned'}</dd>
              <dt>Updated</dt><dd>{fmtDateTime(r.updatedAt)}</dd>
              {r.resolvedAt && (<><dt>Resolved</dt><dd>{fmtDateTime(r.resolvedAt)}</dd></>)}
              {r.closedAt && (<><dt>Closed</dt><dd>{fmtDateTime(r.closedAt)}</dd></>)}
            </dl>
          </Panel>

          {state.related?.length > 0 && (
            <Panel title="Other lines in this space" label={r.location?.name} flush>
              {state.related.map((x) => (
                <button key={x.id} className="tick-row tick-row--button" onClick={() => navigate(`/tickets/${x.id}`)}>
                  <span className="dot" />
                  <span style={{ minWidth: 0 }}>
                    <span className="tick-title" style={{ display: 'block', fontSize: 12.5 }}>{x.title}</span>
                    <span className="tick-sub">{x.id} · {x.statusLabel}</span>
                  </span>
                  <span />
                  <Icon name="arrow" size={12} />
                </button>
              ))}
            </Panel>
          )}
        </div>
      </div>

      <Modal
        open={resolveOpen}
        onClose={() => setResolveOpen(false)}
        title={`Resolve ${r.id}`}
        footer={
          <>
            <button className="btn btn--ghost btn--sm" onClick={() => setResolveOpen(false)}>Cancel</button>
            <button className="btn btn--primary btn--sm" onClick={resolve} disabled={busy || !resolveNote.trim()}>Mark resolved</button>
          </>
        }
      >
        <p className="small" style={{ marginBottom: 12, color: 'var(--ink-soft)' }}>
          Write what you actually did. This note goes into the permanent record and is shown to the reporter, who must verify the repair.
        </p>
        <Field label="Repair note" id="resolve-note">
          <textarea id="resolve-note" className="textarea" value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} placeholder="Replaced the door closer arm and adjusted the hold-open tension. Tested through five cycles." />
        </Field>
      </Modal>

      <Modal
        open={evidenceOpen}
        onClose={() => setEvidenceOpen(false)}
        title={`Attach evidence · ${r.id}`}
        footer={
          <>
            <button className="btn btn--ghost btn--sm" onClick={() => setEvidenceOpen(false)}>Cancel</button>
            <button className="btn btn--primary btn--sm" onClick={addEvidence} disabled={busy || !evidencePhoto}>Attach</button>
          </>
        }
      >
        <Field label="Caption" id="ev-caption">
          <input id="ev-caption" className="input" value={evidenceCaption} onChange={(e) => setEvidenceCaption(e.target.value)} placeholder="Replacement fitted and tested" />
        </Field>
        <div style={{ marginTop: 12 }}>
          <PhotoInput value={evidencePhoto} onChange={setEvidencePhoto} label="Photograph of the repair" />
        </div>
      </Modal>
    </>
  )
}
