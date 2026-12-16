-- Custom exercises (yours or Muse's), merged with the app's built-in library.
-- muscle drives the "similar exercise" swaps.
create table public.exercises (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null,
  muscle     text check (muscle in ('Chest','Back','Shoulders','Biceps','Triceps','Quads','Hamstrings','Glutes','Calves','Core')),
  equipment  text,               -- barbell, dumbbell, machine, bodyweight, other
  notes      text,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
comment on table public.exercises is 'Custom exercises with primary muscle group. Built-in library lives in the app; add here for anything missing.';
create index exercises_user on public.exercises (user_id);
create index workout_sets_exercise on public.workout_sets (user_id, exercise);

alter table public.exercises enable row level security;
create policy "own rows" on public.exercises for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.exercises;

comment on table public.plan_days is 'Days inside a plan. exercises is a JSON array of {name, sets, reps, weight_lbs, notes, alternates: [names]}.';
