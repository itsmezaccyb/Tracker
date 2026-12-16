import { useEffect, useState, useCallback } from 'react'
import { supabase } from './supabase'

// Tiny event bus: anything that changes data calls bump(); every useQuery refetches.
const EVT = 'tracker:data-changed'
export const bump = () => window.dispatchEvent(new Event(EVT))

export function useQuery(fn, deps = []) {
  const [state, setState] = useState({ data: null, error: null, ready: false })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)
  useEffect(() => {
    let live = true
    const load = () =>
      run().then((r) => {
        if (!live) return
        if (r?.error) console.error(r.error)
        setState({ data: r?.data ?? null, error: r?.error ?? null, ready: true })
      })
    load()
    window.addEventListener(EVT, load)
    return () => { live = false; window.removeEventListener(EVT, load) }
  }, [run])
  return { data: state.data, error: state.error, loading: !state.ready }
}

// Live updates: when Muse (or another device) writes, refresh the app.
const TABLES = ['profiles', 'foods', 'food_logs', 'workout_plans', 'plan_days', 'workouts', 'workout_sets', 'cardio', 'body_metrics']
export function useLiveSync(enabled) {
  useEffect(() => {
    if (!enabled) return
    let t
    const soon = () => { clearTimeout(t); t = setTimeout(bump, 250) }
    const ch = supabase.channel('tracker-sync')
    TABLES.forEach((table) => ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon))
    ch.subscribe()
    const vis = () => document.visibilityState === 'visible' && bump()
    document.addEventListener('visibilitychange', vis)
    return () => { supabase.removeChannel(ch); document.removeEventListener('visibilitychange', vis) }
  }, [enabled])
}

export async function save(promise) {
  const r = await promise
  if (r.error) { alert(r.error.message); throw r.error }
  bump()
  return r.data
}

export const sum = (rows, k) => (rows ?? []).reduce((a, r) => a + Number(r[k] || 0), 0)

// "Bench Press 4x6-8 @185 | alt: Dumbbell Bench Press, Machine Chest Press"
//   → { name, sets, reps, weight_lbs, alternates }
export function parseExercise(line) {
  const [main, altPart] = line.split(/\s*\|\s*(?:alt(?:ernates?)?\s*:)?\s*/i)
  const alternates = altPart ? altPart.split(',').map((a) => a.trim()).filter(Boolean) : []
  const m = main.trim().match(/^(.*?)\s+(\d+)\s*[x×]\s*([\d\-–]+)(?:\s*@\s*([\d.]+))?\s*$/i)
  const base = m
    ? { name: m[1].trim(), sets: Number(m[2]), reps: m[3], weight_lbs: m[4] ? Number(m[4]) : null }
    : { name: main.trim(), sets: 3, reps: '10', weight_lbs: null }
  return alternates.length ? { ...base, alternates } : base
}
export const formatExercise = (e) =>
  `${e.name} ${e.sets ?? 3}x${e.reps ?? 10}${e.weight_lbs ? ` @${e.weight_lbs}` : ''}${e.alternates?.length ? ` | alt: ${e.alternates.join(', ')}` : ''}`
