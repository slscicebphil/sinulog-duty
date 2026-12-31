/*
 * final.js: Finalize IDs. Pure functions: no Firebase, no internet, nothing is saved here.
 *
 *  roll(tabs)                 everyone in the tracker's Clean Roster, with the ID they have now
 *  match(names, people)       each name of the final list with its person: same, ask (almost the same, or two people with one name), or none
 *  number(chosen, opt)        gives the IDs: everyone again in alphabetical order, or only the new ones after the last number
 *  apply(tabs, final)         puts the final IDs into the tracker's tabs, each time the people are loaded again
 *  flagText(flag)             the words on a person's card
 *
 * RULES (decided 31 Dec 2026): everyone on the final list gets an ID, also when they are not in the spreadsheet or not cleared; those are flagged, and the
 * flag stays on their card. Everyone is numbered again only before the first duty day. After that only new numbers are added, and a number that is not
 * used any more is not given to somebody else in the same year.
 */
const text = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim()), low = (v) => text(v).toLowerCase();
const plain = (v) => low(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ñ/g, 'n').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const SUFFIX = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);
const parts = (name) => { const w = plain(name).split(' ').filter(Boolean).map((x) => (x === 'ma' ? 'maria' : x)); return { full: w.filter((x) => x.length > 1 && !SUFFIX.has(x)).sort(), init: w.filter((x) => x.length === 1).sort(), suf: w.filter((x) => SUFFIX.has(x)).join() }; };
const far = (a, b) => { if (Math.abs(a.length - b.length) > 3) return 9; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[b.length]; };

/** A tab as objects by its headers. */
const rows = (grid) => { const h = (grid[0] || []).map(text); return grid.slice(1).map((r) => { const o = {}; h.forEach((k, i) => { if (k) o[k] = r[i] === undefined || r[i] === null ? '' : r[i]; }); return o; }); };
const idOf = (v) => text(v).replace(/^'/, '').toUpperCase(), OWN = /^@(\d{4})-SLV(D?)(\d{3,})$/;
export function roll(tabs) {
  const ids = rows(tabs.ids), clean = rows(tabs.clean), byKey = {}, used = {};
  ids.forEach((r) => { const id = idOf(r.ID); if (OWN.test(id)) { if (low(r.Email)) byKey[low(r.Email)] = id; used[id] = r; } });
  const people = [], seen = {};
  clean.forEach((r) => {
    const key = low(r.Email); if (!key || seen[key] || /^#/.test(key)) return; seen[key] = true; const family = text(r['Family Name']), first = text(r['First Name']), id = idOf(r['Volunteer ID']);
    const name = text(r['Display Name']) || (family ? family + ', ' + [first, text(r['Middle Initial'])].filter(Boolean).join(' ') : first); if (!name) return;
    people.push({ key, name, family, first, doctor: text(r.Category) === 'Doctor', cat: text(r.Category), cleared: /^cleared/i.test(text(r.Clearance)), reason: text(r['Clearance Reason']), id: OWN.test(id) ? id : byKey[key] || '', email: text(r['Contact Email']) || (/^no email:/.test(key) ? '' : key) });
  });
  // people with an ID and no row in the Clean Roster (an officer, or somebody who was taken off the masterlist)
  const have = new Set(people.map((p) => p.id).filter(Boolean));
  Object.keys(used).filter((id) => !have.has(id)).forEach((id) => { const r = used[id], name = text(r.Name); if (name) people.push({ key: low(r.Email), name, family: name.split(',')[0], first: text(name.split(',')[1]), doctor: /SLVD/.test(id), cat: text(r.Category), cleared: false, reason: 'Not in the Clean Roster', id, email: '', noRow: true }); });
  return people;
}

/** How alike: 0 = the same, 1 = almost, 9 = another person. */
export function alike(a, b) {
  const x = parts(a), y = parts(b); if (!x.full.length || !y.full.length) return 9;
  const init = !x.init.length || !y.init.length || x.init.join() === y.init.join(), suf = x.suf === y.suf;
  if (x.full.join(' ') === y.full.join(' ')) return init && suf ? 0 : 1;
  const [s, l] = x.full.length <= y.full.length ? [x.full, y.full] : [y.full, x.full], left = l.slice(); let bad = 0;
  if (s.length < 2) return 9;
  for (const w of s) { let best = 9, at = -1; left.forEach((v, i) => { const d = far(w, v); if (d < best) { best = d; at = i; } }); if (best > (w.length > 5 ? 2 : w.length > 3 ? 1 : 0)) return 9; bad += best; left.splice(at, 1); }
  return bad <= 3 && left.length <= 2 ? 1 : 9;
}
/** Only the family name is the same, and the first names begin alike: worth a question. */
const kinOf = (name, p) => { const x = plain(name).split(' '), f = plain(p.family || p.name.split(',')[0]), g = plain(p.first || p.name.split(',')[1] || ''); if (!f || !(' ' + x.join(' ') + ' ').includes(' ' + f + ' ')) return false; const rest = (' ' + x.join(' ') + ' ').replace(' ' + f + ' ', ' ').trim().split(' '); return rest.some((w) => w.length > 2 && g.split(' ').some((v) => v.length > 2 && v.slice(0, 3) === w.slice(0, 3))); };
/** names = what the file holds. Gives [{ name, state: 'same' | 'ask' | 'none', who, maybe: [people] }] and twice = names that are on the list more than once. */
export function match(names, people) {
  const out = [], twice = [], seen = {};
  names.map(text).filter(Boolean).forEach((name) => { const k = plain(name).split(' ').sort().join(' '); if (seen[k]) { twice.push(name); return; } seen[k] = true;
    const same = people.filter((p) => alike(name, p.name) === 0), near = same.length ? [] : people.filter((p) => alike(name, p.name) === 1), kin = same.length || near.length ? [] : people.filter((p) => kinOf(name, p));
    out.push(same.length === 1 ? { name, state: 'same', who: same[0], maybe: same } : same.length || near.length || kin.length ? { name, state: 'ask', who: null, why: same.length ? 'two' : near.length ? 'almost' : 'family', maybe: (same.length ? same : near.length ? near : kin).slice(0, 5) } : { name, state: 'none', who: null, maybe: [] }); });
  // two lines of the list for one person: the exact one wins, the other is asked
  const by = new Map(); out.filter((x) => x.who).forEach((x) => { if (by.has(x.who)) { x.state = 'ask'; x.why = 'taken'; x.maybe = [x.who]; x.who = null; } else by.set(x.who, x); });
  return { list: out, twice };
}

const pad = (n) => String(n).padStart(3, '0'), sortName = (p) => plain((p.family || p.name.split(',')[0]) + ' ' + (p.first || p.name.split(',')[1] || ''));
/**
 * chosen = [{ name, key, cat, doctor, id (now, or ''), cleared, reason, email, how }], how = 'list', 'nosheet' or 'keep' (has an ID, is not on the list, and stays).
 * opt = { year, again (true: everyone again in alphabetical order), last: { V, D } the highest numbers ever used this year, flags (of now), by, at }.
 */
export function number(chosen, opt) {
  const list = chosen.slice().sort((a, b) => (sortName(a) < sortName(b) ? -1 : sortName(a) > sortName(b) ? 1 : 0)), id = (d, n) => '@' + opt.year + '-SLV' + (d ? 'D' : '') + pad(n), n = { V: 0, D: 0 }, top = { V: (opt.last && opt.last.V) || 0, D: (opt.last && opt.last.D) || 0 }, was = opt.flags || {};
  if (!opt.again) list.forEach((p) => { const m = OWN.exec(p.id || ''); if (m) { const k = m[2] ? 'D' : 'V'; top[k] = Math.max(top[k], +m[3]); } });
  const out = list.map((p) => { const k = p.doctor ? 'D' : 'V'; let v; if (opt.again) v = id(p.doctor, ++n[k]); else v = p.id || id(p.doctor, ++top[k]);
    const old = was[p.id], why = p.how === 'nosheet' ? 'nosheet' : p.how === 'keep' ? 'notlist' : !p.cleared ? 'notcleared' : '';
    // a flag is never erased. When the reason is solved, it gets the day it was completed
    const flag = old ? Object.assign({}, old, !why && !old.done ? { done: opt.at } : {}) : why ? { why, name: p.typed || p.name, at: opt.at, by: opt.by } : null;
    return { id: v, was: p.id || '', name: p.name, key: p.key || '', cat: p.cat || (p.doctor ? 'Doctor' : 'Others'), type: p.doctor ? 'Doctor' : 'Volunteer', flag, email: !!p.email }; });
  const last = { V: opt.again ? n.V : top.V, D: opt.again ? n.D : top.D };
  return { rows: out.sort((a, b) => (a.id < b.id ? -1 : 1)), last };
}
/** What changes: for the preview. */
export function changes(rowsNow, before) {
  const had = new Map(before.filter((p) => p.id).map((p) => [p.id, p])), stay = new Set(rowsNow.map((r) => r.was).filter(Boolean));
  return { fresh: rowsNow.filter((r) => !r.was), other: rowsNow.filter((r) => r.was && r.was !== r.id), same: rowsNow.filter((r) => r.was === r.id), gone: [...had.values()].filter((p) => !stay.has(p.id)), flagged: rowsNow.filter((r) => r.flag && !r.flag.done) };
}

/** The tracker's tabs with the final IDs in them. final = { rows: [{ id, name, key, cat, type }] }. The Spare IDs stay as the tracker has them. */
export function apply(tabs, final) {
  const ih = (tabs.ids[0] || []).map(text), ch = (tabs.clean[0] || []).map(text), at = (h, k) => h.indexOf(k), byKey = {}, ids = [tabs.ids[0]];
  final.rows.forEach((r) => { if (r.key) byKey[r.key] = r; });
  const key = at(ch, 'Email'), vid = at(ch, 'Volunteer ID'), disp = at(ch, 'Display Name'), clean = tabs.clean.map((r, i) => { if (!i) return r; const x = r.slice(), f = byKey[low(r[key])]; x[vid] = f ? f.id : ''; if (f && disp >= 0 && text(r[disp])) f.show = text(r[disp]); return x; });
  final.rows.forEach((r) => { const x = ih.map(() => ''); x[at(ih, 'ID')] = r.id; x[at(ih, 'Name')] = r.show || r.name; x[at(ih, 'Email')] = r.key; x[at(ih, 'Category')] = r.cat; x[at(ih, 'Type')] = r.type; ids.push(x); });
  tabs.ids.slice(1).forEach((r) => { if (!OWN.test(idOf(r[at(ih, 'ID')]))) ids.push(r); });
  return Object.assign({}, tabs, { ids, clean });
}

const WHY = { nosheet: 'Not in the spreadsheet', notcleared: 'Was not cleared', notlist: 'Not on the final list' };
const day = (t) => new Date(t + 28800000).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
/** The words on the card. The flag always stays; it only gets longer. */
export const flagText = (f) => (!f ? '' : (f.done ? 'Completed on ' + day(f.done) + '. Found as: ' : 'Flagged: ') + (WHY[f.why] || f.why) + ' (' + day(f.at) + ')' + (f.ack ? ', seen by ' + f.ack.name + ' on ' + day(f.ack.at) : ''));

/** 'Gabriente, F. J. S.' for the labels; people who would look the same get the first letters of their first name. */
export function shortNames(names) {
  const SUF = new Set(['jr', 'sr', 'ii', 'iii', 'iv']), short = (n) => { if (!n.includes(',')) return n; const i = n.indexOf(','), last = n.slice(0, i).trim(), out = [], suf = []; n.slice(i + 1).replace(/,/g, ' ').split(/\s+/).filter(Boolean).forEach((w) => { if (SUF.has(w.replace(/\./g, '').toLowerCase())) { suf.push(w); return; } const c = w.replace(/^[^\p{L}\p{N}]+/u, ''); if (c) out.push(c[0].toUpperCase() + '.'); }); return last + ', ' + out.concat(suf).join(' '); };
  const s = names.map(short);
  for (let k = 3; k <= 12; k++) { const n = {}; s.forEach((x) => { n[x.toLowerCase()] = (n[x.toLowerCase()] || 0) + 1; }); const bad = s.map((x, i) => i).filter((i) => n[s[i].toLowerCase()] > 1 && names[i].includes(',')); if (!bad.length) break;
    bad.forEach((i) => { const j = names[i].indexOf(','), last = names[i].slice(0, j).trim(), f = names[i].slice(j + 1).trim().split(/\s+/), rest = short(last + ', ' + f.slice(1).join(' ')).split(', ').slice(1).join(', '); s[i] = last + ', ' + f[0].slice(0, k) + '.' + (rest ? ' ' + rest : ''); }); }
  return s;
}
