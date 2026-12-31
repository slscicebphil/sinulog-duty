/*
 * summary-page.js: the page Summary of the dashboard: the live results of the whole Tour of Duty. Loaded only when the page is opened (tools/summary.js).
 *
 * TO TAKE IT OUT: delete lib/summary-page.js, tools/summary.js and checks/summary.py, the line of summary.js and the name of this file in tools/build.js, and the block "The Summary
 * page" at the end of lib/bridge.js. The button is then gone, and the reports stay as they are.
 *
 *  - READ ONLY. It never saves anything online. The last picture is kept on this laptop (summary), for a moment with no internet.
 *  - No second way of counting: numbers(), edited(), tour(), tourBlocks(), left() and changes() of lib/reports.js do it, so it says the same as the Tour of Duty report.
 *  - Reads: when the page opens, and with Refresh: one for each duty day so far, and one for the Tour of Duty report. Then nothing. Today follows by itself from what this laptop has already.
 *    Logistics and the patient records are followed as when a daily report is opened: the first time their records are read, after that only new ones.
 *  - The part "Whole Tour of Duty" uses for today what the Tour of Duty report uses: the live people and hours, and the patients and supplies of the last count of the daily report.
 */
import * as R from './reports.js';
const KEEP = 2, PATIENTS_MS = 20000, LIVE_MS = 3000;                                            // KEEP = the shape of what is kept; raise it when it changes
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

/** D: what the dashboard lends (tools/summary.js). */
export function connect(D) {
  const { $, esc } = D, sum = () => D.sum(); const LOST = /^(No internet|Sign in again)/; let tried = 0, turn = 0, busy = false, problem = '', timer = 0, lastLive = 0, working = false, again = false;
  const days = () => D.dutyDays().filter((x) => !x.test).map((x) => x.ymd).sort(), today = () => D.today(), body = () => $('sum-body'), fmt = (n) => Number(n).toLocaleString('en-US');
  const said = (t) => (!t ? '' : new Date(t + 28800000).toISOString().slice(0, 10) === new Date(Date.now() + 28800000).toISOString().slice(0, 10) ? R.hhmm(t) : R.when(t));

  // ---------- Reading ----------
  function open() { problem = ''; const s = sum(); if (!s.data) { const k = D.store.get('summary', null); s.data = k && k.v === KEEP ? { view: k, old: true } : {}; } draw(); return load(); }
  /** The saved reports, once. Never on a timer. */
  async function load() {
    const mine = ++turn, here = () => mine === turn && sum().open; if (!D.data()) { draw(); return; }
    if (!D.online()) { problem = navigator.onLine ? 'Sign in again to get the newest figures.' : 'No internet.'; await live(); return; }
    const list = days().filter((d) => d <= today()); problem = ''; busy = true; tried = Date.now(); draw();
    try {
      const b = await D.bridge(); if (!list.length) { sum().data = {}; return; }
      const year = (await b.reportYear()) || today().slice(0, 4), docs = await b.readReports(['tour-' + year, ...list]), now = list.includes(today()) ? await b.reportDay(today()) : null; if (!here()) return;
      const doc = docs[0], own = D.store.get('report.tour-' + year, null) || {}, num = doc && doc.n > (own.n || 0) ? (R.unpack(doc.text) || {}).num : own.num;          // the days that were worked out from the records, as the Tour of Duty report takes them
      const seen = {}; list.forEach((d, i) => { const x = docs[i + 1]; seen[d] = x ? { r: R.unpack(x.text), at: x.at } : null; });
      sum().data = Object.assign({}, sum().data, { year, list, seen, work: (num || {}).work || {}, read: Date.now(), pat: now ? now.patients : null });
      if (now) await live(true); if (here()) await modules(b);
    } catch (e) { if (here()) problem = e.code === 'NO_SIGNAL' || /reach Firebase|No connection/.test(e.message || '') ? 'No internet.' : String(e.message || 'The figures could not be loaded').replace(/\.?$/, '.'); }
    finally { if (mine === turn) busy = false; if (here()) await live(true); }
  }
  /** Logistics and the patient records of today, only while they are ON. */
  async function modules(b) {
    const d = D.data(), s = sum().data; if (!s) return;
    if (d.logistics && b.reportKits) { try { const k = await b.reportKits(s.list); s.stock = k[today()] || null; s.kits = [].concat(...s.list.map((q) => (R.left({ kits: k[q].kits }).find((i) => i.k === 'kits') || { kits: [] }).kits)).filter((q, i, a) => a.findIndex((y) => y[0] === q[0]) === i); s.stockBad = false; } catch (e) { s.stockBad = true; } } else s.stock = s.kits = null;
    const P = window.SLSCIDash, over = $('slsci-patients');
    if (!d.patients || s.list[s.list.length - 1] !== today()) s.live = null;
    else if (P && P.numbers && (!s.liveAt || Date.now() - s.liveAt > PATIENTS_MS) && !(over && over.style.display !== 'none')) { s.liveAt = Date.now(); try { s.live = await P.numbers(today()); } catch (e) { /* the last count stays */ } }
  }
  /** After every refresh of the dashboard: only what is on this laptop already. */
  function follow() {
    if (!sum().open) return; const s = sum().data;
    if (LOST.test(problem) && D.online() && !busy) { if (s && s.list) problem = ''; else if (Date.now() - tried > 20000) { load(); return; } }          // the internet is back. Without the reports they are read now, at most once in 20 seconds
    clearTimeout(timer); timer = setTimeout(() => live(), Math.max(60, lastLive + LIVE_MS - Date.now()));
  }
  async function live(quick) {
    if (working) { again = !quick || again; if (!quick) return; while (working) await new Promise((ok) => setTimeout(ok, 40)); } if (!sum().open) return; working = true; lastLive = Date.now();
    try {
      const s = sum().data; if (!s || !s.list || !D.data()) return; const mine = turn, new_ = days().filter((d) => d <= today()).pop();
      if (new_ !== s.list[s.list.length - 1]) { if (!busy && D.online()) setTimeout(() => { if (sum().open && !busy) load(); }, 0); return; }          // midnight: the next duty day began
      let x = null, L = []; if (new_ === today()) { const b = await D.bridge(); if (!quick) await modules(b); x = await b.summaryToday(); L = D.live(); if (mine !== turn && !quick) return; }
      if (sum().data !== s || !sum().open) return; build(s, x, L);
    } catch (e) { if (!problem) problem = D.online() ? 'The figures could not be brought up to date. Press Refresh.' : 'No internet.'; }
    finally { working = false; draw(); if (again) { again = false; follow(); } }
  }

  // ---------- Putting it together ----------
  function build(s, x, L) {
    const td = today(), rs = {}, row = s.seen[td], r = (row && row.r) || { v: {}, by: {}, inc: [], exp: [], num: null };
    // The same as build() in lib/reports-page.js: an issued report counts as it was issued; today from the records; a day that was never saved as it was worked out there
    const T = R.tour(s.year, s.list.map((d) => { const k = s.seen[d], q = k && k.r, w = R.lastOf(q) ? null : d === td && x ? R.small(R.numbers(Object.assign({}, x, s.pat ? { patients: s.pat } : {}), {}, (q || {}).num)) : !q ? s.work[d] : null; rs[d] = q; return { day: d, name: '', r: q || null, num: w || null, at: k ? k.at : 0 }; }));
    let now = null, num = null;
    if (x) {
      num = R.numbers(x, { patients: s.live || undefined, supplies: s.stock || undefined }, r.num); if (!s.live && s.pat && num.auto.visits === undefined) num = R.numbers(Object.assign({}, x, { patients: s.pat }), { supplies: s.stock || undefined }, r.num);
      const z = { v: r.v, num }, e = R.edited(num, r.v), on = !!D.data().patients;
      now = { day: td, name: x.name, number: x.number, of: x.of, on: L.length, total: e.total, hours: e.hours, average: e.average, peak: e.peak.n, peakAt: e.peak.at ? R.hhmm(e.peak.at) : '', patients: on ? { visits: R.box(z, 'visits'), people: R.box(z, 'patients'), hospital: R.box(z, 'hospital'), least: num.paper > 0 && !r.v.patients } : null,
        supplies: D.data().logistics ? { list: (s.stock && s.stock.used) || [], bad: !!s.stockBad, known: !!s.stock } : null, low: D.below() };
    }
    const jobs = T.days.map((d) => { const q = rs[d.day], e = R.lastOf(q), is = d.day === td, l = is && num ? R.left(num).filter((i) => i.k !== 'kits' && i.k !== 'still').map((i) => i.paper) : (T.left.find((i) => i[0] === d.day) || [0, []])[1];
      const moved = e ? (is && num ? R.changes(e.r, Object.assign({}, q, { num: R.numbers(x, { patients: s.live || undefined, supplies: s.stock || undefined }, q.num) })) : R.changes(e.r, q)).length : 0; return { day: d.day, is, ver: d.ver, saved: d.from === 'saved', none: d.total === null, moved: moved > 0, left: l }; }).filter((j) => !j.ver || j.moved || j.left.length);
    const still = num ? R.left(num).find((i) => i.k === 'still') : null;
    // Only numbers and names of places and things are kept: no typed texts, and no names of people
    ['inc', 'exp', 'supplyText'].forEach((k) => { T[k] = []; }); const paid = T.days.some((d) => d.expenses !== null); T.days.forEach((d) => { delete d.by; });
    s.view = { v: KEEP, year: s.year, T, paid, now, jobs, still: still ? num.still : 0, kits: s.kits || [], asOf: x ? D.data().fetchedAt : s.read, read: s.read, last: days().pop(), next: days().find((d) => d > td) || '' }; s.old = false; D.store.set('summary', s.view);
  }

  // ---------- The page ----------
  const NR = '<b class="nr">Not recorded</b>', card = (l, n, t) => `<div class="s-card"><span>${esc(l)}</span>${n === '' || n === null || n === undefined ? NR : `<b>${esc(/^\d+$/.test(n) ? fmt(n) : n)}</b>`}<small>${esc(t || '')}</small></div>`;
  const box = (id, title, html) => `<section class="s-box" id="${id}"><h3>${esc(title)}</h3>${html}</section>`;
  function part1(m) {
    const n = m.now, td = today(); if (!n) return `<h3 class="sec">Today</h3><div class="s-status">Today is not a duty day, so nothing is counted today. ${m.next ? 'The next duty day is ' + esc(R.longDay(m.next)) + '.' : 'The last duty day was ' + esc(R.longDay(m.last)) + '.'}</div>`;
    const p = n.patients, least = p && p.least && p.people !== '' ? 'at least ' : '';
    return `<h3 class="sec">${n.day === td ? 'Today' : 'The last day known here'}: ${esc(R.longDay(n.day))}${n.name ? ', ' + esc(n.name) : ''}<small>Duty day ${n.number} of ${n.of}</small></h3>
    <div class="s-cards" id="sum-now">${card('On duty now', n.on, 'timed in at this moment')}${card('Served today', n.total, 'each person counted once')}${card('Volunteer hours', n.hours, 'so far, ' + n.average + ' on average')}${card('Peak on duty', n.peak, n.peakAt ? 'at ' + n.peakAt : '')}
    ${p ? card('Patient visits', p.visits, p.hospital ? p.hospital + ' taken to hospital' : '') + card('Individuals', p.people === '' ? '' : least + p.people, 'one person can have several visits') : ''}</div>
    <div class="s-grid">${box('sum-low', 'Below the minimum team now', n.low.length ? `<ul class="s-list">${n.low.map((q) => `<li><button type="button" data-go="place" data-k="${esc(q.code)}"><b>${esc(q.name)}</b><span>${esc(q.text)}</span></button></li>`).join('')}</ul>` : '<p>No active place is below its minimum team.</p>')}
    ${n.supplies ? box('sum-used', 'Supplies used today', n.supplies.bad && !n.supplies.known ? '<p>The supplies could not be read. Press Refresh.</p>' : n.supplies.list.length ? items(n.supplies.list) : `<p>${n.supplies.known ? 'Nothing is counted as used yet.' : 'Reading Logistics…'}</p>`) : ''}</div>`;
  }
  const items = (l) => { const li = (q) => `<li><span>${esc(q[0])}</span><b>${fmt(q[1])}</b></li>`; return `<ul class="s-list s-num">${l.slice(0, 8).map(li).join('')}</ul>${l.length > 8 ? `<details data-more><summary>${l.length - 8} more</summary><ul class="s-list s-num">${l.slice(8).map(li).join('')}</ul></details>` : ''}`; };
  function part2(m) {
    const T = m.T, z = { v: {}, by: {}, num: null }, all = R.tourBlocks(T, z, Date.now()), by = (t) => all.find((q) => q.title === t), cards = all.find((q) => q.html && /class="cards"/.test(q.html)), busy_ = all.find((q) => q.html && /Busiest hours/.test(q.html)), table = (q, rows) => `<div class="s-tab"><table><thead><tr>${q.head}</tr></thead><tbody>${(rows || q.rows).join('')}</tbody></table></div>`, d = by('Each duty day'), s = by('Places short of people');
    const c = document.createElement('div'); c.innerHTML = cards.html; const four = [...c.querySelectorAll('.cards > div')].map((q) => q.innerHTML), names = { Volunteers: 'Individuals who served' };
    const rows = d.rows.slice(); rows[rows.length - 1] = rows[rows.length - 1].replace(/<td class="n">[^<]*<\/td><\/tr>$/, `<td class="n">${m.paid ? esc(R.peso(T.expTotal)) : '–'}</td></tr>`);          // the list of expenses itself is not kept here
    return `<h3 class="sec">Whole Tour of Duty ${m.last > today() || (m.now && m.now.day === m.last) ? 'so far' : ''}<small>${count(T.days.length, 'duty day')}. The same figures as in the Tour of Duty report</small></h3>
    <div class="s-cards" id="sum-all">${four.map((h) => `<div class="s-card">${h.replace(/<span>(\w+)<\/span>/, (q, n) => `<span>${names[n] || n}</span>`).replace(/<b>(\d{4,})<\/b>/, (q, n) => `<b>${fmt(n)}</b>`)}</div>`).join('')}${card('Expenses', m.paid ? R.peso(T.expTotal) : '', 'from the daily reports')}</div>
    ${m.now && (m.now.patients || m.now.supplies) && !(T.days[T.days.length - 1] || {}).ver ? '<p class="s-note">The patients and supplies of today are added here when the daily report of today is saved.</p>' : ''}
    ${box('sum-days', 'Each duty day', table(d, rows) + `<p class="s-note">${esc(d.note)}</p>`)}
    <div class="s-grid"><div class="s-col">${busy_ ? `<div class="s-box" id="sum-hours">${busy_.html}</div>` : ''}</div><div class="s-col">${box('sum-short', 'Stations and posts most often short of people', s.head ? table(s, s.rows.slice(0, 8)) + (s.rows.length > 8 ? `<p class="s-note">${s.rows.length - 8} more are in the Tour of Duty report.</p>` : '') : s.rows.join(''))}
    ${box('sum-supplies', 'Supplies used', T.supplies.length ? items(T.supplies) : '<p>None recorded.</p>')}</div></div>`;
  }
  function part3(m) {
    const go = (k, t, arg = '') => `<button type="button" data-go="${k}" data-k="${esc(arg)}">${esc(t)}</button>`, row = (t, l, b) => `<div class="s-job"><div><b>${esc(t)}</b>${l.map((q) => `<p>${esc(q)}</p>`).join('')}</div><div class="s-btns">${b}</div></div>`, out = [];
    m.jobs.forEach((j) => {
      const l = []; if (!j.ver) l.push(j.day === today() ? 'The report of today is not issued yet.' : j.saved ? 'The report is saved, but was never issued.' : 'No report is saved.'); if (j.none) l.push('Its figures are missing above. The Tour of Duty report can work them out.'); if (j.moved) l.push('The figures or texts have changed since Revision ' + j.ver + '.');
      if (j.left.length) { l.push(j.is ? 'Outstanding now:' : j.ver ? 'Status: Provisional. Outstanding when it was issued:' : j.saved ? 'Outstanding when it was last saved:' : 'Outstanding when its figures were worked out:'); l.push(...j.left); }
      out.push(row((j.day === today() ? 'Today, ' : '') + R.shortDay(j.day), l, go('day', 'Open the daily report', j.day) + (j.none ? go('tour', 'Open the Tour of Duty report') : ''))); });
    m.kits.forEach(([k, n, t]) => out.push(row(n, ['The inventory is not finished. ' + t + '.'], go('kit', 'Count this kit', k))));
    if (m.still) out.push(row(count(m.still, 'person is', 'people are') + ' still timed in from today', ['Time them out when they leave.'], go('people', 'Show the volunteers')));
    return `<h3 class="sec">Outstanding<small>${out.length ? count(out.length, 'item') : ''}</small></h3><div class="s-box" id="sum-todo">${out.join('') || '<p>Nothing is outstanding.</p>'}</div>`;
  }
  function draw() {
    if (!sum().open) return; const m = (sum().data || {}).view, el = body(), off = !D.online(), st = $('sum-state'), top = el.scrollTop, open_ = [...el.querySelectorAll('details')].map((q) => q.open), at = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.go ? [document.activeElement.dataset.go, document.activeElement.dataset.k] : null, first = days()[0] || '';
    $('sum-r').disabled = busy; $('sum-r').textContent = busy ? 'Loading…' : 'Refresh'; const old = off || problem || ((sum().data || {}).old && !busy); st.className = old ? 'bad' : '';
    if (D.data() && (!first || first > today())) { st.textContent = ''; el.innerHTML = `<div class="s-box s-empty" id="sum-empty"><h3>${first ? 'The Tour of Duty has not started yet' : 'No duty days are loaded yet'}</h3><p>${first ? 'It starts on <b>' + esc(R.longDay(first)) + '</b>.<br>From that day on, the results show here by themselves.' : 'An Admin loads them on the Admin page.'}</p><p>Practice records never count here.</p></div>`; return; }
    st.textContent = m ? 'Data as of ' + said(m.asOf) : '';
    if (!m) { el.innerHTML = `<div class="s-status${problem ? ' warn' : ''}">${esc(problem ? problem + ' Nothing is kept on this device yet. Open this page again when there is internet.' : 'Putting the figures together…')}</div>`; return; }
    el.innerHTML = (off || problem ? `<div class="s-status warn" id="sum-off">${esc(problem && !off ? problem : 'No internet.')} These figures are from ${esc(said(m.asOf))}. The daily reports were read at ${esc(said(m.read))}.</div>` : '') + part1(m) + part2(m) + part3(m);
    // On a phone every row of a table is a small block, and each number gets the name of its column
    el.querySelectorAll('.s-tab table').forEach((t) => { const h = [...t.querySelectorAll('th')].map((q) => q.textContent); t.querySelectorAll('tbody tr').forEach((r) => [...r.children].forEach((q, i) => { if (i) q.dataset.l = h[i]; q.removeAttribute('style'); })); });
    el.querySelectorAll('details').forEach((q, i) => { q.open = !!open_[i]; }); el.scrollTop = top; el.querySelectorAll('[data-go]').forEach((q) => { q.onclick = () => D.go(q.dataset.go, q.dataset.k); if (at && q.dataset.go === at[0] && q.dataset.k === at[1]) q.focus({ preventScroll: true }); });
  }
  return { open, load, follow, draw };
}
