import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useQuery } from '../lib/data'
import { today, addDays, parse, short, DAYS } from '../lib/date'
import { LineChart, Bars } from '../components/ui'
import { Flame } from 'lucide-react'
import { computeStreak } from './Today'
import Habits from './Habits'

const RANGES = { '30d': 30, '90d': 90, '1y': 365 }

export default function Progress({ profile, open }) {
  const [range, setRange] = useState('90d')
  const t = today()
  const metrics = useQuery(
    () => supabase.from('body_metrics').select('*').gte('measured_on', addDays(t, -RANGES[range])).order('measured_on'),
    [range, t],
  )
  const days = useQuery(() => supabase.from('daily_summary').select('*').gte('day', addDays(t, -120)), [t])

  const weights = (metrics.data ?? []).filter((m) => m.weight_lbs != null)
  const points = weights.map((m) => ({ x: m.measured_on, y: Number(m.weight_lbs) }))
  // 7-day rolling average
  const trend = points.map((p) => {
    const win = points.filter((q) => q.x <= p.x && q.x > addDays(p.x, -7))
    return { x: p.x, y: win.reduce((a, q) => a + q.y, 0) / win.length }
  })
  const latest = points.at(-1)?.y
  const first = points[0]?.y
  const goal = profile?.goal_weight_lbs ? Number(profile.goal_weight_lbs) : null

  // This week (Mon–Sun) vs last week
  const map = Object.fromEntries((days.data ?? []).map((d) => [d.day, d]))
  const dow = (parse(t).getDay() + 6) % 7
  const monday = addDays(t, -dow)
  const week = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const stats = (ds) => {
    const rows = ds.map((d) => map[d]).filter(Boolean)
    const logged = rows.filter((r) => r.calories > 0 && r.food_complete) // only fully logged days
    return {
      avgCal: logged.length ? Math.round(logged.reduce((a, r) => a + Number(r.calories), 0) / logged.length) : 0,
      avgP: logged.length ? Math.round(logged.reduce((a, r) => a + Number(r.protein_g), 0) / logged.length) : 0,
      workouts: rows.reduce((a, r) => a + Number(r.workouts), 0),
      cardio: rows.reduce((a, r) => a + Number(r.cardio_sessions), 0),
      daysLogged: logged.length,
    }
  }
  const thisW = stats(week(monday))
  const lastW = stats(week(addDays(monday, -7)))
  const bars = week(monday).map((d) => ({ label: DAYS[parse(d).getDay()][0], value: Number(map[d]?.calories ?? 0), dim: map[d] && !map[d].food_complete }))
  const streak = computeStreak(days.data)

  return (
    <>
      <div className="topbar">
        <h1>Progress</h1>
        <button className="btn sm primary" onClick={() => open('weight')}>+ Weigh-in</button>
      </div>

      <div className="dash">
      <div className="card">
        <h2>
          <span>Weight</span>
          <span className="row" style={{ gap: 4 }}>
            {Object.keys(RANGES).map((r) => (
              <button key={r} className={`chip ${range === r ? 'on' : ''}`} style={{ border: 0 }} onClick={() => setRange(r)}>{r}</button>
            ))}
          </span>
        </h2>
        <div className="grid3" style={{ marginBottom: 10 }}>
          <div><div className="small muted">Current</div><div className="big" style={{ fontSize: 22 }}>{latest ?? '–'}</div></div>
          <div><div className="small muted">Change</div><div className="big" style={{ fontSize: 22 }}>{latest != null && first != null ? `${latest - first > 0 ? '+' : ''}${(latest - first).toFixed(1)}` : '–'}</div></div>
          <div><div className="small muted">To goal</div><div className="big" style={{ fontSize: 22 }}>{latest != null && goal ? (latest - goal).toFixed(1) : '–'}</div></div>
        </div>
        <LineChart points={points} goal={goal} trend={trend} />
        {!goal && <div className="small muted" style={{ marginTop: 8 }}>Set a goal weight in Settings (gear icon on Today).</div>}
      </div>

      <div className="card">
        <h2><span>This week</span>{streak > 0 && <span className="chip on icon-chip"><Flame size={13} /> {streak} day streak</span>}</h2>
        <Bars data={bars} target={profile?.calorie_target} />
        <div className="small muted" style={{ marginTop: 10 }}>
          Averages use {thisW.daysLogged} fully logged day{thisW.daysLogged === 1 ? '' : 's'} this week. Faded bars are days not marked complete.
        </div>
        <div className="grid2" style={{ marginTop: 12 }}>
          <Stat label="Avg calories" v={thisW.avgCal} prev={lastW.avgCal} />
          <Stat label="Avg protein" v={thisW.avgP} prev={lastW.avgP} unit="g" />
          <Stat label="Workouts" v={thisW.workouts} prev={lastW.workouts} />
          <Stat label="Cardio" v={thisW.cardio} prev={lastW.cardio} />
        </div>
      </div>

      </div>

      <Habits profile={profile} />

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Weigh-ins</h2>
        {[...(metrics.data ?? [])].reverse().slice(0, 30).map((m) => (
          <div key={m.id} className="list-item" onClick={() => open('weight', { entry: m })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title">{short(m.measured_on)} {m.source === 'muse' && <span className="chip muse">muse</span>}</div>
              <div className="meta">{[m.body_fat_pct && `${m.body_fat_pct}% bf`, m.waist_in && `${m.waist_in}" waist`].filter(Boolean).join(' · ')}</div>
            </div>
            <span className="kcal">{m.weight_lbs ?? '–'}</span>
          </div>
        ))}
        {metrics.data && !metrics.data.length && <div className="empty">No weigh-ins in this range</div>}
      </div>
    </>
  )
}

function Stat({ label, v, prev, unit = '' }) {
  const d = v - prev
  return (
    <div style={{ background: 'var(--card2)', borderRadius: 14, padding: 12 }}>
      <div className="small muted">{label}</div>
      <div className="big" style={{ fontSize: 22 }}>{v || '–'}{v ? unit : ''}</div>
      {prev ? <div className="small muted">{d >= 0 ? '▲' : '▼'} {Math.abs(d)}{unit} vs last wk</div> : <div className="small muted">&nbsp;</div>}
    </div>
  )
}
