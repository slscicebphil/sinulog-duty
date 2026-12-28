/*
 * people.js: turns the tracker's tabs into the people list of Sinulog Duty (DESIGN.md, "People"). Pure functions, no Firebase, no internet.
 *
 *  readTabs({ ids, clean, days, officers, settings })  each tab = rows of cells, headers in the first row -> { people, officers, report }
 *  parseCsv(text)                a CSV file -> rows of cells
 *  whichTab(grid)                'ids', 'clean', 'days', 'officers', 'settings' or '' (told from the headers)
 *  moves(oldPeople, newPeople, fixes) -> { to: { old ID: new ID }, lost: [IDs] }, when the tracker made the IDs again (5 January 2027)
 *  compare(oldPeople, newPeople) -> { added, removed, renamed, clearance, details, daysAdded, daysRemoved, any }
 *
 * Never kept: email addresses, home address, birthday, medication, disabilities. For people without Data Privacy consent, also not the phone,
 * health notes and emergency contact. Reports hold names, IDs and clearance only, never health notes.
 */
export const TAB_NAMES = { ids: 'IDs', clean: 'Clean Roster', days: 'Duty Days', officers: 'Officers', settings: 'Settings' };
const NEED = {
  ids: ['ID', 'Name', 'Email', 'Category', 'Type', 'Linked To', 'Card Status'],
  clean: ['Volunteer ID', 'Email', 'Category', 'Clearance', 'Clearance Reason', 'Membership', 'Nickname', 'Minor', 'Sex', 'Phone', 'Allergies',
    'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone', 'Checks'],
  days: ['Date', 'Name', 'Shift', 'Active'],
  officers: ['Email', 'Name', 'Active'],
  settings: ['Setting', 'Value']
};
const PRIVATE = ['Phone', 'Allergies', 'Chronic Conditions', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone'];
const NO_CONSENT = 'no data privacy consent';
const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const stop = (text) => { throw Object.assign(new Error(text), { code: 'PEOPLE' }); };

// ---------- Cells ----------
/** '#N/A', '#REF!', 'Loading...': the formula in the sheet has no answer. */
const isError = (v) => /^#(N\/A|REF!?|VALUE!?|NAME\??|DIV\/0!?|NUM!?|NULL!?|ERROR!?|SPILL!?)$/i.test(String(v == null ? '' : v).trim()) || /^loading(\.\.\.|…)$/i.test(String(v == null ? '' : v).trim());
const text = (v) => v == null || isError(v) ? '' : String(v).replace(/\s+/g, ' ').trim();
const yes = (v) => v === true || v === 1 || /^(true|yes|y|1|✓|✔|x)$/i.test(text(v));
const same = (s) => String(s == null ? '' : s).replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim().toLowerCase();
const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Any way a date can look in the sheet -> '2027-01-07', or '' if it is not a date. 1/7/2027 is 7 January (month first, as in the sheet). */
export function toDay(v) {
  const make = (y, m, d) => { y = +y; m = +m; d = +d; const t = new Date(Date.UTC(y, m - 1, d)); return y >= 2000 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : ''; };
  if (v instanceof Date) return isNaN(v) ? '' : new Date(v.getTime() + 28800000).toISOString().slice(0, 10);
  const s = text(v); let m;
  if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(s)) { const n = Math.floor(Number(s)); return n > 36525 && n < 73051 ? new Date(Date.UTC(1899, 11, 30) + n * 86400000).toISOString().slice(0, 10) : ''; }   // days since 30 Dec 1899
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/))) return make(m[1], m[2], m[3]);
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?: .*)?$/))) return make(m[3], m[1], m[2]);
  const mon = (w) => MONTHS.indexOf(w.slice(0, 3).toLowerCase()) + 1, w = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, '');
  if ((m = w.match(/^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i))) return make(m[3], mon(m[2]), m[1]);
  if ((m = w.match(/^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i))) return make(m[3], mon(m[1]), m[2]);
  return '';
}
/** A mobile number typed as a number loses its first 0. */
const phone = (v) => { const s = text(v); return /^9\d{9}$/.test(s) ? '0' + s : s; };

// ---------- Tabs ----------
/** A tab as objects with the tracker's own column names. Stops with a plain message when a column is missing. */
function rowsOf(grid, tab, extra = []) {
  const name = TAB_NAMES[tab];
  if (!Array.isArray(grid) || !grid.length || !(grid[0] || []).some((h) => text(h))) stop('The ' + name + ' tab is empty.');
  const head = grid[0].map(same), at = {};
  NEED[tab].concat(extra).forEach((h) => { at[h] = head.indexOf(same(h)); });
  const gone = NEED[tab].filter((h) => at[h] < 0);
  if (gone.length) stop('The ' + name + ' tab has changed. ' + (gone.length === 1 ? 'This column is' : 'These columns are') + ' missing or renamed:\n' + gone.map((h) => '• ' + h).join('\n') + '\nPut the first row back as it was, then load again.');
  const twice = NEED[tab].filter((h) => head.indexOf(same(h)) !== head.lastIndexOf(same(h)));
  if (twice.length) stop('The ' + name + ' tab has the same column twice:\n' + twice.map((h) => '• ' + h).join('\n') + '\nRemove the extra one, then load again.');
  return grid.slice(1).map((r, i) => { const o = { _row: i + 2, _has: (h) => at[h] >= 0 }; Object.keys(at).forEach((h) => { o[h] = at[h] < 0 || !r || r[at[h]] === undefined || r[at[h]] === null ? '' : r[at[h]]; }); return o; });
}

/** What the certificates or an emergency need and the tracker does not have. The same list as in the tracker. */
function missing_(r, key) {
  const has = (v) => text(v) !== '', out = [];
  if (!(r._has('Contact Email') ? has(r['Contact Email']) : key && !/^no email:/.test(key))) out.push('email');
  if (!has(r['Phone'])) out.push('mobile number');
  if (!has(r['Emergency Name']) || !has(r['Emergency Phone'])) out.push('emergency contact');
  if (r._has('Date of Birth') && !has(r['Date of Birth'])) out.push('birth date');
  return out;
}
const plainName = (v) => same(v).replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
/** Which ID an officer has: by an email nobody else uses, or else by an exact name nobody else has. When it is not sure: none. */
function linkOfficers(staff, whoIs) {
  staff.forEach((o) => {
    const mail = whoIs.filter((p) => p.mails.includes(o.email)), name = whoIs.filter((p) => p.name && p.name === plainName(o.name)), twins = staff.filter((x) => plainName(x.name) === plainName(o.name));
    o.vid = mail.length ? (mail.length === 1 ? mail[0].id : '') : name.length === 1 && twins.length === 1 ? name[0].id : '';
  });
  return staff;
}

/** Tells from the headers which tab a file came from. */
export function whichTab(grid) {
  const h = ((grid || [])[0] || []).map(same), has = (...x) => x.every((y) => h.includes(same(y)));
  if (has('Volunteer ID', 'Clearance')) return 'clean';
  if (has('ID', 'Type') && (has('Card Status') || has('Linked To') || has('Issued'))) return 'ids';
  if (has('Date', 'Shift')) return 'days';
  if (has('Email', 'Active') && !has('Volunteer ID')) return 'officers';
  if (has('Setting', 'Value')) return 'settings';
  return '';
}

/** A CSV file as rows of cells. Commas, line breaks and "" inside quotes are kept; semicolon and tab files also work. */
export function parseCsv(input) {
  const t = String(input == null ? '' : input).replace(/^\uFEFF/, ''), rows = []; let row = [], cell = '', quoted = false, any = false;
  const first = t.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, ''), n = (c) => first.split(c).length, sep = n(';') > n(',') && n(';') >= n('\t') ? ';' : n('\t') > n(',') ? '\t' : ',';
  const endCell = () => { row.push(cell.trim()); cell = ''; any = false; }, endRow = () => { endCell(); rows.push(row); row = []; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c !== '"') cell += c; else if (t[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !any) { quoted = true; any = true; }
    else if (c === sep) endCell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; endRow(); }
    else { cell += c; if (c !== ' ') any = true; }
  }
  if (quoted) stop('The file is cut off: a quote is never closed. Download it again.');
  endRow();
  while (rows.length && !rows[rows.length - 1].some((c) => c !== '')) rows.pop();      // empty rows inside stay, so row numbers match the sheet
  return rows;
}

// ---------- The people list ----------
const byId = (a, b) => (a.ID < b.ID ? -1 : a.ID > b.ID ? 1 : 0);
const show = (list) => list.slice(0, 20).map((x) => '• ' + x).join('\n') + (list.length > 20 ? '\n• and ' + (list.length - 20) + ' more' : '');
const isPerson = (type) => type === 'Volunteer' || type === 'Doctor';
const cleared = (c) => /^cleared/i.test(c || '');

export function readTabs({ ids, clean, days, officers, settings } = {}) {
  const missing = Object.entries({ ids, clean, days }).filter(([, g]) => !g).map(([k]) => k);
  if (missing.length) stop('Still needed:\n' + missing.map((k) => '• ' + TAB_NAMES[k]).join('\n'));
  const warnings = [], warn = (t, list) => warnings.push(t + (list && list.length ? '\n' + show(list) : ''));
  const idRows = rowsOf(ids, 'ids'), cleanRows = rowsOf(clean, 'clean', ['Contact Email', 'Date of Birth']), dayRows = rowsOf(days, 'days');

  // Settings: the year and the version of the privacy notice
  const set = {};
  if (settings) rowsOf(settings, 'settings').forEach((r) => { const k = same(r['Setting']); if (k) set[k] = text(r['Value']); });
  let year = (set['duty year'] || '').replace(/\.0+$/, '');

  // 1. IDs
  const kept = [], bad = [], test = new Set(), seen = {}, twice = new Set(), idErrors = [];
  idRows.forEach((r) => {
    if (isError(r['ID'])) { idErrors.push('Row ' + r._row); return; }
    const id = text(r['ID']).replace(/^'/, '').toUpperCase(); if (!id) return;
    if (/^@TEST-/.test(id)) { test.add(id); return; }
    if (seen[id]) twice.add(id); seen[id] = true;
    const m = id.match(/^@(\d{4})-SLV(D|\*)?\d{3,}$/);
    if (!m) { bad.push(id); return; }
    kept.push({ r, id, year: m[1] });
  });
  if (twice.size) stop((twice.size === 1 ? 'This ID is' : 'These IDs are') + ' in the IDs tab more than once. Nothing was loaded. Fix the tab first, then load again.\n' + show([...twice]));
  if (!/^\d{4}$/.test(year)) {
    const n = {}; kept.forEach((k) => { n[k.year] = (n[k.year] || 0) + 1; });
    const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    if (kept.length) { year = best; warn('The Duty Year was not found in the Settings tab. ' + best + ' is used, as on the IDs.'); }
  }
  const otherYear = kept.filter((k) => k.year !== year), list = kept.filter((k) => k.year === year);
  if (!list.length) stop('No IDs for ' + (year || 'this year') + ' were found in the IDs tab. IDs look like @' + (year || '2027') + '-SLV001.' + (test.size ? ' It has ' + many(test.size, 'test ID', 'test IDs') + ' only.' : ''));
  if (idErrors.length) warn('The IDs tab shows an error instead of an ID here. These rows are left out:', idErrors);
  if (otherYear.length) warn(many(otherYear.length, 'ID is', 'IDs are') + ' from another year and left out:', otherYear.map((k) => k.id));
  if (bad.length) warn(many(bad.length, 'ID does', 'IDs do') + ' not look like @' + year + '-SLV001 and ' + (bad.length === 1 ? 'is' : 'are') + ' left out:', bad.map((x) => EMAIL.test(x) ? 'An email address' : x));

  // 2. Clean Roster: found by the ID first, then by the email (the ID may have been given before the email was added)
  const cleanById = {}, cleanByMail = {}, doubled = new Set();
  cleanRows.forEach((r) => {
    const id = text(r['Volunteer ID']).replace(/^'/, '').toUpperCase(), mail = same(isError(r['Email']) ? '' : r['Email']);
    if (id) { if (cleanById[id]) doubled.add(id); cleanById[id] = r; } else if (mail) cleanByMail[mail] = cleanByMail[mail] || r;
    r._id = id;
  });
  if (doubled.size) stop((doubled.size === 1 ? 'This ID is' : 'These IDs are') + ' given to two people in the Clean Roster tab. Nothing was loaded. Fix the tab first, then load again.\n' + show([...doubled]));

  const people = { ids: [], clean: [], days: [], dutyYear: year, noticeVersion: set['privacy notice version'] || '', usableSpares: String(parseInt(set['usable spare ids'], 10) || '') };
  const whoIs = [], vols = [], docs = [], spare = [], others = [], notCleared = [], noConsent = [], minors = [], noClean = [], noName = [], errorCells = [], sameRow = [], keyOf = new Map();
  let ok = 0, n = 0;
  list.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach(({ r, id }) => {
    let type = text(r['Type']); const card = /SLV\*/.test(id);
    if (!type || card) type = card ? 'Spare ID' : /SLVD/.test(id) ? 'Doctor' : 'Volunteer';
    let name = text(r['Name']);
    if (EMAIL.test(name)) name = name.split('@')[0];                         // the tracker falls back to the email when an officer has no name
    if (card && !name) name = 'Spare ID';
    const who = { id, name: name || 'No name' }, person = isPerson(type);
    if (person && !name) noName.push(id);
    const mail = same(isError(r['Email']) ? '' : r['Email']), c = card ? null : cleanById[id] || (mail && cleanByMail[mail]) || null;
    let key = '';
    if (person) whoIs.push({ id, name: plainName(name), mails: [mail, c && same(c['Email']), c && same(c['Contact Email'])].filter((x) => EMAIL.test(x || '')) });
    if (c) {
      if (keyOf.has(c)) { key = keyOf.get(c); sameRow.push(id + ' ' + who.name); }
      else {
        key = 'p' + (++n); keyOf.set(c, key);
        const without = isError(c['Checks']) || String(c['Checks']).toLowerCase().includes(NO_CONSENT), o = { Email: key };
        ['Category', 'Clearance', 'Clearance Reason', 'Membership', 'Nickname', 'Minor', 'Sex'].concat(PRIVATE).forEach((h) => { o[h] = /Phone$/.test(h) ? phone(c[h]) : text(c[h]); if (isError(c[h]) && !(without && PRIVATE.includes(h))) errorCells.push(id + ' ' + who.name + ': ' + h); });
        o['Minor'] = yes(c['Minor']) ? 'Yes' : same(c['Minor']) === 'no' || same(c['Minor']) === 'false' ? 'No' : '';
        o['Missing'] = missing_(c, mail || same(isError(c['Email']) ? '' : c['Email'])).join('|');          // which details, never the details
        if (without) { PRIVATE.forEach((h) => { o[h] = ''; }); o.noConsent = true; noConsent.push(who); }
        people.clean.push(o);
        if (o['Minor'] === 'Yes') minors.push(who);
        if (person) { if (cleared(o['Clearance'])) ok++; else notCleared.push(Object.assign({ reason: o['Clearance Reason'] }, who)); }
      }
    } else if (person) { noClean.push(id + ' ' + who.name); notCleared.push(Object.assign({ reason: 'Not in the Clean Roster' }, who)); }
    const link = text(r['Linked To']);
    people.ids.push({ ID: id, Name: name, Email: key, Category: text(r['Category']) || (c ? text(c['Category']) : ''), Type: type, 'Linked To': EMAIL.test(link) ? '' : link, 'Card Status': text(r['Card Status']) });
    (type === 'Volunteer' ? vols : type === 'Doctor' ? docs : type === 'Spare ID' ? spare : others).push(who);
  });
  people.ids.sort(byId);
  if (!vols.length && !docs.length) warn('There are no volunteers or doctors in the IDs tab yet.');
  if (noName.length) warn(many(noName.length, 'person has', 'people have') + ' an ID but no name in the IDs tab:', noName);
  if (noClean.length) warn(many(noClean.length, 'person has', 'people have') + ' an ID but no row in the Clean Roster, so they count as not cleared:', noClean);
  if (sameRow.length) warn('Two IDs belong to the same person in the Clean Roster:', sameRow);
  if (errorCells.length) warn('The Clean Roster shows an error in these cells. They are saved empty:', errorCells);
  const known = {}; people.ids.forEach((r) => { known[r.ID] = true; });
  const strangers = cleanRows.filter((r) => r._id && !/^@TEST-/.test(r._id) && !known[r._id] && !keyOf.has(r)).map((r) => r._id);
  if (strangers.length) warn('These IDs are in the Clean Roster but not used from the IDs tab. They are left out:', strangers);
  const waiting = cleanRows.filter((r) => !r._id && !keyOf.has(r) && cleared(text(r['Clearance']))).length;
  if (waiting) warn(many(waiting, 'cleared person has', 'cleared people have') + ' no ID yet and ' + (waiting === 1 ? 'is' : 'are') + ' left out.');

  // 3. Duty Days
  const seenDay = {}, badDays = [];
  dayRows.forEach((r) => {
    if (!yes(r['Active'])) return;
    if (text(r['Date']) === '' && !isError(r['Date'])) { if (text(r['Name'])) badDays.push('Row ' + r._row + ': no date'); return; }
    const d = toDay(r['Date']); if (!d) { badDays.push('Row ' + r._row + ': ' + String(r['Date']).slice(0, 40)); return; }
    if (seenDay[d]) { badDays.push('Row ' + r._row + ': ' + d + ' is there twice'); return; }
    seenDay[d] = true; people.days.push({ Date: d, Name: text(r['Name']), Shift: text(r['Shift']), Active: true });
  });
  people.days.sort((a, b) => (a.Date < b.Date ? -1 : 1));
  if (badDays.length) warn('These rows of the Duty Days tab could not be used:', badDays);
  if (!people.days.length) warn('There are no active duty days in the Duty Days tab.');
  const odd = people.days.filter((d) => d.Date.slice(0, 4) !== year).map((d) => d.Date);
  if (odd.length) warn('These duty days are not in ' + year + ':', odd);

  const staff = officers ? linkOfficers(readOfficers(officers, warn), whoIs) : null, no = new Set(noConsent.map((x) => x.id));
  // mails: only in memory, for the patient module (lib/patients.js keeps a fingerprint of them). Never for people without consent
  return { people, officers: staff, mails: Object.fromEntries(whoIs.filter((p) => !no.has(p.id) && p.mails.length).map((p) => [p.id, [...new Set(p.mails)]])), report: {
    people: vols.length + docs.length, volunteers: vols.length, doctors: docs.length, spare: spare.length, others: others.length,
    cleared: ok, notCleared, noConsent, minors, days: { count: people.days.length, first: people.days.length ? people.days[0].Date : '', last: people.days.length ? people.days[people.days.length - 1].Date : '' },
    test: test.size, dutyYear: year, warnings
  } };
}

/** The Officers tab: [{ email, name, active, manage, approve, give, vid }]. A tick is null when the tab has no such column (keep what the app has). */
function readOfficers(grid, warn) {
  const rows = rowsOf(grid, 'officers', ['Can Manage', 'Can Approve Waivers', 'Can Give Pass']), out = {}, wrong = [], twice = [];
  const has = rows.length && rows[0]._has('Can Manage');
  rows.forEach((r) => {
    const email = same(isError(r['Email']) ? '' : r['Email']); if (!email) { if (text(r['Name'])) wrong.push(text(r['Name']) + ': no email'); return; }
    if (!EMAIL.test(email) || email.includes('/')) { wrong.push((text(r['Name']) || 'Row ' + r._row) + ': ' + email); return; }
    const o = { email, name: text(r['Name']) || email.split('@')[0], active: yes(r['Active']), manage: has ? yes(r['Can Manage']) : null, approve: r._has('Can Approve Waivers') ? yes(r['Can Approve Waivers']) : null, give: r._has('Can Give Pass') ? yes(r['Can Give Pass']) : null }, was = out[email];
    if (was) { twice.push(o.name); was.active = was.active && o.active; if (has) was.manage = was.manage && o.manage; ['approve', 'give'].forEach((k) => { if (o[k] !== null) was[k] = was[k] && o[k]; }); } else out[email] = o;       // twice: the smaller access counts
  });
  if (rows.length && !has) warn('The Officers tab has no "Can Manage" column. Who is a maintainer stays as it is.');
  if (wrong.length) warn('These officers have no usable email and are left out:', wrong);
  if (twice.length) warn('These officers are in the Officers tab twice. If the ticks differ, they get the smaller access:', twice);
  return Object.values(out);
}

/**
 * Who has another ID now: to = { old ID: new ID }, told from the names (a name that two people have is left out).
 * lost = IDs that belong to somebody else now, while the person who had them can't be followed. What was kept by ID number (corrections, the main
 * Incident Commander, an officer's own ID) must move with 'to', and must not stay on an ID in 'lost'. One corrected name is not a new holder.
 */
export function moves(oldPeople, newPeople, fixes) {
  const names = (p, fx) => { const by = {}, of = {}; ((p && p.ids) || []).filter((r) => isPerson(r.Type)).forEach((r) => { const f = fx && fx[r.ID] && fx[r.ID].Name, n = plainName((f && f.was) || r.Name); of[r.ID] = n; if (n) (by[n] = by[n] || []).push(r.ID); }); return { by, of }; };
  const a = names(oldPeople, fixes), b = names(newPeople), to = {}, lost = [];
  Object.keys(a.by).forEach((n) => { if (a.by[n].length === 1 && b.by[n] && b.by[n].length === 1 && a.by[n][0] !== b.by[n][0]) to[a.by[n][0]] = b.by[n][0]; });
  const many = Object.keys(to).length > 2;
  Object.keys(a.of).forEach((id) => { if (!to[id] && b.of[id] !== a.of[id] && ((b.of[id] && a.by[b.of[id]]) || many)) lost.push(id); });
  return { to, lost: lost.sort() };
}

/** What changes for the people when newPeople replaces oldPeople (which may be null). */
export function compare(oldPeople, newPeople) {
  const look = (p) => { const c = {}, o = {}; ((p && p.clean) || []).forEach((r) => { c[r.Email] = r; });
    ((p && p.ids) || []).forEach((r) => { const x = (r.Email && c[r.Email]) || {}, person = isPerson(r.Type); o[r.ID] = { id: r.ID, name: r.Name || 'No name', person, clearance: person ? x.Clearance || 'Not in the Clean Roster' : '', all: JSON.stringify(Object.entries(Object.assign({}, x, r)).filter(([k]) => k !== 'Email').sort()) }; }); return o; };
  const a = look(oldPeople), b = look(newPeople), out = { added: [], removed: [], renamed: [], clearance: [], details: [], daysAdded: [], daysRemoved: [] };
  Object.keys(b).sort().forEach((id) => {
    const x = a[id], y = b[id], who = { id, name: y.name };
    if (!x) out.added.push(who);
    else if (x.name !== y.name) out.renamed.push({ id, name: y.name, from: x.name });
    if (x && x.clearance !== y.clearance) out.clearance.push(Object.assign({ from: x.clearance, to: y.clearance }, who));
    if (x && x.name === y.name && x.clearance === y.clearance && x.all !== y.all) out.details.push(who);
  });
  Object.keys(a).sort().forEach((id) => { if (!b[id]) out.removed.push({ id, name: a[id].name }); });
  const days = (p) => ((p && p.days) || []).map((d) => d.Date), da = days(oldPeople), db = days(newPeople);
  out.daysAdded = db.filter((d) => !da.includes(d)); out.daysRemoved = da.filter((d) => !db.includes(d));
  out.any = Object.values(out).some((l) => l.length > 0);
  return out;
}
