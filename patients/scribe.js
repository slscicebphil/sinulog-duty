/*
 * scribe.js: the Scribe's phone and Firebase. Part of the patient module; the page is patients/index.html.
 *
 * The Scribe signs in with Google. The access rules find their ID by the fingerprint of the email, and check on every reading and saving that the Base
 * laptop's permission is on: which station, today, not ended. This file follows that permission: moved = the other station's list; ended = the phone
 * forgets everything. Records are in memory only. The sign-in is kept apart from the scanner's, so an officer's phone is not signed out by it.
 */
import { initializeApp } from '../lib/fb/firebase-app.js';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut, onAuthStateChanged } from '../lib/fb/firebase-auth.js';
import * as F from '../lib/fb/firebase-firestore.js';
import { FIREBASE } from '../lib/config.js';
import { save as store, read, mark, ymd, ms, fail, noSignal } from '../lib/patients-store.js';
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);         // checks on a developer's own computer use a pretend Firebase
const app = initializeApp(LOCAL ? { apiKey: 'demo', projectId: 'demo-sinulog-duty', authDomain: 'demo.invalid' } : FIREBASE, 'scribe'), auth = getAuth(app), db = F.initializeFirestore(app, { localCache: F.memoryLocalCache() });
auth.languageCode = 'en';
if (LOCAL) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectFirestoreEmulator(db, '127.0.0.1', 8088); }
const WAIT = 20000, within = (p, t = WAIT) => { let x; p.catch(() => {}); return Promise.race([p, new Promise((_, no) => { x = setTimeout(() => no(fail('No signal')), t); })]).finally(() => clearTimeout(x)); };
const me = () => String((auth.currentUser || {}).email || '').toLowerCase(), denied = (e) => /permission-denied/.test((e && e.code) || '');
const ready = new Promise((ok) => onAuthStateChanged(auth, () => ok()));
const NO = 'This opens only for someone deployed as Scribe now. Ask Base to deploy you as Scribe, then sign in again with the email on your registration.';
const ENDED = 'You are not a Scribe any more, so this phone is signed out of the patient app. Papers you did not finish: bring them to Base.';
let S = null, tell = () => {};                                                // S = { vid, permit, station, docs, setups, live: { permit, list }, had }

/** Why this person can't be in now, or null. */
function wrong(p, had) {
  if (!p || !p.on) return fail(had ? ENDED : NO, had ? 'SCRIBE_ENDED' : 'SCRIBE_NO');
  if (p.day !== ymd(Date.now())) return fail(had ? 'The day is over. Ask Base to deploy you as Scribe again.' : NO, 'SCRIBE_ENDED');
  if (ms(p.ends) <= Date.now()) return fail('Base has not confirmed your station for some hours. Keep using the papers, and ask Base to check the internet of the laptop. Then sign in again.', 'SCRIBE_ENDED');
  return p.closed ? fail(p.closed, 'SCRIBE_NO') : null;
}
const off = () => fail('The patient app is turned off. Use the papers only.', 'OFF');
function close() { if (!S) return; const x = S; S = null; x.stop.forEach((f) => f()); if (x.stopList) x.stopList(); x.docs.clear(); }
/** Follows a question; ok = the first answer from the server. */
function follow(q, take, lost) { return new Promise((ok, no) => { let first = true; const stop = F.onSnapshot(q, { includeMetadataChanges: true }, (s) => { take(s); if (first && !s.metadata.fromCache) { first = false; ok(stop); } }, (e) => { lost(e); no(e); }); }); }
/** Today's records of the station the permission names. */
async function openList(x) {
  const st = x.permit.station; if (x.station === st) return; if (x.stopList) x.stopList(); x.stopList = null; x.station = st; x.docs = new Map(); x.live = false;
  let stop; const p = follow(F.query(F.collection(db, 'patients'), F.where('home', '==', st), F.where('day', '==', ymd(Date.now()))), (s) => {
    if (S !== x || x.station !== st) return; x.live = !s.metadata.fromCache; s.docChanges().forEach((c) => (c.type === 'removed' ? x.docs.delete(c.doc.id) : x.docs.set(c.doc.id, c.doc.data({ serverTimestamps: 'estimate' })))); if (x.open) tell();
  }, (e) => { x.live = false; x.lost = e; if (x.open) tell(); });
  stop = await within(p); if (S !== x || x.station !== st) stop(); else x.stopList = stop;
}
async function open() {
  if (S && S.open && !S.lost) return S; if (S) close(); const x = S = { docs: new Map(), stop: [], live: false, had: !!open.had };
  try {
    const m = await within(F.getDocFromServer(F.doc(db, 'scribemail', await mark(me())))); if (!m.exists()) throw fail('This email is not on the list of volunteers. Sign in with the email on your registration, or ask Base.', 'SCRIBE_NO'); x.vid = m.data().vid;
    const watch = follow(F.doc(db, 'scribes', x.vid), (s) => { if (S !== x) return; x.permit = s.exists() ? s.data({ serverTimestamps: 'estimate' }) : null; if (!x.open) return; if (!wrong(x.permit, true) && x.permit.station !== x.station) openList(x).then(() => tell(), (e) => { x.lost = e; tell(); }); else tell(); }, (e) => { x.lost = e; if (x.open) tell(); });
    const stop = await within(watch); if (S !== x) { stop(); throw fail('No signal'); } x.stop.push(stop);
    const bad = wrong(x.permit, x.had); if (bad) throw bad;
    const q = await within(F.getDocsFromServer(F.query(F.collection(db, 'patients'), F.where('kind', '==', 'setup')))); x.setups = q.docs.map((d) => d.data()).sort((a, b) => ms(a.srv) - ms(b.srv)).slice(-1);
    await openList(x); x.open = true; open.had = true; return x;
  } catch (e) { if (S === x) close(); throw denied(e) ? off() : e.code && /^(SCRIBE_|OFF)/.test(e.code) ? e : noSignal(e); }
}
/** What the page shows now: who, which station, today's patients there. */
async function load() {
  await ready; if (!auth.currentUser) throw fail('Sign in with Google first.', 'SIGN_IN');
  const x = await open(), bad = wrong(x.permit, true); if (bad) { close(); throw bad; } if (x.lost) { const e = x.lost; close(); throw denied(e) ? await gone() : noSignal(e); }
  if (x.station !== x.permit.station) await openList(x);
  if (!x.live || !navigator.onLine) throw fail('No signal');
  const p = x.permit; return { who: { id: x.vid, name: p.name }, station: p.station, places: [[p.station, p.stationName, 'Station']], day: p.day, dayName: p.dayName, real: p.real === true, entries: [].concat(...x.setups.concat([...x.docs.values()]).map(read)) };
}
/** Firebase refused something: is the module off, or is this person not a Scribe any more? */
async function gone() {
  try { const vid = (await within(F.getDocFromServer(F.doc(db, 'scribemail', await mark(me()))))).data().vid, s = await within(F.getDocFromServer(F.doc(db, 'scribes', vid))); return wrong(s.exists() ? s.data() : null, true) || fail('Firebase refused this. Nothing was saved. Tell Base.', 'PATIENT_NO'); }
  catch (e) { return denied(e) ? off() : noSignal(e); }
}
async function save(entries) {
  const x = await open(), bad = wrong(x.permit, true); if (bad) { close(); throw bad; } if (!navigator.onLine) throw fail('No signal');
  try { return await within(store({ F, db, me }, entries, { role: 'scribe', vid: x.vid, station: x.permit.station })); }
  catch (e) { throw denied(e) ? await gone() : /^(PATIENT_|SAVED|MOVED)/.test(e.code || '') ? e : noSignal(e); }
}
async function signIn(test) {
  try {
    if (LOCAL) { const n = test || globalThis.TEST_AS || 'tester'; await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: n, email: n + '@example.com', email_verified: true }))); }
    else { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); }
  } catch (e) { const c = String((e && e.code) || ''); throw fail(/popup-closed|cancelled-popup/.test(c) ? 'The Google window was closed before it finished. Try again.' : /popup-blocked/.test(c) ? 'The browser blocked the Google window. Allow pop-ups for this page, then try again.' : 'No connection. Check the signal, then try again.', 'SIGN'); }
}
async function leave() { close(); open.had = false; await signOut(auth).catch(() => {}); }
export const signedIn = async () => { await ready; return !!auth.currentUser; };
export { load, save, signIn, leave };
export const onChange = (fn) => { tell = fn; };
