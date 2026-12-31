/*
 * reports.js: the daily report and the end-of-Tour-of-Duty report. Pure functions: no Firebase, no page. The screens are in lib/reports-page.js.
 *
 * TO TAKE THE REPORTS OUT: delete lib/reports.js, lib/reports-page.js and tools/reports.js, its lines in tools/build.js, and the last block of
 * lib/bridge.js. The dashboard then has the tracker's own daily report again, kept on the laptop only. What was saved stays in Firestore (reports/).
 *
 * reports/<day> and reports/tour-<year> hold { text, n, by, at }. text is this, as JSON:
 *   s: 2 · k: a new word for every save · who: name of who saved
 *   v:   { box: text }   ONLY what a person typed or changed. Everything else is the app's own number (num), so a refresh never touches what was typed.
 *        Keys: the boxes; n.total, n.hours, n.peak; k.<category>; h.<hour>; p.<place>.from|to|most; short (the sentence about the minimum team)
 *   by:  { box: name }   who typed it
 *   inc: [{ id, time, place, what, done }]      incidents, a death too. Never a patient's name
 *   exp: [{ id, what, amount }]                 expenses in pesos
 *   num: the app's numbers for the paper (as report() in lib/bridge.js gives them) and, for later statistics: ids (who served), patientHours,
 *        (ids is one text: SLV101 SLV102, without the year) short (places below their minimum), supplies and missing ([name, number]), auto (what the app fills in the boxes)
 *        since 1 January 2027 also: auto.visits, stay { min, n, of } (typical stay, known for n of the visits), paper (visits from paper cards), care { open, pairs, papers },
 *        kits (kitsOf in logistics/book.js), still (people timed in), lost, seen and seenP (how many records there were when it was counted: nothing new = not counted again)
 *   ver: the issued revisions (in the code: versions), oldest first. In memory [{ i, who, at, from: restored from this one, r: { v, by, inc, exp, num }, ch: what changed, left: what was not final }]. Saved: d in place of r, only what
 *        differs from the next newer one (the newest: from the report itself), so that many fit in one record. A revision is made by a person (Issue, Restore), never by a save, and never deleted.
 *   The report of the whole Tour of Duty is worked out again from the daily reports every time. Its num: { days: [[day, name]], sum (totals), work: { day: numbers of a
 *   day that had no saved report, worked out from the records } }.
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'Asia/Manila', isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(String(d));
export const hhmm = (t) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(t));
export const when = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' }).format(new Date(t)) + ', ' + hhmm(t);
export const longDay = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d + 'T00:00:00Z')).replace(/^(\w+) /, '$1, ');
export const shortDay = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d + 'T00:00:00Z')).replace(',', '');
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's'), hour = (h) => (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
export const peso = (n) => 'PHP ' + (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
/** A typed number: "1,250.50", "PHP 850", "12". null = not a number. */
export const number = (x) => { const m = String(x == null ? '' : x).replace(/[,\s]/g, '').match(/^(?:php|₱|p)?(\d+(?:\.\d+)?)$/i); return m ? +m[1] : null; };
export const newId = () => Math.random().toString(36).slice(2, 9);
export const MAX = 60000;

// ---------- What is typed ----------
export const INC = ['time', 'place', 'what', 'done'], EXP = ['what', 'amount'];
const filled = (row, keys) => keys.some((k) => String(row[k] || '').trim());
export const incidents = (r) => (r.inc || []).filter((x) => filled(x, INC.slice(1)));          // only a time is not an incident yet
export const expenses = (r) => (r.exp || []).filter((x) => filled(x, EXP));
export const blank = () => ({ s: 2, n: 0, v: {}, by: {}, inc: [], exp: [], num: null, ver: [] });
/** Whatever was kept on this laptop -> the present shape. Before 0.12 it had no s: three fixed incidents and one box for expenses. */
export function fromKept(x) {
  if (!x || typeof x !== 'object') return blank();
  if (x.s === 2) return Object.assign(blank(), x);
  const z = blank(); Object.keys(x.v || {}).forEach((k) => { if (x.v[k] && k !== 'noInc' && k !== 'expenses') { z.v[k] = String(x.v[k]); if (x.by && x.by[k]) z.by[k] = x.by[k]; } });
  (x.inc || []).forEach((i, n) => { if (i && filled(i, INC.slice(1))) z.inc.push(Object.assign({ id: 'old' + n }, i)); }); if (z.inc.length && x.by && x.by.inc) z.by.inc = x.by.inc;
  const e = String((x.v || {}).expenses || '').trim();
  if (e) { const m = e.match(/^(?:PHP|₱|P)\s*([\d,]+(?:\.\d+)?)[,:]?\s+(.+)$/i); z.exp.push(m ? { id: 'old', what: m[2], amount: m[1].replace(/,/g, '') } : { id: 'old', what: e, amount: '' }); if (x.by && x.by.expenses) z.by.exp = x.by.expenses; }
  z.dirty = typed(z); return z;
}
export const typed = (z) => Object.keys(z.v).length > 0 || incidents(z).length > 0 || expenses(z).length > 0;
/** The text of reports/<id>. */
export const pack = (z, k, who) => { const r = now_(z); return JSON.stringify(Object.assign({ s: 2, k, who }, r, (z.ver || []).length ? { ver: shrink(z.ver, r) } : {})); };
// ---------- Versions ----------
/** What a report says now, without anything about saving. */
const now_ = (z) => ({ v: z.v, by: z.by, inc: incidents(z), exp: expenses(z), num: z.num || null }), J = JSON.stringify, has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** What has to change in a to get b: { v: value } (another value), { s: [same at the front, same at the end, between] } (a long text), or { o: { key: change }, x: [keys that go] }. */
function differ(a, b) {
  const bag = (q) => q && typeof q === 'object', out = {}; if (typeof a === 'string' && typeof b === 'string' && b.length > 60) { let p = 0, e = 0; const m = Math.min(a.length, b.length); while (p < m && a[p] === b[p]) p++; while (e < m - p && a[a.length - 1 - e] === b[b.length - 1 - e]) e++; return { s: [p, e, b.slice(p, b.length - e)] }; }
  if (!bag(a) || !bag(b) || Array.isArray(a) !== Array.isArray(b) || (Array.isArray(a) && a.length !== b.length)) return { v: b === undefined ? null : b };
  Object.keys(b).forEach((k) => { if (!has(a, k)) out[k] = { v: b[k] }; else if (J(a[k]) !== J(b[k])) out[k] = differ(a[k], b[k]); }); const x = Object.keys(a).filter((k) => !has(b, k)), d = { o: out }; if (x.length) d.x = x; return d;
}
function apply(a, d) {
  if (has(d, 'v')) return d.v; if (d.s) return a.slice(0, d.s[0]) + d.s[2] + a.slice(a.length - d.s[1]); const b = Array.isArray(a) ? a.slice() : Object.assign({}, a); Object.keys(d.o).forEach((k) => { b[k] = apply(has(a, k) ? a[k] : null, d.o[k]); }); (d.x || []).forEach((k) => delete b[k]); return b;
}
const shrink = (ver, r) => { const out = []; let next = r; ver.slice().reverse().forEach((e) => { out.unshift({ i: e.i, who: e.who, at: e.at, from: e.from, ch: e.ch, left: e.left, d: differ(next, e.r) }); next = e.r; }); return out; };
const grow = (ver, r) => { const out = []; let next = r; try { ver.slice().reverse().forEach((e) => { next = apply(next, e.d); if (!next || typeof next !== 'object') throw new Error('Not a version'); out.unshift({ i: +e.i, who: String(e.who || ''), at: String(e.at), from: +e.from || 0, ch: (e.ch || []).map(String), left: (e.left || []).map(String), r: next }); }); } catch (e) { return []; } return out; };
export const lastOf = (z) => (z && z.ver && z.ver.length ? z.ver[z.ver.length - 1] : null);
/** The next version, from what the report says now. */
export function version(z, who, at, from = 0) { const was = lastOf(z), r = JSON.parse(J(now_(z))); return { i: was ? was.i + 1 : 1, who, at: new Date(at).toISOString(), from, r, ch: was ? changes(was.r, r) : [], left: left(r.num).map((x) => x.paper) }; }
/** Only what people typed: texts, corrected numbers, incidents, expenses. */
export const sameText = (a, b) => ['v', 'inc', 'exp'].every((k) => J(now_(a)[k]) === J(now_(b)[k]));
/** Restores revision i, as a new one. The typed text and corrections are those of i; the figures from the records stay the ones of now. Typing that is in no revision yet is kept first, as a
 *  revision of its own, so that a restore can always be undone by restoring the one before. Gives the report with its new revisions. */
export function restore(z, i, who, at) {
  const old = z.ver.find((e) => e.i === i), y = Object.assign({}, z, { ver: z.ver.slice() }); if (!sameText(lastOf(y).r, y)) y.ver.push(version(y, who, at)); const r = JSON.parse(J(old.r)); Object.assign(y, { v: r.v, by: r.by, inc: r.inc, exp: r.exp }); y.ver.push(version(y, who, at, i)); return y;
}
const kitsLeft = (k) => (k ? k.out - k.done + k.gone.length : 0);
/** What is still open: [{ k, text (for the screen), paper (short, for the paper), kit }]. It never stops anyone. */
export function left(num) {
  const n = num || {}, c = n.care || {}, k = n.kits, out = [], add = (kind, x, one, many, paper, more) => { if (x > 0) out.push(Object.assign({ k: kind, text: count(x, one, many), paper: paper || count(x, one, many) }, more)); };
  add('open', c.open, 'open patient record', 'open patient records'); add('pairs', c.pairs, 'possible duplicate patient record', 'possible duplicate patient records'); add('papers', c.papers, 'station with unreconciled paper records', 'stations with unreconciled paper records');
  if (kitsLeft(k)) out.push({ k: 'kits', text: count(kitsLeft(k), 'kit') + ' pending inventory', paper: count(kitsLeft(k), 'kit') + ' pending inventory', kits: k.not.map(([i, t, d]) => [i, t, 'Pending since ' + dayMonth(d)]).concat(k.part.map(([i, t, a, b, d]) => [i, t, a + ' of ' + b + ' items counted, pending since ' + dayMonth(d)])) });
  add('still', n.still, 'volunteer not timed out', 'volunteers not timed out'); return out;
}
const dayMonth = (d) => (isDay(d) ? new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00:00Z')) : ''), period = (a, b) => (String(a).slice(0, 7) === String(b).slice(0, 7) ? +a.slice(8) : dayMonth(a)) + ' to ' + dayMonth(b);
/** Everything a report says that can change, by name. */
function facts(r) {
  const m = new Map(), z = { v: r.v || {}, num: r.num || {} }, n = z.num, d = n.peak ? edited(n, z.v) : null, put = (k, x) => m.set(k, x === null || x === undefined || x === '' ? 'not recorded' : String(x));
  if (d) { put('Volunteers', d.total); put('Peak on duty', d.peak.n); put('Volunteer hours', d.hours); }
  put('Patient visits', box(z, 'visits')); put('Individuals', box(z, 'patients')); put('Taken to hospital', box(z, 'hospital')); if (n.stay && n.stay.n) put('Median length of stay, in minutes', n.stay.min);
  if (d) d.kinds.forEach((k) => m.set(KINDS[k[0]] || k[0], String(k[1]))); const many = (l, t) => (l || []).forEach(([i, c]) => m.set(i + ' ' + t, String(c))); many(n.supplies, 'used'); many(n.missing, 'missing'); many(n.lost, 'lost');
  m.set('Incidents', String(incidents(r).length)); const l = expenses(r).map((x) => number(x.amount)).filter((x) => x !== null); m.set('Expenses', l.length ? peso(l.reduce((a, x) => a + x, 0)) : 'not recorded');
  const c = n.care || {}; m.set('Open patient records', String(c.open || 0)); m.set('Possible duplicate records', String(c.pairs || 0)); m.set('Stations with unreconciled paper records', String(c.papers || 0)); m.set('Kits pending inventory', String(kitsLeft(n.kits))); m.set('Volunteers not timed out', String(n.still || 0)); return m;
}
const ZERO = /( used| missing| lost)$|^(Doctors|Registered nurses|Nursing graduates|Student nurses|Allied health|Others)$/, TEXTS = { overall: 'How the day went', cases: 'What the patients had', remarks: 'Remarks', needed: 'Needed from you', nextnote: 'Next duty day', preparedBy: 'Prepared by', supplies: 'Supplies' };
/** What differs between two reports: ['Individuals: 41 to 43', 'Remarks: revised']. Empty = the same. */
export function changes(a, b) {
  const x = facts(a), y = facts(b), out = [], old = (m, k) => (m.has(k) ? m.get(k) : ZERO.test(k) ? '0' : 'not recorded'); new Set([...x.keys(), ...y.keys()]).forEach((k) => { if (old(x, k) !== old(y, k)) out.push(k + ': ' + old(x, k) + ' to ' + old(y, k)); });
  // The app's own supplies text also says what runs low now, which is no news about that day: only a typed one counts here
  const text = (r) => { const z = { v: r.v || {}, num: r.num || {} }, n = z.num, d = n.peak ? edited(n, z.v) : null, o = {}; Object.keys(TEXTS).forEach((k) => { o[TEXTS[k]] = k === 'supplies' ? z.v[k] || '' : box(z, k); }); o['Stations and posts'] = d ? J([d.places.map((p) => [p.code, p.fromT, p.toT, p.most]), z.v.short !== undefined ? z.v.short : shortWords(d)]) : ''; o['Volunteers in each hour'] = d ? J(d.byHour) : ''; o['Incident Commander'] = d ? J((d.roles || []).find((q) => q[0] === 'Incident Commander')) : ''; return o; }, s = text(a), t = text(b);
  Object.keys(s).forEach((k) => { if (s[k] !== t[k]) out.push(k + ': revised'); });
  const rows = (r, f, keys) => J(f(r).map((q) => keys.map((k) => q[k] || ''))); if (x.get('Incidents') === y.get('Incidents') && rows(a, incidents, INC) !== rows(b, incidents, INC)) out.push('Incidents: revised'); if (x.get('Expenses') === y.get('Expenses') && rows(a, expenses, EXP) !== rows(b, expenses, EXP)) out.push('Expenses: revised'); return out;
}
/** A mark of the numbers, to see if they are others than the saved ones. When they were counted makes no difference. */
export const mark = (num) => { const t = J(Object.assign({}, num, { made: 0, seen: 0, seenP: 0 })); let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return t.length + '.' + h; };
/** The kits, in words: 'Inventory completed for 5 of 8 kits. Pending inventory: Kit 3; Kit 7. Kit 9: 6 of 10 items counted.' day = the day of the report. */
export function kitWords(k, day, max = 6) {
  if (!k) return ''; const cut = (l) => l.slice(0, max).join('; ') + (l.length > max ? '; and ' + (l.length - max) + ' more' : ''), out = [], old = (d) => (d && d !== day ? 'pending since ' + dayMonth(d) : ''), few = (n, l) => (l.length ? n + ' (' + l.join(', ') + ')' : n);
  if (k.out) out.push('Inventory completed for ' + (k.done === k.out ? (k.out === 1 ? 'the one kit' : 'all ' + k.out + ' kits') : k.done + ' of ' + count(k.out, 'kit'))); if (k.not.length) out.push('Pending inventory: ' + cut(k.not.map((x) => few(x[1], [old(x[2])].filter(Boolean))))); k.part.slice(0, 3).forEach((x) => out.push(x[1] + ': ' + x[2] + ' of ' + x[3] + ' items counted' + (old(x[4]) ? ', ' + old(x[4]) : ''))); if (k.part.length > 3) out.push((k.part.length - 3) + ' more partly counted');
  const S = new Map(); k.split.forEach(([n, a, b]) => { const w = a + b; if (!S.has(w)) S.set(w, [a, b, []]); S.get(w)[2].push(n); }); [...S.values()].slice(0, 2).forEach(([a, b, l]) => out.push(cut(l) + ': consumption for ' + period(a, b) + ', combined' + (b === day ? ', is reported here' : ', is reported on ' + dayMonth(b)))); if (S.size > 2) out.push((S.size - 2) + ' more combined periods');
  if (k.gone.length) out.push('Deleted before inventory: ' + cut(k.gone)); return out.length ? out.join('. ') + '.' : '';
}
export const stayWords = (s) => (!s || !s.of ? '' : s.n ? 'Median length of stay: ' + count(s.min, 'minute') + ' (recorded for ' + s.n + ' of ' + count(s.of, 'visit') + ').' : 'Length of stay: not recorded.');
const fullDate = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t)) + ', ' + hhmm(t);
/** When the numbers of a report were counted: on the day itself only the time. */
const until = (num) => (new Date(Date.parse(num.made) + 28800000).toISOString().slice(0, 10) === num.date ? hhmm(num.made) : fullDate(num.made));
/** Provisional = something is outstanding. */
const status = (l) => (l.length ? `<b>Status: Provisional.</b> Outstanding items: ${esc(l.join('; '))}.` : '<b>Status: Final.</b> No outstanding items.');
/** The lines about the revision on the paper. e = the revision, or null: a draft. last = the newest revision. */
export function verLine(e, num, last, short) {
  const got = `Data as of ${esc(until(num))}.`; if (!e) return `<p class="ver"><b>Draft, not issued.</b> ${last ? `The report has changed since Revision ${last.i}. ` : ''}${got}<br>${status(left(num).map((x) => x.paper))}</p>`;
  const ch = short && e.ch.length > 2 ? count(e.ch.length, 'change') + ', listed on the next page' : e.ch.slice(0, 6).join('; ') + (e.ch.length > 6 ? '; and ' + count(e.ch.length - 6, 'further change') : '');
  return `<p class="ver"><b>Revision ${e.i}${e.from ? `, restored from Revision ${e.from}` : ''}</b>, issued ${esc(fullDate(e.at))}${e.who ? ', by ' + esc(e.who) : ''}. ${got} Records received later are reflected in a subsequent revision.${e.i > 1 && ch ? `<br><b>Changes since Revision ${e.i - 1}:</b> ${esc(ch)}.` : ''}<br>${status(e.left)}</p>`;
}
/** A saved report -> { v, by, inc, exp, num, k, who }, or null when it can't be read. */
export function unpack(text) {
  let x; try { x = JSON.parse(text); } catch (e) { return null; } if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), rows = (l) => (Array.isArray(l) ? l.filter((i) => i && typeof i === 'object').map((i, n) => Object.assign({}, i, { id: String(i.id || 'r' + n) })) : []);
  const get = (y) => ({ v: obj(y.v), by: obj(y.by), inc: rows(y.inc), exp: rows(y.exp), num: y.num && typeof y.num === 'object' ? y.num : null });
  return Object.assign({ k: x.k || '', who: String(x.who || ''), ver: Array.isArray(x.ver) ? grow(x.ver, { v: x.v, by: x.by, inc: x.inc, exp: x.exp, num: x.num }).map((e) => Object.assign(e, { r: get(e.r) })) : [] }, get(x));
}
const same = (a, b, keys) => keys.every((k) => String((a || {})[k] || '') === String((b || {})[k] || ''));
/** What this laptop typed since base (the version it started from) that is not in theirs: [{ t: 'v' | 'inc' | 'exp', k, to, gone, by }]. gone = it was removed here. */
export function unsent(base, mine, theirs) {
  const out = [], b = base || {}, V = (r, k) => (((r && r.v) || {})[k] === undefined ? null : r.v[k]);
  new Set([...Object.keys(b.v || {}), ...Object.keys(mine.v)]).forEach((k) => { const m = V(mine, k); if (m !== V(b, k) && m !== V(theirs, k)) out.push({ t: 'v', k, to: m, gone: m === null, by: (mine.by || {})[k] || '' }); });
  [['inc', INC, incidents], ['exp', EXP, expenses]].forEach(([t, keys, of]) => {
    const get = (r, id) => (r ? of(r) : []).find((x) => x.id === id);
    of(mine).forEach((x) => { if (!same(x, get(b, x.id), keys) && !same(x, get(theirs, x.id), keys)) out.push({ t, k: x.id, to: x, gone: false, by: (mine.by || {})[t] || '' }); });
    of(b).forEach((x) => { if (!get(mine, x.id) && get(theirs, x.id)) out.push({ t, k: x.id, to: x, gone: true, by: '' }); });
  });
  return out;
}
/** Puts one of them in the report again. */
export function putIn(z, u) {
  if (u.t === 'v') { if (u.gone) { delete z.v[u.k]; delete z.by[u.k]; } else { z.v[u.k] = u.to; if (u.by) z.by[u.k] = u.by; } return z; }
  const i = z[u.t].findIndex((x) => x.id === u.k); if (u.gone) { if (i > -1) z[u.t].splice(i, 1); } else if (i > -1) z[u.t][i] = u.to; else z[u.t].push(u.to);
  if (u.by) z.by[u.t] = u.by; return z;
}

// ---------- The app's numbers ----------
/** Places below their minimum team, for the statistics: [{ code, name, min, least, from, to, minutes, never }]. */
export const shortOf = (places) => [].concat(...(places || []).map((p) => { const mins = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60000), x = { code: p.code, name: p.name, min: p.min };
  return p.never ? [Object.assign(x, { least: p.most, from: p.from, to: p.to, minutes: mins(p.from, p.to), never: true })] : (p.gaps || []).map((g) => Object.assign({}, x, { least: g.least, from: g.from, to: g.to, minutes: mins(g.from, g.to), never: false })); }));
/** report() of lib/bridge.js -> what is saved. extra: { supplies: { text, used, missing }, patients: { patients, hospital, cases, hours } }, kept: the numbers of before, for what is not known now. */
export function numbers(d, extra, kept) {
  const x = JSON.parse(JSON.stringify(d)), e = extra || {}, k = kept || {}, p = e.patients || x.patients || null, auto = Object.assign({}, k.auto); if (x.notes) { const m = x.notes.map((n) => String(n).match(/^(\d+) .*still timed in/)).find(Boolean); x.open = !!m; x.still = m ? +m[1] : 0; }
  ['me', 'notes', 'days', 'patients', 'version'].forEach((i) => delete x[i]); x.short = shortOf(x.places); if (Array.isArray(x.ids)) x.ids = x.ids.map((i) => i.replace('@' + x.year + '-', '')).join(' ');
 // The patient module counts patients and visits apart. The totals it left online (x.patients) know only the visits
  if (p) { const full = e.patients && 'visits' in e.patients, seen = String(full ? p.visits : p.patients); if (full) { if (p.patients === null) delete auto.patients; else auto.patients = String(p.patients); ['stay', 'care', 'paper'].forEach((i) => { x[i] = p[i]; }); } else if (e.patients) auto.patients = seen; else if (seen === '0') auto.patients = '0'; else if (auto.visits !== seen) delete auto.patients;
    if (full || !e.patients) auto.visits = seen; auto.hospital = String(p.hospital); if (p.cases) auto.cases = String(p.cases).slice(0, 170); else delete auto.cases; }
  ['stay', 'care', 'paper'].forEach((i) => { if (x[i] === undefined && k[i] !== undefined) x[i] = k[i]; });
  const h = (e.patients || {}).hours; if (Array.isArray(h) && h.length === 24) x.patientHours = h; else if (k.patientHours) x.patientHours = k.patientHours;
  if (e.supplies) { auto.supplies = e.supplies.text; x.supplies = e.supplies.used; x.missing = e.supplies.missing; x.kits = e.supplies.kits || null; x.lost = e.supplies.lost || []; } else { if (k.kits) x.kits = k.kits; if (k.lost) x.lost = k.lost; if (k.supplies) x.supplies = k.supplies; if (k.missing) x.missing = k.missing; }
  x.auto = auto; return x;
}
/** The day is over and everyone was timed out when these numbers were made: they don't need to be counted again. */
export const settled = (num, day) => !!num && !num.open && Date.parse(num.made) >= Date.parse(day + 'T22:00:00+08:00');
/** What prints in a box: what a person typed, else the app's own. */
export const box = (z, k) => (z.v[k] !== undefined ? z.v[k] : ((z.num && z.num.auto) || {})[k] || '');
/** The numbers with a person's changes in them. */
export function edited(d, v) {
  const n = (k, a) => { const x = number(v[k]); return x === null ? a : x; }, t = (k, a) => (v[k] ? String(v[k]) : a), x = Object.assign({}, d, { total: n('n.total', d.total), hours: n('n.hours', d.hours), peak: Object.assign({}, d.peak, { n: n('n.peak', d.peak.n) }) });
  if (v['n.total'] || v['n.hours']) x.average = x.total ? Math.round(x.hours * 10 / x.total) / 10 : 0;
  x.byHour = d.byHour.map((h) => [h[0], n('h.' + h[0], h[1])]); x.kinds = d.kinds.map((k) => [k[0], n('k.' + k[0], k[1])]);
  x.places = d.places.map((p) => Object.assign({}, p, { fromT: t('p.' + p.code + '.from', p.from ? hhmm(p.from) : ''), toT: t('p.' + p.code + '.to', p.sure ? (p.to ? hhmm(p.to) : '') : 'end of duty'), most: n('p.' + p.code + '.most', p.most) }));
  return x;
}
/** Below the minimum team, in words, as the paper says it. */
export function shortWords(d) {
  const time = (x) => (x ? hhmm(x) : ''), gaps = [].concat(...d.places.map((p) => (p.never ? [`${p.name} remained below its minimum of ${p.min} (peak: ${p.most})`] : p.gaps.slice(0, 2).map((g) => `${p.name} had ${g.least} of its minimum ${p.min} ${g.end ? 'from ' + time(g.from) + ' until it closed' : 'from ' + time(g.from) + ' to ' + time(g.to)}`))));
  return gaps.length ? gaps.slice(0, 3).join('; ') + (gaps.length > 3 ? '; and ' + count(gaps.length - 3, 'more time') : '') + '.' : '';
}
/** The rows of expenses as the short text of the paper. */
export function expenseWords(rows, max = 120) {
  const l = rows.map((x) => ({ what: String(x.what || '').trim(), n: number(x.amount), raw: String(x.amount || '').trim() })), known = l.filter((x) => x.n !== null), sum = known.reduce((a, x) => a + x.n, 0);
  if (!l.length) return ''; const one = (x) => (x.n === null ? [x.raw, x.what].filter(Boolean).join(', ') : [peso(x.n), x.what].filter(Boolean).join(', ')); if (l.length === 1) return one(l[0]);
  let t = known.length > 1 ? peso(sum) + ' in all' : ''; for (let i = 0; i < l.length; i++) { const a = t + (t ? '; ' : '') + one(l[i]); if (a.length > max && i) return t + '; and ' + (l.length - i) + ' more'; t = a; } return t;
}

// ---------- The paper of one day. Its look was approved: don't change it ----------
const NONE = '<span class="nr">Not recorded</span>', H2 = (x) => `<h2>${esc(x)}</h2>`, HEAD = (title, line, right) => `<header><img src="../scanner/logo.png" alt="Surf Life Saving Cebu"><div><p>Surf Life Saving Cebu, Inc.</p><h1>${title}</h1><p class="d">${line}</p></div>\n      <div class="r">${right}</div></header>`;
const card = (l, n, s) => `<div><span>${l}</span><b${n === null ? ' class="nr"' : ''}>${n === null ? 'Not recorded' : esc(n)}</b><small>${s}</small></div>`;
const bars = (l, top) => { const max = Math.max(1, ...l.map((x) => x[1])); return `<div class="bars" style="--n:${l.length}">${l.map((x, i) => `<div${top(x, i) ? ' class="on"' : ''}><span>${x[1]}</span><i style="height:${Math.round(x[1] / max * 68)}px"></i><small>${hour(x[0])}</small></div>`).join('')}</div>`; };
const KINDS = { Doctor: 'Doctors', 'Registered Nurse': 'Registered nurses', 'Nursing Graduate (Unlicensed)': 'Nursing graduates', 'Student Nurse': 'Student nurses', 'Allied Health': 'Allied health' };
const incRows = (l) => l.map((x) => `<tr>${INC.map((k) => `<td>${x[k] ? esc(x[k]) : NONE}</td>`).join('')}</tr>`), INC_HEAD = '<th>Time</th><th>Place</th><th>What happened</th><th>Action and result</th>';
const typers = (z) => [...new Set(Object.keys(z.by).filter((k) => k !== 'preparedBy' && z.by[k]).map((k) => z.by[k]))];
/** z = the report with its numbers (z.num). fit = how many incidents go on this page; the rest is for more(). line = verLine(). On a full page, level 1 puts the list of
 *  changes and of kits on the next page, level 2 also the table of the places (the sentences stay). */
export function dayPage(z, now, fit = Infinity, line = '', level = 0) {
  const d0 = z.num, v = z.v, d = edited(d0, v), all = incidents(z), inc = all.slice(0, fit), t = (k) => (box(z, k) ? esc(box(z, k)) : NONE), time = (x) => (x ? hhmm(x) : ''), pat = box(z, 'patients'), hos = box(z, 'hospital'), vis = box(z, 'visits'), least = vis && !v.patients && d0.paper > 0, sub = [pat ? (least ? 'at least ' : '') + count(number(pat) === null ? pat : +pat, 'individual') : 'individuals not recorded', hos ? hos + ' taken to hospital' : ''].filter(Boolean).join('; '), kits = level && d0.kits && d0.kits.out ? `Inventory completed for ${d0.kits.done} of ${count(d0.kits.out, 'kit')}. The details are on the next page.` : kitWords(d0.kits, d0.date), stay = stayWords(d0.stay), ex = expenseWords(expenses(z));
  const st = d.places.filter((p) => p.type === 'Station'), po = d.places.filter((p) => p.type !== 'Station'), ic = (d.roles.find((r) => r[0] === 'Incident Commander') || [0, []])[1], peakAt = d.byHour.findIndex((x) => x[1] === d.peak.n);
  const than = (d.total > d.before ? 'more' : 'fewer') + ' than the duty day before', before = d.before === null ? '&nbsp;' : d.total === d.before ? 'The same as the duty day before' : count(Math.abs(d.total - d.before), than, than), low = v.short !== undefined ? v.short : shortWords(d);
  const tab = (l) => `<table><thead><tr><th>Place</th><th>Staffed</th><th class="n">Peak</th></tr></thead><tbody>${l.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.fromT)} to ${esc(p.toT)}</td><td class="n">${p.most}</td></tr>`).join('')}</tbody></table>`, half = Math.ceil(d.places.length / 2), by = typers(z);
  return `${HEAD('Daily operations report', `Sinulog Tour of Duty ${esc(d.year)}, Basilica Minore del Santo Niño de Cebu`, `<b>${esc(d.test ? 'TEST DAY' : d.name)}</b><br>${esc(longDay(d.date))}<br>${d.number ? 'Duty day ' + d.number + ' of ' + d.of : 'Not a duty day'}`)}${line}
    <section>${H2('Summary')}<p>${t('overall')}</p></section>
    <section class="cards">${card('Volunteers', d.total, before)}${card('Peak on duty', d.peak.n, d.peak.at ? 'at ' + time(d.peak.at) : '&nbsp;')}${card('Volunteer hours', d.hours, d.average + ' hours average duty')}${vis ? card('Patient visits', vis, esc(sub)) : card('Patients assisted', pat || null, hos ? esc(hos) + ' taken to hospital' : pat ? 'Taken to hospital: not recorded' : '&nbsp;')}</section>
    <section class="two"><div>${H2('Volunteers on duty through the day')}<p class="s">The most on duty at once in each hour</p>${d.byHour.length ? bars(d.byHour, (x, i) => i === peakAt) : `<p>Nobody timed in.</p>`}</div>
      <div>${H2('Volunteers by category')}<table>${d.kinds.map((k) => `<tr><td>${esc(KINDS[k[0]] || k[0])}</td><td class="n">${k[1]}</td></tr>`).join('')}<tr class="tot"><td>Total${d.walkins ? ', with ' + count(d.walkins, 'walk-in') : ''}</td><td class="n">${d.total}</td></tr></table></div></section>
    <section>${H2('Stations and posts')}${d.places.length ? `<p>${count(st.length, 'station')} and ${count(po.length, 'other post')} had volunteers. ${low ? '<b>Below the minimum team:</b> ' + esc(low) : 'Every place kept its minimum team.'}${level > 1 ? ' The times of each place are on the next page.' : ''}</p>${level > 1 ? '' : `<div class="two even">${tab(d.places.slice(0, half))}${d.places.length > half ? tab(d.places.slice(half)) : ''}</div>`}` : '<p>Nobody was deployed to a place.</p>'}</section>
    <section>${H2('Incidents')}${inc.length ? `<table class="inc"><thead><tr>${INC_HEAD}</tr></thead><tbody>${incRows(inc).join('')}</tbody></table>` : all.length ? '' : '<p>None reported.</p>'}${inc.length < all.length ? `<p>${inc.length ? count(all.length - inc.length, 'more incident') + ' on the next page.' : count(all.length, 'incident') + ', on the next page.'}</p>` : ''}</section>
    <section class="two three"><div>${H2('Presenting complaints')}<p>${t('cases')}</p>${stay ? `<p class="s">${esc(stay)}</p>` : ''}</div><div>${H2('Supplies')}${kits && !box(z, 'supplies') ? '' : `<p>${t('supplies')}</p>`}${kits ? `<p class="s">${esc(kits)}</p>` : ''}</div><div>${H2('Expenses')}<p>${ex ? esc(ex) : NONE}</p></div></section>
    <section class="two three"><div>${H2('Remarks')}<p>${t('remarks')}</p></div><div>${H2('Action requested')}<p>${t('needed')}</p></div><div>${H2('Next duty day')}<p>${d.next ? esc(longDay(d.next.ymd) + (d.next.name ? ', ' + d.next.name : '')) + '. ' : 'This was the last duty day. '}${v.nextnote ? esc(v.nextnote) : ''}</p></div></section>
    <footer><div>Prepared by<br><b>${t('preparedBy')}</b></div><div>Incident Commander<br><b>${ic.length ? esc(ic.join('; ')) : NONE}</b></div><div class="r">Printed ${esc(when(now))}<br>${by.length ? 'Typed by ' + esc(by.join(', ')) : 'Page 1 of 1'}</div></footer>`;
}
/** What did not fit on the first page, as blocks for the next pages. e = the revision, or null. */
export function more(z, from, e, level = 0) {
  const n = z.num, d = edited(n, z.v), out = [], rows = (l) => l.map((x) => `<p>${esc(x)}</p>`); if (incidents(z).length > from) out.push({ title: from ? 'Incidents, continued' : 'Incidents', cls: 'inc', head: INC_HEAD, rows: incRows(incidents(z).slice(from)) });
  if (level > 1 && d.places.length) out.push({ title: 'Stations and posts', head: '<th>Place</th><th>Staffed</th><th class="n">Peak</th>', rows: d.places.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.fromT)} to ${esc(p.toT)}</td><td class="n">${esc(p.most)}</td></tr>`) });
  if (level && n.kits) { const w = kitWords(n.kits, n.date, 60); if (w) out.push({ title: 'Kit inventory', plain: true, rows: rows(w.replace(/\.$/, '').split('. ')) }); } if (level && e && e.ch.length > 2) out.push({ title: 'Changes since Revision ' + (e.i - 1), plain: true, rows: rows(e.ch) }); return out;
}
export const moreHead = (z, e) => `<header><div><p>Daily operations report, ${esc(longDay(z.num.date))}${e ? ', Revision ' + e.i : ''}</p></div></header>`;

// ---------- The whole Tour of Duty ----------
export const TOUR_BOXES = [['summary', 'Summary', 'How the whole Tour of Duty went, in a few sentences', 1200], ['well', 'What went well', 'One thing on each line', 1500], ['improve', 'What to improve', 'One thing on each line. What should next year’s group know?', 1500], ['thanks', 'Thanks', 'Who helped', 1000], ['preparedBy', 'Prepared by', 'Name and position', 60]];
/** days = [{ day, name, r (the saved daily report, from unpack, or null), num (worked out from the app's records, or null), by, at }]. Saved text always counts; its numbers count unless newer ones were worked out. */
export function tour(year, days) {
  const T = { year, days: [], people: null, hours: 0, patients: null, visits: null, visitsAll: true, left: [], hospital: null, byHour: [], patientHours: null, short: [], inc: [], supplies: [], supplyText: [], exp: [], expTotal: 0, missing: [], open: [], more: false };
  const ids = new Set(), hrs = {}, ph = Array(24).fill(0), sup = {}, low = {}; let anyPh = false, idsMissing = false;
  days.slice().sort((a, b) => (a.day < b.day ? -1 : 1)).forEach((x) => {
    const e = lastOf(x.r), r = e ? e.r : x.r || { v: {}, by: {}, inc: [], exp: [], num: null }, num = e ? r.num : x.num || r.num, z = { v: r.v, num }, o = { day: x.day, name: x.name || (num && num.name) || '', from: x.r ? 'saved' : num ? 'records' : 'none', by: e ? e.who : x.r ? x.by || r.who || '' : '', at: e ? Date.parse(e.at) : x.at || 0, open: !!(num && num.open), ver: e ? e.i : 0, moved: e ? changes(e.r, x.r).length : 0 };
    const lf = e ? e.left : left(num).map((q) => q.paper); if (lf.length) T.left.push([x.day, lf]);
    if (!x.r) T.missing.push(x.day); if (o.open) T.open.push(x.day);
    const pat = number(box(z, 'patients')), hos = number(box(z, 'hospital')); o.patients = pat; o.hospital = hos; if (pat !== null) T.patients = (T.patients || 0) + pat; if (hos !== null) T.hospital = (T.hospital || 0) + hos; const vis = number(box(z, 'visits')); o.visits = vis; if (vis !== null) T.visits = (T.visits || 0) + vis; else if (pat !== null) T.visitsAll = false; o.stay = num && num.stay && num.stay.n ? num.stay : null;
    if (num) {
      const d = edited(num, r.v); o.total = d.total; o.hours = d.hours; o.peak = d.peak.n; T.hours += d.hours; if (typeof num.ids === 'string') num.ids.split(' ').filter(Boolean).forEach((i) => ids.add(i)); else idsMissing = true;
      d.byHour.forEach(([h, n]) => { hrs[h] = Math.max(hrs[h] || 0, n); }); if (num.patientHours) { anyPh = true; num.patientHours.forEach((n, h) => { ph[h] += n; }); }
      (num.short || []).forEach((s) => { const l = (low[s.code] = low[s.code] || { code: s.code, name: s.name, min: s.min, least: s.least, times: 0, minutes: 0, days: [] }); l.name = s.name; l.min = s.min; l.least = Math.min(l.least, s.least); l.times++; l.minutes += s.minutes; if (!l.days.includes(x.day)) l.days.push(x.day); });
      (num.supplies || []).forEach(([n, c]) => { sup[n] = (sup[n] || 0) + c; });
    } else { o.total = o.hours = o.peak = null; idsMissing = true; }
    if (r.v.supplies) T.supplyText.push([x.day, r.v.supplies]);
    incidents(r).forEach((i) => T.inc.push(Object.assign({ day: x.day }, i))); let sum = 0, any = false; expenses(r).forEach((e) => { const n = number(e.amount); T.exp.push({ day: x.day, what: e.what || '', amount: e.amount || '', n }); if (n !== null) { sum += n; any = true; } }); o.expenses = any ? Math.round(sum * 100) / 100 : null; T.expTotal += sum;
    T.days.push(o);
  });
  T.expTotal = Math.round(T.expTotal * 100) / 100; T.people = ids.size || (T.days.length && !idsMissing ? 0 : null); T.more = idsMissing;
  T.byHour = Object.keys(hrs).map(Number).sort((a, b) => a - b).map((h) => [h, hrs[h]]); if (anyPh) T.patientHours = ph;
  T.short = Object.values(low).sort((a, b) => b.minutes - a.minutes || String(a.name).localeCompare(String(b.name), undefined, { numeric: true })); T.supplies = Object.keys(sup).map((n) => [n, sup[n]]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return T;
}
/** What the Tour report keeps of a day that was worked out from the records: only what tour() needs. */
export const small = (num) => { const o = {}; ['date', 'year', 'name', 'made', 'open', 'total', 'hours', 'average', 'peak', 'byHour', 'ids', 'patientHours', 'short', 'supplies', 'missing', 'auto', 'stay', 'care', 'paper', 'kits', 'still', 'lost'].forEach((k) => { if (num[k] !== undefined) o[k] = num[k]; }); o.kinds = []; o.places = []; return o; };
/** The three busiest hours of the day, and those that are as busy: [9, 10, 14]. When that is more than five, only the busiest. */
export const busiest = (l) => { const x = l.map((h) => h[1]).filter((n) => n > 0).sort((a, b) => b - a), least = x[Math.min(2, x.length - 1)], top = l.filter((h) => h[1] > 0 && h[1] >= least); return (top.length > 5 ? top.filter((h) => h[1] === x[0]) : top).map((h) => h[0]).sort((a, b) => a - b); };
const long = (m) => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '')), lines = (x) => String(x).split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => `<p>${esc(l)}</p>`), N = (x, f) => (x === null || x === undefined ? NONE : esc(f ? f(x) : x));
export const tourHead = (T, sofar) => HEAD(sofar ? 'Tour of Duty report, so far' : 'End of Tour of Duty report', `Sinulog Tour of Duty ${esc(T.year)}, Basilica Minore del Santo Niño de Cebu`, T.days.length ? `<b>${count(T.days.length, 'duty day')}</b><br>${esc(shortDay(T.days[0].day))}<br>to ${esc(shortDay(T.days[T.days.length - 1].day))}` : '');
/** The report as blocks: { title, html } or { title, head, rows, cls, note }. A page puts them on sheets of A4 (lib/reports-page.js), and a table may go on over the next sheet. */
export function tourBlocks(T, z, now) {
  const v = z.v, text = (t, k) => ({ title: t, rows: v[k] ? lines(v[k]) : [`<p>${NONE}</p>`], plain: true }), full = (l) => { const a = l.map((x) => x[0]), lo = Math.min(...a), hi = Math.max(...a), o = {}; l.forEach((x) => { o[x[0]] = x[1]; }); return Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, o[lo + i] || 0]); };
  const out = [text('Summary', 'summary')], known = T.days.filter((d) => d.total !== null), few = T.days.length - known.length, notP = T.days.filter((d) => d.patients === null).length, notH = T.days.filter((d) => d.hospital === null).length, miss = (n) => (n ? count(n, 'day') + ' not recorded' : '&nbsp;');
  out.push({ html: `<section class="cards">${card('Volunteers', T.people === null ? null : (T.more ? 'At least ' : '') + T.people, 'each person counted once')}${card('Volunteer hours', known.length ? T.hours : null, miss(few))}${card('Patients assisted', T.patients, T.visits === null ? miss(notP) : [`${T.visitsAll ? '' : 'at least '}${count(T.visits, 'visit')}`, notP ? miss(notP) : ''].filter(Boolean).join('; '))}${card('Taken to hospital', T.hospital, miss(notH))}</section>` });
  const V = T.visits !== null, S = T.days.some((d) => d.stay), dash = '<span class="nr">–</span>'; out.push({ title: 'Each duty day', head: '<th>Day</th><th class="n">Volunteers</th><th class="n">Hours</th><th class="n">Peak</th><th class="n">Patients</th>' + (V ? '<th class="n">Visits</th>' : '') + (S ? '<th class="n">Stay</th>' : '') + '<th class="n">To hospital</th><th class="n">Expenses</th>',
    rows: T.days.map((d) => `<tr><td>${esc(shortDay(d.day))}${d.name ? ', ' + esc(d.name) : ''}</td>${[d.total, d.hours, d.peak, d.patients, ...(V ? [d.visits] : []), ...(S ? [d.stay ? d.stay.min + ' min' : null] : []), d.hospital].map((x) => `<td class="n">${x === null || x === undefined ? '<span class="nr">–</span>' : x}</td>`).join('')}<td class="n">${d.expenses === null ? '<span class="nr">–</span>' : esc(peso(d.expenses))}</td></tr>`)
      .concat([`<tr class="tot"><td>All days</td><td class="n">${T.people ? T.people + '*' : '–'}</td><td class="n">${T.hours}</td><td class="n">${known.length ? Math.max(...known.map((d) => d.peak)) : '–'}</td><td class="n">${T.patients === null ? '–' : T.patients}</td>${V ? `<td class="n">${T.visits}</td>` : ''}${S ? '<td class="n"></td>' : ''}<td class="n">${T.hospital === null ? '–' : T.hospital}</td><td class="n">${T.exp.length ? esc(peso(T.expTotal)) : '–'}</td></tr>`]), note: '* Each person counted once. A line (–) means: not recorded.' + (V ? ' Patients: individuals, each day counted separately. One individual can have several visits.' : '') + (S ? ' Stay: the median length of stay, from the visits where it is recorded.' : '') });
  if (T.missing.length) out.push({ title: 'Days with no saved daily report', plain: true, rows: T.missing.map((d) => { const o = T.days.find((x) => x.day === d); return `<p>${esc(longDay(d))}${o.from === 'records' ? ': numbers worked out from the app’s records' : ': no numbers'}</p>`; }) });
  if (T.left.length) out.push({ title: 'Provisional daily reports', plain: true, rows: T.left.map(([d, l]) => `<p><b>${esc(shortDay(d))}:</b> ${esc(l.join('; '))}</p>`) });
  if (T.open.length) out.push({ title: 'Days that were not over yet', plain: true, rows: T.open.map((d) => `<p>${esc(longDay(d))}: people were still on duty, so its numbers may be too low</p>`) });
  if (T.byHour.length) { const l = full(T.byHour), top = busiest(l), P = T.patientHours && T.patientHours.some((n) => n) ? full(T.patientHours.map((n, h) => [h, n]).filter((x) => x[1])) : null, pt = P ? busiest(P) : [];
    out.push({ html: `<section>${H2('Busiest hours')}<p>${P ? 'Most patients: ' + pt.map(hour).join('; ') + '. ' : ''}Most volunteers on duty: ${top.map(hour).join('; ')}.</p><p class="s">The most volunteers on duty at once in each hour, highest of all days</p>${bars(l, (x) => top.includes(x[0]))}${P ? `<p class="s" style="margin-top:9px">Patients who arrived in each hour, all days together</p>${bars(P, (x) => pt.includes(x[0]))}` : ''}</section>` }); }
  out.push(T.short.length ? { title: 'Places short of people', head: '<th>Place</th><th class="n">Minimum</th><th class="n">Fewest</th><th class="n">Times</th><th class="n">Together</th><th style="padding-left:18px">Days</th>', rows: T.short.map((s) => `<tr><td>${esc(s.name)}</td><td class="n">${s.min}</td><td class="n">${s.least}</td><td class="n">${s.times}</td><td class="n">${long(s.minutes)}</td><td style="padding-left:18px">${s.days.length === T.days.length && s.days.length > 1 ? 'Every day' : esc(s.days.map((d) => +d.slice(8) + ' ' + shortDay(d).split(' ').pop()).join('; '))}</td></tr>`) } : { title: 'Places short of people', plain: true, rows: [`<p>${known.length ? 'Every place kept its minimum team.' : NONE}</p>`] });
  out.push(T.inc.length ? { title: 'Incidents', cls: 'inc five', head: '<th>Day</th>' + INC_HEAD, rows: T.inc.map((x) => `<tr><td>${esc(shortDay(x.day).replace(/^\w+ /, ''))}</td>${INC.map((k) => `<td>${x[k] ? esc(x[k]) : NONE}</td>`).join('')}</tr>`) } : { title: 'Incidents', plain: true, rows: ['<p>None reported.</p>'] });
  if (T.supplies.length) out.push({ title: 'Supplies used', head: '<th>Item</th><th class="n">Used</th>', cls: 'thin', rows: T.supplies.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="n">${c}</td></tr>`) });
  if (T.supplyText.length || !T.supplies.length) out.push({ title: T.supplies.length ? 'Supplies, typed by hand' : 'Supplies used', plain: true, rows: T.supplyText.length ? T.supplyText.map(([d, t]) => `<p><b>${esc(shortDay(d))}:</b> ${esc(t)}</p>`) : [`<p>${NONE}</p>`] });
  out.push(T.exp.length ? { title: 'Expenses', head: '<th>Day</th><th>What</th><th class="n">Pesos</th>', cls: 'exp', rows: T.exp.map((e) => `<tr><td>${esc(shortDay(e.day))}</td><td>${esc(e.what) || NONE}</td><td class="n">${e.n === null ? (e.amount ? esc(e.amount) : NONE) : esc(peso(e.n).slice(4))}</td></tr>`).concat([`<tr class="tot"><td>Total</td><td></td><td class="n">${esc(peso(T.expTotal))}</td></tr>`]) } : { title: 'Expenses', plain: true, rows: [`<p>${NONE}</p>`] });
  out.push(text('What went well', 'well'), text('What to improve', 'improve'), text('Thanks', 'thanks')); const by = typers(z);
  out.push({ html: `<footer><div>Prepared by<br><b>${v.preparedBy ? esc(v.preparedBy) : NONE}</b></div><div></div><div class="r">Printed ${esc(when(now))}${by.length ? '<br>Typed by ' + esc(by.join('; ')) : ''}</div></footer>` });
  return out;
}
