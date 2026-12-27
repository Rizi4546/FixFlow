import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../App.jsx'
import { Field, Icon } from '../components.jsx'

export default function Login() {
  const { user, signIn } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to="/" replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <section className="login-left">
        <div className="login-brand">
          <span className="mark serif">F</span>
          FixFlow AI
        </div>

        <div className="login-headline">
          <p className="label" style={{ color: '#a49b87', marginBottom: 18, whiteSpace: 'nowrap' }}>Maintenance management · est. 2026</p>
          <h1>
            Every fault
            <em>has an owner.</em>
          </h1>
          <p>
            A ledger for the things that break. Report a fault in a sentence, let the
            assist layer sort it, and watch it travel from intake to a verified repair
            with one name against it.
          </p>
        </div>

        <div className="login-manifesto">
          <div><b>No lost reports</b>Every request is a numbered line in the ledger.</div>
          <div><b>No mystery triage</b>Severity comes with a reason you can argue with.</div>
          <div><b>No black box</b>The AI recommends. A manager decides. Always.</div>
          <div><b>No stock theatre</b>Type, rules and paper. Not gradients.</div>
        </div>

        <div className="login-foot">
          <span>CSE327.3 · Group 9</span>
          <span>Samiha · Rizvi · Khadijatul</span>
        </div>
      </section>

      <section className="login-right">
        <div className="login-form-head">
          <h2>Access ledger</h2>
          <p>Sign in to open the desk</p>
        </div>

        <div className="login-grid">
          <form onSubmit={submit}>
            <Field label="User name or email" id="login-email">
              <input id="login-email" className="input" type="text" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
            </Field>
            <Field label="Password" id="login-password" hint="First run: Super Admin user “admin”, password “admin”.">
              <input id="login-password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </Field>
            {error && <p className="field-error" style={{ marginTop: 10 }}>{error}</p>}
            <button className="btn btn--block" style={{ marginTop: 14 }} disabled={busy}>
              {busy ? 'Checking…' : 'Sign in'} <Icon name="arrow" size={13} />
            </button>
          </form>
        </div>

        <div className="login-note">
          HINT — the built-in Super Admin signs in with admin / admin above. It is the vendor
          account that sets up a new customer, and it cannot be removed.
        </div>
      </section>
    </div>
  )
}
