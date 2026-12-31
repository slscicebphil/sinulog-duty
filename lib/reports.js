/*
 * reports.js: the daily report and the end-of-Tour-of-Duty report. Pure functions: no Firebase, no page. The screens are in lib/reports-page.js.
 *
 * TO TAKE THE REPORTS OUT: delete lib/reports.js, lib/reports-page.js and tools/reports.js, its lines in tools/build.js, and the last block of
 * lib/bridge.js. The dashboard then has the tracker's own daily report again, kept on the laptop only. What was saved stays in Firestore (reports/).
 *
 * reports/<day> and reports/tour-<year> hold { text, n, by, at }. text is this, as JSON:
 *   s: 2 · k: a new word for every save · who: name of who saved
 *   v:   { box: text }   ONLY what a person typed or changed. Everything else is the app's own number (num), so a refresh never touches what was typed.
 *        Keys: the boxes; n.total, n.hours, n.peak; k.<category>; h.<hour>; p.<place>.from|to|most; short (the sentence about the minimum team)
 *   by:  { box: name }   who typed it
 *   inc: [{ id, time, place, what, done }]      incidents, a death too. Never a patient's name
 *   exp: [{ id, what, amount }]                 expenses in pesos
 *   num: the app's numbers for the paper (as report() in lib/bridge.js gives them) and, for later statistics: ids (who served), patientHours,
 *        (ids is one text: SLV101 SLV102, without the year) short (places below their minimum), supplies and missing ([name, number]), auto (what the app fills in the boxes)
 *   The report of the whole Tour of Duty is worked out again from the daily reports every time. Its num: { days: [[day, name]], sum (totals), work: { day: numbers of a
 *   day that had no saved report, worked out from the records } }.
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'Asia/Manila', isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(String(d));
export const hhmm = (t) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(t));
export const when = (t) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' }).format(new Date(t)) + ', ' + hhmm(t);
export const longDay = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d + 'T00:00:00Z')).replace(/^(\w+) /, '$1, ');
export const shortDay = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(d + 'T00:00:00Z')).replace(',', '');
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's'), hour = (h) => (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
export const peso = (n) => 'PHP ' + (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
/** A typed number: "1,250.50", "PHP 850", "12". null = not a number. */
export const number = (x) => { const m = String(x == null ? '' : x).replace(/[,\s]/g, '').match(/^(?:php|₱|p)?(\d+(?:\.\d+)?)$/i); return m ? +m[1] : null; };
export const newId = () => Math.random().toString(36).slice(2, 9);
export const MAX = 60000;

// ---------- What is typed ----------
export const INC = ['time', 'place', 'what', 'done'], EXP = ['what', 'amount'];
const filled = (row, keys) => keys.some((k) => String(row[k] || '').trim());
export const incidents = (r) => (r.inc || []).filter((x) => filled(x, INC.slice(1)));          // only a time is not an incident yet
export const expenses = (r) => (r.exp || []).filter((x) => filled(x, EXP));
export const blank = () => ({ s: 2, n: 0, v: {}, by: {}, inc: [], exp: [], num: null });
/** Whatever was kept on this laptop -> the present shape. Before 0.12 it had no s: three fixed incidents and one box for expenses. */
export function fromKept(x) {
  if (!x || typeof x !== 'object') return blank();
  if (x.s === 2) return Object.assign(blank(), x);
  const z = blank(); Object.keys(x.v || {}).forEach((k) => { if (x.v[k] && k !== 'noInc' && k !== 'expenses') { z.v[k] = String(x.v[k]); if (x.by && x.by[k]) z.by[k] = x.by[k]; } });
  (x.inc || []).forEach((i, n) => { if (i && filled(i, INC.slice(1))) z.inc.push(Object.assign({ id: 'old' + n }, i)); }); if (z.inc.length && x.by && x.by.inc) z.by.inc = x.by.inc;
  const e = String((x.v || {}).expenses || '').trim();
  if (e) { const m = e.match(/^(?:PHP|₱|P)\s*([\d,]+(?:\.\d+)?)[,:]?\s+(.+)$/i); z.exp.push(m ? { id: 'old', what: m[2], amount: m[1].replace(/,/g, '') } : { id: 'old', what: e, amount: '' }); if (x.by && x.by.expenses) z.by.exp = x.by.expenses; }
  z.dirty = typed(z); return z;
}
export const typed = (z) => Object.keys(z.v).length > 0 || incidents(z).length > 0 || expenses(z).length > 0;
/** The text of reports/<id>. */
export const pack = (z, k, who) => JSON.stringify({ s: 2, k, who, v: z.v, by: z.by, inc: incidents(z), exp: expenses(z), num: z.num || null });
/** A saved report -> { v, by, inc, exp, num, k, who }, or null when it can't be read. */
export function unpack(text) {
  let x; try { x = JSON.parse(text); } catch (e) { return null; } if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), rows = (l) => (Array.isArray(l) ? l.filter((i) => i && typeof i === 'object').map((i, n) => Object.assign({}, i, { id: String(i.id || 'r' + n) })) : []);
  return { k: x.k || '', who: String(x.who || ''), v: obj(x.v), by: obj(x.by), inc: rows(x.inc), exp: rows(x.exp), num: x.num && typeof x.num === 'object' ? x.num : null };
}
const same = (a, b, keys) => keys.every((k) => String((a || {})[k] || '') === String((b || {})[k] || ''));
/** What this laptop typed since base (the version it started from) that is not in theirs: [{ t: 'v' | 'inc' | 'exp', k, to, gone, by }]. gone = it was removed here. */
export function unsent(base, mine, theirs) {
  const out = [], b = base || {}, V = (r, k) => (((r && r.v) || {})[k] === undefined ? null : r.v[k]);
  new Set([...Object.keys(b.v || {}), ...Object.keys(mine.v)]).forEach((k) => { const m = V(mine, k); if (m !== V(b, k) && m !== V(theirs, k)) out.push({ t: 'v', k, to: m, gone: m === null, by: (mine.by || {})[k] || '' }); });
  [['inc', INC, incidents], ['exp', EXP, expenses]].forEach(([t, keys, of]) => {
    const get = (r, id) => (r ? of(r) : []).find((x) => x.id === id);
    of(mine).forEach((x) => { if (!same(x, get(b, x.id), keys) && !same(x, get(theirs, x.id), keys)) out.push({ t, k: x.id, to: x, gone: false, by: (mine.by || {})[t] || '' }); });
    of(b).forEach((x) => { if (!get(mine, x.id) && get(theirs, x.id)) out.push({ t, k: x.id, to: x, gone: true, by: '' }); });
  });
  return out;
}
/** Puts one of them in the report again. */
export function putIn(z, u) {
  if (u.t === 'v') { if (u.gone) { delete z.v[u.k]; delete z.by[u.k]; } else { z.v[u.k] = u.to; if (u.by) z.by[u.k] = u.by; } return z; }
  const i = z[u.t].findIndex((x) => x.id === u.k); if (u.gone) { if (i > -1) z[u.t].splice(i, 1); } else if (i > -1) z[u.t][i] = u.to; else z[u.t].push(u.to);
  if (u.by) z.by[u.t] = u.by; return z;
}

// ---------- The app's numbers ----------
/** Places below their minimum team, for the statistics: [{ code, name, min, least, from, to, minutes, never }]. */
export const shortOf = (places) => [].concat(...(places || []).map((p) => { const mins = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60000), x = { code: p.code, name: p.name, min: p.min };
  return p.never ? [Object.assign(x, { least: p.most, from: p.from, to: p.to, minutes: mins(p.from, p.to), never: true })] : (p.gaps || []).map((g) => Object.assign({}, x, { least: g.least, from: g.from, to: g.to, minutes: mins(g.from, g.to), never: false })); }));
/** report() of lib/bridge.js -> what is saved. extra: { supplies: { text, used, missing }, patients: { patients, hospital, cases, hours } }, kept: the numbers of before, for what is not known now. */
export function numbers(d, extra, kept) {
  const x = JSON.parse(JSON.stringify(d)), e = extra || {}, k = kept || {}, p = e.patients || x.patients || null, auto = Object.assign({}, k.auto); if (x.notes) x.open = x.notes.some((n) => /still timed in/.test(n));
  ['me', 'notes', 'days', 'patients', 'version'].forEach((i) => delete x[i]); x.short = shortOf(x.places); if (Array.isArray(x.ids)) x.ids = x.ids.map((i) => i.replace('@' + x.year + '-', '')).join(' ');
  if (p) { auto.patients = String(p.patients); auto.hospital = String(p.hospital); if (p.cases) auto.cases = String(p.cases).slice(0, 170); else delete auto.cases; }
  const h = (e.patients || {}).hours; if (Array.isArray(h) && h.length === 24) x.patientHours = h; else if (k.patientHours) x.patientHours = k.patientHours;
  if (e.supplies) { auto.supplies = e.supplies.text; x.supplies = e.supplies.used; x.missing = e.supplies.missing; } else { if (k.supplies) x.supplies = k.supplies; if (k.missing) x.missing = k.missing; }
  x.auto = auto; return x;
}
/** The day is over and everyone was timed out when these numbers were made: they don't need to be counted again. */
export const settled = (num, day) => !!num && !num.open && Date.parse(num.made) >= Date.parse(day + 'T22:00:00+08:00');
/** What prints in a box: what a person typed, else the app's own. */
export const box = (z, k) => (z.v[k] !== undefined ? z.v[k] : ((z.num && z.num.auto) || {})[k] || '');
/** The numbers with a person's changes in them. */
export function edited(d, v) {
  const n = (k, a) => { const x = number(v[k]); return x === null ? a : x; }, t = (k, a) => (v[k] ? String(v[k]) : a), x = Object.assign({}, d, { total: n('n.total', d.total), hours: n('n.hours', d.hours), peak: Object.assign({}, d.peak, { n: n('n.peak', d.peak.n) }) });
  if (v['n.total'] || v['n.hours']) x.average = x.total ? Math.round(x.hours * 10 / x.total) / 10 : 0;
  x.byHour = d.byHour.map((h) => [h[0], n('h.' + h[0], h[1])]); x.kinds = d.kinds.map((k) => [k[0], n('k.' + k[0], k[1])]);
  x.places = d.places.map((p) => Object.assign({}, p, { fromT: t('p.' + p.code + '.from', p.from ? hhmm(p.from) : ''), toT: t('p.' + p.code + '.to', p.sure ? (p.to ? hhmm(p.to) : '') : 'end of duty'), most: n('p.' + p.code + '.most', p.most) }));
  return x;
}
/** Below the minimum team, in words, as the paper says it. */
export function shortWords(d) {
  const time = (x) => (x ? hhmm(x) : ''), gaps = [].concat(...d.places.map((p) => (p.never ? [`${p.name} never had its minimum of ${p.min} (most: ${p.most})`] : p.gaps.slice(0, 2).map((g) => `${p.name} had ${g.least} of its minimum ${p.min} ${g.end ? 'from ' + time(g.from) + ' until it closed' : 'from ' + time(g.from) + ' to ' + time(g.to)}`))));
  return gaps.length ? gaps.slice(0, 3).join('; ') + (gaps.length > 3 ? '; and ' + count(gaps.length - 3, 'more time') : '') + '.' : '';
}
/** The rows of expenses as the short text of the paper. */
export function expenseWords(rows, max = 120) {
  const l = rows.map((x) => ({ what: String(x.what || '').trim(), n: number(x.amount), raw: String(x.amount || '').trim() })), known = l.filter((x) => x.n !== null), sum = known.reduce((a, x) => a + x.n, 0);
  if (!l.length) return ''; const one = (x) => (x.n === null ? [x.raw, x.what].filter(Boolean).join(', ') : [peso(x.n), x.what].filter(Boolean).join(', ')); if (l.length === 1) return one(l[0]);
  let t = known.length > 1 ? peso(sum) + ' in all' : ''; for (let i = 0; i < l.length; i++) { const a = t + (t ? '; ' : '') + one(l[i]); if (a.length > max && i) return t + '; and ' + (l.length - i) + ' more'; t = a; } return t;
}

// ---------- The paper of one day. Its look was approved: don't change it ----------
const NONE = '<span class="nr">Not recorded</span>', H2 = (x) => `<h2>${esc(x)}</h2>`, HEAD = (title, line, right) => `<header><img src="../scanner/logo.png" alt="Surf Life Saving Cebu"><div><p>Surf Life Saving Cebu, Inc.</p><h1>${title}</h1><p class="d">${line}</p></div>\n      <div class="r">${right}</div></header>`;
const card = (l, n, s) => `<div><span>${l}</span><b${n === null ? ' class="nr"' : ''}>${n === null ? 'Not recorded' : esc(n)}</b><small>${s}</small></div>`;
const bars = (l, top) => { const max = Math.max(1, ...l.map((x) => x[1])); return `<div class="bars" style="--n:${l.length}">${l.map((x, i) => `<div${top(x, i) ? ' class="on"' : ''}><span>${x[1]}</span><i style="height:${Math.round(x[1] / max * 68)}px"></i><small>${hour(x[0])}</small></div>`).join('')}</div>`; };
const KINDS = { Doctor: 'Doctors', 'Registered Nurse': 'Registered nurses', 'Nursing Graduate (Unlicensed)': 'Nursing graduates', 'Student Nurse': 'Student nurses', 'Allied Health': 'Allied health' };
const incRows = (l) => l.map((x) => `<tr>${INC.map((k) => `<td>${x[k] ? esc(x[k]) : NONE}</td>`).join('')}</tr>`), INC_HEAD = '<th>Time</th><th>Place</th><th>What happened</th><th>Action and result</th>';
const typers = (z) => [...new Set(Object.keys(z.by).filter((k) => k !== 'preparedBy' && z.by[k]).map((k) => z.by[k]))];
/** z = the report with its numbers (z.num). fit = how many incidents go on this page; the rest is for more(). */
export function dayPage(z, now, fit = Infinity) {
  const d0 = z.num, v = z.v, d = edited(d0, v), all = incidents(z), inc = all.slice(0, fit), t = (k) => (box(z, k) ? esc(box(z, k)) : NONE), time = (x) => (x ? hhmm(x) : ''), pat = box(z, 'patients'), hos = box(z, 'hospital'), ex = expenseWords(expenses(z));
  const st = d.places.filter((p) => p.type === 'Station'), po = d.places.filter((p) => p.type !== 'Station'), ic = (d.roles.find((r) => r[0] === 'Incident Commander') || [0, []])[1], peakAt = d.byHour.findIndex((x) => x[1] === d.peak.n);
  const than = (d.total > d.before ? 'more' : 'fewer') + ' than the duty day before', before = d.before === null ? '&nbsp;' : d.total === d.before ? 'The same as the duty day before' : count(Math.abs(d.total - d.before), than, than), low = v.short !== undefined ? v.short : shortWords(d);
  const tab = (l) => `<table><thead><tr><th>Place</th><th>Staffed</th><th class="n">Most at once</th></tr></thead><tbody>${l.map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.fromT)} to ${esc(p.toT)}</td><td class="n">${p.most}</td></tr>`).join('')}</tbody></table>`, half = Math.ceil(d.places.length / 2), by = typers(z);
  return `${HEAD('Daily operations report', `Sinulog Tour of Duty ${esc(d.year)}, Basilica Minore del Santo Niño de Cebu`, `<b>${esc(d.test ? 'TEST DAY' : d.name)}</b><br>${esc(longDay(d.date))}<br>${d.number ? 'Duty day ' + d.number + ' of ' + d.of : 'Not a duty day'}`)}
    <section>${H2('Overall')}<p>${t('overall')}</p></section>
    <section class="cards">${card('Volunteers', d.total, before)}${card('Most on duty at once', d.peak.n, d.peak.at ? 'at ' + time(d.peak.at) : '&nbsp;')}${card('Volunteer hours', d.hours, d.average + ' hours average duty')}${card('Patients assisted', pat || null, hos ? esc(hos) + ' taken to hospital' : pat ? 'Taken to hospital: not recorded' : '&nbsp;')}</section>
    <section class="two"><div>${H2('Volunteers on duty through the day')}<p class="s">The most on duty at once in each hour</p>${d.byHour.length ? bars(d.byHour, (x, i) => i === peakAt) : `<p>Nobody timed in.</p>`}</div>
      <div>${H2('Who served')}<table>${d.kinds.map((k) => `<tr><td>${esc(KINDS[k[0]] || k[0])}</td><td class="n">${k[1]}</td></tr>`).join('')}<tr class="tot"><td>Total${d.walkins ? ', with ' + count(d.walkins, 'walk-in') : ''}</td><td class="n">${d.total}</td></tr></table></div></section>
    <section>${H2('Stations and posts')}${d.places.length ? `<p>${count(st.length, 'station')} and ${count(po.length, 'other post')} had volunteers. ${low ? '<b>Below the minimum team:</b> ' + esc(low) : 'Every place kept its minimum team.'}</p><div class="two even">${tab(d.places.slice(0, half))}${d.places.length > half ? tab(d.places.slice(half)) : ''}</div>` : '<p>Nobody was deployed to a place.</p>'}</section>
    <section>${H2('Incidents')}${inc.length ? `<table class="inc"><thead><tr>${INC_HEAD}</tr></thead><tbody>${incRows(inc).join('')}</tbody></table>` : all.length ? '' : '<p>None reported.</p>'}${inc.length < all.length ? `<p>${inc.length ? count(all.length - inc.length, 'more incident') + ' on the next page.' : count(all.length, 'incident') + ', on the next page.'}</p>` : ''}</section>
    <section class="two three"><div>${H2('What the patients had')}<p>${t('cases')}</p></div><div>${H2('Supplies')}<p>${t('supplies')}</p></div><div>${H2('Expenses')}<p>${ex ? esc(ex) : NONE}</p></div></section>
    <section class="two three"><div>${H2('Remarks')}<p>${t('remarks')}</p></div><div>${H2('Needed from you')}<p>${t('needed')}</p></div><div>${H2('Next duty day')}<p>${d.next ? esc(longDay(d.next.ymd) + (d.next.name ? ', ' + d.next.name : '')) + '. ' : 'This was the last duty day. '}${v.nextnote ? esc(v.nextnote) : ''}</p></div></section>
    <footer><div>Prepared by<br><b>${t('preparedBy')}</b></div><div>Incident Commander<br><b>${ic.length ? esc(ic.join('; ')) : NONE}</b></div><div class="r">Printed ${esc(when(now))}<br>${by.length ? 'Typed by ' + esc(by.join(', ')) : 'Page 1 of 1'}</div></footer>`;
}
/** The incidents that did not fit on the first page, as blocks for the next pages. */
export const more = (z, from) => [{ title: 'Incidents, continued', cls: 'inc', head: INC_HEAD, rows: incRows(incidents(z).slice(from)) }];
export const moreHead = (z) => `<header><div><p>Daily operations report, ${esc(longDay(z.num.date))}</p></div></header>`;

// ---------- The whole Tour of Duty ----------
export const TOUR_BOXES = [['summary', 'Summary', 'How the whole Tour of Duty went, in a few sentences', 1200], ['well', 'What went well', 'One thing on each line', 1500], ['improve', 'What to improve', 'One thing on each line. What should next year’s group know?', 1500], ['thanks', 'Thanks', 'Who helped', 1000], ['preparedBy', 'Prepared by', 'Name and position', 60]];
/** days = [{ day, name, r (the saved daily report, from unpack, or null), num (worked out from the app's records, or null), by, at }]. Saved text always counts; its numbers count unless newer ones were worked out. */
export function tour(year, days) {
  const T = { year, days: [], people: null, hours: 0, patients: null, hospital: null, byHour: [], patientHours: null, short: [], inc: [], supplies: [], supplyText: [], exp: [], expTotal: 0, missing: [], open: [], more: false };
  const ids = new Set(), hrs = {}, ph = Array(24).fill(0), sup = {}, low = {}; let anyPh = false, idsMissing = false;
  days.slice().sort((a, b) => (a.day < b.day ? -1 : 1)).forEach((x) => {
    const r = x.r || { v: {}, by: {}, inc: [], exp: [], num: null }, num = x.num || r.num, z = { v: r.v, num }, o = { day: x.day, name: x.name || (num && num.name) || '', from: x.r ? 'saved' : num ? 'records' : 'none', by: x.r ? x.by || r.who || '' : '', at: x.at || 0, open: !!(num && num.open) };
    if (!x.r) T.missing.push(x.day); if (o.open) T.open.push(x.day);
    const pat = number(box(z, 'patients')), hos = number(box(z, 'hospital')); o.patients = pat; o.hospital = hos; if (pat !== null) T.patients = (T.patients || 0) + pat; if (hos !== null) T.hospital = (T.hospital || 0) + hos;
    if (num) {
      const d = edited(num, r.v); o.total = d.total; o.hours = d.hours; o.peak = d.peak.n; T.hours += d.hours; if (typeof num.ids === 'string') num.ids.split(' ').filter(Boolean).forEach((i) => ids.add(i)); else idsMissing = true;
      d.byHour.forEach(([h, n]) => { hrs[h] = Math.max(hrs[h] || 0, n); }); if (num.patientHours) { anyPh = true; num.patientHours.forEach((n, h) => { ph[h] += n; }); }
      (num.short || []).forEach((s) => { const l = (low[s.code] = low[s.code] || { code: s.code, name: s.name, min: s.min, least: s.least, times: 0, minutes: 0, days: [] }); l.name = s.name; l.min = s.min; l.least = Math.min(l.least, s.least); l.times++; l.minutes += s.minutes; if (!l.days.includes(x.day)) l.days.push(x.day); });
      (num.supplies || []).forEach(([n, c]) => { sup[n] = (sup[n] || 0) + c; });
    } else { o.total = o.hours = o.peak = null; idsMissing = true; }
    if (r.v.supplies) T.supplyText.push([x.day, r.v.supplies]);
    incidents(r).forEach((i) => T.inc.push(Object.assign({ day: x.day }, i))); let sum = 0, any = false; expenses(r).forEach((e) => { const n = number(e.amount); T.exp.push({ day: x.day, what: e.what || '', amount: e.amount || '', n }); if (n !== null) { sum += n; any = true; } }); o.expenses = any ? Math.round(sum * 100) / 100 : null; T.expTotal += sum;
    T.days.push(o);
  });
  T.expTotal = Math.round(T.expTotal * 100) / 100; T.people = ids.size || (T.days.length && !idsMissing ? 0 : null); T.more = idsMissing;
  T.byHour = Object.keys(hrs).map(Number).sort((a, b) => a - b).map((h) => [h, hrs[h]]); if (anyPh) T.patientHours = ph;
  T.short = Object.values(low).sort((a, b) => b.minutes - a.minutes || String(a.name).localeCompare(String(b.name), undefined, { numeric: true })); T.supplies = Object.keys(sup).map((n) => [n, sup[n]]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return T;
}
/** What the Tour report keeps of a day that was worked out from the records: only what tour() needs. */
export const small = (num) => { const o = {}; ['date', 'year', 'name', 'made', 'open', 'total', 'hours', 'average', 'peak', 'byHour', 'ids', 'patientHours', 'short', 'supplies', 'missing', 'auto'].forEach((k) => { if (num[k] !== undefined) o[k] = num[k]; }); o.kinds = []; o.places = []; return o; };
/** The three busiest hours of the day, and those that are as busy: [9, 10, 14]. When that is more than five, only the busiest. */
export const busiest = (l) => { const x = l.map((h) => h[1]).filter((n) => n > 0).sort((a, b) => b - a), least = x[Math.min(2, x.length - 1)], top = l.filter((h) => h[1] > 0 && h[1] >= least); return (top.length > 5 ? top.filter((h) => h[1] === x[0]) : top).map((h) => h[0]).sort((a, b) => a - b); };
const long = (m) => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '')), lines = (x) => String(x).split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => `<p>${esc(l)}</p>`), N = (x, f) => (x === null || x === undefined ? NONE : esc(f ? f(x) : x));
export const tourHead = (T, sofar) => HEAD(sofar ? 'Tour of Duty report, so far' : 'End of Tour of Duty report', `Sinulog Tour of Duty ${esc(T.year)}, Basilica Minore del Santo Niño de Cebu`, T.days.length ? `<b>${count(T.days.length, 'duty day')}</b><br>${esc(shortDay(T.days[0].day))}<br>to ${esc(shortDay(T.days[T.days.length - 1].day))}` : '');
/** The report as blocks: { title, html } or { title, head, rows, cls, note }. A page puts them on sheets of A4 (lib/reports-page.js), and a table may go on over the next sheet. */
export function tourBlocks(T, z, now) {
  const v = z.v, text = (t, k) => ({ title: t, rows: v[k] ? lines(v[k]) : [`<p>${NONE}</p>`], plain: true }), full = (l) => { const a = l.map((x) => x[0]), lo = Math.min(...a), hi = Math.max(...a), o = {}; l.forEach((x) => { o[x[0]] = x[1]; }); return Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, o[lo + i] || 0]); };
  const out = [text('Summary', 'summary')], known = T.days.filter((d) => d.total !== null), few = T.days.length - known.length, notP = T.days.filter((d) => d.patients === null).length, notH = T.days.filter((d) => d.hospital === null).length, miss = (n) => (n ? count(n, 'day') + ' not recorded' : '&nbsp;');
  out.push({ html: `<section class="cards">${card('Volunteers', T.people === null ? null : (T.more ? 'At least ' : '') + T.people, 'each person counted once')}${card('Volunteer hours', known.length ? T.hours : null, miss(few))}${card('Patients assisted', T.patients, miss(notP))}${card('Taken to hospital', T.hospital, miss(notH))}</section>` });
  out.push({ title: 'Each duty day', head: '<th>Day</th><th class="n">Volunteers</th><th class="n">Hours</th><th class="n">Most at once</th><th class="n">Patients</th><th class="n">To hospital</th><th class="n">Expenses</th>',
    rows: T.days.map((d) => `<tr><td>${esc(shortDay(d.day))}${d.name ? ', ' + esc(d.name) : ''}</td>${[d.total, d.hours, d.peak, d.patients, d.hospital].map((x) => `<td class="n">${x === null || x === undefined ? '<span class="nr">–</span>' : x}</td>`).join('')}<td class="n">${d.expenses === null ? '<span class="nr">–</span>' : esc(peso(d.expenses))}</td></tr>`)
      .concat([`<tr class="tot"><td>All days</td><td class="n">${T.people ? T.people + '*' : '–'}</td><td class="n">${T.hours}</td><td class="n">${known.length ? Math.max(...known.map((d) => d.peak)) : '–'}</td><td class="n">${T.patients === null ? '–' : T.patients}</td><td class="n">${T.hospital === null ? '–' : T.hospital}</td><td class="n">${T.exp.length ? esc(peso(T.expTotal)) : '–'}</td></tr>`]), note: '* Each person counted once. A line (–) means: not recorded.' });
  if (T.missing.length) out.push({ title: 'Days with no saved daily report', plain: true, rows: T.missing.map((d) => { const o = T.days.find((x) => x.day === d); return `<p>${esc(longDay(d))}${o.from === 'records' ? ': numbers worked out from the app’s records' : ': no numbers'}</p>`; }) });
  if (T.open.length) out.push({ title: 'Days that were not over yet', plain: true, rows: T.open.map((d) => `<p>${esc(longDay(d))}: people were still on duty, so its numbers may be too low</p>`) });
  if (T.byHour.length) { const l = full(T.byHour), top = busiest(l), P = T.patientHours && T.patientHours.some((n) => n) ? full(T.patientHours.map((n, h) => [h, n]).filter((x) => x[1])) : null, pt = P ? busiest(P) : [];
    out.push({ html: `<section>${H2('Busiest hours')}<p>${P ? 'Most patients: ' + pt.map(hour).join('; ') + '. ' : ''}Most volunteers on duty: ${top.map(hour).join('; ')}.</p><p class="s">The most volunteers on duty at once in each hour, highest of all days</p>${bars(l, (x) => top.includes(x[0]))}${P ? `<p class="s" style="margin-top:9px">Patients who arrived in each hour, all days together</p>${bars(P, (x) => pt.includes(x[0]))}` : ''}</section>` }); }
  out.push(T.short.length ? { title: 'Places short of people', head: '<th>Place</th><th class="n">Minimum</th><th class="n">Fewest</th><th class="n">Times</th><th class="n">Together</th><th style="padding-left:18px">Days</th>', rows: T.short.map((s) => `<tr><td>${esc(s.name)}</td><td class="n">${s.min}</td><td class="n">${s.least}</td><td class="n">${s.times}</td><td class="n">${long(s.minutes)}</td><td style="padding-left:18px">${s.days.length === T.days.length && s.days.length > 1 ? 'Every day' : esc(s.days.map((d) => +d.slice(8) + ' ' + shortDay(d).split(' ').pop()).join('; '))}</td></tr>`) } : { title: 'Places short of people', plain: true, rows: [`<p>${known.length ? 'Every place kept its minimum team.' : NONE}</p>`] });
  out.push(T.inc.length ? { title: 'Incidents', cls: 'inc five', head: '<th>Day</th>' + INC_HEAD, rows: T.inc.map((x) => `<tr><td>${esc(shortDay(x.day).replace(/^\w+ /, ''))}</td>${INC.map((k) => `<td>${x[k] ? esc(x[k]) : NONE}</td>`).join('')}</tr>`) } : { title: 'Incidents', plain: true, rows: ['<p>None reported.</p>'] });
  if (T.supplies.length) out.push({ title: 'Supplies used', head: '<th>Item</th><th class="n">Used</th>', cls: 'thin', rows: T.supplies.map(([n, c]) => `<tr><td>${esc(n)}</td><td class="n">${c}</td></tr>`) });
  if (T.supplyText.length || !T.supplies.length) out.push({ title: T.supplies.length ? 'Supplies, typed by hand' : 'Supplies used', plain: true, rows: T.supplyText.length ? T.supplyText.map(([d, t]) => `<p><b>${esc(shortDay(d))}:</b> ${esc(t)}</p>`) : [`<p>${NONE}</p>`] });
  out.push(T.exp.length ? { title: 'Expenses', head: '<th>Day</th><th>What</th><th class="n">Pesos</th>', cls: 'exp', rows: T.exp.map((e) => `<tr><td>${esc(shortDay(e.day))}</td><td>${esc(e.what) || NONE}</td><td class="n">${e.n === null ? (e.amount ? esc(e.amount) : NONE) : esc(peso(e.n).slice(4))}</td></tr>`).concat([`<tr class="tot"><td>Total</td><td></td><td class="n">${esc(peso(T.expTotal))}</td></tr>`]) } : { title: 'Expenses', plain: true, rows: [`<p>${NONE}</p>`] });
  out.push(text('What went well', 'well'), text('What to improve', 'improve'), text('Thanks', 'thanks')); const by = typers(z);
  out.push({ html: `<footer><div>Prepared by<br><b>${v.preparedBy ? esc(v.preparedBy) : NONE}</b></div><div></div><div class="r">Printed ${esc(when(now))}${by.length ? '<br>Typed by ' + esc(by.join('; ')) : ''}</div></footer>` });
  return out;
}
