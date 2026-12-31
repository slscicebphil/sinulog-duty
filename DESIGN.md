# Sinulog Duty: design (0.14.0, 31 December 2026)

What Firebase holds, who may read and write it, and the decisions behind the rules. `firestore.rules` is what counts; this file says the same in words.

- Plain English in everything people read. Lists: one item per line.
- No browser pop-ups (alert, confirm, prompt).
- The word is "Admin". In the code and in Firebase the old names stay: `manage`, `manager`, `files/maintainers`.
- This repository is public. Never put names, emails of people, spreadsheet addresses, passwords or keys in it.
- `lib/config.js` holds the Firebase settings. On localhost everything uses the pretend Firebase, project `demo-sinulog-duty` (auth 9099, firestore 8088).

## Firestore
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `officers/<email, lower case>` | `{ name, active, manage (Admin), approve (waivers), give (the one-day pass), map (may change the duty map), vid (their own ID), at, by }`. Nobody changes their own rights | active officers; anyone signed in may `get` their OWN doc, also when `active` is false or the doc is missing | Admins. Adding or removing an Admin: two people |
| `roster/main` | `{ ids:[], clean:[], days:[], dutyDates:[], oldDays:[], daysOff:[], dutyYear, noticeVersion, usableSpares, final: { at, by, n }, flags: { ID: flag }, at, by }`, see People, Practice and Final IDs | officers, the pass | Admins; never deleted; a duty day can only go when `daysOff` names it or `oldDays` keeps it. New final IDs, or a flag that goes: two people |
| `settings/main` | `{ mainIc, epoch, collect, sheet, lastBackup, timeRule, usableSpares, mapLock, ready (the six steps), patients, logistics }` | officers, the pass | Admins; never deleted. Allowing real patients: two people |
| `settings/final` | the final IDs with the tracker's keys (emails), so that loading the people again keeps them. Not in the backup file | Admins | two people |
| `files/officers`, `files/maintainers` | `{ list: [{ id, t (name), n (what for), u (link) }], by, srv }`: the links on the website's Files page. Not in the backup file | officers the first one, Admins both. Never the pass | Admins |
| `events/<id>` | scans and actions, `{ kind, day, at, by, device, srv, seq, ... }` | officers | officers create (`by` = own email in lower case, `srv` = request.time). Same id sent again: allowed only when nothing but `srv`, `seq`, `sent`, `by` differs, with `by` = the sender's own email and `srv` = request.time (another officer may be signed in when the phone tries again). Restoring a backup, with the original `by` and `srv`: two people. From 6 PM on the day before the first duty day until midnight, no practice record is taken. Delete: Admins, only practice records |
| `days/<date>` | saved picture of a day, can be made again | officers | officers |
| `field/<id>`, `notes/<id>`, `stats/<id>` | modules, notifications, speed numbers | officers | officers create and update; delete: Admins, practice days only, never `stats` |
| `views/<id>` | who looked at medical details `{ vid, at, by, device, srv }` | Admins | officers create with own `by` and `srv` = request.time. Same id sent again: as events, but only `srv`, `by` may differ. Otherwise never edited. Restoring a backup: two people. Never deleted |
| `mods/switch` | module switches | officers | Admins |
| `reports/<day>`, `reports/tour-<year>` | the daily reports and the Tour of Duty report, see Reports | officers, never the pass | officers; `n` goes up by one. Delete: Admins, practice days only |
| `shared/roles` | the order of the roles on a place's card | officers, the pass | officers who may change the duty map |
| `pair/<action>` | who started a crucial button and who confirmed it, see Two people | officers | the two people |
| `pairlog/<id>` | what the second person answered: `{ action, what, tell, by, second, at }`, and `no: true` when they refused. Shown on the Admin page, card Second person | Admins | the second person, once. Never changed or deleted |
| `faq/<id>` | a question from the website: `{ q, name, state, uid, day, at }`, later the answer | Admins, and the device that asked | anyone may ask, 5 a day for a device and 100 a day in all; Admins answer |
| `faqby/<id>` | which Admin answered. Apart, because the one who asked may read their question | Admins | Admins |
| `faqdev/<uid>`, `faqday/<day>` | the counters of those limits | the device; anyone signed in | together with a question |
| `faqpub/<id>` | the official answers | everyone | Admins |
Everything else: refused. "Officer" = signed in, email verified, `officers/<email>` exists with `active == true`. "Admin" = officer with `manage == true`, or the OWNER email written in the rules (placeholder `OWNER_EMAIL`; in tests `owner@example.com`). The owner is the group's shared account: it counts as officer and Admin even with no officers doc, but it can't start or confirm anything that needs two people. One exception: before `settings/main` exists, the owner alone adds the first Admins.

## Two people for the crucial buttons (0.11)
`lib/two.js`, and "Two people" in `firestore.rules`.
- The actions: `ids` (finalize the IDs), `admin` (add or remove an Admin), `restore` (a backup), `real` (allow real patients), `patients` (delete patient records or notes).
- An Admin starts. The second person signs in on the same device, only to confirm: another Admin, or the main Incident Commander.
- They have 15 minutes to confirm. Firebase then accepts the action for 30 minutes at most. The page ends the permission as soon as the work is done or cancelled, so a confirming counts once.
- **On another phone (0.16):** `real`, `ids` and `admin` only (`FAR` in `lib/two.js`). `pair/<action>` then has `far: true` and `tell` (what the second person reads). They open `confirm.html`, which shows everything that waits; one press can say yes to all. They have 24 hours to answer (`no` = they said no), and after a yes there are 24 hours to finish. When the second person is an Admin, their phone does the work at once (`runFar`): nobody presses Finish. Otherwise, and always for `ids`, the Admin who asked finishes it: the list with names stays only on that device (`localStorage`, `duty.ids.wait`, two days at most), and the words that were confirmed hold a code of the list. For `real`, Firebase saves only the name and date that were confirmed.
- **The card on the Admin page (0.17):** what waits, for every Admin, and the history from `pairlog`. A request nobody answered in 24 hours stays there for the one who asked (Ask again). Only one of each action can wait.
- For `admin` and for one patient, the confirming is good only for the email or patient that was named.

## Get ready for duty and final IDs (0.11)
`lib/ready.js` (six steps), `lib/final.js` (matching and numbering), `lib/names.js` (names out of a file), `lib/labels.js` (the PDF of QR labels).
- What is done is kept in `settings/main` (`ready`), for the Duty Year. The usual dates are worked out: the 10 days before the third Sunday of January, that Sunday, and the Friday after.
- Everyone on the final list gets an ID, in alphabetical order. When the IDs are already final, adding new people at the end is the first choice, and the page says how many labels become wrong otherwise. After the first duty day has started, only new numbers are added, and a number is never given to somebody else in the same year.
- Every line of the list ends as one person or one answered question (`match`, `settle`): namesakes, nearly the same names, a name that is there twice, one person on two lines. Hidden sheets, rows and columns are not read, and the page says so.
- The order of the numbers: family name, first name, initial, suffix, then the ID or key from before. Never the order of the list. In `settings/final`, a row without email, or with an email that a family shares, has the key `email|name`.
- Not in the tracker, not cleared, or not on the final list but kept: the person has a flag. A flag stays for the whole year.
- The final IDs win over the numbers in the tracker, in the same year. The tracker gets them from a file (Tracker > Bring in the final IDs from Sinulog Duty).
- **The practice lock:** from 6 PM on the day before the first duty day until midnight, no practice scan is kept. No button opens or closes it.

## From v0.4: private details and the one-day pass
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `health/main` | `{ people: { ID: { Allergies, 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone' } or { noConsent: true } } }`, from the tracker | officers | Admins |
| `health/walkins` | the same for walk-ins, and their Email, typed on phones and the laptop. Events never hold these; the rules refuse it | officers | officers add and change, nobody can be dropped |
| `health/fixes` | corrections: `{ list: { ID: { field: { v, was, by, at, note } } } }`, put in again at every load of people | officers | Admins |
| `pass/now` | the one-day pass: `{ passId, email, id, name, by, given, ends (11:59 PM), day, officers: [IDs], ended, endedAt, endedBy, why }` | officers, and the person it names | give: `give` tick or the Incident Commander of the moment (`pass/ic`, half an hour). End: an officer or that person |
| `passlog/<passId>` | who had the laptop and when | officers | with the pass |
A pass may read everything else that officers read except `officers`, `views` and `passlog`. It may add scans, walk-ins, cards and the day's own actions, and save the picture of its day. The list is in `firestore.rules`, `passMay()`.
`events` may hold `made`: who did it, when an officer sent what a pass person had left on the laptop.

## People: `roster/main`
Arrays of plain objects using the tracker's own column names, so the rules engine can use them as tabs. The tracker must have at least one ID of the new Duty Year (Spare IDs are enough), or nothing is loaded.
- `ids`: `{ ID, Name, Email, Category, Type, 'Linked To', 'Card Status' }`. Type: Volunteer, Doctor, Spare ID (others kept as they are). `Email` is NOT an email: it is a key `p1`, `p2`... that only joins `ids` to `clean`.
- `clean` (only people who have an ID): `{ Email (same key), Category, Clearance, 'Clearance Reason', Membership, Nickname, Minor, Sex, Phone, Allergies, 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone', Missing }` as `getPeople()` gives it. In Firestore the health details and emergency contact are NOT here but in `health/main`. For a person whose `Checks` cell contains "no Data Privacy consent" the last six fields (Phone onward) are left empty and `noConsent: true` is set. Never stored: home address, birthday, medication, disabilities, email addresses.
- `usableSpares`: the tracker's Settings > Usable Spare IDs (cards in hand); empty = every Spare ID.
- `days`: `{ Date: 'YYYY-MM-DD', Name, Shift, Active: true }` (only Active ones).
IDs accepted: `@2027-SLV001`, `@2027-SLVD001`, `@2027-SLV*001` (any 4-digit year = the Duty Year). `@TEST-` IDs are left out and counted.

## Where things are
- `lib/bridge.js`: everything that goes to Firebase, for all pages. New parts are blocks at the end.
- `lib/people.js`: reads the tracker's tabs. Pure, no Firebase.
- `lib/backup.js`: makes, checks and restores a backup. A restore only adds what is missing; the people list and the officers are replaced only when ticked.
- `lib/handback.js`: the file that brings the hours back to the tracker (Tracker > Bring in records from Sinulog Duty), and the file with the final IDs.
- **Not in the backup file:** patient records and everything about them, `settings/final`, `files`, `faq`, `pair` and `pairlog`, and the saved pictures `days`.

**One time out a day (0.5).** `tools/excused.js` holds the whole feature: the scan actions `Excused` and `Returned`, `dayLine_` (one time in, one time out), and the pages' sheets. The switch is `timeRule` in `settings/main`: empty = one time out a day, `free` = people come and go. To remove it: set `free`, or delete the file and its three calls in `tools/build.js`, then build.

## Practice or real, by date (0.6)
`lib/practice.js`. A record is real when its day is in `dutyDates` (the active days of the Duty Days tab, without days named TEST) or in `oldDays` (duty days of earlier years). Nothing is written on the record itself, so a date that is added later makes that day real.
- `dutyDates`, `oldDays`, `daysOff` are saved with the people list. The access rules read them. No list or an empty list: nothing can be deleted.
- Walk-ins, updates, links and pins have `day: 'setup'`. Their day is when they were made (`on`) and when they arrived (`srv`): both must be practice before they can go.
- Clearing keeps a practice walk-in or link when the person or the card has a record on a duty day, and compares the duty days with and without the rest before it deletes. The button works only after the check of the practice scans and a backup (Get ready for duty, step 1). Pins, places and Base roles go only with a tick, and only before the first duty day.
- Practice never goes into the hours, the daily report or the file for the tracker.

## Patient records: a module, OFF (0.7)
The switch is `patients` in `settings/main`: `{ on, real, approvedBy, approvedOn, list }`, and `wipe` for a moment while tidying up. Missing = OFF. While OFF no page loads any of its files, and the rules refuse every reading and saving (an Admin can still see what is there, and delete what may go). `tools/patients-page.html` is the source of the page; edit it by hand.
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `patients/<id>` | one save: `{ pid, home (station), day, kind, role, vid, by, srv, n?, list }`. The first record of a patient has the patient's code as its name and the station's next number `n`; `list` is the app's own entries as text | officers; a Scribe: only their station, only today, and the setup | officers and Scribes add. Nothing is ever changed. Delete: Admins, practice days; real ones only by two people (below) |
| `patientcount/<station>` | the last number given, `{ n, pid }`: goes up by one, only together with that patient | officers, the Scribe of that station | the same |
| `patientdays/<day>` | numbers for the daily report, and which stations were open. Never a name | officers | officers; the pass only the open stations. Never deleted for a duty day |
| `scribemail/<fingerprint>` | `{ vid, name }`. Also opens the page My QR code (`my-qr/`): someone signs in and gets only their own ID. The fingerprint is SHA-256 of an email in lower case; the email itself is never saved. Only people who gave consent, only emails that nobody shares | Admins; everyone their own | Admins, when the people are loaded |
| `scribes/<ID>` | the permission of a Scribe: `{ on, day, station, stationName, name, dayName, real, closed, ends, at, by }` | officers, the pass, that Scribe | officers and the pass (not for themselves) |
| `settings/scribes` | `{ ids }`: who can be chosen | officers, the pass | Admins |
| `health/added` (0.19) | missing details an officer filled in: `{ people: { 'ID|Field': { v, by, at } } }`. Used only where the tracker has nothing | officers | officers add, never change; Admins |
| (0.18) details from last time | After Same person: `set` entries with `data.from = { at, no, pid }` bring old details over, each one shown as Not asked yet with its date. A `confirm` entry with `data.of` = asked again, still right. None and No known allergies are never brought over; an earlier allergy that is not in today’s record always shows in red | | |
| `patientlink/<id>` | two records are the same person, or surely not | officers | officers add |
| `watch/<id>` | private notes about a patient | Admins and the main Incident Commander, never the shared owner account | the same. Delete: as patients |
| `watchkey/<id>` | only that there is a note | officers | Admins and the main Incident Commander |

`patientlink`, `watch` and `watchkey` have their rules, but no screen uses them in 0.14.0.

- **The permission.** The Base laptop compares who is deployed as Scribe with `scribes/` after every refresh. A permission lasts 3 hours, never past 11:59 PM, and is renewed while the laptop is open. Moved, called back, excused, timed out, or the module OFF: taken back at once. The rules check it on every new question and every save; an open page closes because it follows its own permission.
- **Practice and real.** Patients of a practice day are made-up. On a duty day the rules refuse every patient until `real` is true, which needs `approvedBy` and `approvedOn`.
- **Two entries.** A Scribe writes someone who is here now, or copies a paper. All times on these pages are in 24 hours; the other pages use AM and PM.
- **Practice patients** go with Clear practice records.
- **Real patients are kept for 5 years**, counted from the latest Tour of Duty of the record: 2027 may go after the Tour of Duty of 2032. `due()` in `firestore.rules` and `dueYear()` in `lib/patients.js` say the same. Nothing goes by itself: an Admin looks once a year, and two people delete.
- **One patient who asks** may have their record deleted earlier, by day and number (`findOne`, `deleteOne`), by two people.
- **After the Tour of Duty** `tidy()` turns the module OFF and deletes the Scribes' permissions, the email fingerprints and the counters. No patient record goes.
- **Never kept on a device, never in the backup file.** Saves are transactions: a save with no signal fails, and is never sent later by itself.
- **The role.** An action made while the module is ON has the mark `pm`. It is always worked out with the role Scribe, also after the module is turned OFF, so places and hours never change.

## Logistics: a module, OFF and blank (0.8)
The switch is `logistics` in `settings/main`: `{ on }`. Missing = OFF. While OFF no page loads any of its files, and the rules refuse every reading and saving (an Admin can still see it, for the backup). Officers only, on the Base laptop and on the website's Logistics page: the one-day pass opens nothing, the scanner never loads it. Screens since 0.10: kits with slots, containers (`box`), categories (`way`).
| Path | Holds | Read | Write |
| --- | --- | --- | --- |
| `logi/<id>` | one action: `{ kind, d (text), by, srv }`. What `d` holds for each kind is in the first comment of `logistics/book.js` | officers | officers add, with their own email and Google's time; from a backup by two people. Never changed. Delete: Admins, only before the first duty day or after the last one, and with two people (0.18) |
| `logipics/<id>` | `{ pic, by, srv }`: a small JPG as text, 90 KB at most. Firebase's photo storage needs the paid plan | officers, one at a time | the same |
- **Nothing is a constant.** Ways of leaving, items, kits and pieces are records of the kind `set`, made by the officers. The four usual ways are only offered with a button.
- **Worked out, never stored:** `logistics/book.js` plays all records in the order of Google's time and gives what is where, what was used and what is missing. A count that finds less: `gone` and `slow` things were used, `back` and `swap` things are missing.
- **Saved together or not at all**, in one transaction. No signal: not saved, said so, never sent later by itself. The same form sent twice is saved once.
- **Practice:** Clear practice records does not touch it, because the stockpile is prepared before the first duty day. The Logistics card has its own Empty: only the movements, or everything.
- **Cost:** the first opening on a laptop reads every record once (about 1,100 for 20 kits on 12 days); after that only new ones.
- **Backup:** the records and photos are in the backup file, also when only some days are chosen.

## People whose IDs were made again (0.8)
`moves()` in `lib/people.js` compares the names of the old and the new list. In `savePeople`: corrections, the main Incident Commander and officers' own IDs go with the person; a correction of someone who left is taken out. If a duty day already has a record, nothing is saved: hours are kept by ID number. Another Duty Year: nothing is moved.

## After the first test, 29 December (0.9)
- **Who can be a Scribe:** `settings/scribes` is written only when the people are loaded with Patients ON. While it is missing, the Admin page shows Load who can be a Scribe, and the laptop says so (`patients.none`).
- **Walk-ins as Scribe:** an email typed on their card (`health/walkins`) and consent of this year are enough. The officer's laptop adds `scribemail/<fingerprint>` when it deploys them. The rules let an officer add or delete only fingerprints of walk-in IDs. A one-day pass can't deploy a walk-in as Scribe.
- **Small safety steps** are in `tools/care.js`: Time in? after a name from the search; Incident Commander is never a walk-in, always asked, never the first choice.
- **Logistics:** nothing is sent to an Inactive place. Things that are there can come back.
- Check: `python3 checks/care.py`.
- **0.9.1, 29 December:** categories in Deploy here and Add people (`tools/care.js`).
- **0.9.3, 29 December:** a time out can always be saved, also when this device has no time in (phone, laptop search and card); it counts when the time in arrives, and the bell says so after 10 minutes without one. Stand-in Incident Commander: registered IDs only, two questions. Patient age groups from 18: 18 to 24, 25 to 34, 35 to 44, 45 to 54, 55 to 64, 65 or older.

## One site, and who can change the duty map (0.9.4 and 0.9.5, 29 December 2026)
- **Home and one sign-in** (`tools/home.js`): the group's website (repository `slscicebphil.github.io`) has the team page `/team/`. An account without access is told so, with no second sign-in; another account is chosen on `/account/`.
- **`mapLock`** in `settings/main`: missing or false = every officer can change the duty map. True = only the owner, officers with `map: true`, the officer whose `vid` is `mainIc`, and the stand-in named in `pass/ic` in the last 30 minutes (written by a laptop of one of the others, every 10 minutes while they hold the role). It covers every event of the kind `op`. Scans, walk-ins and details stay open to all officers. Two people can put back a backup, with every event in it.
- **The view**, `dashboard/?view`: names, categories, places and roles from the shared picture (`days/<date>`), so it can be about 90 seconds old and costs as little as a phone with the scanner. Its own storage `duty.view.`. No phone numbers, clearance or health details, no modules.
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
- **Erase this laptop's copy** is no longer in the dashboard's menu. The scanner still has Erase under Sync, and both erase by themselves after the last duty day.
- Check: `python3 checks/phone.py`.

## What works with no internet: the sign (1 January 2027)
- **`tools/offline.js`** (the sign, built into the dashboard, the scanner and Patients, and into `logistics/offline-sign.js` for the Logistics page of the website) and **`tools/offline-lists.js`** (its words).
- "No internet" = the device says so, or this site did not answer twice. The question goes to this site every 30 seconds, never to Firebase.
- "Everything is sent" shows only when nothing waits (scans, actions, reports, the modules) and a new answer from Firebase came after the return.
- A function that starts or stops working offline: change its line in `tools/offline-lists.js`.
- Check: `python3 checks/offline-sign.py`.

## The Summary page (1 January 2027)
- **`tools/summary.js`** (the button, the look, the guide) and **`lib/summary-page.js`** (the page, loaded when it is opened). Officers only. It writes nothing online.
- It counts with `lib/reports.js` only, so it always says the same as the Tour of Duty report.
- Reads: one for each duty day so far and one for the Tour of Duty report, when it opens and with Refresh. Today follows from what the laptop has already (`summaryToday` in `lib/bridge.js`).
- Check: `python3 checks/summary.py`.
