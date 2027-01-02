/*
 * times-page.js: "Add a missed time" on the Admin page. Someone came or left and nobody scanned them: an Admin adds the real time.
 * It is saved as one more scan with its real time and the reason as its note. Nothing is changed or deleted. What counts is decided by the same rules
 * as always (lib/rules.js): before saving, the whole day is worked out here once more with the new scan in it, so the words on the screen are what will happen.
 * To take it out: delete this file, and in index.html its import line, the card with id "cTimes" and the line that calls timesCard. Times already added stay in the log.
 */
import { createEngine } from './rules.js';
import { realDays, lockOn } from './practice.js';
import * as F from './fb/firebase-firestore.js';

const LATE = 7;                                                              // on a practice day: also the 7 days before it
const clock = (t) => new Date(new Date(t).getTime() + 28800000).toISOString().slice(11, 16);
const say12 = (t) => { const [h, m] = clock(t).split(':'); return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); };
const minute = (t) => Math.floor(new Date(t).getTime() / 60000);
const length = (ms) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60); return (h ? h + (h === 1 ? ' hour ' : ' hours ') : '') + (m % 60 || !h ? m % 60 + (m % 60 === 1 ? ' minute' : ' minutes') : ''); };

/** The times of one person in words. t = one person of dayReport().times */
function words(t) {
  if (!t) return 'No time in and no time out.';
  return 'Time in: ' + say12(t.tin) + '\nTime out: ' + (!t.tout ? 'none yet' : say12(t.tout) + (t.auto ? ' (closed by the app, because nobody timed them out)' : '')) + (t.stints.length > 1 ? '\nVisits that day: ' + t.stints.length : '') + (t.tout || t.card ? '\nHours: ' + length(t.ms).trim() : '');
}

/** Everything of one day, with a way to try one more scan. */
async function readDay(B, day, { people, settings }) {
  const q = F.query(F.collection(B.db, 'events'), F.where('day', '==', 'setup')), [r, s] = await Promise.all([B.dayReport(day), F.getDocs(q)]);
  const setup = s.docs.map((d) => { const x = d.data(); return { ...x, id: d.id, srv: x.srv ? x.srv.toMillis() : 0 }; }), end = Date.parse(day + 'T23:59:59+08:00');
  return { ...r, try: (scan) => { const e = createEngine(), now = Date.now(); e.reset(people, { 'Time Rule': settings.timeRule || '', ...(settings.mainIc ? { 'Main Incident Commander': settings.mainIc } : {}) });
    setup.filter((x) => x.srv <= end || x.kind !== 'op').concat(r.events).sort((a, b) => a.srv - b.srv || (a.seq || 0) - (b.seq || 0) || (a.id < b.id ? -1 : 1)).forEach((x) => e.apply(x));
    e.apply({ id: scan.scanId, kind: 'scan', vid: scan.id, at: scan.time, action: scan.action, note: scan.note, day, srv: now, by: 'admin', device: 'Admin page' }); return e.times(now, day); } };
}

/** Why this time can't be added, or '' when it can. was / will = the person's times before and after. */
function refuse(action, time, was, will) {
  const t = new Date(time).getTime();
  if (action === 'In') {
    if (was && minute(was.tin) <= minute(t)) return 'This changes nothing, so it was not saved. They already have a time in at ' + say12(was.tin) + ', and the earliest time in counts.';
    if (!will || minute(will.tin) !== minute(t)) return 'The app would not use this time in, so it was not saved.';
    return '';
  }
  if (!was) return 'There is no time in on this day, so a time out can’t count. Add the time in first.';
  if (minute(t) <= minute(was.tin)) return 'This time out is not after the time in (' + say12(was.tin) + '). Check the time, and AM or PM.';
  if (was.tout && !was.auto) return 'They already have a time out at ' + say12(was.tout) + '. The first time out counts, so this one would not be used and was not saved. If that time out was a mistake, first press “Timed out by mistake” on their card on the duty map. That only works on the same day.';
  if (!will || !will.tout || will.auto || minute(will.tout) !== minute(t)) return 'The app would not use this time out, so it was not saved. They may be Excused, or came back later that day. Look at their card on the duty map.';
  return '';
}

export function timesCard(box, T) {
  const { B, el, dayName } = T, P = (t, c) => el('p', t, c), $ = {};
  const field = (key, text, node) => { const l = el('label', text, 'over'); node.id = key; l.htmlFor = key; $[key] = node; return [l, node]; };
  const input = (type) => { const i = el('input', undefined, 'wide'); i.type = type; i.autocomplete = 'off'; return i; };
  const button = (t, id, c) => { const b = el('button', t, c); b.id = id; b.type = 'button'; $[id] = b; return b; };
  let who = null, plan = null, busy = false, turn = 0;
  const hits = el('div', undefined, 'hits'), form = el('div'), present = el('div', '', 'st'), st = el('div', '', 'st'), rows = el('div', undefined, 'row'), kind = el('div', undefined, 'row');
  hits.id = 'tmhits'; form.id = 'tmform'; form.hidden = true; present.id = 'tmnow'; st.id = 'tmst'; st.setAttribute('role', 'status'); kind.setAttribute('role', 'radiogroup'); kind.setAttribute('aria-label', 'Time in or time out');
  const say = (t, k) => { st.textContent = t; st.className = 'st' + (k ? ' ' + k : ''); };
  const radio = (value, text) => { const l = el('label', undefined, 'tick'), r = el('input', undefined, 'radio'); r.type = 'radio'; r.name = 'tmkind'; r.value = value; r.id = 'tm' + value; r.onchange = stale; l.append(r, el('span', text)); l.style.marginRight = '18px'; $[r.id] = r; return l; };
  box.replaceChildren(P('Somebody came or left, and nobody scanned them? Add the real time here. The earliest time in counts, and the first time out counts. Nothing is deleted.'), ...field('tmq', 'Person: search by name or ID', input('search')), hits, form, st);
  kind.append(radio('In', 'Time in'), radio('Out', 'Time out'));
  form.append(...field('tmday', 'Day', el('select', undefined, 'wide')), present, el('label', 'What was missed', 'over'), kind, ...field('tmtime', 'The real time', input('time')), ...field('tmwhy', 'Reason', input('text')),
    P('Officers can read the reason. Do not write anything about health in it.', 'muted'), rows);
  $.tmwhy.maxLength = 150; $.tmwhy.placeholder = 'For example: nobody was at the gate'; rows.append(button('Check', 'tmcheck', 'main'), button('Save', 'tmsave', 'main')); $.tmsave.hidden = true;

  /** Anything typed after the check: check again. */
  function stale() { plan = null; $.tmsave.hidden = true; $.tmcheck.hidden = false; say(''); }
  $.tmtime.oninput = $.tmwhy.oninput = stale;
  function days() {
    const { people } = T.now(), today = B.ymd(Date.now()), real = realDays(people), list = new Set(real.filter((d) => d <= today).concat(today));
    if (!real.includes(today)) for (let i = 1; i <= LATE; i++) list.add(B.ymd(Date.now() - i * 86400000));
    const all = [...list].sort().reverse(), keep = $.tmday.value; if ([...$.tmday.options].map((o) => o.value).join() === all.join()) return;
    $.tmday.replaceChildren(...all.map((d) => { const o = el('option', dayName(d) + (d === today ? ' (today)' : '') + (real.includes(d) ? '' : ', practice')); o.value = d; return o; })); $.tmday.value = all.includes(keep) ? keep : today; if (keep && !all.includes(keep)) { stale(); show(); }
  }
  $.tmday.onchange = () => { stale(); show(); };
  async function show() {
    if (!who) return; const n = ++turn, id = who.ID; present.className = 'st'; present.textContent = 'Reading the times…';
    try { const r = await B.dayReport($.tmday.value); if (n === turn) present.textContent = 'Now, on ' + dayName($.tmday.value) + ':\n' + words(r.times[id]); } catch (e) { if (n === turn) { present.textContent = B.why(e); present.className = 'st bad'; } }
  }
  $.tmq.oninput = () => {
    form.hidden = true; who = null; turn++; stale(); const w = $.tmq.value.toLowerCase().split(/[\s,]+/).filter(Boolean), { people } = T.now(); if (!w.length) return hits.replaceChildren();
    const hit = ((people && people.ids) || []).filter((p) => p.Type === 'Volunteer' || p.Type === 'Doctor').filter((p) => { const t = (p.Name + ' ' + p.ID).toLowerCase(); return w.every((x) => t.includes(x)); });
    hits.replaceChildren(...hit.slice(0, 8).map((p) => { const b = el('button', p.Name + ' (' + p.ID + ')'); b.type = 'button'; b.onclick = () => { who = p; $.tmq.value = p.Name; hits.replaceChildren(); $.tmIn.checked = $.tmOut.checked = false; $.tmtime.value = $.tmwhy.value = ''; form.hidden = false; stale(); days(); show(); }; return b; }), ...(hit.length ? [] : [P('Nobody found. Walk-ins are not in this list.', 'muted')]));
  };
  const lock = (on) => { busy = on; form.querySelectorAll('input, select, button').forEach((x) => { x.disabled = on; }); $.tmq.disabled = on; };
  const guard = (fn) => async () => { if (busy || !who) return; lock(true); try { await fn(); } catch (e) { say(B.why(e), 'bad'); } finally { lock(false); } };

  /** Reads the day again and works out what would count. Gives null, with the reason on the screen, when nothing should be saved. */
  async function look(id) {
    const action = $.tmIn.checked ? 'In' : $.tmOut.checked ? 'Out' : '', day = $.tmday.value, why = $.tmwhy.value.replace(/\s+/g, ' ').trim(), { people } = T.now(), no = (t) => { say(t, 'bad'); return null; };
    if (!action) return no('Choose Time in or Time out.'); if (!/^\d\d:\d\d/.test($.tmtime.value)) return no('Type the time, with AM or PM.'); if (why.length < 3) return no('Type a short reason.');
    const time = new Date(day + 'T' + $.tmtime.value.slice(0, 5) + ':00+08:00').toISOString(); if (Date.parse(time) > Date.now()) return no('This time has not come yet. Check the day, the time, and AM or PM.');
    if (lockOn(people, Date.now()) && !realDays(people).includes(day)) return no('Practice is closed. Real scans start at midnight.');
    say('Checking…'); const scan = { scanId: id, id: who.ID, time, action, note: 'Added on the Admin page: ' + why }, r = await readDay(B, day, T.now()), was = r.times[who.ID];
    if (r.events.some((e) => e.id === id)) return { scan, day, done: true };                    // it arrived the first time, only the answer was lost
    const will = r.try(scan)[who.ID], bad = refuse(action, time, was, will); present.textContent = 'Now, on ' + dayName(day) + ':\n' + words(was); present.className = 'st'; if (bad) return no(bad);
    const notes = []; if (action === 'In' && was && String(was.tout) !== String(will.tout)) notes.push('Look: the time out changes too, because of scans that are already there.'); else if (action === 'In' && !was && will.tout && !will.auto) notes.push('Look: there was a time out already. It counts as soon as there is a time in.');
    if (was && was.card && !will.card) notes.push('They used a Spare ID card that was not given back. Ask for it: the app will not show it as missing any more.');
    return { scan, day, text: words(will), notes };
  }
  const newId = () => 'ADMIN-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const offer = (p) => { plan = p; say('After saving, this will count for ' + who.Name + ', ' + dayName(p.day) + ':\n' + p.text + (p.notes.length ? '\n' + p.notes.join('\n') : '') + '\nNothing is saved yet. Press Save if this is right.', 'warn'); $.tmsave.hidden = false; $.tmcheck.hidden = true; };
  $.tmcheck.onclick = guard(async () => { const p = await look(newId()); if (p) offer(p); });
  $.tmsave.onclick = guard(async () => {
    if (!plan) return; const old = plan, p = await look(old.scan.scanId); if (!p) { stale2(); return; }
    if (!p.done) { if (p.text !== old.text) { offer(p); st.textContent = 'Something changed since you checked. Look again.\n' + st.textContent; return; }
      say('Saving…'); await B.handle('upload', { device: 'Admin page', scans: [p.scan] }); }
    const r = await B.dayReport(p.day), now = r.times[who.ID], name = who.Name; if (!r.events.some((e) => e.id === p.scan.scanId)) throw new Error('This was not saved. Check the internet, then press Save again.');
    const t = p.scan.action === 'In' ? now && now.tin : now && now.tout, used = t && minute(t) === minute(p.scan.time); stale(); form.hidden = true; who = null; $.tmq.value = '';
    say((used ? 'Saved. ' : 'Saved, but another time counts. ') + 'This counts now for ' + name + ', ' + dayName(p.day) + ':\n' + words(now), used ? 'ok' : 'warn');
  });
  /** The same as stale, but the reason stays on the screen. */
  function stale2() { plan = null; $.tmsave.hidden = true; $.tmcheck.hidden = false; }
  return { draw: days };
}
