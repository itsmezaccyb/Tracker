// Built-in exercise library: name → primary muscle group + equipment.
// Used for search and for "similar exercise" swaps. Custom exercises (yours or
// Muse's) live in the `exercises` table and are merged in at runtime.

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Quads', 'Hamstrings', 'Glutes', 'Calves', 'Core']

const L = (muscle, equipment, names) => names.map((name) => ({ name, muscle, equipment }))

export const LIBRARY = [
  ...L('Chest', 'barbell', ['Bench Press', 'Incline Bench Press', 'Decline Bench Press', 'Close-Grip Bench Press']),
  ...L('Chest', 'dumbbell', ['Dumbbell Bench Press', 'Incline Dumbbell Press', 'Dumbbell Fly', 'Incline Dumbbell Fly']),
  ...L('Chest', 'machine', ['Machine Chest Press', 'Pec Deck', 'Cable Fly', 'Low-to-High Cable Fly', 'Smith Machine Bench Press']),
  ...L('Chest', 'bodyweight', ['Push-ups', 'Dips (Chest)']),

  ...L('Back', 'barbell', ['Deadlift', 'Barbell Row', 'Pendlay Row', 'T-Bar Row', 'Rack Pull']),
  ...L('Back', 'dumbbell', ['Dumbbell Row', 'Chest-Supported Dumbbell Row']),
  ...L('Back', 'machine', ['Lat Pulldown', 'Close-Grip Lat Pulldown', 'Seated Cable Row', 'Machine Row', 'Straight-Arm Pulldown']),
  ...L('Back', 'bodyweight', ['Pull-ups', 'Chin-ups', 'Inverted Row']),

  ...L('Shoulders', 'barbell', ['Overhead Press', 'Push Press']),
  ...L('Shoulders', 'dumbbell', ['Dumbbell Shoulder Press', 'Arnold Press', 'Lateral Raise', 'Rear Delt Fly', 'Front Raise']),
  ...L('Shoulders', 'machine', ['Machine Shoulder Press', 'Cable Lateral Raise', 'Reverse Pec Deck', 'Face Pull']),
  ...L('Shoulders', 'barbell', ['Upright Row']),

  ...L('Biceps', 'barbell', ['Barbell Curl', 'EZ-Bar Curl', 'Preacher Curl']),
  ...L('Biceps', 'dumbbell', ['Dumbbell Curl', 'Hammer Curl', 'Incline Dumbbell Curl', 'Concentration Curl']),
  ...L('Biceps', 'machine', ['Cable Curl', 'Machine Preacher Curl']),

  ...L('Triceps', 'machine', ['Tricep Pushdown', 'Rope Pushdown', 'Overhead Cable Extension']),
  ...L('Triceps', 'barbell', ['Skull Crusher', 'JM Press']),
  ...L('Triceps', 'dumbbell', ['Overhead Dumbbell Extension', 'Dumbbell Kickback']),
  ...L('Triceps', 'bodyweight', ['Dips', 'Diamond Push-ups']),

  ...L('Quads', 'barbell', ['Squat', 'Front Squat', 'Smith Machine Squat']),
  ...L('Quads', 'machine', ['Leg Press', 'Hack Squat', 'Leg Extension', 'Pendulum Squat']),
  ...L('Quads', 'dumbbell', ['Goblet Squat', 'Bulgarian Split Squat', 'Walking Lunge', 'Step-up']),

  ...L('Hamstrings', 'barbell', ['Romanian Deadlift', 'Stiff-Leg Deadlift', 'Good Morning']),
  ...L('Hamstrings', 'dumbbell', ['Dumbbell Romanian Deadlift', 'Single-Leg RDL']),
  ...L('Hamstrings', 'machine', ['Lying Leg Curl', 'Seated Leg Curl', 'Nordic Curl']),

  ...L('Glutes', 'barbell', ['Hip Thrust', 'Glute Bridge']),
  ...L('Glutes', 'machine', ['Hip Thrust Machine', 'Cable Kickback', 'Hip Abduction', 'Back Extension']),
  ...L('Glutes', 'dumbbell', ['Sumo Squat', 'Reverse Lunge']),

  ...L('Calves', 'machine', ['Standing Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise']),
  ...L('Calves', 'dumbbell', ['Single-Leg Calf Raise']),

  ...L('Core', 'bodyweight', ['Plank', 'Hanging Leg Raise', 'Crunch', 'Ab Wheel Rollout', 'Dead Bug', 'Side Plank']),
  ...L('Core', 'machine', ['Cable Crunch', 'Pallof Press', 'Machine Crunch']),
]

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

// Merge built-ins with custom rows ({name, muscle, equipment}); custom wins on name clash.
export function catalog(custom = []) {
  const m = new Map(LIBRARY.map((e) => [norm(e.name), e]))
  for (const c of custom) if (c?.name) m.set(norm(c.name), { name: c.name, muscle: c.muscle, equipment: c.equipment, custom: true, id: c.id })
  return [...m.values()]
}

export function findExercise(list, name) {
  if (!name) return null
  const n = norm(name)
  return list.find((e) => norm(e.name) === n)
    // loose match: "Bench" → "Bench Press", "DB Row" style names
    ?? list.find((e) => norm(e.name).includes(n) || n.includes(norm(e.name)))
    ?? null
}

// Similar exercises: same primary muscle, different equipment first, then the rest.
// `explicit` = alternates written into the plan (e.g. by Muse); they come first.
export function alternatives(list, name, explicit = [], limit = 8) {
  const me = findExercise(list, name)
  const out = [...explicit]
  if (me?.muscle) {
    const same = list.filter((e) => e.muscle === me.muscle && norm(e.name) !== norm(me.name))
    same.sort((a, b) => (a.equipment === me.equipment) - (b.equipment === me.equipment))
    for (const e of same) if (!out.some((x) => norm(x) === norm(e.name))) out.push(e.name)
  }
  return out.filter((x) => norm(x) !== norm(name)).slice(0, limit)
}

export const muscleOf = (list, name) => findExercise(list, name)?.muscle ?? null
