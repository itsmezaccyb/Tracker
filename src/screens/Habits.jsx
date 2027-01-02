import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Dumbbell, Footprints, Flame, Beef, CalendarCheck, Trophy, GraduationCap } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useQuery } from '../lib/data'
import { today, ymd, parse } from '../lib/date'

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MIX = [0, 28, 46, 64, 82, 100] // % of the habit color per level

// Each habit turns a day's data into a level 0–5.
const HABITS = {
  training: {
    label: 'Training', icon: Dumbbell, color: 'var(--accent)', unit: 'min',
    legend: ['Rest', '<15 min', '15–30', '30–45', '45–60', '60+ min'],
    level: (v) => (v <= 0 ? 0 : v < 15 ? 1 : v < 30 ? 2 : v < 45 ? 3 : v < 60 ? 4 : 5),
    value: (d) => d.trainMin,
    show: (v) => (v ? `${Math.round(v)} min trained` : 'Rest day'),
  },
  steps: {
    label: 'Steps', icon: Footprints, color: 'var(--cardio)', unit: 'steps',
    legend: (p) => {
      const g = p?.steps_target || 10000, k = (f) => `${Math.round((g * f) / 100) / 10}k`
      return ['Not synced', `<${k(0.3)}`, `${k(0.3)}–${k(0.6)}`, `${k(0.6)}–${k(0.8)}`, `${k(0.8)}–${k(1)}`, `${k(1)}+ goal`]
    },
    level: (v, p) => {
      if (!v) return 0
      const pct = v / (p?.steps_target || 10000)
      return pct < 0.3 ? 1 : pct < 0.6 ? 2 : pct < 0.8 ? 3 : pct < 1 ? 4 : 5
    },
    value: (d) => d.steps,
    show: (v, p) => (v ? `${Math.round(v).toLocaleString()} / ${(p?.steps_target || 10000).toLocaleString()} steps` : 'No steps synced'),
  },
  study: {
    label: 'Study', icon: GraduationCap, color: 'var(--carbs)', unit: 'reviews',
    legend: ['No study', '1–9 cards', '10–24', '25–49', '50–99', '100+ cards'],
    level: (v) => (v <= 0 ? 0 : v < 10 ? 1 : v < 25 ? 2 : v < 50 ? 3 : v < 100 ? 4 : 5),
    value: (d) => d.reviews,
    show: (v) => (v ? `${v} card review${v === 1 ? '' : 's'}` : 'No study'),
  },
  calories: {
    label: 'Calories', icon: Flame, color: 'var(--fat)', unit: 'kcal',
    legend: ['Not fully logged', '25%+ off', '15–25% off', '10–15% off', '5–10% off', 'On target'],
    level: (v, p) => {
      if (!v) return 0
      const off = Math.abs(v - (p?.calorie_target || 2200)) / (p?.calorie_target || 2200)
      return off > 0.25 ? 1 : off > 0.15 ? 2 : off > 0.1 ? 3 : off > 0.05 ? 4 : 5
    },
    value: (d) => (d.complete ? d.calories : 0), // partial days don't count
    show: (v, p, d) => (v ? `${Math.round(v)} / ${p?.calorie_target ?? '–'} kcal` : d?.calories ? `Not marked fully logged (${Math.round(d.calories)} kcal so far)` : 'Not logged'),
  },
  protein: {
    label: 'Protein', icon: Beef, color: 'var(--protein)', unit: 'g',
    legend: ['None', '<50%', '50–70%', '70–85%', '85–99%', 'Hit goal'],
    level: (v, p) => {
      if (!v) return 0
      const pct = v / (p?.protein_target || 180)
      return pct < 0.5 ? 1 : pct < 0.7 ? 2 : pct < 0.85 ? 3 : pct < 1 ? 4 : 5
    },
    // partial days only count once the goal is already hit
    value: (d, p) => (d.complete || d.protein >= (p?.protein_target || 180) ? d.protein : 0),
    show: (v, p, d) => (v ? `${Math.round(v)} / ${p?.protein_target ?? '–'} g protein` : d?.protein ? `Not marked fully logged (${Math.round(d.protein)} g so far)` : 'Not logged'),
  },
}

const cellColor = (color, lvl) =>
  lvl ? `color-mix(in srgb, ${color} ${MIX[lvl]}%, var(--card2))` : 'var(--card2)'

// Year grid section, shown on the Progress tab.
// only = show a single habit without the picker (e.g. the Study tab).
export default function Habits({ profile, only }) {
  const thisYear = parse(today()).getFullYear()
  const [year, setYear] = useState(thisYear)
  const [picked_, setHabit] = useState(() => { const h = localStorage.getItem('tracker:habit'); return HABITS[h] ? h : 'training' })
  const habit = only ?? picked_
  const [picked, setPicked] = useState(null)
  const from = `${year}-01-01`, to = `${year}-12-31`

  const workouts = useQuery(() => supabase.from('workouts').select('performed_on, duration_min').gte('performed_on', from).lte('performed_on', to), [year])
  const cardio = useQuery(() => supabase.from('cardio').select('performed_on, duration_min').gte('performed_on', from).lte('performed_on', to), [year])
  const activity = useQuery(() => supabase.from('daily_activity').select('day, steps').gte('day', from).lte('day', to), [year])
  const study = useQuery(() => supabase.from('study_days').select('day, reviews').gte('day', from).lte('day', to), [year])
  const food = useQuery(() => supabase.from('daily_summary').select('day, calories, protein_g, food_complete').gte('day', from).lte('day', to), [year])

  // date → { trainMin, steps, calories, protein }
  const days = useMemo(() => {
    const m = {}
    const get = (d) => (m[d] ??= { trainMin: 0, steps: 0, calories: 0, protein: 0, reviews: 0 })
    for (const w of workouts.data ?? []) get(w.performed_on).trainMin += Number(w.duration_min) || 45 // untimed workout ≈ 45 min
    for (const c of cardio.data ?? []) get(c.performed_on).trainMin += Number(c.duration_min) || 0
    for (const a of activity.data ?? []) get(a.day).steps = Number(a.steps) || 0
    for (const s of study.data ?? []) get(s.day).reviews = Number(s.reviews) || 0
    for (const f of food.data ?? []) { get(f.day).calories = Number(f.calories); get(f.day).protein = Number(f.protein_g); get(f.day).complete = !!f.food_complete }
    return m
  }, [workouts.data, cardio.data, activity.data, study.data, food.data])

  const H = HABITS[habit]
  const t = today()
  const levelOf = (date) => (days[date] ? H.level(H.value(days[date], profile), profile) : 0)

  // Stats: days hit, current streak, best streak, per-month counts
  const stats = useMemo(() => {
    const goodLevel = habit === 'steps' ? 5 : habit === 'calories' || habit === 'protein' ? 4 : 1
    let hit = 0, best = 0, run = 0
    const perMonth = Array(12).fill(0)
    const d = new Date(year, 0, 1)
    while (d.getFullYear() === year && ymd(d) <= t) {
      const s = ymd(d)
      if (levelOf(s) >= goodLevel) { hit++; run++; best = Math.max(best, run); perMonth[d.getMonth()]++ } else run = 0
      d.setDate(d.getDate() + 1)
    }
    // current streak: allow today to be not-yet-done
    let cur = 0
    const c = parse(t)
    if (levelOf(t) < goodLevel) c.setDate(c.getDate() - 1)
    while (c.getFullYear() === year && levelOf(ymd(c)) >= goodLevel) { cur++; c.setDate(c.getDate() - 1) }
    return { hit, best, cur: year === thisYear ? cur : 0, perMonth, goodLevel }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, habit, year, profile])

  const choose = (k) => { setHabit(k); setPicked(null); localStorage.setItem('tracker:habit', k) }

  return (
    <>
      <div className="section-head">
        <h2>{only ? `${HABITS[only].label} tracker` : 'Habit tracker'}</h2>
        <div className="row" style={{ gap: 6 }}>
          <button className="iconbtn" onClick={() => setYear(year - 1)} aria-label="Previous year"><ChevronLeft size={20} /></button>
          <span className="btn sm" style={{ background: 'var(--card)', minWidth: 72 }}>{year}</span>
          <button className="iconbtn" onClick={() => setYear(year + 1)} disabled={year >= thisYear} style={{ opacity: year >= thisYear ? 0.3 : 1 }} aria-label="Next year"><ChevronRight size={20} /></button>
        </div>
      </div>

      {!only && <div className="habit-picker">
        {Object.entries(HABITS).map(([k, h]) => {
          const Ico = h.icon
          return (
            <button key={k} className={habit === k ? 'on' : ''} onClick={() => choose(k)} style={{ '--hc': h.color }}>
              <Ico size={18} /> {h.label}
            </button>
          )
        })}
      </div>}

      <div className="dash habits-dash">
        <div className="card">
          <div className="habit-grid" style={{ '--hc': H.color }}>
            <span />
            {MONTHS.map((m, i) => <span key={i} className="hg-month">{m}</span>)}
            {Array.from({ length: 31 }, (_, r) => r + 1).map((day) => (
              <Row key={day} day={day} year={year} t={t} H={H} levelOf={levelOf} picked={picked} setPicked={setPicked} />
            ))}
            <span className="hg-day">#</span>
            {stats.perMonth.map((n, i) => <span key={i} className="hg-count">{n || ''}</span>)}
          </div>
          <div className="small" style={{ marginTop: 12, minHeight: 20 }}>
            {picked
              ? <><b>{parse(picked).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</b> <span className="muted">· {H.show(days[picked] ? H.value(days[picked], profile) : 0, profile, days[picked])}</span></>
              : <span className="muted">Tap a square for details. Bottom row = days hit per month.</span>}
          </div>
        </div>

        <div>
          <div className="card">
            <h2>{H.label} key</h2>
            {(typeof H.legend === 'function' ? H.legend(profile) : H.legend).map((l, i) => (
              <div key={i} className="row" style={{ gap: 10, padding: '5px 0' }}>
                <span className="hg-swatch" style={{ background: cellColor(H.color, i) }} />
                <span className={i ? '' : 'muted'}>{l}</span>
              </div>
            ))}
          </div>
          <div className="grid3">
            <Stat icon={CalendarCheck} label={habit === 'calories' ? 'Days on target' : habit === 'protein' ? 'Days ≥85%' : habit === 'steps' ? 'Days at goal' : habit === 'study' ? 'Days studied' : 'Days done'} value={stats.hit} />
            <Stat icon={Flame} label="Current streak" value={stats.cur} />
            <Stat icon={Trophy} label="Best streak" value={stats.best} />
          </div>
        </div>
      </div>
    </>
  )
}

function Row({ day, year, t, H, levelOf, picked, setPicked }) {
  return (
    <>
      <span className="hg-day">{day}</span>
      {MONTHS.map((_, m) => {
        const dt = new Date(year, m, day)
        if (dt.getMonth() !== m) return <span key={m} className="hg-cell hg-none" />
        const s = ymd(dt)
        const future = s > t
        const lvl = future ? 0 : levelOf(s)
        return (
          <button
            key={m}
            className={`hg-cell${future ? ' hg-future' : ''}${s === t ? ' hg-today' : ''}${picked === s ? ' hg-picked' : ''}`}
            style={{ background: cellColor(H.color, lvl) }}
            onClick={() => !future && setPicked(picked === s ? null : s)}
            aria-label={s}
          />
        )
      })}
    </>
  )
}

function Stat({ icon: Ico, label, value }) {
  return (
    <div className="card" style={{ padding: 14, textAlign: 'center' }}>
      <Ico size={18} color="var(--muted)" />
      <div className="big" style={{ fontSize: 24 }}>{value}</div>
      <div className="small muted" style={{ fontSize: 11 }}>{label}</div>
    </div>
  )
}
