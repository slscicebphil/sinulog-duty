/*
 * book.js: works out Logistics from its records. Pure functions: no Firebase, no page. Part of the Logistics module (lib/logistics.js).
 *
 * Every action is one record that is never changed; what is where, what was used and what is missing is always worked out from all of them.
 *   { id, srv (Google's time), by, kind, d }
 *   set    { what: 'way' | 'item' | 'box' | 'kit' | 'piece', key, v: {only what changed} }      the lists the officers make; it starts blank
 *   move   { from, to, lines: [{ i: item, n }], pieces: [piece], who, note }           from or to: a place, or 'new', 'used', 'gone', 'lost'
 *   count  { at: place, lines: [{ i, n, why }], pieces: [those that are there], note } what was really found; the difference is worked out. why: only in the stockpile, when there
 *                                                                                      is less than expected (WHY below). A record without it means what it always meant
 *   go     { kit, to: 'BASE' | station, who, note }                                    a whole kit goes out or comes back
 *   state  { piece, state, note }                                                      Good, Damaged...
 *   undo   { of: record }
 * A place: 'box:<key>' (a container of the stockpile), 'stock' (in the stockpile, not put away in a container yet), 'kit:<key>', 'at:<station>' (loose things at a station).
 * On the screen a 'way' is a Category. A container (box) may also have rack, shelf and bin: kept for a real warehouse later, not shown yet.
 * Records saved together have the same id but for the last two digits (Labc-00, Labc-01): the History shows them as one, and Undo takes them back together.
 *
 * How a thing leaves (way.after) decides what a missing one means after a count:
 *   'gone' (expendable) and 'slow' (consumable): it was USED.    'back' (the same one returns) and 'swap' (rotable): it is MISSING.
 *
 * What was used from a kit belongs to the day the kit LAST WENT OUT, not to the day it was counted (s.trips, kitsOf). Not counted means: not known, never zero.
 */
/** Why the stockpile has less than expected. Only 'used' goes into the supplies used. */
export const WHY = { used: 'Used', fixed: 'Count adjustment', lost: 'Lost' };
export const AFTER = { slow: 'Used little by little until it is empty', gone: 'Used once, then it is gone', back: 'Comes back. A broken one can be replaced', swap: 'One goes out, another one comes in for it' };
/** The three categories to start with, chosen by the group on 29 December 2026. More can be added on the screen. */
export const USUAL = [['Consumables', 'slow'], ['Expendables', 'gone'], ['Tools/Equipment', 'back']];
/** Things that must come back: they need a picture, and can have a code each. */
export const isTool = (w) => !!w && (w.after === 'back' || w.after === 'swap');
export const STATES = ['Good', 'Damaged', 'Incomplete', 'Being repaired or cleaned'];
export const KINDS = ['set', 'move', 'count', 'go', 'state', 'undo'], WHAT = ['way', 'item', 'box', 'kit', 'piece'];
const OUT = ['used', 'gone', 'lost'], day = (t) => new Date(t + 28800000).toISOString().slice(0, 10), whole = (n) => Number.isInteger(n) && n >= 0 && n <= 100000;
export const isPlace = (p) => /^(stock|(?:kit|box):[A-Za-z0-9_-]{1,40}|at:[A-Z0-9]{1,12})$/.test(String(p));

/** All records -> the state now. */
export function workOut(records) {
  const s = { way: {}, item: {}, box: {}, kit: {}, piece: {}, has: { stock: {} }, log: [], days: {}, trips: [], undone: new Set() }, list = records.slice().sort((a, b) => a.srv - b.srv || (a.id < b.id ? -1 : 1));
  list.forEach((r) => { if (r.kind === 'undo' && r.d && r.d.of) s.undone.add(r.d.of); });
  const bag = (p) => (s.has[p] = s.has[p] || {}), put = (p, i, n) => { const b = bag(p); b[i] = (b[i] || 0) + n; }, note = (r, k, i, n, D = day(r.srv)) => { const d = (s.days[D] = s.days[D] || { used: {}, missing: {}, found: {}, gone: {}, lost: {}, came: {}, fixed: {} }); d[k][i] = (d[k][i] || 0) + n; };
  const usedUp = (i) => { const w = s.way[(s.item[i] || {}).way]; return !w || w.after === 'gone' || w.after === 'slow'; };
  for (const r of list) {
    const d = r.d || {}, e = { id: r.id, kind: r.kind, t: r.srv, by: r.by, d, undone: s.undone.has(r.id), diff: [] };
    s.log.push(e); if (e.undone) continue;
    if (r.kind === 'set' && WHAT.includes(d.what) && d.key) { e.fresh = !s[d.what][d.key]; const o = s[d.what][d.key] = Object.assign(s[d.what][d.key] || { key: d.key }, d.v); if (d.what === 'kit' && !o.where) { o.where = 'BASE'; bag('kit:' + d.key); } if (d.what === 'piece' && !o.place) { o.place = isPlace(o.at) ? o.at : 'stock'; o.state = 'Good'; o.since = r.srv; note(r, 'came', o.item, 1); } }
    else if (r.kind === 'move') {
      (d.lines || []).forEach(({ i, n }) => { if (d.from !== 'new') put(d.from, i, -n); if (!OUT.includes(d.to)) put(d.to, i, n); else note(r, d.to, i, n); if (d.from === 'new') note(r, 'came', i, n); });
      (d.pieces || []).forEach((k) => { const p = s.piece[k]; if (!p) return; if (OUT.includes(d.to)) note(r, d.to, p.item, 1); p.place = d.to; p.who = d.who || ''; p.since = r.srv; });
    } else if (r.kind === 'count') {
      const kit = /^kit:/.test(d.at) ? s.kit[d.at.slice(4)] : null, trip = kit && kit.trip, D = trip ? trip.last : day(r.srv); if (D !== day(r.srv)) e.day = D; if (trip && trip.days.length > 1) { e.day = D; e.from = trip.days[0]; }
      if (trip && !trip.done && !trip.need) trip.need = inKit(s, kit);          // what was in it when the counting began
      (d.lines || []).forEach(({ i, n, why }) => { const was = bag(d.at)[i] || 0; if (n !== was) { e.diff.push([i, n - was, '', was, n < was && WHY[why] ? why : '']); note(r, n > was ? 'found' : WHY[why] ? why : usedUp(i) ? 'used' : 'missing', i, Math.abs(n - was), D); } bag(d.at)[i] = n; });
      if (d.pieces) { const here = new Set(d.pieces); Object.values(s.piece).forEach((p) => { if (p.place === d.at && !here.has(p.key)) { p.place = 'missing'; p.lastAt = d.at; p.since = r.srv; e.diff.push([p.item, -1, p.key]); note(r, 'missing', p.item, 1, D); } else if (here.has(p.key) && p.place !== d.at) { p.place = d.at; p.who = ''; p.since = r.srv; e.diff.push([p.item, 1, p.key]); note(r, 'found', p.item, 1, D); } }); }
    } else if (r.kind === 'go') { const k = s.kit[d.kit]; if (k) { const was = k.where; k.where = d.to; k.who = d.to === 'BASE' ? '' : d.who || ''; k.since = r.srv; k.counted = false; k.part = null; if (d.to !== 'BASE') { let t = k.trip; if (!t || t.done) { t = k.trip = { kit: d.kit, days: [], done: false, skipped: 0 }; s.trips.push(t); } else if (was === 'BASE') t.skipped++; t.last = day(r.srv); if (!t.days.includes(t.last)) t.days.push(t.last); t.need = null; t.seen = new Set(); } } }
    else if (r.kind === 'state') { const p = s.piece[d.piece]; if (p) { p.state = d.state; p.stateNote = d.note || ''; } }
    if (r.kind === 'count' && /^kit:/.test(d.at) && s.kit[d.at.slice(4)]) {
      const k = s.kit[d.at.slice(4)], t = k.trip; k.countedAt = r.srv; if (!t || t.done) { k.counted = true; k.part = null; continue; }
      (d.lines || []).forEach((l) => t.seen.add(l.i)); if (d.pieces) [...t.need].filter((i) => (s.item[i] || {}).one).forEach((i) => t.seen.add(i));
      const all = [...t.need].filter((i) => !(s.item[i] || {}).off), got = all.filter((i) => t.seen.has(i)).length; t.done = got === all.length; k.counted = t.done; k.part = t.done ? null : [got, all.length];
    }
  }
  return s;
}
/** What a count of this kit has to say: everything that is in it. Nothing is known to be in it: everything on its list. */
function inKit(s, k) { const p = 'kit:' + k.key, l = contents(s, p).map((x) => x.i); return new Set(l.length ? l : (k.list || []).filter((x) => x.n > 0).map((x) => x.i)); }
/** The kits that went out on a day, for the daily report. null = none.
 *  { out: how many, done: how many of them were counted, not: [[key, name, since]], part: [[key, name, counted items, all items, since]], split: [[name, first day, last day]], gone: [name] }
 *  split: it went out on several days with no count between. The next count settles everything since the last count: one combined figure, once, in the last of those days.
 *  since: the first day of what is not counted. gone: deleted before it was counted. */
export function kitsOf(s, d) {
  const by = new Map(); s.trips.filter((t) => t.days.includes(d)).forEach((t) => { if (!by.has(t.kit)) by.set(t.kit, []); by.get(t.kit).push(t); }); const o = { out: 0, done: 0, not: [], part: [], split: [], gone: [] };
  [...by].map(([k, l]) => [s.kit[k], l]).sort((a, b) => String(a[0].name).localeCompare(String(b[0].name), undefined, { numeric: true })).forEach(([k, l]) => {
    const t = l.find((x) => !x.done), n = k.name || 'A kit'; if (t && k.off) { o.gone.push(n); return; } if (t && !inKit(s, k).size && !t.need) return;          // nothing in it, so nothing to count
    o.out++; if (!t) o.done++; else if (k.part && k.part[0]) o.part.push([k.key, n, ...k.part, t.days[0]]); else o.not.push([k.key, n, t.days[0]]);
    l.forEach((x) => { if (x.days.length > 1) o.split.push([n, x.days[0], x.last]); });
  });
  return o.out || o.gone.length ? o : null;
}
/** Not counted since this day ('' = nothing is pending), and how often it was sent again from Base without a count. */
export const pending = (s, k) => { const x = s.kit[k], t = x && x.trip; return t && !t.done && (contents(s, 'kit:' + k).length || t.need) ? { since: t.days[0], skipped: t.skipped } : { since: '', skipped: 0 }; };
export { dayName };
/** How many of an item are at a place. An item that is tracked one by one is counted by its pieces. */
/** Something that was deleted is nowhere, also after an old record is undone. */
export const amount = (s, place, i) => ((s.item[i] || {}).off ? 0 : (s.item[i] || {}).one ? piecesAt(s, place, i).length : (s.has[place] || {})[i] || 0);
export const piecesAt = (s, place, i) => Object.values(s.piece).filter((p) => !p.off && p.place === place && (!i || p.item === i)).sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
/** What is at a place: [{ i, n }], in the order of the names. */
export function contents(s, place) {
  const ids = new Set(Object.keys(s.has[place] || {}).filter((i) => s.has[place][i] && !(s.item[i] || {}).off)); piecesAt(s, place).forEach((p) => ids.add(p.item));
  return [...ids].map((i) => ({ i, n: amount(s, place, i) })).sort((a, b) => name(s, a.i).localeCompare(name(s, b.i)));
}
export const name = (s, i) => (s.item[i] || {}).name || '(deleted item)';
export const alive = (s, what) => Object.values(s[what]).filter((x) => !x.off).sort((a, b) => String(a.name || a.code).localeCompare(String(b.name || b.code), undefined, { numeric: true }));
/** Every place of the stockpile: things not put away yet, then the containers. */
export const shelves = (s) => ['stock', ...Object.values(s.box).filter((b) => !b.off || piecesAt(s, 'box:' + b.key).length || Object.values(s.has['box:' + b.key] || {}).some((n) => n)).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true })).map((b) => 'box:' + b.key)];          // a removed one still counts while something is in it (after an Undo)
/** How many of an item the whole stockpile has. */
export const stockOf = (s, i) => shelves(s).reduce((n, p) => n + amount(s, p, i), 0);
/** Where to take n of an item from: the place that has the most first, so that few places are opened. Pieces: only good ones, by their code. */
export function takeFrom(s, i, n) {
  const out = [];
  if ((s.item[i] || {}).one) { shelves(s).flatMap((p) => piecesAt(s, p, i)).filter((p) => p.state === 'Good').sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true })).slice(0, n).forEach((p) => { const x = out.find((y) => y.p === p.place); if (x) { x.n++; x.pieces.push(p.key); } else out.push({ p: p.place, n: 1, pieces: [p.key] }); }); return out; }
  shelves(s).map((p) => ({ p, n: amount(s, p, i) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).forEach((x) => { if (n > 0) { const k = Math.min(n, x.n); out.push({ p: x.p, n: k }); n -= k; } }); return out;
}
/** What a kit still needs to be full: [{ i, want, have, need, stock }]. */
export const refill = (s, k) => ((s.kit[k] || {}).list || []).filter((l) => l.n > 0 && !(s.item[l.i] || {}).off).map((l) => { const have = amount(s, 'kit:' + k, l.i); return { i: l.i, want: l.n, have, need: Math.max(0, l.n - have), stock: stockOf(s, l.i) }; });
/** Items at or under their warning level, or under zero (then someone has to count again). */
export const low = (s) => alive(s, 'item').map((i) => ({ i: i.key, n: stockOf(s, i.key), at: +i.low || 0, again: shelves(s).some((p) => amount(s, p, i.key) < 0) })).filter((x) => x.again || (x.at > 0 && x.n <= x.at));
/** Everything that is not at Base now. */
export const away = (s) => ({ kits: alive(s, 'kit').filter((k) => k.where !== 'BASE'), pieces: Object.values(s.piece).filter((p) => !p.off && /^at:/.test(p.place)), missing: Object.values(s.piece).filter((p) => !p.off && ['missing', 'lost'].includes(p.place)),
  loose: Object.keys(s.has).filter((p) => /^at:/.test(p)).map((p) => ({ at: p, list: contents(s, p).filter((x) => !(s.item[x.i] || {}).one) })).filter((x) => x.list.length) });

/** Is this kit or container there, and not removed? 'stock' always is. */
const open = (s, p) => p === 'stock' || (/^(kit|box):/.test(String(p)) && !!s[p.slice(0, 3)][p.slice(4)] && !s[p.slice(0, 3)][p.slice(4)].off);
/** '' = this can be saved, else what is wrong in plain words. ids of the lines must exist, and nobody can take more than there is. */
export function check(s, kind, d) {
  const str = (x, m) => x === undefined || (typeof x === 'string' && x.length <= m), bad = 'Nothing was saved. Something here was changed or deleted on another device. Close this form, look at the list again, and start again.';
  if (!KINDS.includes(kind) || !d || typeof d !== 'object' || !str(d.note, 300) || !str(d.who, 40)) return bad;
  const lines = d.lines || [], pieces = d.pieces || []; if (!Array.isArray(lines) || !Array.isArray(pieces) || lines.length > 200 || pieces.length > 200) return bad;
  for (const l of lines) { if (!l || !s.item[l.i]) return bad; if (s.item[l.i].one) return name(s, l.i) + ' has a code on each one, so a number is not enough. Tick which ones.'; if (!whole(l.n)) return 'Type whole numbers only, for example 5. No letters, no half ones.'; }
  if (new Set(lines.map((l) => l.i)).size !== lines.length || new Set(pieces).size !== pieces.length || pieces.some((p) => !s.piece[p])) return bad;
  if (kind === 'set') {
    const v = d.v || {}, others = alive(s, d.what || 'item').filter((x) => x.key !== d.key), same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(), was = (s[d.what] || {})[d.key], x = Object.assign({}, was, v);
    if (!WHAT.includes(d.what) || !/^[A-Za-z0-9_-]{1,40}$/.test(String(d.key))) return bad;
    if (x.off) { if (!was || was.off) return '';
      if (d.what === 'way') return alive(s, 'item').some((i) => i.way === d.key) ? 'Some items are still in this category. Open each one and choose another category first.' : '';
      if (d.what === 'kit') return was.where !== 'BASE' || contents(s, 'kit:' + d.key).length ? 'Bring this kit back and empty it into the stockpile first.' : '';
      if (d.what === 'box') return contents(s, 'box:' + d.key).length ? 'There are still things in this container. Open it and move everything to another container first.' : '';
      if (d.what === 'item') return Object.keys(s.has).some((p) => amount(s, p, d.key)) || alive(s, 'kit').some((k) => (k.list || []).some((l) => l.i === d.key && l.n)) || alive(s, 'piece').some((p) => p.item === d.key) ? 'This item is still somewhere, or on a kit’s list. Count it to zero and take it off the lists first.' : '';
      return ''; }
    if (d.what === 'piece') { if (!str(x.code, 20) || !String(x.code || '').trim()) return 'Give it a short code, for example BP-01.'; if (others.some((o) => same(o.code, x.code))) return 'The code ' + x.code + ' is already used by another one. Type a different code.'; if (!s.item[x.item] || !s.item[x.item].one) return 'Choose which item it is.'; if (!x.pic && !s.item[x.item].pic) return 'A picture is needed, so that everyone knows which one it is. Take a photo or choose one.'; if (!str(x.note, 300) || !str(x.pic, 60)) return bad; if (x.at !== undefined && !open(s, x.at)) return bad; return ''; }
    if (!String(x.name || '').trim()) return 'Give it a name first.'; if (!str(x.name, 80)) return 'The name is too long. Use 80 letters or fewer.'; if (others.some((o) => same(o.name, x.name))) return 'There is already one with the name ' + x.name + '. Type another name, for example with the size or color.';
    if (!str(x.note, 300) || !str(x.pic, 60) || !str(x.color, 20)) return bad; if (d.what === 'way' && !AFTER[x.after]) return 'Choose what happens to the things in this category after they go out.';
    if (d.what === 'box' && !(str(x.rack, 20) && str(x.shelf, 20) && str(x.bin, 20))) return bad;
    if (d.what === 'item') { if (!s.way[x.way] || s.way[x.way].off) return 'Choose a category for this item first.'; if (isTool(s.way[x.way]) && !x.pic) return 'A picture is needed for ' + s.way[x.way].name + ', because they must come back. Take a photo or choose one.'; if (x.low !== undefined && !whole(x.low)) return 'Type whole numbers only, for example 5. No letters, no half ones.'; if (was && !!was.one !== !!x.one && (Object.keys(s.has).some((p) => amount(s, p, d.key)) || Object.values(s.piece).some((p) => p.item === d.key))) return 'There are already some of these, so having a code on each one can’t be turned on or off now. Make a new item instead.'; }
    if (d.what === 'kit' && x.list && (!Array.isArray(x.list) || x.list.length > 200 || x.list.some((l) => !s.item[l.i] || !whole(l.n)))) return 'Type whole numbers only, for example 5. No letters, no half ones.';
    return '';
  }
  if (kind === 'move') {
    if (!(isPlace(d.from) || d.from === 'new' || (!lines.length && ['missing', ...OUT].includes(d.from))) || !(isPlace(d.to) || OUT.includes(d.to)) || d.from === d.to || (d.from === 'new' && OUT.includes(d.to))) return bad;
    if (!pieces.length && !lines.some((l) => l.n > 0)) return 'No number is typed yet. Type how many beside at least one item.'; if (lines.some((l) => l.n < 1)) return bad;
    if (/^(kit|box):/.test(d.to) && !open(s, d.to)) return bad; if (/^(kit|box):/.test(d.from) && !s[d.from.slice(0, 3)][d.from.slice(4)]) return bad;
    if (d.from !== 'new') for (const l of lines) { const n = amount(s, d.from, l.i); if (l.n > n) return 'There ' + (n === 1 ? 'is only 1 ' : 'are only ' + Math.max(0, n) + ' ') + name(s, l.i) + ' there. Type that number or less. Are there really more? Count that place first.'; }
    if (d.from === 'new' && pieces.length) return bad;
    for (const p of pieces) if (s.piece[p].place !== d.from) return s.piece[p].code + ' is not there any more: someone moved it. Close this form and look at the list again.';
    return '';
  }
  if (kind === 'count' && lines.some((l) => l.why !== undefined && (!WHY[l.why] || !(d.at === 'stock' || /^box:/.test(d.at))))) return bad;
  if (kind === 'count') return !isPlace(d.at) || (/^(kit|box):/.test(d.at) && !open(s, d.at)) ? bad : !lines.length && !d.pieces ? 'No number is typed yet. Type how many beside at least one item.' : '';
  if (kind === 'go') { const k = s.kit[d.kit]; return !k || k.off || !/^[A-Z0-9]{1,12}$/.test(String(d.to)) ? bad : k.where === d.to ? k.name + ' is already there. Choose another place, or press Cancel.' : ''; }
  if (kind === 'state') return !s.piece[d.piece] || !str(d.state, 60) || !d.state ? bad : '';
  const r = s.log.find((e) => e.id === d.of); return !r || r.kind === 'undo' ? bad : r.undone ? 'This was already undone, maybe on another device. Nothing more to do.' : r.kind === 'set' ? 'This was a change in Set up, so it can’t be undone here. Open Set up and change it there.' : '';
}

const dayName = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00:00Z')), period = (a, b) => (a.slice(0, 7) === b.slice(0, 7) ? +a.slice(8) : dayName(a)) + ' to ' + dayName(b);
const and = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);
const codes = (s, k) => (s.piece[k] ? s.piece[k].code : 'one that was removed'), named = (s, k) => codes(s, k) + ' (' + name(s, (s.piece[k] || {}).item) + ')';
/** One record in plain words: { text, items }. label(place) and person(id) come from the page. */
export function tell(s, e, label, person) {
  const d = e.d, kit = (k) => (s.kit[k] || {}).name || 'a kit', who = d.who ? ', with ' + person(d.who) : '', stock = (p) => p === 'stock' || /^box:/.test(p);
  if (e.kind === 'move') {
    const l = [...(d.lines || []).map((x) => x.n + ' ' + name(s, x.i)), ...(d.pieces || []).map((k) => named(s, k))], few = l.length <= 2, W = few ? and(l) : l.length + ' kinds of things', one = few && l.length === 1 && ((d.lines || [])[0] || { n: 1 }).n === 1, was = one ? ' was ' : ' were ';
    const t = d.how === 'replace' ? named(s, d.pieces[0]) + ' took the place of ' + codes(s, d.old) + ' in ' + label(d.to) : ['missing', ...OUT].includes(d.from) ? W + was + 'found again, now in ' + label(d.to) : d.from === 'new' ? W + ' arrived, now in ' + label(d.to) : d.to === 'used' ? W + was + 'used, from ' + label(d.from) : d.to === 'gone' ? W + was + 'thrown away or given away, from ' + label(d.from) : d.to === 'lost' ? W + was + 'lost, from ' + label(d.from)
      : !few && /^kit:/.test(d.to) && stock(d.from) ? label(d.to) + ' was filled from ' + label(d.from) : /^at:/.test(d.from) && stock(d.to) ? W + ' came back from ' + label(d.from) + ', now in ' + label(d.to) : W + ' went from ' + label(d.from) + ' to ' + label(d.to);
    return { text: t + who, items: few ? [] : l };
  }
  if (e.kind === 'count') return { text: label(d.at) + ' was counted', items: (e.day ? ['Included in the report of ' + (e.from ? period(e.from, e.day) + ', combined' : dayName(e.day)) + ', when the kit last went out'] : []).concat(e.diff.length ? e.diff.map(([i, n, k, was, why]) => { const back = isTool(s.way[(s.item[i] || {}).way]); return k ? named(s, k) + (n > 0 ? ': found here' : ': not there, so it is missing') : name(s, i) + ': ' + (n < 0 ? was + n + ' left, ' + -n + (why === 'fixed' ? ' fewer (count adjustment)' : why === 'lost' ? ' lost' : back && !why ? ' missing' : ' used') : was ? was + n + ', that is ' + n + ' more than expected' : String(n)); }) : ['Everything as expected']) };
  if (e.kind === 'go') return { text: kit(d.kit) + (d.to === 'BASE' ? ' came back to Base' : ' went to ' + label('at:' + d.to) + who), items: [] };
  if (e.kind === 'state') return { text: codes(s, d.piece) + ' is now: ' + d.state, items: [] };
  if (e.kind === 'undo') { const o = s.log.find((x) => x.id === d.of); return { text: 'Undone: ' + (o ? tell(s, o, label, person).text : 'an earlier record'), items: [] }; }
  const v = d.v || {}, x = (s[d.what] || {})[d.key] || {}, n = x.name || x.code || ''; return { text: v.off ? n + ' was deleted' : v.off === false ? n + ' was put back' : e.fresh ? 'New ' + ({ way: 'category', item: 'item', box: 'container', kit: 'kit', piece: 'piece' }[d.what] || 'record') + ': ' + n : n + ' was changed', items: [] };
}
/** The History: what was saved together is one entry, newest first. { id, t, by, list, undone, can (Undo is possible) }. */
export function entries(s) {
  const out = new Map(); s.log.forEach((e) => { const id = String(e.id).replace(/-\d\d$/, ''), g = out.get(id); if (g) g.list.push(e); else out.set(id, { id, t: e.t, by: e.by, list: [e] }); });
  return [...out.values()].map((g) => { const l = g.list.filter((e) => e.kind !== 'set'); return Object.assign(g, { undone: l.length > 0 && l.every((e) => e.undone), can: l.length > 0 && l.length === g.list.length && !l.some((e) => e.undone || e.kind === 'undo') }); }).reverse();
}
/** One entry in plain words. */
export function tellAll(s, g, label, person) {
  const l = g.list, f = l[0], d = f.d; if (l.length === 1) return tell(s, f, label, person);
  const off = l.find((e) => e.kind === 'set' && e.d.what !== 'piece' && (e.d.v || {}).off); if (off) return { text: tell(s, off, label, person).text, items: l.filter((e) => e.kind === 'move' && e.d.to === 'stock').map((e) => tell(s, e, label, person).text) };          // deleted: how it was emptied is not told line by line
  const kinds = new Set(l.map((e) => e.kind)), stock = (p) => p === 'stock' || /^box:/.test(p), what = (e) => [...(e.d.lines || []).map((x) => x.n + ' ' + name(s, x.i)), ...(e.d.pieces || []).map((k) => named(s, k))];
  const swap = l.find((e) => e.d.how === 'replace'); if (swap) return { text: tell(s, swap, label, person).text, items: l.filter((e) => e !== swap).map((e) => tell(s, e, label, person).text) };
  if (kinds.size === 1 && kinds.has('move') && /^kit:/.test(d.to) && l.every((e) => e.d.to === d.to && stock(e.d.from))) return { text: label(d.to) + ' was filled', items: l.flatMap((e) => what(e).map((x) => x + ' from ' + label(e.d.from))) };
  if (kinds.has('undo') && kinds.size === 1) return { text: 'Undone', items: l.map((e) => tell(s, e, label, person).text.replace(/^Undone: /, '')) };
  const item = l.find((e) => e.kind === 'set' && e.d.what === 'item'), pieces = l.filter((e) => e.kind === 'set' && e.d.what === 'piece' && e.fresh), rest = l.filter((e) => e !== item && !pieces.includes(e) && !(item && e.d.what === 'way')), first = pieces.length && s.piece[pieces[0].d.key];
  const more = pieces.length ? [pieces.length + ' ' + (item ? '' : name(s, first.item) + ' ') + 'with the ' + (pieces.length > 1 ? 'codes ' : 'code ') + and(pieces.map((e) => codes(s, e.d.key))) + ', in ' + label(first.at || 'stock')] : [];
  if (item) return { text: tell(s, item, label, person).text, items: more.concat(rest.map((e) => tell(s, e, label, person).text)) };
  if (pieces.length) return { text: 'New supplies arrived', items: more.concat(rest.map((e) => tell(s, e, label, person).text)) };
  const t = l.map((e) => tell(s, e, label, person)); return { text: t[0].text, items: t[0].items.concat(t.slice(1).flatMap((x) => [x.text, ...x.items])) };
}
/** For the daily report: used today and what runs low, short enough for the box. '' = nothing is known yet: kits went out and are not counted. The kits themselves: kitsOf. */
export function summary(s, d, max = 170) {
  const x = s.days[d] || {}, use = Object.assign({}, x.used); const l = Object.keys(use).sort((a, b) => use[b] - use[a]).map((i) => use[i] + ' ' + name(s, i)), lo = low(s).map((q) => name(s, q.i)), list = (o) => Object.keys(o || {}).map((i) => o[i] + ' ' + name(s, i)), mi = list(x.missing), ls = list(x.lost), k = kitsOf(s, d), open = k && (k.done < k.out || k.gone.length);
  const cut = (list, room) => { let t = ''; for (let n = 0; n < list.length; n++) { const a = t + (t ? ', ' : '') + list[n]; if (a.length > room) return t + ' and ' + (list.length - n) + ' more'; t = a; } return t; };
  let t = l.length ? cut(l, max - 60) : open ? '' : 'No consumption recorded'; const add = (word, a, room) => { if (a.length && t.length < max - room) t += (t ? '. ' : '') + word + cut(a, max - t.length - 25); };
  add('Missing: ', mi, 30); add('Lost: ', ls, 30); add('Low stock: ', lo, 25); return t ? (t + '.').slice(0, max) : '';
}
