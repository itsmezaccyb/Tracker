-- Mark a day's food log as complete. Only complete days count toward calorie/protein averages and habits.
create table public.food_days (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  complete boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
comment on table public.food_days is 'complete = that day''s food is fully logged; only complete days count in averages.';
alter table public.food_days enable row level security;
create policy "own rows" on public.food_days for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter publication supabase_realtime add table public.food_days;

create or replace view public.daily_summary with (security_invoker = true) as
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
  coalesce((select sum(calories_burned) from public.cardio c where c.user_id=d.user_id and c.performed_on=d.day),0) as calories_burned,
  coalesce((select fd.complete from public.food_days fd where fd.user_id=d.user_id and fd.day=d.day), false) as food_complete
from days d;
comment on view public.daily_summary is 'Per-day totals: calories/macros eaten, workouts, cardio. food_complete = day marked fully logged.';
