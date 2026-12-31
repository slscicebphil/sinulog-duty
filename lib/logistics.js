/*
 * logistics.js: the Logistics module, between the Base laptop and Firebase. lib/bridge.js loads this file only while the module is ON (settings/main,
 * logistics.on) and an officer opens it, or on the Admin page. IT STARTS OFF AND BLANK: the officers make every item, kit and way of leaving.
 *
 *  - Officers only: on the Base laptop, and on the Logistics page of the website. The one-day pass can't open it. The scanner never loads any of it.
 *  - logi/<id> = { kind, d (text), by, srv }: one record for each action, never changed. logistics/book.js works out what is where.
 *  - logipics/<id> = { pic, by, srv }: a small photo (under 90 KB). Firebase's own photo storage needs the paid plan, so photos are in the database.
 *  - Nothing is kept waiting: a save with no signal fails, says so, and is never sent later by itself.
 *  - No patient is ever named here. Medicines by dose belong to the patient records.
 *
 * TURN OFF: Admin page > Logistics. The records stay.
 * TAKE OUT: delete lib/logistics*.js, logistics/, tools/logistics.js with its lines in tools/build.js, and the lines that say "Logistics module".
 */
const { workOut, check, KINDS } = await import('../logistics/book.js' + new URL(import.meta.url).search);          // the same version as this file
const ms = (t) => (!t ? 0 : typeof t === 'number' ? t : t.toMillis()), fail = (message, code) => Object.assign(new Error(message), { code: code || '' });
const read = (id, x) => { let d = {}; try { d = JSON.parse(x.d); } catch (e) { /* shown as an empty record */ } return { id, kind: x.kind, d, by: x.by, srv: ms(x.srv) }; };
export const PIC = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/, PIC_MAX = 90000;

/** T = what lib/bridge.js lends: { F, db, me, within, count, explain, ms (how long to wait) }. */
export function connect(T) {
  const { F, db, me, within, count, explain } = T, col = F.collection(db, 'logi'), pics = {}; let book = null;
  const key = () => Math.random().toString(36).slice(2, 8);
  /** Follows every record. The first time costs one read for each record; after that only the new ones. */
  function open() {
    if (book) return book; const b = { list: [], have: new Set(), key: key() }; let ok, no, first = true; b.ready = new Promise((a, z) => { ok = a; no = z; }); b.ready.catch(() => {});
    b.off = F.onSnapshot(col, { includeMetadataChanges: true }, (s) => {
      const ch = s.docChanges(); if (ch.length) count(ch.length, 0);
      ch.forEach((c) => { if (c.type === 'removed') { b.have.delete(c.doc.id); b.list = b.list.filter((r) => r.id !== c.doc.id); b.key = key(); return; } if (c.doc.metadata.hasPendingWrites || b.have.has(c.doc.id)) return; b.have.add(c.doc.id); b.list.push(read(c.doc.id, c.doc.data())); });
      if (first && !s.metadata.fromCache) { first = false; if (!ch.length) count(1, 0); ok(); }
    }, (e) => { if (book === b) book = null; no(e); });
    return (book = b);
  }
  const ready = async () => { const b = open(); try { await within(b.ready, T.ms); } catch (e) { throw await explain(e); } return b; };
  return {
    async load(d) { const b = await ready(), fresh = d.file !== b.key; return { file: b.key, fresh, last: b.list.length, records: fresh ? b.list : b.list.slice(+d.after || 0) }; },
    /** records = [{ id, kind, d }], saved together or not at all. pics = { id: small photo }. The same id again (the answer was lost): not saved twice. */
    async save(d) {
      const l = d.records, photos = d.pics || {}, b = await ready(); if (!Array.isArray(l) || !l.length || l.length > 60 || l.some((r) => !r || !/^[A-Za-z0-9_-]{6,60}$/.test(String(r.id)) || !KINDS.includes(r.kind))) throw fail('Nothing was saved. Something here was changed or deleted on another device. Close this form, look at the list again, and start again.', 'LOGI_BAD');
      if (Object.keys(photos).some((k) => !/^[A-Za-z0-9_-]{6,60}$/.test(k) || !PIC.test(photos[k]) || photos[k].length > PIC_MAX)) throw fail('The photo can’t be used. Choose another one.', 'LOGI_BAD');
      const seen = l.filter((r) => b.have.has(r.id)); let all = b.list.slice();
      if (!seen.length) l.forEach((r, n) => { const why = check(workOut(all), r.kind, r.d); if (why) throw fail(why, 'LOGI_NO'); all.push({ id: r.id, kind: r.kind, d: r.d, by: me(), srv: Date.now() + n + 1e6 }); });
      const at = (c, i) => F.doc(db, c, i), text = l.map((r) => JSON.stringify(r.d)); let again = false; if (text.some((t) => t.length > 20000)) throw fail('This is too much for one save. Do it in two parts.', 'LOGI_BAD');
      try {
        await within(F.runTransaction(db, async (t) => {
          const have = await t.get(at('logi', l[0].id)); again = have.exists(); if (again) { if (have.data().d !== text[0]) throw fail('This was saved a moment ago, before your last change. Look at the History first.', 'SAVED'); return; }
          Object.keys(photos).forEach((k) => t.set(at('logipics', k), { pic: photos[k], by: me(), srv: F.serverTimestamp() })); l.forEach((r, n) => t.set(at('logi', r.id), { kind: r.kind, d: text[n], by: me(), srv: F.serverTimestamp() }));
        }, { maxAttempts: 5 }), T.ms); count(1, l.length + Object.keys(photos).length); Object.assign(pics, photos);
      } catch (e) { if (/^(LOGI_|SAVED)/.test(e.code || '')) throw e; if (e.code === 'permission-denied') throw await explain(e); throw /resource-exhausted/.test(e.code || '') ? fail('The free daily limit of Firebase is used up. It starts again at 4 PM. Write it on paper.', 'LIMIT') : fail('NOT saved: no signal. Press Save again when the internet is back, or write it on paper.', 'NO_SIGNAL'); }
      return { ids: l.map((r) => r.id), again };
    },
    async pic(id) { if (!pics[id]) { try { const s = await within(F.getDocFromServer(F.doc(db, 'logipics', String(id))), T.ms); count(1, 0); pics[id] = s.exists() ? s.data().pic : ''; } catch (e) { throw await explain(e); } } return { pic: PIC.test(pics[id]) ? pics[id] : '' }; },
    close() { if (book) book.off(); book = null; Object.keys(pics).forEach((k) => delete pics[k]); }
  };
}

// ---------- For the Admin page ----------
export async function howMany(T) { const n = async (c) => { const s = await T.within(T.F.getCountFromServer(T.F.collection(T.db, c)), T.ms); T.count(1, 0); return s.data().count; }; return { records: await n('logi'), pics: await n('logipics') }; }
/** Can Logistics be emptied now? '' = yes. Before the first duty day (it was only practice), or after the last one. */
export function emptyStop(people, now) {
  const days = (people && people.dutyDates) || [], t = new Date(now + 28800000).toISOString().slice(0, 10); if (!days.length) return 'No duty days are loaded, so nothing can be deleted.';
  return t < days[0] || t > days[days.length - 1] ? '' : 'The Tour of Duty is going on. Records can be deleted from the day after the last duty day, ' + days[days.length - 1] + '.';
}
/** all = everything, back to blank. Else only the movements and counts: the items, kits, ways and photos stay, and every amount is zero again. */
export async function empty(T, all, say) {
  const { F, db, within, count } = T; let n = 0;
  for (const c of all ? ['logi', 'logipics'] : ['logi']) { const s = await within(F.getDocsFromServer(F.collection(db, c)), 60000); count(Math.max(1, s.size), 0); const l = s.docs.filter((d) => all || d.data().kind !== 'set');
    for (let i = 0; i < l.length; i += 300) { const b = F.writeBatch(db), part = l.slice(i, i + 300); part.forEach((d) => b.delete(d.ref)); await within(b.commit(), 60000); count(0, part.length); n += part.length; if (say) say(n); } }
  return n;
}
