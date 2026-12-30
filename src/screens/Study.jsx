import { useCallback, useEffect, useRef, useState } from 'react'
import { X, Undo2, Volume2, Plus, Settings2, Layers, GraduationCap, Flame, CalendarCheck, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useQuery, bump, save } from '../lib/data'
import { today, addDays } from '../lib/date'
import { schedule, fmtNext, nextCard, speak, LEARN_AHEAD_MIN, parseCards } from '../lib/srs'
import { STARTERS } from '../lib/starterDecks'
import { DeckSheet, CardsSheet, insertCards } from '../components/StudySheets'
import Habits from './Habits'

export default function Study({ profile }) {
  const [sheet, setSheet] = useState(null) // { kind: 'deck' | 'cards', deck?, tab? }
  const [reviewing, setReviewing] = useState(null)
  const t = today()
  const decks = useQuery(() => supabase.from('decks').select('*').order('created_at'), [])
  const stats = useQuery(() => supabase.from('deck_stats').select('*'), [])
  const intro = useQuery(() => supabase.from('reviews').select('deck_id').eq('reviewed_on', t).eq('prev_state', 'new'), [t])
  const days = useQuery(() => supabase.from('study_days').select('day, reviews').gte('day', addDays(t, -400)).order('day', { ascending: false }), [t])

  const statOf = (id) => (stats.data ?? []).find((s) => s.deck_id === id) ?? { total: 0, new_count: 0, learn_due: 0, review_due: 0 }
  const introOf = (id) => (intro.data ?? []).filter((r) => r.deck_id === id).length
  const counts = (d) => {
    const s = statOf(d.id)
    return { ...s, newToday: Math.min(s.new_count, Math.max(0, d.new_per_day - introOf(d.id))) }
  }

  // streak of days with ≥1 review (today may still be open)
  const studied = new Set((days.data ?? []).filter((d) => d.reviews > 0).map((d) => d.day))
  let streak = 0
  for (let d = studied.has(t) ? t : addDays(t, -1); studied.has(d); d = addDays(d, -1)) streak++
  const todayReviews = (days.data ?? []).find((d) => d.day === t)?.reviews ?? 0
  const dueTotal = (decks.data ?? []).reduce((a, d) => { const c = counts(d); return a + c.learn_due + c.review_due + c.newToday }, 0)

  const startStarter = async (key) => {
    const s = STARTERS[key]
    let { data: existing } = await supabase.from('decks').select('*').eq('name', s.name).maybeSingle()
    if (!existing) existing = await save(supabase.from('decks').insert({ name: s.name, lang: s.lang, description: s.description }).select().single())
    await insertCards(existing.id, parseCards(s.text), false)
  }

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Study</h1>
          <div className="sub">{dueTotal ? `${dueTotal} card${dueTotal === 1 ? '' : 's'} to study` : 'All caught up'}</div>
        </div>
        <button className="btn sm primary" onClick={() => setSheet({ kind: 'deck' })}>+ Deck</button>
      </div>

      <div className="grid3" style={{ marginBottom: 12 }}>
        <Stat icon={CalendarCheck} label="Reviewed today" value={todayReviews} />
        <Stat icon={Flame} label="Day streak" value={streak} />
        <Stat icon={Layers} label="Due now" value={dueTotal} />
      </div>

      {decks.data && !decks.data.length && (
        <div className="card" style={{ textAlign: 'center', padding: 28 }}>
          <GraduationCap size={40} color="var(--carbs)" />
          <p className="muted">No decks yet. Start with common Spanish words, make your own, or ask Muse to build one.</p>
          <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap', gap: 8 }}>
            <button className="btn primary" onClick={() => startStarter('spanish')}><Sparkles size={16} style={{ verticalAlign: -3 }} /> Spanish basics</button>
            <button className="btn" onClick={() => setSheet({ kind: 'deck' })}>Empty deck</button>
          </div>
        </div>
      )}

      <div className="cardgrid">
        {(decks.data ?? []).map((d) => {
          const c = counts(d)
          const todo = c.learn_due + c.review_due + c.newToday
          return (
            <div key={d.id} className="card deck">
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="deck-name">{d.name}</div>
                  <div className="small muted">{c.total} cards{d.description ? ` · ${d.description}` : ''}</div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button className="iconbtn" style={{ background: 'var(--card2)' }} onClick={() => setSheet({ kind: 'cards', deck: d, tab: 'add' })} aria-label="Add cards"><Plus size={20} /></button>
                  <button className="iconbtn" style={{ background: 'var(--card2)' }} onClick={() => setSheet({ kind: 'cards', deck: d, tab: 'browse' })} aria-label="Manage deck"><Settings2 size={18} /></button>
                </div>
              </div>
              <div className="deck-counts">
                <span style={{ color: 'var(--carbs)' }}><b>{c.newToday}</b> new</span>
                <span style={{ color: 'var(--danger)' }}><b>{c.learn_due}</b> learning</span>
                <span style={{ color: 'var(--accent)' }}><b>{c.review_due}</b> due</span>
              </div>
              <button className="btn block primary" disabled={!todo && !c.total} style={!todo ? { background: 'var(--card2)', color: 'var(--text)' } : null}
                onClick={() => setReviewing(d)}>
                {todo ? `Study ${todo}` : c.total ? 'Done for today · study more' : 'Add cards first'}
              </button>
            </div>
          )
        })}
      </div>

      <Habits profile={profile} only="study" />

      {sheet?.kind === 'deck' && <DeckSheet deck={sheet.deck} onClose={() => setSheet(null)} onStarter={startStarter} />}
      {sheet?.kind === 'cards' && (
        <CardsSheet deck={sheet.deck} tab={sheet.tab} onClose={() => setSheet(null)} onEditDeck={() => setSheet({ kind: 'deck', deck: sheet.deck })} />
      )}
      {reviewing && <Review deck={reviewing} onClose={() => { setReviewing(null); bump() }} />}
    </>
  )
}

function Stat({ icon: Ico, label, value }) {
  return (
    <div className="card" style={{ padding: 14, textAlign: 'center', marginBottom: 0 }}>
      <Ico size={18} color="var(--muted)" />
      <div className="big" style={{ fontSize: 24 }}>{value}</div>
      <div className="small muted" style={{ fontSize: 11 }}>{label}</div>
    </div>
  )
}

const LABELS = ['Again', 'Hard', 'Good', 'Easy']
const COLORS = ['var(--danger)', 'var(--fat)', 'var(--accent)', 'var(--carbs)']

// ───────────────────────── review session ─────────────────────────
function Review({ deck, onClose }) {
  const [queue, setQueue] = useState(null)
  const [cur, setCur] = useState(null)
  const [flipped, setFlipped] = useState(false)
  const [done, setDone] = useState(0)
  const [history, setHistory] = useState([]) // [{ before, review: Promise<id> }]
  const shownAt = useRef(Date.now())

  const load = useCallback(async (extraNew = 0) => {
    const soon = new Date(Date.now() + LEARN_AHEAD_MIN * 60e3).toISOString()
    const [due, intro] = await Promise.all([
      supabase.from('cards').select('*').eq('deck_id', deck.id).eq('suspended', false).neq('state', 'new').lte('due', soon).order('due').limit(1000),
      supabase.from('reviews').select('id', { count: 'exact', head: true }).eq('deck_id', deck.id).eq('reviewed_on', today()).eq('prev_state', 'new'),
    ])
    const left = extraNew || Math.max(0, deck.new_per_day - (intro.count ?? 0))
    const fresh = left
      ? await supabase.from('cards').select('*').eq('deck_id', deck.id).eq('suspended', false).eq('state', 'new').order('created_at').limit(left)
      : { data: [] }
    const q = [...(due.data ?? []), ...(fresh.data ?? [])]
    setQueue(q)
    setCur(nextCard(q))
    setFlipped(false)
    shownAt.current = Date.now()
  }, [deck.id, deck.new_per_day])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev; window.speechSynthesis?.cancel() }
  }, [])

  const foreign = cur && deck.lang ? (cur.reversed ? cur.back : cur.front) : null
  const showForeign = cur && deck.lang && (cur.reversed ? flipped : true)

  const rate = useCallback((rating) => {
    if (!cur || !flipped) return
    const changes = schedule(cur, rating)
    const updated = { ...cur, ...changes }
    const keep = (updated.state === 'learning' || updated.state === 'relearning') && new Date(updated.due) - Date.now() <= LEARN_AHEAD_MIN * 60e3
    const rest = queue.filter((c) => c.id !== cur.id)
    const q = keep ? [...rest, updated] : rest
    const review = Promise.all([
      supabase.from('cards').update(changes).eq('id', cur.id),
      supabase.from('reviews').insert({
        card_id: cur.id, deck_id: deck.id, rating, prev_state: cur.state, interval_days: updated.interval_days ?? null,
        duration_ms: Math.min(Date.now() - shownAt.current, 60000), reviewed_on: today(),
      }).select('id').single(),
    ]).then(([u, r]) => {
      if (u.error || r.error) alert((u.error || r.error).message)
      return r.data?.id
    })
    setHistory((h) => [...h.slice(-19), { before: cur, review }])
    setQueue(q)
    setCur(nextCard(q))
    setFlipped(false)
    setDone((n) => n + 1)
    shownAt.current = Date.now()
  }, [cur, flipped, queue, deck.id])

  const undo = useCallback(async () => {
    const last = history.at(-1)
    if (!last) return
    setHistory((h) => h.slice(0, -1))
    const { before } = last
    setQueue((q) => [before, ...q.filter((c) => c.id !== before.id)])
    setCur(before)
    setFlipped(false)
    setDone((n) => Math.max(0, n - 1))
    const id = await last.review
    const cols = ['state', 'due', 'interval_days', 'ease', 'step', 'reps', 'lapses']
    await Promise.all([
      supabase.from('cards').update(Object.fromEntries(cols.map((k) => [k, before[k]]))).eq('id', before.id),
      id ? supabase.from('reviews').delete().eq('id', id) : null,
    ])
  }, [history])

  useEffect(() => {
    const key = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      if (e.key === 'Escape') onClose()
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flipped ? rate(3) : setFlipped(true) }
      else if (flipped && ['1', '2', '3', '4'].includes(e.key)) rate(Number(e.key))
      else if (e.key === 'z' || e.key === 'u') undo()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [flipped, rate, undo, onClose])

  const n = { new: 0, lrn: 0, rev: 0 }
  for (const c of queue ?? []) c.state === 'new' ? n.new++ : c.state === 'review' ? n.rev++ : n.lrn++

  return (
    <div className="review">
      <div className="review-top">
        <button className="iconbtn" onClick={onClose} aria-label="Close"><X size={22} /></button>
        <div className="deck-counts" style={{ margin: 0 }}>
          <span style={{ color: 'var(--carbs)' }} className={cur?.state === 'new' ? 'cur' : ''}>{n.new}</span>
          <span style={{ color: 'var(--danger)' }} className={cur && (cur.state === 'learning' || cur.state === 'relearning') ? 'cur' : ''}>{n.lrn}</span>
          <span style={{ color: 'var(--accent)' }} className={cur?.state === 'review' ? 'cur' : ''}>{n.rev}</span>
        </div>
        <button className="iconbtn" onClick={undo} disabled={!history.length} style={{ opacity: history.length ? 1 : 0.3 }} aria-label="Undo"><Undo2 size={20} /></button>
      </div>

      {queue && !cur && (
        <div className="review-card" style={{ cursor: 'default' }}>
          <Sparkles size={44} color="var(--accent)" />
          <div className="big">{done ? 'Nice work!' : 'Nothing due'}</div>
          <div className="muted">{done ? `${done} review${done === 1 ? '' : 's'} this session.` : 'This deck is done for today.'}</div>
          <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button className="btn" onClick={() => load(10)}>Learn 10 more new</button>
            <button className="btn primary" onClick={onClose}>Done</button>
          </div>
        </div>
      )}

      {cur && (
        <>
          <div className="review-card" onClick={() => !flipped && setFlipped(true)}>
            <div className="small muted review-deck">{deck.name}{cur.state === 'new' ? ' · new' : ''}</div>
            <div className={`face ${flipped ? 'faded' : ''}`}>{cur.front}</div>
            {flipped && (
              <>
                <hr />
                <div className="face">{cur.back}</div>
                {cur.notes && <div className="muted review-notes">{cur.notes}</div>}
              </>
            )}
            {showForeign && (
              <button className="iconbtn speak" onClick={(e) => { e.stopPropagation(); speak(foreign, deck.lang) }} aria-label="Say it"><Volume2 size={20} /></button>
            )}
          </div>

          <div className="review-actions">
            {!flipped ? (
              <button className="btn block primary" style={{ padding: 18 }} onClick={() => setFlipped(true)}>Show answer</button>
            ) : (
              <div className="grid4">
                {LABELS.map((l, i) => (
                  <button key={l} className="rate" style={{ '--rc': COLORS[i] }} onClick={() => rate(i + 1)}>
                    <small>{fmtNext(schedule(cur, i + 1, Date.now(), false))}</small>
                    {l}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
