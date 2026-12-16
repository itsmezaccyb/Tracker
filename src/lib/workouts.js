import { supabase } from './supabase'
import { bump } from './data'

// Add one exercise's sets to that day's workout.
// Reuses the day's workout (the one for this plan day if there is one, else the latest);
// creates it if the day has none yet. Set numbers continue after any sets already logged
// for the same exercise, so logging "Bench" twice just adds more sets.
export async function addExerciseToDay({ exercise, sets, date, planDay }) {
  const fail = (error) => { alert(error.message); throw error }

  const { data: ws, error: e1 } = await supabase
    .from('workouts').select('id, title, plan_day_id, workout_sets(exercise, set_number)')
    .eq('performed_on', date).order('created_at')
  if (e1) fail(e1)

  let w = (planDay && ws.find((x) => x.plan_day_id === planDay.id)) || ws.at(-1)
  if (!w) {
    const { data, error } = await supabase.from('workouts')
      .insert({ performed_on: date, title: planDay?.title ?? 'Workout', plan_day_id: planDay?.id ?? null })
      .select('id, title, plan_day_id, workout_sets(exercise, set_number)').single()
    if (error) fail(error)
    w = data
  } else if (planDay && !w.plan_day_id) {
    await supabase.from('workouts').update({ plan_day_id: planDay.id, title: w.title === 'Workout' ? planDay.title : w.title }).eq('id', w.id)
  }

  const start = Math.max(0, ...(w.workout_sets ?? []).filter((s) => s.exercise === exercise).map((s) => s.set_number))
  const rows = sets
    .filter((s) => s.reps !== '' || s.weight !== '')
    .map((s, i) => ({
      workout_id: w.id, exercise, set_number: start + i + 1,
      reps: s.reps === '' ? null : Number(s.reps), weight_lbs: s.weight === '' ? null : Number(s.weight),
    }))
  if (rows.length) {
    const { error } = await supabase.from('workout_sets').insert(rows)
    if (error) fail(error)
  }
  bump()
  return w
}

// Sets from the most recent earlier session of this exercise.
export async function lastTime(exercise, beforeDate) {
  const { data } = await supabase
    .from('workout_sets').select('reps, weight_lbs, set_number, workout_id, workouts!inner(performed_on)')
    .eq('exercise', exercise).lt('workouts.performed_on', beforeDate)
    .order('created_at', { ascending: false }).limit(20)
  if (!data?.length) return null
  const wid = data[0].workout_id
  const sets = data.filter((s) => s.workout_id === wid).sort((a, b) => a.set_number - b.set_number)
  return { date: data[0].workouts.performed_on, sets }
}
