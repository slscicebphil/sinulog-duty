# Sinulog Duty

The Firebase version of the Sinulog Tour of Duty Tracker of Surf Life Saving Cebu, for real duty. Tester is a separate copy, for practice.

- `index.html`: the maintainer page (people, officers, hours, backups). `scanner/`: phones. `dashboard/`: the Base laptop and TV. `guide/`: how to use it, with QR codes.
- `DESIGN.md`: what Firestore holds, and who may read or write each part.
- `firestore.rules`: the access rules. Put the owner's email in with `tools/rules.sh`, then paste the result in the Firebase console (Firestore Database > Rules).
- `lib/config.js`: the Firebase project's settings. They are meant to be public; the access rules protect the data.
- `scanner/`, `dashboard/` and `lib/rules.js` are made by `tools/build.js` from a copy of the tracker's code. Change the build, not those files.
- The build tools (`tools/build.js`) and the tests (`checks/`) are in the maintainers' private backup, branch `duty`.

`lib/handback.js` makes the file that brings the hours back to the tracker (Tracker > Bring in records from Sinulog Duty).

To change something: edit, raise the version in `tools/build.js` (PAGE), `lib/bridge.js` (VERSION) and `index.html`, build, run the checks, publish. Then every device must show the same version.
To undo: go back to the earlier files and raise the version again. Never lower it.

Never put names, ID lists, spreadsheet addresses, health details, passwords or service account keys here.
