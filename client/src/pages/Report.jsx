import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../App.jsx'
import { Field, Icon, Panel, PhotoInput, SeverityStamp, StatusTag, rel, titleCase, useToast, usePopup, Empty } from '../components.jsx'
import { SpaceBlueprint } from '../components/Blueprint.jsx'

const OPEN = ['reported', 'review', 'assigned', 'in_progress', 'reopened']

export default function Report() {
  const { data, user } = useAuth()
  const toast = useToast()
  const popup = usePopup()
  const navigate = useNavigate()
  const locations = data?.locations || []

  const [description, setDescription] = useState('')
  const [locationId, setLocationId] = useState('')
  const [photo, setPhoto] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [mine, setMine] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    api.get('/requests')
      .then((r) => alive && setMine(r.requests))
      .catch(() => {})
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const text = description.trim()
    if (text.length < 12) {
      setAnalysis(null)
      setAnalyzing(false)
      return
    }
    let stale = false
    setAnalyzing(true)
    const timer = setTimeout(async () => {
      try {
        const res = await api.post('/ai/analyze', { description: text, locationId })
        if (!stale) setAnalysis(res)
      } catch {
        if (!stale) setAnalysis(null)
      } finally {
        if (!stale) setAnalyzing(false)
      }
    }, 620)
    return () => { stale = true; clearTimeout(timer) }
  }, [description, locationId])

  const stats = useMemo(() => {
    const open = mine.filter((r) => OPEN.includes(r.status)).length
    const awaiting = mine.filter((r) => r.status === 'resolved').length
    const closed = mine.filter((r) => r.status === 'closed').length
    return { open, awaiting, closed }
  }, [mine])

  const openMine = mine.filter((r) => OPEN.includes(r.status)).slice(0, 5)

  const submit = async (e) => {
    e.preventDefault()
    if (description.trim().length < 12) {
      setError('Describe the fault in at least a sentence — what is wrong, and where.')
      return
    }
    if (!locationId) {
      setError('Choose the space where the fault is.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      const res = await api.post('/requests', {
        description: description.trim(),
        locationId,
        photoDataUrl: photo?.dataUrl || null
      })
      popup.show(
        'Report filed',
        `${res.request.id} filed · ${res.request.category?.name} · ${res.request.severity}`
      )
      setMine((prev) => [res.request, ...prev])
      setDescription('')
      setPhoto(null)
      setAnalysis(null)
      navigate(`/tickets/${res.request.id}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div className="page-head-left">
          <span className="label label--accent">01 — Intake / requester desk</span>
          <h1 className="page-title">Report <em>a fault.</em></h1>
          <p className="page-dek">
            One description, one place. The assist layer proposes a category and a severity;
            a manager confirms it. You get a ticket number either way.
          </p>
        </div>
        <div className="page-head-right">
          <div style={{ textAlign: 'right' }}>
            <span className="label">Filed by</span>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 22, lineHeight: 1.2, marginTop: 3 }}>{user.name}</p>
            <p className="mono" style={{ fontSize: 9.5, color: 'var(--muted)', marginTop: 3 }}>{user.department || 'Staff'} · {data?.org?.name}</p>
          </div>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi">
          <p className="kpi-label">Your open lines</p>
          <p className="kpi-value">{stats.open}</p>
          <p className="kpi-note">Not yet verified closed</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Awaiting your check</p>
          <p className="kpi-value">{stats.awaiting}</p>
          <p className="kpi-note">A technician marked these resolved</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Closed</p>
          <p className="kpi-value">{stats.closed}</p>
          <p className="kpi-note">Verified by you</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">SLA on critical</p>
          <p className="kpi-value">4<small>hrs</small></p>
          <p className="kpi-note">Dispatch target, org-wide</p>
        </div>
        <div className="kpi">
          <p className="kpi-label">Your identity</p>
          <p className="kpi-value" style={{ fontSize: 30, lineHeight: 1.25 }}>Requester</p>
          <p className="kpi-note">Report, track, verify</p>
        </div>
      </div>

      <div className="grid grid--2">
        <form onSubmit={submit} noValidate>
          <Panel title="Fault report" label="New ledger line" className="panel--hazard">
            <Field
              label="What is wrong?"
              id="description"
              hint="Plain language is fine. Mention what it is doing, and what it should be doing."
            >
              <textarea
                id="description"
                className="textarea"
                placeholder="The AC in Meeting Room B runs but the room is not cooling. The vent is blowing warm air and the wall control is set to 18 degrees."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{ minHeight: 152 }}
              />
            </Field>

            {analyzing && (
              <div style={{ marginTop: 14 }}>
                <p className="label" style={{ marginBottom: 6 }}>Assist layer reading the report…</p>
                <div className="loading-line" />
              </div>
            )}

            {analysis && !analyzing && (
              <div style={{ marginTop: 16 }}>
                <div className="ai-panel">
                  <div className="ai-head">
                    <Icon name="spark" size={13} />
                    Assist / classification proposal
                    <span className="push" style={{ color: '#b9b1a0', letterSpacing: '0.08em' }}>
                      {analysis.analysis.categoryConfidence ? `${Math.round(analysis.analysis.categoryConfidence * 100)}%` : '—'}
                    </span>
                  </div>
                  <div className="ai-body">
                    <div className="ai-verdict">
                      <div>
                        <p className="label" style={{ marginBottom: 4 }}>Proposed category</p>
                        <p className="ai-category">{analysis.category?.name || 'Unclassified'}</p>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <p className="label" style={{ marginBottom: 6 }}>Severity</p>
                        <SeverityStamp level={analysis.analysis.severity} />
                      </div>
                    </div>

                    <div className="confidence">
                      <div className="confidence-head">
                        <span>Category confidence</span>
                        <span>{Math.round((analysis.analysis.categoryConfidence || 0) * 100)}%</span>
                      </div>
                      <div className="meter">
                        <div className="meter-fill meter-fill--accent" style={{ width: `${Math.round((analysis.analysis.categoryConfidence || 0) * 100)}%` }} />
                      </div>
                    </div>

                    <p className="ai-reason">{analysis.analysis.severityReason}</p>

                    {analysis.analysis.categorySignals?.length > 0 && (
                      <div className="ai-signals">
                        {analysis.analysis.categorySignals.map((s) => <span className="signal" key={s}>{s}</span>)}
                      </div>
                    )}

                    <p className="ai-note">
                      <Icon name="alert" size={12} /> A manager reviews this before dispatch. Nothing is final at intake.
                    </p>
                  </div>
                </div>

                {analysis.duplicates?.length > 0 && (
                  <div className="alert alert--quiet" style={{ marginTop: 12 }}>
                    <Icon name="dots" size={16} />
                    <div>
                      <strong>Possible duplicate · {analysis.duplicates[0].similarity}% match.</strong>{' '}
                      {analysis.duplicates[0].id} — {analysis.duplicates[0].title} ({analysis.duplicates[0].statusLabel}).
                      <div className="row" style={{ marginTop: 8 }}>
                        <Link to={`/tickets/${analysis.duplicates[0].id}`} className="alert-link">Follow the existing ticket</Link>
                        <span className="label">Suggested, never merged automatically</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="field" style={{ marginTop: 18 }}>
              <div className="spread" style={{ alignItems: 'baseline', marginBottom: 8 }}>
                <span className="label" id="location-label">Where is it?</span>
                <span className="field-hint">Pick the floor, then click the room on the 3D blueprint.</span>
              </div>
              <div role="group" aria-labelledby="location-label">
                {locations.length === 0 ? (
                  <p className="small muted" style={{ lineHeight: 1.6, padding: '10px 0' }}>
                    No spaces have been set up yet. An administrator or the Super Admin must add a building before a fault can be placed.
                  </p>
                ) : (
                  <SpaceBlueprint locations={locations} value={locationId} onChange={setLocationId} />
                )}
              </div>
            </div>

            <div style={{ marginTop: 16 }}>
              <Field label="Photograph" hint="Optional, but it ends arguments.">
                <PhotoInput value={photo} onChange={setPhoto} label="Attach a photograph" />
              </Field>
            </div>

            {error && <p className="field-error" style={{ marginTop: 12 }}>{error}</p>}

            <div className="spread" style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--rule)' }}>
              <p className="label" style={{ maxWidth: '34ch', lineHeight: 1.6 }}>
                You will get an ID immediately. No phone call required.
              </p>
              <button className="btn btn--accent" disabled={submitting}>
                {submitting ? 'Filing…' : 'File the report'} <Icon name="arrow" size={13} />
              </button>
            </div>
          </Panel>
        </form>

        <div className="stack">
          <Panel title="Your open lines" label={`${stats.open} open`} flush>
            {openMine.length === 0 ? (
              <Empty title="Nothing open" sub={loading ? 'Reading the ledger…' : 'Your slate is clear'} />
            ) : (
              <div>
                {openMine.map((r, i) => (
                  <button key={r.id} className="ledger-row" onClick={() => navigate(`/tickets/${r.id}`)}>
                    <span className="ledger-index">{String(i + 1).padStart(2, '0')}</span>
                    <span style={{ minWidth: 0 }}>
                      <span className="tick-title" style={{ display: 'block' }}>{r.title}</span>
                      <span className="tick-sub" style={{ display: 'block' }}>
                        {r.id} · {r.location?.building} · filed {rel(r.createdAt)} ago · {titleCase(r.severity)}
                      </span>
                    </span>
                    <span className="row" style={{ gap: 8 }}>
                      <StatusTag status={r.status} label={r.statusLabel} />
                      <Icon name="arrow" size={13} />
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div style={{ padding: '10px 14px', borderTop: '1px solid var(--rule)', background: 'var(--paper-soft)' }}>
              <Link to="/requests" className="alert-link">See the full ledger</Link>
            </div>
          </Panel>

          <Panel title="After you press submit" label="The path">
            <div className="steps">
              <div className="step">
                <div>
                  <p className="step-title">A number, immediately</p>
                  <p className="step-text">Your report becomes a line in the ledger with a timestamp and your name.</p>
                </div>
              </div>
              <div className="step">
                <div>
                  <p className="step-title">Assist layer reads it</p>
                  <p className="step-text">Category, severity and a possible duplicate are proposed with the words that triggered them.</p>
                </div>
              </div>
              <div className="step">
                <div>
                  <p className="step-title">Manager approves</p>
                  <p className="step-text">A human accepts or overrides the suggestion and names a technician.</p>
                </div>
              </div>
              <div className="step">
                <div>
                  <p className="step-title">Repair, then your call</p>
                  <p className="step-text">When the technician marks it resolved, you verify. If it is not fixed, it reopens and the manager is told.</p>
                </div>
              </div>
            </div>
            <p className="marginalia" style={{ marginTop: 8 }}>
              “A ticket is not closed because someone said so. It is closed because the person who reported it agrees.”
            </p>
          </Panel>
        </div>
      </div>
    </>
  )
}
