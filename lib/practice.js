/*
 * practice.js: which records are real and which are practice, and the one command that clears the practice records.
 * Decided by an Admin, 28 Dec 2026: records on the duty days are real, records on any other day are practice.
 *
 *  - Nothing is written on a record. Its day is compared with the Duty Days loaded from the tracker (roster/main), every time. So when a missing
 *    date is added later, the records of that day are real from then on. There are no dates in this code.
 *  - A day named TEST in the Duty Days tab is practice too. Duty days of an earlier year (oldDays) stay real.
 *  - Clearing removes: everything of a practice day; walk-ins, their changes and Spare ID links made on a practice day, unless the person or the
 *    card has a record on a duty day; and, only when asked and before the first duty day, pins, places and Base roles made on a practice day.
 *  - Three locks: this file never picks a record of a duty day; before anything is deleted, the duty days are worked out with and without the
 *    records that would go, and must be the same; and the access rules in Firebase refuse to delete anything of a duty day.
 *
 * To take the clearing out: remove its card from index.html and practicePlan and clearPractice from lib/bridge.js.
 */
const DATE = /^\d{4}-\d\d-\d\d$/;
/** The date in the Philippines, as 2027-01-17. */
export const dayOf = (t) => { const n = new Date(t).getTime(); return isNaN(n) ? '' : new Date(n + 28800000).toISOString().slice(0, 10); };
const next = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const sorted = (l) => [...new Set(l)].filter((d) => DATE.test(d)).sort();
/** The duty days of the list that is loaded now. */
export const listDays = (people) => sorted(((people && people.days) || []).filter((d) => d.Active !== false && !/^TEST/i.test(String(d.Name || ''))).map((d) => String(d.Date)));
/** Every real day: this list, and the duty days of earlier years. */
export const realDays = (people) => sorted(listDays(people).concat((people && people.oldDays) || []));

/** The practice lock (also in firestore.rules): from 6 PM on the day before the first duty day until midnight, no practice scan or action is taken. */
export const LOCK_HOUR = 18;
export function lockOn(people, now) { const first = listDays(people)[0], t = new Date(now + 28800000); return !!first && t.getUTCHours() >= LOCK_HOUR && dayOf(now + 86400000) === first && !realDays(people).includes(dayOf(now)); }

/** Is this the right list for today? '' = yes. year = the season the date belongs to (July to December: the next year). */
export function listWarning(people, now) {
  const today = dayOf(now), days = listDays(people), season = +today.slice(0, 4) + (+today.slice(5, 7) >= 7 ? 1 : 0), year = +((people && people.dutyYear) || 0);
  if (!people) return 'No people are loaded yet, so there are no duty days.';
  if (!days.length) return 'No duty days are loaded, so every record is practice.';
  if (year && year < season) return 'The duty days are from ' + year + '. Load the list of ' + season + '.';
  if (days[days.length - 1] < today) return 'All duty days on the list are over.';
  return '';
}
/** Which dates would stop being duty days, and what happens to them. Another year: they stay real, as days of an earlier year. */
export function daysGone(was, now) {
  const keep = realDays(now), gone = realDays(was).filter((d) => !keep.includes(d));
  const other = !!was && !!now && String(was.dutyYear || '') !== String(now.dutyYear || '');
  return { off: other ? [] : gone.filter((d) => !((was && was.oldDays) || []).includes(d)), old: sorted(((was && was.oldDays) || []).concat(other ? gone : [])).filter((d) => !listDays(now).includes(d)) };
}

const ms = (t) => (!t ? 0 : typeof t === 'number' ? t : t.toMillis ? t.toMillis() : 0);
const order = (a, b) => ms(a.srv) - ms(b.srv) || (a.seq || 0) - (b.seq || 0) || (a.id < b.id ? -1 : 1);
const isCard = (id) => /SLV\*\d+$/.test(id), up = (x) => String(x || '').trim().toUpperCase();
/** The day a lasting record (walk-in, link, pin...) was made. Real if it was made, or reached Firebase, on a duty day. */
const madeOn = (e, real) => [dayOf(ms(e.srv)), e.on, e.at && dayOf(e.at)].filter(Boolean).some((d) => real.includes(d));
/**
 * Splits the lasting records. setup = walk-ins, updates, links, pins and so on; duty = the records of the duty days; canon = one ID for each
 * person (a walk-in registered twice). exact: a card counts only for the person who had it at the moment of the scan (for the hours file).
 */
export function split({ setup, duty, real, canon, exact }) {
  const people = new Set(), cards = new Set(), links = setup.filter((e) => e.kind === 'link').sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), who = (id) => canon(up(id)), used = new Set();
  const touch = (id, t) => { id = up(id); if (!isCard(id)) { people.add(who(id)); return; } if (!exact) { cards.add(id); return; } const l = links.filter((x) => up(x.card) === id && Date.parse(x.at) <= t + 1000).pop(); if (l) { used.add(l.id); people.add(who(l.holder)); } };
  duty.forEach((e) => { if (e.vid) touch(e.vid, Date.parse(e.at)); if (e.kind === 'op') (JSON.stringify(e.data || {}).match(/@\d{4}-[A-Z0-9*-]+/gi) || []).forEach((id) => touch(id, Date.parse(e.at))); });
  const own = setup.filter((e) => madeOn(e, real));
  own.forEach((e) => { if (e.pid) touch(e.pid); if (e.kind === 'link') { used.add(e.id); people.add(who(e.holder)); if (!exact) cards.add(up(e.card)); } });
  links.forEach((l) => { if (cards.has(up(l.card)) || (!exact && people.has(who(l.holder)))) { used.add(l.id); people.add(who(l.holder)); } });
  const stays = (e) => own.includes(e) || (e.pid ? people.has(who(e.pid)) : e.kind === 'link' ? used.has(e.id) : true);
  const keep = setup.filter(stays), go = setup.filter((e) => !stays(e));
  return { keep, go, kept: keep.filter((e) => !own.includes(e) && (e.pid || e.kind === 'link')), layout: setup.filter((e) => !e.pid && e.kind !== 'link' && !own.includes(e)) };
}

/** The stretches of days that are not duty days, for asking Firebase. */
export function gaps(real) {
  if (!real.length) return [];
  const out = [['2000-01-01', real[0]]];
  real.forEach((d, i) => { const a = next(d, 1), z = real[i + 1] || '2100-01-01'; if (a < z) out.push([a, z]); });
  return out;
}

const stop = (text) => Object.assign(new Error(text), { code: '' });
/** D = { F, db, read(q) -> [{ id, ref, ...record }] }, people = the list, settings and createEngine from the bridge. Only reads. */
export async function makePlan(D, { people, settings, createEngine, now, patients }) {
  const { F, db } = D, real = realDays(people), today = dayOf(now);
  if (!real.length) throw stop('No duty days are loaded, so the app can\'t tell practice from real. Load the people from the tracker first.');
  const inGaps = async (name) => { let l = []; for (const [a, z] of gaps(real)) l = l.concat(await D.read(F.query(F.collection(db, name), F.where('day', '>=', a), F.where('day', '<', z)))); return l; };
  const days = {}, events = (await inGaps('events')).filter((e) => DATE.test(e.day) && !real.includes(e.day)), extra = (await inGaps('field')).concat(await inGaps('notes'));
  // The patient module: made-up patients of practice days go with the same button. Asked for only when it was ever turned on
  let ill = 0; if (patients) for (const c of ['patients', 'patientdays', 'scribes']) { const l = await inGaps(c); if (c === 'patients') ill = l.filter((e) => e.n > 0).length; extra.push(...l); }
  if (patients) try { extra.push(...await inGaps('watch'), ...await inGaps('watchkey')); } catch (e) { if (e.code !== 'permission-denied') throw e; }          // private notes about made-up patients (history): the shared account can't see them, an Admin can
  events.forEach((e) => { const d = days[e.day] = days[e.day] || { day: e.day, scans: 0, actions: 0 }; d[e.kind === 'scan' ? 'scans' : 'actions']++; });
  extra.forEach((e) => { days[e.day] = days[e.day] || { day: e.day, scans: 0, actions: 0 }; });
  const setup = (await D.read(F.query(F.collection(db, 'events'), F.where('day', '==', 'setup')))).sort(order);
  const some = setup.some((e) => (e.pid || e.kind === 'link') && !madeOn(e, real));
  // The duty days are read only when something on them could depend on a practice walk-in or link. days before the first scan of the list cost one read each
  const past = real.filter((d) => d <= today); let duty = [];
  if (some) for (const d of past) duty = duty.concat(await D.read(F.query(F.collection(db, 'events'), F.where('day', '==', d))));
  const make = () => { const e = createEngine(); e.reset(people, settings); return e; };
  const first = make(); setup.forEach((e) => first.apply(plain(e)));
  const ids = [...new Set(setup.filter((e) => e.pid).map((e) => up(e.pid)))], map = ids.length ? first.canon(now, ids) : {}, canon = (id) => map[id] || id;
  let s = split({ setup, duty, real, canon }), note = '';
  // The last look: the real days must be exactly the same without these records
  if (duty.length && s.go.length) {
    const gone = new Set(s.go.map((e) => e.id)), picture = (list) => past.filter((d) => duty.some((e) => e.day === d)).map((d) => { const end = Date.parse(d + 'T23:59:59+08:00'), e = make(); [...list.filter((x) => ms(x.srv) <= end || x.kind !== 'op'), ...duty.filter((x) => x.day === d)].sort(order).forEach((x) => e.apply(plain(x))); return JSON.stringify([e.times(now, d), e.scanResults(now, d)]); }).join();
    if (picture(setup) !== picture(setup.filter((e) => !gone.has(e.id)))) { s = Object.assign(s, { kept: s.kept.concat(s.go), go: [] }); note = 'Practice walk-ins and Spare ID links stay, because taking them away would change a duty day.'; }
  }
  const n = (l, k) => l.filter((e) => e.kind === k).length, started = duty.length > 0 || past.some((d) => listDays(people).includes(d));
  return { real, days: Object.values(days).sort((a, b) => (a.day < b.day ? -1 : 1)), events, extra, patients: !!patients, go: s.go, layout: started ? [] : s.layout, started, note,
    counts: { records: events.length + s.go.length, walkins: n(s.go, 'walkin'), links: n(s.go, 'link'), keptWalkins: n(s.kept, 'walkin'), keptLinks: n(s.kept, 'link'), layout: started ? 0 : s.layout.length, patients: ill }, needsDuty: some && past.length > 0 };
}
const today0 = (plan) => dayOf(Date.now()) < plan.real[0];
const plain = (e) => { const x = Object.assign({}, e, { srv: ms(e.srv) }); delete x.ref; return x; };

/** Deletes what the plan names. If it stops halfway, make a new plan and press again: it goes on. Gives the number of records removed. */
export async function runPlan(D, plan, withLayout, onProgress) {
  const { F, db } = D, tell = onProgress || (() => {}), list = plan.events.concat(plan.go, withLayout ? plan.layout : [], plan.extra); let done = 0;
  const wrong = plan.events.concat(plan.extra).find((e) => !DATE.test(e.day) || plan.real.includes(e.day)); if (wrong) throw stop('A record of a duty day was about to be cleared, so nothing was cleared.');
  try {
    for (let i = 0; i < list.length; i += 400) { const b = F.writeBatch(db), part = list.slice(i, i + 400); part.forEach((e) => b.delete(e.ref)); await D.save(b, part.length); done += part.length; tell(done, list.length); }
    if (plan.patients && today0(plan)) { const l = await D.read(F.query(F.collection(db, 'patientcount'))); if (l.length) { const b = F.writeBatch(db); l.forEach((e) => b.delete(e.ref)); await D.save(b, l.length); } }      // before the first duty day: the real patients start at number 1
    const ids = plan.go.filter((e) => e.kind === 'walkin').map((e) => e.pid);
    if (ids.length) { const b = F.writeBatch(db); b.set(F.doc(db, 'health', 'walkins'), { people: Object.fromEntries(ids.map((id) => [id, F.deleteField()])), at: F.serverTimestamp() }, { merge: true }); await D.save(b, 1); }
    if (plan.days.length) { const b = F.writeBatch(db); plan.days.forEach((d) => b.delete(F.doc(db, 'days', d.day))); await D.save(b, plan.days.length); }      // the saved pictures, made again when needed
  } finally { if (done) { const b = F.writeBatch(db); b.set(F.doc(db, 'settings', 'main'), { epoch: Date.now() }, { merge: true }); await D.save(b, 1); } }        // every device starts again
  return plan.events.length + plan.go.length + (withLayout ? plan.layout.length : 0);                 // notes and module records are not counted, as in the plan
}
