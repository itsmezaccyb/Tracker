// Spaced repetition: a compact take on Anki's scheduler (SM-2 with learning steps).
//
// new → learning (1m, 10m) → review (1d, then interval × ease) ; a lapse → relearning (10m) → review
// Ratings: 1 Again · 2 Hard · 3 Good · 4 Easy

const MIN = 60e3
export const LEARN_STEPS = [1, 10] // minutes
export const RELEARN_STEPS = [10]
export const GRADUATE_DAYS = 1
export const EASY_DAYS = 4
export const LEARN_AHEAD_MIN = 20 // learning cards due within this window stay in the session

const startOfDayPlus = (now, days) => {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  return d.getTime()
}
const fuzz = (days) => (days < 3 ? days : Math.max(1, Math.round(days * (0.95 + Math.random() * 0.1))))

// Returns the column changes for a card after a rating (pass rand=false to preview without fuzz).
export function schedule(card, rating, now = Date.now(), rand = true) {
  const ease = Number(card.ease) || 2.5
  const ivl = Number(card.interval_days) || 0
  const learning = card.state === 'new' || card.state === 'learning'
  const relearning = card.state === 'relearning'
  const base = { reps: (card.reps ?? 0) + 1, updated_at: new Date(now).toISOString() }
  const inMin = (m) => new Date(now + m * MIN).toISOString()
  const toReview = (days, e = ease) => {
    const d = Math.max(1, Math.round(rand ? fuzz(days) : days))
    return { ...base, state: 'review', step: 0, interval_days: d, ease: e, due: new Date(startOfDayPlus(now, d)).toISOString() }
  }

  if (learning || relearning) {
    const steps = relearning ? RELEARN_STEPS : LEARN_STEPS
    const step = card.state === 'new' ? 0 : Math.min(card.step ?? 0, steps.length - 1)
    const st = relearning ? 'relearning' : 'learning'
    if (rating === 1) return { ...base, state: st, step: 0, due: inMin(steps[0]) }
    if (rating === 2) {
      const m = step === 0 && steps.length > 1 ? (steps[0] + steps[1]) / 2 : steps[step] * (step === 0 ? 1.5 : 1)
      return { ...base, state: st, step, due: inMin(m) }
    }
    if (rating === 3) {
      if (step + 1 < steps.length) return { ...base, state: st, step: step + 1, due: inMin(steps[step + 1]) }
      return toReview(relearning ? Math.max(1, ivl) : GRADUATE_DAYS)
    }
    return toReview(relearning ? Math.max(2, ivl + 1) : EASY_DAYS)
  }

  // review
  if (rating === 1)
    return {
      ...base, state: 'relearning', step: 0, lapses: (card.lapses ?? 0) + 1,
      ease: Math.max(1.3, ease - 0.2), interval_days: Math.max(1, Math.round(ivl * 0.25)), due: inMin(RELEARN_STEPS[0]),
    }
  if (rating === 2) return toReview(Math.max(ivl + 1, ivl * 1.2), Math.max(1.3, ease - 0.15))
  if (rating === 3) return toReview(Math.max(ivl + 1, ivl * ease))
  return toReview(Math.max(ivl + 2, ivl * ease * 1.3), ease + 0.15)
}

// "1m", "10m", "1d", "12d", "2.1mo", "1.3y"
export function fmtWait(dueIso, now = Date.now()) {
  const ms = new Date(dueIso).getTime() - now
  const m = ms / MIN
  if (m < 60) return `${Math.max(1, Math.round(m))}m`
  if (m < 60 * 20) return `${Math.round(m / 60)}h`
  const d = Math.max(1, Math.round(ms / 864e5))
  if (d < 31) return `${d}d`
  if (d < 365) return `${(d / 30).toFixed(1).replace(/\.0$/, '')}mo`
  return `${(d / 365).toFixed(1).replace(/\.0$/, '')}y`
}

// Label for a rating button: days for review outcomes, minutes for learning steps.
export function fmtNext(changes, now = Date.now()) {
  if (changes.state !== 'review') return fmtWait(changes.due, now)
  const d = Number(changes.interval_days)
  return d < 31 ? `${d}d` : d < 365 ? `${(d / 30).toFixed(1).replace(/\.0$/, '')}mo` : `${(d / 365).toFixed(1).replace(/\.0$/, '')}y`
}

// Pick the next card from an in-memory session queue.
// Order: learning cards that are due → reviews due → new cards → learning cards due soon (learn ahead).
export function nextCard(queue, now = Date.now()) {
  const due = (c) => new Date(c.due).getTime() <= now
  const lrn = queue.filter((c) => (c.state === 'learning' || c.state === 'relearning'))
  return (
    lrn.filter(due).sort((a, b) => new Date(a.due) - new Date(b.due))[0] ??
    queue.find((c) => c.state === 'review' && due(c)) ??
    queue.find((c) => c.state === 'new') ??
    lrn.sort((a, b) => new Date(a.due) - new Date(b.due))[0] ??
    null
  )
}

// Text-to-speech for language decks (iOS/Safari and Chrome support es-ES, es-MX, …).
export function speak(text, lang) {
  if (!lang || !window.speechSynthesis) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(String(text).replace(/\(.*?\)/g, ''))
  u.lang = lang
  u.rate = 0.9
  const v = window.speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith(lang))
  if (v) u.voice = v
  window.speechSynthesis.speak(u)
}

export const LANGS = [
  ['', 'None'], ['es-ES', 'Spanish (Spain)'], ['es-MX', 'Spanish (Mexico)'], ['fr-FR', 'French'], ['de-DE', 'German'],
  ['it-IT', 'Italian'], ['pt-BR', 'Portuguese'], ['ja-JP', 'Japanese'], ['zh-CN', 'Chinese'], ['ko-KR', 'Korean'],
]

// Parse bulk text: one card per line, "front ; back", "front<TAB>back", "front - back" or "front = back".
// An optional third field becomes notes.
export function parseCards(text) {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const parts = l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : l.includes(' = ') ? l.split(' = ') : l.split(/\s+[-–—]\s+/)
    const [front, back, ...rest] = parts.map((p) => p.trim())
    return front && back ? { front, back, notes: rest.join('; ') || null } : null
  }).filter(Boolean)
}
