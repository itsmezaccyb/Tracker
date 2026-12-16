-- Tracker schema: workouts, cardio, food, body metrics, goals.
-- Every table has user_id defaulting to the logged-in user, and row level
-- security so each user only ever sees their own rows.
-- Units: pounds (lbs), miles (mi), inches (in), minutes (min), kcal.

-- ───────────────────────── profile / goals ─────────────────────────
create table public.profiles (
  user_id        uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name   text,
  calorie_target integer default 2200,
  protein_target integer default 180,   -- grams
  carbs_target   integer default 200,   -- grams
  fat_target     integer default 70,    -- grams
  goal_weight_lbs numeric(5,1),
  updated_at     timestamptz not null default now()
);
comment on table public.profiles is 'One row per user: daily calorie/macro targets and goal weight (lbs).';

-- ───────────────────────── food ─────────────────────────
create table public.foods (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null,
  serving    text,                       -- e.g. "1 cup", "200 g"
  calories   integer not null default 0,
  protein_g  numeric(6,1) not null default 0,
  carbs_g    numeric(6,1) not null default 0,
  fat_g      numeric(6,1) not null default 0,
  created_at timestamptz not null default now()
);
comment on table public.foods is 'Saved foods/meals that can be re-logged quickly. Macros are per serving.';

create table public.food_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  logged_on  date not null default current_date,
  meal       text not null default 'snack' check (meal in ('breakfast','lunch','dinner','snack')),
  name       text not null,
  servings   numeric(5,2) not null default 1,
  calories   integer not null default 0,     -- total for this entry (already multiplied by servings)
  protein_g  numeric(6,1) not null default 0,
  carbs_g    numeric(6,1) not null default 0,
  fat_g      numeric(6,1) not null default 0,
  food_id    uuid references public.foods on delete set null,
  notes      text,
  source     text not null default 'app',    -- 'app' or 'muse'
  created_at timestamptz not null default now()
);
comment on table public.food_logs is 'Everything eaten. One row per food entry. calories/macros are totals for the entry.';
create index food_logs_user_day on public.food_logs (user_id, logged_on);

-- ───────────────────────── workout plan ─────────────────────────
create table public.workout_plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null,                 -- e.g. "Push / Pull / Legs"
  description text,
  active      boolean not null default true, -- the app shows the active plan
  created_at  timestamptz not null default now()
);
comment on table public.workout_plans is 'A training program. Only one should be active=true at a time.';

create table public.plan_days (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  plan_id     uuid not null references public.workout_plans on delete cascade,
  day_of_week smallint check (day_of_week between 0 and 6), -- 0=Sunday … 6=Saturday, null = unscheduled
  title       text not null,                 -- e.g. "Push"
  exercises   jsonb not null default '[]',   -- [{"name":"Bench Press","sets":4,"reps":"6-8","weight_lbs":185,"notes":""}]
  position    smallint not null default 0,
  created_at  timestamptz not null default now()
);
comment on table public.plan_days is 'Days inside a plan. exercises is a JSON array of {name, sets, reps, weight_lbs, notes}.';

-- ───────────────────────── workouts done ─────────────────────────
create table public.workouts (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  performed_on date not null default current_date,
  title        text not null,
  plan_day_id  uuid references public.plan_days on delete set null,
  duration_min integer,
  notes        text,
  source       text not null default 'app',
  created_at   timestamptz not null default now()
);
comment on table public.workouts is 'A completed strength session. Sets live in workout_sets.';
create index workouts_user_day on public.workouts (user_id, performed_on);

create table public.workout_sets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  workout_id  uuid not null references public.workouts on delete cascade,
  exercise    text not null,
  set_number  smallint not null default 1,
  reps        smallint,
  weight_lbs  numeric(6,1),
  rpe         numeric(3,1),
  created_at  timestamptz not null default now()
);
comment on table public.workout_sets is 'Individual sets of a workout.';
create index workout_sets_workout on public.workout_sets (workout_id);

create table public.cardio (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  performed_on    date not null default current_date,
  activity        text not null,             -- run, walk, bike, row, swim, other
  duration_min    numeric(6,1),
  distance_mi     numeric(6,2),
  calories_burned integer,
  avg_hr          smallint,
  steps           integer,
  notes           text,
  source          text not null default 'app',
  created_at      timestamptz not null default now()
);
comment on table public.cardio is 'Cardio / activity sessions. Distance in miles.';
create index cardio_user_day on public.cardio (user_id, performed_on);

-- ───────────────────────── body ─────────────────────────
create table public.body_metrics (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  measured_on  date not null default current_date,
  weight_lbs   numeric(5,1),
  body_fat_pct numeric(4,1),
  waist_in     numeric(4,1),
  notes        text,
  source       text not null default 'app',
  created_at   timestamptz not null default now()
);
comment on table public.body_metrics is 'Weigh-ins and measurements. Weight in lbs, waist in inches.';
create index body_metrics_user_day on public.body_metrics (user_id, measured_on);

-- ───────────────────────── row level security ─────────────────────────
do $$
declare t text;
begin
  foreach t in array array['profiles','foods','food_logs','workout_plans','plan_days',
                           'workouts','workout_sets','cardio','body_metrics']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "own rows" on public.%I for all to authenticated
                     using ((select auth.uid()) = user_id)
                     with check ((select auth.uid()) = user_id)$p$, t);
  end loop;
end $$;

-- ───────────────────────── daily summary view ─────────────────────────
create view public.daily_summary with (security_invoker = true) as
with days as (
  select user_id, logged_on as day from public.food_logs
  union select user_id, performed_on from public.workouts
  union select user_id, performed_on from public.cardio
)
select d.user_id, d.day,
  coalesce((select sum(calories)  from public.food_logs f where f.user_id=d.user_id and f.logged_on=d.day),0) as calories,
  coalesce((select sum(protein_g) from public.food_logs f where f.user_id=d.user_id and f.logged_on=d.day),0) as protein_g,
  coalesce((select sum(carbs_g)   from public.food_logs f where f.user_id=d.user_id and f.logged_on=d.day),0) as carbs_g,
  coalesce((select sum(fat_g)     from public.food_logs f where f.user_id=d.user_id and f.logged_on=d.day),0) as fat_g,
  (select count(*) from public.workouts w where w.user_id=d.user_id and w.performed_on=d.day) as workouts,
  (select count(*) from public.cardio c   where c.user_id=d.user_id and c.performed_on=d.day) as cardio_sessions,
  coalesce((select sum(calories_burned) from public.cardio c where c.user_id=d.user_id and c.performed_on=d.day),0) as calories_burned
from days d;
comment on view public.daily_summary is 'Per-day totals: calories/macros eaten, workouts, cardio.';

-- Create a profile row automatically when someone signs up.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
-- Only the trigger should run this, never the public API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Indexes on foreign keys / per-user lookups.
create index foods_user on public.foods (user_id);
create index food_logs_food on public.food_logs (food_id);
create index workout_plans_user on public.workout_plans (user_id);
create index plan_days_plan on public.plan_days (plan_id);
create index plan_days_user on public.plan_days (user_id);
create index workouts_plan_day on public.workouts (plan_day_id);
create index workout_sets_user on public.workout_sets (user_id);

-- Live updates in the app when Muse writes something.
alter publication supabase_realtime add table
  public.profiles, public.foods, public.food_logs, public.workout_plans, public.plan_days,
  public.workouts, public.workout_sets, public.cardio, public.body_metrics;
