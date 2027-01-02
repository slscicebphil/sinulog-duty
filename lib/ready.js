/*
 * ready.js: "Get ready for duty" on the Admin page. A list of steps that can be done over several days; each one turns green by itself, or when an Admin presses its button.
 *   1 Practice: check, back up, clear    2 Finalize the IDs    3 Labels    4 Duty dates    5 Officers    6 Final check
 * What is done is kept in settings/main (ready). It works in later years without anyone's help: the dates come from the third Sunday of January.
 * The practice lock itself (6 PM on the day before duty) is in firestore.rules. No button here can open or close it.
 */
import { roll, match, settle, asNew, number, changes, apply, flagText } from './final.js';
import { fromFile, fromText } from './names.js';
import { listDays, realDays, lockOn } from './practice.js';
import { twoPeople, farCard } from './two.js';

/** The baseline of every year: the third Sunday of January, the 10 days before it, and the Friday after. 2027: 7 to 17 and 22 January. */
/** What each usual date is called: nine Novena Masses, Vesperas, Fiesta Day (the third Sunday), Hubo Mass (the Friday after). Worked out for every year. */
export const dayTitle = (year, day) => { const i = baseDays(+year).indexOf(day); return i < 0 ? '' : i < 9 ? 'Novena Mass ' + (i + 1) : ['Vesperas', 'Fiesta Day', 'Hubo Mass'][i - 9]; };
export function baseDays(year) { const d = (n) => new Date(Date.UTC(year, 0, n)).toISOString().slice(0, 10), first = new Date(Date.UTC(year, 0, 1)).getUTCDay(), sun = 1 + ((7 - first) % 7) + 14; return Array.from({ length: 11 }, (_, i) => d(sun - 10 + i)).concat(d(sun + 5)); }

/**
 * Checks the practice scans: what the app worked out, against a second and much simpler way of counting.
 * Second way: the first time in and the last time out of a person, or 10 PM when there is none. People who were Excused, or whose card is not simple, are only counted, not compared.
 */
export async function checkPractice(B, days, tell) {
  const out = { days: [], people: 0, same: 0, skipped: 0, wrong: [], notes: {}, unknown: [] };
  for (const day of days) {
    if (tell) tell(day); const r = await B.dayReport(day), scans = r.events.filter((e) => e.kind === 'scan'), by = {}; out.days.push({ day, scans: scans.length });
    Object.entries(r.results).forEach(([, x]) => { const k = typeof x === 'string' ? x : String((x && x.result) || x); out.notes[k] = (out.notes[k] || 0) + 1; });
    scans.forEach((e) => { (by[e.vid] = by[e.vid] || []).push(e); });
    Object.entries(r.times).forEach(([id, t]) => {
      out.people++; const l = (by[id] || []).slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at)), simple = l.length && l.every((e) => /^(In|Out|)$/.test(e.action || '')) && t.stints.length === 1, tin = l.find((e) => e.action !== 'Out'), outs = l.filter((e) => e.action === 'Out' && tin && Date.parse(e.at) > Date.parse(tin.at));
      if (!simple || !tin || t.stints[0].card) { out.skipped++; return; }
      const end = outs.length ? Date.parse(outs[0].at) : t.auto ? new Date(t.stints[0].tout).getTime() : 0, ms = end ? end - Date.parse(tin.at) : t.ms;
      if (t.auto && !outs.length && new Date(end + 28800000).toISOString().slice(11, 16) !== '22:00') { out.wrong.push(t.name + ', ' + day + ': timed out by the app at another time than 10 PM'); return; }
      if (Math.abs(ms - t.ms) > 60000) out.wrong.push(t.name + ', ' + day + ': the app says ' + (t.ms / 3600000).toFixed(2) + ' hours, the second way ' + (ms / 3600000).toFixed(2)); else out.same++;
    });
  }
  return out;
}

const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);
/**
 * The final check, for the button and for the clock (lib/auto-ready.js). Clears the practice records and looks at the whole setup.
 * x = { people, settings, officers }, backup = saves a file first (only with the button). Gives { good, bad, removed, kept }: kept = practice was not cleared, because the two ways of counting differ.
 */
export async function finalCheck(B, { people, settings, officers }, say, backup) {
  const bad = [], good = [], note = (ok, t) => (ok ? good : bad).push(t), year = (people && people.dutyYear) || '', R = settings.ready || {}, mine = String(R.year || '') === year ? R : {}, days = listDays(people), fin = people && people.final, tested = mine.labels && fin && mine.labels.final === fin.at, dates = mine.dates && mine.dates.list === days.join(), offs = mine.officers;
  const admins = officers.filter((o) => o.active && o.manage), ic = settings.mainIc && people && people.ids.find((p) => p.ID === settings.mainIc), icMail = officers.find((o) => o.active && o.vid && o.vid === settings.mainIc), okOff = admins.length > 1 && ic && icMail;
  say('Checking the practice scans…'); const plan = await B.practicePlan(), r = await checkPractice(B, plan.days.filter((d) => d.scans).map((d) => d.day)), kept = r.wrong.length > 0; let removed = 0; note(!kept, kept ? r.wrong.length + ' practice times differ from the second way of counting, so practice is not cleared' : 'Practice scans: nothing amiss');
  if (backup) { say('Saving a backup…'); await backup(); note(true, 'Backup saved in your Downloads folder'); }
  if (!kept && (plan.counts.records || plan.extra.length)) { say('Clearing…'); removed = (await B.clearPractice(false)).removed; note(true, many(removed, 'practice record', 'practice records') + ' cleared'); }
  note(!!fin, fin ? 'The IDs are final' : 'The IDs are not final yet (step 2)'); note(!!tested, tested ? 'A new label was scanned' : 'No new label was scanned yet (step 3)'); note(!!dates, dates ? 'The duty dates are confirmed' : 'The duty dates are not confirmed (step 4)'); note(!!offs && !!okOff, offs && okOff ? 'Officers and the main Incident Commander are right' : 'Officers are not confirmed (step 5)');
  note((settings.timeRule || '') === '', settings.timeRule ? 'Time rule: people can come and go. The normal rule is one time out a day' : 'Time rule: one time out a day'); note(!!(settings.usableSpares || (people && people.usableSpares)), settings.usableSpares ? 'Spare ID cards in hand: ' + settings.usableSpares : 'Spare ID cards in hand is empty, so all of them are offered'); note(!!(people && people.ids.length), 'People: ' + (people ? people.ids.length : 0));
  return { good, bad, removed, kept };
}

// The final list waits on this device while someone on another phone confirms it. Names and emails, so it goes as soon as it is saved or taken back, and after two days at most.
const WAIT = 'duty.ids.wait', waiting = () => { try { const x = JSON.parse(localStorage.getItem(WAIT) || 'null'); if (x && Date.now() - x.at < 172800000) return x; localStorage.removeItem(WAIT); } catch (e) { /* no storage */ } return null; }, forgetIds = () => { try { localStorage.removeItem(WAIT); } catch (e) { /* no storage */ } };
/** A short code of the list, so that what is saved is exactly what was confirmed. */
const codeOf = (rows) => { let a = 5381, b = 52711; for (const c of JSON.stringify(rows.map((r) => [r.id, r.name, r.key]))) { a = (a * 33 ^ c.charCodeAt(0)) >>> 0; b = (b * 31 + c.charCodeAt(0)) >>> 0; } return (a.toString(36) + b.toString(36)).toUpperCase().slice(0, 8); };
const scansLeft = async (B) => { const p = await B.practicePlan(); return p.events.filter((e) => e.kind === 'scan').length + p.go.filter((e) => e.kind === 'link').length; };
/** Everyone's label, and Spare IDs on the empty places of the last page. */
export const withSpares = (ids) => { const l = ids.filter((p) => p.Type !== 'Spare ID').map((p) => ({ id: p.ID, name: p.Name })); return l.concat(ids.filter((p) => p.Type === 'Spare ID').map((p) => p.ID).sort().slice(0, (30 - l.length % 30) % 30).map((id) => ({ id, name: 'SPARE ID' }))); };
const saved = (onlyNew) => 'Saved. Phones and dashboards get the new IDs by themselves. Next: ' + (onlyNew ? 'labels for the new people (step 3), the labels of everyone else stay right' : 'print the labels (step 3)') + ', and bring the same IDs into the spreadsheet.';

export function panel(box, T) {
  const { B, el, dayName, when, count } = T, P = (t, c) => el('p', t, c), row = (...x) => { const r = el('div', undefined, 'row'); r.append(...x.filter(Boolean)); return r; }, btn = (t, id, c) => { const b = el('button', t, c); b.id = id; return b; }, bul = (l, id) => { const u = el('ul'); if (id) u.id = id; u.append(...l.map((x) => el('li', x))); return u; };
  const more = (title, items) => { const d = el('details'); d.append(el('summary', title), bul(items)); return d; };
  let busy = false, names = null, tabs = null, link = '', openStep = -1;
  /** One step. ok = green. */
  const step = (n, title, ok, words) => { const s = el('details', undefined, 'step' + (ok ? ' ok' : '')), h = el('summary'); s.id = 'step' + n; h.append(el('b', (ok ? '✓ ' : n + '. ') + title), el('span', words, 'muted')); s.append(h); s.open = openStep === n; s.ontoggle = () => { if (s.open) openStep = n; else if (openStep === n) openStep = -1; }; const st = el('div', '', 'st'); st.id = 'st' + n; st.setAttribute('role', 'status'); return { s, st, add: (...x) => s.append(...x.filter(Boolean)), say: (t, k) => { st.textContent = t; st.className = 'st' + (k ? ' ' + k : ''); } }; };
  const run = (b, S, fn) => { b.onclick = async () => { if (busy) return; busy = true; b.disabled = true; try { await fn(); } catch (e) { S.say(B.why(e), 'bad'); } finally { busy = false; b.disabled = false; } }; };
  const keep = async (x) => { await B.saveSettings({ ready: x }); await T.changed(); };

  function draw() {
    const { people, settings, officers } = T.now(), me = B.me(), R = settings.ready || {}, year = (people && people.dutyYear) || '', mine = String(R.year || '') === year ? R : {}, now = Date.now(), today = B.ymd(now), days = listDays(people), first = days[0] || '', started = !!first && today >= first, S = {}, stamp = (x) => ({ at: Date.now(), by: B.me(), ...x });
    const back = T.millis(settings.lastBackup), chk = mine.check, cleared = mine.cleared, fin = people && people.final, dates = mine.dates && mine.dates.list === days.join(), offs = mine.officers, end = mine.end;
    const admins = officers.filter((o) => o.active && o.manage), ic = settings.mainIc && people && people.ids.find((p) => p.ID === settings.mainIc), icMail = officers.find((o) => o.active && o.vid && o.vid === settings.mainIc);

    // 1 Practice scans
    S[1] = step(1, 'Check the practice scans, back up, clear', !!cleared, cleared ? 'Cleared ' + when(cleared.at) : chk ? 'Checked. Next: back up, then clear' : 'Not done yet');
    const c1 = btn('Check the practice scans', 'rd1', chk ? '' : 'main'), c2 = btn('Save everything as a backup', 'rd2', chk && !(back > chk.at) ? 'main' : ''), c3 = btn('Clear the practice records', 'rd3', 'main'); c2.disabled = !chk; c3.disabled = !(chk && back > chk.at);
    S[1].add(P('The app compares every practice day with a second way of counting. Clearing opens only after the check and a backup. The stock of Logistics and notes about patients are never touched.'), P('Before you clear: every phone must say “Everything is sent”.', 'muted'), row(c1, c2, c3), S[1].st);
    run(c1, S[1], async () => { S[1].say('Checking…'); const plan = await B.practicePlan(), r = await checkPractice(B, plan.days.filter((d) => d.scans).map((d) => d.day), (d) => S[1].say('Checking ' + dayName(d) + '…'));
      await keep({ year, check: stamp({ days: r.days.length, wrong: r.wrong.length }) }); again(1, (r.days.length ? 'Practice days: ' + r.days.length + '\nPeople: ' + r.people + '\n• Counted the same in both ways: ' + r.same + '\n• Not simple, so only counted once: ' + r.skipped + '\n• Different: ' + r.wrong.length + r.wrong.slice(0, 20).map((x) => '\n   ' + x).join('') + '\nWhat happened to the scans:' + Object.entries(r.notes).sort((a, b) => b[1] - a[1]).map(([k, n]) => '\n• ' + k + ': ' + n).join('') : 'There are no practice scans.') + (r.wrong.length ? '\nLook at the differences before you clear anything.' : '\nNothing amiss.'), r.wrong.length ? 'bad' : 'ok'); });
    run(c2, S[1], async () => { S[1].say('Saving the backup…'); await T.backup(); again(1, 'The backup is in your Downloads folder. Copy it somewhere safe. Now the practice records can be cleared.', 'ok'); });
    run(c3, S[1], async () => { const plan = await B.practicePlan(), c = plan.counts, w = el('div', undefined, 'box red'), yes = btn('Clear them', 'rd3y', 'danger'), no = btn('Cancel', 'rd3n'); w.id = 'rd3box';
      if (!c.records && !plan.extra.length) { await keep({ year, cleared: stamp({ n: 0 }) }); return again(1, 'There was nothing to clear.', 'ok'); }
      const late = Math.max(0, ...plan.events.map((e) => T.millis(e.srv))); if (late > chk.at || late > back) return S[1].say('New practice records came in after the check or the backup. Do both again first.', 'bad');
      w.append(el('h2', 'Clear these practice records?'), bul(plan.days.map((d) => dayName(d.day) + ': ' + count(d.scans, 'scan', 'scans') + ', ' + count(d.actions, 'other action', 'other actions')).concat(c.walkins ? [count(c.walkins, 'practice walk-in', 'practice walk-ins')] : [], c.links ? [count(c.links, 'Spare ID link', 'Spare ID links')] : [], c.patients ? [count(c.patients, 'made-up patient', 'made-up patients')] : [])), P('This can’t be undone, except from the backup.'), row(yes, no)); S[1].st.before(w); no.onclick = () => w.remove();
      run2(yes, S[1], async () => { S[1].say('Clearing…'); const r = await B.clearPractice(false, (a, b) => S[1].say('Clearing: ' + a + ' of ' + b + '…')); await keep({ year, cleared: stamp({ n: r.removed }) }); again(1, count(r.removed, 'practice record', 'practice records') + ' cleared.', 'ok'); }); });

    // 2 Final IDs
    const F = S[2] = step(2, 'Finalize the IDs', !!fin, fin ? count(fin.n, 'person', 'people') + ', ' + when(fin.at) : 'Needs the final list of names, and two people'), ask = el('div'); ask.id = 'finbox';
    const f1 = btn('Choose the file of names', 'finpick', 'main'), fi = el('input'), ta = el('textarea'), f2 = btn('Use the pasted names', 'finpaste'); fi.type = 'file'; fi.id = 'finfile'; fi.accept = '.xlsx,.csv,.docx,.pdf,.txt'; fi.hidden = true; ta.id = 'fintext'; ta.placeholder = 'One name on each line'; ta.setAttribute('aria-label', 'Pasted names');
    F.add(P('Give the app the final list: a file with only names (spreadsheet, Word or a normal PDF), or paste them. It finds each person in the tracker. Everyone on the list gets an ID. Nothing is saved before you have seen it and a second person has confirmed.'), started ? P('The first duty day has started, so everyone keeps their number and only new numbers are added.', 'st warn') : P('Everyone is numbered in alphabetical order. When the IDs are already final, or duty has started, new people can be added at the end, so that nobody’s label becomes wrong.', 'muted'), row(f1, fi), el('details'), ask, F.st);
    // Asked on another phone: that comes first, until it is finished or taken back
    B.pairGet('ids').then((p) => {
      const w = waiting(); if (!p || !p.mine) { if (w) forgetIds(); return; } const same = w && w.text === p.what && codeOf(w.final.rows) === w.code; F.s.open = true;
      f1.disabled = f2.disabled = true; F.st.before(farCard(B, 'ids', p, { finish: 'Finish: save the final IDs', forget: forgetIds, redraw: (t, k) => again(2, t || '', k), work: same ? async (tell) => {
        if (w.renumber && started) throw new Error('Duty has started, so nobody may get another number any more. Take it back, and add the new people at the end.'); if (w.renumber && await scansLeft(B)) throw new Error('There are practice scans again. First do step 1, then come back.');
        tell('Reading the tracker…'); const t = await T.tracker(); tell('Saving…'); await T.save(apply(t.tabs, w.final), w.final, t.link || w.link); forgetIds(); await B.pairDone('ids'); await T.changed(); again(2, saved(w.onlyNew), 'ok');
      } : null }));
    }).catch(() => {});
    const pd = F.s.querySelector(':scope > details:not([id])'); pd.append(el('summary', 'Paste the names instead'), ta, row(f2));
    f1.onclick = () => { fi.value = ''; fi.click(); };
    const begin = async (get) => { ask.replaceChildren(); F.say('Reading the names…'); names = await get(); if (!names.names.length) throw new Error('No names were found. Paste them instead, one on each line.'); F.say('Reading the tracker…'); const t = await T.tracker(); tabs = t.tabs; link = t.link; sort(); };
    fi.onchange = () => { if (fi.files[0]) guard(F, () => begin(() => fromFile(fi.files[0]))); }; run(f2, F, () => begin(async () => fromText(ta.value)));

    /** The questions: who is who. */
    function sort() {
      const base = fin && T.final() ? apply(tabs, T.final()) : tabs, all = roll(base), m = match(names.names, all), kids = [], pick = new Map(), cards = new Map(), asks = m.list.filter((x) => x.state === 'ask'), none = m.list.filter((x) => x.state === 'none'), find = (q) => { const w = q.toLowerCase().split(/[\s,]+/).filter(Boolean); return w.length ? all.filter((p) => w.every((x) => p.name.toLowerCase().includes(x))).slice(0, 6) : []; };
      m.list.forEach((x) => { if (x.state === 'same') pick.set(x, x.who); });
      kids.push(el('h3', 'What was found'), bul([count(names.names.length, 'name', 'names') + ' on the list', count(m.list.filter((x) => x.state === 'same').length, 'name was', 'names were') + ' found in the tracker', count(asks.length, 'name needs', 'names need') + ' your answer', count(none.length, 'name is', 'names are') + ' not in the tracker'], 'finsum'));
      if ((names.notes || []).length) { const n = el('div', 'Not read:\n' + names.notes.map((x) => '• ' + x).join('\n') + '\nIf there are names in it, show it in the file and choose the file again.', 'st warn'); n.id = 'finnotes'; kids.push(n); }
      if (names.left.length) { const d = more('Look at these: not used as a name (' + names.left.length + ')', names.left); d.id = 'finleft'; kids.push(d); }
      const show = (p) => p.name + (p.id ? ' (' + p.id + ')' : ' (no ID yet)');
      const card = (x, title, opts, def) => { const b = el('div', undefined, 'askone'), g = 'q' + kids.length, msg = el('div', '', 'st bad'), twins = new Set(); b.append(el('b', x.name), P(title, 'muted')); msg.hidden = true; msg.setAttribute('role', 'status');
        const add = (p, words, on) => { const l = el('label', undefined, 'tick'), r = el('input'); r.type = 'radio'; r.name = g; r.checked = !!on; r.className = 'radio'; r.onchange = () => { pick.set(x, p); left(); }; if (on) pick.set(x, p); l.append(r, el('span', words)); b.insertBefore(l, q); return r; };
        const q = el('input'), hits = el('div'); q.type = 'search'; q.placeholder = 'Someone else: type a name'; q.className = 'wide'; q.setAttribute('aria-label', 'Find someone else for ' + x.name); q.oninput = () => { hits.replaceChildren(...find(q.value).map((p) => { const h = el('button', show(p)); h.onclick = () => { add(p, show(p), true).checked = true; q.value = ''; hits.replaceChildren(); left(); }; return h; })); }; hits.className = 'hits'; b.append(q, hits, msg);
        const twin = (y) => { if (twins.has(y.name)) return; twins.add(y.name); add({ same: y }, y.name === x.name ? 'The same person as on the other line, written twice' : 'The same person as “' + y.name + '”, written twice'); };
        opts.forEach((p) => add(p, show(p) + (p.cleared ? '' : ', not cleared') + (p.cat ? ', ' + p.cat : ''))); if (x.state === 'ask') x.near.slice(0, 5).forEach(twin); add('none', opts.length ? 'Nobody of these: a new person, not in the tracker' : 'A new person, not in the tracker', def);
        cards.set(x, { b, msg, twin }); return b; };
      const WHY = { two: 'More than one person has this name. Which one?', close: 'Someone else has nearly the same name. Which one?', almost: 'Almost the same. Is it this person?', family: 'The family name is the same. Is it this person?', taken: 'Another line of the list was already matched with this person. Is it the same person written twice, or somebody else?', again: 'Another line of the list has nearly the same name. Is it the same person written twice, or somebody else?' };
      if (asks.length) { kids.push(el('h3', 'Who is this?')); asks.forEach((x) => kids.push(card(x, WHY[x.why] + (x.near.some((y) => y.name === x.name) && !/^(taken|again)$/.test(x.why) ? ' This name is on the list more than once: answer each line.' : ''), x.maybe))); }
      if (none.length) { kids.push(el('h3', 'Not in the tracker'), P('They get an ID and a flag. If someone is in the tracker under another name, find them here.', 'muted')); none.forEach((x) => kids.push(card(x, 'Not found in the tracker.', [], true))); }
      const go = btn('Next', 'finnext', 'main'), note = P('', 'muted'); note.id = 'finnote'; kids.push(note, row(go)); ask.replaceChildren(...kids); F.say('');
      const left = () => { const r = settle(m.list, pick); cards.forEach((c, x) => { const w = r.bad.get(x); c.msg.hidden = !w; if (!w) { c.msg.textContent = ''; return; } if (w.why === 'both') c.twin(w.other); c.msg.textContent = w.why === 'both' ? 'This person is also chosen for ' + (w.other.name === x.name ? 'the other line with this name' : '“' + w.other.name + '”') + '. One line must be somebody else, or the same person written twice.' : 'Both lines say “written twice”. For one of them, choose who it is.'; });
        const n = r.open.length, k = r.bad.size; go.disabled = n + k > 0; note.className = k ? 'st bad' : 'muted'; note.textContent = [n ? n + ' still without an answer.' : '', k ? 'One person is chosen for more than one line. Look at the red words above.' : ''].filter(Boolean).join(' '); }; left();
      go.onclick = () => { const r = settle(m.list, pick); if (!r.open.length && !r.bad.size) rest(all, r); };
    }
    /** Who has an ID but is not on the list, and who of the new people is a doctor. */
    function rest(all, { on, fresh }) {
      const out = all.filter((p) => p.id && !on.has(p)), kids = [], what = new Map(), doc = new Set(), go = btn('Show what changes', 'finshow', 'main'), note = P('', 'muted'), left = () => { const n = out.filter((p) => !what.has(p)).length; go.disabled = n > 0; note.textContent = n ? n + ' still without an answer.' : ''; };
      if (fresh.length) { kids.push(el('h3', 'New people: who is a doctor?')); fresh.forEach((x) => { const l = el('label', undefined, 'tick'), c = el('input'); c.type = 'checkbox'; c.onchange = () => (c.checked ? doc.add(x) : doc.delete(x)); l.append(c, el('span', x.name)); kids.push(l); }); }
      if (out.length) { kids.push(el('h3', 'They have an ID, but are not on the final list (' + out.length + ')'), P('Decide for each person. A number that is taken away is not given to somebody else this year.', 'muted'));
        out.forEach((p, i) => { const b = el('div', undefined, 'askone'); b.append(el('b', p.name + ' (' + p.id + ')')); [['drop', 'Take the ID away'], ['keep', 'Keep the ID, with a flag on the card']].forEach(([k, w]) => { const l = el('label', undefined, 'tick'), r = el('input'); r.type = 'radio'; r.className = 'radio'; r.name = 'out' + i; r.value = k; r.onchange = () => { what.set(p, k); left(); }; l.append(r, el('span', w)); b.append(l); }); kids.push(b); }); }
      const b0 = btn('Back', 'finback'); b0.onclick = sort; kids.push(note, row(go, b0)); ask.replaceChildren(...kids); left(); ask.scrollIntoView({ block: 'start' });
      go.onclick = () => { const chosen = [...on].map(([p, typed]) => ({ ...p, typed, how: 'list' })).concat(fresh.map((x) => asNew(x.name, doc.has(x))), out.filter((p) => what.get(p) === 'keep').map((p) => ({ ...p, how: 'keep' })));
        guard(F, () => show(all, chosen)); };
    }
    /** mode: 'end' = only the new people get a number, 'again' = everyone in alphabetical order. IDs that are already final, or a started duty: 'end' comes first. */
    async function show(all, chosen, mode) {
      const old = T.final(), printed = !!(fin && old), high = all.reduce((m, p) => { const k = /SLVD/.test(p.id) ? 'D' : 'V', n = +((p.id.match(/(\d+)$/) || [])[1] || 0); if (p.id) m[k] = Math.max(m[k], n); return m; }, { V: 0, D: 0 }), last = { V: Math.max(high.V, (old && old.last && old.last.V) || 0), D: Math.max(high.D, (old && old.last && old.last.D) || 0) };
      const give = (again) => number(chosen, { year, again, last, flags: (people && people.flags) || {}, by: me, at: Date.now() }), again2 = !started && (mode ? mode === 'again' : !printed), res = give(again2), ch = changes(res.rows, all), others = printed && !started ? changes(give(true).rows, all).other.length : 0, kids = [el('h3', 'What changes')], sayRow = (r) => r.name + ' (' + r.id + ')';
      if (!ch.fresh.length && !ch.other.length && !ch.gone.length && old && old.rows.length === res.rows.length) { ask.replaceChildren(); F.say('Nothing has changed.', 'ok'); if (others) { const b = btn('Number everyone again in alphabetical order', 'finagain'); b.onclick = () => guard(F, () => show(all, chosen, 'again')); ask.append(P('Some people were added at the end, so the numbers are not in alphabetical order. That is fine. If you number everyone again, ' + count(others, 'person gets', 'people get') + ' another number, and the printed labels of those are wrong.', 'muted'), row(b)); } return; }
      if (others) { const w = el('div', undefined, 'askone'); w.id = 'finhow'; w.append(el('b', 'The IDs were final already. How should the numbers be given?'));
        [['end', 'Only add the new people at the end. Everyone else keeps their number, and their label stays right.'], ['again', 'Number everyone again in alphabetical order. ' + count(others, 'person gets', 'people get') + ' another number. The labels already printed for ' + (others === 1 ? 'that person is' : 'those ' + others + ' are') + ' wrong and must be thrown away.']].forEach(([k, t]) => { const l = el('label', undefined, 'tick'), r = el('input'); r.type = 'radio'; r.className = 'radio'; r.name = 'finhow'; r.value = k; r.checked = (k === 'again') === again2; r.onchange = () => guard(F, () => show(all, chosen, k)); l.append(r, el('span', t)); w.append(l); }); kids.splice(0, 0, w); }
      else if (again2 && ch.other.length) kids.push(el('div', count(ch.other.length, 'person gets', 'people get') + ' another number than in the tracker now. Any label printed for them before today is wrong.', 'st warn'));
      const plan = again2 ? await B.practicePlan() : null, dirty = plan && plan.events.filter((e) => e.kind === 'scan').length + plan.go.filter((e) => e.kind === 'link').length;
      kids.push(bul([count(res.rows.length, 'person has', 'people have') + ' an ID after this: ' + count(res.rows.filter((r) => r.type === 'Volunteer').length, 'volunteer', 'volunteers') + ' and ' + count(res.rows.filter((r) => r.type === 'Doctor').length, 'doctor', 'doctors')], 'finafter'));
      [['New', ch.fresh, sayRow], ['Another number', ch.other, (r) => r.name + ': ' + r.was + ' → ' + r.id], ['Same number', ch.same, sayRow], ['No ID any more', ch.gone, (p) => p.name + ' (' + p.id + ')'], ['Flagged', ch.flagged, (r) => sayRow(r) + ': ' + flagText(r.flag)], ['No email: no certificate by email, and can’t be a Scribe', res.rows.filter((r) => !r.email), sayRow]].forEach(([t, l, f]) => { if (l.length) kids.push(more(t + ' (' + l.length + ')', l.map(f))); });
      const yes = btn('Save the final IDs, with a second person', 'finsave', 'main'), b0 = btn('Cancel', 'fincancel'); b0.onclick = () => { ask.replaceChildren(); F.say('Cancelled. Nothing was changed.'); };
      if (dirty) { yes.disabled = true; kids.push(el('div', 'There are still practice scans. When the numbers change, an old scan would land under another person. First do step 1, then come back.', 'st bad')); }
      kids.push(row(yes, b0)); ask.replaceChildren(...kids); F.say('');
      yes.onclick = () => guard(F, async () => {
        const code = codeOf(res.rows), text = count(res.rows.length, 'person', 'people') + ', ' + ch.fresh.length + ' new, ' + ch.gone.length + ' without an ID any more, list ' + code, final = { year, at: Date.now(), by: me, last: res.last, rows: res.rows.map((r) => ({ id: r.id, was: r.was, name: r.name, key: r.key, cat: r.cat, type: r.type, flag: r.flag })) };
        const ok = await twoPeople(B, 'ids', text, text + '.', async (tell) => { tell('Saving…'); await T.save(apply(tabs, final), final, link); }, () => { localStorage.setItem(WAIT, JSON.stringify({ at: Date.now(), text, code, link, final, renumber: again2, onlyNew: printed && !ch.other.length })); }); if (ok && ok.later) return again(2, 'Now send the link to the second person.', 'ok'); if (!ok) return F.say('Cancelled. Nothing was changed.');
        names = null; await T.changed(); openStep = 2; again(2, saved(printed && !ch.other.length), 'ok');
      });
    }
    if (fin) { const d = btn('Save the IDs for the spreadsheet', 'finfile2'); F.st.before(P('The spreadsheet is the backup system, so it needs the same IDs. Save this file, put it in the group’s Google Drive, then in the tracker: Tracker > Bring in the final IDs from Sinulog Duty.'), row(d)); run(d, F, async () => { await T.idsFile(); F.say('The file is in your Downloads folder. It has names and emails: do not post or share it.', 'ok'); }); }
    const fl = Object.entries((people && people.flags) || {}); if (fl.length) { const d = el('details'), u = el('ul'), open = fl.filter(([, f]) => !f.done && !f.ack).length; d.id = 'flags'; d.append(el('summary', 'Flagged people (' + fl.length + (open ? ', ' + open + ' not seen yet' : '') + ')'), P('A flag never goes away. “Seen” only says that an Admin knows about it. When the person is cleared in the tracker and the people are loaded again, the day is added.', 'muted'), u); fl.sort().forEach(([id, f]) => { const p = people.ids.find((x) => x.ID === id), li = el('li'); li.append(el('b', (p ? p.Name : f.name) + ' (' + id + ')'), document.createTextNode(flagText(f))); if (!f.ack) { const b = el('button', 'Seen'); b.onclick = () => guard(F, async () => { const o = officers.find((x) => x.email === me); await B.seenFlag(id, (o && o.name) || me); await T.changed(); again(2, 'Noted.', 'ok'); }); li.append(el('br'), b); } u.append(li); }); F.add(d); }

    // 3 Labels
    const tested = mine.labels && fin && mine.labels.final === fin.at; S[3] = step(3, 'Print the labels and scan one', !!tested, tested ? 'One label was scanned' : 'After the IDs are final'); const l1 = btn('Make the label pages (PDF)', 'lab1', 'main'), l2 = btn('Look for the test scan', 'lab2'); l1.disabled = l2.disabled = !fin;
    S[3].add(fin ? null : P('First finalize the IDs. Never print labels before that.', 'st warn'), P('A4 paper, 30 labels a page. Spare IDs fill the last page: write their number under Spare ID cards in hand (Admin page) when they are printed. Print at 100 %, not “fit to page”. Print the first page, scan one label with a phone, press Look for the test scan, and only then cut the rest. Throw away every older label.'), row(l1, l2), S[3].st);
    run(l1, S[3], async () => { S[3].say('Making the pages…'); const m = await import('./labels.js?v=' + B.VERSION), l = withSpares(people.ids), f = await m.labelsPdf(l, year), a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = 'QR labels ' + year + ' made ' + B.ymd(Date.now()) + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); S[3].say(count(l.length, 'label', 'labels') + ' on ' + count(Math.ceil(l.length / 30), 'page', 'pages') + '. The file is in your Downloads folder.', 'ok'); });
    run(l2, S[3], async () => { S[3].say('Looking…'); const d = await B.liveDay(), s = d.scans.filter((x) => new Date(x.at || x.time).getTime() > fin.at).pop(); if (!s) return S[3].say('No scan has arrived today since the IDs were made. Scan one new label with a phone that has internet, then press again.', 'warn'); const p = people.ids.find((x) => x.ID === s.vid); await keep({ year, labels: stamp({ final: fin.at, id: s.vid }) }); again(3, 'The newest scan is ' + (p ? p.Name : 'unknown') + ' (' + s.vid + '). Is that the name on the label you scanned? If yes, cut the rest. If not, stop and tell the other Admins.', 'ok'); });

    // 4 Dates
    const base = year ? baseDays(+year) : [], odd = days.filter((d) => !base.includes(d)), gone = base.filter((d) => !days.includes(d)); S[4] = step(4, 'Confirm the duty dates', !!dates, dates ? 'Confirmed ' + when(mine.dates.at) : days.length ? count(days.length, 'day', 'days') + ', not confirmed' : 'No dates yet'); const d1 = btn('These dates are right', 'dat1', 'main'); d1.disabled = !days.length;
    S[4].add(P('The usual dates of a year: the 10 days before the third Sunday of January, that Sunday, and the Friday after. To change them, open Duty dates further down on this page.'), bul(days.map((d) => dayName(d) + ': ' + (dayTitle(year, d) || (((people && people.days) || []).find((x) => x.Date === d) || {}).Name || 'Duty day') + (odd.includes(d) ? ' (not one of the usual dates)' : ''))), gone.length ? el('div', 'Usual dates that are missing:\n' + gone.map((d) => '• ' + dayName(d) + ': ' + dayTitle(year, d)).join('\n') + '\nIf they are duty days, add them under Duty dates further down on this page.', 'st warn') : null, row(d1), S[4].st);
    run(d1, S[4], async () => { await keep({ year, dates: stamp({ list: days.join() }) }); again(4, 'Confirmed.', 'ok'); });

    // 5 Officers
    const few = admins.length < 2, okOff = !few && ic && icMail; S[5] = step(5, 'Check the officers and the main Incident Commander', !!offs && !!okOff, offs && okOff ? 'Checked ' + when(offs.at) : few ? 'At least two Admins are needed' : !ic ? 'No main Incident Commander' : !icMail ? 'The main Incident Commander has no account linked' : 'Not confirmed'); const o1 = btn('These are right', 'off1', 'main'); o1.disabled = !okOff;
    S[5].add(el('h3', 'Main Incident Commander'), P(ic ? ic.Name + (icMail ? ', signs in with ' + icMail.email : ': no officer account is linked to this ID. Open Officers, find their account and press Link their ID.') : 'Nobody is chosen. Choose one in the part Main Incident Commander.'), el('h3', 'Admins (' + admins.length + ')'), bul(admins.map((o) => (o.name || o.email))), more('Everyone who has access (' + officers.filter((o) => o.active).length + ')', officers.filter((o) => o.active).map((o) => (o.name || o.email) + ' (' + o.email + ')')), row(o1), S[5].st);
    run(o1, S[5], async () => { await keep({ year, officers: stamp({}) }); again(5, 'Confirmed.', 'ok'); });

    // 6 Final check
    S[6] = step(6, 'Final check', !!end, end ? 'Done ' + when(end.at) : first ? 'Practice stops at 6 PM on ' + dayName(B.ymd(Date.parse(first + 'T12:00:00+08:00') - 86400000)) : ''); const e1 = btn('Do the final check', 'end1', 'main');
    S[6].add(P('Do this after the last practice scan. It checks the practice scans again, saves a backup, clears them, and looks at the whole setup. From 6 PM on the day before duty until midnight, Firebase takes no practice scans. That can’t be changed here, and it ends by itself, so a real scan is never refused.'), P('Nobody pressed it by then? At 6 PM the app does it by itself, as soon as an Admin has the scanner, the dashboard, this page or the home page open.'), row(e1), S[6].st);
    run(e1, S[6], async () => {
      if (started) return S[6].say('Duty has started. This check is for before the first duty day.', 'warn');
      const { good, bad, removed, kept } = await finalCheck(B, { people, settings, officers }, (x) => S[6].say(x), T.backup); if (!kept) await keep({ year, check: stamp({}), cleared: stamp({ n: removed }) });
      if (!bad.length) await keep({ year, end: stamp({}), auto: { at: Date.now(), by: B.me(), first, n: removed, bad: 0, list: [], kept: false } }); again(6, (bad.length ? 'Not ready yet:' + bad.map((x) => '\n• ' + x).join('') + '\n' : 'Ready for duty.\n') + 'In order:' + good.map((x) => '\n• ' + x).join(''), bad.length ? 'bad' : 'ok');
    });
    if (mine.auto && mine.auto.first === first && !end) S[6].say('The app did this by itself ' + when(mine.auto.at) + ' on the device of ' + mine.auto.by + '. ' + (mine.auto.kept ? 'Practice is not cleared yet. ' : '') + 'To look at:' + (mine.auto.list || []).map((x) => '\n• ' + x).join('') + '\nPut it right, then press the button.', 'bad');
    const n = [cleared, fin, tested, dates, offs && okOff, end].filter(Boolean).length; T.head(started ? 'Duty has started' : n + ' of 6 steps done');
    const top = lockOn(people, now) ? el('div', 'Practice is closed now. Real scans start at midnight.', 'st ok') : null;
    box.replaceChildren(...[top, ...[1, 2, 3, 4, 5, 6].map((i) => S[i].s)].filter(Boolean)); return S;
  }
  const guard = async (S, fn) => { if (busy) return; busy = true; try { await fn(); } catch (e) { S.say(B.why(e), 'bad'); } finally { busy = false; } }, run2 = (b, S, fn) => { b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { S.say(B.why(e), 'bad'); b.disabled = false; } }; };
  const again = (n, text, kind) => { openStep = n; draw()[n].say(text, kind); };
  draw(); return { draw: () => { if (!busy) draw(); } };
}
