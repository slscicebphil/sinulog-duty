# Sinulog Duty

Volunteer attendance and deployment for the Sinulog Tour of Duty of Surf Life Saving Cebu. Plain JavaScript pages on GitHub Pages, with Firebase (free plan) behind them. This file is for 0.23.0. How to set up a new computer: `workshop/README.md`.

| Part | What it is |
| --- | --- |
| `index.html` | the Admin page: get ready for duty, people, officers, hours, backups, modules |
| `scanner/` | the phone scanner, also with no signal |
| `dashboard/` | the duty map: Base laptop, TV, phone and tablet |
| `patients/` | the page of the Scribes, and the patient screens of the dashboard |
| `logistics/` | the Logistics screens |
| `guide/` | how to use it, with QR codes |
| `privacy.html` | the Privacy Notice |
| `lib/` | the shared parts. `lib/bridge.js` is the only way to Firebase |
| `mods/` | extra features, each with its own switch |
| `tools/` | the build |
| `checks/` | the tests, with pretend people and a pretend Firebase. See `checks/README.md` |
| `firestore.rules` | who may read and write what. This is the real lock |
| `DESIGN.md` | what Firebase holds, and the rules in words |

**The complete source is in the group's private copy.** The public copy has no `checks/` and only a few files of `tools/`, so it can't be built from the public copy alone.

## What not to edit by hand
`tools/build.js` makes these from the tracker's code and from the other files in `tools/`:
- `scanner/index.html` and `scanner/sw.js`
- `dashboard/index.html` and `dashboard/sw.js`
- `lib/rules.js`
- `patients/index.html`: change `tools/patients-page.html`, the source of that page

Each `tools/<name>.js` is one feature. Its first comment says what it does and how to take it out:
- `tools/control.js`: who can change the duty map, Incident Commander
- `tools/care.js`: small safety steps
- `tools/excused.js`: one time out a day, Excused
- `tools/flags.js`: flags on a person's card, words of the practice lock
- `tools/home.js`: Home button, one sign-in
- `tools/phone.js`: the full dashboard on a phone or tablet
- `tools/roles.js`: order of the roles on a place's card
- `tools/reports.js`: daily report and Tour of Duty report
- `tools/practice.js`: the practice bar
- `tools/patients.js`: patient records
- `tools/logistics.js`: Logistics
- `tools/details.js`: missing details, Check their ID
- `tools/note-alert.js`: alerts about notes

## Change and publish
1. Edit. Raise the version in `tools/build.js` (PAGE) and `lib/bridge.js` (VERSION).
2. Build: see `checks/README.md`. The build puts the same version in `index.html`: check that all three are the same.
3. Run the checks.
4. Were the rules changed? Fill in the owner's email with `tools/rules.sh`, saved outside this folder. Paste the result in Firebase console > Firestore Database > Rules, and press Publish. **Rules first, pages after.**
5. Upload the pages. Every device must then show the same version.

To undo: put the earlier files back and raise the version again. Never lower it.

`lib/config.js` holds the Firebase project's settings. They are meant to be public; the access rules protect the data.

Never put names, emails of people, ID lists, spreadsheet addresses, health details, passwords or service account keys here.
