/*
 * patients-store.js: how one save of the patient app becomes one record in Firebase, and back. Shared by the Base laptop (lib/patients.js) and
 * the Scribe's phone (patients/scribe.js). Part of the patient module; nothing else uses it.
 *
 * patients/<id> = { pid, home: station, day: the patient's day, kind, role: 'officer' | 'scribe', vid, by, srv, n?, list: the app's own entries as text }
 *  - The first record of a patient has the patient's code (pid) as its name and gets the next number of the station: n = 5 at S2 is S2-A05.
 *  - Saved in one transaction: all or nothing, never kept waiting on the device. So "not saved" is always true when the page says it.
 *  - What Firebase checked (station, day, who) wins over what the text says. A Scribe can't slip in something only an officer may do.
 */
export const SCRIBE_KINDS = ['new', 'vitals', 'care', 'set', 'edit', 'strike', 'unstrike', 'visit', 'apart', 'note'];
const OFFICER_KINDS = SCRIBE_KINDS.concat(['merge', 'undo', 'confirm', 'setup', 'tally', 'report', 'papers']);
const ALONE = ['setup', 'papers', 'tally', 'report'];                       // not about one patient
export const ymd = (t) => new Date(new Date(t).getTime() + 28800000).toISOString().slice(0, 10);
export const ms = (t) => (!t ? 0 : typeof t === 'number' ? t : t.toMillis ? t.toMillis() : 0);
export const fail = (message, code) => Object.assign(new Error(message), { code: code || '' });
/** A problem on the way to Firebase. No code = the page says "no signal" and keeps what was typed. */
export const noSignal = (e) => (/resource-exhausted/.test((e && e.code) || '') ? fail('The free daily limit of Firebase is used up. It starts again at 4 PM. Keep using the papers.', 'LIMIT') : fail('No signal'));
export const numberOf = (home, n) => home + '-A' + String(n).padStart(2, '0');
/** The fingerprint of an email. Firebase works out the same one for whoever signs in, so no email has to be saved. */
export async function mark(email) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).trim().toLowerCase()));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
const word = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{3,200}$/.test(x), DAY = /^\d{4}-\d\d-\d\d$/;

/** The app's entries -> records to save. who = { role, vid, station } ; a Scribe has one station and today only. */
export function toDocs(entries, who) {
  const kinds = who.role === 'scribe' ? SCRIBE_KINDS : OFFICER_KINDS, out = [];
  if (!Array.isArray(entries) || !entries.length || entries.length > 60) throw fail('Nothing to save, or too much at once.', 'PATIENT_BAD');
  entries.forEach((e) => {
    if (!e || !word(e.id) || !word(e.pid) || !e.data || typeof e.data !== 'object' || !DAY.test(e.day) || JSON.stringify(e).length > 20000) throw fail('This entry can\'t be read. Nothing was saved.', 'PATIENT_BAD');
    if (!kinds.includes(e.kind)) throw fail(who.role === 'scribe' ? 'A Scribe can\'t do this. Ask an officer at Base.' : 'This is not used here: every number is given out once.', 'PATIENT_NO');
    if (who.role === 'scribe' && (e.st !== who.station || (e.data.fields && e.data.fields.station && e.data.fields.station !== who.station))) throw fail('You were moved to another station. Nothing was saved.', 'MOVED');
    if (ALONE.includes(e.kind)) { out.push({ id: e.id, pid: e.pid, kind: e.kind, day: e.kind === 'setup' ? 'setup' : e.kind === 'report' ? e.data.days.slice().sort().pop() : e.data.day, home: '-', list: [e] }); return; }
    let d = out.find((x) => x.kind === 'patient' && x.pid === e.pid); if (!d) out.push(d = { id: e.id, pid: e.pid, kind: 'patient', list: [] });
    if (e.kind === 'new') { const f = e.data.fields || {}; d.id = e.pid; d.first = e; d.home = String(f.station || ''); d.day = ymd(+f.arrived || e.at); if (!/^[A-Z0-9]{1,12}$/.test(d.home)) throw fail('Choose the station.', 'PATIENT_BAD'); if (who.role === 'scribe' && d.day !== ymd(Date.now())) throw fail('This paper is from another day. Bring it to Base: only Base can copy it.', 'PATIENT_BAD'); }
    d.list.push(e);
  });
  return out;
}
/** What was typed, without the times that change with every tap on Save: tells a second tap from a changed form. */
const said = (list) => JSON.stringify(list.map((e) => [e.id, e.kind, e.kind === 'new' ? Object.assign({}, e.data, { no: '' }) : e.data]));

/** Saves everything or nothing. T = { F, db, me }. Gives { ids, nos: { entry id: number } }. */
export async function save(T, entries, who) {
  const docs = toDocs(entries, who);
  for (let i = 0, same = 0; ; i++) {
    const used = {};
    try { return await once(T, docs, entries, who, used); }
    catch (e) {                                                                  // someone else took the same number at the same moment: Firebase refuses the second one. Take the next number
      if (e.code !== 'permission-denied' || i > 11 || !Object.keys(used).length) throw e;
      let moved = false; for (const h of Object.keys(used)) { const c = await T.F.getDocFromServer(T.F.doc(T.db, 'patientcount', h)); if ((c.exists() ? c.data().n : 0) !== used[h]) moved = true; }
      if (!moved && ++same > 2) throw e;                                          // the other save may still be on its way: look twice more before believing the refusal
      await new Promise((ok) => setTimeout(ok, Math.random() * 200 * (i + 1)));
    }
  }
}
async function once(T, docs, entries, who, used) {
  const { F, db } = T, at = (c, id) => F.doc(db, c, id), nos = {};
  await F.runTransaction(db, async (t) => {
    const put = [], counts = {}; Object.keys(used).forEach((k) => delete used[k]);
    for (const d of docs) {
      const have = await t.get(at('patients', d.id));
      if (have.exists()) {                                                       // the answer got lost the first time: it is saved already
        const x = have.data(); if (d.first) nos[d.first.id] = numberOf(x.home, x.n);
        if (said(JSON.parse(x.list)) !== said(d.list)) throw fail('This was already saved a moment ago' + (d.first ? ', as ' + nos[d.first.id] : '') + ', before your last change. Press Cancel, open it in the list, and correct it there.', 'SAVED');
        continue;
      }
      const rec = { pid: d.pid, home: d.home, day: d.day, kind: d.kind, role: who.role, vid: who.vid || '', by: T.me(), srv: F.serverTimestamp() };
      if (d.first) {
        if (counts[d.home] === undefined) { const c = await t.get(at('patientcount', d.home)); counts[d.home] = used[d.home] = c.exists() ? c.data().n : 0; }
        else throw fail('Save one new patient at a time.', 'PATIENT_BAD');
        rec.n = ++counts[d.home]; nos[d.first.id] = numberOf(d.home, rec.n); put.push(['patientcount', d.home, { n: rec.n, pid: d.pid }]);
      } else if (d.kind === 'patient') {
        const p = await t.get(at('patients', d.pid)); if (!p.exists()) throw fail('This patient is not on the list any more. Go back to the list.', 'PATIENT_NO');
        rec.home = p.data().home; rec.day = p.data().day;
      }
      rec.list = JSON.stringify(d.list); put.push(['patients', d.id, rec]);
    }
    put.forEach(([c, id, v]) => t.set(at(c, id), v));
  }, { maxAttempts: 8 });
  return { ids: entries.map((e) => e.id), nos };
}

/** A record -> the app's entries. Anything that does not fit what Firebase checked is left out or put right. */
export function read(d) {
  let l; try { l = JSON.parse(d.list); } catch (e) { return []; }
  if (!Array.isArray(l)) return [];
  const kinds = d.role === 'scribe' ? SCRIBE_KINDS : OFFICER_KINDS, srv = ms(d.srv);
  return l.filter((e) => e && e.pid === d.pid && e.data && kinds.includes(e.kind) && (d.kind === 'patient' ? !ALONE.includes(e.kind) && (e.kind !== 'new' || d.n > 0) : e.kind === d.kind)).map((e) => {
    e.entered = Math.min(+e.entered || srv, srv ? srv + 60000 : Infinity);
    if (d.role === 'scribe') { e.by = d.vid; e.st = d.home; }
    if (e.kind === 'new') { e.day = d.day; e.data.no = numberOf(d.home, d.n); if (e.data.fields) e.data.fields.station = d.home; }
    return e;
  });
}
