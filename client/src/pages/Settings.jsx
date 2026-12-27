import { useEffect, useState } from 'react'
import { api, CONFIG_ROLES, ROLE_LABEL } from '../api.js'
import { useAuth } from '../App.jsx'
import { Empty, Field, Icon, Modal, Panel, useToast, usePopup } from '../components.jsx'

const TABS = [
  ['team', 'Team'],
  ['spaces', 'Spaces'],
  ['categories', 'Categories']
]

const ACCESS = [
  ['Report a fault', 'requester'],
  ['Track own tickets', 'requester'],
  ['Verify / reopen', 'requester'],
  ['See every ticket', 'manager'],
  ['Assign technicians', 'manager'],
  ['Override AI fields', 'manager'],
  ['Update job status', 'technician'],
  ['Manage users + spaces', 'admin'],
  ['Everything, plus add a building', 'superadmin']
]

export default function Settings() {
  const { user, reload } = useAuth()
  const toast = useToast()
  const popup = usePopup()
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('team')
  const [data, setData] = useState({ users: [], locations: [], categories: [] })
  const [loading, setLoading] = useState(true)
  const [member, setMember] = useState({ name: '', email: '', password: '', role: 'requester', department: '', zone: 'north', skills: '' })
  const [removing, setRemoving] = useState(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [space, setSpace] = useState({ name: '', building: '', floor: 'Ground', zone: 'north', code: '' })
  const [category, setCategory] = useState({ name: '', description: '' })
  const buildings = [...new Set(data.locations.map((l) => l.building))]
  const defaultBuilding = buildings[0] || ''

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

  const addMember = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/admin/users', {
        ...member,
        skills: member.skills.split(',').map((s) => s.trim()).filter(Boolean)
      })
      popup.show('User added', member.password
        ? `${member.name} added with the password you set.`
        : `${member.name} added · default password "fixflow". They can change it from the lock button in the top bar.`)
      setMember({ name: '', email: '', password: '', role: 'requester', department: '', zone: 'north', skills: '' })
      await load()
      await reload()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const removeUser = async () => {
    if (!removing) return
    setRemoveBusy(true)
    try {
      await api.del(`/admin/users/${removing.id}`)
      popup.show('User removed', `${removing.name} can no longer sign in. Their tickets stay in the ledger.`)
      setRemoving(null)
      await load()
      await reload()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setRemoveBusy(false)
    }
  }

  const toggleAvailability = async (u) => {
    try {
      await api.patch(`/admin/users/${u.id}`, { available: !u.available })
      await load()
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  const addSpace = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const payload = { ...space, building: space.building || defaultBuilding }
      await api.post('/admin/locations', payload)
      popup.show('Space added', `${payload.name} added to ${payload.building}`)
      setSpace({ name: '', building: '', floor: 'Ground', zone: 'north', code: '' })
      await load()
      await reload()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const addCategory = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/admin/categories', category)
      popup.show('Category added', `${category.name} added to the taxonomy`)
      setCategory({ name: '', description: '' })
      await load()
      await reload()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    < >
      <div className="page-head">
        <div className="page-head-left">
          <span className="label label--accent">03 — Administration</span>
          <h1 className="page-title">The <em>back office.</em></h1>
          <p className="page-dek">
            People, spaces and the taxonomy the assist layer classifies against.
            Configuration, not code.
          </p>
        </div>
        <div className="page-head-right">
          <div style={{ textAlign: 'right' }}>
            <p className="label">Signed in as</p>
            <p style={{ fontFamily: 'var(--serif)', fontSize: 24, lineHeight: 1.2, marginTop: 2 }}>{user.name}</p>
            <p className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
      </div>

      <div className="tab-row" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} className="tab" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
        <span className="label push" style={{ paddingBottom: 10 }}>
          {data.users.length} people · {data.locations.length} spaces · {data.categories.length} categories
        </span>
      </div>

      {loading ? (
        <div className="loading-line" />
      ) : tab === 'team' ? (
        <div className="grid grid--2">
          <Panel title="People" label="Roles and availability" flush>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Name</th><th>Role</th><th>Zone</th><th>Shift</th><th>State</th><th>Manage</th></tr>
                </thead>
                <tbody>
                  {data.users.map((u) => (
                    <tr key={u.id} style={{ cursor: 'default' }}>
                      <td>
                        <div className="cell-title">{u.name}</div>
                        <div className="cell-sub">{u.email} · {u.department || '—'}</div>
                        {u.skills?.length > 0 && <div className="cell-sub" style={{ color: 'var(--accent)' }}>{u.skills.join(' · ')}</div>}
                      </td>
                      <td><span className="label label--ink">{ROLE_LABEL[u.role]}</span></td>
                      <td><span className="small">{u.zone}</span></td>
                      <td><span className="mono" style={{ fontSize: 10 }}>{u.shift}</span></td>
                      <td>
                        {u.builtin ? (
                          <span className="stamp stamp--neutral stamp--flat" style={{ fontSize: 8 }} title="Built-in account — cannot be removed or disabled">Built-in</span>
                        ) : (
                          <button
                            className="btn btn--sm btn--ghost"
                            onClick={() => toggleAvailability(u)}
                            title="Toggle availability"
                          >
                            <span className={`dot ${u.available ? 'dot--low' : ''}`} />
                            {u.available ? 'On' : 'Off'}
                          </button>
                        )}
                      </td>
                      <td>
                        {u.builtin ? (
                          <span className="small muted" title="The built-in Super Admin is permanent">—</span>
                        ) : (
                          <button
                            className="btn btn--sm btn--danger"
                            onClick={() => setRemoving(u)}
                            title={`Remove ${u.name} from the ledger`}
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="stack">
            <Panel title="Add a person" label="New account">
              <form onSubmit={addMember}>
                <Field label="Full name" id="m-name">
                  <input id="m-name" className="input" value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} required />
                </Field>
                <Field label="Work email" id="m-email">
                  <input id="m-email" className="input" type="email" value={member.email} onChange={(e) => setMember({ ...member, email: e.target.value })} required />
                </Field>
                <Field label="Initial password" id="m-password" hint='Leave blank to use the default password "fixflow". At least 6 characters.'>
                  <input id="m-password" className="input" type="password" autoComplete="new-password" value={member.password} onChange={(e) => setMember({ ...member, password: e.target.value })} />
                </Field>
                <div className="grid grid--even" style={{ gap: 10, marginTop: 14 }}>
                  <Field label="Role" id="m-role">
                    <select id="m-role" className="select" value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value })}>
                      {CONFIG_ROLES.map((k) => <option key={k} value={k}>{ROLE_LABEL[k]}</option>)}
                    </select>
                  </Field>
                  <Field label="Zone" id="m-zone">
                    <select id="m-zone" className="select" value={member.zone} onChange={(e) => setMember({ ...member, zone: e.target.value })}>
                      {['north', 'south', 'east'].map((z) => <option key={z} value={z}>{z}</option>)}

                    </select>
                  </Field>
                </div>
                <div className="grid grid--even" style={{ gap: 10, marginTop: 10 }}>
                  <Field label="Department" id="m-dept">
                    <input id="m-dept" className="input" value={member.department} onChange={(e) => setMember({ ...member, department: e.target.value })} placeholder="Facilities" />
                  </Field>
                  <Field label="Skills" id="m-skills" hint="Comma separated, for dispatch">
                    <input id="m-skills" className="input" value={member.skills} onChange={(e) => setMember({ ...member, skills: e.target.value })} placeholder="hvac, electrical" />
                  </Field>
                </div>
                <button className="btn btn--primary btn--block" style={{ marginTop: 14 }} disabled={busy}>
                  Add to the ledger <Icon name="plus" size={12} />
                </button>
              </form>
            </Panel>

            <Panel title="Access rules" label="Enforced server-side">
              {ACCESS.map(([action, role]) => (
                <div key={action} className="spread" style={{ padding: '7px 0', borderBottom: '1px solid var(--rule)' }}>
                  <span className="small">{action}</span>
                  <span className="stamp stamp--neutral stamp--flat" style={{ fontSize: 8 }}>{ROLE_LABEL[role]}</span>
                </div>
              ))}
            </Panel>
          </div>
        </div>
      ) : tab === 'spaces' ? (
        <div className="grid grid--2">
          <Panel title="Spaces" label="Buildings, floors and rooms" flush>
            {data.locations.length === 0 ? (
              <Empty title="No spaces yet" sub="Buildings added by the Super Admin appear here" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Space</th><th>Building</th><th>Floor</th><th>Zone</th><th>Code</th></tr></thead>
                  <tbody>
                    {data.locations.map((l) => (
                      <tr key={l.id} style={{ cursor: 'default' }}>
                        <td><span className="cell-title">{l.name}</span></td>
                        <td><span className="small">{l.building}</span></td>
                        <td><span className="small">{l.floor}</span></td>
                        <td><span className="label label--ink">{l.zone}</span></td>
                        <td><span className="mono" style={{ fontSize: 10 }}>{l.code}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Add a space" label="Appears in the intake picker">
            {buildings.length === 0 ? (
              <p className="small" style={{ lineHeight: 1.6, color: 'var(--ink-soft)' }}>
                No buildings exist yet. The Super Admin adds the first building on the <strong>Buildings</strong> page,
                and the spaces it creates appear here.
              </p>
            ) : (
              <form onSubmit={addSpace}>
                <Field label="Space name" id="s-name">
                  <input id="s-name" className="input" value={space.name} onChange={(e) => setSpace({ ...space, name: e.target.value })} placeholder="Meeting Room C" required />
                </Field>
                <div className="grid grid--even" style={{ gap: 10, marginTop: 14 }}>
                  <Field label="Building" id="s-building">
                    <select id="s-building" className="select" value={space.building || defaultBuilding} onChange={(e) => setSpace({ ...space, building: e.target.value })}>
                      {buildings.map((b) => <option key={b}>{b}</option>)}
                    </select>
                  </Field>
                  <Field label="Floor" id="s-floor">
                    <input id="s-floor" className="input" value={space.floor} onChange={(e) => setSpace({ ...space, floor: e.target.value })} placeholder="Floor 2" />
                  </Field>
                </div>
                <div className="grid grid--even" style={{ gap: 10, marginTop: 10 }}>
                  <Field label="Zone" id="s-zone">
                    <select id="s-zone" className="select" value={space.zone} onChange={(e) => setSpace({ ...space, zone: e.target.value })}>
                      {['north', 'south', 'east'].map((z) => <option key={z} value={z}>{z}</option>)}
                    </select>
                  </Field>
                  <Field label="Room code" id="s-code">
                    <input id="s-code" className="input" value={space.code} onChange={(e) => setSpace({ ...space, code: e.target.value })} placeholder="A-2-15" />
                  </Field>
                </div>
                <button className="btn btn--primary btn--block" style={{ marginTop: 14 }} disabled={busy}>Add space</button>
              </form>
            )}
          </Panel>

        </div>
      ) : (
        <div className="grid grid--2">
          <Panel title="Taxonomy" label="What the assist layer can return" flush>
            {data.categories.length === 0 ? <Empty title="No categories" /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Category</th><th>Slug</th><th>Used for</th></tr></thead>
                  <tbody>
                    {data.categories.map((c) => (
                      <tr key={c.id} style={{ cursor: 'default' }}>
                        <td><span className="cell-title">{c.name}</span></td>
                        <td><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{c.slug}</span></td>
                        <td><span className="small muted">{c.description}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="stack">
            <Panel title="Add a category" label="Extends the classifier">
              <form onSubmit={addCategory}>
                <Field label="Name" id="c-name">
                  <input id="c-name" className="input" value={category.name} onChange={(e) => setCategory({ ...category, name: e.target.value })} placeholder="Pest control" required />
                </Field>
                <Field label="Description" id="c-desc">
                  <input id="c-desc" className="input" value={category.description} onChange={(e) => setCategory({ ...category, description: e.target.value })} placeholder="Rodents, insects and treatment" />
                </Field>
                <button className="btn btn--primary btn--block" style={{ marginTop: 14 }} disabled={busy}>Add category</button>
              </form>
            </Panel>
            <Panel title="Note" label="Prototype behaviour">
              <p className="small" style={{ lineHeight: 1.6, color: 'var(--ink-soft)' }}>
                New categories are stored on the ledger and selectable by managers. The keyword lexicon that drives automatic classification ships with the ten default categories; extending it is a one-file change in <span className="mono" style={{ fontSize: 11 }}>server/ai.js</span>.
              </p>
            </Panel>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(removing)}
        onClose={() => { if (!removeBusy) setRemoving(null) }}
        title="Remove user"
        footer={
          <>
            <button className="btn btn--sm btn--ghost" onClick={() => setRemoving(null)} disabled={removeBusy}>Cancel</button>
            <button className="btn btn--sm btn--danger" onClick={removeUser} disabled={removeBusy}>
              {removeBusy ? 'Removing…' : 'Remove user'}
            </button>
          </>
        }
      >
        <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-soft)' }}>
          Remove <strong>{removing?.name}</strong> from the ledger? They will be signed out and can no longer sign in.
          Tickets they filed or worked on stay in the ledger under their name.
        </p>
      </Modal>
    </ >
  )
}