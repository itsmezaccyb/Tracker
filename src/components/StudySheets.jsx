import { useRef, useState } from 'react'
import { Search, Volume2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useQuery, save, bump } from '../lib/data'
import { Sheet, Field, Num } from './ui'
import { LANGS, parseCards, speak, fmtWait } from '../lib/srs'
import { STARTERS } from '../lib/starterDecks'

const langName = (code) => LANGS.find(([c]) => c === code)?.[1]

// Insert cards (optionally with reversed copies) in chunks.
export async function insertCards(deckId, cards, reverse) {
  const rows = cards.flatMap((c) => {
    const base = { deck_id: deckId, front: c.front, back: c.back, notes: c.notes || null }
    return reverse ? [base, { ...base, front: c.back, back: c.front, reversed: true }] : [base]
  })
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('cards').insert(rows.slice(i, i + 500))
    if (error) { alert(error.message); break }
  }
  bump()
  return rows.length
}

// ───────────────────────── deck settings ─────────────────────────
export function DeckSheet({ deck, onClose, onStarter }) {
  const [f, setF] = useState(deck ?? { name: '', description: '', lang: 'es-ES', new_per_day: 20 })
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const submit = async () => {
    if (!f.name?.trim()) return alert('Give the deck a name')
    const row = { name: f.name.trim(), description: f.description || null, lang: f.lang || null, new_per_day: Number(f.new_per_day) || 20 }
    await save(deck ? supabase.from('decks').update(row).eq('id', deck.id) : supabase.from('decks').insert(row))
    onClose()
  }
  const del = async () => {
    if (!confirm(`Delete "${deck.name}" and all its cards and review history?`)) return
    await save(supabase.from('decks').delete().eq('id', deck.id))
    onClose()
  }
  return (
    <Sheet title={deck ? 'Deck settings' : 'New deck'} onClose={onClose}>
      <div className="stack">
        <Field label="Name"><input value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Spanish – food" autoFocus={!deck} /></Field>
        <Field label="Description"><input value={f.description ?? ''} onChange={(e) => set('description')(e.target.value)} placeholder="optional" /></Field>
        <div className="grid2">
          <Field label="Front language (speech)">
            <select value={f.lang ?? ''} onChange={(e) => set('lang')(e.target.value)}>
              {LANGS.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
            </select>
          </Field>
          <Field label="New cards / day"><Num value={f.new_per_day} onChange={set('new_per_day')} /></Field>
        </div>
        <button className="btn primary block" onClick={submit}>{deck ? 'Save' : 'Create deck'}</button>
        {!deck && (
          <>
            <div className="label-sm" style={{ textAlign: 'center' }}>or start from</div>
            {Object.entries(STARTERS).map(([k, s]) => (
              <button key={k} className="btn block" onClick={async () => { await onStarter(k); onClose() }}>{s.name} <span className="muted">· {s.description}</span></button>
            ))}
          </>
        )}
        {deck && <button className="btn danger block" onClick={del}>Delete deck</button>}
      </div>
    </Sheet>
  )
}

// ───────────────────────── add / import / browse ─────────────────────────
export function CardsSheet({ deck, tab: initial = 'add', onClose, onEditDeck }) {
  const [tab, setTab] = useState(initial)
  return (
    <Sheet title={deck.name} onClose={onClose}>
      <div className="seg">
        {[['add', 'Add'], ['import', 'Import'], ['browse', 'Browse']].map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'add' && <AddCard deck={deck} />}
      {tab === 'import' && <Import deck={deck} onDone={() => setTab('browse')} />}
      {tab === 'browse' && <Browse deck={deck} />}
      <button className="btn ghost block" style={{ marginTop: 12 }} onClick={onEditDeck}>Deck settings</button>
    </Sheet>
  )
}

function Reverse({ value, onChange }) {
  return (
    <label className="row" style={{ gap: 10, textTransform: 'none', letterSpacing: 0, fontSize: 14, color: 'var(--text)', cursor: 'pointer' }}>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} style={{ width: 20, height: 20 }} />
      Also add the reverse card (back → front)
    </label>
  )
}

function AddCard({ deck }) {
  const [f, setF] = useState({ front: '', back: '', notes: '' })
  const [reverse, setReverse] = useState(() => localStorage.getItem('tracker:reverse') === '1')
  const [added, setAdded] = useState(0)
  const frontRef = useRef(null)
  const lang = langName(deck.lang)
  const add = async () => {
    if (!f.front.trim() || !f.back.trim()) return alert('Front and back are both needed')
    localStorage.setItem('tracker:reverse', reverse ? '1' : '0')
    const n = await insertCards(deck.id, [{ front: f.front.trim(), back: f.back.trim(), notes: f.notes.trim() }], reverse)
    setAdded((a) => a + n)
    setF({ front: '', back: '', notes: '' })
    frontRef.current?.focus()
  }
  return (
    <div className="stack">
      <Field label={`Front${lang ? ` · ${lang}` : ''}`}>
        <div className="row" style={{ gap: 8 }}>
          <input ref={frontRef} value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })} placeholder={deck.lang?.startsWith('es') ? 'el perro' : 'Question'} autoFocus />
          {deck.lang && <button className="iconbtn" style={{ background: 'var(--card2)' }} onClick={() => speak(f.front, deck.lang)} aria-label="Say it"><Volume2 size={18} /></button>}
        </div>
      </Field>
      <Field label="Back"><input value={f.back} onChange={(e) => setF({ ...f, back: e.target.value })} placeholder={deck.lang?.startsWith('es') ? 'the dog' : 'Answer'} onKeyDown={(e) => e.key === 'Enter' && add()} /></Field>
      <Field label="Notes (optional)"><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="example sentence, gender, conjugation…" /></Field>
      <Reverse value={reverse} onChange={setReverse} />
      <button className="btn primary block" onClick={add}>Add card</button>
      {added > 0 && <div className="small muted" style={{ textAlign: 'center' }}>Added {added} card{added === 1 ? '' : 's'} this time</div>}
    </div>
  )
}

function Import({ deck, onDone }) {
  const [text, setText] = useState('')
  const [reverse, setReverse] = useState(false)
  const cards = parseCards(text)
  const go = async () => {
    const n = await insertCards(deck.id, cards, reverse)
    alert(`Imported ${n} cards`)
    setText('')
    onDone()
  }
  return (
    <div className="stack">
      <div className="small muted">One card per line: <code>front ; back</code> (tabs, <code> = </code> or <code> - </code> work too). A third field becomes the note. Pasting from a spreadsheet works.</div>
      <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'el perro ; the dog\nla manzana ; the apple ; feminine\ncorrer ; to run'} />
      <Reverse value={reverse} onChange={setReverse} />
      <button className="btn primary block" disabled={!cards.length} onClick={go}>
        {cards.length ? `Import ${cards.length * (reverse ? 2 : 1)} cards` : 'Paste cards above'}
      </button>
    </div>
  )
}

const STATE = { new: ['New', 'var(--carbs)'], learning: ['Learning', 'var(--danger)'], relearning: ['Relearning', 'var(--danger)'], review: ['Review', 'var(--accent)'] }

function Browse({ deck }) {
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)
  const cards = useQuery(() => {
    let s = supabase.from('cards').select('*').eq('deck_id', deck.id).order('created_at', { ascending: false }).limit(300)
    const term = q.trim().replace(/[,()%*]/g, ' ')
    if (term) s = s.or(`front.ilike.%${term}%,back.ilike.%${term}%`)
    return s
  }, [deck.id, q])

  if (edit) return <EditCard card={edit} deck={deck} onDone={() => setEdit(null)} />
  return (
    <>
      <div className="search" style={{ marginBottom: 8 }}>
        <Search size={18} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search cards" />
      </div>
      {(cards.data ?? []).map((c) => {
        const [label, color] = STATE[c.state] ?? ['', 'var(--muted)']
        return (
          <div key={c.id} className="list-item" onClick={() => setEdit(c)} style={{ cursor: 'pointer', opacity: c.suspended ? 0.45 : 1 }}>
            <div className="grow">
              <div className="title">{c.front}</div>
              <div className="meta">{c.back}</div>
            </div>
            <div style={{ textAlign: 'right', flex: 'none' }}>
              <div className="small" style={{ color, fontWeight: 700 }}>{c.suspended ? 'Suspended' : label}</div>
              {c.state !== 'new' && <div className="small muted">{new Date(c.due) <= new Date() ? 'due' : `in ${fmtWait(c.due)}`}</div>}
            </div>
          </div>
        )
      })}
      {cards.data && !cards.data.length && <div className="empty">{q ? 'No matches' : 'No cards yet'}</div>}
      {cards.data?.length === 300 && <div className="small muted" style={{ textAlign: 'center' }}>Showing newest 300. Search to find others.</div>}
    </>
  )
}

function EditCard({ card, deck, onDone }) {
  const [f, setF] = useState({ front: card.front, back: card.back, notes: card.notes ?? '' })
  const upd = async (values) => { await save(supabase.from('cards').update({ ...values, updated_at: new Date().toISOString() }).eq('id', card.id)); onDone() }
  return (
    <div className="stack">
      <Field label={`Front${deck.lang && !card.reversed ? ` · ${langName(deck.lang)}` : ''}`}><input value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })} /></Field>
      <Field label="Back"><input value={f.back} onChange={(e) => setF({ ...f, back: e.target.value })} /></Field>
      <Field label="Notes"><input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      <div className="small muted">
        {card.reps} reviews · {card.lapses} lapses · interval {Number(card.interval_days)}d · ease {Number(card.ease).toFixed(2)}
      </div>
      <button className="btn primary block" onClick={() => upd({ front: f.front.trim(), back: f.back.trim(), notes: f.notes.trim() || null })}>Save</button>
      <div className="grid2">
        <button className="btn" onClick={() => upd({ suspended: !card.suspended })}>{card.suspended ? 'Unsuspend' : 'Suspend'}</button>
        <button className="btn" onClick={() => confirm('Reset this card to new?') && upd({ state: 'new', due: new Date().toISOString(), interval_days: 0, ease: 2.5, step: 0, reps: 0, lapses: 0 })}>Reset</button>
      </div>
      <div className="grid2">
        <button className="btn ghost" onClick={onDone}>Back</button>
        <button className="btn danger" onClick={async () => { if (confirm('Delete this card?')) { await save(supabase.from('cards').delete().eq('id', card.id)); onDone() } }}>Delete</button>
      </div>
    </div>
  )
}
