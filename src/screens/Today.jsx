import { supabase } from '../lib/supabase'
import { useQuery, sum } from '../lib/data'
import { today, addDays, parse, DAYS } from '../lib/date'
import { Ring, MacroBar } from '../components/ui'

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
  const plan = useQuery(() => supabase.from('workout_plans').select('*, plan_days(*)').eq('active', true).limit(1).maybeSingle(), [])
  const days = useQuery(() => supabase.from('daily_summary').select('*').gte('day', addDays(t, -120)), [t])
  const weight = useQuery(() => supabase.from('body_metrics').select('weight_lbs, measured_on').not('weight_lbs', 'is', null).order('measured_on', { ascending: false }).limit(1).maybeSingle(), [])

  const eaten = sum(food.data, 'calories')
  const burned = sum(cardio.data, 'calories_burned')
  const target = profile?.calorie_target ?? 2200
  const left = target + burned - eaten
  const planned = (plan.data?.plan_days ?? []).filter((d) => d.day_of_week === dow).sort((a, b) => a.position - b.position)
  const doneIds = new Set((workouts.data ?? []).map((w) => w.plan_day_id))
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
          {streak > 0 && <span className="chip on">🔥 {streak}</span>}
          <button className="iconbtn" onClick={() => open('settings')} aria-label="Settings">⚙︎</button>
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
        {[['food', '🍽', 'Food'], ['workout', '🏋️', 'Lift'], ['cardio', '🏃', 'Cardio'], ['weight', '⚖️', 'Weigh']].map(([k, e, l]) => (
          <button key={k} className="btn" style={{ flexDirection: 'column', padding: '12px 4px', background: 'var(--card)' }} onClick={() => open(k)}>
            <span style={{ fontSize: 22 }}>{e}</span><span className="small">{l}</span>
          </button>
        ))}
      </div>

      </div>
      <div className="col">
      <div className="card">
        <h2>Today's training {plan.data && <span className="chip">{plan.data.name}</span>}</h2>
        {planned.map((d) => (
          <div key={d.id} className="list-item">
            <div className="grow">
              <div className="title">{d.title}</div>
              <div className="meta">{(d.exercises ?? []).map((e) => e.name).join(' · ') || 'No exercises'}</div>
            </div>
            {doneIds.has(d.id)
              ? <span className="chip on">Done ✓</span>
              : <button className="btn sm primary" onClick={() => open('workout', { planDay: d })}>Start</button>}
          </div>
        ))}
        {(workouts.data ?? []).filter((w) => !planned.some((d) => d.id === w.plan_day_id)).map((w) => (
          <div key={w.id} className="list-item" onClick={() => open('workout', { workout: w })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title">{w.title} {w.source === 'muse' && <span className="chip muse">muse</span>}</div>
              <div className="meta">{w.workout_sets?.length ?? 0} sets</div>
            </div>
            <span className="chip on">Done ✓</span>
          </div>
        ))}
        {(cardio.data ?? []).map((c) => (
          <div key={c.id} className="list-item" onClick={() => open('cardio', { entry: c })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title" style={{ textTransform: 'capitalize' }}>{c.activity}</div>
              <div className="meta">{[c.duration_min && `${c.duration_min} min`, c.distance_mi && `${c.distance_mi} mi`, c.steps && `${c.steps} steps`].filter(Boolean).join(' · ')}</div>
            </div>
            {c.calories_burned ? <span className="kcal" style={{ color: 'var(--cardio)' }}>-{c.calories_burned}</span> : null}
          </div>
        ))}
        {!planned.length && !workouts.data?.length && !cardio.data?.length && (
          <div className="empty">{plan.data ? 'Rest day 😌' : 'No plan yet. Set one up in Train.'}</div>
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
      </div>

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
