/*
 * days-page.js: "Duty dates" on the Admin page. An Admin adds a date with a name, renames a date, or takes a date off, without the spreadsheet.
 * Everything is collected first and saved with one press. Only the dates (people.days in roster/main) change; the people, IDs, flags and days of earlier years stay as they are.
 * A date of today or before is never taken off, because its records are real. Step 4 of Get ready for duty asks to confirm the dates again by itself.
 *
 * To take it out: delete this file, and in index.html the card cDays, the import of daysCard, its entry in the importmap, and the line with daysUi in fill().
 */
import { listDays, dayOf } from './practice.js';

const isTest = (name) => /^TEST/i.test(String(name || '').trim()), tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const empty = () => ({ add: [], names: {}, off: [], sure: [] });          // sure: dates of today or before that the Admin said yes to
/** The list with the changes in it. Gives a new list; the one given stays as it is. */
export const withChanges = (days, c) => (days || []).filter((d) => !c.off.includes(d.Date)).map((d) => (c.names[d.Date] !== undefined ? Object.assign({}, d, { Name: c.names[d.Date] }) : Object.assign({}, d)))
  .concat(c.add.map((d) => ({ Date: d.Date, Name: d.Name, Shift: '', Active: true }))).sort((a, b) => (a.Date < b.Date ? -1 : a.Date > b.Date ? 1 : 0));
/** Why these changes can't be saved, in plain words. '' = they can. Looked at again with a fresh list at the moment of saving. */
export function problem(people, c, today, dayName) {
  const was = (people && people.days) || [], now = withChanges(was, c), real = listDays(people), then = listDays({ days: now }), old = (people && people.oldDays) || [], all = was.map((d) => d.Date);
  const gone = [...c.off, ...Object.keys(c.names)].find((d) => !all.includes(d)); if (gone) return dayName(gone) + ' is not on the list any more. Another Admin may have changed it.';
  const twice = c.add.find((a) => now.filter((d) => d.Date === a.Date).length > 1); if (twice) return dayName(twice.Date) + ' is already on the list.';
  const early = c.add.find((a) => old.includes(a.Date)); if (early) return dayName(early.Date) + ' was a duty day of an earlier year. Its records are real already.';
  const past = real.find((d) => d <= today && !then.includes(d)); if (past) return dayName(past) + (past === today ? ' is today' : ' is over') + ', so it must stay a duty day. Its records are real, and people would lose their hours.';
  if (!then.length) return 'At least one duty date must stay. Without one, the app can’t tell real records from practice.';
  const ask = then.find((d) => d <= today && !real.includes(d) && !c.sure.includes(d)); if (ask) return dayName(ask) + ' is today or before. Undo it, then add it again, so that the app can ask you about its practice records.';
  return '';
}

export function daysCard(box, T) {
  const { B, el, dayName, count } = T, btn = (t, id, c) => { const b = el('button', t, c); b.type = 'button'; if (id) b.id = id; return b; }, row = (...x) => { const r = el('div', undefined, 'row'); r.append(...x); return r; }, today = () => dayOf(Date.now());
  const field = (label, id, type) => { const l = el('label', label, 'over'), i = el('input', undefined, type === 'text' ? 'wide' : ''); i.type = type; i.id = id; l.htmlFor = id; if (type === 'text') i.maxLength = 60; return [l, i]; };
  let c = empty(), busy = false, editing = '', review = false;
  const list = el('ul'), form = el('div'), ask = el('div'), foot = el('div'), st = el('div', '', 'st'); list.id = 'daylist'; ask.id = 'dayask'; foot.id = 'dayfoot'; st.id = 'dayst'; st.setAttribute('role', 'status');
  const say = (t, k) => { st.textContent = t; st.className = 'st' + (k ? ' ' + k : ''); }, people = () => T.now().people, shown = (d) => dayName(d.Date) + (d.Name ? ' · ' + d.Name : '');
  const changed = () => c.add.length + c.off.length + Object.keys(c.names).length;
  const copy = () => JSON.parse(JSON.stringify(c)), take = (n) => { c = n; editing = ''; review = false; ask.replaceChildren(); say(''); draw(); };
  /** Tries a change. When a date of today or before becomes a duty day by it, it asks first. */
  const attempt = (n, then) => {
    const p = people(), t = today(), was = listDays(p), sure = listDays({ days: withChanges(p.days, n) }).filter((d) => d <= t && !was.includes(d) && !n.sure.includes(d)), why = problem(p, { ...n, sure: n.sure.concat(sure) }, t, dayName);
    if (why) { say(why, 'bad'); return; }
    if (!sure.length) { take(n); if (then) then(); return; }
    const w = el('div', sure.map(dayName).join(', ') + (sure.includes(t) ? ' is today.' : ' is in the past.') + ' All practice scans and other records made on that day become real from then on: they count as hours and can’t be cleared as practice any more. And the date can’t be taken off again after you save. Is it really a duty day?', 'st warn'), y = btn('Yes, it is a duty day', 'dayyes', 'main'), no = btn('No', 'dayno');
    say(''); ask.replaceChildren(w, row(y, no)); y.onclick = () => { n.sure = n.sure.concat(sure); take(n); if (then) then(); }; no.onclick = () => ask.replaceChildren();
  };

  // The row to add a date is made once, so that what is typed stays when the page refreshes
  const [dl, di] = field('New date', 'daynew', 'date'), [nl, ni] = field('Its name', 'dayname', 'text'), add = btn('Add this date', 'dayadd'); ni.placeholder = 'For example: Novena Mass 1';
  add.onclick = () => {
    if (busy) return; const d = di.value, name = tidy(ni.value), n = copy(); ask.replaceChildren();
    if (!/^\d{4}-\d\d-\d\d$/.test(d)) return say('Choose a date first.', 'bad'); if (!name) return say('Give the date a name.', 'bad'); if (isTest(name)) return say('A name that starts with TEST means practice. Give the duty date another name.', 'bad');
    if (n.off.includes(d) && listDays(people()).includes(d)) return say(dayName(d) + ' is on the list. Press Undo beside it to keep it.', 'bad');
    n.add.push({ Date: d, Name: name }); attempt(n, () => { di.value = ''; ni.value = ''; });
  };
  form.append(el('h3', 'Add a date'), dl, di, nl, ni, row(add));

  function line(d, isNew) {
    const li = el('li'), off = !isNew && c.off.includes(d.Date), name = isNew ? undefined : c.names[d.Date], real = d.Active !== false && !isTest(name === undefined ? d.Name : name); li.dataset.day = d.Date;
    const undo = (fn) => { const b = btn('Undo', '', 'undo'); b.disabled = busy; b.onclick = () => { const n = copy(); fn(n); n.sure = n.sure.filter((x) => x !== d.Date); ask.replaceChildren(); const why = problem(people(), { ...n, sure: n.sure.concat(d.Date) }, today(), dayName); if (why && changed() > 1) return say(why, 'bad'); take(n); }; return b; };
    li.append(el('b', dayName(d.Date)), document.createTextNode(d.Name || 'no name'), el('div', isNew ? 'New, not saved yet' : off ? 'Will be taken off, not saved yet' : name !== undefined ? 'New name: ' + name + ', not saved yet' : d.Active === false ? 'Switched off in the tracker: practice' : !real ? 'Practice, because the name starts with TEST' : d.Date === today() ? 'Today' : d.Date < today() ? 'Over. Its records are real' : '', 'muted'));
    if (isNew) { li.append(row(undo((n) => { n.add = n.add.filter((x) => x.Date !== d.Date); }))); return li; }
    if (off) { li.append(row(undo((n) => { n.off = n.off.filter((x) => x !== d.Date); }))); return li; }
    if (editing === d.Date) {
      const [l, i] = field('New name', 'dayren', 'text'), y = btn('Use this name', 'dayrenok', 'main'), x = btn('Cancel', 'dayrenno'); i.value = name || d.Name || '';
      y.onclick = () => { const v = tidy(i.value), n = copy(); ask.replaceChildren(); if (!v) return say('Give the date a name.', 'bad'); if (isTest(v) && !isTest(d.Name)) return say('A name that starts with TEST means practice. To stop this being a duty day, take it off.', 'bad'); if (v === (d.Name || '')) delete n.names[d.Date]; else n.names[d.Date] = v; attempt(n); };
      x.onclick = () => { editing = ''; ask.replaceChildren(); say(''); draw(); }; li.append(l, i, row(y, x)); return li;
    }
    const r = btn('Rename', '', 'ren'), o = btn('Take off', '', 'off'), x = row(r, o); r.disabled = o.disabled = busy; r.setAttribute('aria-label', 'Rename ' + shown(d)); o.setAttribute('aria-label', 'Take off ' + shown(d));
    r.onclick = () => { editing = d.Date; ask.replaceChildren(); say(''); draw(); const i = list.querySelector('#dayren'); if (i) i.focus(); };
    o.onclick = () => { const n = copy(); ask.replaceChildren(); delete n.names[d.Date]; n.off.push(d.Date); attempt(n); };
    if (name !== undefined) x.append(undo((n) => { delete n.names[d.Date]; })); li.append(x); return li;
  }

  /** What changes, in plain words. */
  function words() {
    const p = people(), by = Object.fromEntries(p.days.map((d) => [d.Date, d])), was = listDays(p), then = listDays({ days: withChanges(p.days, c) }), out = c.add.map((d) => 'Add: ' + shown(d) + (d.Date <= today() ? '. Its practice records become real' : '')).concat(Object.keys(c.names).map((d) => 'Rename: ' + dayName(d) + ', from “' + ((by[d] || {}).Name || 'no name') + '” to “' + c.names[d] + '”'), c.off.map((d) => 'Take off: ' + shown(by[d] || { Date: d }) + (was.includes(d) ? '. Scans on that day will be practice' : '')));
    const year = String(p.dutyYear || ''), odd = year ? c.add.filter((d) => d.Date.slice(0, 4) !== year) : []; if (odd.length) out.push('Look again: ' + odd.map((d) => dayName(d.Date)).join(', ') + ' is not in ' + year);
    if (then[0] !== was[0]) out.push('The first duty day becomes ' + dayName(then[0]) + '. The countdown and the practice lock (6 PM the day before) follow it');
    out.push('After saving: ' + count(then.length, 'duty date', 'duty dates')); if (then.join() !== was.join()) out.push('The dates must be confirmed again in Get ready for duty, step 4'); return out;
  }
  async function save() {
    if (busy) return; busy = true; draw(); say('Saving…');
    try {
      // The newest list, so that what another Admin saved meanwhile stays. The corrections go along as they are; otherwise the app would take them for what the tracker says
      const [p, fixes] = await Promise.all([B.getPeople(), B.readFixes()]); if (!p) throw new Error('No people are loaded yet.');
      const why = problem(p, c, today(), dayName); if (why) throw new Error('Nothing was saved. ' + why);
      const was = listDays(p); p.days = withChanges(p.days, c); const then = listDays(p); await B.savePeople(p, fixes, { off: was.filter((d) => !then.includes(d)) });
      const same = was.join() === then.join(); c = empty(); review = false; editing = '';
      const done = 'Saved. Phones and dashboards get the new dates by themselves.' + (same ? '' : '\nNext: confirm the dates in Get ready for duty, step 4.') + '\nMake the same change in the Duty Days tab of the tracker.';
      try { await T.changed(); say(done, 'ok'); } catch (e) { say(done + '\nThis page could not refresh. Close it and open it again.', 'warn'); }
    } catch (e) { say(B.why(e), 'bad'); } finally { busy = false; draw(); }
  }
  function draw() {
    const p = people(); if (!p || !p.days) { list.replaceChildren(el('li', 'No people are loaded yet. Load them from the tracker first.')); form.hidden = true; foot.replaceChildren(); return; }
    const typed = list.querySelector('#dayren'), kept = typed && editing === typed.closest('li').dataset.day ? typed.value : null;
    form.hidden = false; di.disabled = ni.disabled = add.disabled = busy; list.replaceChildren(...p.days.map((d) => [d, false]).concat(c.add.map((d) => [d, true])).sort((a, b) => (a[0].Date < b[0].Date ? -1 : 1)).map(([d, n]) => line(d, n))); if (kept !== null) { const i = list.querySelector('#dayren'); if (i) i.value = kept; }
    const n = changed(); if (!n) { review = false; foot.replaceChildren(); return; }
    if (!review) { const b = btn('Review and save (' + n + ')', 'dayrev', 'main'), x = btn('Undo all', 'dayundo'); x.onclick = () => take(empty()); b.onclick = () => { const why = problem(people(), c, today(), dayName); if (why) return say(why, 'bad'); review = true; ask.replaceChildren(); say(''); draw(); }; foot.replaceChildren(row(b, x)); return; }
    const w = el('div', undefined, 'box'), u = el('ul'), y = btn('Save', 'daysave', 'main'), x = btn('Go back', 'dayback'); w.id = 'daybox'; u.append(...words().map((t) => el('li', t))); y.disabled = x.disabled = busy; y.onclick = save; x.onclick = () => { review = false; say(''); draw(); }; w.append(el('h3', 'This will change'), u, row(y, x)); foot.replaceChildren(w);
  }
  box.replaceChildren(el('p', 'Records on these dates are real. Records on any other day are practice. Change what you need, then save everything with one press.'), list, form, ask, foot, st,
    el('p', 'Change the dates in the tracker too (the Duty Days tab). Loading the people from the tracker again brings the tracker’s dates back.', 'muted'));
  draw(); return { draw };
}
