# Sinulog Duty: design contract (v0.8, 28 Dec 2026)

The Firebase version for real duty. A separate copy of Tester v1.8 with its own Firebase project, storage names and addresses. Plain English everywhere the user sees; every button and pop-up in English; NO browser-native dialogs (alert/confirm/prompt). Never put names, emails of people, spreadsheet IDs, passwords or keys in these files: the repository will be public. "Tester" must not appear in anything a user sees; call it "Sinulog Duty". Lists are one item per line, never separated by commas.

Firebase settings live in `lib/config.js` (`export const FIREBASE = {...}`; empty until the real project exists). On localhost everything uses the emulator, project id `demo-sinulog-duty` (auth 9099, firestore 8088).

## Firestore
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `officers/<email, lower case>` | `{ name, active, manage, approve (waivers), give (the one-day pass), vid (their own ID), at, by }`. Nobody changes their own rights | active officers; anyone signed in may `get` their OWN doc, also when `active` is false or the doc is missing | managers |
| `roster/main` | `{ ids:[], clean:[], days:[], dutyDates:[], oldDays:[], daysOff:[], dutyYear, noticeVersion, usableSpares, at, by }`, see People and Practice | officers | managers; never deleted; a duty day can only go when `daysOff` names it or `oldDays` keeps it |
| `settings/main` | `{ mainIc, epoch, collect, sheet, lastBackup, timeRule, usableSpares }` (`live` and `liveAt` are from before 0.6 and not used) | officers | managers |
| `files/officers`, `files/maintainers` | `{ list: [{ id, t (name), n (what for), u (link) }], by, srv }`: the links on the website's Files page. Not in the backup file | officers the first one, managers both. Never the pass | managers |
| `events/<id>` | scans and actions, `{ kind, day, at, by, device, srv, seq, ... }` | officers | officers create (`by` = own email in lower case, `srv` = request.time). Same id sent again: allowed only when nothing but `srv`, `seq`, `sent`, `by` differs, with `by` = the sender's own email and `srv` = request.time (another officer may be signed in when the phone tries again). Managers may create with any `by`/`srv` (restore). Delete: managers, only practice records |
| `days/<date>` | saved picture of a day, can be made again | officers | officers |
| `field/<id>`, `notes/<id>`, `stats/<id>` | modules, notifications, speed numbers | officers | officers create and update; delete: managers, practice days only, never `stats` |
| `views/<id>` | who looked at medical details `{ vid, at, by, device, srv }` | managers | officers create with own `by` and `srv` = request.time. Same id sent again: as events, but only `srv`, `by` may differ. Otherwise never edited. Managers may create with any `by`/`srv` (restore). Never deleted |
| `mods/switch` | module switches | officers | managers |
Everything else: refused. "Officer" = signed in, email verified, `officers/<email>` exists with `active == true`. "Manager" = officer with `manage == true`, or the OWNER email written in the rules (placeholder `OWNER_EMAIL`; in tests `owner@example.com`), so the first person can get in. The owner counts as officer and manager even with no officers doc.

## From v0.4: private details and the one-day pass
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `health/main` | `{ people: { ID: { Allergies, 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone' } or { noConsent: true } } }`, from the tracker | officers | managers |
| `health/walkins` | the same for walk-ins, and their Email, typed on phones and the laptop. Events never hold these; the rules refuse it | officers | officers add and change, nobody can be dropped |
| `health/fixes` | corrections: `{ list: { ID: { field: { v, was, by, at, note } } } }`, put in again at every load of people | officers | managers |
| `pass/now` | the one-day pass: `{ passId, email, id, name, by, given, ends (11:59 PM), day, officers: [IDs], ended, endedAt, endedBy, why }` | officers, and the person it names | give: `give` tick or the Incident Commander of the moment (`pass/ic`, half an hour). End: an officer or that person |
| `passlog/<passId>` | who had the laptop and when | officers | with the pass |
A pass may read everything else that officers read except `officers`, `views` and `passlog`. It may add scans, walk-ins, cards and the day's own actions, and save the picture of its day. The list is in `firestore.rules`, `passMay()`.
`events` may hold `made`: who did it, when an officer sent what a pass person had left on the laptop.

## People: `roster/main`
Arrays of plain objects using the tracker's own column names, so the rules engine can use them as tabs.
- `ids`: `{ ID, Name, Email, Category, Type, 'Linked To', 'Card Status' }`. Type: Volunteer, Doctor, Spare ID (others kept as they are). `Email` is NOT an email: it is a key `p1`, `p2`... that only joins `ids` to `clean`.
- `clean` (only people who have an ID): `{ Email (same key), Category, Clearance, 'Clearance Reason', Membership, Nickname, Minor, Sex, Phone, Allergies, 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone', Missing }` as `getPeople()` gives it. In Firestore the health details and emergency contact are NOT here but in `health/main`. For a person whose `Checks` cell contains "no Data Privacy consent" the last six fields (Phone onward) are left empty and `noConsent: true` is set. Never stored: home address, birthday, medication, disabilities, email addresses.
- `usableSpares`: the tracker's Settings > Usable Spare IDs (cards in hand); empty = every Spare ID.
- `days`: `{ Date: 'YYYY-MM-DD', Name, Shift, Active: true }` (only Active ones).
IDs accepted: `@2027-SLV001`, `@2027-SLVD001`, `@2027-SLV*001` (any 4-digit year = the Duty Year). `@TEST-` IDs are left out and counted.

## `lib/bridge.js` exports used by the start page (written by the main chat)
`VERSION, RULES_VERSION, auth, db, ymd(t), why(err)->text, signedIn()->user|null, signIn(testName?)->email (on localhost signs in testName@example.com), signOut(), onChange(fn), usage()->{r,w}, counted(reads,writes), stats`
`access() -> { email, name, manage }` or throws with `code 'NOT_OFFICER'`
`getPeople() -> roster/main data or null`, `savePeople({ ids, clean, days, dutyYear, noticeVersion })`
`readOfficers() -> [{ email, name, active, manage }]`, `saveOfficers([{ email, name, active, manage }])` (writes only those given)
`readSettings() -> object`, `saveSettings(partial)` (merge)
`liveDay() -> { day, scans:[{vid,at,srv,action,device}], people:[{id,name}], mainIc }` (today; needs roster loaded), `dayReport(day) -> { events, times, results }` (as Tester)
`clearDay(day)` (day = date or 'setup'; refuses when live), `askStats()`, `readStats(day)`
`REAL` = false when `lib/config.js` is empty and the page is not on localhost.

## `lib/people.js` (pure, no Firebase): `readTabs({ ids, clean, days, officers, settings })` where each is a grid (array of rows, first row headers) -> `{ people, officers, report }`
## `lib/backup.js`: `makeBackup(B, F, { from, to } | null, onProgress) -> object`, `checkBackup(obj) -> { ok, text, counts }`, `restoreBackup(B, F, obj, { people, officers }, onProgress) -> { added, already }`

**One time out a day (0.5).** `tools/excused.js` holds the whole feature: the scan actions `Excused` and `Returned`, `dayLine_` (one time in, one time out), and the pages' sheets. The switch is `timeRule` in `settings/main`: empty = one time out a day, `free` = people come and go. To remove it: set `free`, or delete the file and its three calls in `tools/build.js`, then build.

## Practice or real, by date (0.6)
`lib/practice.js`. A record is real when its day is in `dutyDates` (the active days of the Duty Days tab, without days named TEST) or in `oldDays` (duty days of earlier years). Nothing is written on the record itself, so a date that is added later makes that day real.
- `dutyDates`, `oldDays`, `daysOff` are saved with the people list. The access rules read them. No list or an empty list: nothing can be deleted.
- Walk-ins, updates, links and pins have `day: 'setup'`. Their day is when they were made (`on`) and when they arrived (`srv`): both must be practice before they can go.
- Clearing keeps a practice walk-in or link when the person or the card has a record on a duty day, and compares the duty days with and without the rest before it deletes. Pins, places and Base roles go only with a tick, and only before the first duty day.
- Practice never goes into the hours, the daily report or the file for the tracker.

## Patient records: a module, OFF (0.7)
The switch is `patients` in `settings/main`: `{ on, real, approvedBy, approvedOn, list, wipe, deletedAt, deletedBy, deleted }`. Missing = OFF. While OFF no page loads any of its files, and the rules refuse every reading and saving (a manager can still see and delete what is left).
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `patients/<id>` | one save: `{ pid, home (station), day, kind, role, vid, by, srv, n?, list }`. The first record of a patient has the patient's code as its name and the station's next number `n`; `list` is the app's own entries as text | officers; a Scribe: only their station, only today, and the setup | officers and Scribes add. Nothing is ever changed. Delete: managers, practice days only, or after the Tour of Duty (below) |
| `patientcount/<station>` | the last number given, `{ n, pid }`: goes up by one, only together with that patient | officers, the Scribe of that station | the same |
| `patientdays/<day>` | numbers for the daily report, and which stations were open. Never a name | officers | officers; the pass only the open stations. Never deleted for a duty day |
| `scribemail/<fingerprint>` | `{ vid }`. The fingerprint is SHA-256 of an email in lower case; the email itself is never saved. Only people who gave consent, only emails that nobody shares | managers; everyone their own | managers, when the people are loaded |
| `scribes/<ID>` | the permission of a Scribe: `{ on, day, station, stationName, name, dayName, real, closed, ends, at, by }` | officers, the pass, that Scribe | officers and the pass (not for themselves) |
| `settings/scribes` | `{ ids }`: who can be chosen | officers, the pass | managers |
- **The permission.** The Base laptop compares who is deployed as Scribe with `scribes/` after every refresh. A permission lasts 3 hours, never past 11:59 PM, and is renewed while the laptop is open. Moved, called back, excused, timed out, or the module OFF: taken back at once. The rules check it on every new question and every save; an open page closes because it follows its own permission.
- **Practice and real.** Patients of a practice day are made-up. On a duty day the rules refuse every patient until `real` is true, which needs `approvedBy` and `approvedOn`.
- **Clearing.** Practice patients go with Clear practice records. Delete ALL needs the typed words, writes `wipe` (good for one hour), and works only before the first or after the last duty day, or for the days of an earlier year.
- **Never kept on a device, never in the backup file.** Saves are transactions: a save with no signal fails, and is never sent later by itself.
- **The role.** An action made while the module is ON has the mark `pm`. It is always worked out with the role Scribe, also after the module is turned OFF, so places and hours never change.

## Logistics: a module, OFF and blank (0.8)
The switch is `logistics` in `settings/main`: `{ on }`. Missing = OFF. While OFF no page loads any of its files, and the rules refuse every reading and saving (a manager can still see it, for the backup). Officers only, on the Base laptop and on the website's Logistics page: the one-day pass opens nothing, the scanner never loads it. Screens since 0.10: kits with slots, containers (`box`), categories (`way`).
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `logi/<id>` | one action: `{ kind, d (text), by, srv }`. What `d` holds for each kind is in the first comment of `logistics/book.js` | officers | officers add, with their own email and Google's time; managers also from a backup. Never changed. Delete: managers, only before the first duty day or after the last one |
| `logipics/<id>` | `{ pic, by, srv }`: a small JPG as text, 90 KB at most. Firebase's photo storage needs the paid plan | officers, one at a time | the same |
- **Nothing is a constant.** Ways of leaving, items, kits and pieces are records of the kind `set`, made by the officers. The four usual ways are only offered with a button.
- **Worked out, never stored:** `logistics/book.js` plays all records in the order of Google's time and gives what is where, what was used and what is missing. A count that finds less: `gone` and `slow` things were used, `back` and `swap` things are missing.
- **Saved together or not at all**, in one transaction. No signal: not saved, said so, never sent later by itself. The same form sent twice is saved once.
- **Practice:** Clear practice records does not touch it, because the stockpile is prepared before the first duty day. The Logistics card has its own Empty: only the movements, or everything.
- **Cost:** the first opening on a laptop reads every record once (about 1,100 for 20 kits on 12 days); after that only new ones.
- **Backup:** the records and photos are in the backup file, also when only some days are chosen.

## People whose IDs were made again (0.8)
`moves()` in `lib/people.js` compares the names of the old and the new list. In `savePeople`: corrections, the main Incident Commander and officers' own IDs go with the person; a correction of someone who left is taken out. If a duty day already has a record, nothing is saved: hours are kept by ID number. Another Duty Year: nothing is moved.

## After the maintainer's first test, 29 December (0.9)
- **Who can be a Scribe:** `settings/scribes` is written only when the people are loaded with Patients ON. While it is missing, the maintainer page shows Load who can be a Scribe, and the laptop says so (`patients.none`).
- **Walk-ins as Scribe:** an email typed on their card (`health/walkins`) and consent of this year are enough. The officer's laptop adds `scribemail/<fingerprint>` when it deploys them. The rules let an officer add or delete only fingerprints of walk-in IDs. A one-day pass can't deploy a walk-in as Scribe.
- **Small safety steps** are in `tools/care.js`: Time in? after a name from the search; Incident Commander is never a walk-in, always asked, never the first choice.
- **Logistics:** nothing is sent to an Inactive place. Things that are there can come back.
- Check: `python3 checks/care.py`.
- **0.9.1 and 0.9.2, 29 December:** categories in Deploy here and Add people (`tools/care.js`); the Scribe's time as three lists, set to the present time (`tools/patients.js`).
- **0.9.3, 29 December:** a time out can always be saved, also when this device has no time in (phone, laptop search and card); it counts when the time in arrives, and the bell says so after 10 minutes without one. Stand-in Incident Commander: registered IDs only, two questions. Patient age groups from 18: 18 to 24, 25 to 34, 35 to 44, 45 to 54, 55 to 64, 65 or older.

## One site, and who can change the duty map (0.9.4 and 0.9.5, 29 December 2026)
- **Home and one sign-in** (`tools/home.js`): the group's website (repository `slscicebphil.github.io`) has the team page `/team/`. An account without access is told so, with no second sign-in; another account is chosen on `/account/`.
- **`mapLock`** in `settings/main`: missing or false = every officer can change the duty map. True = only the owner, officers with `map: true`, the officer whose `vid` is `mainIc`, and the stand-in named in `pass/ic` in the last 30 minutes (written by a laptop of one of the others, every 10 minutes while they hold the role). It covers every event of the kind `op`. Scans, walk-ins and details stay open to all officers. A maintainer can put back a backup, so the rules let a maintainer save any event; the pages don't offer it.
- **The view**, `dashboard/?view`: names, categories, places and roles from the shared picture (`days/<date>`), so it can be about 90 seconds old and costs as little as a phone. Its own storage `duty.view.`. No phone numbers, clearance or health details, no modules.
- **Incident Commander:** while the main one is on duty and not Excused, the rules engine refuses anyone else. They take the role each time they come on duty.
- Check: `python3 checks/control.py` (and with `ENGINE=webkit`), and the last part of `checks/rules.mjs`.

## Reports, saved online
`lib/reports.js` (pure: numbers, joining two versions, the paper), `lib/reports-page.js` (the screens), `tools/reports.js` (the build), the last block of `lib/bridge.js`. The first comment of `lib/reports.js` says what a report holds and how to take the reports out.
- `reports/<day>` and `reports/tour-<year>`: `{ text, n, by, at }`. `n` goes up by one with every save, so a second save never replaces a newer one: the newer one is shown, and what was typed here is offered to be put in again.
- `text` keeps what people typed (`v`, `inc`, `exp`) apart from the app's numbers (`num`), so a refresh never touches typing.
- Typing is kept on the laptop at once (`duty.dash.report.<day>`), and saved online with Save, when the report is closed or printed, or after a minute without typing. No signal: sent later.
- The Tour of Duty report reads each saved daily report (one read each). An earlier day with no saved report is worked out from the events only when an officer presses the button, which says how many reads it costs.
## The full dashboard on a phone, and the order of the roles (31 December 2026)
- **`tools/phone.js`**: the same `dashboard/index.html` with another layout (`body.phone`): a screen up to 860 px, or a touch screen narrower than 1280 px. Officers who may not change the map keep the view. For Firebase it is a laptop: it hears every event and writes the Scribes' permission. Hidden for a minute with nothing waiting: it reads nothing until it is looked at again.
- **`field/open-<device code>`** = `{ kind: 'open', name, device, by, seen }`: who has the dashboard open. One record per device, written again at most once in 5 minutes while it is on the screen. It has no `day`, so the modules and Clear practice records never touch it.
- **`shared/roles`** = `{ <place code>: [role names], by, at }` (`tools/roles.js`): the order of the roles on a place's card, for everyone. Written by officers who may change the map.
- Check: `python3 checks/phone.py`.
