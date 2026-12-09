import { useState } from 'react'
import { supabase } from '../lib/supabase'

// Email sign-in. Supabase sends one email containing a magic link AND a 6-digit code.
// On iPhone, a link opens in Safari (not the home-screen app), so type the code instead.
export default function Auth() {
  const [email, setEmail] = useState(localStorage.getItem('tracker:email') ?? '')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const send = async () => {
    setBusy(true); setErr('')
    localStorage.setItem('tracker:email', email)
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
    setBusy(false)
    if (error) setErr(error.message); else setSent(true)
  }
  const verify = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) setErr(error.message)
  }

  return (
    <div className="auth">
      <h1>Track<span>er</span></h1>
      <p className="muted" style={{ marginTop: 0, marginBottom: 28 }}>Workouts, food, and progress. One place.</p>
      {!sent ? (
        <div className="stack">
          <input type="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn primary block" disabled={!email || busy} onClick={send}>{busy ? 'Sending…' : 'Email me a sign-in code'}</button>
        </div>
      ) : (
        <div className="stack">
          <p className="muted small">Check {email}. Enter the code from the email (on iPhone, use the code rather than tapping the link).</p>
          <input inputMode="numeric" autoComplete="one-time-code" placeholder="Code" value={code} onChange={(e) => setCode(e.target.value)}
                 style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center', fontWeight: 800 }} />
          <button className="btn primary block" disabled={code.length < 6 || busy} onClick={verify}>{busy ? 'Checking…' : 'Sign in'}</button>
          <button className="btn ghost block" onClick={() => { setSent(false); setCode('') }}>Use a different email</button>
        </div>
      )}
      {err && <p style={{ color: 'var(--danger)' }} className="small">{err}</p>}
    </div>
  )
}
