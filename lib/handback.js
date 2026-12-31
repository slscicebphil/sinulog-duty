/*
 * handback.js: one file with the records the tracker needs for the Summary and the certificates. In the tracker: Tracker > Bring in records from
 * Sinulog Duty (DutyImport.gs). Only reads. Deployments stay here: the tracker's hours don't need them.
 *
 *  - Only the duty days (lib/practice.js), never test IDs. So a practice scan can't get in, and a practice walk-in only if a duty day needs it.
 *  - Every record keeps its own ID, so the same file twice, or two files with the same day, count once.
 *  - Never health details or emergency contacts. A walk-in's email goes along, because certificates are emailed.
 */
import { createEngine } from './rules.js';
import { listDays, realDays, split } from './practice.js';
export const KIND = 'Sinulog Duty hours', FORMAT = 1;
const fail = (t) => Object.assign(new Error(t), { code: '' });
/** The same text for the same content, whatever the order of the fields. DutyImport.gs works it out in the same way. */
const steady = (v) => (Array.isArray(v) ? '[' + v.map(steady).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + steady(v[k])).join() + '}' : JSON.stringify(v));
export function checksum(f) {
  const x = Object.assign({}, f); delete x.checksum; const s = steady(x); let a = 5381, b = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = ((a * 33) ^ c) >>> 0; b = ((b * 31) ^ c) >>> 0; }
  return a.toString(36) + '-' + b.toString(36) + '-' + s.length;
}
export async function makeFile(B, F, { from, to }) {
  const set = await B.readSettings(), people = await B.getPeople();
  const all = listDays(people), duty = all.filter((d) => d >= from && d <= to && d <= B.ymd(Date.now()));
  if (!duty.length) throw fail('None of these dates is a duty day that has started, so there are only practice records. Nothing was saved.');
  const read = async (...w) => { const s = await F.getDocsFromServer(F.query(F.collection(B.db, 'events'), ...w)); B.counted(Math.max(1, s.size), 0); return s.docs.map((d) => Object.assign({ id: d.id }, d.data())); };
  const ms = (t) => (t && t.toMillis ? t.toMillis() : 0), start = Date.parse(all[0] + 'T00:00:00+08:00'), by = (e) => String(e.made || e.by || ''), order = (a, b) => ms(a.srv) - ms(b.srv) || (a.seq || 0) - (b.seq || 0);
  let setup = (await read(F.where('day', '==', 'setup'))).sort(order); const h = await F.getDocFromServer(F.doc(B.db, 'health', 'walkins')), mail = (h.exists() && h.data().people) || {}; B.counted(1, 0);
  let scans = []; for (const d of duty) scans = scans.concat(await read(F.where('day', '==', d), F.where('kind', '==', 'scan')));
  scans = scans.filter((e) => !/^@TEST-/i.test(e.vid)).sort(order);
  // Walk-ins and cards of a practice day go along only when a scan of these days needs them
  const ids = [...new Set(setup.filter((e) => e.pid).map((e) => String(e.pid).toUpperCase()))], one = createEngine(); one.reset(people, {}); setup.forEach((e) => one.apply(Object.assign({}, e, { srv: ms(e.srv) }))); const same = ids.length ? one.canon(Date.now(), ids) : {};
  setup = split({ setup, duty: scans, real: realDays(people), canon: (id) => same[id] || id, exact: true }).keep;
  // One time out a day: the tracker doesn't know Excused, so it gets the same hours in its own words. Excused = time out, back = back on duty; what was not used stays here.
  if (set.timeRule !== 'free') { const as = (e, r) => (/^Time In/.test(r) ? 'In' : /^(Time Out$|Time out undone|Excused$)/.test(r) ? 'Out' : /^(Back at Base|Back on duty \(came)/.test(r) ? 'Back' : /^Back on duty \(time out undone/.test(r) ? 'Undo Out' : /^Card returned/.test(r) ? 'Return' : ''), list = [];
    const eng = createEngine(); eng.reset(people, {}); [...setup, ...scans].forEach((e) => eng.apply(Object.assign({}, e, { srv: ms(e.srv) })));       // only the records that go along decide
    for (const d of duty) { const r = eng.scanResults(Date.now(), d); scans.filter((e) => e.day === d).forEach((e) => { const action = as(e, String(r[e.id] || '')); if (action) list.push(Object.assign({}, e, { action })); }); } scans = list; }
  const withMail = (id, f) => { const m = (mail[id] || {}).Email; return m ? Object.assign({}, f, { Email: m }) : f; }, day = (t) => B.ymd(t), last = duty[duty.length - 1];
  const walkins = setup.filter((e) => e.kind === 'walkin' && day(e.at) <= last), known = new Set(walkins.map((e) => e.pid)), fixes = await B.readFixes();
  const f = {
    kind: KIND, format: FORMAT, live: true, version: B.VERSION, project: B.db.app.options.projectId, dutyYear: String(people.dutyYear || ''), liveAt: start, madeAt: new Date().toISOString(), from, to, days: duty,
    walkins: walkins.map((e) => ({ id: e.pid, fields: withMail(e.pid, e.fields || {}), consent: e.consent || {}, at: e.at, by: by(e), device: e.device || '' })),
    updates: setup.filter((e) => e.kind === 'update' && known.has(e.pid)).map((e) => ({ changeId: e.id, id: e.pid, fields: e.fields || {}, consent: e.consent || null, by: by(e), device: e.device || '' })),
    links: setup.filter((e) => e.kind === 'link' && day(e.at) <= last && (!/-W[A-Z0-9]+-/.test(e.holder) || known.has(e.holder))).map((e) => ({ linkId: e.id, card: e.card, holder: e.holder, start: e.at, by: by(e), device: e.device || '' })),
    scans: scans.map((e) => ({ scanId: e.id, id: e.vid, time: e.at, action: e.action || '', note: e.note || '', by: by(e), device: e.device || '' })),
    fixes: Object.entries(fixes).flatMap(([id, x]) => Object.entries(x).filter(([k]) => ['Name', 'Nickname', 'Category', 'Sex', 'Phone', 'Email'].includes(k)).map(([field, v]) => ({ id, field, value: v.v, by: v.by, at: v.at })))
  };
  // an email added after the walk-in came in from an earlier file
  Object.keys(mail).forEach((id) => { if (mail[id].Email && known.has(id)) f.updates.push({ changeId: 'mail-' + id + '-' + checksum({ m: mail[id].Email }).split('-')[0], id, fields: { Email: mail[id].Email }, consent: null, by: '', device: 'Sinulog Duty' }); });
  f.counts = { walkins: f.walkins.length, updates: f.updates.length, links: f.links.length, scans: f.scans.length, fixes: f.fixes.length };
  f.checksum = checksum(f);
  return f;
}
/** The final IDs (lib/final.js), for Tracker > Bring in the final IDs from Sinulog Duty. Keys are the tracker's own (emails), so the file is private. */
export function idsFile(final, project, version) {
  const f = { kind: 'Sinulog Duty IDs', format: 1, version, project, dutyYear: String(final.year), madeAt: new Date(final.at).toISOString(), rows: final.rows.map((r) => ({ id: r.id, name: r.name, key: r.key || '', category: r.cat, type: r.type })) };
  f.checksum = checksum(f); return f;
}
