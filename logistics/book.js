/*
 * book.js: works out Logistics from its records. Pure functions: no Firebase, no page. Part of the Logistics module (lib/logistics.js).
 *
 * Every action is one record that is never changed; what is where, what was used and what is missing is always worked out from all of them.
 *   { id, srv (Google's time), by, kind, d }
 *   set    { what: 'way' | 'item' | 'kit' | 'piece', key, v: {only what changed} }      the lists the officers make; it starts blank
 *   move   { from, to, lines: [{ i: item, n }], pieces: [piece], who, note }           from or to: a place, or 'new', 'used', 'gone', 'lost'
 *   count  { at: place, lines: [{ i, n }], pieces: [those that are there], note }      what was really found; the difference is worked out
 *   go     { kit, to: 'BASE' | station, who, note }                                    a whole kit goes out or comes back
 *   state  { piece, state, note }                                                      Good, Damaged...
 *   undo   { of: record }
 * A place: 'stock' (the stockpile at Base), 'kit:<key>', 'at:<station>' (loose things at a station).
 *
 * How a thing leaves (way.after) decides what a missing one means after a count:
 *   'gone' (expendable) and 'slow' (consumable): it was USED.    'back' (the same one returns) and 'swap' (rotable): it is MISSING.
 */
export const AFTER = { back: 'The same one must come back', swap: 'One goes out, another one comes in for it', gone: 'It is used at once and stays with the patient', slow: 'It is used little by little until it is empty' };
/** Offered with one button, never there by themselves. The four that the group named. */
export const USUAL = [['Comes back', 'back'], ['Rotable', 'swap'], ['Expendable', 'gone'], ['Consumable', 'slow']];
export const STATES = ['Good', 'Damaged', 'Incomplete', 'Being repaired or cleaned'];
export const KINDS = ['set', 'move', 'count', 'go', 'state', 'undo'], WHAT = ['way', 'item', 'kit', 'piece'];
const OUT = ['used', 'gone', 'lost'], day = (t) => new Date(t + 28800000).toISOString().slice(0, 10), whole = (n) => Number.isInteger(n) && n >= 0 && n <= 100000;
export const isPlace = (p) => /^(stock|kit:[A-Za-z0-9_-]{1,40}|at:[A-Z0-9]{1,12})$/.test(String(p));

/** All records -> the state now. */
export function workOut(records) {
  const s = { way: {}, item: {}, kit: {}, piece: {}, has: { stock: {} }, log: [], days: {}, undone: new Set() }, list = records.slice().sort((a, b) => a.srv - b.srv || (a.id < b.id ? -1 : 1));
  list.forEach((r) => { if (r.kind === 'undo' && r.d && r.d.of) s.undone.add(r.d.of); });
  const bag = (p) => (s.has[p] = s.has[p] || {}), put = (p, i, n) => { const b = bag(p); b[i] = (b[i] || 0) + n; }, note = (r, k, i, n) => { const d = (s.days[day(r.srv)] = s.days[day(r.srv)] || { used: {}, missing: {}, found: {}, gone: {}, lost: {}, came: {} }); d[k][i] = (d[k][i] || 0) + n; };
  const usedUp = (i) => { const w = s.way[(s.item[i] || {}).way]; return !w || w.after === 'gone' || w.after === 'slow'; };
  for (const r of list) {
    const d = r.d || {}, e = { id: r.id, kind: r.kind, t: r.srv, by: r.by, d, undone: s.undone.has(r.id), diff: [] };
    s.log.push(e); if (e.undone) continue;
    if (r.kind === 'set' && WHAT.includes(d.what) && d.key) { const o = s[d.what][d.key] = Object.assign(s[d.what][d.key] || { key: d.key }, d.v); if (d.what === 'kit' && !o.where) { o.where = 'BASE'; bag('kit:' + d.key); } if (d.what === 'piece' && !o.place) { o.place = 'stock'; o.state = 'Good'; o.since = r.srv; } }
    else if (r.kind === 'move') {
      (d.lines || []).forEach(({ i, n }) => { if (d.from !== 'new') put(d.from, i, -n); if (!OUT.includes(d.to)) put(d.to, i, n); else note(r, d.to, i, n); if (d.from === 'new') note(r, 'came', i, n); });
      (d.pieces || []).forEach((k) => { const p = s.piece[k]; if (!p) return; if (OUT.includes(d.to)) note(r, d.to, p.item, 1); p.place = d.to; p.who = d.who || ''; p.since = r.srv; });
    } else if (r.kind === 'count') {
      (d.lines || []).forEach(({ i, n }) => { const was = bag(d.at)[i] || 0; if (n !== was) { e.diff.push([i, n - was]); note(r, n > was ? 'found' : usedUp(i) ? 'used' : 'missing', i, Math.abs(n - was)); } bag(d.at)[i] = n; });
      if (d.pieces) { const here = new Set(d.pieces); Object.values(s.piece).forEach((p) => { if (p.place === d.at && !here.has(p.key)) { p.place = 'missing'; p.lastAt = d.at; p.since = r.srv; e.diff.push([p.item, -1, p.key]); note(r, 'missing', p.item, 1); } else if (here.has(p.key) && p.place !== d.at) { p.place = d.at; p.who = ''; p.since = r.srv; e.diff.push([p.item, 1, p.key]); note(r, 'found', p.item, 1); } }); }
    } else if (r.kind === 'go') { const k = s.kit[d.kit]; if (k) { k.where = d.to; k.who = d.to === 'BASE' ? '' : d.who || ''; k.since = r.srv; k.counted = false; } }
    else if (r.kind === 'state') { const p = s.piece[d.piece]; if (p) { p.state = d.state; p.stateNote = d.note || ''; } }
    if (r.kind === 'count' && /^kit:/.test(d.at) && s.kit[d.at.slice(4)]) { s.kit[d.at.slice(4)].counted = true; s.kit[d.at.slice(4)].countedAt = r.srv; }
  }
  return s;
}
/** How many of an item are at a place. An item that is tracked one by one is counted by its pieces. */
export const amount = (s, place, i) => ((s.item[i] || {}).one ? piecesAt(s, place, i).length : (s.has[place] || {})[i] || 0);
export const piecesAt = (s, place, i) => Object.values(s.piece).filter((p) => !p.off && p.place === place && (!i || p.item === i)).sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
/** What is at a place: [{ i, n }], in the order of the names. */
export function contents(s, place) {
  const ids = new Set(Object.keys(s.has[place] || {}).filter((i) => s.has[place][i])); piecesAt(s, place).forEach((p) => ids.add(p.item));
  return [...ids].map((i) => ({ i, n: amount(s, place, i) })).sort((a, b) => name(s, a.i).localeCompare(name(s, b.i)));
}
export const name = (s, i) => (s.item[i] || {}).name || '(removed item)';
export const alive = (s, what) => Object.values(s[what]).filter((x) => !x.off).sort((a, b) => String(a.name || a.code).localeCompare(String(b.name || b.code), undefined, { numeric: true }));
/** What a kit still needs to be full: [{ i, want, have, need, stock }]. */
export const refill = (s, k) => ((s.kit[k] || {}).list || []).filter((l) => l.n > 0).map((l) => { const have = amount(s, 'kit:' + k, l.i); return { i: l.i, want: l.n, have, need: Math.max(0, l.n - have), stock: amount(s, 'stock', l.i) }; });
/** Items at or under their warning level, or under zero (then someone has to count again). */
export const low = (s) => alive(s, 'item').map((i) => ({ i: i.key, n: amount(s, 'stock', i.key), at: +i.low || 0 })).filter((x) => x.n < 0 || (x.at > 0 && x.n <= x.at));
/** Everything that is not at Base now. */
export const away = (s) => ({ kits: alive(s, 'kit').filter((k) => k.where !== 'BASE'), pieces: Object.values(s.piece).filter((p) => !p.off && /^at:/.test(p.place)), missing: Object.values(s.piece).filter((p) => !p.off && ['missing', 'lost'].includes(p.place)),
  loose: Object.keys(s.has).filter((p) => /^at:/.test(p)).map((p) => ({ at: p, list: contents(s, p).filter((x) => !(s.item[x.i] || {}).one) })).filter((x) => x.list.length) });

/** '' = this can be saved, else what is wrong in plain words. ids of the lines must exist, and nobody can take more than there is. */
export function check(s, kind, d) {
  const str = (x, m) => x === undefined || (typeof x === 'string' && x.length <= m), bad = 'This can’t be read. Nothing was saved.';
  if (!KINDS.includes(kind) || !d || typeof d !== 'object' || !str(d.note, 300) || !str(d.who, 40)) return bad;
  const lines = d.lines || [], pieces = d.pieces || []; if (!Array.isArray(lines) || !Array.isArray(pieces) || lines.length > 200 || pieces.length > 200) return bad;
  for (const l of lines) { if (!l || !s.item[l.i]) return bad; if (s.item[l.i].one) return name(s, l.i) + ' is tracked one by one. Choose the pieces.'; if (!whole(l.n)) return 'Type whole numbers only.'; }
  if (new Set(lines.map((l) => l.i)).size !== lines.length || new Set(pieces).size !== pieces.length || pieces.some((p) => !s.piece[p])) return bad;
  if (kind === 'set') {
    const v = d.v || {}, others = alive(s, d.what || 'item').filter((x) => x.key !== d.key), same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(), was = (s[d.what] || {})[d.key], x = Object.assign({}, was, v);
    if (!WHAT.includes(d.what) || !/^[A-Za-z0-9_-]{1,40}$/.test(String(d.key))) return bad;
    if (x.off) { if (!was || was.off) return '';
      if (d.what === 'way') return alive(s, 'item').some((i) => i.way === d.key) ? 'Some items still leave this way. Change them first.' : '';
      if (d.what === 'kit') return was.where !== 'BASE' || contents(s, 'kit:' + d.key).length ? 'Bring this kit back and empty it into the stockpile first.' : '';
      if (d.what === 'item') return Object.keys(s.has).some((p) => amount(s, p, d.key)) || alive(s, 'kit').some((k) => (k.list || []).some((l) => l.i === d.key && l.n)) || alive(s, 'piece').some((p) => p.item === d.key) ? 'This item is still somewhere, or on a kit’s list. Count it to zero and take it off the lists first.' : '';
      return ''; }
    if (d.what === 'piece') { if (!str(x.code, 20) || !String(x.code || '').trim()) return 'Give it a short code, for example BP-01.'; if (others.some((o) => same(o.code, x.code))) return 'The code ' + x.code + ' is already used.'; if (!s.item[x.item] || !s.item[x.item].one) return 'Choose what it is.'; if (!x.pic) return 'A photo is needed.'; if (!str(x.note, 300)) return bad; return ''; }
    if (!String(x.name || '').trim()) return 'Give it a name first.'; if (!str(x.name, 80)) return 'The name is too long.'; if (others.some((o) => same(o.name, x.name))) return 'There is already one with the name ' + x.name + '.';
    if (d.what === 'way' && !AFTER[x.after]) return 'Choose what happens after.';
    if (d.what === 'item') { if (!s.way[x.way] || s.way[x.way].off) return 'Choose how it leaves.'; if (x.low !== undefined && !whole(x.low)) return 'Type whole numbers only.'; if (was && !!was.one !== !!x.one && (Object.keys(s.has).some((p) => amount(s, p, d.key)) || Object.values(s.piece).some((p) => p.item === d.key))) return 'There are already some of these, so “one by one” can’t change. Make a new item instead.'; }
    if (d.what === 'kit' && x.list && (!Array.isArray(x.list) || x.list.length > 200 || x.list.some((l) => !s.item[l.i] || !whole(l.n)))) return 'Type whole numbers only.';
    return '';
  }
  if (kind === 'move') {
    if (!(isPlace(d.from) || d.from === 'new' || (!lines.length && ['missing', ...OUT].includes(d.from))) || !(isPlace(d.to) || OUT.includes(d.to)) || d.from === d.to || (d.from === 'new' && OUT.includes(d.to))) return bad;
    if (!pieces.length && !lines.some((l) => l.n > 0)) return 'Type how many first.'; if (lines.some((l) => l.n < 1)) return bad;
    for (const p of [d.from, d.to]) if (/^kit:/.test(p) && (!s.kit[p.slice(4)] || s.kit[p.slice(4)].off)) return bad;
    if (d.from !== 'new') for (const l of lines) { const n = amount(s, d.from, l.i); if (l.n > n) return 'There ' + (n === 1 ? 'is only 1 ' : 'are only ' + Math.max(0, n) + ' ') + name(s, l.i) + ' there. If that is wrong, count first.'; }
    if (d.from === 'new' && pieces.length) return bad;
    for (const p of pieces) if (s.piece[p].place !== d.from) return s.piece[p].code + ' is not there any more. Look at the list again.';
    return '';
  }
  if (kind === 'count') return !isPlace(d.at) || (/^kit:/.test(d.at) && !s.kit[d.at.slice(4)]) ? bad : !lines.length && !d.pieces ? 'Type how many first.' : '';
  if (kind === 'go') { const k = s.kit[d.kit]; return !k || k.off || !/^[A-Z0-9]{1,12}$/.test(String(d.to)) ? bad : k.where === d.to ? k.name + ' is already there.' : ''; }
  if (kind === 'state') return !s.piece[d.piece] || !str(d.state, 60) || !d.state ? bad : '';
  const r = s.log.find((e) => e.id === d.of); return !r || r.kind === 'undo' ? bad : r.undone ? 'This was already undone.' : r.kind === 'set' ? 'Change it in Set up instead.' : '';
}

/** One line for the History, in plain words. label(place) and person(id) come from the page. */
export function tell(s, e, label, person) {
  const d = e.d, what = (l, p) => [...(l || []).map((x) => x.n + ' ' + name(s, x.i)), ...(p || []).map((k) => (s.piece[k] ? s.piece[k].code : 'a piece'))], who = d.who ? ' with ' + person(d.who) : '', kit = (k) => (s.kit[k] || {}).name || 'a kit';
  if (e.kind === 'move') { const w = what(d.lines, d.pieces), t = ['missing', ...OUT].includes(d.from) && !(d.lines || []).length ? 'Found again, now in ' + label(d.to) : d.from === 'new' ? 'Received into ' + label(d.to) : d.to === 'used' ? 'Used, from ' + label(d.from) : d.to === 'gone' ? 'Thrown away or given away, from ' + label(d.from) : d.to === 'lost' ? 'Lost, from ' + label(d.from) : 'From ' + label(d.from) + ' to ' + label(d.to); return { text: t + who, items: w }; }
  if (e.kind === 'count') return { text: 'Counted ' + label(d.at), items: e.diff.length ? e.diff.map(([i, n, k]) => { const w = (s.way[(s.item[i] || {}).way] || {}).after; return k ? (s.piece[k] || {}).code + ' ' + name(s, i) + (n > 0 ? ': found here' : ': not there, so missing') : name(s, i) + ': ' + (n > 0 ? n + ' more than expected' : -n + ' less than expected, so ' + (w === 'back' || w === 'swap' ? 'missing' : 'used')); }) : ['Everything as expected'] };
  if (e.kind === 'go') return { text: kit(d.kit) + (d.to === 'BASE' ? ' came back to Base' : ' went to ' + label('at:' + d.to) + who), items: [] };
  if (e.kind === 'state') return { text: ((s.piece[d.piece] || {}).code || 'A piece') + ': ' + d.state, items: [] };
  if (e.kind === 'undo') { const o = s.log.find((x) => x.id === d.of); return { text: 'Undone: ' + (o ? tell(s, o, label, person).text : 'an earlier record'), items: [] }; }
  const v = d.v || {}, x = (s[d.what] || {})[d.key] || {}; return { text: ({ way: 'Way of leaving', item: 'Item', kit: 'Kit', piece: 'Piece' }[d.what] || '') + (v.off ? ' removed: ' : v.off === false ? ' put back: ' : ' saved: ') + (x.name || x.code || ''), items: [] };
}
/** For the daily report: used today and what runs low, short enough for the box. */
export function summary(s, d, max = 170) {
  const x = s.days[d] || {}, use = Object.assign({}, x.used); const l = Object.keys(use).sort((a, b) => use[b] - use[a]).map((i) => use[i] + ' ' + name(s, i)), lo = low(s).map((q) => name(s, q.i)), mi = Object.keys(x.missing || {}).map((i) => x.missing[i] + ' ' + name(s, i));
  const cut = (list, room) => { let t = ''; for (let n = 0; n < list.length; n++) { const a = t + (t ? ', ' : '') + list[n]; if (a.length > room) return t + ' and ' + (list.length - n) + ' more'; t = a; } return t; };
  let t = l.length ? cut(l, max - 60) : 'No supplies counted as used'; if (mi.length && t.length < max - 30) t += '. Missing: ' + cut(mi, max - t.length - 25); if (lo.length && t.length < max - 25) t += '. Low on ' + cut(lo, max - t.length - 25); return (t + '.').slice(0, max);
}
