# Sync steps from Apple Health (iPhone Shortcut)

A web app can't read Apple Health directly, so a Shortcut on your iPhone reads the daily step total and
sends it to the tracker. It runs on its own every night. Steps then show up on **Today** and in the
**Steps** habit grid on **Progress**, and Muse can read them through `today` / `summary`.

You need your **MUSE_TOKEN**, the same secret Muse uses (Supabase → Edge Functions → Secrets).

## Build the Shortcut (about 3 minutes)

Open **Shortcuts → + (new shortcut)**, name it **Sync Steps**, and add these actions in order:

1. **Find Health Samples**
   - *Type*: **Steps**
   - Add filter: **Start Date** · **is in the last** · **2** · **days**
   - *Group By*: **Day**
   - *Sort by*: Start Date, *Limit*: off
2. **Repeat with Each** (input: *Health Samples*). Put the next steps **inside** the repeat:
   1. **Format Date**: *Date* = **Repeat Item → Start Date** (tap the variable, choose *Start Date*).
      Date Format **Custom**, string `yyyy-MM-dd`.
   2. **Get Contents of URL**
      - URL: `https://ktlmyeokxaapalumtnww.supabase.co/functions/v1/muse`
      - Tap **Show More** → *Method*: **POST**
      - *Headers*: `Authorization` = `Bearer YOUR_MUSE_TOKEN`
      - *Request Body*: **JSON**, with these fields:
        | Key    | Type   | Value                                   |
        |--------|--------|-----------------------------------------|
        | action | Text   | `health_sync`                           |
        | date   | Text   | *Formatted Date* (variable)             |
        | metric | Text   | `steps`                                 |
        | value  | Number | **Repeat Item** → *Value* (variable)    |
3. (end of repeat)

Tap ▶︎ to test it. The first time, iOS asks permission to read Steps: tap **Allow**. Open the app and
today's steps should appear on Today.

> Why 2 days? iOS keeps Health data locked while the phone is locked. If the night-time run is skipped,
> the next run fills in yesterday. The server keeps the larger total for past days, so a partial count
> never overwrites a full one.

### Optional: active calories and distance
Duplicate steps 1–2 and change *Type* to **Active Energy** (metric `active_kcal`) or
**Walking + Running Distance** (metric `distance_mi`, make sure the unit is miles).

## Run it automatically at the end of each day

**Shortcuts → Automation → + → Time of Day**
- **11:55 PM**, Repeat **Daily**
- Choose **Run Immediately** and turn off *Notify When Run*
- Action: **Run Shortcut → Sync Steps**

Optionally, add a second automation at around **7:00 AM** as a backup. It re-sends yesterday's
final total in case the phone was locked at 11:55.

## Troubleshooting
- **401 unauthorized**: the token in the header doesn't match MUSE_TOKEN. The header must read `Bearer ` (with a space) followed by the token.
- **500 "Function not configured"**: set the `MUSE_TOKEN` and `OWNER_USER_ID` secrets on the function.
- **Nothing shows up**: open the app's Settings to check the steps goal, then pull Today to refresh. The habit grid colors days by how close you got to your goal.
- **Manual test** from a computer:
  ```
  curl -X POST https://ktlmyeokxaapalumtnww.supabase.co/functions/v1/muse \
    -H "Authorization: Bearer $MUSE_TOKEN" -H "Content-Type: application/json" \
    -d '{"action":"health_sync","steps":8432}'
  ```
