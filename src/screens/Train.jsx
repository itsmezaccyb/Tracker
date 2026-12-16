import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useQuery, normalizePlan } from '../lib/data'
import { ClipboardList, Dumbbell, Footprints, Plus, ArrowLeftRight } from 'lucide-react'
import { today, addDays, parse, pretty, DAYS } from '../lib/date'

export default function Train({ open }) {
  const [tab, setTab] = useState('plan')
  return (
    <>
      <div className="topbar">
        <h1>Train</h1>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm" style={{ background: 'var(--card)' }} onClick={() => open('cardio')}>+ Cardio</button>
          <button className="btn sm primary" onClick={() => open('exercise')}>+ Exercise</button>
        </div>
      </div>
      <div className="seg">
        <button className={tab === 'plan' ? 'on' : ''} onClick={() => setTab('plan')}>Plan</button>
        <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>History</button>
        <button className={tab === 'prs' ? 'on' : ''} onClick={() => setTab('prs')}>Bests</button>
      </div>
      {tab === 'plan' && <Plan open={open} />}
      {tab === 'history' && <History open={open} />}
      {tab === 'prs' && <Bests />}
    </>
  )
}

function Plan({ open }) {
  const plan = useQuery(() => supabase.from('workout_plans').select('*, plan_days(*)').eq('active', true).limit(1).maybeSingle()
    .then((r) => ({ ...r, data: normalizePlan(r.data) })), [])
  const dow = parse(today()).getDay()
  if (plan.loading) return null
  if (!plan.data)
    return (
      <div className="card" style={{ textAlign: 'center', padding: 28 }}>
        <ClipboardList size={40} color="var(--accent)" />
        <p className="muted">No active plan. Build one here, or ask Muse to write one into <code>workout_plans</code> / <code>plan_days</code>.</p>
        <button className="btn primary" onClick={() => open('plan', {})}>Create plan</button>
      </div>
    )
  const days = [...(plan.data.plan_days ?? [])].sort((a, b) => (a.day_of_week ?? 9) - (b.day_of_week ?? 9) || a.position - b.position)
  return (
    <>
      <div className="row between" style={{ margin: '0 2px 12px' }}>
        <div>
          <div className="big" style={{ fontSize: 22 }}>{plan.data.name}</div>
          {plan.data.description && <div className="small muted">{plan.data.description}</div>}
        </div>
        <button className="btn sm" onClick={() => open('plan', { plan: plan.data, days })}>Edit</button>
      </div>
      <div className="cardgrid">
      {days.map((d) => (
        <div key={d.id} className="card" style={d.day_of_week === dow ? { outline: '2px solid var(--accent)' } : null}>
          <h2>
            <span>{d.day_of_week == null ? `Day ${days.indexOf(d) + 1}` : DAYS[d.day_of_week]} · <span style={{ color: 'var(--text)' }}>{d.title}</span></span>
            <button className="btn sm" onClick={() => open('workout', { planDay: d })} title="Log the whole day at once">Log all</button>
          </h2>
          {(d.exercises ?? []).map((e, i) => (
            <div key={i} className="list-item" style={{ cursor: 'pointer', padding: '9px 0' }} onClick={() => open('exercise', { name: e.name, planDay: d })}>
              <div className="grow">
                <div className="title" style={{ fontSize: 15 }}>{e.name}</div>
                <div className="meta">
                  {e.sets ?? 3}×{e.reps ?? 10}{e.weight_lbs ? ` @ ${e.weight_lbs}` : ''}
                  {e.alternates?.length ? <> · <span className="icon-title" style={{ display: 'inline-flex', gap: 3 }}><ArrowLeftRight size={11} /> {e.alternates.join(', ')}</span></> : null}
                  {e.notes ? ` · ${e.notes}` : ''}
                </div>
              </div>
              <Plus size={18} color="var(--accent)" />
            </div>
          ))}
        </div>
      ))}
      </div>
    </>
  )
}

function History({ open }) {
  const from = addDays(today(), -60)
  const workouts = useQuery(() => supabase.from('workouts').select('*, workout_sets(*)').gte('performed_on', from).order('performed_on', { ascending: false }), [])
  const cardio = useQuery(() => supabase.from('cardio').select('*').gte('performed_on', from).order('performed_on', { ascending: false }), [])
  const items = [
    ...(workouts.data ?? []).map((w) => ({ kind: 'w', date: w.performed_on, w })),
    ...(cardio.data ?? []).map((c) => ({ kind: 'c', date: c.performed_on, c })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  const byDate = items.reduce((acc, it) => ((acc[it.date] ??= []).push(it), acc), {})

  if (workouts.loading || cardio.loading) return null
  if (!items.length) return <div className="card empty">No sessions in the last 60 days</div>
  return <div className="cardgrid">{Object.entries(byDate).map(([date, its]) => (
    <div className="card" key={date}>
      <h2>{pretty(date)}</h2>
      {its.map((it) =>
        it.kind === 'w' ? (
          <div key={it.w.id} className="list-item" onClick={() => open('workout', { workout: it.w })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title icon-title"><Dumbbell size={16} color="var(--accent)" /> {it.w.title} {it.w.source === 'muse' && <span className="chip muse">muse</span>}</div>
              <div className="meta">{summarize(it.w.workout_sets)}</div>
            </div>
            <span className="small muted">{it.w.duration_min ? `${it.w.duration_min}m` : ''}</span>
          </div>
        ) : (
          <div key={it.c.id} className="list-item" onClick={() => open('cardio', { entry: it.c })} style={{ cursor: 'pointer' }}>
            <div className="grow">
              <div className="title icon-title" style={{ textTransform: 'capitalize' }}><Footprints size={16} color="var(--cardio)" /> {it.c.activity} {it.c.source === 'muse' && <span className="chip muse">muse</span>}</div>
              <div className="meta">{[it.c.duration_min && `${it.c.duration_min} min`, it.c.distance_mi && `${it.c.distance_mi} mi`, it.c.steps && `${it.c.steps} steps`].filter(Boolean).join(' · ')}</div>
            </div>
            {it.c.calories_burned ? <span className="kcal" style={{ color: 'var(--cardio)' }}>-{it.c.calories_burned}</span> : null}
          </div>
        ),
      )}
    </div>
  ))}</div>
}

function summarize(sets = []) {
  const by = {}
  sets.forEach((s) => (by[s.exercise] = (by[s.exercise] ?? 0) + 1))
  const vol = sets.reduce((a, s) => a + (s.reps ?? 0) * (s.weight_lbs ?? 0), 0)
  return `${Object.entries(by).map(([e, n]) => `${e} ×${n}`).join(' · ')}${vol ? ` · ${Math.round(vol).toLocaleString()} lbs vol` : ''}`
}

function Bests() {
  const sets = useQuery(() => supabase.from('workout_sets').select('exercise, reps, weight_lbs, workouts(performed_on)').not('weight_lbs', 'is', null).limit(5000), [])
  if (sets.loading) return null
  const best = {}
  for (const s of sets.data ?? []) {
    const e1rm = s.weight_lbs * (1 + (s.reps ?? 1) / 30) // Epley estimate
    const cur = best[s.exercise]
    if (!cur || e1rm > cur.e1rm) best[s.exercise] = { ...s, e1rm }
  }
  const rows = Object.entries(best).sort((a, b) => b[1].e1rm - a[1].e1rm)
  if (!rows.length) return <div className="card empty">Log some weighted sets to see your bests</div>
  return (
    <div className="card">
      <h2><span>Exercise</span><span>Best set · est. 1RM</span></h2>
      {rows.map(([name, s]) => (
        <div key={name} className="list-item">
          <div className="grow">
            <div className="title">{name}</div>
            <div className="meta">{s.workouts?.performed_on ? pretty(s.workouts.performed_on) : ''}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="kcal">{s.weight_lbs} × {s.reps}</div>
            <div className="small muted">{Math.round(s.e1rm)} lbs</div>
          </div>
        </div>
      ))}
    </div>
  )
}
