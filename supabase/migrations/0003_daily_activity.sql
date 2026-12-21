-- Daily activity synced from Apple Health (via an iOS Shortcut → muse function, action "health_sync").
-- One row per day; each sync overwrites that day's totals.
create table public.daily_activity (
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  day          date not null,
  steps        integer,
  active_kcal  integer,
  distance_mi  numeric(6,2),
  source       text not null default 'apple_health',
  updated_at   timestamptz not null default now(),
  primary key (user_id, day)
);
comment on table public.daily_activity is 'Per-day steps / active calories / walking+running distance (miles) synced from Apple Health.';

alter table public.daily_activity enable row level security;
create policy "own rows" on public.daily_activity for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter publication supabase_realtime add table public.daily_activity;

alter table public.profiles add column if not exists steps_target integer default 10000;
