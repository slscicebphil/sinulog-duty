/*
 * final.js: Finalize IDs. Pure functions: no Firebase, no internet, nothing is saved here.
 *
 *  roll(tabs)                 everyone in the tracker's Clean Roster, with the ID they have now
 *  match(names, people)       each line of the final list with its person: same, ask (whatever is not clear), or none. No line is ever left out
 *  settle(list, pick)         the answers: who is on the list, who is new, and what still doesn't fit (one person on two lines)
 *  asNew(name, doctor)        a person who is not in the tracker, from the name on the list
 *  number(chosen, opt)        gives the IDs: everyone again in alphabetical order, or only the new ones after the last number
 *  apply(tabs, final)         puts the final IDs into the tracker's tabs, each time the people are loaded again
 *  flagText(flag)             the words on a person's card
 *
 * RULES (decided 31 Dec 2026): everyone on the final list gets an ID, also when they are not in the spreadsheet or not cleared; those are flagged, and the
 * flag stays on their card. Everyone is numbered again only before the first duty day. After that only new numbers are added, and a number that is not
 * used any more is not given to somebody else in the same year.
 */
const text = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim()), low = (v) => text(v).toLowerCase();
const plain = (v) => low(v).normalize('NFD').replace(/[\u0300-\u036f'’‘`´\ufffd]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const SUFFIX = new Set(['jr', 'sr', 'ii', 'iii', 'iv']), SAME = { ma: 'maria', sta: 'santa', sto: 'santo' }, PARTICLE = new Set(['de', 'del', 'dela', 'delos', 'delas', 'la', 'las', 'los', 'san', 'santa', 'santo', 'sta', 'sto', 'von', 'van', 'da', 'di']), isSuf = (w) => SUFFIX.has(plain(w));
/** A name in pieces, however it is written. f and g = the letters of the family name and of the first names without spaces, so 'De la Cruz' = 'Dela Cruz'. */
const kept = new Map(), parts = (name) => { let r = kept.get(name); if (r) return r;
  const i = String(name).indexOf(','), say = (t) => plain(t).split(' ').filter(Boolean).map((x) => SAME[x] || x), long = (w) => w.filter((x) => x.length > 1 && !SUFFIX.has(x)), a = say(i < 0 ? name : name.slice(0, i)), b = i < 0 ? [] : say(name.slice(i + 1)), w = a.concat(b), comma = i >= 0 && b.some((x) => !SUFFIX.has(x)) && long(a).length > 0;
  r = { full: long(w).sort(), init: w.filter((x) => x.length === 1).sort(), suf: w.filter((x) => SUFFIX.has(x)).join(), comma, f: comma ? long(a).join('') : '', g: comma ? long(b).join('') : '', given: comma ? b : [], words: w.filter((x) => !SUFFIX.has(x)) };
  r.forms = comma ? [r.f + r.g, r.g + r.f] : [long(w).join('')]; if (kept.size > 20000) kept.clear(); kept.set(name, r); return r; };
/** The same letters, spaces and initials aside. */
const letters = (x, y) => (x.comma && y.comma ? x.f === y.f && x.g === y.g : x.forms.some((a) => y.forms.includes(a)));
// which letters a word has: two words with more than 3 letters of their own are never close, so most pairs need no counting
const seenBits = new Map(), bits = (w) => { let b = seenBits.get(w); if (b === undefined) { b = 0; for (const c of w) b |= 1 << (c.charCodeAt(0) % 31); if (seenBits.size > 50000) seenBits.clear(); seenBits.set(w, b); } return b; }, many = (n) => { let k = 0; while (n) { n &= n - 1; k++; } return k; };
/** The number of letters that differ, up to 3; more than that is 9. */
const far = (a, b) => { if (Math.abs(a.length - b.length) > 3) return 9; if (a === b) return 0; const x = bits(a), y = bits(b); if (many(x & ~y) > 3 || many(y & ~x) > 3) return 9; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (Math.min(...q) > 3) return 9; p = q; } return p[b.length]; };

/** A tab as objects by its headers. */
const rows = (grid) => { const h = (grid[0] || []).map(text); return grid.slice(1).map((r) => { const o = {}; h.forEach((k, i) => { if (k) o[k] = r[i] === undefined || r[i] === null ? '' : r[i]; }); return o; }); };
const idOf = (v) => text(v).replace(/^'/, '').toUpperCase(), OWN = /^@(\d{4})-SLV(D?)(\d{3,})$/;
const mailOf = (v) => (/^#/.test(low(v)) ? '' : low(v));
/** One key for each row of the Clean Roster: the email. Rows without one, or with one that a family shares, get their name behind it. */
function keysOf(clean) {
  const n = {}, had = {}; clean.forEach((r) => { const m = mailOf(r.Email); if (m && nameOf(r)) n[m] = (n[m] || 0) + 1; });
  return clean.map((r) => { const m = mailOf(r.Email), name = nameOf(r); if (!name) return ''; let k = m && n[m] === 1 ? m : m + '|' + plain(name); had[k] = (had[k] || 0) + 1; if (had[k] > 1) k += '|' + had[k]; return k; });
}
const nameOf = (r) => { const family = text(r['Family Name']), first = text(r['First Name']), t = text(r['Display Name']) || (family ? family + ', ' + [first, text(r['Middle Initial']), text(r.Suffix)].filter(Boolean).join(' ') : first); return /^#/.test(t) ? '' : t; };
export function roll(tabs) {
  const ids = rows(tabs.ids), clean = rows(tabs.clean), keys = keysOf(clean), byMail = {}, used = {}, taken = new Set(), mails = {};
  ids.forEach((r) => { const id = idOf(r.ID), m = mailOf(r.Email); if (OWN.test(id)) { used[id] = r; if (m) (byMail[m] = byMail[m] || []).push(id); } });
  const people = [];
  clean.forEach((r, i) => {
    const key = keys[i], name = nameOf(r), m = mailOf(r.Email); if (!name) return; let id = idOf(r['Volunteer ID']); if (!OWN.test(id) || taken.has(id)) id = ''; if (id) taken.add(id); if (m) mails[m] = (mails[m] || 0) + 1;
    people.push({ key, name, family: text(r['Family Name']), first: text(r['First Name']), doctor: text(r.Category) === 'Doctor', cat: text(r.Category), cleared: /^cleared/i.test(text(r.Clearance)), reason: text(r['Clearance Reason']), id, email: text(r['Contact Email']) || (/^no email:/.test(m) ? '' : m), m });
  });
  // no ID in the row: found by the email. When a family shares it, only by the name too. An ID never goes to two people
  people.forEach((p) => { if (!p.id && p.m) { const l = (byMail[p.m] || []).filter((id) => !taken.has(id)), fit = l.filter((id) => alike(text(used[id].Name), p.name) === 0), id = mails[p.m] === 1 && l.length === 1 ? l[0] : fit.length === 1 ? fit[0] : ''; if (id) { p.id = id; taken.add(id); } } delete p.m; });
  // people with an ID and no row in the Clean Roster (an officer, or somebody who was taken off the masterlist)
  const have = new Set(people.map((p) => p.key));
  Object.keys(used).filter((id) => !taken.has(id)).forEach((id) => { const r = used[id], name = text(r.Name) || 'No name', key = mailOf(r.Email); people.push({ key: have.has(key) || mails[key] ? '' : key, name, family: name.split(',')[0], first: text(name.split(',')[1]), doctor: /SLVD/.test(id), cat: text(r.Category), cleared: false, reason: 'Not in the Clean Roster', id, email: '', noRow: true }); });
  return people;
}

/** How alike: 0 = the same, 1 = almost, 9 = another person. */
export function alike(a, b) {
  const x = parts(a), y = parts(b); if (!x.full.length || !y.full.length) return 9;
  if (letters(x, y)) return (!x.init.length || !y.init.length || x.init.join() === y.init.join()) && x.suf === y.suf ? 0 : 1;
  if (x.full.join(' ') === y.full.join(' ')) return 1;
  for (const v of x.forms) for (const w of y.forms) { const n = Math.min(v.length, w.length); if (far(v, w) <= (n < 6 ? 1 : n < 12 ? 2 : 3)) return 1; }
  const [s, l] = x.full.length <= y.full.length ? [x.full, y.full] : [y.full, x.full], left = l.slice(); let bad = 0;
  if (s.length < 2) return 9;
  for (const w of s) { let best = 9, at = -1; left.forEach((v, i) => { const d = far(w, v); if (d < best) { best = d; at = i; } }); if (best > (w.length > 5 ? 2 : w.length > 3 ? 1 : 0)) return 9; bad += best; left.splice(at, 1); }
  return bad <= 3 && left.length <= 2 ? 1 : 9;
}
/** Written the same, with the same initials and suffix. */
const exact = (a, b) => { const x = parts(a), y = parts(b); return x.full.length > 0 && letters(x, y) && x.init.join() === y.init.join() && x.suf === y.suf; };
/** The list leaves out an initial or a suffix that this person has. */
const could = (a, b) => { const x = parts(a), y = parts(b); return letters(x, y) && ((!x.init.length && y.init.length > 0) || (!x.suf && !!y.suf)); };
const family = (x, y) => (x.comma ? x.f === y.f : x.forms[0].startsWith(y.f) || x.forms[0].endsWith(y.f));
/** The family name is the same, and the first names begin alike, or are only an initial: worth a question. */
const kinOf = (name, p) => { const x = parts(name), y = parts(p.name); if (!y.comma || !family(x, y)) return false; const fam = plain(p.name.slice(0, p.name.indexOf(','))).split(' '), g = x.comma ? x.given : x.words.filter((w) => !fam.includes(w)), bare = (l) => !l.some((w) => w.length > 1 && !SUFFIX.has(w));
  return g.some((w) => y.given.some((v) => (w.length > 2 && v.length > 2 ? w.slice(0, 3) === v.slice(0, 3) : (bare(g) || bare(y.given)) && w[0] === v[0]))); };
/**
 * names = what the file holds. Gives { list: [{ name, state: 'same' | 'ask' | 'none', who, why, maybe: [people], near: [lines] }], twice }.
 * Every line is in the list, also a name that is there twice. near = other lines of the list with nearly this name. twice = names written more than once (they are asked).
 */
export function match(names, people) {
  const out = names.map(text).filter(Boolean).map((name) => {
    const ex = people.filter((p) => exact(name, p.name)), how = people.map((p) => [alike(name, p.name), p]), lo = how.filter((h) => h[0] === 0).map((h) => h[1]), ne = how.filter((h) => h[0] === 1).map((h) => h[1]), all = [...new Set([...ex, ...lo, ...ne])], one = ex.length === 1 && !all.some((p) => p !== ex[0] && could(name, p.name)) ? ex[0] : !ex.length && lo.length === 1 && !ne.length ? lo[0] : null;
    if (one) return { name, state: 'same', who: one, maybe: [one], near: [] };
    if (all.length) return { name, state: 'ask', who: null, why: ex.length > 1 || lo.length > 1 ? 'two' : lo.length ? 'close' : 'almost', maybe: all.slice(0, Math.max(6, ex.length + lo.length)), near: [] };
    const kin = people.filter((p) => kinOf(name, p)); return kin.length ? { name, state: 'ask', who: null, why: 'family', maybe: kin.slice(0, 8), near: [] } : { name, state: 'none', who: null, maybe: [], near: [] }; });
  // two lines of the list for one person: the exact one wins, the other is asked
  const by = new Map(); out.filter((x) => x.who).forEach((x) => { const y = by.get(x.who); if (!y) { by.set(x.who, x); return; } const [win, ask] = !exact(y.name, x.who.name) && exact(x.name, x.who.name) ? [x, y] : [y, x]; by.set(x.who, win); ask.state = 'ask'; ask.why = 'taken'; ask.maybe = [ask.who]; ask.who = null; });
  // the same for people who are not in the tracker: nearly one name on two lines
  out.forEach((x, i) => { if (x.state === 'same') return; x.near = out.filter((y, j) => j !== i && alike(x.name, y.name) < 9); if (x.state === 'none' && x.near.some((y) => y.state !== 'none' || out.indexOf(y) < i)) { x.state = 'ask'; x.why = 'again'; } });
  const seen = {}, twice = out.filter((x) => { const k = plain(x.name), t = seen[k]; seen[k] = true; return t; }).map((x) => x.name);
  return { list: out, twice };
}
/**
 * pick = Map of line -> a person, 'none' (a new person) or { same: line } (the same person as on that line, written twice).
 * Gives { on: Map of person -> name on the list, fresh: lines of new people, open: lines without an answer, bad: Map of line -> { why, other } }. Nothing may be saved while open or bad has something.
 */
export function settle(list, pick) {
  const lines = new Map(), on = new Map(), fresh = [], open = [], bad = new Map();
  list.forEach((x) => { const p = pick.get(x); if (!p) open.push(x); else if (p === 'none') fresh.push(x); else if (p.same) { let y = p.same, n = 0; while (pick.get(y) && pick.get(y).same && n++ < list.length) y = pick.get(y).same; if (y === x || n > list.length || !list.includes(y)) bad.set(x, { why: 'loop', other: p.same }); } else { on.set(p, on.get(p) || x.name); lines.set(p, (lines.get(p) || []).concat(x)); } });
  lines.forEach((l) => { if (l.length > 1) l.forEach((x) => bad.set(x, { why: 'both', other: l.find((y) => y !== x) })); });
  return { on, fresh, open, bad };
}
/** 'Bo Lim Jr.' or 'Lim Jr., Bo' -> family name Lim, first name Bo, suffix at the end. A suffix is never a family name. */
export function asNew(name, doctor) {
  const t = text(name), cut = t.split(',').map((x) => x.trim()).filter(Boolean), take = [], bare = (s) => s.split(' ').filter((w) => (isSuf(w) ? (take.push(w), false) : true)).join(' ');
  let fam, first; const c = cut.map(bare).filter(Boolean); if (c.length > 1) { fam = c[0]; first = c.slice(1).join(' '); } else { const w = (c[0] || t).split(' '); let i = w.length - 1; if (w.length > 2 && plain(w[i]).length === 1) { i = 0; while (i < w.length - 2 && PARTICLE.has(plain(w[i]))) i++; fam = w.slice(0, i + 1).join(' '); first = w.slice(i + 1).join(' '); } else { while (i > 1 && PARTICLE.has(plain(w[i - 1]))) i--; fam = w.slice(i).join(' '); first = w.slice(0, i).join(' '); } }
  first = [first, ...take].filter(Boolean).join(' '); return { name: fam + (first ? ', ' + first : ''), typed: t, family: fam, first, key: '', cat: doctor ? 'Doctor' : 'Others', doctor: !!doctor, id: '', cleared: false, email: '', how: 'nosheet' };
}

const pad = (n) => String(n).padStart(3, '0'), RANK = ['', 'sr', 'jr', 'ii', 'iii', 'iv'];
/** The order of the numbers: family name, first name, initial, suffix, and for real namesakes the ID or key they had. Never the order of the list. */
const sortName = (p) => { const w = (t) => plain(t).split(' ').filter(Boolean), i = p.name.indexOf(','), long = (l) => l.filter((x) => x.length > 1 && !SUFFIX.has(x)).join(' '), a = w(p.family || (i < 0 ? p.name : p.name.slice(0, i))), b = w(p.first || (i < 0 ? '' : p.name.slice(i + 1))), q = parts(p.name); return [long(a) || a.join(' '), long(b), q.init.join(' '), String(Math.max(0, RANK.indexOf(q.suf))), p.id || '', p.key || '', p.name, p.typed || '']; };
/**
 * chosen = [{ name, key, cat, doctor, id (now, or ''), cleared, reason, email, how }], how = 'list', 'nosheet' or 'keep' (has an ID, is not on the list, and stays).
 * opt = { year, again (true: everyone again in alphabetical order), last: { V, D } the highest numbers ever used this year, flags (of now), by, at }.
 */
export function number(chosen, opt) {
  const twice = new Set(); chosen.forEach((p) => [p.id, p.key && 'key ' + p.key].filter(Boolean).forEach((k) => { if (twice.has(k)) throw new Error('This person is there twice, so nothing was changed: ' + p.name); twice.add(k); }));
  const order = new Map(chosen.map((p) => [p, sortName(p)])), list = chosen.slice().sort((a, b) => { const x = order.get(a), y = order.get(b), i = x.findIndex((v, k) => v !== y[k]); return i < 0 ? 0 : x[i] < y[i] ? -1 : 1; }), id = (d, n) => '@' + opt.year + '-SLV' + (d ? 'D' : '') + pad(n), n = { V: 0, D: 0 }, top = { V: (opt.last && opt.last.V) || 0, D: (opt.last && opt.last.D) || 0 }, was = opt.flags || {};
  if (!opt.again) list.forEach((p) => { const m = OWN.exec(p.id || ''); if (m && m[1] === String(opt.year)) { const k = m[2] ? 'D' : 'V'; top[k] = Math.max(top[k], +m[3]); } });
  const out = list.map((p) => { const k = p.doctor ? 'D' : 'V'; let v; if (opt.again) v = id(p.doctor, ++n[k]); else v = (p.id || '').startsWith('@' + opt.year + '-') ? p.id : id(p.doctor, ++top[k]);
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
  const ih = (tabs.ids[0] || []).map(text), ch = (tabs.clean[0] || []).map(text), at = (h, k) => h.indexOf(k), byKey = {}, byMail = {}, ids = [tabs.ids[0]], cr = rows(tabs.clean), keys = keysOf(cr), known = new Set(keys), n = {}, mail = (k) => String(k || '').split('|')[0];
  final.rows.forEach((r) => { if (r.key) byKey[r.key] = r; if (mail(r.key)) (byMail[mail(r.key)] = byMail[mail(r.key)] || []).push(r); }); cr.forEach((r) => { const m = mailOf(r.Email); if (m) n[m] = (n[m] || 0) + 1; });
  // the email became shared, or is not shared any more, since the IDs were made: then the name decides
  const find = (i) => { const f = keys[i] && byKey[keys[i]], m = mailOf(cr[i].Email); if (f || !m || !keys[i]) return f; const l = (byMail[m] || []).filter((r) => !known.has(r.key)), fit = l.filter((r) => alike(r.name, nameOf(cr[i])) === 0); return fit.length === 1 && cr.filter((r) => mailOf(r.Email) === m && alike(fit[0].name, nameOf(r)) === 0).length === 1 ? fit[0] : null; };
  const vid = at(ch, 'Volunteer ID'), disp = at(ch, 'Display Name'), clean = tabs.clean.map((r, i) => { if (!i) return r; const x = r.slice(), f = find(i - 1); x[vid] = f ? f.id : ''; if (f && disp >= 0 && text(r[disp])) f.show = text(r[disp]); return x; });
  final.rows.forEach((r) => { const x = ih.map(() => ''); x[at(ih, 'ID')] = r.id; x[at(ih, 'Name')] = r.show || r.name; x[at(ih, 'Email')] = mail(r.key); x[at(ih, 'Category')] = r.cat; x[at(ih, 'Type')] = r.type; ids.push(x); });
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
