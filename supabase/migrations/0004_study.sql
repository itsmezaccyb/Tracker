-- Flashcards with spaced repetition (Anki-style), plus a per-day study log.

create table public.decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  description text,
  lang text,                         -- BCP-47 code of the card FRONT, e.g. 'es-ES' (used for text-to-speech)
  new_per_day integer not null default 20,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
comment on table public.decks is 'Flashcard decks. lang = language of the card front (e.g. es-ES); reversed cards have it on the back.';

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  deck_id uuid not null references public.decks on delete cascade,
  front text not null,
  back text not null,
  notes text,
  reversed boolean not null default false, -- true = front is the translation, back is in the deck language
  state text not null default 'new' check (state in ('new', 'learning', 'review', 'relearning')),
  due timestamptz not null default now(),
  interval_days numeric not null default 0,
  ease numeric not null default 2.5,
  step integer not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.cards is 'Flashcards. Scheduling columns (state, due, interval_days, ease, step, reps, lapses) are managed by the app; new cards only need deck_id, front, back.';
create index cards_deck_due on public.cards (deck_id, due);
create index cards_user on public.cards (user_id);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id uuid not null references public.cards on delete cascade,
  deck_id uuid not null references public.decks on delete cascade,
  rating smallint not null check (rating between 1 and 4), -- 1 again, 2 hard, 3 good, 4 easy
  prev_state text not null,
  interval_days numeric,
  duration_ms integer,
  reviewed_on date not null default current_date,           -- the user's local date
  reviewed_at timestamptz not null default now()
);
create index reviews_user_day on public.reviews (user_id, reviewed_on);
create index reviews_card on public.reviews (card_id);
create index reviews_deck on public.reviews (deck_id);

alter table public.decks enable row level security;
alter table public.cards enable row level security;
alter table public.reviews enable row level security;
create policy "own rows" on public.decks for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.cards for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.reviews for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Days studied (for the habit grid / streaks)
create view public.study_days with (security_invoker = true) as
select user_id, reviewed_on as day, count(*)::int as reviews, count(distinct card_id)::int as cards,
       coalesce(sum(duration_ms), 0)::bigint as duration_ms
from public.reviews group by user_id, reviewed_on;

-- Counts per deck (new / learning due / review due)
create view public.deck_stats with (security_invoker = true) as
select d.id as deck_id, d.user_id,
       count(c.id)::int as total,
       (count(c.id) filter (where c.state = 'new' and not c.suspended))::int as new_count,
       (count(c.id) filter (where c.state in ('learning', 'relearning') and c.due <= now() and not c.suspended))::int as learn_due,
       (count(c.id) filter (where c.state = 'review' and c.due <= now() and not c.suspended))::int as review_due
from public.decks d left join public.cards c on c.deck_id = d.id
group by d.id, d.user_id;

alter publication supabase_realtime add table public.decks, public.cards, public.reviews;
