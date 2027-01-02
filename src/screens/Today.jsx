import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useQuery, sum, normalizePlan } from '../lib/data'
import { today, addDays, parse, DAYS } from '../lib/date'
import { Flame, Settings, Utensils, Dumbbell, Footprints, Scale, Check, Plus } from 'lucide-react'

const norm = (s) => (s ?? '').toLowerCase().trim()
import { Ring, MacroBar } from '../components/ui'
import { DayComplete } from './Food'

export function computeStreak(days) {
  const active = new Set((days ?? []).filter((d) => d.calories > 0 || d.workouts > 0 || d.cardio_sessions > 0).map((d) => d.day))
  let d = active.has(today()) ? today() : addDays(today(), -1)
  let n = 0
  while (active.has(d)) { n++; d = addDays(d, -1) }
  return n
}

export default function Today({ profile, open }) {
  const t = today()
  const dow = parse(t).getDay()
  const food = useQuery(() => supabase.from('food_logs').select('*').eq('logged_on', t).order('created_at'), [t])
  const cardio = useQuery(() => supabase.from('cardio').select('*').eq('performed_on', t), [t])
  const workouts = useQuery(() => supabase.from('workouts').select('*, workout_sets(*)').eq('performed_on', t), [t])
  const plan = useQuery(() => supabase.from('workout_plans').select('*, plan_days(*)').eq('active', true).limit(1).maybeSingle()
    .then((r) => ({ ...r, data: normalizePlan(r.data) })), [])
  const lastPlanned = useQuery(() => supabase.from('workouts').select('plan_day_id, performed_on').not('plan_day_id', 'is', null)
    .lt('performed_on', t).order('performed_on', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(), [t])
  const [pick, setPick] = useState(null)
  const days = useQuery(() => supabase.from('daily_summary').select('*').gte('day', addDays(t, -120)), [t])
  const steps = useQuery(() => supabase.from('daily_activity').select('day, steps, updated_at').not('steps', 'is', null).order('day', { ascending: false }).limit(1).maybeSingle(), [])
  const weight = useQuery(() => supabase.from('body_metrics').select('weight_lbs, measured_on').not('weight_lbs', 'is', null).order('measured_on', { ascending: false }).limit(1).maybeSingle(), [])

  const eaten = sum(food.data, 'calories')
  const burned = sum(cardio.data, 'calories_burned')
  const target = profile?.calorie_target ?? 2200
  const left = target + burned - eaten
  // Which plan day is today: one scheduled for this weekday; otherwise (unscheduled
  // rotation plans) the day already started today, else the one after the last done.
  const allDays = [...(plan.data?.plan_days ?? [])].sort((a, b) => a.position - b.position)
  const scheduled = allDays.filter((d) => d.day_of_week === dow)
  const rotation = allDays.filter((d) => d.day_of_week == null)
  let auto = scheduled
  if (!auto.length && rotation.length) {
    const started = (workouts.data ?? []).map((w) => rotation.find((d) => d.id === w.plan_day_id)).find(Boolean)
    const i = rotation.findIndex((d) => d.id === lastPlanned.data?.plan_day_id)
    auto = [started ?? rotation[(i + 1) % rotation.length]]
  }
  const planned = pick ? [allDays.find((d) => d.id === pick)].filter(Boolean) : auto
  // exercise name → "185×8, 185×8" for everything logged today
  const doneEx = new Map()
  const exWorkout = new Map()
  for (const w of workouts.data ?? []) {
    for (const st of [...(w.workout_sets ?? [])].sort((a, b) => a.set_number - b.set_number)) {
      const k = norm(st.exercise)
      doneEx.set(k, (doneEx.has(k) ? doneEx.get(k) + ', ' : '') + `${st.weight_lbs ?? 'BW'}×${st.reps ?? '–'}`)
      if (!exWorkout.has(k)) exWorkout.set(k, [st.exercise, w])
    }
  }
  const plannedNames = new Set(planned.flatMap((d) => (d.exercises ?? []).map((e) => norm(e.name))))
  const extra = [...exWorkout.entries()].filter(([k]) => !plannedNames.has(k)).map(([k, [ex, w]]) => [ex, doneEx.get(k), w])
  const streak = computeStreak(days.data)
  const hello = profile?.display_name ? `Hey ${profile.display_name}` : DAYS[dow]

  return (
    <>
      <div className="topbar">
        <div>
          <div className="sub">{parse(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1>{hello}</h1>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {streak > 0 && <span className="chip on icon-chip"><Flame size={13} /> {streak}</span>}
          <button className="iconbtn" onClick={() => open('settings')} aria-label="Settings"><Settings size={20} /></button>
        </div>
      </div>

      <div className="dash">
      <div className="col">
      <div className="card" onClick={() => open('food')} style={{ cursor: 'pointer' }}>
        <div className="row" style={{ gap: 18 }}>
          <Ring value={eaten} max={target + burned} size={150} stroke={16}>
            <div className="big">{Math.abs(left)}</div>
            <div className="small muted">{left >= 0 ? 'left' : 'over'}</div>
          </Ring>
          <div className="stack" style={{ flex: 1 }}>
            <div><div className="small muted">Eaten</div><div className="kcal" style={{ fontSize: 20 }}>{eaten}</div></div>
            <div><div className="small muted">Burned</div><div className="kcal" style={{ fontSize: 20, color: 'var(--cardio)' }}>{burned}</div></div>
            <div><div className="small muted">Target</div><div className="kcal" style={{ fontSize: 20 }}>{target}</div></div>
          </div>
        </div>
        <div className="stack" style={{ marginTop: 16 }}>
          <MacroBar label="Protein" value={sum(food.data, 'protein_g')} target={profile?.protein_target} color="var(--protein)" />
          <MacroBar label="Carbs" value={sum(food.data, 'carbs_g')} target={profile?.carbs_target} color="var(--carbs)" />
          <MacroBar label="Fat" value={sum(food.data, 'fat_g')} target={profile?.fat_target} color="var(--fat)" />
        </div>
      </div>

      <div className="grid4" style={{ marginBottom: 12 }}>
        {[['food', Utensils, 'Food'], ['exercise', Dumbbell, 'Lift'], ['cardio', Footprints, 'Cardio'], ['weight', Scale, 'Weigh']].map(([k, Ico, l]) => (
          <button key={k} className="btn" style={{ flexDirection: 'column', padding: '12px 4px', background: 'var(--card)' }} onClick={() => open(k)}>
            <Ico size={22} strokeWidth={2.2} color="var(--accent)" /><span className="small">{l}</span>
          </button>
        ))}
      </div>

      </div>
      <div className="col">
      <div className="card">
        <h2>Today's training {plan.data && <span className="chip">{plan.data.name}</span>}</h2>
        {allDays.length > 1 && (
          <div className="chips" style={{ marginBottom: 12 }}>
            {allDays.map((d) => (
              <button key={d.id} className={`chip-btn ${planned[0]?.id === d.id ? 'on' : ''}`} onClick={() => setPick(d.id)}>{d.title}</button>
            ))}
          </div>
        )}
        {planned.map((d) => (
          <div key={d.id} style={{ marginBottom: 6 }}>
            <div className="row between" style={{ marginBottom: 2 }}>
              <div className="title" style={{ fontSize: 18, fontWeight: 800 }}>{d.title}</div>
              <span className="small muted">{(d.exercises ?? []).filter((e) => doneEx.has(norm(e.name))).length}/{(d.exercises ?? []).length} done</span>
            </div>
            {(d.exercises ?? []).map((e, i) => {
              const done = doneEx.get(norm(e.name))
              return (
                <div key={i} className="list-item" style={{ cursor: 'pointer' }} onClick={() => open('exercise', { name: e.name, planDay: d })}>
                  <span className={`check ${done ? 'on' : ''}`}>{done && <Check size={14} strokeWidth={3} />}</span>
                  <div className="grow">
                    <div className="title">{e.name}</div>
                    <div className="meta">{done ? done : `${e.sets ?? 3}×${e.reps ?? 10}${e.weight_lbs ? ` @ ${e.weight_lbs}` : ''}`}</div>
                  </div>
                  {done ? null : <Plus size={18} color="var(--accent)" />}
                </div>
              )
            })}
          </div>
        ))}
        {extra.length > 0 && (
          <div className="label-sm" style={{ marginTop: 8 }}>{planned.length ? 'Also logged' : 'Logged today'}</div>
        )}
        {extra.map(([ex, summary, w]) => (
          <div key={ex} className="list-item" onClick={() => open('exercise', { name: ex })} style={{ cursor: 'pointer' }}>
            <span className="check on"><Check size={14} strokeWidth={3} /></span>
            <div className="grow">
              <div className="title">{ex} {w.source === 'muse' && <span className="chip muse">muse</span>}</div>
              <div className="meta">{summary}</div>
            </div>
            <Plus size={18} color="var(--accent)" />
          </div>
        ))}
        <button className="btn block icon-title" style={{ marginTop: 10, justifyContent: 'center' }} onClick={() => open('exercise', { planDay: planned[0] })}>
          <Plus size={18} /> Add exercise
        </button>
        {(cardio.data ?? []).map((c) => (
          <div key={c.id} className="list-item" onClick={() => open('cardio', { entry: c })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title" style={{ textTransform: 'capitalize' }}>{c.activity}</div>
              <div className="meta">{[c.duration_min && `${c.duration_min} min`, c.distance_mi && `${c.distance_mi} mi`, c.steps && `${c.steps} steps`].filter(Boolean).join(' · ')}</div>
            </div>
            {c.calories_burned ? <span className="kcal" style={{ color: 'var(--cardio)' }}>-{c.calories_burned}</span> : null}
          </div>
        ))}
        {!planned.length && !extra.length && !cardio.data?.length && (
          <div className="empty">{plan.data ? 'Rest day. Add an exercise anyway if you train.' : 'No plan yet. Add exercises as you go, or set up a plan in Train.'}</div>
        )}
      </div>

      <div className="card">
        <h2><span>Today's food</span><button className="btn sm" onClick={() => open('food')}>+ Add</button></h2>
        {(food.data ?? []).map((x) => (
          <div key={x.id} className="list-item" onClick={() => open('food', { entry: x })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title">{x.name} {x.source === 'muse' && <span className="chip muse">muse</span>}</div>
              <div className="meta" style={{ textTransform: 'capitalize' }}>{x.meal} · {Math.round(x.protein_g)}P {Math.round(x.carbs_g)}C {Math.round(x.fat_g)}F</div>
            </div>
            <span className="kcal">{x.calories}</span>
          </div>
        ))}
        {food.data && !food.data.length && <div className="empty">Nothing logged yet</div>}
        {food.data?.length > 0 && <DayComplete date={t} />}
      </div>

      {steps.data && <StepsCard row={steps.data} goal={profile?.steps_target || 10000} t={t} />}

      {weight.data && (
        <div className="card row between" onClick={() => open('weight')} style={{ cursor: 'pointer' }}>
          <div><div className="small muted">Last weigh-in</div><div className="big">{weight.data.weight_lbs} <span className="small muted">lbs</span></div></div>
          {profile?.goal_weight_lbs && (
            <div style={{ textAlign: 'right' }}>
              <div className="small muted">To goal</div>
              <div className="big">{(weight.data.weight_lbs - profile.goal_weight_lbs).toFixed(1)}</div>
            </div>
          )}
        </div>
      )}
      </div>
      </div>
    </>
  )
}

function StepsCard({ row, goal, t }) {
  const when = row.day === t ? 'Today' : row.day === addDays(t, -1) ? 'Yesterday' : parse(row.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  const pct = Math.min(100, Math.round((row.steps / goal) * 100))
  const synced = new Date(row.updated_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return (
    <div className="card">
      <div className="row between">
        <div className="row" style={{ gap: 10 }}>
          <Footprints size={20} color="var(--cardio)" />
          <div><div className="small muted">Steps · {when}</div><div className="big">{row.steps.toLocaleString()} <span className="small muted">/ {goal.toLocaleString()}</span></div></div>
        </div>
        <div className="small muted" style={{ textAlign: 'right' }}>{pct}%<br />synced {synced}</div>
      </div>
      <div style={{ height: 8, borderRadius: 4, background: 'var(--card2)', marginTop: 10, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--cardio)' }} />
      </div>
    </div>
  )
}
