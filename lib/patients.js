/*
 * patients.js: the patient module on the Base laptop and the Admin page. lib/bridge.js loads this file only while the module is ON
 * (settings/main, patients.on), or on the Admin page. IT STARTS OFF. Made-up patients only, until an Admin types who approved real ones.
 *
 *  - Scribes: a station can have up to two, normally one. The Base laptop writes each one a permission (scribes/<ID>) for that station, for 3 hours at a
 *    time, and takes it back when they are moved, called back, excused or timed out. The access rules check it at every reading and saving.
 *  - Who can be a Scribe: people with an email of their own on the tracker's list. Only a fingerprint of the email is kept (scribemail).
 *  - Officers open every record on the Base laptop. The one-day pass opens none; it can only deploy a Scribe.
 *  - Nothing about a patient is kept on the laptop: it is in memory only, and gone when the page closes or someone else takes the laptop.
 *
 * TURN OFF: Admin page > Patient records. Nobody can read or add anything then; the records stay until they are deleted.
 * TAKE OUT: delete lib/patients*.js, patients/, tools/patients.js with its lines in tools/build.js, and the lines that say "patient module".
 */
import { save, read, mark, ymd, ms, fail, toDocs, noSignal } from './patients-store.js';
import { realDays } from './practice.js';
import { alerts } from './patients-alert.js';                                       // the alert about private notes
import { more, notesOf, notesElsewhere, marksOpen } from './patients-history.js';          // history and private notes
const LEASE = 3 * 3600000, MAX = 2;

/** T = what lib/bridge.js lends: { F, db, me, within, count, explain, ms (how long to wait) }. */
export function connect(T) {
  const { F, db, me, within, count, explain } = T, col = (c) => F.collection(db, c), ref = (c, i) => F.doc(db, c, i), WAIT = T.ms;
  let book = null, perms = null, days = null, writing = false, again = null, openWas = '', timer = 0, gone = false;
  const all = { includeMetadataChanges: true };
  /** Follows a question. ready = the first answer from the server itself. */
  const follow = (q, take, lost) => { let ok, no; const ready = new Promise((a, b) => { ok = a; no = b; }); ready.catch(() => {}); let first = true;
    const off = F.onSnapshot(q, all, (s) => { const ch = s.docChanges(); if (ch.length) count(ch.length, 0); take(ch.filter((c) => !c.doc.metadata.hasPendingWrites || c.type === 'removed')); if (first && !s.metadata.fromCache) { first = false; if (!ch.length) count(1, 0); ok(); } }, (e) => { lost(e); no(e); }); return { off, ready }; };

  // ---------- The records, for officers ----------
  const plus = more(T, follow), LAST = 300;                                      // history. 300 days: this Tour of Duty and the practice before it, never last year's
  /** Today's and yesterday's records, or from an earlier day on when one is asked for (that costs more of the free reading limit). */
  function openBook(from) {
    if (book && book.from <= from) return book;
    if (book) book.f.off();
    const b = listen(F.where('day', '>=', from), () => { if (book === b) book = null; }); b.from = from;     // 'setup' comes after every date, so it is always there
    return (book = b);
  }
  /** Follows a part of the records. live = the first answer is here; what comes after it is new (late). */
  function listen(what, lost) {
    const b = { seq: [], key: Math.random().toString(36).slice(2, 8), have: new Set(), live: false };
    b.f = follow(F.query(col('patients'), what), (ch) => ch.forEach((c) => {
      if (c.type === 'removed') { b.have.delete(c.doc.id); b.seq = b.seq.filter((x) => x.id !== c.doc.id); b.key = Math.random().toString(36).slice(2, 8); return; }
      if (!b.have.has(c.doc.id)) { b.have.add(c.doc.id); const x = c.doc.data(); b.seq.push({ id: c.doc.id, list: read(x), pid: x.pid, day: x.day, srv: ms(x.srv), first: x.n > 0, late: b.live }); }
    }), lost); b.f.ready.then(() => { b.live = true; }, () => {});
    return b;
  }
  const told = alerts(T, { book: () => book, keys: plus.keys, list: (day, lost) => listen(F.where('day', '==', day), lost) });          // alert
  const openDays = () => { if (!days) { const x = { by: {} }; days = x; x.f = follow(col('patientdays'), (ch) => ch.forEach((c) => { if (c.type === 'removed') delete x.by[c.doc.id]; else x.by[c.doc.id] = c.doc.data(); }), () => { if (days === x) days = null; }); } return days; };
  async function load(d) {
    const y1 = ymd(Date.now() - 86400000), far = ymd(Date.now() - LAST * 86400000), b = openBook(d.all !== true ? y1 : /^\d{4}-\d\d-\d\d$/.test(d.from || '') && d.from < far ? d.from : far), y = openDays(); try { await within(Promise.all([b.f.ready, y.f.ready]), WAIT); } catch (e) { throw await explain(e); }
    const fresh = d.file !== b.key, active = {}; Object.keys(y.by).forEach((k) => { if (y.by[k].open) active[k] = y.by[k].open; });
    await within(openPerms(ymd(Date.now())).f.ready, WAIT).catch(() => {});
    return { scribes: writers(), file: b.key, fresh, last: b.seq.length, active, noted: plus.noted(), entries: [].concat(...(fresh ? b.seq : b.seq.slice(+d.after || 0)).map((x) => x.list)) };
  }
  // 0.19 (asked for by the maintainer): one writer for each station. While a Scribe is deployed there, officers can't add or change that station's patients of today. They read
  // everything, join earlier visits, write private notes (Admins) and copy papers of earlier days. Called back, moved or timed out: the station is free again at once.
  const WRITES = ['new', 'vitals', 'care', 'set', 'edit', 'strike', 'unstrike', 'note'];
  const writers = () => { const o = {}, t = Date.now(); if (perms && perms.day === ymd(t)) Object.values(perms.by).forEach((x) => { if (x.on && ms(x.ends) > t) (o[x.station] = o[x.station] || []).push(String(x.name || 'the Scribe')); }); return o; };
  async function notTheirs(entries) {
    const day = ymd(Date.now()), l = (entries || []).filter((e) => e && WRITES.includes(e.kind)); if (!l.length) return; await within(openPerms(day).f.ready, WAIT); const w = writers(); if (!Object.keys(w).length) return;
    for (const pid of new Set(l.map((e) => e.pid))) {
      const n = l.find((e) => e.pid === pid && e.kind === 'new'); let home = n && n.data && n.data.fields && n.data.fields.station, d = n && (n.day || ymd(n.at));
      if (!n) { const s = await within(F.getDocFromServer(ref('patients', pid)), WAIT); count(1, 0); if (!s.exists()) continue; home = s.data().home; d = s.data().day; }
      if (d === day && w[home]) throw fail(w[home].join(' and ') + (w[home].length > 1 ? ' are the Scribes' : ' is the Scribe') + ' of this station now, so only they add and change its patients of today. Is their phone not working? Call them back on the duty map, then save again.', 'PATIENT_SCRIBE');
    }
  }
  async function keep(d) {
    try { await notTheirs(d.entries); if (toDocs(d.entries, { role: 'officer' }).some((x) => x.day && T.blocked(x.day))) throw fail('That date is a duty day, and real patients are not approved yet.', 'PATIENT_NO'); const r = await within(save({ F, db, me }, d.entries, { role: 'officer' }), WAIT); count(3, 2); return r; }
    catch (e) { throw e.code === 'permission-denied' ? fail(T.closed() || 'Firebase refused this. Nothing was saved.', 'PATIENT_NO') : /^(PATIENT_|SAVED|MOVED)/.test(e.code || '') ? e : noSignal(e); }
  }
  /** Numbers for the daily report. Never a name. */
  async function totals(d) {
    const n = (x) => Number.isInteger(x) && x >= 0 && x < 100000, bad = fail('Nothing was saved: the numbers did not arrive complete. Close this, open it again, and press Save once more.', 'PATIENT_BAD');
    if (!/^\d{4}-\d\d-\d\d$/.test(String(d.day)) || !n(d.patients) || !n(d.hospital) || d.hospital > d.patients) throw bad;
    const groups = (d.groups || []).slice(0, 40).map((g) => { const name = String((g && g[0]) || ''); if (!n(g && g[1]) || !name || name.length > 60 || /[\d@=]/.test(name)) throw bad; return g[1] + ' ' + name; });
    try { await within(F.setDoc(ref('patientdays', d.day), { day: d.day, patients: d.patients, hospital: d.hospital, groups, papers: d.papers === true, at: F.serverTimestamp(), by: me() }, { merge: true }), WAIT); count(0, 1); } catch (e) { throw await explain(e); }
    return { saved: d.day };
  }
  async function totalsFor(day) {
    const s = await within(F.getDocFromServer(ref('patientdays', day)), WAIT).catch(() => null), x = s && s.exists() ? s.data() : null; if (s) count(1, 0);
    return x && x.patients !== undefined ? { patients: x.patients, hospital: x.hospital, cases: (x.groups || []).join(', '), papers: x.papers === true, at: ms(x.at) } : null;
  }

  // ---------- The Scribes' permissions, written by the Base laptop ----------
  const tonight = () => Date.parse(ymd(Date.now()) + 'T23:59:00+08:00');
  function openPerms(day) {
    if (perms && perms.day === day) return perms; if (perms) perms.f.off();
    const x = { day, by: {} }; x.f = follow(F.query(col('scribes'), F.where('day', '==', day)), (ch) => ch.forEach((c) => { if (c.type === 'removed') delete x.by[c.doc.id]; else x.by[c.doc.id] = c.doc.data(); }), () => { if (perms === x) perms = null; }); return (perms = x);
  }
  /** Compares who is a Scribe now with the permissions, and writes what differs. Called after every refresh of the laptop. */
  function follow_(now) { again = now; if (!writing) { writing = true; go().catch(() => {}).finally(() => { writing = false; }); } clearTimeout(timer); if (!gone) timer = setTimeout(() => { if (again) follow_(again); }, 600000); }
  /** Walk-ins: the email an officer typed for them. Their fingerprint is added when they are deployed as Scribe; one that belongs to someone else is never touched. */
  const marks = new Map(), given = {};
  const whose = async (email) => { const k = await mark(email); if (!marks.has(k)) { const s = await within(F.getDocFromServer(ref('scribemail', k)), WAIT); count(1, 0); marks.set(k, s.exists() ? s.data().vid : ''); } return [k, marks.get(k)]; };
  async function giveMark(id, email) {
    const [k, v] = await whose(email); if (v && v !== id) return false;
    if (given[id] && given[id] !== k) { await within(F.deleteDoc(ref('scribemail', given[id])), WAIT).catch(() => {}); marks.delete(given[id]); }
    if (!v) { await within(F.setDoc(ref('scribemail', k), { vid: id }), WAIT); count(0, 1); marks.set(k, id); } given[id] = k; return true;
  }
  async function go() {
    for (let turn = again, n = 0; turn && !gone && n < 5; turn = again, n++) {
      const { day, people, places, dayName, ids, mails = {} } = turn; if (day !== ymd(Date.now())) return;
      const p = openPerms(day); await within(p.f.ready, WAIT); if (again !== turn) continue;
      const t = Date.now(), want = {}, closed = T.closed(), real = !closed && T.real(day);
      people.forEach((q) => { const pl = places[q.place]; if (q.state === 'Deployed' && q.role === 'Scribe' && pl && pl.type === 'Station' && (ids.includes(q.id) || (WALKIN.test(q.id) && p.by[q.id]))) want[q.id] = { station: q.place, stationName: pl.name, name: q.name }; });
      for (const id of Object.keys(want)) if (mails[id] && !await giveMark(id, mails[id])) delete want[id];
      const put = (id, x) => within(F.setDoc(ref('scribes', id), Object.assign(x, { day, at: F.serverTimestamp(), by: me() })), WAIT).then(() => count(0, 1));
      for (const id of Object.keys(p.by)) if (p.by[id].on && !want[id]) await put(id, { on: false, station: p.by[id].station, ends: F.Timestamp.fromMillis(t) });          // first take back, then give
      const ends = Math.min(tonight(), t + LEASE);
      for (const id of Object.keys(want)) { const h = p.by[id], w = want[id]; if (ends > t && (!h || !h.on || h.station !== w.station || h.stationName !== w.stationName || h.name !== w.name || h.real !== real || (h.closed || '') !== closed || (ms(h.ends) < ends - 60000 && ms(h.ends) - t < LEASE * .6))) await put(id, Object.assign({ on: true, dayName, real, closed, ends: F.Timestamp.fromMillis(ends) }, w)); }
      const open = [...new Set(people.filter((q) => q.state === 'Deployed' && places[q.place] && places[q.place].type === 'Station').map((q) => q.place))].sort();
      if (open.length && open.join() !== openWas && !closed) { await within(F.setDoc(ref('patientdays', day), { day, open: F.arrayUnion(...open), at: F.serverTimestamp(), by: me() }, { merge: true }), WAIT); count(0, 1); openWas = open.join(); }          // so that a quiet station is asked for its papers too
      if (again === turn) return;
    }
  }
  return {
    history: plus.history, note: plus.note, alerts: told.list, load, save: keep, totals, totalsFor, follow: follow_,
    async who() { const s = await within(F.getDocFromServer(ref('settings', 'scribes')), WAIT).catch(() => null); if (s) count(1, 0); return s && s.exists() ? s.data().ids || [] : []; },
    /** mails = { walk-in ID: email }. Leaves out an email that two walk-ins share, or that belongs to someone else. */
    async walkins(mails) {
      const n = {}, out = {}; Object.values(mails).forEach((m) => { n[m] = (n[m] || 0) + 1; });
      for (const id of Object.keys(mails)) { if (n[mails[id]] > 1) continue; const v = (await whose(mails[id]))[1]; if (!v || v === id) out[id] = mails[id]; } return out;
    },
    close() { gone = true; clearTimeout(timer); again = null; plus.close(); told.close(); [book, perms, days].forEach((x) => { if (x) x.f.off(); }); book = perms = days = null; }
  };
}

// ---------- For the Admin page ----------
/**
 * Saves whose email opens the Scribe page: scribemail/<fingerprint> = { vid }, and settings/scribes = { ids } for the list to choose from.
 * mails = { ID: [emails] } from the tracker's tabs, only people who gave consent. An email that two people share is left out: the app could not tell them apart.
 * First nobody can be chosen, then the old ones go, then the new ones come: a stop halfway never leaves an email with the wrong person.
 */
const WALKIN = /^@\d{4}-W[A-Z0-9]{2,8}-\d{1,5}$/;
export async function saveMails(T, mails, fixes, names = {}) {
  const { F, db, me, within, count } = T, owner = {}, twice = new Set();
  for (const id of Object.keys(mails)) { const fix = fixes && fixes[id] && fixes[id].Email && fixes[id].Email.v; for (const m of new Set((fix ? [fix] : mails[id]).map((x) => String(x).trim().toLowerCase()).filter(Boolean))) { const k = await mark(m); if (owner[k] && owner[k] !== id) twice.add(k); owner[k] = id; } }
  twice.forEach((k) => delete owner[k]);
  const S = F.doc(db, 'settings', 'scribes'), note = (ids) => within(F.setDoc(S, { ids, at: F.serverTimestamp(), by: me() }), T.ms).then(() => count(0, 1));
  await note([]);
  const s = await within(F.getDocsFromServer(F.collection(db, 'scribemail')), 60000), have = {}, named = {}, nm = (k) => String(names[owner[k]] || '').slice(0, 120); count(Math.max(1, s.size), 0); s.docs.forEach((d) => { have[d.id] = d.data().vid; named[d.id] = d.data().name || ''; });
  const jobs = Object.keys(have).filter((k) => owner[k] !== have[k] && (owner[k] || !WALKIN.test(have[k]))).map((k) => (b) => b.delete(F.doc(db, 'scribemail', k))), add = Object.keys(owner).filter((k) => have[k] !== owner[k] || named[k] !== nm(k)).map((k) => (b) => b.set(F.doc(db, 'scribemail', k), Object.assign({ vid: owner[k] }, nm(k) ? { name: nm(k) } : {})));
  for (const l of [jobs, add]) for (let i = 0; i < l.length; i += 400) { const b = F.writeBatch(db), part = l.slice(i, i + 400); part.forEach((f) => f(b)); await within(b.commit(), 60000); count(0, part.length); }
  const ids = [...new Set(Object.values(owner))].sort(); await note(ids);
  return { ids, shared: twice.size };
}
/** One corrected email: only that person changes. value '' = no email. */
export async function saveOneMail(T, id, emails, name = '') {
  const { F, db, within, count } = T, s = await within(F.getDocsFromServer(F.collection(db, 'scribemail')), 60000), all = {}; count(Math.max(1, s.size), 0);
  const marks = []; for (const m of emails) if (m) marks.push(await mark(m));
  s.docs.forEach((d) => { all[d.id] = d.data().vid; }); if (marks.some((k) => all[k] && all[k] !== id)) throw fail('Someone else on the list has this email, so it can\'t open the Scribe page. The correction itself is saved.');
  const b = F.writeBatch(db); Object.keys(all).filter((k) => all[k] === id && !marks.includes(k)).forEach((k) => { b.delete(F.doc(db, 'scribemail', k)); delete all[k]; }); marks.forEach((k) => { all[k] = id; b.set(F.doc(db, 'scribemail', k), Object.assign({ vid: id }, name ? { name } : {})); });
  b.set(F.doc(db, 'settings', 'scribes'), { ids: [...new Set(Object.values(all))].filter((v) => !WALKIN.test(v)).sort(), at: F.serverTimestamp(), by: T.me() }); await within(b.commit(), T.ms); count(0, 3);
}

/** Turned OFF: every permission is taken back too, so that open Scribe pages close at once. */
export async function endAll(T) {
  const { F, db, me, within, count } = T, day = ymd(Date.now()), s = await within(F.getDocsFromServer(F.query(F.collection(db, 'scribes'), F.where('day', '==', day))), T.ms), b = F.writeBatch(db); count(Math.max(1, s.size), 0);
  const l = s.docs.filter((d) => d.data().on); l.forEach((d) => b.set(d.ref, { on: false, day, station: d.data().station, ends: F.Timestamp.now(), at: F.serverTimestamp(), by: me() })); if (l.length) { await within(b.commit(), T.ms); count(0, l.length); }
}

/** How many records there are, for the Admin page: { patients, saves }. Costs one or two reads. */
export async function howMany(T) {
  const { F, db, within, count } = T, n = async (q) => { const s = await within(F.getCountFromServer(q), T.ms); count(1, 0); return s.data().count; }, c = F.collection(db, 'patients');
  return { patients: await n(F.query(c, F.where('n', '>', 0))), saves: await n(c) };
}
/** '' when the Tour of Duty is over (or not begun), else the reason to wait. */
export function tidyStop(people, now) {
  const days = (people && people.dutyDates) || [], t = ymd(now); if (!days.length) return 'No duty days are loaded.';
  return t < days[0] || t > days[days.length - 1] ? '' : 'The Tour of Duty is not over. This can be done from the day after the last duty day, ' + days[days.length - 1] + '.';
}
/**
 * After the Tour of Duty: the Scribes' permissions, the email fingerprints and the counters of the numbers go, and the module turns OFF.
 * NO patient record is deleted: they are kept for 5 years. Next year the numbers start at 1 again, which is fine: a number belongs to its day.
 */
export async function tidy(T, people) {
  const { F, db, within, count, me } = T, S = F.doc(db, 'settings', 'main'), why = tidyStop(people, Date.now()); if (why) throw fail(why);
  await endAll(T); await within(F.setDoc(S, { patients: { on: false, real: false, wipe: F.serverTimestamp() } }, { merge: true }), T.ms); count(0, 1);
  await sweep(T, ['scribes', 'scribemail', 'patientcount'].map((c) => F.collection(db, c)));
  await within(F.setDoc(F.doc(db, 'settings', 'scribes'), { ids: [], at: F.serverTimestamp(), by: me() }), T.ms); await within(F.setDoc(S, { patients: { wipe: F.deleteField() } }, { merge: true }), T.ms); count(0, 2);
}
/** Deletes everything the questions find, 400 at a time. Gives how many records. */
async function sweep(T, qs, tell) {
  const { F, db, within, count } = T; let done = 0;
  for (const q of qs) for (;;) { const s = await within(F.getDocsFromServer(F.query(q, F.limit(400))), 60000); count(Math.max(1, s.size), 0); if (!s.size) break; const b = F.writeBatch(db); s.docs.forEach((d) => b.delete(d.ref)); await within(b.commit(), 60000); count(0, s.size); done += s.size; if (tell) tell(done); }
  return done;
}
/** Kept for 5 years, counted from the latest Tour of Duty of the record: 2027 may go after the Tour of Duty of 2032. The last year that may go now. The same line is in firestore.rules, due(). */
export const KEEP = 5;
export function dueYear(people, now) { const y = +((people && people.dutyYear) || 0), d = (people && people.dutyDates) || []; return !y || !d.length ? 0 : (ymd(now) > d[d.length - 1] ? y : y - 1) - KEEP; }
const dueDocs = (T, y, c) => T.F.query(T.F.collection(T.db, c), T.F.where('day', '>=', '2000-01-01'), T.F.where('day', '<=', y + '-12-31'));
/** What may be deleted now: { year, patients, saves }. */
export async function due(T, people) {
  const y = dueYear(people, Date.now()); if (y < 2027) return { year: y, patients: 0, saves: 0, notes: 0 };
  const s = await T.within(T.F.getDocsFromServer(dueDocs(T, y, 'patients')), 60000); T.count(Math.max(1, s.size), 0); return { year: y, patients: s.docs.filter((d) => d.data().n > 0).length, saves: s.size, notes: await T.within(T.F.getDocsFromServer(dueDocs(T, y, 'watch')), 60000).then((w) => { T.count(Math.max(1, w.size), 0); return w.size; }).catch((e) => { if (e.code === 'permission-denied') return 0; throw e; }) };
}
/** Only right after two people confirmed 'patients' with the words 'due'. The private notes go too, and the mark that there is one when its latest note is old enough. */
export const deleteDue = async (T, people, tell) => sweep(T, ['patients'].concat(await marksOpen(T) ? ['watch', 'watchkey'] : []).map((c) => dueDocs(T, dueYear(people, Date.now()), c)), tell);
/** One patient who asked for it: found by the day and the number. Gives { pid, no, name, saves } or null. */
export async function findOne(T, day, no) {
  const s = await T.within(T.F.getDocsFromServer(T.F.query(T.F.collection(T.db, 'patients'), T.F.where('day', '==', day))), 60000), want = String(no).trim().toUpperCase(); T.count(Math.max(1, s.size), 0);
  const docs = s.docs.map((d) => ({ x: d.data(), list: d.data().kind === 'patient' ? read(d.data()) : [] })), first = docs.find((d) => d.list.some((e) => e.kind === 'new' && e.data.no === want)); if (!first) return null;
  const mine = docs.filter((d) => d.x.pid === first.x.pid), said = (f) => [].concat(...mine.map((d) => d.list)).map((e) => e.data && e.data.fields && e.data.fields[f]).filter(Boolean), names = said('name'), notes = await notesOf(T, first.x.pid); return { notes, elsewhere: await notesElsewhere(T, first.x.pid, names[names.length - 1], said('birthday').pop()), pid: first.x.pid, no: want, day, name: names[names.length - 1] || 'No name', saves: mine.length };
}
/** Only right after two people confirmed 'patients' with this patient's code. The private notes kept with this record go too. */
export const deleteOne = async (T, pid) => sweep(T, [['patients', 'pid']].concat(await marksOpen(T) ? [['watch', 'key'], ['watchkey', 'key']] : []).map(([c, f]) => T.F.query(T.F.collection(T.db, c), T.F.where(f, '==', pid))));
/** Why the patient page is closed today, or ''. */
export function closedToday(cfg, people, day) {
  if (!cfg || !cfg.on) return 'The patient module is OFF.';
  return realDays(people).includes(day) && !cfg.real ? 'Today is a duty day, and real patients are not approved yet. Use the papers only.' : '';
}
export { MAX };
