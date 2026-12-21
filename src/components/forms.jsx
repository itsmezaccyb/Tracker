import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { save, useQuery, parseExercise, formatExercise } from '../lib/data'
import { today } from '../lib/date'
import { X } from 'lucide-react'
import { Sheet, Field, Num } from './ui'

const n = (v) => (v === '' || v == null ? null : Number(v))
const guessMeal = () => {
  const h = new Date().getHours()
  return h < 10.5 ? 'breakfast' : h < 15 ? 'lunch' : h < 20.5 ? 'dinner' : 'snack'
}

// ───────────────────────── Food ─────────────────────────
export function FoodSheet({ onClose, date = today(), entry }) {
  const editing = Boolean(entry)
  const [mode, setMode] = useState(editing ? 'quick' : 'saved')
  const [f, setF] = useState(entry ?? { name: '', calories: '', protein_g: '', carbs_g: '', fat_g: '', meal: guessMeal(), servings: 1 })
  const [keep, setKeep] = useState(false)
  const [q, setQ] = useState('')
  const foods = useQuery(() => supabase.from('foods').select('*').order('name'), [])
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))

  const submit = async () => {
    if (!f.name) return alert('Give it a name')
    const row = {
      name: f.name, meal: f.meal, servings: n(f.servings) ?? 1, calories: Math.round(n(f.calories) ?? 0),
      protein_g: n(f.protein_g) ?? 0, carbs_g: n(f.carbs_g) ?? 0, fat_g: n(f.fat_g) ?? 0, notes: f.notes || null,
    }
    if (editing) await save(supabase.from('food_logs').update(row).eq('id', entry.id))
    else {
      if (keep) await save(supabase.from('foods').insert({ name: row.name, calories: row.calories, protein_g: row.protein_g, carbs_g: row.carbs_g, fat_g: row.fat_g }))
      await save(supabase.from('food_logs').insert({ ...row, logged_on: date }))
    }
    onClose()
  }

  const logSaved = async (food, servings = 1) => {
    await save(supabase.from('food_logs').insert({
      logged_on: date, meal: f.meal, name: food.name, food_id: food.id, servings,
      calories: Math.round(food.calories * servings), protein_g: +(food.protein_g * servings).toFixed(1),
      carbs_g: +(food.carbs_g * servings).toFixed(1), fat_g: +(food.fat_g * servings).toFixed(1),
    }))
    onClose()
  }

  const meals = ['breakfast', 'lunch', 'dinner', 'snack']
  const list = (foods.data ?? []).filter((x) => x.name.toLowerCase().includes(q.toLowerCase()))

  return (
    <Sheet title={editing ? 'Edit food' : 'Add food'} onClose={onClose}>
      <div className="stack">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {meals.map((m) => (
            <button key={m} className={`chip ${f.meal === m ? 'on' : ''}`} style={{ border: 0, padding: '6px 12px', fontSize: 13 }} onClick={() => set('meal')(m)}>
              {m}
            </button>
          ))}
        </div>
        {!editing && (
          <div className="seg" style={{ marginBottom: 0 }}>
            <button className={mode === 'saved' ? 'on' : ''} onClick={() => setMode('saved')}>Saved foods</button>
            <button className={mode === 'quick' ? 'on' : ''} onClick={() => setMode('quick')}>Quick add</button>
          </div>
        )}

        {mode === 'saved' ? (
          <>
            <input placeholder="Search saved foods…" value={q} onChange={(e) => setQ(e.target.value)} />
            <div>
              {list.map((food) => (
                <div key={food.id} className="list-item">
                  <div className="grow" onClick={() => logSaved(food)} style={{ cursor: 'pointer' }}>
                    <div className="title">{food.name}</div>
                    <div className="meta">{food.serving ? `${food.serving} · ` : ''}{Math.round(food.protein_g)}P {Math.round(food.carbs_g)}C {Math.round(food.fat_g)}F</div>
                  </div>
                  <span className="kcal">{food.calories}</span>
                  <button className="btn sm" onClick={() => logSaved(food, 0.5)}>½</button>
                  <button className="btn sm primary" onClick={() => logSaved(food)}>+</button>
                </div>
              ))}
              {foods.data && !list.length && (
                <div className="empty">{foods.data.length ? 'No match' : 'No saved foods yet. Use Quick add and tick "Save to my foods".'}</div>
              )}
            </div>
          </>
        ) : (
          <>
            <Field label="Name"><input value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Chicken burrito bowl" /></Field>
            <div className="grid2">
              <Field label="Calories"><Num value={f.calories} onChange={set('calories')} placeholder="0" /></Field>
              <Field label="Servings"><Num value={f.servings} onChange={set('servings')} /></Field>
            </div>
            <div className="grid3">
              <Field label="Protein g"><Num value={f.protein_g} onChange={set('protein_g')} placeholder="0" /></Field>
              <Field label="Carbs g"><Num value={f.carbs_g} onChange={set('carbs_g')} placeholder="0" /></Field>
              <Field label="Fat g"><Num value={f.fat_g} onChange={set('fat_g')} placeholder="0" /></Field>
            </div>
            {!editing && (
              <label className="row" style={{ gap: 8, color: 'var(--text)' }}>
                <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} style={{ width: 20, height: 20 }} />
                Save to my foods
              </label>
            )}
            <button className="btn primary block" onClick={submit}>{editing ? 'Save' : 'Add'}</button>
            {editing && (
              <button className="btn danger block" onClick={async () => { await save(supabase.from('food_logs').delete().eq('id', entry.id)); onClose() }}>
                Delete entry
              </button>
            )}
          </>
        )}
      </div>
    </Sheet>
  )
}

// ───────────────────────── Workout ─────────────────────────
// planDay (optional) pre-fills exercises; workout (optional) = edit existing.
export function WorkoutSheet({ onClose, planDay, workout }) {
  const fromPlan = () =>
    (planDay?.exercises ?? []).map((e) => ({
      name: e.name,
      sets: Array.from({ length: Number(e.sets) || 3 }, () => ({ reps: String(e.reps ?? '').split(/[-–]/).pop(), weight: e.weight_lbs ?? '' })),
    }))
  const fromWorkout = () => {
    const by = {}
    ;(workout.workout_sets ?? []).sort((a, b) => a.set_number - b.set_number).forEach((s) => {
      ;(by[s.exercise] ??= []).push({ reps: s.reps ?? '', weight: s.weight_lbs ?? '' })
    })
    return Object.entries(by).map(([name, sets]) => ({ name, sets }))
  }
  const [title, setTitle] = useState(workout?.title ?? planDay?.title ?? 'Workout')
  const [date, setDate] = useState(workout?.performed_on ?? today())
  const [duration, setDuration] = useState(workout?.duration_min ?? '')
  const [notes, setNotes] = useState(workout?.notes ?? '')
  const [ex, setEx] = useState(workout ? fromWorkout() : planDay ? fromPlan() : [{ name: '', sets: [{ reps: '', weight: '' }] }])

  const upd = (i, fn) => setEx((xs) => xs.map((x, j) => (j === i ? fn(structuredClone(x)) : x)))

  const submit = async () => {
    const head = { title, performed_on: date, duration_min: n(duration), notes: notes || null, plan_day_id: workout?.plan_day_id ?? planDay?.id ?? null }
    let id = workout?.id
    if (id) {
      await save(supabase.from('workouts').update(head).eq('id', id))
      await save(supabase.from('workout_sets').delete().eq('workout_id', id))
    } else {
      const [w] = await save(supabase.from('workouts').insert(head).select())
      id = w.id
    }
    const sets = ex.filter((e) => e.name.trim()).flatMap((e) =>
      e.sets.filter((s) => s.reps !== '' || s.weight !== '').map((s, k) => ({
        workout_id: id, exercise: e.name.trim(), set_number: k + 1, reps: n(s.reps), weight_lbs: n(s.weight),
      })))
    if (sets.length) await save(supabase.from('workout_sets').insert(sets))
    onClose()
  }

  return (
    <Sheet title={workout ? 'Edit workout' : 'Log workout'} onClose={onClose}>
      <div className="stack">
        <div className="grid2">
          <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {ex.map((e, i) => (
          <div key={i} className="card" style={{ background: 'var(--card2)', marginBottom: 0 }}>
            <div className="row">
              <input value={e.name} placeholder="Exercise" onChange={(v) => upd(i, (x) => ((x.name = v.target.value), x))} style={{ fontWeight: 700, background: 'var(--card)' }} />
              <button className="iconbtn" onClick={() => setEx((xs) => xs.filter((_, j) => j !== i))} aria-label="Remove exercise"><X size={18} /></button>
            </div>
            <div className="setrow small muted" style={{ marginTop: 10 }}><span className="n">Set</span><span>Lbs</span><span>Reps</span><span /></div>
            {e.sets.map((s, k) => (
              <div key={k} className="setrow">
                <span className="n">{k + 1}</span>
                <Num value={s.weight} onChange={(v) => upd(i, (x) => ((x.sets[k].weight = v), x))} placeholder="lbs" style={{ background: 'var(--card)' }} />
                <Num value={s.reps} onChange={(v) => upd(i, (x) => ((x.sets[k].reps = v), x))} placeholder="reps" style={{ background: 'var(--card)' }} />
                <button className="btn ghost sm" onClick={() => upd(i, (x) => (x.sets.splice(k, 1), x))}>–</button>
              </div>
            ))}
            <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => upd(i, (x) => (x.sets.push({ ...(x.sets.at(-1) ?? { reps: '', weight: '' }) }), x))}>
              + Add set
            </button>
          </div>
        ))}
        <button className="btn block" onClick={() => setEx((xs) => [...xs, { name: '', sets: [{ reps: '', weight: '' }] }])}>+ Add exercise</button>
        <div className="grid2">
          <Field label="Duration (min)"><Num value={duration} onChange={setDuration} /></Field>
          <Field label="Notes"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div>
        <button className="btn primary block" onClick={submit}>Save workout</button>
        {workout && (
          <button className="btn danger block" onClick={async () => { await save(supabase.from('workouts').delete().eq('id', workout.id)); onClose() }}>
            Delete workout
          </button>
        )}
      </div>
    </Sheet>
  )
}

// ───────────────────────── Cardio ─────────────────────────
export function CardioSheet({ onClose, entry }) {
  const [f, setF] = useState(entry ?? { activity: 'run', performed_on: today(), duration_min: '', distance_mi: '', calories_burned: '', steps: '', avg_hr: '' })
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    const row = {
      activity: f.activity, performed_on: f.performed_on, duration_min: n(f.duration_min), distance_mi: n(f.distance_mi),
      calories_burned: n(f.calories_burned), steps: n(f.steps), avg_hr: n(f.avg_hr), notes: f.notes || null,
    }
    if (entry) await save(supabase.from('cardio').update(row).eq('id', entry.id))
    else await save(supabase.from('cardio').insert(row))
    onClose()
  }
  return (
    <Sheet title={entry ? 'Edit cardio' : 'Log cardio'} onClose={onClose}>
      <div className="stack">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {['run', 'walk', 'bike', 'row', 'swim', 'other'].map((a) => (
            <button key={a} className={`chip ${f.activity === a ? 'on' : ''}`} style={{ border: 0, padding: '6px 12px', fontSize: 13 }} onClick={() => set('activity')(a)}>{a}</button>
          ))}
        </div>
        <div className="grid2">
          <Field label="Date"><input type="date" value={f.performed_on} onChange={(e) => set('performed_on')(e.target.value)} /></Field>
          <Field label="Minutes"><Num value={f.duration_min} onChange={set('duration_min')} /></Field>
          <Field label="Miles"><Num value={f.distance_mi} onChange={set('distance_mi')} /></Field>
          <Field label="Calories burned"><Num value={f.calories_burned} onChange={set('calories_burned')} /></Field>
          <Field label="Steps"><Num value={f.steps} onChange={set('steps')} /></Field>
          <Field label="Avg HR"><Num value={f.avg_hr} onChange={set('avg_hr')} /></Field>
        </div>
        <button className="btn primary block" onClick={submit}>Save</button>
        {entry && <button className="btn danger block" onClick={async () => { await save(supabase.from('cardio').delete().eq('id', entry.id)); onClose() }}>Delete</button>}
      </div>
    </Sheet>
  )
}

// ───────────────────────── Weigh-in ─────────────────────────
export function WeightSheet({ onClose, entry }) {
  const [f, setF] = useState(entry ?? { measured_on: today(), weight_lbs: '', body_fat_pct: '', waist_in: '' })
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    const row = { measured_on: f.measured_on, weight_lbs: n(f.weight_lbs), body_fat_pct: n(f.body_fat_pct), waist_in: n(f.waist_in), notes: f.notes || null }
    if (entry) await save(supabase.from('body_metrics').update(row).eq('id', entry.id))
    else await save(supabase.from('body_metrics').insert(row))
    onClose()
  }
  return (
    <Sheet title={entry ? 'Edit weigh-in' : 'Weigh-in'} onClose={onClose}>
      <div className="stack">
        <Field label="Weight (lbs)"><Num value={f.weight_lbs} onChange={set('weight_lbs')} autoFocus style={{ fontSize: 28, fontWeight: 800 }} /></Field>
        <div className="grid3">
          <Field label="Date"><input type="date" value={f.measured_on} onChange={(e) => set('measured_on')(e.target.value)} /></Field>
          <Field label="Body fat %"><Num value={f.body_fat_pct} onChange={set('body_fat_pct')} /></Field>
          <Field label="Waist in"><Num value={f.waist_in} onChange={set('waist_in')} /></Field>
        </div>
        <button className="btn primary block" onClick={submit}>Save</button>
        {entry && <button className="btn danger block" onClick={async () => { await save(supabase.from('body_metrics').delete().eq('id', entry.id)); onClose() }}>Delete</button>}
      </div>
    </Sheet>
  )
}

// ───────────────────────── Settings / goals ─────────────────────────
export function SettingsSheet({ onClose, profile, session }) {
  const [f, setF] = useState(profile ?? {})
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    const row = {
      user_id: session.user.id, display_name: f.display_name || null, calorie_target: n(f.calorie_target), protein_target: n(f.protein_target),
      carbs_target: n(f.carbs_target), fat_target: n(f.fat_target), goal_weight_lbs: n(f.goal_weight_lbs), steps_target: n(f.steps_target), updated_at: new Date().toISOString(),
    }
    await save(supabase.from('profiles').upsert(row))
    onClose()
  }
  return (
    <Sheet title="Goals & settings" onClose={onClose}>
      <div className="stack">
        <Field label="Name"><input value={f.display_name ?? ''} onChange={(e) => set('display_name')(e.target.value)} /></Field>
        <div className="grid2">
          <Field label="Calories / day"><Num value={f.calorie_target} onChange={set('calorie_target')} /></Field>
          <Field label="Goal weight (lbs)"><Num value={f.goal_weight_lbs} onChange={set('goal_weight_lbs')} /></Field>
          <Field label="Steps / day"><Num value={f.steps_target} onChange={set('steps_target')} /></Field>
        </div>
        <div className="grid3">
          <Field label="Protein g"><Num value={f.protein_target} onChange={set('protein_target')} /></Field>
          <Field label="Carbs g"><Num value={f.carbs_target} onChange={set('carbs_target')} /></Field>
          <Field label="Fat g"><Num value={f.fat_target} onChange={set('fat_target')} /></Field>
        </div>
        <button className="btn primary block" onClick={submit}>Save goals</button>
        <div className="card" style={{ background: 'var(--card2)' }}>
          <h2>Muse</h2>
          <div className="small muted">Your user ID (set it as OWNER_USER_ID on the muse edge function):</div>
          <div className="row" style={{ marginTop: 8 }}>
            <code style={{ fontSize: 12, wordBreak: 'break-all', flex: 1 }}>{session.user.id}</code>
            <button className="btn sm" onClick={() => navigator.clipboard?.writeText(session.user.id)}>Copy</button>
          </div>
        </div>
        <PasswordCard email={session.user.email} />
        <div className="small muted" style={{ textAlign: 'center' }}>Signed in as {session.user.email}</div>
        <button className="btn danger block" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </Sheet>
  )
}

function PasswordCard({ email }) {
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setMsg('Use at least 8 characters.')
    const { error } = await supabase.auth.updateUser({ password: pw })
    setMsg(error ? error.message : 'Password saved. Sign in anywhere with your email + this password.')
    if (!error) setPw('')
  }
  return (
    <form className="card" style={{ background: 'var(--card2)' }} onSubmit={submit}>
      <h2>Password</h2>
      <div className="small muted" style={{ marginBottom: 8 }}>Set one so you can sign in without waiting for an email code.</div>
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <div className="row">
        <input type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} style={{ background: 'var(--card)' }} />
        <button className="btn primary sm">Save</button>
      </div>
      {msg && <div className="small" style={{ marginTop: 8 }}>{msg}</div>}
    </form>
  )
}

// ───────────────────────── Plan editor ─────────────────────────
export function PlanSheet({ onClose, plan, days }) {
  const [name, setName] = useState(plan?.name ?? 'My plan')
  const [rows, setRows] = useState(
    (days ?? []).map((d) => ({ ...d, text: (d.exercises ?? []).map(formatExercise).join('\n') })),
  )
  const upd = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)))

  const submit = async () => {
    let planId = plan?.id
    if (planId) await save(supabase.from('workout_plans').update({ name }).eq('id', planId))
    else {
      await save(supabase.from('workout_plans').update({ active: false }).eq('active', true))
      const [p] = await save(supabase.from('workout_plans').insert({ name, active: true }).select())
      planId = p.id
    }
    const keepIds = rows.filter((r) => r.id).map((r) => r.id)
    const removed = (days ?? []).filter((d) => !keepIds.includes(d.id)).map((d) => d.id)
    if (removed.length) await save(supabase.from('plan_days').delete().in('id', removed))
    for (const [i, r] of rows.entries()) {
      const row = {
        plan_id: planId, title: r.title || 'Day', position: i,
        day_of_week: r.day_of_week === '' || r.day_of_week == null ? null : Number(r.day_of_week),
        exercises: r.text.split('\n').filter((l) => l.trim()).map(parseExercise),
      }
      if (r.id) await save(supabase.from('plan_days').update(row).eq('id', r.id))
      else await save(supabase.from('plan_days').insert(row))
    }
    onClose()
  }

  return (
    <Sheet title={plan ? 'Edit plan' : 'New plan'} onClose={onClose}>
      <div className="stack">
        <Field label="Plan name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="small muted">One exercise per line, like <b>Bench Press 4x6-8 @185</b>. Add swaps with <b>| alt: Dumbbell Bench Press, Machine Chest Press</b> (optional; similar exercises are suggested automatically)</div>
        {rows.map((r, i) => (
          <div key={r.id ?? i} className="card" style={{ background: 'var(--card2)', marginBottom: 0 }}>
            <div className="row">
              <input value={r.title} onChange={(e) => upd(i, 'title', e.target.value)} placeholder="Push" style={{ fontWeight: 700, background: 'var(--card)' }} />
              <select value={r.day_of_week ?? ''} onChange={(e) => upd(i, 'day_of_week', e.target.value)} style={{ width: 110, background: 'var(--card)' }}>
                <option value="">Any day</option>
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, k) => <option key={d} value={k}>{d}</option>)}
              </select>
              <button className="iconbtn" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label="Remove day"><X size={18} /></button>
            </div>
            <textarea rows={5} value={r.text} onChange={(e) => upd(i, 'text', e.target.value)} placeholder={'Bench Press 4x6-8 @185\nIncline DB Press 3x10 @60'} style={{ marginTop: 8, background: 'var(--card)' }} />
          </div>
        ))}
        <button className="btn block" onClick={() => setRows((x) => [...x, { title: '', day_of_week: '', text: '' }])}>+ Add day</button>
        <button className="btn primary block" onClick={submit}>Save plan</button>
        {plan && (
          <button className="btn danger block" onClick={async () => { if (confirm('Delete this plan?')) { await save(supabase.from('workout_plans').delete().eq('id', plan.id)); onClose() } }}>
            Delete plan
          </button>
        )}
      </div>
    </Sheet>
  )
}
