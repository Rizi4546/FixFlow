import { useEffect, useState } from 'react'
import { api } from '../api.js'
import { useAuth } from '../App.jsx'
import { Empty, Field, Icon, Panel, useToast, usePopup } from '../components.jsx'

export default function Buildings() {
  const { user, reload } = useAuth()
  const toast = useToast()
  const popup = usePopup()
  const [busy, setBusy] = useState(false)
  const [data, setData] = useState({ locations: [] })
  const [loading, setLoading] = useState(true)
  const [building, setBuilding] = useState({ name: '', floors: 7, offices: 6, washrooms: 2, halls: 1, extras: 'reception:Reception,meeting:Meeting Room,kitchen:Pantry,storage:Storage Room', zone: 'north' })

  const load = async () => {
    try {
      const res = await api.get('/admin/overview')
      setData(res)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const addBuilding = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await api.post('/admin/buildings', building)
      popup.show('Building added', `Building "${res.building}" added with ${res.spaces} spaces`)
      setBuilding({ name: '', floors: 7, offices: 6, washrooms: 2, halls: 1, extras: 'reception:Reception,meeting:Meeting Room,kitchen:Pantry,storage:Storage Room', zone: 'north' })
      await load()
      await reload()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-head">
        <div className="page-head-left">
          <span className="label label--accent">06 — Buildings</span>
          <h1 className="page-title">Add a <em>building.</em></h1>
          <p className="page-dek">
            Fill in the form below. Every floor and every room is created in one step.
            The blueprint picks it up automatically.
          </p>
        </div>
        <div className="page-head-right">
          <div style={{ textAlign: 'right' }}>
            <p className="label">Signed in as</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 24, lineHeight: 1.2, marginTop: 2 }}>{user.name}</p>
            <p className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>Super Admin</p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="loading-line" />
      ) : (
        <div className="grid grid--2">
          <Panel title="Existing buildings" label="On the ledger" flush>
            {data.locations.length === 0 ? <Empty title="No spaces" /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Building</th><th>Spaces</th></tr></thead>
                  <tbody>
                    {[...new Set(data.locations.map((l) => l.building))].map((b) => (
                      <tr key={b} style={{ cursor: 'default' }}>
                        <td><span className="cell-title">{b}</span></td>
                        <td><span className="small">{data.locations.filter((l) => l.building === b).length}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Add a whole building" label="Super Admin">
            <form onSubmit={addBuilding}>
              <Field label="Building name" id="b-name">
                <input id="b-name" className="input" value={building.name} onChange={(e) => setBuilding({ ...building, name: e.target.value })} placeholder="Building B" required />
              </Field>
              <div className="grid grid--even" style={{ gap: 10, marginTop: 14 }}>
                <Field label="Floors" id="b-floors">
                  <select id="b-floors" className="select" value={building.floors} onChange={(e) => setBuilding({ ...building, floors: Number(e.target.value) })}>
                    {[1, 3, 5, 7].map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </Field>
                <Field label="Offices per floor" id="b-offices">
                  <select id="b-offices" className="select" value={building.offices} onChange={(e) => setBuilding({ ...building, offices: Number(e.target.value) })}>
                    {[2, 4, 6, 8, 10].map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid--even" style={{ gap: 10, marginTop: 10 }}>
                <Field label="Washrooms per floor" id="b-washrooms">
                  <select id="b-washrooms" className="select" value={building.washrooms} onChange={(e) => setBuilding({ ...building, washrooms: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6].map((w) => <option key={w} value={w}>{w}</option>)}
                  </select>
                </Field>
                <Field label="Halls" id="b-halls">
                  <select id="b-halls" className="select" value={building.halls} onChange={(e) => setBuilding({ ...building, halls: Number(e.target.value) })}>
                    {[1, 2, 3, 4].map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Extras" id="b-extras">
                <select id="b-extras" className="select" value={building.extras} onChange={(e) => setBuilding({ ...building, extras: e.target.value })}>
                  <option value="reception:Reception,meeting:Meeting Room,kitchen:Pantry,storage:Storage Room">Reception, Meeting Room, Pantry, Storage Room (default)</option>
                      <option value="reception:Reception">Reception only</option>
                      <option value="meeting:Meeting Room,storage:Storage Room">Meeting Room and Storage Room</option>
                </select>
              </Field>
              <Field label="Zone" id="b-zone">
                <select id="b-zone" className="select" value={building.zone} onChange={(e) => setBuilding({ ...building, zone: e.target.value })}>
                  {['north', 'south', 'east'].map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </Field>
              <button className="btn btn--primary btn--block" style={{ marginTop: 14 }} disabled={busy}>Add building</button>
            </form>
          </Panel>
        </div>
      )}
    </>
  )
}