import { useState } from 'react'
import { supabase } from '../lib/supabase'

// Two ways in:
//  - Password (no email needed; set it once in Settings while signed in)
//  - Email code (Supabase sends a 6-digit code + link; on iPhone type the code,
//    since the link opens Safari rather than the home-screen app)
export default function Auth() {
  const [mode, setMode] = useState(localStorage.getItem('tracker:authmode') ?? 'password')
  const [email, setEmail] = useState(localStorage.getItem('tracker:email') ?? '')
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const pick = (m) => { setMode(m); setErr(''); localStorage.setItem('tracker:authmode', m) }
  const run = async (fn) => {
    setBusy(true); setErr('')
    localStorage.setItem('tracker:email', email.trim())
    const { error } = await fn()
    setBusy(false)
    if (error) {
      const m = error.message || String(error)
      setErr(/rate limit/i.test(m)
        ? 'Too many emails sent this hour. Use your password instead, or try again in about an hour.'
        : /invalid login/i.test(m)
          ? 'Wrong email or password. No password yet? Sign in with an email code once, then set one in ⚙︎ Settings.'
          : m)
      return false
    }
    return true
  }

  const signInPassword = () => run(() => supabase.auth.signInWithPassword({ email: email.trim(), password }))
  const send = async () => {
    if (await run(() => supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.origin } }))) setSent(true)
  }
  const verify = () => run(() => supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' }))

  return (
    <div className="auth">
      <h1>Track<span>er</span></h1>
      <p className="muted" style={{ marginTop: 0, marginBottom: 24 }}>Workouts, food, and progress. One place.</p>

      <div className="seg">
        <button className={mode === 'password' ? 'on' : ''} onClick={() => pick('password')}>Password</button>
        <button className={mode === 'code' ? 'on' : ''} onClick={() => pick('code')}>Email code</button>
      </div>

      {mode === 'password' ? (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); signInPassword() }}>
          <input type="email" autoComplete="username" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="btn primary block" disabled={!email || !password || busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="small muted">First time on a device with no password yet? Use <b>Email code</b> once, then set a password in ⚙︎ Settings.</p>
        </form>
      ) : !sent ? (
        <div className="stack">
          <input type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn primary block" disabled={!email || busy} onClick={send}>{busy ? 'Sending…' : 'Email me a sign-in code'}</button>
          <button className="btn ghost block" onClick={() => setSent(true)}>I already have a code</button>
        </div>
      ) : (
        <div className="stack">
          <p className="muted small">Check {email || 'your email'}. Enter the code from the email (on iPhone, use the code rather than tapping the link).</p>
          {!email && <input type="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
          <input inputMode="numeric" autoComplete="one-time-code" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)}
                 style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: 800 }} />
          <button className="btn primary block" disabled={code.trim().length < 6 || busy} onClick={verify}>{busy ? 'Checking…' : 'Sign in'}</button>
          <button className="btn ghost block" onClick={() => { setSent(false); setCode('') }}>Back</button>
        </div>
      )}
      {err && <p style={{ color: 'var(--danger)' }} className="small">{err}</p>}
    </div>
  )
}
