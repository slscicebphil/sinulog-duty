# Sinulog Duty

The Firebase version of the Sinulog Tour of Duty Tracker of Surf Life Saving Cebu, for real duty. Tester is a separate copy, for practice.

- `index.html`: the maintainer page (people, officers, hours, backups). `scanner/`: phones. `dashboard/`: the Base laptop and TV. `guide/`: how to use it, with QR codes.
- `DESIGN.md`: what Firestore holds, and who may read or write each part.
- `firestore.rules`: the access rules. Put the owner's email in with `tools/rules.sh`, then paste the result in the Firebase console (Firestore Database > Rules).
- `lib/config.js`: the Firebase project's settings. They are meant to be public; the access rules protect the data.
- `scanner/`, `dashboard/` and `lib/rules.js` are made by `tools/build.js` from a copy of the tracker's code. Change the build, not those files.
- `checks/`: the tests, with pretend people and a pretend Firebase. See `checks/README.md`.

**Practice or real (0.6).** Records on the duty days are real, records on any other day are practice. `lib/practice.js` has the rules, `tools/practice.js` the orange bar and tags, and `firestore.rules` refuses to delete anything of a duty day. After changing `firestore.rules`, publish the rules first and the pages after.

**Patient records (0.7).** A module that starts OFF. `lib/patients.js` (Base laptop), `patients/` (the page of the Scribes and of the Base laptop), `lib/patients-store.js` (how a save becomes a record), `lib/patients-page.js` (maintainer page), `tools/patients.js` (the build). `patients/index.html` and `scribe-qr.svg` are made by the build. The first comment of `lib/patients.js` says how to turn it off and how to take it out.

**Logistics (0.8).** A module that starts OFF and blank. `lib/logistics.js` (Firebase), `logistics/book.js` (what is where, worked out from the records), `logistics/logistics.js` (the screens on the Base laptop), `lib/logistics-page.js` (maintainer page), `tools/logistics.js` (the build). The first comment of `lib/logistics.js` says how to turn it off and how to take it out.

`lib/handback.js` makes the file that brings the hours back to the tracker (Tracker > Bring in records from Sinulog Duty).

To change something: edit, raise the version in `tools/build.js` (PAGE), `lib/bridge.js` (VERSION) and `index.html`, build, run the checks, publish. Then every device must show the same version.
To undo: go back to the earlier files and raise the version again. Never lower it.

Never put names, ID lists, spreadsheet addresses, health details, passwords or service account keys here.
