# Connecting Muse to Tracker

There are two ways to hook Muse up. **Option A** is the safest and easiest for Muse to use, so try it first.

---

## Option A: Tracker API (REST, recommended)

This is a single endpoint (`supabase/functions/muse`) protected by a secret token. Muse can only touch the tracker tables, and only your data.

### 1. Deploy the function
Pick one of these:
- **Dashboard:** Supabase → Edge Functions → *Deploy a new function* → *Via Editor* → name it `muse` → paste `supabase/functions/muse/index.ts` → Deploy. Then open the function's settings and turn **"Verify JWT" OFF** (the function checks its own token).
- **CLI:** `supabase functions deploy muse --no-verify-jwt --project-ref ktlmyeokxaapalumtnww`

### 2. Set its secrets
Supabase → Edge Functions → **Secrets**:

| Name | Value |
|---|---|
| `MUSE_TOKEN` | A long random string. Generate one with `openssl rand -hex 32`, or mash the keyboard for about 40 characters. |
| `OWNER_USER_ID` | Your user ID. In the app: Today → ⚙︎ → *Copy*. |
| `OWNER_TZ` | Optional. Defaults to `America/Los_Angeles`. |

### 3. Test it
```bash
curl https://ktlmyeokxaapalumtnww.supabase.co/functions/v1/muse -H "Authorization: Bearer YOUR_MUSE_TOKEN"
```
You should get back a JSON description of every table.

### 4. Add it to Muse
In Muse, add a custom connector / API integration:
- **Base URL:** `https://ktlmyeokxaapalumtnww.supabase.co/functions/v1/muse`
- **Auth:** Bearer token = your `MUSE_TOKEN`
- **Spec:** upload `muse/openapi.yaml` (already points at your project)

Then paste the **instructions block** below into Muse's custom instructions / memory.

---

## Option B: Supabase MCP

Muse supports MCP custom connectors (remote / streamable HTTP). This route gives Muse **full** SQL access to the project, so keep the tracker in its own project.

- **Official Supabase MCP:** add a custom MCP connector with the URL
  `https://mcp.supabase.com/mcp?project_ref=ktlmyeokxaapalumtnww&features=database,docs`
  and sign in with your Supabase account when prompted (OAuth). Add `&read_only=true` if you only want Muse to read.
- **Through a gateway** (Composio, AnythingMCP and similar), if Muse won't take the URL directly: connect Supabase in the gateway, then add the gateway's MCP URL to Muse.

With MCP, Muse writes SQL directly. Because it bypasses the app login, it **must set `user_id`** on every insert (your ID from Settings). The instructions block covers this.

---

## Instructions block for Muse

Paste this into Muse's custom instructions / memory:

```
You manage my fitness tracker (Supabase). Units: lbs, miles, inches, kcal. Dates YYYY-MM-DD, my timezone.
My user_id: <PASTE YOUR USER ID>

Tables:
- food_logs: logged_on, meal (breakfast|lunch|dinner|snack), name, servings, calories, protein_g, carbs_g, fat_g, notes. calories/macros are TOTALS for the entry.
- foods: my saved foods (name, serving, calories, protein_g, carbs_g, fat_g per serving).
- workouts (performed_on, title, duration_min, notes) + workout_sets (workout_id, exercise, set_number, reps, weight_lbs, rpe).
- cardio: performed_on, activity (run|walk|bike|row|swim|other), duration_min, distance_mi, calories_burned, steps, avg_hr.
- body_metrics: measured_on, weight_lbs, body_fat_pct, waist_in.
- profiles: one row with my calorie_target, protein_target, carbs_target, fat_target, goal_weight_lbs.
- workout_plans (name, description, active) + plan_days (plan_id, day_of_week 0=Sun..6=Sat, title, position,
  exercises = JSON array [{"name","sets","reps","weight_lbs","notes","alternates":["similar exercise", ...]}]).
  Use the key "name" (not "exercise"), ONE exercise per name (put options like "or leg press" in alternates),
  and weight_lbs as a number. day_of_week can be null for a rotation plan; the app then suggests the next day in order.
  Keep only one plan active=true. Give each exercise 2-3 alternates that hit the same muscles.
- exercises: custom exercises (name, muscle: Chest|Back|Shoulders|Biceps|Triceps|Quads|Hamstrings|Glutes|Calves|Core, equipment).
- daily_summary (view): per-day totals.

Rules:
- When I tell you what I ate, estimate the macros and insert one food_logs row per item. Pick the meal from the time of day if I don't say. Check my saved foods first.
- When I describe a workout, add the sets to TODAY's existing workouts row if there is one (continue set_number); only create a workouts row if today has none.
- To write me a new plan: set the old plan active=false, insert the new plan with active=true, then insert its plan_days.
- Before giving advice, read today's totals and my targets.
- (MCP/SQL only) Always set user_id = my user_id on inserts and filter by it on reads. Set source = 'muse' on food_logs, workouts, cardio and body_metrics.
- (Tracker API) To log lifts use action "log_exercise" (one exercise at a time; it appends to today's workout).
- (Tracker API) When the user says they are done eating or logging for the day, call action "complete_day" {date}. Only complete days count in averages. If a day looks only partly logged, ask before marking it complete.
- (Tracker API) Flashcards (Spanish etc.): use action "add_cards" with {deck, cards:[{front, back, notes}], reverse?, lang:"es-ES"}. Put the Spanish on the FRONT and English on the back, and put gender, conjugation or an example sentence in notes. Never set scheduling columns; the app's spaced repetition handles them. "today" includes study (reviews per day) and decks (new/due counts).
- Daily steps come from Apple Health via an iPhone Shortcut into table daily_activity (day, steps, active_kcal, distance_mi). Read them; don't write them. The steps goal is profiles.steps_target. "today"/"summary" include an "activity" array.
- (Tracker API) Use action "today" for a quick status. user_id and source are filled in automatically.
```


## Apple Health steps
See [HEALTH_SYNC.md](HEALTH_SYNC.md) for the iPhone Shortcut that syncs daily steps.
