# Changelog

## 1.4.5 – 2026-12-11

- **Fixed: trend lines had gaps when there were only a few days of data.** The line is now always drawn all the way through.
- **Softer trend lines**: corners at the data points are slightly rounded. The line still runs exactly through every value, never rises above or falls below it, and stays straight in between.

## 1.4.4 – 2026-12-08

- **Brain dump to-do: "Called off"**: close an item without doing it, only via ⋯ (like "I'm on it").
  - The item gets a **red tick** and is struck through. Its still open sub-items are called off with it; sub-items already done stay done. A reminder is dropped.
  - Tapping the red tick (or "Open again" in ⋯) re-opens it.
  - Its own counter "n called off" next to "done". A called-off to-do of an intention does not pre-select "done" in the evening review.

## 1.4.3 – 2026-12-08

- **Account link with a prominent notification**:
  - When an account is to be linked with a person, all of that person's devices get a high-priority notification. "Confirm" opens the app right at the confirmation; "Decline" works straight from the notification.
  - Confirming always happens in the app while logged in as that person. A plain notification button could be triggered by any admin through the developer tools.
  - Until it is answered, a highlighted notice appears on every page of the panel. The notification disappears once the link is answered.
- **Instant page changes**:
  - After the first page has loaded, the other pages are preloaded quietly in the background. Switching then shows them immediately.
  - Fresh data is fetched at the same time and drawn in quietly, without animation, only if something changed.
  - Fading out the old page is quicker (0.15 s); popping in keeps its pace.
- **Notifications always follow the device mode**: sound and vibration depend on the phone (ring, vibrate, silent). Android uses a normal channel and never the alarm stream. The iOS level "critical", which would ignore mute and Do Not Disturb, is no longer offered. A stored "critical" becomes "time-sensitive", which still respects the mute switch and only breaks through a Focus if you allow it for the Home Assistant app.

## 1.4.2 – 2026-12-08

- **Fixed: cards briefly flashed once more from top to bottom after a page change.** After the new pop-in animation, the old, simpler fade-in of the cards ran again. It is now removed completely before the new animation starts; the data is loaded before anything animates.

## 1.4.1 – 2026-12-08

- **Intentions and to-dos belong together**:
  - An intention that was also added as a to-do is marked in the evening review.
  - Answering "done" ticks the to-do off in the brain dump. Changing the answer later un-ticks it again, but only if the review ticked it; a tick you set yourself stays.
  - A to-do you already ticked during the day pre-selects "done" in the review.
  - Editing the evening entry keeps intentions and their link (no duplicates, no lost answers).
- **Journal four times longer**: up to 16,000 characters. A counter appears shortly before the limit.
- **Journal behaves like a normal text field**: the cursor no longer jumps, and selecting, copying and pasting work as usual.
  - Choosing an answer in the check-in only redraws that one question, so the scroll position, cursor and selection elsewhere stay put.
  - Selecting text and releasing the mouse outside the check-in window no longer closes it.
- **Journal grows as you write** and has a drag handle below it to make it taller or shorter. It works the same with mouse, trackpad and finger, on Mac, PC, phone and in the app (also with the arrow keys).

## 1.4.0 – 2026-12-08

- **Smoother animations**:
  - Live updates (e.g. from the bed sensor) refresh the page quietly. Cards no longer slide in again and numbers no longer count up again.
  - Choosing an answer in the check-in no longer re-animates every field.
  - Pulsing and moving elements use cheap transform/opacity animations. The mood face and the sleep bar follow your finger 1:1, and the guide folds without reflowing the page.
- **Page changes look polished**: when you switch tabs or open a sub-page, the old page fades out with a slight zoom and blur. The new cards then pop in one after another from top left to bottom right with fade, zoom and blur.
- **Pop-ups**: while the check-in, PIN field or a question is open, the page behind steps back a little (smaller, slightly blurred) and springs back when it closes.
- **Intentions**: how today's intentions went is now asked in the **evening** instead of the next morning – in the morning nobody knows yet. Answers already given stay valid. New intentions can **also be added as a to-do** with one tap (no duplicates when you edit the entry again).
- **Linked accounts**: several Home Assistant accounts can belong to one person (e.g. your everyday account and a separate admin account). Whichever account you are logged in with, you see your own data. In the admin area, open a person → "Linked accounts". Linking your own second account works at once. Linking an account to someone else's person only takes effect once that person confirms it in their profile – so an admin can never get someone else's contents this way. A person can remove a linked account at any time, and each account unlocks its own PIN session.
- **Renamed**: "Brain dump" is now **"Brain dump to-do"** ("Brain Dump ToDo" in German). Data, entities and settings are unchanged.

## 1.3.0 – 2026-12-05

- **Fixed: text you were typing disappeared.** Dashboard cards (also the check-in card) and the panel redrew themselves on every live update, about every 2 minutes while a bed sensor is active, and that wiped what you were typing. Now nothing is redrawn while you type or while a check-in has unsaved changes. Cards only reload for your own changes, and half-typed text in the brain dump survives a redraw.
- **Brain dump**:
  - **"I'm on it"** marks an item; it is shown first on "Today".
  - **Later** puts an item off (tomorrow, next week, a date or open-ended). Put-off items move to their own fold-out section and come back by themselves on their date.
  - **Reminders** for single items (in 1 hour, today 18:00, tomorrow 09:00 or any date and time). The notification has "Open", "Done" and "Later (1 h)". The schedule is stored without text; while the PIN locks your texts, the notification only says that there is a reminder.
  - **Search**: case and accents don't matter, every word must match, and put-off and done items are found too. Matches are highlighted.
- **Fill in yesterday in the morning**: a new and now default rule "until the next morning" lets you fill in yesterday until "morning entry until". "Today" shows a button for each missing check-in from yesterday. The old default "until the end of the day" was switched over once; all other choices are kept.

## 1.2.0 – 2026-11-14

- **Every area behind the code**: with a personal PIN, Today, Insights, History, Family, Profile and Admin stay locked until a code is entered (checked on the server, not only in the panel).
  - The personal PIN opens everything you may use, incl. Admin for admins.
  - The admin PIN entered instead opens only Admin, Profile and Family; Today, Insights and History explain that they need the personal PIN and offer a way to the admin area.
  - Non-admins don't see the Admin tab until they enter the admin PIN. Locked tabs show a small lock.
- **PIN conflicts**: a personal PIN may not be the admin PIN. The person is asked right in the PIN dialog to choose another one; admins get a notification and a notice in the panel with "Change now" and "Doesn't matter" (hidden until it happens again). A new admin PIN that is already someone's personal PIN is refused ("already in use"). Two people with the same personal PIN are fine. PIN changes are limited to 6 per hour.
- **Family view**:
  - Who has checked in today, morning and evening, as done, open, missed, not yet or paused.
  - Yesterday as two small dots per person.
  - The family mood always stays visible with the last value from at least 3 people ("As of …") and updates as soon as 3 people have filled in today.
  - "Family values from" can no longer be set below 3.
- **Admin PIN**: whoever sets it stays in the admin area afterwards (no second unlock).
- **Layout**: the collapsed guide shows "?" and the arrow neatly stacked; the lock screen is compact.

## 1.1.2 – 2026-11-14

- **Fixed: the Home Assistant app on macOS crashed when a check-in time was clicked.** Times no longer use the browser's native time picker. They now use their own HH:MM field: type `2130`, `21:30` or just `7` (becomes 07:00); arrow keys move by 5 minutes (Shift: 1 hour); invalid times are rejected with a short shake. This also applies to the times in the admin settings.
- **Check-in times redesigned**: one block each for morning and evening with a sliding mode switch (Time · Entity · Sleep · Manual) and a one-line explanation of the selected mode. Only the fields of that mode are shown.
  - **Time**: one field for every day, "Per weekday" opens seven tiles (weekend highlighted), "Same every day" folds them back.
  - **Sleep**: no weekday times any more; "Gap to sleep" sits right in the block (shown once, it applies to both).
  - **Entity**: entity field plus offset.
  - "Gap to sleep" and "Offset" use − / + buttons instead of number fields.
- **Smoother editing**: switching modes only redraws the changed block; quick successive changes no longer overwrite each other.

## 1.1.1 – 2026-11-13

- **Fixed: nothing could be added, ticked, edited or deleted on the brain dump page** ("something went wrong"). The item id was sent in a field named `id`, which Home Assistant uses for the websocket message number. It is now `item_id`. The browser test now numbers messages like Home Assistant does, and a new test forbids a command field named `id`.

## 1.1.0 – 2026-11-13

- **Brain dump** (new module, on by default): a personal to-do / thought list with up to three levels.
  - In the morning and evening check-in you can add several items at once – optional, only what you add now is shown, as a list to tick off right away.
  - In the evening a fold-out section shows everything that is still open, to tick off what's done. Ticking an item ticks all of its sub-items; every level folds open and closed on its own with a soft animation.
  - On "Today": the two oldest and the two newest open items (collapsed, no actions) and a link to the full page.
  - Full page: add (also several lines at once), tick/untick, sub-items, edit, sort (up/down, indent/outdent), delete (with confirmation when sub-items are affected), show/hide done.
  - Stored encrypted with the person's text key like the journal, protected by the personal PIN, included in the personal export and in backups. Admins never see it.
- **Reminders reworked**: reminders play a sound again (they replaced the notification silently before); a swiped-away notification on Android comes back immediately as long as the window is open (the old limit of 20 per window is gone, loop protection 3 s); "Later (10 min)" no longer brings the notification straight back; iOS reminders play the default sound.
- **Layout and spacing**: check-in time tiles stay inside their card on every browser, long entity names wrap, sliders and their face no longer stick out of the card, the sleep model ring is no longer cut off, larger fold-out chevrons. Checked on all pages at desktop and phone width (no horizontal overflow).

## 1.0.2 – 2026-11-12

- **Fixed: Family, Profile and Admin could not be opened after entering your personal PIN.** The panel sends the PIN session with every request, but several commands did not accept it. Every command now accepts the session fields (covered by a new test).
- **One PIN field for everything**: your personal PIN unlocks your entries – and, if you are a Home Assistant admin, also the admin area (no second PIN). Entering the **admin PIN instead** gives admin rights for the current session only, also to non-admin users, with an "Admin" hint and an "End admin" button. The admin PIN never decrypts anyone's texts. A 🔑 button opens the field, 🔒 locks immediately.
- **Date mask reworked**: every digit overwrites its box and jumps on – also into the year and also when the boxes are already filled; the cursor stays visible and blinks; a birthday without a year is only saved when you leave the field (no half-finished dates); typing `5.` becomes `05.`; works with phone keyboards.
- **Desktop layout**: wider columns, health score components no longer overflow, check-in times as tiles, trigger modes as chips, the date masks scale with the card, "pause until" on its own row.
- **Input fields always visible** (subtle frame, own background inside tiles, custom select arrow), teal cursor everywhere; the sleep source wizard shows a hint instead of an endless spinner before an entity is chosen.

## 1.0.1 – 2026-11-11

- **Delete backups** in the admin area: a delete button per backup file with a confirmation (admins only, admin PIN if set). Automatic backups are still pruned to the configured number; manual backups, uploads and safety points are only removed by you.
- **Date fields as a code-style mask**: date of birth (profile and setup wizard) and "pause until" are entered as DD.MM.YYYY in eight single-digit boxes – jumps to the next box automatically, backspace goes back, arrow keys and pasting a whole date (e.g. `17.05.1990` or `1990-05-17`) work, invalid dates are marked. The year of the birthday stays optional. English uses DD/MM/YYYY.

## 1.0.0 – 2026-11-11

First release.

- **Persons, rights and privacy**: only persons with a linked user take part; an admin sets them up in the panel's admin area (wizard, children's mode, "may edit own data"). Complete rights matrix – admins manage configuration but never see contents. Entries encrypted at rest per person; optional **personal PIN** that protects texts cryptographically; optional **admin PIN**. Not set up yet? A preview with **"Request setup"** notifies the admins.
- **Check-ins** morning and evening with mood sliders and faces, energy, feeling of health, sleep quality, good and not-so-good things, intentions, journal, training, weight, period, muscle soreness, yesterday's intentions. Few mandatory fields, gentle shake for missing ones, encrypted drafts on the server, editing and deleting with an edit note, filling in later, evening entry from 14:00, pause mode.
- **Schedule**: fixed time per weekday, timestamp entity + offset, **sleep based** (one setting "gap to sleep", fine-tuned from answer times) or manual/automation.
- **Notifications** per device with deep link, "Check in now" and "Later (10 min)", reminders, child-friendly texts, nothing sensitive on the lock screen. **Android 14+**: a swiped-away notification is re-sent only to that device while the check-in is open (rate-limited). iOS time-sensitive. Scripts with freely mapped fields. Test button and platform guide in the profile.
- **Sleep detection** that learns: bed sensors (on/off, numeric with automatically learned baseline/direction/threshold), sleep apps, wearables, sleep confidence and helper signals; shared beds; naps; confirmation/correction by dragging in the morning check-in; live wizard with 48 h preview and draggable threshold; living model view. Tested on 8 synthetic scenarios.
- **Sleep score and sleepmaxing** with the personal optimum (learned from the next day's wellbeing within age-based recommendations).
- **Mood forecast** (local online ridge regression) with range, explanation and forecast-vs-actual.
- **Health score** per person and family (k-threshold for persons).
- **Insights**: mood chart, year in pixels, weekdays, distribution, morning → evening, sleep timeline, duration vs. optimum, weight trend, training ↔ energy, sleep ↔ mood, what does you good / drags you down, goals tracker, weekly and monthly report, on this day, happiness jar, protective hint with helplines.
- **History** with calendar, day detail, swipe, filters and a **local natural-language search** (rule parser + BM25 with stems and synonyms, German and English).
- **Training rhythm** (rest days, soreness, recommendation, overdue), **weight** (trend, weekly average, healthy optimum, safety rules, live tracking with sensor), **cycle** (documentation, learned forecast, optional basal temperature; only three sensors for admins), **birthdays** (several on one day, no year, 29 February, confetti).
- **Entities** per person and family hub, cleaned up when modules are switched off; services for check-ins, pause, backups, setup requests, test notifications.
- **Backup & restore**: Home Assistant backup platform (flush + pause writes) and own encrypted `.mhbackup` files (manual/automatic, preview, safety point, full / configuration / one person, format migration); personal JSON/Markdown export and import.
- **LLM beta** via AI task (capability check) or conversation agent – with admin warning, per-person consent, data minimisation, rate limit and fallback.
- **Cards**: person, family, check-in, sleep, weight, training, mood chart, birthdays (visual editors, sections grid), sidebar panel with mini guide and phone layout, **dashboard strategy** `custom:mental-health`.
- **Repairs** for missing sources and notification targets with a one-click fix; diagnostics without contents; computing load 1–3.
