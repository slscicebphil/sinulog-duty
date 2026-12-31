/*
 * patients-history.js: part of the patient module. Two things for officers at Base, never for a Scribe's phone:
 *  - HISTORY: the patient records of earlier days and earlier years (kept 5 years), to see if someone came before. Read only when an officer presses
 *    the button, after the page said how many reads it costs. Nothing is kept on the laptop.
 *  - PRIVATE NOTES: watch/<id> = one note { key, pid, day, text, tags, by, srv }. Only Admins (not the shared account) and the main Incident Commander
 *    read and write them. watchkey/<name> = { key, pid, n, last, day, by, srv } tells every officer only THAT there is a note.
 *    One person has one key: the code of the record where the first note was written. The names of the watchkey records are the ways to find that person
 *    again: the code of a record, and the fingerprint of name + birthday. firestore.rules decides all of this, not this file.
 *
 * TAKE OUT: delete this file and patients/history.js, then the lines with "history" in lib/patients.js, lib/bridge.js, lib/practice.js,
 * patients/patients-plug.js, patients/patients-dashboard.js, and MORE in tools/patients-page.html.
 */
import { read, ymd, ms, fail, noSignal } from './patients-store.js';
const WORD = /^[A-Za-z0-9_-]{3,200}$/, LONG = 60000;
export const NO_NOTE = 'Only an Admin or the Incident Commander can open private notes.';

/** The fingerprint of a person: the name in any order, without accents, and the birthday. '' when one is missing. patients/history.js makes the same one. */
export async function personMark(name, birthday) {
  const w = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(' '); if (!w || !/^\d{4}-\d\d-\d\d$/.test(birthday || '')) return '';
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(w + '|' + birthday)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function more(T, follow) {
  const { F, db, me, within, count, explain } = T, col = (c) => F.collection(db, c), ref = (c, i) => F.doc(db, c, i); let keys = null;
  const open = () => { const no = T.closed(); if (no) throw fail(no, 'PATIENT_NO'); };
  /** Everything before yesterday: today and yesterday are on the screen already. The setup and the paper marks have no patient. */
  const old = () => F.query(col('patients'), F.where('day', '>=', '2000-01-01'), F.where('day', '<', ymd(Date.now() - 86400000)));
  const denied = (e) => (e.code === 'permission-denied' ? fail(NO_NOTE, 'NOTE_NO') : /^(NOTE|PATIENT)_/.test(e.code || '') ? e : noSignal(e));
  function openKeys(lost) { if (!keys) { const x = { by: {} }; keys = x; x.f = follow(col('watchkey'), (ch) => ch.forEach((c) => { if (c.type === 'removed') delete x.by[c.doc.id]; else x.by[c.doc.id] = c.doc.data(); }), (e) => { if (keys === x) keys = null; if (lost) lost(e); }); } return keys; }
  return {
    keys: openKeys,                                                              // for the alert (patients-alert.js)
    /** Without go: only how many records there are ({ n }). With go: the records, and which of the days were duty days. */
    async history(d) {
      open();
      try {
        if (!d.go) { const s = await within(F.getCountFromServer(old()), T.ms); count(1, 0); return { n: s.data().count }; }
        const s = await within(F.getDocsFromServer(old()), LONG), l = s.docs.map((x) => x.data()).filter((x) => x.kind === 'patient'); count(Math.max(1, s.size), 0);
        const days = [...new Set(l.map((x) => x.day).concat([ymd(Date.now()), ymd(Date.now() - 86400000)]))];
        return { n: s.size, entries: [].concat(...l.map(read)), real: days.filter((x) => T.real(x) || T.blocked(x)) };                                            // made-up people of practice days are never compared with real ones
      } catch (e) { throw /^PATIENT_/.test(e.code || '') ? e : await explain(e); }
    },
    /** For every officer: { name of the watchkey: key of the person }. Never what a note says. */
    noted() { const x = openKeys(), o = {}; Object.keys(x.by).forEach((k) => { o[k] = x.by[k].key; }); return o; },
    /** do: 'may' (may this account read them?), 'read' (keys), 'add' (one note). */
    async note(d) {
      open();
      try {
        if (d.do === 'may') { try { await within(F.getDocsFromServer(F.query(col('watch'), F.where('key', '==', '-'), F.limit(1))), T.ms); count(1, 0); return { may: true }; } catch (e) { if (e.code === 'permission-denied') return { may: false }; throw e; } }
        if (d.do === 'read') {
          const l = (d.keys || []).filter((k) => WORD.test(k)).slice(0, 10); if (!l.length) return { notes: [] };
          const s = await within(F.getDocsFromServer(F.query(col('watch'), F.where('key', 'in', l))), T.ms); count(Math.max(1, s.size), 0);
          return { notes: s.docs.map((x) => { const n = x.data(); return { text: String(n.text), tags: [].concat(n.tags || []).map(String), by: String(n.by), at: ms(n.srv) }; }).sort((a, b) => b.at - a.at) };
        }
        const text = String(d.text || '').trim(), ids = [...new Set([d.pid].concat(d.ids || []))].filter((x) => WORD.test(x)).slice(0, 12), today = ymd(Date.now());
        if (!WORD.test(d.id) || !WORD.test(d.pid) || !WORD.test(d.key) || text.length < 3 || text.length > 1000) throw fail('Write 3 to 1,000 letters.', 'NOTE_BAD');
        const was = await within(F.getDocFromServer(ref('watch', d.id)), T.ms); count(1, 0); if (was.exists()) return { key: was.data().key };                       // the answer got lost the first time: it is saved already
        const by = openKeys().by, b = F.writeBatch(db), mine = ids.filter((i) => !by[i] || by[i].key === d.key);           // never takes over the mark of notes kept under another key
        b.set(ref('watch', d.id), { key: d.key, pid: d.pid, day: today, text, tags: (d.tags || []).map(String).slice(0, 8), by: me(), srv: F.serverTimestamp() });
        mine.forEach((i) => b.set(ref('watchkey', i), { key: d.key, pid: d.pid, n: ((by[i] || {}).n || 0) + 1, last: d.id, day: today, by: me(), srv: F.serverTimestamp() }));
        await within(b.commit(), T.ms); count(0, 1 + mine.length); return { key: d.key };
      } catch (e) { throw denied(e); }
    },
    close() { if (keys) keys.f.off(); keys = null; }
  };
}

// ---------- For the Admin page: deleting ----------
/** While the patient records are OFF, Firebase shows the marks to nobody, not even an Admin. Then notes can't be deleted together with their marks. */
export async function marksOpen(T) { try { await T.within(T.F.getDocsFromServer(T.F.query(T.F.collection(T.db, 'watchkey'), T.F.limit(1))), T.ms); T.count(1, 0); return true; } catch (e) { if (e.code === 'permission-denied') return false; throw e; } }
/** The private notes that go together with this patient record: how many, or null when this account may not see them. */
export async function notesOf(T, pid) {
  try { const s = await T.within(T.F.getDocsFromServer(T.F.query(T.F.collection(T.db, 'watch'), T.F.where('key', '==', pid))), T.ms); T.count(Math.max(1, s.size), 0); return s.size; } catch (e) { if (e.code === 'permission-denied') return null; throw e; }
}
/** The same person may have private notes with another visit. Gives { no, day } of that visit, or null. */
export async function notesElsewhere(T, pid, name, birthday) {
  if (!await marksOpen(T)) return null;
  const get = async (c, i) => { const s = await T.within(T.F.getDocFromServer(T.F.doc(T.db, c, i)), T.ms); T.count(1, 0); return s.exists() ? s.data() : null; };
  for (const id of [pid, await personMark(name, birthday)].filter(Boolean)) { const k = await get('watchkey', id); if (k && k.key !== pid) { const p = await get('patients', k.key); return p ? { no: p.home + '-A' + String(p.n).padStart(2, '0'), day: p.day } : null; } }
  return null;
}
