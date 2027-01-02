import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useQuery, sum, save } from '../lib/data'
import { today, addDays, pretty } from '../lib/date'
import { ChevronLeft, ChevronRight, Check } from 'lucide-react'
import { MacroBar, Sheet, Field, Num } from '../components/ui'

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']

// "Day fully logged" check. Only complete days count toward averages and the calorie/protein habits.
export function DayComplete({ date }) {
  const q = useQuery(() => supabase.from('food_days').select('complete').eq('day', date).maybeSingle(), [date])
  const on = !!q.data?.complete
  const toggle = () => save(supabase.from('food_days').upsert({ day: date, complete: !on, updated_at: new Date().toISOString() }))
  if (q.loading) return <div className="daydone" style={{ visibility: 'hidden' }} />
  return (
    <button className={`daydone ${on ? 'on' : ''}`} onClick={toggle}>
      <span className={`check ${on ? 'on' : ''}`}>{on && <Check size={15} strokeWidth={3.5} />}</span>
      <span className="grow">
        <b>{on ? 'Day fully logged' : 'Mark day as fully logged'}</b>
        <small>{on ? 'Counts toward your averages' : 'Only fully logged days count in averages'}</small>
      </span>
    </button>
  )
}

export default function Food({ profile, open }) {
  const [date, setDate] = useState(today())
  const [tab, setTab] = useState('log')
  const logs = useQuery(() => supabase.from('food_logs').select('*').eq('logged_on', date).order('created_at'), [date])
  const eaten = sum(logs.data, 'calories')

  return (
    <>
      <div className="topbar">
        <h1>Food</h1>
        <div className="row" style={{ gap: 6 }}>
          <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={20} /></button>
          <button className="btn sm" style={{ minWidth: 96, background: 'var(--card)' }} onClick={() => setDate(today())}>{pretty(date)}</button>
          <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today()} style={{ opacity: date >= today() ? 0.3 : 1 }} aria-label="Next day"><ChevronRight size={20} /></button>
        </div>
      </div>

      <div className="seg">
        <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>Log</button>
        <button className={tab === 'saved' ? 'on' : ''} onClick={() => setTab('saved')}>My foods</button>
      </div>

      {tab === 'log' ? (
        <>
          <div className="card">
            <div className="row between" style={{ marginBottom: 14 }}>
              <div><span className="big">{eaten}</span> <span className="muted">/ {profile?.calorie_target ?? '–'} kcal</span></div>
              <button className="btn sm primary" onClick={() => open('food', { date })}>+ Add</button>
            </div>
            <div className="grid3">
              <MacroBar label="P" value={sum(logs.data, 'protein_g')} target={profile?.protein_target} color="var(--protein)" />
              <MacroBar label="C" value={sum(logs.data, 'carbs_g')} target={profile?.carbs_target} color="var(--carbs)" />
              <MacroBar label="F" value={sum(logs.data, 'fat_g')} target={profile?.fat_target} color="var(--fat)" />
            </div>
            <DayComplete date={date} />
          </div>
          <div className="cardgrid">
          {MEALS.map((m) => {
            const items = (logs.data ?? []).filter((x) => x.meal === m)
            return (
              <div className="card" key={m}>
                <h2>
                  <span>{m}</span>
                  <span className="row" style={{ gap: 10 }}>
                    <span className="kcal" style={{ color: 'var(--text)' }}>{sum(items, 'calories') || ''}</span>
                    <button className="btn sm" onClick={() => open('food', { date })}>+</button>
                  </span>
                </h2>
                {items.map((x) => (
                  <div key={x.id} className="list-item" onClick={() => open('food', { date, entry: x })} style={{ cursor: 'pointer' }}>
                    <div className="grow">
                      <div className="title">{x.name} {x.source === 'muse' && <span className="chip muse">muse</span>}</div>
                      <div className="meta">
                        {Number(x.servings) !== 1 ? `${x.servings}× · ` : ''}
                        {Math.round(x.protein_g)}P · {Math.round(x.carbs_g)}C · {Math.round(x.fat_g)}F
                      </div>
                    </div>
                    <span className="kcal">{x.calories}</span>
                  </div>
                ))}
                {!items.length && <div className="small muted">Nothing yet</div>}
              </div>
            )
          })}
          </div>
        </>
      ) : (
        <SavedFoods />
      )}
    </>
  )
}

function SavedFoods() {
  const foods = useQuery(() => supabase.from('foods').select('*').order('name'), [])
  const [edit, setEdit] = useState(null)
  return (
    <div className="card">
      <h2><span>Saved foods</span><button className="btn sm primary" onClick={() => setEdit({})}>+ New</button></h2>
      {(foods.data ?? []).map((f) => (
        <div key={f.id} className="list-item" onClick={() => setEdit(f)} style={{ cursor: 'pointer' }}>
          <div className="grow">
            <div className="title">{f.name}</div>
            <div className="meta">{f.serving ? `${f.serving} · ` : ''}{Math.round(f.protein_g)}P · {Math.round(f.carbs_g)}C · {Math.round(f.fat_g)}F</div>
          </div>
          <span className="kcal">{f.calories}</span>
        </div>
      ))}
      {foods.data && !foods.data.length && <div className="empty">No saved foods yet</div>}
      {edit && <SavedFoodSheet food={edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function SavedFoodSheet({ food, onClose }) {
  const [f, setF] = useState({ name: '', serving: '', calories: '', protein_g: '', carbs_g: '', fat_g: '', ...food })
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    const row = { name: f.name, serving: f.serving || null, calories: Number(f.calories) || 0, protein_g: Number(f.protein_g) || 0, carbs_g: Number(f.carbs_g) || 0, fat_g: Number(f.fat_g) || 0 }
    if (food.id) await save(supabase.from('foods').update(row).eq('id', food.id))
    else await save(supabase.from('foods').insert(row))
    onClose()
  }
  return (
    <Sheet title={food.id ? 'Edit food' : 'New food'} onClose={onClose}>
      <div className="stack">
        <div className="grid2">
          <Field label="Name"><input value={f.name} onChange={(e) => set('name')(e.target.value)} /></Field>
          <Field label="Serving"><input value={f.serving ?? ''} onChange={(e) => set('serving')(e.target.value)} placeholder="1 cup" /></Field>
        </div>
        <div className="grid4">
          <Field label="kcal"><Num value={f.calories} onChange={set('calories')} /></Field>
          <Field label="P"><Num value={f.protein_g} onChange={set('protein_g')} /></Field>
          <Field label="C"><Num value={f.carbs_g} onChange={set('carbs_g')} /></Field>
          <Field label="F"><Num value={f.fat_g} onChange={set('fat_g')} /></Field>
        </div>
        <button className="btn primary block" onClick={submit}>Save</button>
        {food.id && <button className="btn danger block" onClick={async () => { await save(supabase.from('foods').delete().eq('id', food.id)); onClose() }}>Delete</button>}
      </div>
    </Sheet>
  )
}
