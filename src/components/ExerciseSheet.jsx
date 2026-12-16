import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Check, History, Plus, Search, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useQuery, save, normalizePlan, normalizeExercise } from '../lib/data'
import { today, pretty } from '../lib/date'
import { MUSCLES, catalog, findExercise, alternatives } from '../lib/exercises'
import { addExerciseToDay, lastTime } from '../lib/workouts'
import { Sheet, Num } from './ui'

const norm = (s) => (s ?? '').toLowerCase().trim()

// Log ONE exercise; it's appended to that day's workout.
// props: name (preselect), planDay (to link + prefill from the plan), date
export function ExerciseSheet({ onClose, name: initialName, planDay, date = today() }) {
  const [name, setName] = useState(initialName ?? null)
  const custom = useQuery(() => supabase.from('exercises').select('*').order('name'), [])
  const list = useMemo(() => catalog(custom.data ?? []), [custom.data])

  return (
    <Sheet title={name ? 'Log exercise' : 'Add exercise'} onClose={onClose}>
      {name
        ? <LogSets key={name} name={name} setName={setName} list={list} planDay={planDay} date={date} onDone={onClose} />
        : <Picker list={list} planDay={planDay} date={date} onPick={setName} />}
    </Sheet>
  )
}

// ───────────────────────── choose an exercise ─────────────────────────
function Picker({ list, planDay, date, onPick }) {
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState(null)
  const plan = useQuery(() => supabase.from('workout_plans').select('plan_days(*)').eq('active', true).limit(1).maybeSingle()
    .then((r) => ({ ...r, data: normalizePlan(r.data) })), [])
  const done = useDone(date)
  const recent = useQuery(() => supabase.from('workout_sets').select('exercise, created_at').order('created_at', { ascending: false }).limit(200), [])

  const dow = new Date(date + 'T12:00').getDay()
  const planned = (planDay ? [planDay] : (plan.data?.plan_days ?? []).filter((d) => d.day_of_week === dow))
    .flatMap((d) => d.exercises ?? []).map((e) => e.name)
  const recents = [...new Set((recent.data ?? []).map((r) => r.exercise))].slice(0, 8)

  const results = list
    .filter((e) => (!muscle || e.muscle === muscle) && (!q || norm(e.name).includes(norm(q))))
    .sort((a, b) => a.name.localeCompare(b.name))
  const exact = q && list.some((e) => norm(e.name) === norm(q))

  return (
    <div className="stack">
      <div className="search">
        <Search size={18} />
        <input autoFocus placeholder="Search exercises…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {!q && !muscle && planned.length > 0 && (
        <Section title="Today's plan">
          {planned.map((n) => (
            <PickRow key={n} name={n} muscle={findExercise(list, n)?.muscle} done={done.has(norm(n))} onClick={() => onPick(n)} />
          ))}
        </Section>
      )}
      {!q && !muscle && recents.length > 0 && (
        <Section title="Recent">
          <div className="chips">{recents.map((n) => <button key={n} className="chip-btn" onClick={() => onPick(n)}>{n}</button>)}</div>
        </Section>
      )}

      <div className="chips">
        {MUSCLES.map((m) => (
          <button key={m} className={`chip-btn ${muscle === m ? 'on' : ''}`} onClick={() => setMuscle(muscle === m ? null : m)}>{m}</button>
        ))}
      </div>

      <div>
        {q && !exact && (
          <div className="list-item" style={{ cursor: 'pointer' }} onClick={() => onPick(q.trim())}>
            <Plus size={18} color="var(--accent)" />
            <div className="grow"><div className="title">Add “{q.trim()}”</div><div className="meta">New exercise</div></div>
          </div>
        )}
        {(q || muscle) && results.map((e) => (
          <PickRow key={e.name} name={e.name} muscle={e.muscle} sub={e.equipment} done={done.has(norm(e.name))} onClick={() => onPick(e.name)} />
        ))}
        {!q && !muscle && <div className="small muted">Search, or tap a muscle group to browse.</div>}
      </div>
    </div>
  )
}

function Section({ title, children }) {
  return <div><div className="label-sm">{title}</div>{children}</div>
}

function PickRow({ name, muscle, sub, done, onClick }) {
  return (
    <div className="list-item" style={{ cursor: 'pointer' }} onClick={onClick}>
      <div className="grow">
        <div className="title">{name}</div>
        <div className="meta">{[muscle, sub].filter(Boolean).join(' · ') || 'Custom'}</div>
      </div>
      {done && <span className="chip on icon-chip"><Check size={12} strokeWidth={3} /> today</span>}
    </div>
  )
}

function useDone(date) {
  const q = useQuery(() => supabase.from('workout_sets').select('exercise, workouts!inner(performed_on)').eq('workouts.performed_on', date), [date])
  return new Set((q.data ?? []).map((s) => norm(s.exercise)))
}

// ───────────────────────── enter sets ─────────────────────────
function LogSets({ name, setName, list, planDay, date, onDone }) {
  const info = findExercise(list, name)
  const planEx = (planDay?.exercises ?? []).map(normalizeExercise).find((e) => norm(e.name) === norm(name))
  const alts = alternatives(list, name, planEx?.alternates ?? [])
  const [prev, setPrev] = useState(undefined)
  const [sets, setSets] = useState(null)
  const [muscle, setMuscle] = useState('')
  const [busy, setBusy] = useState(false)
  const todays = useQuery(
    () => supabase.from('workout_sets').select('reps, weight_lbs, set_number, workouts!inner(performed_on)')
      .eq('exercise', name).eq('workouts.performed_on', date).order('set_number'),
    [name, date],
  )

  useEffect(() => {
    let live = true
    lastTime(name, date).then((p) => {
      if (!live) return
      setPrev(p)
      // Prefill: plan target → last time → one empty set
      const target = planEx && Array.from({ length: Number(planEx.sets) || 3 }, () => ({
        weight: planEx.weight_lbs ?? '', reps: String(planEx.reps ?? '').split(/[-–]/).pop(),
      }))
      const last = p?.sets.map((s) => ({ weight: s.weight_lbs ?? '', reps: s.reps ?? '' }))
      setSets((cur) => cur ?? target ?? last ?? [{ weight: '', reps: '' }])
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, date])

  const upd = (i, k, v) => setSets((xs) => xs.map((s, j) => (j === i ? { ...s, [k]: v } : s)))

  const submit = async () => {
    setBusy(true)
    try {
      if (!info && muscle) await save(supabase.from('exercises').upsert({ name, muscle }, { onConflict: 'user_id,name' }))
      await addExerciseToDay({ exercise: name, sets, date, planDay })
      onDone()
    } finally { setBusy(false) }
  }

  return (
    <div className="stack">
      <div className="row between">
        <div style={{ minWidth: 0 }}>
          <div className="big" style={{ fontSize: 24 }}>{name}</div>
          <div className="small muted">{info ? [info.muscle, info.equipment].filter(Boolean).join(' · ') : 'Custom exercise'} · {pretty(date)}</div>
        </div>
        <button className="btn sm" onClick={() => setName(null)}>Change</button>
      </div>

      {alts.length > 0 && (
        <div>
          <div className="label-sm icon-title"><ArrowLeftRight size={13} /> Swap for something similar</div>
          <div className="chips">{alts.map((a) => <button key={a} className="chip-btn" onClick={() => setName(a)}>{a}</button>)}</div>
        </div>
      )}

      {!info && (
        <div>
          <div className="label-sm">Muscle group (so it gets swap suggestions)</div>
          <select value={muscle} onChange={(e) => setMuscle(e.target.value)}>
            <option value="">Skip</option>
            {MUSCLES.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
      )}

      {prev && (
        <div className="small muted icon-title">
          <History size={14} /> Last time ({pretty(prev.date)}): {prev.sets.map((s) => `${s.weight_lbs ?? 'BW'}×${s.reps ?? '–'}`).join(', ')}
        </div>
      )}
      {todays.data?.length > 0 && (
        <div className="small icon-title" style={{ color: 'var(--accent)' }}>
          <Check size={14} /> Already today: {todays.data.map((s) => `${s.weight_lbs ?? 'BW'}×${s.reps ?? '–'}`).join(', ')}. New sets get added on.
        </div>
      )}

      <div>
        <div className="setrow small muted"><span className="n">Set</span><span>Lbs</span><span>Reps</span><span /></div>
        {(sets ?? []).map((s, k) => (
          <div key={k} className="setrow">
            <span className="n">{(todays.data?.length ?? 0) + k + 1}</span>
            <Num value={s.weight} onChange={(v) => upd(k, 'weight', v)} placeholder="lbs" />
            <Num value={s.reps} onChange={(v) => upd(k, 'reps', v)} placeholder="reps" />
            <button className="btn ghost sm" onClick={() => setSets((xs) => xs.filter((_, j) => j !== k))} aria-label="Remove set"><X size={16} /></button>
          </div>
        ))}
        <button className="btn sm ghost icon-title" style={{ marginTop: 6 }} onClick={() => setSets((xs) => [...(xs ?? []), { ...((xs ?? []).at(-1) ?? { weight: '', reps: '' }) }])}>
          <Plus size={16} /> Add set
        </button>
      </div>

      <button className="btn primary block" disabled={busy || !sets?.some((s) => s.reps !== '' || s.weight !== '')} onClick={submit}>
        {busy ? 'Saving…' : `Add to ${pretty(date) === 'Today' ? "today's" : pretty(date) + "'s"} workout`}
      </button>
    </div>
  )
}
