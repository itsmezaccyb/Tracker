# Tracker

A home-screen web app (PWA) for workouts, cardio, calories/macros and body weight, backed by Supabase. Muse can read and write the same data.

**Screens**
- **Today:** calorie ring (target + burned − eaten), macro bars, today's plan as a checklist (tap an exercise to log it), quick-log buttons, streak
- **Food:** day-by-day log grouped by meal, quick add, saved foods
- **Train:** active plan (by weekday). Log **one exercise at a time**: it's added to that day's workout automatically. Each exercise suggests **similar swaps** (same muscle group, ~110-exercise built-in library + your custom ones). History, best lifts / estimated 1RM
- **Habits:** year-at-a-glance grid (days × months) for training minutes, miles, calories on target, protein, with streaks
- **Progress:** weight chart with 7-day trend and goal line, this week compared with last week, weigh-in history

Entries Muse adds get a purple **muse** tag. The app updates live when Muse writes.

---

## Setup (about 15 minutes)

### 1. Supabase project (`ktlmyeokxaapalumtnww`)
1. ✅ Schema applied (`supabase/migrations/0001_tracker_schema.sql`).
2. ✅ `muse` edge function deployed (verify JWT off).
3. **Authentication → Email Templates → Magic Link**: add the code to the email so you can sign in from the home-screen app (on iPhone, tapping the link opens Safari instead):
   ```html
   <h2>Your Tracker code: {{ .Token }}</h2>
   <p>Or <a href="{{ .ConfirmationURL }}">tap to sign in</a> in the browser.</p>
   ```
4. **Authentication → URL Configuration**: set *Site URL* to your Vercel URL (after step 2), e.g. `https://tracker-xyz.vercel.app`.
5. Optional, once you've signed in: **Authentication → Sign In / Providers** → turn off *Allow new users to sign up*, so nobody else can create an account.

### 2. Vercel
1. vercel.com → *Add New → Project* → import `itsmezaccyb/Tracker` (Vite is detected automatically).
2. No environment variables needed: `.env.production` already holds the project URL and publishable key (both are public by design; row-level security protects the data).
3. Deploy. Every push to the repo redeploys.

### 3. iPhone
Open the Vercel URL in **Safari** → Share → **Add to Home Screen**. Open the app from your home screen, enter your email, and type the code from the email.

### 4. Muse
See [`muse/MUSE_SETUP.md`](muse/MUSE_SETUP.md).

---

## Local development
```bash
cp .env.example .env.local   # fill in values
npm install
npm run dev
```

## Layout
```
src/App.jsx                  tabs, sheets, auth gate
src/screens/                 Today, Food, Train, Progress, Auth
src/components/forms.jsx     log food / workout / cardio / weight, plan editor, settings
src/components/ui.jsx        ring, charts, sheet, icons
src/lib/data.js              query hook, live sync, helpers
supabase/migrations/         database schema + RLS
supabase/functions/muse/     token-protected API for Muse
muse/                        Muse setup + OpenAPI spec
```

## Apple Health steps
An iPhone Shortcut syncs daily steps every night. Setup: [muse/HEALTH_SYNC.md](muse/HEALTH_SYNC.md).

## Study (flashcards)
The Study tab has Anki-style spaced repetition: decks, Again/Hard/Good/Easy grading, speech for language decks, bulk import (`front ; back` per line), a starter Spanish deck, and a study-days tracker. Muse can add cards with the `add_cards` action.
