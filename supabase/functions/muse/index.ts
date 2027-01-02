// Muse API: a small, token-protected door into the tracker tables.
//
// Auth:  header  "Authorization: Bearer <MUSE_TOKEN>"   (or "x-muse-token: <MUSE_TOKEN>")
// Secrets required on the function: MUSE_TOKEN, OWNER_USER_ID
//
//   GET  /muse                → JSON description of every table and action
//   POST /muse  { "action": "...", "table": "...", ... }
//
// actions:
//   select  { table, filters?, order?, limit? }       filters: {"logged_on":"2026-12-09"} or {"logged_on":{"gte":"2026-12-01"}}
//   insert  { table, rows: {...} | [{...}] }
//   update  { table, id, values: {...} }
//   delete  { table, id }
//   summary { from?, to? }                            daily totals + targets
//   today   {}                                        everything for today in one call
//   log_exercise { exercise, sets: [{reps, weight_lbs}], date? }   append to that day's workout (creates it if needed)
//   health_sync  { date?, steps?, active_kcal?, distance_mi? }       Apple Health daily totals (overwrites that day)
//                { date, metric: "steps"|"active_kcal"|"distance_mi", value }   one metric at a time (iOS Shortcut)
//                past days keep the larger of old/new value unless replace: true
//   complete_day { date?, complete? }                 mark a day's food as fully logged (only complete days count in averages)
//   add_cards    { deck, cards: [{front, back, notes?}], reverse?, lang? }  flashcards; creates the deck if missing
//
// user_id is always forced to OWNER_USER_ID, so Muse can only touch the owner's data.

import { createClient } from "npm:@supabase/supabase-js@2";

const TABLES: Record<string, { description: string; columns: Record<string, string> }> = {
  profiles: {
    description: "Daily targets and goal weight. Exactly one row. Use update with id = owner user id, or action=insert is ignored.",
    columns: {
      calorie_target: "integer kcal/day", protein_target: "integer g/day", carbs_target: "integer g/day",
      fat_target: "integer g/day", goal_weight_lbs: "number", steps_target: "integer steps/day (default 10000)", display_name: "text",
    },
  },
  food_logs: {
    description: "Food eaten. One row per item. calories/macros are TOTALS for the entry.",
    columns: {
      logged_on: "date YYYY-MM-DD (default today)", meal: "breakfast|lunch|dinner|snack",
      name: "text (required)", servings: "number (default 1)", calories: "integer", protein_g: "number",
      carbs_g: "number", fat_g: "number", food_id: "uuid of saved food (optional)", notes: "text",
    },
  },
  food_days: {
    description: "Marks a day's food log as complete (fully logged). Only complete days count toward calorie/protein averages. Use action complete_day.",
    columns: { day: "date", complete: "boolean" },
  },
  foods: {
    description: "Saved foods / meals for quick re-logging. Macros per serving.",
    columns: { name: "text (required)", serving: "text e.g. '1 cup'", calories: "integer", protein_g: "number", carbs_g: "number", fat_g: "number" },
  },
  workout_plans: {
    description: "Training programs. Keep only one active=true.",
    columns: { name: "text (required)", description: "text", active: "boolean" },
  },
  plan_days: {
    description: "Days of a plan. day_of_week 0=Sun..6=Sat. exercises = [{name, sets, reps, weight_lbs, notes, alternates: [similar exercise names]}].",
    columns: { plan_id: "uuid (required)", day_of_week: "0-6 or null", title: "text (required)", exercises: "json array", position: "integer order" },
  },
  exercises: {
    description: "Custom exercises (the app has a built-in library of ~110 common ones). Add one here with its muscle so the app can suggest similar swaps.",
    columns: { name: "text (required, unique)", muscle: "Chest|Back|Shoulders|Biceps|Triceps|Quads|Hamstrings|Glutes|Calves|Core", equipment: "barbell|dumbbell|machine|bodyweight|other", notes: "text" },
  },
  workouts: {
    description: "Completed strength sessions. One per day is typical: append new workout_sets to today's workout instead of creating another.",
    columns: { performed_on: "date", title: "text (required)", plan_day_id: "uuid optional", duration_min: "integer", notes: "text" },
  },
  workout_sets: {
    description: "Sets for a workout.",
    columns: { workout_id: "uuid (required)", exercise: "text (required)", set_number: "integer", reps: "integer", weight_lbs: "number", rpe: "number" },
  },
  cardio: {
    description: "Cardio / activity sessions.",
    columns: {
      performed_on: "date", activity: "run|walk|bike|row|swim|other (required)", duration_min: "number",
      distance_mi: "number", calories_burned: "integer", avg_hr: "integer", steps: "integer", notes: "text",
    },
  },
  daily_activity: {
    description: "Per-day totals synced from Apple Health (read-only for Muse; written by the phone's Shortcut). Primary key (user_id, day).",
    columns: { day: "date", steps: "integer", active_kcal: "integer", distance_mi: "number" },
  },
  decks: {
    description: "Flashcard decks (spaced repetition, like Anki). Prefer action add_cards, which creates decks by name.",
    columns: { name: "text (required, unique)", description: "text", lang: "BCP-47 language of the card front, e.g. es-ES (for speech)", new_per_day: "integer (default 20)" },
  },
  cards: {
    description: "Flashcards. Only set deck_id, front, back, notes (and reversed). The app manages scheduling columns: state, due, interval_days, ease, step, reps, lapses.",
    columns: { deck_id: "uuid (required)", front: "text (required)", back: "text (required)", notes: "text", reversed: "boolean (front is the translation)", suspended: "boolean" },
  },
  body_metrics: {
    description: "Weigh-ins / measurements.",
    columns: { measured_on: "date", weight_lbs: "number", body_fat_pct: "number", waist_in: "number", notes: "text" },
  },
};
const WITH_SOURCE = new Set(["food_logs", "workouts", "cardio", "body_metrics"]);
const OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike"]);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-muse-token, content-type, apikey",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { ...cors, "Content-Type": "application/json" } });

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  const TOKEN = Deno.env.get("MUSE_TOKEN") ?? "";
  const OWNER = Deno.env.get("OWNER_USER_ID") ?? "";
  if (!TOKEN || !OWNER) return json({ error: "Function not configured: set MUSE_TOKEN and OWNER_USER_ID secrets." }, 500);

  const given = req.headers.get("x-muse-token") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!timingSafeEqual(given, TOKEN)) return json({ error: "unauthorized" }, 401);

  if (req.method === "GET") {
    return json({
      about: "Tracker API for Muse. Units: lbs, miles, inches, kcal. Dates YYYY-MM-DD. POST JSON with an action.",
      actions: {
        today: {}, summary: { from: "date?", to: "date?" },
        health_sync: { date: "date? (default today)", steps: "number?", active_kcal: "number?", distance_mi: "number?", or: "{date, metric, value}" },
        complete_day: { date: "date? (default today)", complete: "boolean? (default true)", note: "Call when the user says they're done logging food for the day." },
        add_cards: { deck: "deck name (created if missing)", cards: "[{front, back, notes?}] front = target language (e.g. Spanish)", reverse: "boolean? also add back→front cards", lang: "e.g. es-ES, only used when creating the deck" },
        log_exercise: { exercise: "name", sets: "[{reps, weight_lbs}]", date: "date? (default today)", note: "Preferred way to log lifts: adds to that day's workout." },
        select: { table: "name", filters: "{col: value | {op: value}} ops: eq,neq,gt,gte,lt,lte,like,ilike", order: "col or -col", limit: "number" },
        insert: { table: "name", rows: "object or array" },
        update: { table: "name", id: "uuid", values: "object" },
        delete: { table: "name", id: "uuid" },
      },
      tables: TABLES,
    });
  }
  if (req.method !== "POST") return json({ error: "use GET or POST" }, 405);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "body must be JSON" }, 400); }

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: Deno.env.get("OWNER_TZ") ?? "America/Los_Angeles" }).format(new Date());
  const { action, table } = body ?? {};

  if (action === "today" || action === "summary") {
    const from = action === "today" ? today : body.from ?? today;
    const to = action === "today" ? today : body.to ?? today;
    const [profile, days, food, workouts, cardio, weight, activity, study, decks, deckStats] = await Promise.all([
      db.from("profiles").select("*").eq("user_id", OWNER).maybeSingle(),
      db.from("daily_summary").select("*").eq("user_id", OWNER).gte("day", from).lte("day", to).order("day"),
      action === "today" ? db.from("food_logs").select("*").eq("user_id", OWNER).eq("logged_on", today).order("created_at") : null,
      action === "today" ? db.from("workouts").select("*, workout_sets(*)").eq("user_id", OWNER).eq("performed_on", today) : null,
      action === "today" ? db.from("cardio").select("*").eq("user_id", OWNER).eq("performed_on", today) : null,
      db.from("body_metrics").select("measured_on, weight_lbs").eq("user_id", OWNER).not("weight_lbs", "is", null)
        .order("measured_on", { ascending: false }).limit(1).maybeSingle(),
      db.from("daily_activity").select("day, steps, active_kcal, distance_mi").eq("user_id", OWNER).gte("day", from).lte("day", to).order("day"),
      db.from("study_days").select("day, reviews").eq("user_id", OWNER).gte("day", from).lte("day", to).order("day"),
      db.from("decks").select("id, name").eq("user_id", OWNER),
      db.from("deck_stats").select("deck_id, total, new_count, learn_due, review_due").eq("user_id", OWNER),
    ]);
    const deckList = (decks.data ?? []).map((d: any) => ({ name: d.name, ...((deckStats.data ?? []).find((x: any) => x.deck_id === d.id) ?? {}), deck_id: undefined }));
    return json({
      date: today, targets: profile.data, days: days.data ?? [], latest_weight: weight.data, activity: activity.data ?? [], study: study.data ?? [], decks: deckList,
      ...(action === "today" ? { food_logs: food?.data, workouts: workouts?.data, cardio: cardio?.data } : {}),
    });
  }

  if (action === "health_sync") {
    // Lenient parsing: Shortcuts may send "8,432", "3.1 mi", or dates like "Dec 20, 2026".
    const num = (v: unknown) => {
      if (v === null || v === undefined || v === "") return undefined;
      const n = Number(String(v).replace(/,/g, "").match(/-?\d+(\.\d+)?/)?.[0]);
      return Number.isFinite(n) ? n : undefined;
    };
    const day = (v: unknown) => {
      if (!v) return today;
      const s = String(v).trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      const d = new Date(s.replace(/\s+at\s+/i, " "));
      return isNaN(d.getTime()) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: Deno.env.get("OWNER_TZ") ?? "America/Los_Angeles" }).format(d);
    };
    const METRICS: Record<string, string> = { steps: "steps", step: "steps", active_kcal: "active_kcal", active_energy: "active_kcal", activeenergy: "active_kcal", distance_mi: "distance_mi", distance: "distance_mi" };
    const entries = Array.isArray(body.days) ? body.days : [body];
    const saved = [];
    for (const e of entries) {
      const d = day(e.date ?? e.day);
      if (!d) return json({ error: `bad date '${e.date}'` }, 400);
      const row: Record<string, unknown> = { user_id: OWNER, day: d, source: "apple_health", updated_at: new Date().toISOString() };
      if (e.metric) {
        const col = METRICS[String(e.metric).toLowerCase().replace(/[^a-z_]/g, "")];
        if (!col) return json({ error: `unknown metric '${e.metric}' (use steps, active_kcal, distance_mi)` }, 400);
        row[col] = num(e.value);
      } else {
        for (const k of ["steps", "active_kcal", "distance_mi"]) if (num(e[k]) !== undefined) row[k] = num(e[k]);
      }
      for (const k of ["steps", "active_kcal"]) if (typeof row[k] === "number") row[k] = Math.round(row[k] as number);
      if (Object.keys(row).length <= 4) return json({ error: "nothing to save: send steps, active_kcal or distance_mi" }, 400);
      // Totals only grow during a day, so for past days keep the larger number: a Shortcut that grabs
      // "the last 48 hours" sees a partial first day and must not overwrite the full total. replace:true overrides.
      if (d < today && !body.replace && !e.replace) {
        const { data: old } = await db.from("daily_activity").select("steps, active_kcal, distance_mi").eq("user_id", OWNER).eq("day", d).maybeSingle();
        for (const k of ["steps", "active_kcal", "distance_mi"]) if (typeof row[k] === "number" && old?.[k] != null && Number(old[k]) > (row[k] as number)) row[k] = Number(old[k]);
      }
      const { data, error } = await db.from("daily_activity").upsert(row, { onConflict: "user_id,day" }).select().single();
      if (error) return json({ error: error.message }, 400);
      saved.push(data);
    }
    return json({ ok: true, saved });
  }

  if (action === "complete_day") {
    const day = body.date ?? today;
    const { data, error } = await db.from("food_days")
      .upsert({ user_id: OWNER, day, complete: body.complete ?? true, updated_at: new Date().toISOString() }, { onConflict: "user_id,day" })
      .select().single();
    return error ? json({ error: error.message }, 400) : json({ ok: true, data });
  }

  if (action === "add_cards") {
    const name = String(body.deck ?? "").trim();
    const cards = (Array.isArray(body.cards) ? body.cards : []).filter((c: any) => c?.front && c?.back);
    if (!name || !cards.length) return json({ error: "deck (name) and cards [{front, back}] required" }, 400);
    let { data: deck } = await db.from("decks").select("id, name").eq("user_id", OWNER).eq("name", name).maybeSingle();
    if (!deck) {
      const r = await db.from("decks").insert({ user_id: OWNER, name, lang: body.lang ?? null, description: body.description ?? null }).select("id, name").single();
      if (r.error) return json({ error: r.error.message }, 400);
      deck = r.data;
    }
    const rows = cards.flatMap((c: any) => {
      const base = { user_id: OWNER, deck_id: deck!.id, front: String(c.front).trim(), back: String(c.back).trim(), notes: c.notes ?? null };
      return body.reverse ? [base, { ...base, front: base.back, back: base.front, reversed: true }] : [base];
    });
    const { error } = await db.from("cards").insert(rows);
    return error ? json({ error: error.message }, 400) : json({ ok: true, deck, added: rows.length });
  }

  if (action === "log_exercise") {
    const date = body.date ?? today;
    const sets = Array.isArray(body.sets) ? body.sets : [];
    if (!body.exercise || !sets.length) return json({ error: "exercise and sets required" }, 400);
    const { data: ws, error: e1 } = await db.from("workouts").select("id, workout_sets(exercise, set_number)")
      .eq("user_id", OWNER).eq("performed_on", date).order("created_at");
    if (e1) return json({ error: e1.message }, 400);
    let w = ws?.at(-1);
    if (!w) {
      const { data, error } = await db.from("workouts").insert({ user_id: OWNER, performed_on: date, title: body.title ?? "Workout", source: "muse" })
        .select("id, workout_sets(exercise, set_number)").single();
      if (error) return json({ error: error.message }, 400);
      w = data;
    }
    const start = Math.max(0, ...(w.workout_sets ?? []).filter((x: any) => x.exercise === body.exercise).map((x: any) => x.set_number));
    const rows = sets.map((x: any, i: number) => ({
      user_id: OWNER, workout_id: w.id, exercise: body.exercise, set_number: start + i + 1,
      reps: x.reps ?? null, weight_lbs: x.weight_lbs ?? x.weight ?? null, rpe: x.rpe ?? null,
    }));
    const { data, error } = await db.from("workout_sets").insert(rows).select();
    return error ? json({ error: error.message }, 400) : json({ workout_id: w.id, data });
  }

  if (!TABLES[table]) return json({ error: `unknown table '${table}'`, tables: Object.keys(TABLES) }, 400);
  const pk = table === "profiles" ? "user_id" : "id";

  if (action === "select") {
    let q = db.from(table).select(table === "workouts" ? "*, workout_sets(*)" : "*").eq("user_id", OWNER);
    for (const [col, v] of Object.entries(body.filters ?? {})) {
      if (v && typeof v === "object") {
        for (const [op, val] of Object.entries(v as Record<string, unknown>)) {
          if (!OPS.has(op)) return json({ error: `bad operator ${op}` }, 400);
          q = (q as any)[op](col, val);
        }
      } else q = q.eq(col, v as any);
    }
    if (body.order) {
      const desc = String(body.order).startsWith("-");
      q = q.order(String(body.order).replace(/^-/, ""), { ascending: !desc });
    }
    q = q.limit(Math.min(Number(body.limit) || 100, 1000));
    const { data, error } = await q;
    return error ? json({ error: error.message }, 400) : json({ data });
  }

  if (action === "insert") {
    if (table === "profiles") return json({ error: "profiles has one row; use update with id = owner id" }, 400);
    const rows = (Array.isArray(body.rows) ? body.rows : [body.rows]).filter(Boolean).map((r: any) => {
      const { id: _id, user_id: _u, ...rest } = r;
      return { ...rest, user_id: OWNER, ...(WITH_SOURCE.has(table) ? { source: "muse" } : {}) };
    });
    if (!rows.length) return json({ error: "rows required" }, 400);
    const { data, error } = await db.from(table).insert(rows).select();
    return error ? json({ error: error.message }, 400) : json({ data });
  }

  if (action === "update") {
    const id = table === "profiles" ? OWNER : body.id;
    if (!id || !body.values) return json({ error: "id and values required" }, 400);
    const { id: _i, user_id: _u, ...values } = body.values;
    if (table === "profiles") values.updated_at = new Date().toISOString();
    const { data, error } = await db.from(table).update(values).eq(pk, id).eq("user_id", OWNER).select();
    return error ? json({ error: error.message }, 400) : json({ data });
  }

  if (action === "delete") {
    if (table === "profiles") return json({ error: "cannot delete profile" }, 400);
    if (!body.id) return json({ error: "id required" }, 400);
    const { data, error } = await db.from(table).delete().eq("id", body.id).eq("user_id", OWNER).select();
    return error ? json({ error: error.message }, 400) : json({ data });
  }

  return json({ error: "unknown action. use GET for docs." }, 400);
});
