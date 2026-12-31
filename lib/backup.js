/*
 * backup.js: saves everything in Firebase as one file, and puts a file back.
 *
 *  - A backup only reads. The saved pictures (days) are left out: every device makes them again from the events.
 *  - Putting back only adds what is missing. It never deletes. The volunteer list, the officers and the settings that are there now are
 *    replaced only when that is asked for. If it stops halfway (no signal, daily limit), run it again with the same file: it goes on.
 *  - After events were added, settings/main.epoch changes, so every open device works out the day again. Until then settings/main has
 *    restoring: true, saved together with the first events, so that a second run knows the first one never finished.
 *  - Patient records (the patient module) are never in the file, so that deleting them after the Tour of Duty deletes them everywhere.
 *  - The file has names and medical details. It must never be put in the public repository.
 *
 * B = lib/bridge.js, F = everything from lib/fb/firebase-firestore.js. Only a manager can do this.
 * onProgress(text, done, total) is optional; total is 0 when it is not known yet.
 */
import { listDays, realDays } from './practice.js';
const KIND = 'Sinulog Duty backup', FORMAT = 2, PAGE = 1000, PART = 400, PART_CHARS = 4000000, WAIT_MS = 60000;
const ONE = { roster: ['main'], health: ['main', 'fixes', 'walkins', 'added'], settings: ['main'], mods: ['switch'] };      // collections with a few fixed records
const LATER = ['logi', 'logipics', 'reports', 'shared'];                                                                // Logistics module, from 0.8: not in older files
const LISTS = ['officers', 'events', 'field', 'notes', 'stats', 'views', 'passlog', ...LATER], ALL = [...Object.keys(ONE), ...LISTS];
const NAMES = { events: 'Scans and actions', field: 'Module records', notes: 'Notifications', stats: 'Speed numbers', views: 'Views of medical details', passlog: 'One-day passes', logi: 'Logistics records', logipics: 'Logistics photos', reports: 'Reports', shared: 'Order of the roles' };
const NOW_ONLY = ['live', 'liveAt', 'epoch', 'collect', 'restoring', 'patients', 'logistics'];                   // settings about this moment: never put back
const fail = (message, code) => Object.assign(new Error(message), { code: code || '' });
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(String(d)) && !isNaN(Date.parse(d + 'T00:00:00Z'));
const manila = (t) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(t));
const nice = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' }).format(new Date(d + 'T00:00:00Z'));
const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** Waits for Firebase, but not forever. */
async function reach(p) {
  let t; p.catch(() => {});
  try { return await Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(fail('Could not reach Firebase. Check the internet, then try again.', 'unavailable')), WAIT_MS); })]); } finally { clearTimeout(t); }
}

// ---------- Firestore values as plain JSON. A time keeps its nanoseconds: { '~t': [seconds, nanoseconds] } ----------
function pack(F, v) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { '~n': Object.is(v, -0) ? '-0' : String(v) };
  if (Array.isArray(v)) return v.map((x) => pack(F, x));
  if (v instanceof F.Timestamp) return { '~t': [v.seconds, v.nanoseconds] };
  if (v instanceof F.Bytes) return { '~b': v.toBase64() };
  if (isMap(v) && Object.getPrototypeOf(v) === Object.prototype) { const o = {}; Object.keys(v).forEach((k) => { o[k[0] === '~' ? '~' + k : k] = pack(F, v[k]); }); return o; }
  throw fail('A record has a kind of value this backup does not know. The backup was not made.');
}
function unpack(F, v) {
  if (Array.isArray(v)) return v.map((x) => unpack(F, x));
  if (!isMap(v)) return v;
  if (v['~t']) return new F.Timestamp(v['~t'][0], v['~t'][1]);
  if (v['~n']) return Number(v['~n']);
  if (typeof v['~b'] === 'string') return F.Bytes.fromBase64String(v['~b']);
  const o = {}; Object.keys(v).forEach((k) => { o[k[0] === '~' ? k.slice(1) : k] = unpack(F, v[k]); }); return o;
}

// ---------- Checksum: finds a file that was cut off or changed. It is not a lock against someone who changes it on purpose ----------
/** The same text for the same content, in whatever order the fields are. */
const steady = (v) => (Array.isArray(v) ? '[' + v.map(steady).join() + ']' : isMap(v) ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + steady(v[k])).join() + '}' : JSON.stringify(v));
function sum(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0') + '-' + text.length;
}
const checksum = (f) => { const x = Object.assign({}, f); delete x.checksum; return sum(steady(x)); };
function countAll(data) {
  const c = { people: 0 }; ALL.forEach((k) => { if (data[k] || !LATER.includes(k)) c[k] = Object.keys(data[k]).length; });
  const r = data.roster.main; if (r && Array.isArray(r.ids)) c.people = r.ids.length;
  return c;
}

// ---------- Making a backup ----------
/** range: { from, to } as 2027-01-15, both days included, or null for everything. */
export async function makeBackup(B, F, range, onProgress) {
  const tell = onProgress || (() => {}), r = range ? { from: range.from, to: range.to } : null, db = B.db, id = F.documentId();
  if (r && !(isDay(r.from) && isDay(r.to) && r.from <= r.to)) throw fail('Choose a first and a last day. The first day can not be after the last day.');
  const data = {}; let done = 0; ALL.forEach((k) => { data[k] = {}; });
  for (const k of Object.keys(ONE)) for (const x of ONE[k]) {
    const s = await reach(F.getDocFromServer(F.doc(db, k, x))); B.counted(1, 0);
    if (s.exists()) { data[k][x] = pack(F, s.data()); tell('Reading', ++done, 0); }
  }
  const read = async (k, parts, sorts) => {
    for (let last = null; ;) {
      const s = await reach(F.getDocsFromServer(F.query(F.collection(db, k), ...parts, ...sorts, ...(last ? [F.startAfter(last)] : []), F.limit(PAGE))));
      B.counted(Math.max(1, s.size), 0); s.docs.forEach((x) => { data[k][x.id] = pack(F, x.data()); });
      done += s.size; tell('Reading', done, 0);
      if (s.size < PAGE) return;
      last = s.docs[s.docs.length - 1];
    }
  };
  for (const k of LISTS) {
    if (!r || k === 'officers' || LATER.includes(k)) await read(k, [], [F.orderBy(id)]);
    else if (k === 'views') {                                                            // these have no day, only the time they were saved
      const t = (d, more) => F.Timestamp.fromMillis(Date.parse(d + 'T00:00:00+08:00') + more);
      await read(k, [F.where('srv', '>=', t(r.from, 0)), F.where('srv', '<', t(r.to, 86400000))], [F.orderBy('srv'), F.orderBy(id)]);
    } else {
      await read(k, [F.where('day', '>=', r.from), F.where('day', '<=', r.to)], [F.orderBy('day'), F.orderBy(id)]);
      if (k === 'events') await read(k, [F.where('day', '==', 'setup')], [F.orderBy(id)]);
    }
  }
  let first = '', last = ''; Object.values(data.events).forEach((e) => { if (isDay(e.day)) { if (!first || e.day < first) first = e.day; if (e.day > last) last = e.day; } });
  const file = { kind: KIND, format: FORMAT, version: B.VERSION, project: db.app.options.projectId, madeAt: new Date().toISOString(), range: r, days: { first, last }, counts: countAll(data), data };
  file.checksum = checksum(file);
  tell('Backup ready', done, done);
  return file;
}

// ---------- Checking a file ----------
const count = (n) => n.toLocaleString('en-US');
/** Is this file complete? text: plain words, one item per line, no names. */
export function checkBackup(f) {
  const no = (text) => ({ ok: false, text, counts: {} });
  if (!isMap(f) || f.kind !== KIND) return no('This is not a Sinulog Duty backup file.');
  if (f.format > FORMAT) return no('This backup was made by a newer version of Sinulog Duty. Reload the page, then try again.');
  const damaged = 'This backup file is damaged or was changed. Nothing was put back. Use another copy.';
  try {
    if (f.format === 1) return no('This backup was made before health details got their own record. Nothing was put back.');
    if (f.format !== FORMAT || f.checksum !== checksum(f) || !ALL.every((k) => isMap(f.data[k]) || (LATER.includes(k) && f.data[k] === undefined)) || steady(countAll(f.data)) !== steady(f.counts)) return no(damaged);
    const c = f.counts, total = ALL.reduce((n, k) => n + (c[k] || 0), 0), d = f.days;
    const lines = ['This backup file is complete.', 'Made: ' + manila(f.madeAt), 'Version: ' + f.version, 'Firebase project: ' + f.project,
      f.range ? 'Days chosen: ' + nice(f.range.from) + ' to ' + nice(f.range.to) : 'Days chosen: the whole Tour of Duty',
      d.first ? 'Days with scans or actions: ' + nice(d.first) + ' to ' + nice(d.last) : 'Days with scans or actions: none',
      'Volunteers: ' + count(c.people), 'Officers: ' + count(c.officers), ...Object.keys(NAMES).filter((k) => c[k] || !LATER.includes(k)).map((k) => NAMES[k] + ': ' + count(c[k])),
      'Settings: ' + (c.settings ? 'yes' : 'none')];
    if (total > 15000) lines.push('This is a large file. The free daily limit of Firebase may stop it halfway. If so, run it again the next day with the same file.');
    return { ok: true, text: lines.join('\n'), counts: Object.assign({}, c) };
  } catch (e) { return no(damaged); }
}

// ---------- Putting a backup back ----------
/**
 * want: { people, officers, settings }, each true to replace what is there now with what is in the file. Without it they are only put back when missing.
 * Gives { added, already, replaced, notes }: numbers of records, and plain sentences about what was kept as it is.
 */
export async function restoreBackup(B, F, f, want, onProgress) {
  const ok = checkBackup(f); if (!ok.ok) throw fail(ok.text, 'BAD_FILE');
  const tell = onProgress || (() => {}), w = want || {}, db = B.db, id = F.documentId(), data = f.data, res = { added: 0, already: 0, replaced: 0, notes: [] };
  const total = ALL.reduce((n, k) => n + (ok.counts[k] || 0), 0); let done = 0;
  const step = (n) => { done += n; tell('Putting back', done, total); };
  const get = async (k, x) => { const s = await reach(F.getDocFromServer(F.doc(db, k, x))); B.counted(1, 0); return s.exists() ? s.data() : null; };
  const same = (now, old) => steady(pack(F, now)) === steady(old);
  const put = async (k, x, v, opt) => { await reach(opt ? F.setDoc(F.doc(db, k, x), v, opt) : F.setDoc(F.doc(db, k, x), v)); B.counted(0, 1); };
  /** Which of these IDs (in order) are saved already. First a count, which is one read, then the records themselves if there are any. */
  const there = async (k, part) => {
    const col = F.collection(db, k), have = new Set();
    if (part.every((x) => /^[ -~]+$/.test(x))) {                                         // plain letters: Firebase has the same order as this list
      const s = await reach(F.getCountFromServer(F.query(col, F.where(id, '>=', part[0]), F.where(id, '<=', part[part.length - 1])))), n = s.data().count;
      B.counted(Math.max(1, Math.ceil(n / 1000)), 0); if (!n) return have;
    }
    const asks = []; for (let n = 0; n < part.length; n += 30) asks.push(reach(F.getDocsFromServer(F.query(col, F.where(id, 'in', part.slice(n, n + 30))))));
    (await Promise.all(asks)).forEach((s) => { B.counted(Math.max(1, s.size), 0); s.docs.forEach((x) => have.add(x.id)); });
    return have;
  };
  tell('Checking what is there', 0, total);
  await reach(F.waitForPendingWrites(db));                                               // saves from an earlier try that are still on their way

  // The volunteer list. A duty day is never taken off by a restore: days that are on the list now, and not in the file, stay
  if (data.roster.main) {
    const now = await get('roster', 'main'), list = unpack(F, data.roster.main), file = listDays(list), stay = (now ? realDays(now) : []).filter((d) => !file.includes(d) && !(list.oldDays || []).includes(d));
    list.days = (list.days || []).concat(((now && now.days) || []).filter((d) => stay.includes(d.Date))).sort((a, b) => (a.Date < b.Date ? -1 : 1));
    list.dutyDates = listDays(list); list.oldDays = [...new Set((list.oldDays || []).concat(stay.filter((d) => !list.dutyDates.includes(d))))].sort(); list.daysOff = [];
    if (!now) { await put('roster', 'main', list); res.added++; }
    else if (same(now, data.roster.main)) res.already++;
    else if (w.people) { await put('roster', 'main', list); res.replaced++; if (stay.length) res.notes.push('Duty days that are not in the file were kept: ' + stay.length + '.'); }
    else { res.already++; res.notes.push('The volunteer list was kept as it is now.'); }
    step(1);
  }
  // The private details. Walk-ins' details that are here now are newer, so only missing people and missing details are put back
  for (const x of ONE.health) {
    const v = data.health[x]; if (!v) continue;
    const now = await get('health', x);
    if (!now) { await put('health', x, unpack(F, v)); res.added++; }
    else if (same(now, v)) res.already++;
    else if (x === 'walkins') {
      const add = {}, was = unpack(F, v).people || {}, here = now.people || {};
      Object.keys(was).forEach((id) => Object.keys(was[id]).forEach((f) => { if (!(f in (here[id] || {}))) (add[id] = add[id] || {})[f] = was[id][f]; }));
      if (Object.keys(add).length) { await put('health', x, { people: add, at: F.serverTimestamp() }, { merge: true }); res.added++; } else res.already++;
    } else if (x === 'added') {
      const was = unpack(F, v).people || {}, here = now.people || {}, add = {}; Object.keys(was).forEach((k) => { if (!(k in here)) add[k] = was[k]; });
      if (Object.keys(add).length) { await put('health', x, { people: add, at: F.serverTimestamp() }, { merge: true }); res.added++; } else res.already++;
    } else if (w.people) { await put('health', x, unpack(F, v)); res.replaced++; }
    else res.already++;
    step(1);
  }
  // The settings, field by field
  const set = await get('settings', 'main') || {}; let unfinished = set.restoring === true;
  if (data.settings.main) {
    const add = {}; let changes = 0, kept = 0;
    Object.keys(data.settings.main).filter((k) => !NOW_ONLY.includes(k)).forEach((k) => {
      const v = data.settings.main[k];
      if (!(k in set)) add[k] = unpack(F, v);
      else if (!same(set[k], v)) { if (w.settings && k !== 'lastBackup') { add[k] = unpack(F, v); changes++; } else if (k !== 'lastBackup') kept++; }
    });
    const n = Object.keys(add).length;
    if (n) await put('settings', 'main', add, { mergeFields: Object.keys(add).map((k) => new F.FieldPath(k)) });
    if (changes) res.replaced++; else if (n) res.added++; else res.already++;
    if (kept) res.notes.push('The settings were kept as they are now.');
    step(1);
  }
  if (data.mods.switch) {
    if (await get('mods', 'switch')) res.already++; else { await put('mods', 'switch', unpack(F, data.mods.switch)); res.added++; }
    step(1);
  }

  // Everything that was saved one by one: only what is not there yet
  for (const k of LISTS.filter((x) => x !== 'officers')) {
    const ids = Object.keys(data[k] || {}).sort();
    for (let i = 0; i < ids.length;) {
      const part = []; for (let chars = 0; i < ids.length && part.length < PART; i++) { chars += JSON.stringify(data[k][ids[i]]).length; if (part.length && chars > PART_CHARS) break; part.push(ids[i]); }
      const have = await there(k, part);
      const go = part.filter((x) => !have.has(x)); res.already += part.length - go.length;
      if (go.length) {
        const b = F.writeBatch(db), mark = k === 'events' && !unfinished;
        go.forEach((x) => b.set(F.doc(db, k, x), unpack(F, data[k][x])));
        if (mark) b.set(F.doc(db, 'settings', 'main'), { restoring: true }, { merge: true });
        await reach(b.commit()); B.counted(0, go.length + (mark ? 1 : 0)); if (mark) unfinished = true;
        res.added += go.length;
      }
      step(part.length);
    }
    if (k === 'events' && unfinished) {                                                  // every device starts again
      const now = await get('settings', 'main') || {};
      await put('settings', 'main', { epoch: Math.max(Date.now(), (Number(now.epoch) || 0) + 1), restoring: F.deleteField() }, { merge: true });
    }
  }

  // The officers, last. An officer who was removed must not come back by accident, so they count as missing only when nobody else is there
  const me = String((B.auth && B.auth.currentUser && B.auth.currentUser.email) || '').toLowerCase(), list = Object.keys(data.officers);
  if (list.length) {
    const s = await reach(F.getDocsFromServer(F.collection(db, 'officers'))); B.counted(Math.max(1, s.size), 0);
    const now = new Map(s.docs.map((x) => [x.id, x.data()])), none = ![...now.keys()].some((x) => x !== me), go = []; let kept = 0;
    list.forEach((x) => {
      const v = data.officers[x], has = now.has(x);
      if (has && same(now.get(x), v)) res.already++;
      else if (x === me && has) { res.already++; res.notes.push('Your own access was kept as it is now.'); }
      else if (has ? w.officers : w.officers || none) { go.push(x); if (has) res.replaced++; else res.added++; }
      else { kept++; if (has) res.already++; }
    });
    if (kept) res.notes.push('The officer list was kept as it is now.');
    for (let i = 0; i < go.length; i += PART) { const b = F.writeBatch(db), part = go.slice(i, i + PART); part.forEach((x) => b.set(F.doc(db, 'officers', x), unpack(F, data.officers[x]))); await reach(b.commit()); B.counted(0, part.length); }
    step(list.length);
  }
  tell('Done', total, total);
  return res;
}
