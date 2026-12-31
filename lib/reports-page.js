/*
 * reports-page.js: the screens of the daily report and the Tour of Duty report on the dashboard. Loaded only when a report is opened (tools/reports.js).
 * What a report holds, and how to take the reports out: first comment of lib/reports.js.
 *
 *  - Everything typed is kept on this laptop at once (localStorage, report.<day>), and saved online with Save, when the report is closed or printed, or
 *    by itself after a minute without typing. No signal: it is sent later by itself.
 *  - Two laptops: the second save never replaces the first. The newer version is shown, and what was typed here is offered to be put in again.
 */
import * as R from './reports.js';
/** The boxes to fill in: [key, label, hint, most characters]. */
const BOXES = [['overall', 'How the day went, in one or two sentences', 'Example: All stations were staffed until the last mass ended. One minor issue at Station 5.', 260],
  ['patients', 'Patients assisted (number)', 'Total for the day, from the patient sheets', 4], ['hospital', 'Taken to hospital (number)', 'Of those patients', 4],
  ['cases', 'What the patients had, in totals only', 'Example: 4 dizziness, 3 minor wounds, 1 high blood pressure', 170],
  ['supplies', 'Supplies used or running low', 'Example: 12 bottles of water, 2 rolls of gauze. Low on gloves', 170],
  ['remarks', 'Remarks', 'Anything else they should know', 220], ['needed', 'Needed from the founder or CEO', 'What, and by when. Type None if nothing is needed', 200], ['nextnote', 'Next duty day: plans or changes', 'Example: larger crowd expected', 130],
  ['preparedBy', 'Prepared by', 'Name and position', 60]];
const LABEL = {}; BOXES.concat(R.TOUR_BOXES).forEach((b) => { LABEL[b[0]] = b[1]; }); Object.assign(LABEL, { 'n.total': 'Volunteers', 'n.hours': 'Volunteer hours', 'n.peak': 'Most on duty at once', short: 'Below the minimum team' });
const IDLE = 60000;

export function connect(D) {
  const { $, esc, toast } = D, busy = new Set(); let me = '', problem = '', T = null, seen = {}, cost = null, work = {}, tours = [], year = '', yearNow = '', newest = 0;
  const rep = () => D.rep(), isDay = (id) => !/^tour/.test(id), theId = () => (rep().tour ? 'tour-' + year : rep().date), name = () => me || D.email();
  const keep = (id, z) => D.store.set('report.' + id, z);
  const load_ = (id) => { const x = D.store.get('report.' + id, null), z = R.fromKept(x); if (x && x.s !== 2) { z.at = Date.now(); keep(id, z); } return z; };
  const copy = (x) => JSON.parse(JSON.stringify({ v: x.v, by: x.by, inc: R.incidents(x), exp: R.expenses(x) }));
  const open = (id) => rep().open && theId() === id;

  // ---------- Saving ----------
  /** Theirs is newer: it becomes the report, and what was typed here and is not in it is kept apart (z.mine). */
  function take(id, z, doc) {
    const t = R.unpack(doc.text) || { v: {}, by: {}, inc: [], exp: [], num: null, who: '' }, ours = !!z.sent && t.k === z.sent, mine = !z.dirty || ours ? [] : R.unsent(z.base, z, t);
    if (ours) { z.base = copy(t); z.n = doc.n; z.savedAt = doc.at; z.who = t.who; z.sent = ''; z.dirty = JSON.stringify(copy(z)) !== JSON.stringify(z.base); keep(id, z); return false; }
    if (mine.length) { z.mine = (z.mine || []).filter((a) => !mine.some((b) => b.t === a.t && b.k === a.k)).concat(mine); z.other = { who: t.who || 'Another officer', at: doc.at }; }
    Object.assign(z, { v: t.v, by: t.by, inc: t.inc, exp: t.exp, n: doc.n, savedAt: doc.at, who: t.who, sent: '', dirty: false, wait: false }); z.base = copy(z);
    if (t.num && (!z.num || Date.parse(t.num.made || 0) > Date.parse(z.num.made || 0) || !isDay(id))) z.num = t.num; keep(id, z); return mine.length > 0;
  }
  const saving = new Map();
  /** -> 'saved', 'wait' (no signal, sent later), 'newer' (someone else saved meanwhile), or a problem in words. */
  function save(id) { if (!saving.has(id)) saving.set(id, save_(id).finally(() => { saving.delete(id); state(); })); state(); return saving.get(id); }
  async function save_(id, again = 0) {
    let z = load_(id); const wait = () => { z = load_(id); z.dirty = true; z.wait = true; keep(id, z); return 'wait'; };
    if (!D.online()) return wait();
    try {
      const b = await D.bridge(); if (!z.num && isDay(id)) { const d = await D.call('dailyReport', { date: id }, 60000); me = d.me || me; z = load_(id); z.num = R.numbers(d, {}, null); }
      if (!me) me = (await b.access().catch(() => ({}))).name || '';
      const k = R.newId(), was = JSON.stringify([z.v, z.inc, z.exp]); let text = R.pack(z, k, name()); if (text.length > R.MAX && z.num && z.num.work) { delete z.num.work; text = R.pack(z, k, name()); } if (text.length > R.MAX) return 'This report is too long to save. Shorten some texts.';
      const sent = copy(z), part = JSON.stringify([z.num && z.num.total, z.num && z.num.made]); z.sent = k; keep(id, z); const r = await b.saveReport(id, text, z.n);
      z = load_(id); Object.assign(z, { n: r.n, savedAt: r.at, who: name(), base: sent, sent: '', wait: false, part, dirty: JSON.stringify([z.v, z.inc, z.exp]) !== was }); keep(id, z); return 'saved';
    } catch (e) {
      if (e.code === 'NEWER') {
        z = load_(id); if (!e.doc) { z.n = 0; z.base = null; keep(id, z); return again < 2 ? save_(id, again + 1) : wait(); }
        z.dirty = true; if (take(id, z, e.doc)) { if (open(id)) { draw(); $('rep-side').scrollTop = 0; } return 'newer'; } if (open(id)) draw(); if (load_(id).dirty && again < 2) return save_(id, again + 1); return 'saved';
      }
      if (e.code === 'NO_SIGNAL' || /reach Firebase|No connection/.test(e.message || '')) return wait();
      return (e.message || 'Not saved').replace(/\.?$/, '.');
    }
  }
  const newerText = (id) => { const z = load_(id); return ((z.other && z.other.who) || 'Another officer') + ' saved this report' + (z.other && z.other.at ? ' on ' + R.when(z.other.at) : '') + ', after it was opened here.'; };
  async function press() { const id = theId(); if (!id || (isDay(id) && !rep().data)) return; const r = await save(id); toast(r === 'saved' ? 'Saved online.' : r === 'wait' ? 'No internet. It is kept on this laptop and sent by itself later.' : r === 'newer' ? 'Look at your typing on the left: it is not in the report yet.' : 'NOT saved: ' + r); }
  /** What waits on this laptop: sent when there is internet, a minute after the last key. */
  async function flush(all) {
    const ids = Object.keys(localStorage).map((k) => (k.match(/^duty\.\w+\.report\.(\d{4}-\d\d-\d\d|tour-\d{4})$/) || [])[1]).filter(Boolean);
    for (const id of new Set(ids)) { const z = load_(id); if (!z.dirty || (!all && !z.wait && Date.now() - (z.at || 0) < IDLE)) continue; const r = await save(id); if (r === 'newer' && !open(id)) toast(newerText(id) + ' Open the report: your typing is kept.'); }
  }
  function touch(id, z) { z.dirty = true; z.at = Date.now(); keep(id, z); state(); paper(); }

  // ---------- Loading ----------
  async function start() {
    const r = rep(); $('rep-h').textContent = r.tour ? 'Tour of Duty report' : 'Daily report'; $('rep-r').textContent = 'Refresh the numbers'; problem = '';
    if (r.tour) { year = yearNow || (yearNow = String(window.dutySeason ? window.dutySeason.year() : D.today().slice(0, 4))); r.date = ''; r.data = null; r.error = ''; cost = null; tours = []; return loadTour(); }
    if (!D.repDays().some((x) => x.ymd === r.date)) r.date = D.repDays().some((x) => x.ymd === D.today()) ? D.today() : (D.repDays().pop() || {}).ymd || '';
    if (!r.date) { r.data = null; r.error = 'There is no report yet: practice days have none. The first report is on the first duty day.'; draw(); return; }
    return loadDay();
  }
  const load = (force) => (rep().tour ? loadTour() : rep().date ? loadDay(force) : start());
  async function loadDay(force) {
    const r = rep(), id = r.date, mine = ++newest, here = () => mine === newest && open(id); r.busy = true; r.error = ''; r.data = null; problem = ''; draw(); let z = load_(id);
    const old = (why) => { if (z.num) { r.data = Object.assign({}, z.num, { me, notes: [why + ' These numbers are from ' + R.when(z.num.made) + '.'] }); } else r.error = why; };
    if (!D.online()) { old(navigator.onLine ? 'Sign in again to get the numbers.' : 'No internet.'); r.busy = false; draw(); return; }
    try {
      await D.send(); const b = await D.bridge(), doc = (await b.readReports([id]))[0]; z = load_(id); if (doc && doc.n > z.n) take(id, z, doc); else if (!doc && z.n) { z.n = 0; z.base = null; z.savedAt = 0; z.dirty = R.typed(z); keep(id, z); } if (doc && doc.n === z.n && !z.savedAt) { z.savedAt = doc.at; keep(id, z); }
      if (!force && id < D.today() && R.settled(z.num, id)) { if (here()) { r.data = Object.assign({}, z.num, { me, notes: [] }); r.old = true; r.busy = false; draw(); } return; }
      const d = await D.call('dailyReport', { date: id }, 60000); me = d.me || me; z = load_(id); z.num = R.numbers(d, {}, z.num); keep(id, z); if (!here()) return; r.data = Object.assign(JSON.parse(JSON.stringify(d)), { ids: z.num.ids }); r.old = false; r.busy = false; draw();
      const pat = $('rep-fill'); if (pat && (id === D.today() || force || !d.patients)) pat.click();                    // the patient module counts by itself, numbers only
      if ((D.data() || {}).logistics) { try { const s = await b.reportSupplies([id]); if (s) { z = load_(id); z.num = R.numbers(z.num, { supplies: s[id] }, z.num); keep(id, z); if (here()) draw(); } } catch (e) { problem = 'The supplies could not be read from Logistics. Press Refresh the numbers, or type them.'; if (here()) draw(); } }
    } catch (e) { if (!here()) return; if (e.code === 'NO_SIGNAL' || /reach Firebase/.test(e.message)) old('No internet.'); else r.error = e.message.replace(/\.?$/, '.'); r.busy = false; draw(); }
  }
  /** From the patient module: { patients, hospital, cases, hours }. */
  function patients(o) { const id = rep().date; if (!id || rep().tour) return; const z = load_(id); if (!z.num) return; z.num = R.numbers(z.num, { patients: o }, z.num); keep(id, z); draw(); }

  // ---------- The left side ----------
  function state() {
    const s = $('rep-state'), id = theId(); if (!s) return; if (!rep().open || !id || (isDay(id) && !rep().date)) { s.textContent = ''; $('rep-save').disabled = true; return; } const z = load_(id); $('rep-save').disabled = isDay(id) ? !rep().data : !T;
    s.className = z.dirty || (z.mine || []).length ? 'bad' : ''; s.textContent = saving.has(id) ? 'Saving…' : (z.mine || []).length ? 'Some of your typing is not in the report' : z.dirty ? (z.wait ? 'No internet: kept on this laptop, sent by itself later' : 'Not saved online yet') : z.n ? 'Saved online' + (z.savedAt ? ', ' + R.when(z.savedAt) : '') : 'Never saved online';
  }
  const field = (z, k, l, hint, max, type) => { const v = R.box(z, k); return `<label for="rp-${esc(k)}">${esc(l)}</label>${max > 60 ? `<textarea id="rp-${esc(k)}" data-rk="${esc(k)}" rows="${max > 900 ? 5 : 2}" maxlength="${max}" placeholder="${esc(hint)}">${esc(v)}</textarea>` : `<input id="rp-${esc(k)}" data-rk="${esc(k)}" maxlength="${max}" ${max < 10 ? 'inputmode="numeric"' : ''} placeholder="${esc(hint)}" value="${esc(v)}" autocomplete="off">`}<div class="bk" data-bk="${esc(k)}">${back(z, k, type)}</div>`; };
  /** The app's own value of a box or a number, '' when it has none. */
  function own(z, k) {
    const n = z.num; if (!n || !n.peak) return ''; if ((n.auto || {})[k] !== undefined) return n.auto[k]; const e = R.edited(n, {}); if (k === 'n.total') return String(n.total); if (k === 'n.hours') return String(n.hours); if (k === 'n.peak') return String(n.peak.n); if (k === 'short') return R.shortWords(n);
    const [a, b, c] = k.split('.'); if (a === 'k') { const x = n.kinds.find((q) => q[0] === b); return x ? String(x[1]) : ''; } if (a === 'h') { const x = n.byHour.find((q) => String(q[0]) === b); return x ? String(x[1]) : ''; }
    if (a === 'p') { const x = e.places.find((q) => q.code === b); return x ? String(c === 'most' ? x.most : c === 'from' ? x.fromT : x.toT) : ''; } return '';
  }
  const back = (z, k) => { const a = own(z, k); return z.v[k] === undefined || (!a && !NUM.test(k)) ? '' : `<button type="button" data-back="${esc(k)}">Use the app’s own: ${esc(a || 'nothing')}</button>`; }, NUM = /^(short$|[nkhp]\.)/;
  const val = (z, k) => (z.v[k] !== undefined ? z.v[k] : own(z, k));
  const num = (z, k, l, max = 5) => `<div><label for="rp-${esc(k)}">${esc(l)}</label><input id="rp-${esc(k)}" data-rk="${esc(k)}" maxlength="${max}" ${max < 10 ? 'inputmode="numeric"' : ''} value="${esc(val(z, k))}" autocomplete="off"><div class="bk" data-bk="${esc(k)}">${back(z, k)}</div></div>`;
  const hr = (h) => (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
  let fold = {};
  const folded = (id, title, html) => `<details data-fold="${id}"${fold[id] ? ' open' : ''}><summary>${esc(title)}</summary>${html}</details>`;
  const line = (id, t, k, l, max, area, extra = '') => (x) => `<label for="${id}-${x.id}-${k}">${l}</label>${area ? `<textarea id="${id}-${x.id}-${k}" data-row="${t}" data-id="${esc(x.id)}" data-f="${k}" rows="2" maxlength="${max}">${esc(x[k] || '')}</textarea>` : `<input id="${id}-${x.id}-${k}" data-row="${t}" data-id="${esc(x.id)}" data-f="${k}" maxlength="${max}" value="${esc(x[k] || '')}" autocomplete="off" ${extra}>`}`;
  function mineBox(z) {
    const l = z.mine || []; if (!l.length) return ''; const say = (u) => (u.t === 'inc' ? 'Incident' + (u.gone ? ' that you removed' : '') : u.t === 'exp' ? 'Expense' + (u.gone ? ' that you removed' : '') : LABEL[u.k] || 'Number'), val_ = (u) => (u.t === 'inc' ? [u.to.time, u.to.place, u.to.what, u.to.done].filter(Boolean).join(' · ') : u.t === 'exp' ? [u.to.what, u.to.amount].filter(Boolean).join(' · ') : u.gone ? '(empty)' : u.to || '(empty)');
    return `<div class="note warn" id="rep-mine"><b>${esc(((z.other || {}).who) || 'Another officer')} saved this report${z.other && z.other.at ? ' on ' + esc(R.when(z.other.at)) : ''}, after it was opened here.</b><br>That version is shown now. This is what was typed here and is not in it:${l.map((u, i) => `<div class="rline"><b>${esc(say(u))}</b><br>${esc(val_(u))}<br><button type="button" data-put="${i}">${u.gone && u.t !== 'v' ? 'Remove it again' : 'Put it in'}</button></div>`).join('')}<div class="rline"><button type="button" class="dark" id="rep-putall">Put all of it in</button> <button type="button" id="rep-drop">Leave all of it out</button></div></div>`;
  }
  function daySide() {
    const r = rep(), id = r.date, z = load_(id), d = r.data, days = D.repDays(), n = z.num, X = (k) => { const b = BOXES.find((q) => q[0] === k); return field(z, ...b); };
    const f = [line('ri', 'inc', 'time', 'Time', 9), line('ri', 'inc', 'place', 'Place', 22, false, 'list="rep-places"'), line('ri', 'inc', 'what', 'What happened (no names)', 300, true), line('ri', 'inc', 'done', 'What was done, and the result', 300, true)], g = [line('re', 'exp', 'what', 'What', 60), line('re', 'exp', 'amount', 'Pesos', 12, false, 'inputmode="decimal"')];
    return `<label for="rp-day">Which day?</label><select id="rp-day">${days.map((x) => `<option value="${x.ymd}"${x.ymd === id ? ' selected' : ''}>${esc(x.title)}</option>`).join('')}</select>
    ${r.busy ? '<p class="muted">Getting the numbers…</p>' : ''}${r.error ? `<p class="err">${esc(r.error)}</p>` : ''}${mineBox(z)}
    ${d ? (d.notes || []).map((x) => `<div class="note warn">${esc(x)}</div>`).join('') : ''}${problem ? `<div class="note warn">${esc(problem)}</div>` : ''}<div id="rep-pat"></div><div id="rep-fit"></div>
    ${d && r.old ? `<p class="rhint">The numbers of this day were counted on ${esc(R.when(n.made))}. To count them again, press Refresh the numbers.</p>` : ''}
    <p class="rhint">The app fills in its own numbers. You can change everything, and a refresh never changes what you typed.<br><b>No patient names.</b><br>An empty box prints “Not recorded”.</p>
    ${['overall', 'patients', 'hospital', 'cases'].map(X).join('')}
    <label>Incidents</label><p class="rhint">${R.incidents(z).length ? 'A death is written here too. No names.' : 'None added: the paper says “None reported”. A death is written here too, with no name.'}</p>
    ${z.inc.map((x, i) => `<div class="rrow"><b>Incident ${i + 1}</b><div class="rduo"><div>${f[0](x)}</div><div>${f[1](x)}</div></div>${f[2](x)}${f[3](x)}<button type="button" data-del="inc" data-id="${esc(x.id)}">Remove this incident</button></div>`).join('')}
    <button type="button" id="rep-inc">+ Add an incident</button><datalist id="rep-places">${D.places().map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
    ${X('supplies')}
    <label>Expenses</label>${z.exp.map((x) => `<div class="rrow"><div style="display:grid;grid-template-columns:1fr 110px;gap:8px"><div>${g[0](x)}</div><div>${g[1](x)}</div></div><button type="button" data-del="exp" data-id="${esc(x.id)}">Remove</button></div>`).join('')}<p class="rhint" id="rep-sum">${sum(z)}</p><button type="button" id="rep-exp">+ Add an expense</button>
    ${['remarks', 'needed', 'nextnote', 'preparedBy'].map(X).join('')}
    ${d && n ? folded('num', 'Change a number of the app', `<div class="rduo">${num(z, 'n.total', 'Volunteers')}${num(z, 'n.hours', 'Volunteer hours', 6)}${num(z, 'n.peak', 'Most on duty at once')}</div>`
      + folded('kinds', 'Who served', `<div class="rduo">${n.kinds.map((k) => num(z, 'k.' + k[0], k[0])).join('')}</div>`) + folded('hours', 'On duty in each hour', `<div class="rduo">${n.byHour.map((h) => num(z, 'h.' + h[0], hr(h[0]))).join('')}</div>`)
      + folded('places', 'Stations and posts', `<label for="rp-short">Below the minimum team</label><textarea id="rp-short" data-rk="short" rows="3" maxlength="400" placeholder="Empty: every place kept its minimum team">${esc(val(z, 'short'))}</textarea><div class="bk" data-bk="short">${back(z, 'short')}</div>${n.places.map((p) => `<div class="rrow"><b>${esc(p.name)}</b><div class="rtri">${num(z, 'p.' + p.code + '.from', 'From', 12)}${num(z, 'p.' + p.code + '.to', 'To', 12)}${num(z, 'p.' + p.code + '.most', 'Most')}</div></div>`).join('')}`)) : ''}`;
  }
  const sum = (z) => { const l = R.expenses(z), n = l.map((x) => R.number(x.amount)), bad = l.filter((x, i) => n[i] === null).length; return l.length ? 'Together ' + esc(R.peso(n.reduce((a, x) => a + (x || 0), 0))) + (bad ? '. ' + bad + (bad === 1 ? ' has' : ' have') + ' no amount in numbers.' : '') : 'None added.'; };
  /** Draws everything again, and puts the cursor back where it was. */
  function draw() {
    if (!rep().open) return; const side = $('rep-side'), a = document.activeElement, at = a && side.contains(a) && a.id ? [a.id, a.selectionStart, a.selectionEnd] : null, top = side.scrollTop;
    side.innerHTML = rep().tour ? tourSide() : daySide(); side.scrollTop = top; if (at && $(at[0])) { $(at[0]).focus({ preventScroll: true }); try { $(at[0]).setSelectionRange(at[1], at[2]); } catch (e) { /* not a text box */ } }
    wire(side); state(); paper(); if (!rep().tour && rep().data && window.SLSCIDash) window.SLSCIDash.report($('rep-pat'), rep().date);
  }
  function wire(side) {
    const id = theId(), on = (sel, ev, fn) => side.querySelectorAll(sel).forEach((e) => { e[ev] = () => fn(e); }), again = (fn) => { const z = load_(id); fn(z); touch(id, z); draw(); };
    on('details', 'ontoggle', (e) => { fold[e.dataset.fold] = e.open; });
    on('[data-rk]', 'oninput', (e) => { const k = e.dataset.rk, z = load_(id), v = e.value.trim(), a = own(z, k); if (v === a) { delete z.v[k]; delete z.by[k]; } else { z.v[k] = v; z.by[k] = name(); if (NUM.test(k) && k !== 'short' && !v) { delete z.v[k]; delete z.by[k]; } } touch(id, z); const b = [...side.querySelectorAll('[data-bk]')].find((x) => x.dataset.bk === k); if (b) { b.innerHTML = back(z, k); backs(b); } });
    const backs = (el) => el.querySelectorAll('[data-back]').forEach((b) => { b.onclick = () => again((z) => { delete z.v[b.dataset.back]; delete z.by[b.dataset.back]; }); }); backs(side);
    on('[data-row]', 'oninput', (e) => { const z = load_(id), t = e.dataset.row, x = z[t].find((q) => q.id === e.dataset.id); if (!x) return; x[e.dataset.f] = e.value.trim(); z.by[t] = name(); if (!(t === 'inc' ? R.incidents(z) : R.expenses(z)).length) delete z.by[t]; touch(id, z); if ($('rep-sum')) $('rep-sum').innerHTML = sum(z); });
    on('[data-del]', 'onclick', (e) => { const t = e.dataset.del, z = load_(id), x = z[t].find((q) => q.id === e.dataset.id), go = () => again((y) => { y[t] = y[t].filter((q) => q.id !== e.dataset.id); if (!y[t].length) delete y.by[t]; }); if (x && (t === 'inc' ? R.INC.slice(1) : R.EXP).some((k) => x[k])) D.ask(t === 'inc' ? 'Remove this incident?' : 'Remove this expense?', [x.time, x.place, x.what, x.amount].filter(Boolean).join(' · '), 'Remove', go); else go(); });
    const add = (b, t, x, f) => { if ($(b)) $(b).onclick = () => { const i = R.newId(), z = load_(id); z[t].push(Object.assign({ id: i }, x())); keep(id, z); draw(); $((t === 'inc' ? 'ri-' : 're-') + i + '-' + f).focus(); }; };
    add('rep-inc', 'inc', () => ({ time: id === D.today() ? R.hhmm(Date.now()) : '', place: '', what: '', done: '' }), 'time'); add('rep-exp', 'exp', () => ({ what: '', amount: '' }), 'what');
    if ($('rp-day')) $('rp-day').onchange = () => { leave(rep().date); rep().date = $('rp-day').value; loadDay(); };
    on('[data-put]', 'onclick', (e) => again((z) => { R.putIn(z, z.mine.splice(+e.dataset.put, 1)[0]); }));
    if ($('rep-putall')) $('rep-putall').onclick = () => again((z) => { z.mine.forEach((u) => R.putIn(z, u)); z.mine = []; });
    if ($('rep-drop')) $('rep-drop').onclick = () => D.ask('Leave your typing out?', 'What was typed here, and is not in the report, is deleted.', 'Leave it out', () => { const z = load_(id); z.mine = []; keep(id, z); draw(); });
    if ($('rep-work')) $('rep-work').onclick = workOut; if ($('rp-year')) $('rp-year').onchange = () => { leave('tour-' + year); year = $('rp-year').value; T = null; loadTour(); };
  }

  // ---------- The paper ----------
  /** Puts blocks on sheets of A4, as many as are needed. first = the sheet that is there already, or null to begin a new one. */
  function sheets(blocks, first, head) {
    const all = first ? [first] : []; let page = first;
    const room = () => { const r = page.getBoundingClientRect(), l = page.lastElementChild.getBoundingClientRect(); return l.bottom <= r.bottom - r.height * 0.04; };
    const fresh = () => { const p = document.createElement('article'); p.className = 'a4 flow'; p.innerHTML = head; $('rep-view').append(p); all.push(p); page = p; }, el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
    if (!page) fresh();
    for (const b of blocks) {
      if (b.html) { const e = el(b.html), alone = page.children.length < 2; page.append(e); if (!room() && !alone) { e.remove(); fresh(); page.append(e); } continue; }
      let body = null, sec = null, some = false; const begin = () => { sec = el(`<section><h2>${esc(b.title)}${some ? ', continued' : ''}</h2>${b.plain ? '<div></div>' : `<table class="${b.cls || ''}"><thead><tr>${b.head}</tr></thead><tbody></tbody></table>`}</section>`); page.append(sec); body = sec.querySelector('tbody') || sec.querySelector('div'); };
      begin(); for (const r of b.rows) { body.insertAdjacentHTML('beforeend', r); if (room()) { some = true; continue; } const only = body.children.length === 1; if (only && page.children.length <= 2) { some = true; continue; }          // longer than a whole sheet: it is cut, never lost in the report itself
        const last = body.lastElementChild; last.remove(); if (only) sec.remove(); fresh(); begin(); body.append(last); some = true; }
      if (b.note) sec.insertAdjacentHTML('beforeend', `<p class="note1">${esc(b.note)}</p>`);
    }
    if (all.length > 1) all.forEach((p, i) => { if (!p.querySelector('.pg') && p.classList.contains('flow')) p.insertAdjacentHTML('beforeend', `<div class="pg">Page ${i + (first ? 1 : 2)} of ${all.length + (first ? 0 : 1)}</div>`); });
    return all;
  }
  function paper() {
    const p = $('rep-page'); document.querySelectorAll('#rep-view > .a4').forEach((x) => x.remove()); p.className = ''; $('rep-print').disabled = rep().tour ? !T : !rep().data;
    if (rep().tour) { if (!T) { p.innerHTML = ''; return; } const z = load_(theId()); p.className = 'flow'; p.innerHTML = R.tourHead(T, soFar()); sheets(R.tourBlocks(T, z, Date.now()), p, `<header><div><p>${soFar() ? 'Tour of Duty report, so far' : 'End of Tour of Duty report'}, ${esc(year)}</p></div></header>`); return; }
    if (!rep().data) { p.innerHTML = ''; return; } const z = load_(rep().date); if (!z.num) return; const all = R.incidents(z).length; let fit = all; const over = () => p.scrollHeight - p.clientHeight > 1;
    p.innerHTML = R.dayPage(z, Date.now(), fit); while (over() && fit > 0) { fit = Math.min(fit - 1, 12); p.innerHTML = R.dayPage(z, Date.now(), fit); }
    const long = over(); $('rep-fit').innerHTML = long ? '<div class="note warn" id="rep-long">This doesn\'t fit on one page. Shorten a text box, please.</div>' : ''; if (fit < all) sheets(R.more(z, fit), null, R.moreHead(z));
  }
  async function print() {
    if ($('rep-long')) { toast('It doesn\'t fit on one page yet. Shorten a text box first.'); return; } const id = theId(); await Promise.race([save(id), new Promise((ok) => setTimeout(ok, 5000))]); if (!open(id)) return;
    if ((load_(id).mine || []).length) { draw(); toast('Look at your typing on the left first: it is not in the report.'); return; } paper(); document.title = isDay(id) ? 'Daily operations report ' + id : 'Tour of Duty report ' + year; window.print(); D.title();
  }

  // ---------- The whole Tour of Duty ----------
  const tourDays = () => { const old = year !== yearNow && (load_('tour-' + year).num || {}).days; return old ? old.map((d) => ({ day: d[0], name: d[1] })) : D.repDays().map((x) => ({ day: x.ymd, name: '' })); };
  const soFar = () => { const l = (D.data() || {}).lastDutyDay || ''; return !!T && T.days.some((d) => d.day === D.today()) ? l > D.today() || T.open.includes(D.today()) : l > D.today() && yearNow === year; };
  function build() {
    const z = load_('tour-' + year), kept = (z.num || {}).work || {}; T = R.tour(year, tourDays().map((d) => { const s = seen[d.day], r = s ? R.unpack(s.text) : null, w = work[d.day] || (!r ? kept[d.day] : null); return { day: d.day, name: d.name, r, num: w || null, at: s ? s.at : 0 }; }));
    const w = {}; T.days.forEach((d) => { const x = work[d.day] || kept[d.day]; if (d.from === 'records' && x) w[d.day] = x; });
    z.num = { year, made: new Date().toISOString(), days: T.days.map((d) => [d.day, d.name]), sum: { people: T.people, hours: T.hours, patients: T.patients, hospital: T.hospital, expenses: T.expTotal }, work: w }; keep('tour-' + year, z);
  }
  async function loadTour() {
    const r = rep(), mine = ++newest, here = () => mine === newest && r.open && rep().tour; r.busy = true; r.error = ''; T = null; draw(); const today = D.today();
    try {
      if (!tourDays().length && !tours.length && !D.online()) throw new Error('There is no report yet: the first duty day has not come.'); if (!D.online()) throw new Error(navigator.onLine ? 'Sign in again to open this report.' : 'No internet. This report needs the saved daily reports. What you typed is kept on this laptop.');
      await D.send(); const b = await D.bridge(), y = await b.reportYear(); if (y && y !== yearNow) { if (year === yearNow) year = y; yearNow = y; } await flush(true); tours = await b.readTours(); if (!here()) return;
      if (!tourDays().length && !tours.some((t) => t.id === 'tour-' + year)) { if (!tours.length) throw new Error('There is no report yet: the first duty day has not come.'); if (!tours.some((t) => t.id === 'tour-' + year)) year = tours[tours.length - 1].id.slice(5); }
      const id = 'tour-' + year, doc = tours.find((t) => t.id === id) || null; let z = load_(id); if (doc && doc.n > z.n) take(id, z, doc); else if (!doc && z.n) { z.n = 0; z.base = null; z.savedAt = 0; z.dirty = R.typed(z); keep(id, z); }
      const days = tourDays(); (await b.readReports(days.map((d) => d.day))).forEach((x, i) => { seen[days[i].day] = x; }); if (!here()) return;
      if (days.some((d) => d.day === today)) { const old = seen[today] && (R.unpack(seen[today].text) || {}).num; work[today] = R.small(R.numbers(await b.reportDay(today), {}, old)); }                // today costs nothing: this laptop has it already
      if (!me) me = (await b.access().catch(() => ({}))).name || ''; build(); if (!here()) return; r.busy = false; draw(); const l = todo(); cost = null; if (l.length) { cost = await b.reportCost(l).catch(() => null); if (here()) draw(); }
    } catch (e) { if (!here()) return; r.busy = false; r.error = String(e.message).replace(/\.?$/, '.'); draw(); }
  }
  /** Earlier days without good numbers: never saved, or saved while people were still on duty. */
  const todo = () => (T ? T.days.filter((d) => d.day < D.today() && (d.total === null || (d.open && !work[d.day]))).map((d) => d.day) : []);
  async function workOut() {
    const r = rep(), mine = newest, l = todo(); if (!D.online()) { toast('No internet. Try again later.'); return; } r.busy = true; draw();
    try { const b = await D.bridge(), s = (D.data() || {}).logistics ? await b.reportSupplies(l).catch(() => null) : null; for (const d of l) { const old = seen[d] && (R.unpack(seen[d].text) || {}).num; work[d] = R.small(R.numbers(await b.reportDay(d), s ? { supplies: s[d] } : {}, old)); } if (mine !== newest) return; build(); const z = load_('tour-' + year); z.dirty = true; z.at = Date.now(); keep('tour-' + year, z); }
    catch (e) { if (mine === newest) r.error = 'Not finished: ' + String(e.message).replace(/\.?$/, '.') + ' Press the button again.'; }
    if (mine === newest) { r.busy = false; draw(); }
  }
  function tourSide() {
    const r = rep(), z = load_('tour-' + year), l = todo(), ys = [...new Set([yearNow, year, ...tours.map((t) => t.id.slice(5))])].sort().reverse(), said = T ? T.days.filter((d) => seen[d.day]).map((d) => [d.day, R.unpack(seen[d.day].text)]).filter((x) => x[1] && (x[1].v.overall || x[1].v.remarks)) : [];
    return `${ys.length > 1 ? `<label for="rp-year">Which year?</label><select id="rp-year">${ys.map((y) => `<option${y === year ? ' selected' : ''}>${esc(y)}</option>`).join('')}</select>` : ''}${r.busy ? '<p class="muted">Putting the days together…</p>' : ''}${r.error ? `<p class="err">${esc(r.error)}</p>` : ''}${mineBox(z)}
    <p class="rhint">This report puts all duty days together from the saved daily reports. To correct a day, open its daily report.<br>You only type the texts below.<br><b>No patient names.</b></p>
    ${T ? `<label>Daily reports</label>${T.days.map((d) => `<div class="rline"><b>${esc(R.shortDay(d.day))}</b><br>${d.from === 'saved' ? 'Saved' + (d.at ? ' ' + esc(R.when(d.at)) : '') + (d.by ? ' by ' + esc(d.by) : '') + (d.open ? '.<br>People were still on duty.' : '') : d.from === 'records' ? 'Never saved.<br>Numbers from the app’s records.' : 'Never saved.<br>No numbers yet.'}</div>`).join('')}` : ''}
    ${l.length ? `<div class="note warn"><b>${l.length === 1 ? 'One day has' : l.length + ' days have'} no complete numbers.</b><br>The app can work them out from its own records.${cost ? `<br>This reads about ${cost.toLocaleString('en-US')} records. Everyone together has 50,000 free ones a day.` : ''}<br><button type="button" id="rep-work" style="margin-top:6px"${r.busy ? ' disabled' : ''}>Work out ${l.length === 1 ? 'this day' : 'these days'}</button></div>` : ''}
    ${R.TOUR_BOXES.map((b, i) => field(z, ...b) + (!i && said.length ? folded('said', 'What the daily reports said', said.map(([d, x]) => `<div class="rline"><b>${esc(R.shortDay(d))}</b>${[x.v.overall, x.v.remarks].filter(Boolean).map((t) => '<br>' + esc(t)).join('')}</div>`).join('')) : '')).join('')}`;
  }

  // ---------- Closing ----------
  /** Going away from a report: what was typed is saved. Also when only the numbers changed since the last save. */
  function leave(id) {
    if (!id || D.isPass()) return; const z = load_(id), later = isDay(id) && z.n > 0 && z.num && z.part && JSON.stringify([z.num.total, z.num.made]) !== z.part && id === D.today();
    if (z.dirty || later) save(id).then((r) => { if (r === 'newer') toast(newerText(id) + ' Open the report again: your typing is kept.'); else if (r !== 'saved' && r !== 'wait') toast('The report is NOT saved online: ' + r); });
  }
  const closed = () => { newest++; const id = theId(); leave(id); };
  return { open: start, load, draw, press, print, patients, flush, closed };
}
