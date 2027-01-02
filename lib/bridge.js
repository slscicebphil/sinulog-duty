/*
 * bridge.js: connects the Sinulog Duty pages to Firebase. This is the version for real duty; Tester is a separate copy for practice.
 *
 * How it works, in plain words
 *  - Every scan and every dashboard action is one small record ("event") in Firestore. Its ID is made on the phone or laptop, so sending it
 *    twice still counts once. Officers can add records, never edit or delete them.
 *  - Every open page works out the day itself with the tracker's own rules (lib/rules.js), in the order the server received the records.
 *    All pages therefore show the same picture. Laptops hear about new records at once; phones follow a shared picture of the day.
 *  - Nothing here writes to a spreadsheet. People, clearances and IDs are loaded from the tracker on the Admin page (index.html).
 *
 * In Firestore: DESIGN.md has the full list and who may read or write each part. Who can get in is decided by firestore.rules, not here.
 *
 * A phone is only erased when Firebase itself says that the officer's access was removed. A wrong access rule, a used-up limit or a bad
 * connection never erases anything, and scans that were not sent yet are kept even when access is removed.
 *
 *  v0.9.5 29 Dec 2026  Who can change the duty map (mapAccess, watch, nameIc; tools/control.js).
 *  v0.10  29 Dec 2026  New Logistics screens (logistics/): kits with slots, containers, categories. The same records as before.
 *  v0.9.4 29 Dec 2026  One site, one sign-in: Home buttons (tools/home.js).
 *  v0.9 29 Dec 2026  After an Admin's first test: a walk-in with an email can be a Scribe; the laptop knows when the list of Scribes was never loaded.
 *  v0.8 28 Dec 2026  The Logistics module (lib/logistics.js), OFF and blank until an Admin turns it on. When the tracker made the IDs again,
 *                    corrections, the main Incident Commander and officers' own IDs go with the person.
 *  v0.7 28 Dec 2026  The patient module (lib/patients.js), OFF until an Admin turns it on. While OFF nothing of it is loaded.
 *  v0.6 28 Dec 2026  Practice or real by date (lib/practice.js), in place of the test stage and Start real duty.
 *  v0.4 28 Dec 2026  Rules of tracker 0.27 (10 PM, station roles). Health details in their own records. The one-day pass. Daily report numbers.
 *                    Corrections, who may give a pass, usable Spare IDs. The hours go back to the tracker with a file (lib/handback.js).
 *  v0.3 26 Dec 2026  The locked map preset "Basilica Station Assignments" (tools/preset.json) is there from the start, every day.
 *  v0.2 25 Dec 2026  Connected to the group's Firebase project. Backups by days or everything; hours for up to 31 days.
 *  v0.1 25 Dec 2026  First duty version, from Tester v1.8.
 */
import { initializeApp } from './fb/firebase-app.js';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut as fbSignOut, onAuthStateChanged }
  from './fb/firebase-auth.js';
import { initializeFirestore, memoryLocalCache, connectFirestoreEmulator, collection, doc, query, where, orderBy, limit,
  onSnapshot, getDocsFromServer as getDocs, getDocFromServer, getCountFromServer, deleteField, setDoc, writeBatch, serverTimestamp, Timestamp, Bytes, documentId }
  from './fb/firebase-firestore.js';
import { createEngine, RULES_VERSION } from './rules.js';
import { createStats, deviceKind } from './stats.js';
import { FIREBASE } from './config.js';
import { listDays, realDays, listWarning, daysGone, makePlan, runPlan, lockOn } from './practice.js';
import { moves } from './people.js';
import { flagText } from './final.js';

export const VERSION = '0.23.0';
export { RULES_VERSION };
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);        // checks on a developer's own computer use a pretend Firebase
const PORTS = ((typeof location !== 'undefined' && new URLSearchParams(location.search || '').get('emu')) || '9099-8088').split('-').map(Number);
/** False until the group's Firebase project is filled in (lib/config.js). */
export const REAL = LOCAL || !!FIREBASE.projectId;
const app = initializeApp(LOCAL || !REAL ? { apiKey: 'demo', projectId: 'demo-sinulog-duty', authDomain: 'demo.invalid' } : FIREBASE,
  (LOCAL && new URL(import.meta.url).searchParams.get('dev')) || undefined);   // the stress test runs many pretend devices in one page
export const auth = getAuth(app); auth.languageCode = 'en';
const DEV = (LOCAL && new URL(import.meta.url).searchParams.get('dev')) || '';
export const db = initializeFirestore(app, { localCache: memoryLocalCache() });
if (LOCAL) { connectAuthEmulator(auth, 'http://127.0.0.1:' + PORTS[0], { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', PORTS[1]); }

const WAIT_MS = 20000, GIVE_MS = 900000;                       // giving a pass: 15 minutes for each sign-in
// A second sign-in beside the first, for the shared Base laptop: a new person, an officer who takes over, or someone who gives the pass. The
// person who has the laptop stays signed in until the new sign-in has passed every check.
let two = null;
function second() {
  if (two) return two;
  const a = initializeApp(app.options, 'second' + DEV), t = { auth: getAuth(a), db: initializeFirestore(a, { localCache: memoryLocalCache() }), cred: null, until: 0 };
  t.auth.languageCode = 'en';
  if (LOCAL) { connectAuthEmulator(t.auth, 'http://127.0.0.1:' + PORTS[0], { disableWarnings: true }); connectFirestoreEmulator(t.db, '127.0.0.1', PORTS[1]); }
  return (two = t);
}
const secondMe = () => String(((two && two.auth.currentUser) || {}).email || '').toLowerCase();
/** The date in the Philippines (always 8 hours ahead of UTC), as 2027-01-17. */
export const ymd = (t) => new Date(new Date(t).getTime() + 28800000).toISOString().slice(0, 10);
const fail = (message, code) => Object.assign(new Error(message), { code: code || '' });
const within = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(fail('Could not reach Firebase. Check the internet, then try again')), ms); })]).finally(() => clearTimeout(t)); };
export function why(e) {
  const c = String((e && e.code) || '');
  if (/popup-closed|cancelled-popup/.test(c)) return 'The Google window was closed before it finished. Try again.';
  if (/popup-blocked/.test(c)) return 'The browser blocked the Google window. Allow pop-ups for this page, then try again.';
  if (/permission-denied/.test(c)) return 'This Google Account is not on the approved Officers list. Use another account, or ask an Admin to add this one.';
  if (/resource-exhausted/.test(c)) return 'The free daily limit of Firebase is used up. It starts again at 4 PM, Philippine time. Records stay on this device until then.';
  if (/network|unavailable/.test(c)) return 'No connection. Check the internet, then try again.';
  return (e && e.message) || 'Something went wrong. Check the internet, then try again. If it happens again, tell an Admin.';
}

// ---------- How the app is doing: kept on this device, sent as one small record at most every 15 minutes ----------
export const stats = createStats();
const PAGE = /\/scanner\//.test(location.pathname || '') ? 'Scanner' : /\/dashboard\//.test(location.pathname || '') ? 'Dashboard' : 'Start page', STATS_MS = 900000;
const mem = {}, box = { get(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } }, set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } } };
const myId = () => { let i = box.get('duty.device'); if (!i) { i = Math.random().toString(36).slice(2, 8); box.set('duty.device', i); } return i; };
let statsDay = ymd(Date.now()), statsSent = 0, asked = 0;
const statsKey = () => 'duty.stats.' + PAGE + '.' + statsDay;
try { const x = JSON.parse(box.get(statsKey()) || 'null'); if (x && x.t) stats.load(x); } catch (e) { /* start empty */ }
const keepStats = () => box.set(statsKey(), JSON.stringify(stats.data()));
/** Saves this device's numbers in Firebase. now = at once, when someone asked for them. */
export async function sendStats(now) {
  keepStats();
  if (slots.has('stats') || !stats.changed() || !auth.currentUser || (typeof navigator !== 'undefined' && navigator.onLine === false) || (!now && Date.now() - statsSent < STATS_MS)) return;
  statsSent = Date.now(); const day = statsDay;
  stats.add('writes', 1); const body = JSON.parse(JSON.stringify(stats.data())); stats.kept();
  await within(once('stats', () => setDoc(doc(db, 'stats', day + '_' + myId() + '_' + PAGE.replace(' ', '')), Object.assign(body, { day, page: PAGE, device: myId(), kind: deviceKind(), version: VERSION, at: serverTimestamp() }))), WAIT_MS);
}
const tick = () => { setTimeout(tick, 60000);
  if (statsDay !== ymd(Date.now())) { const go = sendStats(true).catch(() => {}); go.then(() => { statsDay = ymd(Date.now()); stats.load({ t: {}, c: {}, e: {} }); }); } else sendStats().catch(() => {}); };
statsSent = Date.now() - STATS_MS + 120000;                                    // the first time after 2 minutes
setTimeout(tick, 60000);
if (typeof window !== 'undefined') {
  let gone = 0; const lost = () => { if (!gone) { gone = Date.now(); stats.add('lost'); } }, back = () => { if (gone) { stats.add('lostMs', Date.now() - gone); gone = 0; } };
  addEventListener('offline', lost); addEventListener('online', back); if (navigator.onLine === false) lost();
  addEventListener('pagehide', keepStats); document.addEventListener('visibilitychange', () => { if (document.hidden) sendStats().catch(() => {}); });
  addEventListener('error', (e) => stats.error('Page error: ' + e.message)); addEventListener('unhandledrejection', (e) => stats.error('Page error: ' + ((e.reason && e.reason.message) || e.reason)));
  try { new PerformanceObserver((l) => l.getEntries().forEach((x) => { if (x.duration > 200) stats.time('freeze', x.duration); })).observe({ type: 'longtask', buffered: true }); } catch (e) { /* not in this browser */ }
  const nav = () => { const n = performance.getEntriesByType('navigation')[0]; if (n && n.loadEventEnd) stats.time('load', n.loadEventEnd); };
  if (document.readyState === 'complete') setTimeout(nav, 0); else addEventListener('load', () => setTimeout(nav, 0));
}
/** Asks every open device to send its numbers now. */
export async function askStats() { asked = Date.now(); await sendStats(true); await within(setDoc(doc(db, 'settings', 'main'), { collect: asked }, { merge: true }), WAIT_MS); count(0, 1); }
export async function readStats(day) { const s = await within(getDocs(query(collection(db, 'stats'), where('day', '==', day))), WAIT_MS); count(Math.max(1, s.size), 0); return s.docs.map((x) => Object.assign({}, x.data(), { at: x.data().at ? x.data().at.toMillis() : 0 })); }

// ---------- Usage counter (this device only) ----------
const useKey = () => 'duty.use.' + ymd(Date.now());
function count(reads, writes) {
  try { const u = JSON.parse(localStorage.getItem(useKey()) || '{"r":0,"w":0}'); u.r += reads; u.w += writes; localStorage.setItem(useKey(), JSON.stringify(u)); } catch (e) { /* no storage */ }
  if (reads) stats.add('reads', reads); if (writes) stats.add('writes', writes);
}
export function usage() { try { return JSON.parse(localStorage.getItem(useKey()) || '{"r":0,"w":0}'); } catch (e) { return { r: 0, w: 0 }; } }
export const counted = count;

// ---------- Sign-in ----------
let known; const knownP = new Promise((ok) => onAuthStateChanged(auth, (u) => { const was = known; known = u || null; ok(); if ((was && was.uid) !== (known && known.uid)) stop(); }));
export async function signedIn() { await knownP; return auth.currentUser; }
export async function signIn(testEmail) {
  try {
    if (LOCAL) { await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: testEmail || 'tester', email: (testEmail || 'tester') + '@example.com', email_verified: true }))); }
    else { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await signInWithPopup(auth, p); }
  } catch (e) { throw fail(why(e), e.code); }
  return auth.currentUser.email;
}
/** Tries a sign-in without touching the one in use. testEmail only counts on localhost. */
export async function signInTry(testEmail) {
  const t = second(); let c;
  try {
    if (LOCAL) { const n = testEmail || globalThis.TEST_AS || 'tester'; c = GoogleAuthProvider.credential(JSON.stringify({ sub: n, email: n + '@example.com', email_verified: true })); await signInWithCredential(t.auth, c); }
    else { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); c = GoogleAuthProvider.credentialFromResult(await signInWithPopup(t.auth, p)); }
  } catch (e) { throw fail(why(e), e.code); }
  t.cred = c; t.until = Date.now() + GIVE_MS;
  return { token: 'second', exp: Math.floor(Date.now() / 1000) + 60 * 86400, email: secondMe() };
}
/** The second sign-in becomes the one in use. */
export async function adopt() {
  if (!two || !two.cred) { if (auth.currentUser) return; throw fail('Sign in again', 'SIGN_IN'); }
  const c = two.cred; stop();
  try { await signInWithCredential(auth, c); } catch (e) { throw fail(why(e), e.code); }
  two.cred = null; two.until = 0; fbSignOut(two.auth).catch(() => {});
}
/** What closing and opening the app does: the live connection starts again. */
export async function reopen() { stop(); return open(); }
export async function signOut() { stop(); await fbSignOut(auth); }

export const me = () => String((auth.currentUser || {}).email || '').toLowerCase();
const denied = (e) => /permission-denied/.test(String((e && e.code) || ''));
/** Asks Firebase about this account only: 'yes', 'no' (access removed or never given) or 'unknown' (no answer: never erase on that). */
async function myAccess() {
  try { const s = await within(getDocFromServer(doc(db, 'officers', me())), WAIT_MS); count(1, 0); return s.exists() && s.data().active === true ? 'yes' : 'no'; }
  catch (e) { return 'unknown'; }
}
const millis = (t) => (!t ? 0 : typeof t === 'number' ? t : t.toMillis());
const passOn = (p, email) => !!p && p.email === email && p.ended === false && millis(p.ends) > Date.now();
/** This account's one-day pass: 'on', 'over' (it had one), 'none' or 'unknown'. */
async function passState(from = db, email = me()) {
  try { const s = await within(getDocFromServer(doc(from, 'pass', 'now')), WAIT_MS); count(1, 0); return !s.exists() || s.data().email !== email ? 'none' : passOn(s.data(), email) ? 'on' : 'over'; }
  catch (e) { return denied(e) ? 'none' : 'unknown'; }
}
/** Turns a Firebase error into a plain one. NOT_OFFICER (the page erases its copy) only when this account's own record says so. */
async function explain(e) {
  if (e && e.code === 'NOT_OFFICER') return e;
  if (!denied(e)) return e instanceof Error && !e.code ? e : fail(why(e), '');
  if (live && live.pass) return (await passState()) === 'over' ? fail('This one-day pass has ended. An officer can sign in here, or give a new pass.', 'PASS_ENDED') : fail('The one-day pass can\'t do this. Ask an officer', '');
  const a = await myAccess();
  if (a === 'no' && (await passState()) === 'over') return fail('This one-day pass has ended. An officer can sign in here, or give a new pass.', 'PASS_ENDED');
  return a === 'no' ? fail(why(e), 'NOT_OFFICER') : fail('Firebase refused this. Nothing was erased. Ask an Admin to check the access rules', '');
}
/** Who this account is. The owner written in the access rules gets in without a record, and the record is then made. */
export async function access() {
  if (!REAL) throw fail('Not connected to Firebase yet');
  const u = await signedIn(); if (!u) throw fail('Sign in first', 'SIGN_IN');
  const ref = doc(db, 'officers', me()); let s;
  try { s = await within(getDocFromServer(ref), WAIT_MS); count(1, 0); } catch (e) { throw fail(why(e), e.code === 'permission-denied' ? 'NOT_OFFICER' : e.code); }
  if (s.exists() && s.data().active === true) return { email: me(), name: s.data().name || '', manage: s.data().manage === true, approve: s.data().approve === true };
  try { await within(setDoc(ref, { name: u.displayName || '', active: true, manage: true, by: me(), at: serverTimestamp() }), WAIT_MS); count(0, 1); return { email: me(), name: u.displayName || '', manage: true }; }
  catch (e) { throw denied(e) ? fail(why(e), 'NOT_OFFICER') : fail(why(e), e.code); }
}
/** The real days, and a warning when the list is not right for today. null when not known yet. A phone keeps it, so it knows with no signal too. */
export const dutyInfo = () => (live && live.rosterKnown ? { days: realDays(live.roster), first: listDays(live.roster)[0] || '', warn: listWarning(live.roster, Date.now()), ready: live.settings.ready && live.settings.ready.auto && live.settings.ready.auto.first === listDays(live.roster)[0] ? { at: live.settings.ready.auto.at, bad: live.settings.ready.auto.bad || 0, kept: !!live.settings.ready.auto.kept } : null, epoch: live.settings.epoch || 0, setup: [live.settings.usableSpares || '', live.settings.timeRule || '', live.settings.mainIc || '', live.rosterAt].join('|') } : null);      // setup: a new choice or people list makes the dashboard load everything again at once, not after 15 minutes

// ---------- The live picture ----------
// Laptops listen to every new event. Phones don't: they listen to one record, days/<day>, the "saved picture" of the day so far, and add
// their own scans on top. Any device that opens starts from the saved picture and reads only what came after it. Without this, every
// phone read the whole day again each time it was opened, and a busy day went over Firebase's free limit (stress test, 25 Dec 2026).
let role = /\/scanner\//.test(location.pathname || '') ? 'phone' : 'laptop';
export function setRole(r) { role = r; }
const FAST = LOCAL && /fast/.test(location.search);               // the checks don't wait minutes
const SAVE_MS = FAST ? 2500 : 90000, SAFE_MS = FAST ? 500 : 10000, STALE_MS = FAST ? 6000 : 240000;       // how often the picture is saved · leave out the last seconds · when a phone looks for news itself
let live = null;                       // { day, engine, base (the saved picture in use), from (its last event), after: Map of newer events, ... }
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const tell = () => listeners.forEach((fn) => fn());
function stop() { closeMod(); if (!live) return; const L = live, e = fail('Could not reach Firebase. Check the internet, then try again', 'RESTART'); live = null; clearTimeout(L.saver); L.off.forEach((f) => f()); L.no(e); L.waiting.forEach((w) => w.no(e)); }
const order = (a, b) => a.srv - b.srv || (a.seq || 0) - (b.seq || 0) || (a.id < b.id ? -1 : 1);
const evCol = () => collection(db, 'events'), mine = (L, e) => e.day === L.day || e.day === 'setup' || e.card;
const toEvent = (s) => { const x = s.data(); return Object.assign({}, x, { id: s.id, srv: x.srv ? x.srv.toMillis() : 0 }); };

async function pack(text) {
  if (typeof CompressionStream === 'undefined') return { text };
  return { zip: Bytes.fromUint8Array(new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())) };
}
async function unpack(d) {
  if (d.text) return d.text;
  if (!d.zip || typeof DecompressionStream === 'undefined') return '';
  return new Response(new Blob([d.zip.toUint8Array()]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
/** Everything the picture depends on besides the events. If any of it changes, every device starts again. */
const keyOf = (L) => [VERSION, RULES_VERSION, L.settings.epoch || 0, L.settings.mainIc || '', L.settings.usableSpares || '', L.settings.timeRule || '', L.rosterAt].join('|');
/** The patient module (lib/patients.js): loaded only while it is ON. Closed whenever the live connection stops, so nothing of it stays for the next person. */
const modOn = (L) => !!(L.settings.patients && L.settings.patients.on === true);
let modP = null, modUse = null, modGen = 0;
const modTools = async (L) => ({ F: await import('./fb/firebase-firestore.js'), db, me, within, count, explain, ms: WAIT_MS, closed: () => M_.closedToday(L.settings.patients, L.roster, ymd(Date.now())), real: (day) => (L.settings.patients || {}).real === true && realDays(L.roster).includes(day), blocked: (day) => (L.settings.patients || {}).real !== true && realDays(L.roster).includes(day) });
let M_ = null; const modFile = async () => M_ || (M_ = await import('./patients.js?v=' + VERSION));
const mod = (L) => modP || (modP = (async () => { const gen = modGen, m = await modFile(), u = m.connect(await modTools(L)); if (gen !== modGen) { u.close(); throw fail('Could not reach Firebase. Check the internet, then try again', 'RESTART'); } return (modUse = u); })().catch((e) => { modP = null; throw e; }));
function closeMod() { modGen++; if (modUse) modUse.close(); modP = modUse = null; if (logiUse) logiUse.close(); logiP = logiUse = null; }
/** The Logistics module (lib/logistics.js): loaded only while it is ON and an officer opens it on the Base laptop. Closed together with the live connection. */
const logiOn = (L) => !!(L.settings.logistics && L.settings.logistics.on === true);
let logiP = null, logiUse = null; const logiTools = async () => ({ F: await import('./fb/firebase-firestore.js'), db, me, within, count, explain, ms: WAIT_MS });
const logi = () => logiP || (logiP = (async () => { const gen = modGen, u = (await import('./logistics.js?v=' + VERSION)).connect(await logiTools()); if (gen !== modGen) { u.close(); throw fail('Could not reach Firebase. Check the internet, then try again', 'RESTART'); } return (logiUse = u); })().catch((e) => { logiP = null; throw e; }));
/** Walk-ins with an email. With the list of people: only the ones who gave consent this year, by the ID they have now. */
const walkMails = (L, list) => { const o = {}, W = (L.walkins && L.walkins.people) || {}, good = (m) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(m);
  if (!list) Object.keys(W).sort().forEach((id) => { const m = String(W[id].Email || '').trim().toLowerCase(); if (m) o[id] = m; });
  else list.forEach((p) => { const m = p.walkin && p.walkin['Consent Year'] && String(p.walkin['Consent Year']) === String((L.roster || {}).dutyYear || '') ? String(p.walkin.Email || '').trim().toLowerCase() : ''; if (good(m)) o[p.id] = m; });
  return o; };
const tagOf = (o) => { let h = 7; for (const c of JSON.stringify(o)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
/** Adds what the Base laptop needs to choose a Scribe, and keeps the Scribes' permissions right. A problem here never holds back the laptop. */
async function withMod(L, r, boot) {
  if (!modOn(L) || PAGE !== 'Dashboard') return r;
  const c = L.settings.patients; r.mod = [c.list || '', c.real === true, L.rosterAt, tagOf(walkMails(L))].join('|');          // when this changes, the laptop loads the whole day again
  try {
    const u = await mod(L); if (!L.scribes || boot) { const reg = await u.who(); L.noScribes = !reg.length; L.walkMail = boot && !L.pass ? await u.walkins(walkMails(L, r.roster)) : L.walkMail || {}; L.scribes = reg.concat(Object.keys(L.walkMail)); } const day = L.day, d = ((L.roster || {}).days || []).find((x) => x.Date === day), closed = M_.closedToday(L.settings.patients, L.roster, day);
    if (boot) L.places = r.places; if (L.places) u.follow({ day, people: r.people || [], places: L.places, dayName: (d && d.Name) || (closed ? 'Duty day' : 'Practice day'), ids: L.scribes, mails: L.walkMail || {} });
    if (boot) r.patients = { on: true, real: !closed && L.settings.patients.real === true && realDays(L.roster).includes(day), closed, max: M_.MAX, mail: L.scribes, none: L.noScribes, ready: true };
  } catch (e) { if (boot) r.patients = { on: true, real: false, closed: 'The patient records could not be loaded. Check the internet.', max: 2, mail: L.scribes || [], ready: true }; }
  return r;
}
/** An Admin's choices, as the tracker's own Settings. */
const settingsOf = (L) => Object.assign(modOn(L) ? { 'Patient Module': 'ON' } : {}, L.settings.mainIc ? { 'Main Incident Commander': L.settings.mainIc } : {}, L.settings.usableSpares ? { 'Usable Spare IDs': String(L.settings.usableSpares) } : {}, { 'Time Rule': L.settings.timeRule || '' });

function start() {
  const day = ymd(Date.now()), L = { day, phone: role === 'phone', engine: createEngine(), base: '', from: 0, savedAt: 0, after: new Map(), roster: null, rosterAt: 0, settings: {}, pass: null, health: {}, walkins: {}, healthAt: '', applied: [], dirty: true, off: [], waiting: new Set(), heard: null, own: new Map() };
  live = L; const began = performance.now();
  L.ready = new Promise((ok, no) => { L.ok = ok; L.no = no; });
  L.ready.catch(() => {});
  const bad = async (e) => { if (L.failed) return; L.failed = true; const x = await explain(e); L.no(x); L.waiting.forEach((w) => w.no(x)); if (live === L) { stop(); tell(); } };
  L.bad = bad;
  const all = { includeMetadataChanges: true };                              // without this, a page that reopens can wait forever for "nothing new"
  const one = (ref, take, also) => new Promise((ok) => { let last; L.off.push(onSnapshot(ref, all, (s) => {
    if (s.metadata.fromCache && (!s.exists() || s.data().active === false)) return;      // only the server may say no access: an old copy may be out of date
    const d = s.exists() ? s.data() : {}, text = JSON.stringify([d.epoch, d.mainIc, d.usableSpares, d.timeRule, d.at && d.at.toMillis(), d.upto, d.live, d.active, d.passId, d.ended, d.map, d.mapLock, d.active === undefined ? 0 : d.vid].concat(d.patients ? [[d.patients.on, d.patients.real, d.patients.list]] : [], d.logistics ? [['logistics', d.logistics.on]] : []));
    if (also) also(d, last === undefined);
    if (text === last) return;
    const first = last === undefined; last = text; count(1, 0); take(d, first); ok();
  }, bad)); });
  const again = () => { if (live !== L) return; stop(); tell(); };             // the list or the settings changed: start again
  (async () => {
    let known;                                                                  // an officer, the owner (no record needed), or the person with the one-day pass
    await one(doc(db, 'officers', me()), (d) => { if (d.active === false) bad(fail(why({ code: 'permission-denied' }), 'NOT_OFFICER')); const news = !!L.mine; known = d.active === true; L.mine = d; if (news && live === L) tell(); });
    if (!known && (await passState()) === 'on') {
      if (L.phone) throw fail('A one-day pass works only on the Base laptop, not on a phone.', 'NOT_OFFICER');
      await one(doc(db, 'pass', 'now'), (d) => { if (passOn(d, me())) L.pass = { passId: d.passId, id: d.id, name: d.name, given: millis(d.given), ends: millis(d.ends), officers: d.officers || [] }; else bad(fail('This one-day pass has ended. An officer can sign in here, or give a new pass.', 'PASS_ENDED')); });
    }
    if (live !== L || L.failed) return;
    const news = (first) => { if (!first && live === L) tell(); }, priv = (id, key) => one(doc(db, 'health', id), (d, first) => { L[key] = d; L.healthAt += '.' + millis(d.at); news(first); });
    await Promise.all([L.pass ? null : priv('main', 'health'), L.pass ? null : priv('walkins', 'walkins'), L.pass ? null : priv('added', 'added'),
      one(doc(db, 'roster', 'main'), (d, first) => { L.roster = d.ids ? d : null; L.rosterKnown = true; L.rosterAt = d.at ? d.at.toMillis() : 0; if (!first) again(); }),
      one(doc(db, 'settings', 'main'), (d, first) => { L.settings = d; if (!first) again(); }, (d, first) => { if (first) asked = Math.max(asked, d.collect || 0); else if (d.collect > asked) { asked = d.collect; setTimeout(() => sendStats(true).catch(() => {}), Math.random() * 2000); } })]);
    let picture = null;
    await one(doc(db, 'days', day), (d, first) => { if (first) picture = d; else newer(L, d).catch(() => {}); });
    if (await use(L, picture)) stats.add('quick'); else { await readAll(L); stats.add('full'); }
    if (live !== L) return;
    if (!L.phone) {
      let first = true;
      await new Promise((ok) => L.off.push(onSnapshot(query(evCol(), where('srv', '>', Timestamp.fromMillis(L.from))), all, (s) => {
        const ch = s.docChanges(); let news = false;
        ch.forEach((c) => { if (c.type === 'removed') return; const e = toEvent(c.doc); if (!e.srv || c.doc.metadata.hasPendingWrites) return; count(1, 0); if (mine(L, e) && !L.after.has(e.id)) { if (!first && e.kind === 'scan' && e.sent) stats.time('trip', Math.max(0, Date.now() - Date.parse(e.sent))); L.after.set(e.id, e); news = true; L.heard = { srv: Math.max(e.srv, L.heard ? L.heard.srv : 0), at: Date.now() }; } });
        if (first && !s.metadata.fromCache) { first = false; if (!ch.length) count(1, 0); ok(); }
        if (news) { settle(L); tell(); }
      }, bad)));
      const saver = () => { L.saver = setTimeout(() => save(L).catch(() => {}).finally(() => { if (live === L) saver(); }), SAVE_MS + Math.random() * SAVE_MS / 6); }; saver();
    }
    stats.time('open', performance.now() - began); L.ok();
  })().catch(bad);
}
/** Starts from a saved picture. False if it can't be used. */
async function use(L, d) {
  if (!d || !d.upto || d.key !== keyOf(L)) return false;
  const text = await unpack(d); if (!text) return false;
  L.base = text; L.from = d.upto; L.savedAt = d.at ? d.at.toMillis() : 0; L.dirty = true;
  [...L.after.values()].forEach((e) => { if (e.srv <= L.from) L.after.delete(e.id); });
  return true;
}
async function newer(L, d) {
  if (live !== L || !d.upto) return;
  if (!L.phone) { if (d.upto >= L.from && d.key === keyOf(L)) L.savedAt = d.at ? d.at.toMillis() : 0; return; }          // a laptop already has the news
  if (d.upto >= L.from && await use(L, d)) { L.after.clear(); tell(); }
}
/** No saved picture yet: reads the day's events, the lasting ones (walk-ins, pins, places) and earlier Spare ID cards, once. */
async function readAll(L) {
  const lists = await Promise.all([where('day', '==', 'setup'), where('day', '==', L.day), where('card', '==', true)].map((w) => ask(query(evCol(), w))));
  L.base = ''; L.dirty = true; L.from = Date.now() - 86400000;
  lists.forEach((l) => l.forEach((e) => { if (e.srv) { L.after.set(e.id, e); } }));
  const top = Math.max(0, ...[...L.after.values()].map((e) => e.srv));
  if (top) L.from = top - 1;
  L.savedAt = 0;
}
async function ask(q) { const s = await within(getDocs(q), WAIT_MS); count(Math.max(1, s.size), 0); return s.docs.map(toEvent); }
/** Saves the picture for the other devices, leaving out the last seconds in case something is still on its way. */
async function save(L, all) {
  if (slots.has('days') || live !== L || !L.after.size || Date.now() - L.savedAt < SAVE_MS * .7) return;
  const top = L.heard ? L.heard.srv + (Date.now() - L.heard.at) : Date.now(), list = [...L.after.values()].filter((e) => all || e.srv <= top - SAFE_MS).sort(order);
  if (!list.length) return;
  const t0 = performance.now(), e = createEngine(); rebase(L, e); list.forEach((x) => e.apply(x));
  const text = JSON.stringify(e.save()), upto = list[list.length - 1].srv, t1 = performance.now(), body = await pack(text); stats.time('picture', t1 - t0); stats.add('kb', Math.ceil((body.zip ? body.zip.toUint8Array().length : text.length) / 1024));
  if (live !== L || upto <= L.from && L.base) return;
  if (slots.has('days')) return;
  await within(once('days', () => setDoc(doc(db, 'days', L.day), Object.assign(body, { key: keyOf(L), upto, at: serverTimestamp() }))), WAIT_MS); count(0, 1);
  if (live !== L) return;
  L.savedAt = Date.now(); L.base = text; L.from = upto; list.forEach((x) => L.after.delete(x.id)); L.dirty = true;
}
/** A phone that has had no new picture for a while (no laptop is open) looks for news itself, and saves the picture for the others. */
async function catchUp(L, now) {
  if (!L.phone || L.looking || (!now && Date.now() - Math.max(L.savedAt, L.lookedAt || 0) < STALE_MS)) return;
  L.looking = true;
  try {
    (await ask(query(evCol(), where('srv', '>', Timestamp.fromMillis(L.from))))).forEach((e) => { if (mine(L, e)) { L.after.set(e.id, e); L.dirty = true; } });
    L.lookedAt = Date.now(); if (!now) await save(L);
  } finally { L.looking = false; }
}
// Firebase keeps a save that got no answer and sends it by itself when data flows again. So a retry must wait for the first one, never send a
// second: 2 hours of bars without data made 23,000 saves in one minute (stress test, 25 Dec 2026).
const flying = new Map(), landed = new Set();
/** Sends these events once. Gives the promises to wait for, also for those already on their way. */
function launch(L, list) {
  const go = list.filter((e) => !flying.has(e.id));
  for (let i = 0; i < go.length; i += 400) {
    const part = go.slice(i, i + 400), b = writeBatch(db), t0 = performance.now(), by = me();
    part.forEach((e, k) => { const x = JSON.parse(JSON.stringify(Object.assign({}, e, { seq: i + k, by }))); delete x.id; if (!x.made || x.made === by) delete x.made; b.set(doc(db, 'events', e.id), Object.assign(x, { srv: serverTimestamp() })); });   // plain values only
    const one = async (e, k) => { const x = JSON.parse(JSON.stringify(Object.assign({}, e, { seq: i + k, by }))); delete x.id; if (!x.made || x.made === by) delete x.made; try { await setDoc(doc(db, 'events', e.id), Object.assign(x, { srv: serverTimestamp() })); return true; } catch (err) { if (!denied(err)) throw err; const s = await getDocFromServer(doc(db, 'events', e.id)); count(1, 0); return s.exists(); } };
    // One refused record must never hold back the others: they are then sent one at a time. A record that is there already counts as sent.
    const p = b.commit().catch(async (err) => { if (!denied(err) || (L.pass ? (await passState()) !== 'on' : (await myAccess()) !== 'yes')) throw err; let bad = 0; for (let k = 0; k < part.length; k++) if (!(await one(part[k], k))) bad++; if (bad) throw fail(bad + ' record(s) were refused by Firebase. They stay on this device. Ask an Admin to check the access rules'); }).then(() => {
      part.forEach((e) => { landed.add(e.id); if (L.phone && mine(L, e)) L.own.set(e.id, Object.assign({}, e, { by, srv: Date.now() })); });
      const n = part.filter((e) => e.kind === 'scan').length; if (n) { stats.time('send', performance.now() - t0); stats.add('scans', n); stats.add('bigQueue', n); part.forEach((e) => { if (e.sent) stats.time('held', Math.max(0, Date.parse(e.sent) - Date.parse(e.at))); }); }
      count(0, part.length);
    }).finally(() => part.forEach((e) => flying.delete(e.id)));
    p.catch(() => {}); part.forEach((e) => flying.set(e.id, p));
  }
  return [...new Set(list.map((e) => flying.get(e.id)))];
}
/** One save at a time for things that are made again and again (the picture, the numbers): while one is on its way, no second is made. */
const slots = new Map();
const once = (key, make) => { if (slots.has(key)) return slots.get(key); const p = make().finally(() => slots.delete(key)); p.catch(() => {}); slots.set(key, p); return p; };
function settle(L) { const done = L.engine.results(); L.waiting.forEach((w) => { if (w.ids.every((id) => L.after.has(id) || done[id])) w.ok(); }); }
function rebase(L, e) { e.reset(L.roster, settingsOf(L)); if (L.base) e.load(JSON.parse(L.base)); }

/** The engine, brought up to date. New events that come last are simply added; anything else starts again from the saved picture. */
function engine(L) { const t = performance.now(); try { return bring(L); } finally { busyMs += performance.now() - t; } }
let busyMs = 0;
/** Milliseconds this device has spent working out days (for the stress test). */
export const work = () => busyMs;
function bring(L) {
  const all = [...L.after.values()].sort(order), n = L.applied.length;
  if (L.phone && L.own.size) {                                                // this phone's own scans, until the saved picture has them
    const have = new Set(all.map((e) => e.id)); let last = all.length ? all[all.length - 1].srv : L.from;
    [...L.own.values()].forEach((e) => { if (!have.has(e.id)) all.push(Object.assign({}, e, { srv: Math.max(++last, e.srv) })); });
  }
  if (L.dirty || all.length < n || L.applied.some((id, i) => all[i].id !== id)) { rebase(L, L.engine); stats.add('rebuilt'); L.applied = []; L.dirty = false; const done = L.engine.results(); [...L.own.keys()].forEach((id) => { if (done[id]) L.own.delete(id); }); }
  for (let i = L.applied.length; i < all.length; i++) { L.engine.apply(all[i]); L.applied.push(all[i].id); }
  return L.engine;
}
async function open() {
  if (!(await signedIn())) throw fail('Sign in again', 'SIGN_IN');
  if (live && live.day !== ymd(Date.now())) stop();                            // a new day
  if (!live) start();
  const L = live;
  await within(L.ready, WAIT_MS);
  return L;
}
/** The practice lock: what is made on a practice day is answered and dropped, so that it leaves the phone's waiting list and never gets stuck there. */
const LOCKED = 'Practice is closed. Real scans start at midnight.';
const open_ = (L, list) => (lockOn(L.roster, Date.now()) ? list.filter((e) => e.day === 'setup' || realDays(L.roster).includes(e.day)) : list);
/** Sends new events together. A laptop waits until it has them back from the server; a phone adds its own to its picture at once. */
async function send(L, list) {
  list = open_(L, list); if (!list.length) return;
  const done = engine(L).results(), fresh = list.filter((e) => !L.after.has(e.id) && !L.own.has(e.id) && !landed.has(e.id) && !done[e.id]);
  stats.add('again', list.filter((e) => e.kind === 'scan').length - fresh.filter((e) => e.kind === 'scan').length);
  const here = L.phone ? [] : list.filter((e) => mine(L, e)).map((e) => e.id);
  let w; const back = new Promise((ok, no) => { w = { ids: here, ok, no }; L.waiting.add(w); });
  back.catch(() => {});
  try {
    if (fresh.length) try { await within(Promise.all(launch(L, fresh)), WAIT_MS); } catch (e) { throw await explain(e); }
    settle(L);
    await within(back, WAIT_MS);
  } finally { L.waiting.delete(w); }
}
const SETUP = ['saveLayout', 'savePlace', 'removePlace', 'addBaseRole', 'removeBaseRole'];
const newId = () => 'OP-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
const goodId = (id) => String(id || '').replace(/[^A-Za-z0-9*@._-]/g, '-').slice(0, 120) || newId();

/** "Same as yesterday" needs the last earlier day's Active places: they travel with the event, so every page agrees. */
async function earlierDay(L) {
  const last = await ask(query(evCol(), where('statusDay', '<', L.day), orderBy('statusDay', 'desc'), limit(1)));
  if (!last.length) return null;
  const day = last[0].statusDay, r = await workOut(L, day), s = r.engine.statuses(Date.parse(day + 'T23:00:00+08:00'), day);
  return { day, codes: Object.keys(s).filter((c) => s[c].status === 'Active') };
}
/** Any day, worked out from its own events. */
async function workOut(L, day, scansOnly) {
  const [list, setup] = await Promise.all([ask(query(evCol(), where('day', '==', day), ...(scansOnly ? [where('kind', '==', 'scan')] : []))), ask(query(evCol(), where('day', '==', 'setup')))]), end = Date.parse(day + 'T23:59:59+08:00'), e = createEngine();
  e.reset(L.roster, settingsOf(L));
  [...setup.filter((x) => x.srv <= end || x.kind !== 'op'), ...list].sort(order).forEach((x) => e.apply(x));
  return { engine: e, events: list };
}
async function opEvent(L, action, data, id, at, device) {
  const e = { id: goodId(id), kind: 'op', action, data: Object.assign({}, data), at: at ? new Date(at).toISOString() : new Date().toISOString(), device, day: SETUP.includes(action) ? 'setup' : L.day };
  if (e.day === 'setup') e.on = ymd(e.at);
  if (modOn(L)) e.pm = true;                                                    // made while the patient module was ON: worked out that way on every device, also later
  delete e.data.device; delete e.data.opId;
  if (action === 'status' || action === 'sameAsYesterday') e.statusDay = L.day;
  if (action === 'sameAsYesterday') e.prev = await earlierDay(L);
  return e;
}
const answer = (r) => { if (!r) throw fail('No answer yet. Try again'); if (!r.ok) throw Object.assign(fail(r.error), { refused: true }); return r; };
const DAY_OPS = ['deploy', 'callBack', 'callBackAll', 'moveAll', 'sameAsYesterday', 'assignBase', 'startRun', 'endRun', 'createTeam', 'removeTeam', 'standby', 'swap', 'status'];
/** What is kept about a walk-in. Never a home address, birthday, medication or anything else, even if a page sends it. */
const KEEP = ['Family Name', 'First Name', 'Middle Initial', 'Suffix', 'Nickname', 'Type', 'Category', 'Mobile', 'Under 18', 'Sex'];
/** Kept apart in health/walkins, for officers only: a one-day pass can read the events, but never these. */
const PRIVATE = ['Allergies', 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone', 'Email'];
const only = (f, keys) => { const o = {}; keys.forEach((k) => { if (f && f[k] !== undefined && f[k] !== null) o[k] = String(f[k]).slice(0, 200); }); return o; };
const safe = (f) => only(f, KEEP);
/** Saves the private part of new walk-ins and of changed details. Sent before the rest: if this fails, everything is tried again. */
async function savePrivate(L, list) {
  const people = {}; list.forEach((x) => { const f = only(x.fields, PRIVATE); if (Object.keys(f).length) people[x.id] = Object.assign(people[x.id] || {}, f); });
  if (L.pass) return;                                                          // a pass never sends any; what is on file stays
  const now = (L.walkins && L.walkins.people) || {};
  Object.keys(people).forEach((id) => { Object.keys(people[id]).forEach((k) => { if (((now[id] || {})[k] || '') === people[id][k]) delete people[id][k]; }); if (!Object.keys(people[id]).length) delete people[id]; });
  if (!Object.keys(people).length) return;
  try { await within(once('private ' + JSON.stringify(people), () => setDoc(doc(db, 'health', 'walkins'), { people, at: serverTimestamp(), by: me() }, { merge: true })), WAIT_MS); count(0, 1); } catch (e) { throw await explain(e); }
}
/** Missing details that an officer filled in: health/added = { people: { 'ID|Field': { v, by, at } } }. Only what is empty; Firebase refuses a change of what is there.
 *  An email also opens the page My QR code: scribemail/<fingerprint> = { vid, name }. list = the updates of a phone or laptop with fill: true. Gives one answer for each. */
const FILL = { 'Email': 'email', 'Phone': 'mobile number', 'Emergency Name': 'emergency contact', 'Emergency Relationship': 'emergency contact', 'Emergency Phone': 'emergency contact', 'Birth Date': 'birth date' };
async function saveFill(L, list) {
  const out = [];
  for (const u of list) {
    const id = String(u.id || '').toUpperCase(), row = ((L.roster && L.roster.ids) || []).find((r) => r.ID === id), f = only(u.fields, Object.keys(FILL));
    if (L.pass) { out.push({ ok: false, error: 'The one-day pass can\'t do this. Ask an officer.' }); continue; }
    if (!row || !/^@\d{4}-SLVD?\d+$/.test(id)) { out.push({ ok: false, error: 'This person is not on the list any more' }); continue; }
    try {
      const s = await within(getDocFromServer(doc(db, 'health', 'added')), WAIT_MS); count(1, 0); const now = (s.exists() && s.data().people) || {}, at = String(u.at || new Date().toISOString()), by = String(u.by || me()).toLowerCase(), people = {}; let said = '';
      Object.keys(f).forEach((k) => { const v = String(f[k]).trim(), was = now[id + '|' + k]; if (!v) return; if (was) { if (was.v !== v) said = 'Someone else filled this in already'; return; } people[id + '|' + k] = { v, by, at }; });
      const mail = (people[id + '|Email'] || {}).v, b = writeBatch(db); let mark = '';
      if (mail) { mark = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mail)))].map((x) => x.toString(16).padStart(2, '0')).join('');
        const m = await within(getDocFromServer(doc(db, 'scribemail', mark)), WAIT_MS); count(1, 0); if (m.exists()) { if (m.data().vid !== id) { delete people[id + '|Email']; said = 'Someone else on the list has this email. Ask for their own'; } mark = ''; } }
      if (Object.keys(people).length) {
        b.set(doc(db, 'health', 'added'), { people, at: serverTimestamp(), by: me() }, { merge: true }); if (mark) b.set(doc(db, 'scribemail', mark), { vid: id, name: row.Name });
        await within(b.commit(), WAIT_MS); count(0, mark ? 2 : 1);
      }
      out.push(said ? { ok: false, error: said } : { ok: true });
    } catch (e) { if (!denied(e)) throw await explain(e); out.push({ ok: false, error: 'Firebase refused this. Someone may have filled it in already' }); }
  }
  return out;
}
const NO_CONSENT = 'Not shown: no privacy consent on record. Ask the person.';   // never a blank, which could be read as "none"
/** The private details of someone on the list. */
function basic(p, f) {
  if (f.noConsent) { p.allergies = p.conditions = p.emergencyName = NO_CONSENT; return; }
  if (!Object.keys(f).length) return;
  p.allergies = f['Allergies'] || ''; p.conditions = f['Chronic Conditions'] || ''; p.emergencyName = f['Emergency Name'] || ''; p.emergencyRelationship = f['Emergency Relationship'] || ''; p.emergencyPhone = f['Emergency Phone'] || '';
}
/** What officers filled in, only where the tracker has nothing. */
function fillIn(p, A) {
  if (!(p.missing || []).length) return; const g = (k) => (A[p.id + '|' + k] || {}).v || '', put = (at, k) => { if (g(k) && (!p[at] || p[at] === NO_CONSENT)) p[at] = g(k); };
  put('mobile', 'Phone'); put('emergencyName', 'Emergency Name'); put('emergencyRelationship', 'Emergency Relationship'); put('emergencyPhone', 'Emergency Phone');
  p.missing = p.missing.filter((m) => (m === 'email' ? !g('Email') : m === 'mobile number' ? !p.mobile : m === 'birth date' ? !g('Birth Date') : !(p.emergencyName && p.emergencyName !== NO_CONSENT && p.emergencyPhone)));
}
/** Adds the private details to the list of people, for officers only. */
function withPrivate(L, list) {
  const flags = (L.roster && L.roster.flags) || {};                                       // how the person was found when the IDs were finalized: always on the card
  list.forEach((p) => { const f = flags[p.id]; if (!f) return; const t = flagText(f); p.flag = t; if (!f.done) p.warnings = (p.warnings || []).filter((x) => x !== t).concat(t); });
  if (L.pass) return list;
  const H = L.health.people || {}, W = L.walkins.people || {}, A = (L.added && L.added.people) || {}, ids = Object.keys(W), to = ids.length ? L.engine.canon(Date.now(), ids) : {}, own = {};
  ids.sort((a, b) => (to[a] === a ? 1 : 0) - (to[b] === b ? 1 : 0)).forEach((id) => { const x = own[to[id]] = own[to[id]] || {}; Object.keys(W[id]).forEach((k) => { if (W[id][k] !== '' || to[id] === id) x[k] = W[id][k]; }); });      // two records of one person: their own details win
  list.forEach((p) => {
    const w = !!p.walkin, f = (w ? own[p.id] : H[p.id]) || {}; if (!w) { basic(p, f); fillIn(p, A); return; }
    p.allergies = f['Allergies'] || ''; p.conditions = f['Chronic Conditions'] || ''; p.emergencyName = f['Emergency Name'] || ''; p.emergencyRelationship = f['Emergency Relationship'] || ''; p.emergencyPhone = f['Emergency Phone'] || '';
    if (w) { PRIVATE.forEach((k) => { p.walkin[k] = f[k] || ''; }); p.missing = (f['Email'] ? [] : ['email']).concat(p.missing || [], f['Emergency Name'] && f['Emergency Phone'] ? [] : ['emergency contact']); }
  });
  return list;
}
/** Who opened someone's medical details. Kept apart from the scans, so a problem here never holds back a scan. */
async function saveViews(list, device) {
  if (!list.length) return;
  const b = writeBatch(db); list.forEach((v) => b.set(doc(db, 'views', goodId(v.viewId)), { vid: String(v.id), at: new Date(v.time).toISOString(), by: me(), device, srv: serverTimestamp() }));
  try { await within(once('views ' + list.map((v) => v.viewId).join(), () => b.commit().then(() => count(0, list.length))), WAIT_MS); } catch (e) { throw await explain(e); }
}

/** The same requests the scanner and the dashboard send to the real tracker, answered from Firebase. */
export async function handle(action, d) {
  if (!REAL) throw fail('Not connected to Firebase yet');
  if (!d.opId) d = Object.assign({}, d, { opId: newId() });                    // the same ID if it has to be tried again
  const t0 = performance.now(), act = action === 'batch' || DAY_OPS.includes(action) || SETUP.includes(action);
  for (let n = 0; ; n++) {
    try { const r = await answerFor(action, d); if (act) { stats.time('action', performance.now() - t0); (r.results || []).forEach((x) => { if (!x.ok) stats.add('refused'); }); } return r; }
    catch (e) { if (e.code === 'RESTART' && n <= 2) continue; if (e.refused) stats.add('refused'); else if (e.code !== 'SIGN_IN') stats.error(e.message); throw e; }
  }    // the live connection was restarted meanwhile: once more
}
const timed = (fn) => { const t = performance.now(); try { return fn(); } finally { stats.time('update', performance.now() - t); if (live) stats.add('records', Object.keys(live.engine.results()).length); } };
async function answerFor(action, d) {
  const L = await open(), device = String(d.device || 'Phone').slice(0, 60), now = () => Date.now();
  const pass = () => ({ token: 'firebase', exp: L.pass ? L.pass.ends : Date.now() + 60 * 86400000 }), made = (x) => (x.by ? { made: String(x.by).toLowerCase() } : {});
  if (!L.pass && (action === 'batch' || DAY_OPS.includes(action) || SETUP.includes(action)) && !(await mapOf(L.settings, L.mine)).may) throw fail('Only chosen officers can change the duty map. Nothing was changed. Ask an Admin to choose you: Admin page, Duty map.', 'NO_MAP');
  if (L.pass && !PASS_ACTIONS.includes(action)) throw fail('The one-day pass can\'t do this. Ask an officer.', 'PASS_NO');
  switch (action) {
    case 'sync': { await catchUp(L).catch((e) => { if (e.code === 'NOT_OFFICER') throw e; }); const p = timed(() => engine(L).phone(now())); p.rev += L.healthAt; withPrivate(L, p.roster); if (!L.roster) throw fail('No people loaded yet. An Admin loads them on the Admin page'); return d.rev && d.rev === p.rev ? { same: true, rev: p.rev, session: pass() } : Object.assign(p, { session: pass() }); }
    case 'bootstrap': if (!L.roster) throw fail('No people loaded yet. An Admin loads them on the Admin page'); { const b = engine(L).laptop(now()); withPrivate(L, b.roster); return Object.assign(await withMod(L, await forPass(L, b), true), { officer: me(), session: pass() }); }
    // For officers who only look: the day from the shared picture. Names, categories and places; never phone numbers, clearance or health details.
    case 'watch': { if (L.pass) throw fail('Only an officer can open this. Ask an officer to sign in on this laptop.', ''); await catchUp(L).catch((e) => { if (e.code === 'NOT_OFFICER') throw e; }); if (!L.roster) throw fail('No people loaded yet. An Admin loads them on the Admin page');
      const b = engine(L).laptop(now()); b.roster = b.roster.map((p) => ({ id: p.id, name: p.name, category: p.category, type: p.type, nickname: p.nickname, walkin: p.walkin ? { Type: p.walkin.Type } : undefined })); return Object.assign(b, { officer: me(), map: await mapOf(L.settings, L.mine) }); }
    case 'onDuty': return withMod(L, await forPass(L, timed(() => engine(L).today(now()))));
    case 'patientLoad': case 'patientSave': case 'patientTotals': { if (!modOn(L)) throw fail('Patient records are turned OFF, so nothing can be opened or saved. An Admin turns them ON on the Admin page. Until then, use the paper forms.', 'OFF'); const u = await mod(L); return action === 'patientLoad' ? u.load(d) : action === 'patientSave' ? u.save(d) : u.totals(d); }
    case 'patientHistory': case 'patientNote': case 'patientAlerts': return patientMore(L, action, d);
    case 'logiLoad': case 'logiSave': case 'logiPic': { if (!logiOn(L)) throw fail('Logistics is turned OFF, so nothing can be opened or saved. An Admin turns it ON on the Admin page.', 'OFF'); const u = await logi(); return action === 'logiLoad' ? u.load(d) : action === 'logiSave' ? u.save(d) : u.pic(d.id); }
    case 'whoAmI': return L.pass ? { kind: 'pass', email: me(), pass: passInfo(L.pass) } : { kind: 'officer', email: me() };
    case 'dailyReport': return report(L, String(d.date || ''));
    case 'upload': {
      const people = (d.walkins || []).map((w) => Object.assign({ id: goodId('W-' + w.id), kind: 'walkin', pid: w.id, fields: safe(w.fields), consent: w.consent || {}, at: new Date(w.at || Date.now()).toISOString(), day: 'setup', on: ymd(w.at || Date.now()), device }, made(w)));
      const all = d.updates || [], fills = all.filter((u) => u.fill), ups = all.filter((u) => !u.fill).map((u) => Object.assign({ id: goodId(u.changeId), kind: 'update', pid: u.id, fields: safe(u.fields), consent: u.consent || null, day: 'setup', device }, made(u)));
      const links = (d.links || []).map((l) => Object.assign({ id: goodId(l.linkId), kind: 'link', card: l.card, holder: l.holder, at: l.start, day: 'setup', on: ymd(l.start), device }, made(l)));
      const scans = (d.scans || []).map((s) => { const vid = String(s.id || '').trim().toUpperCase(), e = { id: goodId(s.scanId), kind: 'scan', vid, at: s.time, action: s.action || '', note: s.note || '', day: ymd(s.time), device: String(s.device || device), sent: new Date().toISOString(), ...made(s) }; if (/SLV\*\d+$/.test(vid)) e.card = true; return e; });
      const list = people.concat(ups, links, scans);
      await savePrivate(L, (d.walkins || []).concat(all.filter((u) => !u.fill)));
      const filled = fills.length ? await saveFill(L, fills) : [];
      if (list.length) await send(L, list);
      if (!L.pass) await saveViews(d.views || [], device);
      const r = engine(L).results(), res = (x) => x.map((e) => r[e.id] || { ok: true });
      const said = res(ups); return { walkins: res(people), updates: all.map((u) => (u.fill ? filled.shift() : said.shift())), links: res(links), views: { added: (d.views || []).length }, scans: { added: scans.length, skipped: 0 }, people: [], session: pass() };
    }
    case 'batch': {
      const list = []; for (const o of d.ops || []) list.push(Object.assign(await opEvent(L, o.action, o.data, o.opId, o.at, device), made(o)));
      await send(L, list);
      const e = engine(L), r = e.results();
      return { results: list.map((x, i) => { const y = r[x.id]; return Object.assign({ opId: d.ops[i].opId, warnings: [] }, y || (open_(L, [x]).length ? { ok: false, error: 'No answer yet. Try again' } : { ok: true, message: LOCKED, warnings: [LOCKED] })); }), now: await forPass(L, e.today(now())) };
    }
    case 'notes': {
      const b = writeBatch(db), items = (d.items || []).slice(0, 200);
      items.forEach((x) => b.set(doc(db, 'notes', goodId(x.id)), { day: x.day || L.day, at: new Date(x.at).toISOString(), text: String(x.text).slice(0, 500), ack: x.ack ? new Date(x.ack).toISOString() : '', by: x.ack ? me() : '', device }, { merge: true }));
      if (items.length) { await within(once('notes ' + items.map((x) => x.id + (x.ack ? '+' : '')).join(), () => b.commit().then(() => count(0, items.length))), WAIT_MS); }
      return { saved: items.length };
    }
    case 'noteHistory': { const s = await within(getDocs(query(collection(db, 'notes'), orderBy('at', 'desc'), limit(100))), WAIT_MS); count(Math.max(1, s.size), 0); return { items: s.docs.map((x) => x.data()) }; }
    default: {
      if (!SETUP.includes(action) && !DAY_OPS.includes(action)) throw fail('This page is older than the app. Close it, open it again, then try once more.');
      const e = await opEvent(L, action, d, d.opId, null, device);
      if (!open_(L, [e]).length) throw Object.assign(fail(LOCKED), { refused: true });
      await send(L, [e]);
      const eng = engine(L), r = Object.assign({}, answer(eng.results()[e.id]));
      if (DAY_OPS.includes(action)) r.now = await forPass(L, eng.today(now()));
      return r;
    }
  }
}

// ---------- Who can change the duty map (0.9.5). The lock is controller() in firestore.rules; this only chooses the right screen ----------
let icOk = { at: 0, yes: false }, icSaid = { vid: null, at: 0 };
/** { lock, may } for an officer. The stand-in Incident Commander: only while a laptop named them in pass/ic, in the last half hour. */
async function mapOf(set, mine) {
  if (set.mapLock !== true) return { lock: false, may: true };
  const m = mine || {}; if (m.map === true || (m.vid && m.vid === set.mainIc)) return { lock: true, may: true };
  if (m.vid && Date.now() - icOk.at > 60000) { const x = await takeFrom(db, 'pass', 'ic').catch(() => null); icOk = { at: Date.now(), yes: !!x && x.email === me() && x.vid === m.vid && Date.now() - millis(x.at) < 1800000 }; }
  return { lock: true, may: !!m.vid && icOk.yes };
}
/** The same, before anything of the day is loaded: two small readings. */
export async function mapAccess() {
  if (!(await signedIn())) throw fail('Sign in again', 'SIGN_IN');
  try { const [set, mine] = await Promise.all([takeFrom(db, 'settings', 'main'), takeFrom(db, 'officers', me())]); if (mine && mine.active === true) return await mapOf(set || {}, mine); } catch (e) { if (!denied(e)) throw e; }
  return { lock: false, may: true };                                         // the pass, or no access: the page finds out by itself
}
/** The Base laptop names the stand-in Incident Commander, again every 10 minutes. '' = nobody stands in. */
export async function nameIc(vid) {
  if (icSaid.vid === vid && (!vid || Date.now() - icSaid.at < 600000)) return;
  if (icSaid.vid === null && !vid) { icSaid = { vid, at: Date.now() }; return; }
  icSaid = { vid, at: Date.now() };
  try { const o = vid ? (await readOfficers()).find((x) => x.active && x.vid === vid) : null;
    await within(setDoc(doc(db, 'pass', 'ic'), { email: o ? o.email : '', vid: o ? vid : '', by: me(), at: serverTimestamp() }), WAIT_MS); count(0, 1); } catch (e) { icSaid = { vid: null, at: 0 }; throw e; }
}

// ---------- The one-day pass: someone who is not an officer runs the Base laptop for one day ----------
// The access rules decide what a pass can read and save, with Google's own clock. This part gives, ends and follows it.
const PASS_ACTIONS = ['whoAmI', 'bootstrap', 'onDuty', 'upload', 'batch', 'notes', 'noteHistory', 'deploy', 'callBack', 'callBackAll', 'moveAll', 'sameAsYesterday', 'assignBase', 'startRun', 'endRun', 'createTeam', 'removeTeam', 'standby', 'swap', 'status'];
const passInfo = (p) => ({ id: p.id, name: p.name, ends: p.ends });
/** Tonight, 11:59 PM in the Philippines: the same sum as in the access rules. */
const tonight = () => Date.parse(ymd(Date.now()) + 'T23:59:00+08:00');
/** What a pass person's screen gets besides the day: their pass, and the officers to offer the laptop to. It ends when they time out. */
async function forPass(L, day) {
  if (!L.pass) { if (PAGE === 'Dashboard') { day.map = await mapOf(L.settings, L.mine); if (logiOn(L)) day.logistics = true; } return day; }          // Logistics module: officers only
  const p = L.pass, crew = L.engine.crew(Date.now()).people, q = crew[p.id];
  if (q && q.state === 'Timed Out' && new Date(q.tout) > p.given) { await closePass(db, p.passId, 'Timed out').catch(() => {}); throw fail('This one-day pass has ended. An officer can sign in here, or give a new pass.', 'PASS_ENDED'); }
  day.pass = passInfo(p);
  day.offers = Object.values(crew).filter((x) => x.id !== p.id && x.state !== 'Timed Out' && !x.base && new Date(x.from) > p.given && p.officers.includes(x.id)).map((x) => ({ id: x.id, name: x.name }));
  return day;
}
async function closePass(from, passId, reason, ev) {
  const b = writeBatch(from), by = from === db ? me() : secondMe(), end = { endedAt: serverTimestamp(), endedBy: by, why: reason };
  b.set(doc(from, 'pass', 'now'), Object.assign({ ended: true }, end), { merge: true }); b.set(doc(from, 'passlog', passId), end, { merge: true });
  (ev || []).forEach((e, i) => b.set(doc(from, 'events', e.id), eventBody(e, i, by)));
  await within(b.commit(), WAIT_MS); count(0, 2 + (ev || []).length);
}
const eventBody = (e, i, by) => { const x = JSON.parse(JSON.stringify(Object.assign({}, e, { seq: i, by }))); delete x.id; return Object.assign(x, { srv: serverTimestamp() }); };
/** Waits until this laptop has these events back from the server. */
async function arrived(L, list) {
  let w; const back = new Promise((ok, no) => { w = { ids: list.map((e) => e.id), ok, no }; L.waiting.add(w); }); back.catch(() => {});
  try { settle(L); await within(back, WAIT_MS); } finally { L.waiting.delete(w); }
}
const takeFrom = async (from, path, id) => { const s = await within(getDocFromServer(doc(from, path, id)), WAIT_MS); count(1, 0); return s.exists() ? s.data() : null; };
const LP = (n) => 'LP-' + n + '-' + newId().slice(3);

/** A request with the second sign-in: who is this, giving or ending a pass, taking over the laptop. */
export async function secondary(action, d) {
  const t = second(), email = secondMe();
  if (!t.cred || !email || Date.now() > t.until) throw fail('Sign in again. Nothing was saved.', 'MANAGE_SIGN_IN');
  let mineDoc; try { mineDoc = await takeFrom(t.db, 'officers', email); } catch (e) { throw fail(why(e), ''); }
  let isOfficer = !!mineDoc && mineDoc.active === true;
  if (action === 'whoAmI') {
    if (isOfficer) return { kind: 'officer', email };
    if (!mineDoc && await within(getDocs2(t.db, 'officers'), WAIT_MS).then(() => true, () => false)) return { kind: 'officer', email };           // the owner, before there is a record
    const p = await passState(t.db, email);
    if (p === 'on') { const x = await takeFrom(t.db, 'pass', 'now'); return { kind: 'pass', email, pass: { id: x.id, name: x.name, ends: millis(x.ends) } }; }
    throw p === 'over' ? fail('This one-day pass has ended. An officer can sign in here, or give a new pass.', 'PASS_ENDED') : fail(email + ' is not on the approved Officers list. Use another account, or ask an Admin to add this one.', 'NOT_OFFICER');
  }
  if (!isOfficer) throw fail(email + ' is not on the approved Officers list. Nothing was changed. Use another account, or ask an Admin to add this one.', action === 'takeOver' ? 'NOT_OFFICER' : 'NOT_GIVER');
  const L = await open(), device = String(d.device || 'Base laptop').slice(0, 40) + ' (Laptop pass)', crew = () => engine(L).crew(Date.now());
  const list = await within(getDocs2(t.db, 'officers'), WAIT_MS), vids = list.filter((o) => o.vid).map((o) => o.vid); count(list.length, 0);
  const now0 = await takeFrom(t.db, 'pass', 'now'), running = now0 && now0.ended === false && millis(now0.ends) > Date.now() ? now0 : null;
  const home = async (c, p) => { const q = c.people[p.id]; return q && q.state !== 'Timed Out' && q.base === 'Dashboard Manager' ? [await opEvent(L, 'callBack', { id: p.id }, LP('home'), null, device)] : []; };
  const role = (c, id) => opEvent(L, 'assignBase', { role: c.role || 'DM', id, move: true, replace: true }, LP('role'), null, device);
  const c = crew();

  if (action === 'takeOver') {
    const id = String(d.person || '').toUpperCase(), q = c.people[id], ev = running ? await home(c, running) : [], warnings = [];
    if (q && /^At Base/.test(q.state) && mineDoc.vid === id) ev.push(await role(c, id)); else if (!(q && q.base === 'Dashboard Manager')) warnings.push('The Dashboard Manager role was not given to you by itself. Give it on Base\'s card if you want it.');
    if (running) await closePass(t.db, running.passId, 'Taken over', ev);
    else if (ev.length) { const b = writeBatch(t.db); ev.forEach((e, i) => b.set(doc(t.db, 'events', e.id), eventBody(e, i, email))); await within(b.commit(), WAIT_MS); count(0, ev.length); }
    return { message: running ? 'You have the laptop now. ' + running.name + ' is back At Base.' : 'You have the laptop now. The pass had already ended.', warnings };
  }

  // Who may give it: the tick Can Give Pass, or the Incident Commander of the moment when an officer gave them that role
  let how = mineDoc.give === true ? 'list' : '';
  if (!how && c.ic && mineDoc.vid === c.ic) {
    if (c.icBy && !list.some((o) => o.active && o.email === c.icBy.toLowerCase())) throw fail('The Incident Commander role was given by the person with the pass, so it can\'t be used to give a pass. Ask an officer to give the role again.', 'NOT_GIVER');
    const byLaptop = !L.pass && L.settings.mapLock === true && c.ic !== L.settings.mainIc;          // a stand-in can't name themselves while the map is locked
    await within(setDoc(doc(byLaptop ? db : t.db, 'pass', 'ic'), { email, vid: c.ic, by: byLaptop ? me() : email, at: serverTimestamp() }), WAIT_MS); count(0, 1); how = 'ic';
  }
  if (!how) throw fail(email + ' can\'t give the laptop pass. Only the Incident Commander and people with Can Give Pass can. ' + (c.ic ? 'If you are the Incident Commander, an Admin can link your account to your ID under Officers.' : 'Nobody has the Incident Commander role now.'), 'NOT_GIVER');
  const show = (p) => (p ? { passId: p.passId, id: p.id, name: p.name, email: p.email, by: p.by, given: new Date(millis(p.given) || Date.now()).toISOString(), ends: millis(p.ends) } : null);
  const people = (x) => Object.values(x.people).filter((p) => p.state !== 'Timed Out' && p.own && !vids.includes(p.id)).map((p) => [p.id, p.name]).sort((a, b) => a[1].localeCompare(b[1]));
  if (action === 'passOpen') return { pass: 'second', exp: t.until, me: email, how, now: show(running), people: people(c) };
  if (action === 'passEnd') {
    if (!running || running.passId !== d.id) return { message: 'That pass has already ended.', warnings: [], now: show(running), people: people(c) };
    const ev = await home(c, running); await closePass(t.db, running.passId, 'Ended by hand', ev);
    if (!L.pass && live === L) await arrived(L, ev).catch(() => {});
    return { message: 'The pass of ' + running.name + ' has ended.', warnings: [], now: null, people: people(crew()) };
  }
  // passLook and passGive
  const id = String(d.id || '').trim().toUpperCase(), q = c.people[id], notes = [];
  if (!q || !q.own) throw fail('Choose someone with an ID of their own who has timed in. Walk-ins and Spare IDs can\'t have the pass.');
  if (q.state === 'Timed Out') throw fail(q.name + ' has already timed out today, and the pass is only for someone on duty. Choose someone who is timed in.');
  if (vids.includes(id)) throw fail(q.name + ' is in the Officers list, so they need no pass. They sign in on the laptop with their own account.');
  if (q.minor) notes.push('This person is under 18.'); if (q.clearance && !/^Cleared/.test(q.clearance)) notes.push('This person is not cleared for duty.');
  const other = Object.values(c.people).find((x) => x.base === 'Dashboard Manager' && x.id !== id && x.state !== 'Timed Out'), look = { id, name: q.name, email: '', notes, where: q.base === 'Dashboard Manager' ? '' : q.where, holder: other ? other.name : '' };
  if (action === 'passLook') return look;
  if (action !== 'passGive') throw fail('This page is older than the app. Close it, open it again, then try once more.');
  const to = String(d.email || '').trim().toLowerCase(), passId = goodId(d.opId), said = q.name + ' has the laptop pass until 11:59 PM today. Next: they sign in on the Base laptop with ' + to + '.', done = (x) => ({ message: said, warnings: [], now: show(x), people: people(crew()) });
  if (now0 && now0.passId === passId) return done(now0);                       // sent twice: done once
  if (running) throw fail(running.name + ' has the pass now. End it first: only one person has it at a time.');
  if (!/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/.test(to)) throw fail('Type the complete Google email they sign in with.');
  if (list.some((o) => o.email === to)) throw fail(to + ' is in the Officers list, so it can\'t get a pass.');
  const seen = d.seen || {}; if (seen.where !== look.where || seen.holder !== look.holder) throw fail(q.name + ' has moved, or someone else has the role now. Nothing was saved. Choose ' + q.name + ' again.');
  if (tonight() <= Date.now()) throw fail('The day is almost over. Give the pass after midnight.');
  const p = { passId, email: to, id, name: q.name, by: email, given: serverTimestamp(), ends: Timestamp.fromMillis(tonight()), day: L.day, officers: vids, ended: false, endedAt: null, endedBy: '', why: '' }, ev = [];
  if (!c.role) ev.push(await opEvent(L, 'addBaseRole', { name: 'Dashboard Manager', kind: 'One Person', min: 1 }, LP('add'), null, device));      // someone removed the role
  ev.push(await role(c, id));
  const b = writeBatch(t.db); b.set(doc(t.db, 'pass', 'now'), p); b.set(doc(t.db, 'passlog', passId), { email: to, id, name: q.name, by: email, given: serverTimestamp(), day: L.day, device, how });
  ev.forEach((e, i) => b.set(doc(t.db, 'events', e.id), eventBody(e, i, email)));
  try { await within(b.commit(), WAIT_MS); count(0, 2 + ev.length); } catch (e) { throw denied(e) ? fail('Firebase refused this. Nothing was saved. Check the email, then try again.') : fail(why(e), e.code); }
  await arrived(L, ev).catch(() => {});
  return done(Object.assign({}, p, { given: Date.now() }));
}
const getDocs2 = async (from, name) => (await getDocs(collection(from, name))).docs.map((x) => Object.assign({ email: x.id }, x.data()));

// ---------- The daily report: numbers only, read only ----------
async function report(L, day) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) day = L.day;
  if (day > L.day) throw fail('That day has not come yet.');
  if (!listDays(L.roster).includes(day)) throw fail('This is a practice day, so there is no daily report. Choose a duty day.');
  const now = Date.now(), e = engine(L), real = e.dutyDays(now).filter((x) => !x.test).map((x) => x.ymd), i = real.indexOf(day);
  const eng = day === L.day ? e : (await workOut(L, day)).engine;
  let before = null;
  if (i > 0) before = (await workOut(L, real[i - 1], true)).engine.served(now, real[i - 1]);
  const x = eng.report(now, day, before), mine = await take('officers', me()).catch(() => null);
  x.days = x.days.filter((d) => real.includes(d.ymd)); x.ids = idsOf(eng, now, day);
  if (modOn(L)) x.patients = await mod(L).then((u) => u.totalsFor(day)).catch(() => null); else delete x.patients;
  return Object.assign(x, { version: RULES_VERSION, me: (mine && mine.name) || '' });
}

// ---------- For the modules (lib/mods.js) ----------
/** A phone gets everything new at once, once in a while when the officer asks for it. */
export async function fresh() { const L = await open(); await catchUp(L, true); }
/** Today's scans, deployments and statuses, from what this device has already. */
export async function dayLog() { const L = await open(), e = engine(L); return { scans: e.scans(Date.now()), moves: e.moves(Date.now(), L.day), marks: e.marks(Date.now(), L.day) }; }

// ---------- For the Admin page (index.html) ----------
const put = async (path, id, x, merge) => { try { await within(setDoc(doc(db, path, id), x, merge ? { merge: true } : {}), WAIT_MS); count(0, 1); } catch (e) { throw await explain(e); } };
const take = async (path, id) => { try { const s = await within(getDocFromServer(doc(db, path, id)), WAIT_MS); count(1, 0); return s.exists() ? s.data() : null; } catch (e) { throw await explain(e); } };
const HEALTH = ['Allergies', 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone'];
/** The people as one list, private details joined in: only for comparing and correcting on the Admin page. */
export async function getPeople() {
  const [p, h] = await Promise.all([take('roster', 'main'), take('health', 'main')]); if (!p) return null;
  const by = {}; (p.ids || []).forEach((r) => { if (r.Email) by[r.Email] = r.ID; });
  return Object.assign({}, p, { clean: (p.clean || []).map((r) => { const f = ((h && h.people) || {})[by[r.Email]] || {}; return Object.assign({}, r, Object.fromEntries(HEALTH.map((k) => [k, f[k] || ''])), f.noConsent ? { noConsent: true } : {}); }) });
}
/** Corrections typed on the Admin page: { ID: { field: { v, by, at } } }. They are put in again each time people are loaded. */
/** Missing details that officers filled in: { 'ID|Field': { v, by, at } }. */
export const readAdded = async () => ((await take('health', 'added')) || {}).people || {};
export const readFixes = async () => ((await take('health', 'fixes')) || {}).list || {};
const PERSON_FIX = ['Name', 'Category', 'Nickname', 'Membership', 'Minor', 'Sex', 'Phone', 'Clearance', 'Clearance Reason'];
export const FIXABLE = ['Name', 'Nickname', 'Category', 'Membership', 'Minor', 'Sex', 'Phone', 'Email', ...HEALTH, 'Clearance', 'Clearance Reason'];
/** A copy of the list with the corrections in it. From the tracker (fresh), what the tracker says is remembered, so a correction can be taken back. */
export function withFixes(p, fixes, fresh) {
  const q = JSON.parse(JSON.stringify(p)), byKey = {}; q.clean.forEach((r) => { byKey[r.Email] = r; });
  q.ids.forEach((r) => {
    const f = fixes[r.ID]; if (!f) return; let c = byKey[r.Email];
    // On the final list, but not in the tracker: the corrections are all there is, so they get a place to live
    if (!c && r.Type !== 'Spare ID' && Object.keys(f).some((k) => k !== 'Name' && k !== 'Email')) { r.Email = 'no email:' + r.ID; c = byKey[r.Email] = { Email: r.Email, Category: r.Category || '', Missing: 'email|mobile number|emergency contact|birth date' }; q.clean.push(c); }
    Object.keys(f).forEach((k) => {
      const at = k === 'Name' ? [r] : k === 'Category' ? [r, c] : PERSON_FIX.includes(k) || HEALTH.includes(k) ? [c] : [];
      if (fresh && at[0]) f[k].was = at[at.length - 1] ? at[at.length - 1][k] || '' : '';
      at.forEach((x) => { if (x) x[k] = f[k].v; });
    });
    if (!c) return;
    const miss = new Set(String(c.Missing || '').split('|').filter(Boolean)); if (f.Email && f.Email.v) miss.delete('email'); if (c.Phone) miss.delete('mobile number'); if (c['Emergency Name'] && c['Emergency Phone']) miss.delete('emergency contact');
    c.Missing = [...miss].join('|');
  });
  return q;
}
/** Saves the people in two records: the list, and the private details apart. Corrections win over what the tracker says. */
/** opt.off: the duty days that may be taken off the list (the Admin page asks first). Without it, nothing is saved when a day would go. */
export async function savePeople(p, fixesIn, opt = {}) {
  const was = await take('roster', 'main'), sameYear = !!was && String(was.dutyYear || '') === String(p.dutyYear || ''), final = opt.final ? { at: opt.final.at, by: opt.final.by, n: opt.final.rows.length } : sameYear ? was.final || null : null, flags = flagsNow(opt.final ? Object.fromEntries(opt.final.rows.filter((r) => r.flag).map((r) => [r.id, r.flag])) : sameYear ? was.flags || {} : {}, p), gone = daysGone(was, p), sure = opt.off || [], lost = gone.off.filter((d) => !sure.includes(d));
  if (lost.length) throw fail('These duty days would be taken off the list, so nothing was saved:\n' + lost.map((d) => '• ' + d).join('\n'));
  let fixes = fixesIn || await readFixes(); const follow = [];
  // The tracker made the IDs again: what is kept by ID number goes with the person. Never once a duty day has records, because hours are kept by ID number
  const mv = fixesIn || !was || String(was.dutyYear || '') !== String(p.dutyYear || '') ? { to: {}, lost: [] } : moves(was, p, fixes), other = Object.keys(mv.to).length + mv.lost.length;
  if (other) {
    const past = listDays(was).filter((d) => d <= ymd(Date.now())), n = await countDays(past); if (Object.keys(mv.to).length && Object.values(n).some((x) => x)) throw fail('People have other ID numbers now, but a duty day already has records. Hours are kept by ID number, so nothing was saved. Put the old numbers back in the tracker.', 'RENUMBER');
    const to = (id) => mv.to[id] || (mv.lost.includes(id) ? '' : id), set = await readSettings(), moved = {}; Object.keys(fixes).forEach((id) => { if (to(id)) moved[to(id)] = fixes[id]; }); fixes = moved;
    if (set.mainIc && to(set.mainIc) !== set.mainIc) follow.push((b, at, by) => b.set(doc(db, 'settings', 'main'), { mainIc: to(set.mainIc), at, by }, { merge: true }));
    (await readOfficers()).filter((o) => o.vid && to(o.vid) !== o.vid).forEach((o) => follow.push((b, at, by) => b.set(doc(db, 'officers', o.email), { vid: to(o.vid), at, by }, { merge: true })));
  }
  // What officers filled in goes with the person too. Another Duty Year: it starts empty, as the Privacy Notice says
  if (other && Object.keys(mv.to).length) { const add = await readAdded(), next = {}; Object.keys(add).forEach((k) => { const [id, f] = k.split('|'), n = mv.to[id] || (mv.lost.includes(id) ? '' : id); if (n) next[n + '|' + f] = add[k]; }); if (Object.keys(add).length) follow.push((b, at, by) => b.set(doc(db, 'health', 'added'), { people: next, at, by })); }
  if (was && !sameYear) follow.push((b, at, by) => b.set(doc(db, 'health', 'added'), { people: {}, at, by }));
  const q = withFixes(p, fixes, !fixesIn), people = {}, byKey = {}; q.clean.forEach((r) => { byKey[r.Email] = r; });
  q.ids.forEach((r) => { const c = byKey[r.Email]; if (!c) return; const own = {}; HEALTH.forEach((k) => { if (c[k]) own[k] = String(c[k]); }); if (c.noConsent && !Object.keys(own).length) own.noConsent = true; if (Object.keys(own).length) people[r.ID] = own; });
  q.clean.forEach((r) => { HEALTH.forEach((k) => delete r[k]); delete r.noConsent; });
  try {
    const b = writeBatch(db), at = serverTimestamp(), by = me(), more = !!fixesIn || !!other || Object.keys(fixes).length > 0;
    b.set(doc(db, 'health', 'main'), { people, at, by });
    b.set(doc(db, 'roster', 'main'), { ids: q.ids, clean: q.clean, days: q.days, dutyDates: listDays(q), oldDays: gone.old, daysOff: gone.off, dutyYear: String(q.dutyYear || ''), noticeVersion: String(q.noticeVersion || 'v1'), usableSpares: String(q.usableSpares || ''), ...(final ? { final } : {}), ...(Object.keys(flags).length ? { flags } : {}), at, by });
    if (opt.final) b.set(doc(db, 'settings', 'final'), Object.assign(JSON.parse(JSON.stringify(opt.final)), { srv: at }));
    if (more) b.set(doc(db, 'health', 'fixes'), { list: JSON.parse(JSON.stringify(fixes)), at, by });
    follow.forEach((f) => f(b, at, by));
    await within(b.commit(), WAIT_MS); count(0, (more ? 3 : 2) + (opt.final ? 1 : 0) + follow.length);
  } catch (e) { throw await explain(e); }
  // The patient module: whose email opens the Scribe page. Only once it was ever turned on; before that, not even a fingerprint is kept.
  if (opt.mails) { const s = await readSettings(); if (s.patients) try { const m = await modFile(), add = await readAdded(), mails = Object.assign({}, opt.mails); Object.keys(add).forEach((k) => { const [id, f] = k.split('|'); if (f === 'Email' && !(mails[id] || []).length) mails[id] = [add[k].v]; }); const r = await m.saveMails(await modTools({ settings: s, roster: q }), mails, fixes, Object.fromEntries(q.ids.map((x) => [x.ID, x.Name]))); await saveSettings({ patients: { list: Date.now() } }); return r; } catch (e) { throw fail('The people are saved, but not who can be a Scribe. ' + why(e) + '. Load the people again.'); } }
}
// ---------- Flags and the final IDs (lib/final.js) ----------
/** A flag is never taken off. When the reason is solved (the person is cleared in the tracker now), it gets the day. */
function flagsNow(flags, p) {
  const out = JSON.parse(JSON.stringify(flags)), key = {}, by = {}; (p.ids || []).forEach((r) => { key[r.ID] = r.Email; }); (p.clean || []).forEach((r) => { by[r.Email] = r; });
  Object.keys(out).forEach((id) => { const c = by[key[id]]; if (!out[id].done && out[id].why !== 'notlist' && c && /^cleared/i.test(c.Clearance || '')) out[id].done = Date.now(); }); return out;
}
export const readFinal = () => take('settings', 'final');
/** An Admin has seen it. The flag stays on the card. */
export async function seenFlag(id, name) { await put('roster', 'main', { flags: { [id]: { ack: { name: String(name).slice(0, 80), at: Date.now() } } } }, true); }

// ---------- Two people (lib/two.js). Firebase checks it: "Two people" in firestore.rules ----------
/** Tells the page that a request for a second person changed. */
const pairNews = () => { try { window.dispatchEvent(new Event('pair')); } catch (e) { /* no window */ } };
export async function pairStart(action, what, far, tell) { await put('pair', action, Object.assign({ by: me(), at: serverTimestamp(), what: String(what).slice(0, 300), second: '', secondAt: null, log: '' }, far ? { far: true } : {}, tell ? { tell: String(tell).slice(0, 600) } : {})); pairNews(); }
/** What is being asked for now, for someone on another phone: null when there is nothing, or when its day is over. late: also give one whose day is over, marked late, so that the one who asked can ask again. */
export async function pairGet(action, late) {
  const p = await take('pair', action); if (!p || !p.far || !p.what) return null; const at = millis(p.at), sec = millis(p.secondAt);
  const old = Date.now() - (p.second ? sec : at) > 86400000; return old && !late ? null : Object.assign({}, p, { at, secondAt: sec, mine: p.by === me(), no: p.no || '', late: old });
}
/** The answer of the second person, on their own phone. p = what they read on the page (from pairGet). */
export async function pairAnswer(action, p, yes) {
  try {
    const id = action + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), b = writeBatch(db);
    b.set(doc(db, 'pairlog', id), Object.assign({ action, what: p.what, by: p.by, second: me(), at: serverTimestamp() }, p.tell ? { tell: p.tell } : {}, yes ? {} : { no: true })); b.set(doc(db, 'pair', action), yes ? { second: me(), secondAt: serverTimestamp(), log: id } : { no: me() }, { merge: true });
    await within(b.commit(), WAIT_MS); count(0, 2);
  } catch (e) { throw denied(e) ? fail('This can\'t be answered with ' + me() + '. It was changed, taken back or answered already, or this account may not confirm. It must be another Admin, or the main Incident Commander, with their own account.') : fail(why(e)); }
}
/** Asks for the second Google sign-in and confirms with it. Must be called from a press, or the browser blocks the Google window. */
export async function pairConfirm(action, testEmail) {
  await signInTry(testEmail); const t = second(), email = secondMe(); if (email === me()) throw fail('This is the same account. The second person must sign in with their own.');
  const p = await take('pair', action); if (!p || p.by !== me()) throw fail('Someone else has started this. Press Cancel and begin again.');
  const id = action + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), b = writeBatch(t.db);
  b.set(doc(t.db, 'pairlog', id), Object.assign({ action, what: p.what, by: p.by, second: email, at: serverTimestamp() }, p.tell ? { tell: p.tell } : {})); b.set(doc(t.db, 'pair', action), { second: email, secondAt: serverTimestamp(), log: id }, { merge: true });
  try { await within(b.commit(), WAIT_MS); count(0, 2); }
  catch (e) { if (!denied(e)) throw fail(why(e)); throw fail(Date.now() - millis(p.at) > 840000 ? 'This took longer than 15 minutes. Press Cancel and begin again.' : email + ' can\'t confirm this. It must be another Admin, or the main Incident Commander. The group\'s shared account can\'t confirm.'); }
  finally { fbSignOut(t.auth).catch(() => {}); t.cred = null; t.until = 0; }
  return email;
}
/** Do the access rules take several Admins in one request? Only the rules from 2 January 2027 on let an Admin look at rules/batch. */
export async function manyAdmins() { try { await within(getDocFromServer(doc(db, 'rules', 'batch')), WAIT_MS); return true; } catch (e) { return false; } }
// ---------- The master key: two Admins at most, no second person needed (firestore.rules, keys). Never for deleting patient records ----------
let keyKept = null;
/** The two keys: [{ slot, email, name, at } or null, ...]. null = the access rules that are online don't know keys yet. */
export async function readKeys() { try { const l = await Promise.all(['1', '2'].map((k) => within(getDocFromServer(doc(db, 'keys', k)), WAIT_MS))); count(2, 0); const out = l.map((s, i) => (s.exists() ? { slot: String(i + 1), email: s.data().email, name: s.data().name || '', at: millis(s.data().at) } : null)); keyKept = out.some((x) => x && x.email === me()); return out; } catch (e) { keyKept = false; if (denied(e)) return null; throw e; } }
export async function hasKey() { if (keyKept === null) await readKeys().catch(() => {}); return keyKept === true; }
/** Starts something with the key: the permission and the line in the log, in one moment. */
export async function pairKey(action, what, tell) {
  const id = action + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), b = writeBatch(db), w = String(what).slice(0, 300), t = tell ? { tell: String(tell).slice(0, 600) } : {};
  b.set(doc(db, 'pair', action), Object.assign({ by: me(), at: serverTimestamp(), what: w, second: '', secondAt: null, log: id, key: true }, t)); b.set(doc(db, 'pairlog', id), Object.assign({ action, what: w, by: me(), second: me(), at: serverTimestamp(), key: true }, t));
  try { await within(b.commit(), WAIT_MS); count(0, 2); } catch (e) { keyKept = null; throw denied(e) ? fail('Your master key was not accepted. Maybe it was handed over. Open this page again.') : fail(why(e)); }
}
/** o = the Admin who gets it, or null = the key goes back. */
export async function setKey(slot, o) { const at = doc(db, 'keys', slot); try { if (o) await within(setDoc(at, { email: o.email, name: o.name || '', by: me(), at: serverTimestamp() }), WAIT_MS); else { const b = writeBatch(db); b.delete(at); await within(b.commit(), WAIT_MS); } count(0, 1); keyKept = null; } catch (e) { throw denied(e) ? fail('This was not accepted. Only an Admin can get a key, nobody can have both, and a key that is not yours needs a second person.') : fail(why(e)); } }
/** Ends the permission, so that it counts for this one time only. */
export function pairDone(action) { return pairStart(action, '').catch(() => {}); }
export async function pairLog() { const s = await within(getDocs(query(collection(db, 'pairlog'), orderBy('at', 'desc'), limit(50))), WAIT_MS); count(Math.max(1, s.size), 0); return s.docs.map((x) => Object.assign({}, x.data(), { id: x.id, at: millis(x.data().at) })); }

/** Corrects one detail of one person, or takes the correction back (value null). */
export async function saveFix(id, field, value, note) {
  const fixes = await readFixes(), p = await getPeople(), row = p && p.ids.find((r) => r.ID === id); if (!row) throw fail('This person is not on the list any more. Load the people again, then search the name.');
  if (!FIXABLE.includes(field)) throw fail('This detail can\'t be corrected here. Correct it in the tracker, then load the people again.');
  const c = p.clean.find((r) => r.Email === row.Email), mine = fixes[id] = fixes[id] || {}, was = mine[field] ? mine[field].was : ((field === 'Name' ? row : c || {})[field] || '');
  if (!c && field !== 'Name' && field !== 'Email' && ((p.flags || {})[id] || {}).why !== 'nosheet') throw fail('This person has no details from the tracker. Correct them there, then load the people again.');
  if (value === null) { delete mine[field]; if (field === 'Name' || field === 'Category') row[field] = was; if (c && field !== 'Name' && field !== 'Email') c[field] = was; }
  else mine[field] = { v: String(value).trim().slice(0, 200), was: was || '', by: me(), at: Date.now(), note: String(note || '').slice(0, 200) };
  if (!Object.keys(mine).length) delete fixes[id];
  await savePeople(p, fixes);
  if (field === 'Email') { const s = await readSettings(); if (s.patients) { if (value === null) throw fail('The correction is taken back. Load the people again, so that their first email opens the Scribe page.'); const m = await modFile(); await m.saveOneMail(await modTools({ settings: s, roster: p }), id, [String(value).trim()], (p.ids.find((x) => x.ID === id) || {}).Name || ''); await saveSettings({ patients: { list: Date.now() } }); } }
}
export async function readOfficers() { try { const s = await within(getDocs(collection(db, 'officers')), WAIT_MS); count(Math.max(1, s.size), 0); return s.docs.map((d) => { const x = d.data(); return { email: d.id, name: x.name || '', active: x.active === true, manage: x.manage === true, approve: x.approve === true, give: x.give === true, map: x.map === true, vid: x.vid || '' }; }); } catch (e) { throw await explain(e); } }
/** Only the fields given are changed. Nobody changes their own rights; the access rules refuse it too. */
export async function saveOfficers(list) {
  if (list.some((o) => String(o.email).toLowerCase() === me() && ['active', 'manage', 'approve', 'give'].some((k) => o[k] !== undefined))) throw fail('You can\'t change your own rights. Another Admin can.');
  for (const o of list) {
    const x = { at: serverTimestamp(), by: me() }; if (o.name !== undefined) x.name = String(o.name || '').slice(0, 80); if (o.vid !== undefined) x.vid = String(o.vid || '');
    ['active', 'manage', 'approve', 'give', 'map'].forEach((k) => { if (o[k] !== undefined) x[k] = o[k] === true; });
    await put('officers', String(o.email).trim().toLowerCase(), x, true);
  }
}
/** Takes an officer off the list for good. What they did stays in the records, under their email. */
export async function removeOfficer(email) { if (email === me()) throw fail('You can\'t remove yourself. Another Admin can.'); const b = writeBatch(db); b.delete(doc(db, 'officers', email)); try { await within(b.commit(), WAIT_MS); count(0, 1); } catch (e) { throw await explain(e); } }
/** Another Google account for the same officer: the new one gets the same rights, the old one is gone, both at once. Not for Admins (that takes two people). */
export async function moveOfficer(o, email) {
  if (o.manage) throw fail('The email of an Admin can\'t be changed. Add the new email as an officer, tick Admin there, then remove this one.'); if (o.email === me()) throw fail('You can\'t change your own email.'); const b = writeBatch(db), x = { name: o.name || '', active: !!o.active, manage: false, approve: !!o.approve, give: !!o.give, map: !!o.map, vid: o.vid || '', at: serverTimestamp(), by: me() };
  b.set(doc(db, 'officers', email), x); b.delete(doc(db, 'officers', o.email)); try { await within(b.commit(), WAIT_MS); count(0, 2); } catch (e) { throw await explain(e); }
}
/** The time on Google's clock. Writes one small mark in the settings. */
export async function serverTime() { await put('settings', 'main', { clock: serverTimestamp() }, true); const s = (await take('settings', 'main')) || {}; return millis(s.clock) + (LOCAL && window.__off ? +window.__off : 0); }
export const readSettings = async () => (await take('settings', 'main')) || {};
export const saveSettings = (x) => put('settings', 'main', x, true);
export async function liveDay() { const L = await open(), e = engine(L); return { day: L.day, scans: e.scans(Date.now()), people: ((L.roster || {}).ids || []).filter((p) => p.Type !== 'Spare ID').map((p) => ({ id: p.ID, name: p.Name })), mainIc: L.settings.mainIc || '' }; }
export async function dayReport(day) { const t0 = performance.now(), L = await open(), r = await workOut(L, day), now = Date.now(); stats.time('hours', performance.now() - t0); return { events: r.events, times: r.engine.times(now, day), results: r.engine.scanResults(now, day) }; }
/** How many records each of these days has. One read each. */
export async function countDays(list) {
  const out = {}; for (const d of list) { const s = await within(getCountFromServer(query(evCol(), where('day', '==', d))), WAIT_MS); count(1, 0); out[d] = s.data().count; }
  return out;
}
// ---------- Practice records (lib/practice.js) ----------
const tools = () => ({ db, F: { collection, doc, query, where, writeBatch, deleteField, serverTimestamp },
  read: async (q) => { const s = await within(getDocs(q), 60000); count(Math.max(1, s.size), 0); return s.docs.map((x) => Object.assign({}, x.data(), { id: x.id, ref: x.ref })); },
  save: async (b, n) => { try { await within(b.commit(), WAIT_MS); count(0, n); } catch (e) { throw await explain(e); } } });
/** What Clear practice records would remove. Only reads. */
export async function practicePlan() {
  const people = await take('roster', 'main'), settings = await readSettings();
  try { return await makePlan(tools(), { people, settings: settingsOf({ settings }), createEngine, now: Date.now(), patients: !!settings.patients }); } catch (e) { throw await explain(e); }
}
/** Clears the practice records. The plan is made again at the moment of clearing, so a day that became a duty day meanwhile is safe. */
export async function clearPractice(withLayout, onProgress) {
  const people = await take('roster', 'main'); if (!people) throw fail('Load the people from the tracker first.');
  if (JSON.stringify(people.dutyDates) !== JSON.stringify(listDays(people))) await put('roster', 'main', { dutyDates: listDays(people), oldDays: people.oldDays || [], daysOff: [] }, true);      // a list saved before 0.6: the access rules need these
  const plan = await practicePlan(); return { removed: await runPlan(tools(), plan, withLayout, onProgress), plan };
}
// ---------- The patient module, on the Admin page (lib/patients-page.js) ----------
export async function patientTools() { const s = await readSettings(), people = await take('roster', 'main'); return { m: await modFile(), T: await modTools({ settings: s, roster: people }), cfg: s.patients || null, people }; }
// ---------- Logistics module, on the Admin page (lib/logistics-page.js) ----------
export async function logisticsTools() { const s = await readSettings(), people = await take('roster', 'main'); return { m: await import('./logistics.js?v=' + VERSION), T: await logiTools(), cfg: s.logistics || null, people }; }

// ---------- Reports (lib/reports.js, lib/reports-page.js): one for each duty day and one for the whole Tour of Duty. Officers only ----------
const idsOf = (eng, now, day) => { const t = eng.times(now, day); return Object.keys(t).filter((i) => t[i].tin && !/^@TEST-/.test(i)); }, isReport = (i) => /^(\d{4}-\d\d-\d\d|tour-\d{4})$/.test(i);
const repOut = (s) => (s.exists() ? { id: s.id, text: s.data().text, n: s.data().n, by: s.data().by, at: s.data().at ? s.data().at.toMillis() : 0 } : null);
/** The saved reports with these names, null for one that was never saved. One read each. */
export async function readReports(ids) { try { return await Promise.all(ids.filter(isReport).map(async (i) => { const s = await within(getDocFromServer(doc(db, 'reports', i)), WAIT_MS); count(1, 0); return repOut(s); })); } catch (e) { throw await explain(e); } }
/** The reports of whole Tours of Duty, one for each year. */
export async function readTours() { try { const s = await within(getDocs(query(collection(db, 'reports'), where(documentId(), '>=', 'tour-'), where(documentId(), '<=', 'tour-9999'))), WAIT_MS); count(Math.max(1, s.size), 0); return s.docs.map(repOut); } catch (e) { throw await explain(e); } }
/** Saves a report only if nobody saved a newer one: n = the version this laptop started from (0 = none). Else an error with code NEWER and theirs in e.doc. */
export async function saveReport(id, text, n) {
  if (!isReport(id)) throw fail('This report has no day.'); const { F } = await logiTools(), at = doc(db, 'reports', id); let theirs = null, clash = false;
  try { await within(F.runTransaction(db, async (t) => { const o = repOut(await t.get(at)); clash = (o ? o.n : 0) !== n; theirs = o; if (!clash) t.set(at, { text, n: n + 1, by: me(), at: serverTimestamp() }); }, { maxAttempts: 5 }), WAIT_MS); count(1, clash ? 0 : 1); }
  catch (e) { if (e.code === 'permission-denied') throw await explain(e); throw /resource-exhausted/.test(e.code || '') ? fail(why(e), 'LIMIT') : fail('No signal', 'NO_SIGNAL'); }
  if (clash) throw Object.assign(fail('Someone saved this report meanwhile', 'NEWER'), { doc: theirs }); return { n: n + 1, at: Date.now() };
}
/** The numbers of one duty day, without comparing with the day before. Today costs nothing; an earlier day costs one read for each of its records. */
export async function reportDay(day) {
  const L = await open(), now = Date.now(), eng = day === L.day ? engine(L) : (await workOut(L, day)).engine, x = eng.report(now, day, null); x.ids = idsOf(eng, now, day);
  if (modOn(L)) x.patients = await mod(L).then((u) => u.totalsFor(day)).catch(() => null); else delete x.patients; return x;
}
/** The Duty Year of the people list that is loaded. */
export async function reportYear() { return String(((await open()).roster || {}).dutyYear || ''); }
/** How many reads reportDay costs for these days together, with Logistics if that is not open yet. */
export async function reportCost(days) { const L = await open(), c = await countDays([...days, 'setup']); let n = days.reduce((a, d) => a + c[d] + c.setup, 0); if (logiOn(L) && !logiUse) n += (await (await import('./logistics.js?v=' + VERSION)).howMany(await logiTools())).records; return n; }
/** From Logistics, for each day: { text (for the box), used, missing: [[name, number]] }. null while the module is OFF. Used = counted as used, thrown away or given away. */
export async function reportSupplies(days) {
  const L = await open(); if (!logiOn(L)) return null; const r = await (await logi()).load({ file: '', after: 0 }), K = await import('../logistics/book.js?v=' + VERSION), S = K.workOut(r.records), out = {};
  days.forEach((d) => { const x = S.days[d] || {}, used = Object.assign({}, x.used), list = (o) => Object.keys(o || {}).map((i) => [K.name(S, i), o[i]]).sort((a, b) => b[1] - a[1]); Object.keys(x.gone || {}).forEach((i) => { used[i] = (used[i] || 0) + x.gone[i]; });
    out[d] = { text: K.summary(Object.assign({}, S, { days: { [d]: Object.assign({}, x, { used }) } }), d), used: list(used), missing: list(x.missing) }; }); return out;
}
// ---------- The full dashboard on a phone (tools/phone.js). To take it out, delete this block ----------
/** Who else has the duty map open: one record per device, field/open-<code>, written again and again, so it never grows. It has no day, so the modules never read it.
 *  say = write our own record too (the page asks for that once in 5 minutes at most, while it is on the screen). Gives the others of the last 7 minutes. */
export async function alsoOpen(code, device, say) {
  const L = live; if (!L || L.failed) return [];
  const col = collection(db, 'field'), own = 'open-' + goodId(code), name = (L.mine || {}).name || (L.pass || {}).name || me();
  if (say) { await within(once('open', () => setDoc(doc(col, own), { kind: 'open', name, device: String(device).slice(0, 60), by: me(), seen: serverTimestamp() })), WAIT_MS); count(0, 1); }
  const s = await within(getDocs(query(col, where('seen', '>', Timestamp.fromMillis(Date.now() - 420000)))), WAIT_MS); count(Math.max(1, s.size), 0);
  return s.docs.filter((d) => d.id !== own).map((d) => ({ name: String(d.data().name || ''), device: String(d.data().device || '') }));
}
/** A dashboard nobody looks at reads nothing: all connections rest (true) and come back (false). After 25 minutes it starts again from the saved picture,
 *  because Firebase would send, and count, the whole day again. */
let restAt = 0;
export async function rest(on) {
  const F = await import('./fb/firebase-firestore.js');
  if (on) { restAt = Date.now(); await F.disableNetwork(db); return; }
  if (restAt && Date.now() - restAt > 1500000) stop();
  restAt = 0; await F.enableNetwork(db);
}
// ---------- The order of the roles on a place's card (tools/roles.js). To take it out, delete this block ----------
/** Follows shared/roles: { <place code>: [role names] }. lost = the connection ended; ask again later. Gives the way to stop. */
export const followRoles = (fn, lost) => onSnapshot(doc(db, 'shared', 'roles'), (s) => { if (s.metadata.fromCache && !s.exists()) return; count(1, 0); fn(s.data() || {}); }, lost);
export async function saveRoles(code, list) {
  try { await within(setDoc(doc(db, 'shared', 'roles'), { [code]: list, by: me(), at: serverTimestamp() }, { merge: true }), WAIT_MS); count(0, 1); } catch (e) { throw await explain(e); }
}

// ---------- Patient history and private notes (lib/patients-history.js) ----------
async function patientMore(L, action, d) { if (!modOn(L)) throw fail('Patient records are turned OFF, so nothing can be opened or saved. An Admin turns them ON on the Admin page. Until then, use the paper forms.', 'OFF'); const u = await mod(L); return action === 'patientHistory' ? u.history(d) : action === 'patientAlerts' ? { list: await u.alerts() } : u.note(d); }

// ---------- The daily report stays honest when records come late (lib/reports-page.js). To take it out, delete this block ----------
/** How many records an earlier day has now: { events, patients (null while the module is OFF) }. One read each (more only above 1,000 records). The same as at the last count = nothing new came. */
export async function reportSeen(day) {
  const L = await open(), n = async (c) => { const s = await within(getCountFromServer(query(collection(db, c), where('day', '==', day))), WAIT_MS); count(Math.max(1, Math.ceil(s.data().count / 1000)), 0); return s.data().count; };
  const [events, patients] = await Promise.all([n('events'), modOn(L) ? n('patients') : null]); return { events, patients };
}
/** reportSupplies, with the kits of each day (kitsOf in logistics/book.js) and what was lost. null while Logistics is OFF. */
export async function reportKits(days) {
  const out = await reportSupplies(days); if (!out) return null; const r = await (await logi()).load({ file: '', after: 0 }), K = await import('../logistics/book.js?v=' + VERSION), S = K.workOut(r.records);
  days.forEach((d) => { out[d].kits = K.kitsOf(S, d); out[d].lost = Object.entries((S.days[d] || {}).lost || {}).map(([i, n]) => [K.name(S, i), n]); }); return out;
}

// ---------- The Summary page (lib/summary-page.js). To take it out, delete this block ----------
/** The numbers of today for the Summary, after every refresh: reportDay without the patients, so without a single read. */
export async function summaryToday() { const L = await open(), now = Date.now(), eng = engine(L), x = eng.report(now, L.day, null); x.ids = idsOf(eng, now, L.day); delete x.patients; return x; }

// ---------- Rotations: where everyone was on earlier duty days (tools/rotation.js). To take it out, delete this block, and "stays" in tools/engine-tail.js ----------
/** { volunteer ID: [place codes, the latest first] }. A place counts from 10 minutes there, all stays of that day together, so a mistake that was put right at once doesn't count. */
const STAY_MS = 600000;
function stayedAt(list) {
  const ms = {}, last = {}, out = {};
  list.forEach((x) => { const k = x.id + '|' + x.place; ms[k] = (ms[k] || 0) + x.to - x.from; last[k] = Math.max(last[k] || 0, x.to); });
  Object.keys(ms).filter((k) => ms[k] >= STAY_MS).sort((a, b) => last[b] - last[a]).forEach((k) => { const [id, place] = k.split('|'); (out[id] = out[id] || []).push(place); });
  return out;
}
let setupKept = null;                                                            // the places and Spare IDs: read once for all days that are loaded together
/** One EARLIER duty day, read only: { n (its records), places }. One read for each record. It pauses often, so that the page never freezes. */
export async function placesSeen(day) {
  const L = await open(); if (!setupKept || Date.now() - setupKept.at > 300000) setupKept = { at: Date.now(), p: ask(query(evCol(), where('day', '==', 'setup'))) };
  const [list, setup] = await Promise.all([ask(query(evCol(), where('day', '==', day))), setupKept.p]).catch((e) => { setupKept = null; throw e; });
  const end = Date.parse(day + 'T23:59:59+08:00'), e = createEngine(); e.reset(L.roster, settingsOf(L));                       // the same order as workOut
  const all = [...setup.filter((x) => x.srv <= end || x.kind !== 'op'), ...list].sort(order); let t = performance.now();
  for (const x of all) { e.apply(x); if (performance.now() - t > 12) { await new Promise((ok) => setTimeout(ok, 8)); t = performance.now(); } }
  return { n: list.length, places: stayedAt(e.stays(Date.now(), day)) };
}
/** The shared table: field/rotation = { days: { <day>: { n, text, by, at } } }, text = the places of everyone that day, IDs and codes only. One read gives every day that any device worked out. {} when it can't be read. */
export async function placesTable() {
  const out = {}; let x = null; try { x = await take('field', 'rotation'); } catch (e) { return out; }
  Object.entries((x && x.days) || {}).forEach(([d, y]) => { try { const p = JSON.parse(y.text); if (Number.isInteger(y.n) && p && typeof p === 'object' && Object.values(p).every((l) => Array.isArray(l) && l.every((c) => typeof c === 'string'))) out[d] = { n: y.n, places: p }; } catch (e) { /* unreadable: worked out again */ } });
  return out;
}
/** One day for everyone. Only this day is replaced. If it can't be saved nothing is lost: the next device works it out itself. */
export async function placesShare(day, x) { try { await within(setDoc(doc(db, 'field', 'rotation'), { days: { [day]: { n: x.n, text: JSON.stringify(x.places), by: me(), at: serverTimestamp() } } }, { merge: true }), WAIT_MS); count(0, 1); } catch (e) { /* see above */ } }
/** The same for today, from what this device has already: not a single read. null when nothing is loaded (no internet since the page was opened). */
export async function placesToday() { const L = live; if (!L || L.failed) return null; await L.ready; return live === L ? { day: L.day, places: stayedAt(engine(L).stays(Date.now(), L.day)) } : null; }
