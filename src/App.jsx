import { useEffect, useState } from 'react'
import { supabase, configured } from './lib/supabase'
import { useQuery, useLiveSync, bump } from './lib/data'
import { Icons } from './components/ui'
import { FoodSheet, WorkoutSheet, CardioSheet, WeightSheet, SettingsSheet, PlanSheet } from './components/forms'
import { ExerciseSheet } from './components/ExerciseSheet'
import Auth from './screens/Auth'
import Today from './screens/Today'
import Food from './screens/Food'
import Train from './screens/Train'
import Progress from './screens/Progress'
import Study from './screens/Study'

const TABS = [
  ['today', 'Today', Icons.today],
  ['food', 'Food', Icons.food],
  ['train', 'Train', Icons.train],
  ['study', 'Study', Icons.study],
  ['progress', 'Progress', Icons.progress],
]

export default function App() {
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!configured)
    return (
      <div className="auth">
        <h1>Setup needed</h1>
        <p className="muted">Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see README).</p>
      </div>
    )
  if (session === undefined) return null
  if (!session) return <Auth />
  return <Main session={session} />
}

function Main({ session }) {
  const [tab, setTab] = useState(() => {
    const t = localStorage.getItem('tracker:tab') ?? 'today'
    return t === 'habits' ? 'progress' : t // Habits now lives inside Progress
  })
  const [sheet, setSheet] = useState(null) // { kind, props }
  useLiveSync(true)
  useEffect(() => localStorage.setItem('tracker:tab', tab), [tab])

  const profile = useQuery(() => supabase.from('profiles').select('*').eq('user_id', session.user.id).maybeSingle(), [session.user.id])
  useEffect(() => {
    // Make sure a profile row exists (e.g. if the user signed up before the trigger existed).
    if (!profile.loading && !profile.error && !profile.data)
      supabase.from('profiles').upsert({ user_id: session.user.id }).then(() => bump())
  }, [profile.data, profile.loading, profile.error, session.user.id])

  const open = (kind, props = {}) => setSheet({ kind, props })
  const close = () => setSheet(null)
  const p = { profile: profile.data, open }

  return (
    <div className="app">
      {tab === 'today' && <Today {...p} />}
      {tab === 'food' && <Food {...p} />}
      {tab === 'train' && <Train {...p} />}
      {tab === 'study' && <Study {...p} />}
      {tab === 'progress' && <Progress {...p} />}

      <nav className="tabs">
        <div className="brand">Track<span>er</span></div>
        {TABS.map(([k, label, Icon]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); window.scrollTo(0, 0) }}>
            <Icon />{label}
          </button>
        ))}
        <button className="account" onClick={() => open('settings')} title="Goals, account & sign out">
          <span className="avatar">{(profile.data?.display_name || session.user.email || '?')[0].toUpperCase()}</span>
          <span className="who">
            <b>{profile.data?.display_name || 'Account'}</b>
            <small>{session.user.email}</small>
          </span>
        </button>
      </nav>

      {sheet?.kind === 'food' && <FoodSheet onClose={close} {...sheet.props} />}
      {sheet?.kind === 'exercise' && <ExerciseSheet onClose={close} {...sheet.props} />}
      {sheet?.kind === 'workout' && <WorkoutSheet onClose={close} {...sheet.props} />}
      {sheet?.kind === 'cardio' && <CardioSheet onClose={close} {...sheet.props} />}
      {sheet?.kind === 'weight' && <WeightSheet onClose={close} {...sheet.props} />}
      {sheet?.kind === 'plan' && <PlanSheet onClose={close} {...sheet.props} />}
      {sheet?.kind === 'settings' && <SettingsSheet onClose={close} profile={profile.data} session={session} />}
    </div>
  )
}
