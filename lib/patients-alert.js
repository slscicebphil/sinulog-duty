/*
 * patients-alert.js: part of the patient module. Which patients of today have a private note, for the alert on every open dashboard (patients/note-alert.js).
 * It says only which record and which station. Never a name, never a word of the note.
 *  - watchkey (who has a note) is followed. When there is none, that costs one read and nothing more is read.
 *  - Only then today's records are followed. When the Patients screen follows them already, that connection is used.
 *  - It stops with the module: Patients OFF, signed out, or the page rests (lib/bridge.js, rest and closeMod).
 * TAKE OUT: delete this file, patients/note-alert.js and tools/note-alert.js, then the lines with "alert" in lib/patients.js, lib/patients-history.js,
 * lib/bridge.js, patients/patients-dashboard.js and tools/build.js.
 */
import { ymd, ms } from './patients-store.js';
import { personMark } from './patients-history.js';
const NONE = /^(n[\s./]*a\.?|none|no name.*|not known|not given|unknown.*|unidentified.*|can.?.?t (give|say|tell|speak).*|wala|[-?.\s]*)$/i;      // the same as in patients/history.js

/** o = { book: () => the records that are followed already, or null; list: (day) => follows the records of one day; keys: () => the marks }. */
export function alerts(T, o) {
  let own = null, was = null, last = [], sign = '', wait = 0; const late = new Map(), marks = {};
  const off = () => { if (own) own.f.off(); own = null; }, lost = (e) => { own = null; wait = Date.now() + (e && e.code === 'permission-denied' ? 600000 : 60000); };          // a broken connection is not tried again at once
  const up = (r, p) => { while (r[p] && r[p] !== p) p = r[p]; return p; }, join = (r, a, b) => { a = up(r, a); b = up(r, b); if (a !== b) r[b] = a; };
  const mark = async (name, birthday) => { const k = name + '|' + birthday; return marks[k] || (marks[k] = await personMark(name, birthday)); };

  /** Today's records that belong to someone with a private note. */
  async function find(docs, by) {
    const E = [].concat(...docs.map((x) => x.list)).sort((a, b) => a.entered - b.entered), undone = new Set(E.filter((e) => e.kind === 'undo').map((e) => e.data.entry)), rec = {}, person = {}, ids = new Set(), P = {};
    E.forEach((e) => { if (e.kind === 'new') ids.add(e.pid); });
    E.forEach((e) => { if (undone.has(e.id) || !/^(merge|visit)$/.test(e.kind)) return; [e.pid, e.data.other].forEach((i) => { if (!person[i]) person[i] = i; }); join(person, e.pid, e.data.other); if (e.kind === 'merge') join(rec, e.pid, e.data.other); });
    ids.forEach((i) => { const c = up(rec, i); (P[c] = P[c] || { code: c, ids: [], items: [], gone: new Set() }).ids.push(i); });
    E.forEach((e) => { const p = P[up(rec, e.pid)]; if (!p) return; if (e.kind === 'new') p.items.push([e.id + '#end', 'end', (e.data.fields || {}).end || null]);
      Object.keys(e.data.fields || {}).forEach((f) => { if (/^(name|birthday|station)$/.test(f) || (f === 'end' && e.kind !== 'new')) p.items.push([e.id + '#' + f, f, e.data.fields[f]]); }); Object.values(e.data.over || {}).forEach((l) => [].concat(l).forEach((i) => p.gone.add(i))); });
    const get = (p, f) => p.items.filter((x) => x[1] === f && !p.gone.has(x[0])).map((x) => x[2]), all = Object.values(P), ways = {};
    for (const p of all) {                                                       // every way to find the person: the codes of all their visits, and name + birthday
      const w = up(person, p.code), l = (ways[w] = ways[w] || new Set(Object.keys(person).filter((i) => up(person, i) === w))); p.ids.forEach((i) => l.add(i)); p.w = w;
      const name = get(p, 'name').find((x) => !NONE.test(String(x).trim())), b = get(p, 'birthday').find((x) => /^\d{4}-\d\d-\d\d$/.test(x)); if (name && b) l.add(await mark(name, b));
    }
    return all.map((p) => {
      const k = [...ways[p.w]].map((i) => by[i]).filter(Boolean); if (!k.length) return null;
      const here = get(p, 'end').some((x) => x == null), first = Math.max(...p.ids.map((i) => late.get(i) || 0));
      return here || (first && k.some((x) => ms(x.srv) <= first)) ? { code: p.code, ids: p.ids, station: get(p, 'station')[0] || '' } : null;      // someone who left already is said only when the record came just now
    }).filter(Boolean);
  }
  return {
    async list() {
      if (T.closed()) { off(); return []; } if (Date.now() < wait) return last;
      const day = ymd(Date.now()), k = o.keys(lost), by = k.by; await T.within(k.f.ready, T.ms); if (!Object.keys(by).length) { off(); return []; }
      let b = o.book(); if (b) { const h = own; if (h && b.live) { b.seq.forEach((x) => { if (x.day === day && !h.have.has(x.id)) late.set(x.pid, x.srv); }); off(); } else if (h) b = h; }          // the Patients screen follows them already
      else { if (own && own.day !== day) off(); b = own = own || Object.assign(o.list(day, lost), { day }); }
      await T.within(b.f.ready, T.ms); if (!b.live) return last;
      const s = b.key + '|' + b.seq.length + '|' + day + '|' + JSON.stringify(Object.keys(by).map((k) => [k, ms(by[k].srv)])); if (s === sign && b === was) return last;
      b.seq.forEach((x) => { if (x.late && x.first) late.set(x.pid, x.srv); });
      last = await find(b.seq.filter((x) => x.day === day), by); sign = s; was = b; return last;
    },
    close: off
  };
}
