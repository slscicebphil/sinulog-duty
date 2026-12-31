/*
 * patients-page.js: the part "Patient records" of the Admin page. Loaded only when an Admin opens it.
 * ON and OFF, who can be a Scribe, allowing real patients (who approved it, and when), what may be deleted after 5 years, one patient who asks, and tidying up after the Tour of Duty.
 */
import { twoPeople, farCard, runFar } from './two.js';
export function panel(box, tools) {
  const { B, F, el, say, dayName, changed } = tools, P = (t, c) => el('p', t, c), btn = (t, c, id) => { const b = el('button', t, c); b.id = id; return b; };
  const field = (id, label, type) => { const l = el('label', label, 'over'), i = el('input', undefined, type ? '' : 'typed'); l.htmlFor = i.id = id; i.type = type || 'text'; if (type === 'text') i.style.width = '100%'; i.autocomplete = 'off'; return [l, i]; };
  const st = el('div', 'Loading…', 'st'); st.id = 's14'; st.setAttribute('role', 'status'); const note = (t, k) => say('s14', t, k), body = el('div'); body.id = 'patbody'; box.replaceChildren(body, st);
  /** One button at a time, and a plain message if it fails. */
  let busy = false; const run = (b, fn) => { b.onclick = async () => { if (busy) return; busy = true; b.disabled = true; try { await fn(); } catch (e) { note(B.why(e), 'bad'); } finally { busy = false; b.disabled = false; } }; };
  async function draw(text, kind) {
    const { m, T, cfg, people } = await B.patientTools(), on = !!(cfg && cfg.on), real = on && cfg.real === true, out = [], row = (...x) => { const r = el('div', undefined, 'row'); r.append(...x); return r; };
    const ids = on ? await F.getDocFromServer(F.doc(B.db, 'settings', 'scribes')).then((s) => (s.exists() ? s.data().ids || [] : [])) : [], n = cfg ? await m.howMany(T).catch(() => null) : null;
    tools.head(on ? (real ? 'ON, real patients approved' : 'ON, made-up patients only') : 'OFF');
    out.push(P(on ? 'The patient records are ON.' : 'The patient records are OFF. Nothing of them shows on the phones or the laptop.'));
    if (on) {
      const steps = el('ul'); steps.append(...[ids.length ? ids.length + ' people can be chosen as Scribe. If the list of people changes, load the people again.' : 'Nobody can be a Scribe yet.',
        'On the Base laptop: deploy a volunteer to a station with the role Scribe.', 'On the Base laptop: Menu > Scribe QR code. The Scribe scans it and signs in with the email on their registration.', 'Officers: Menu > Patients and papers. The one-day pass does not open it.'].map((x) => el('li', x))); out.push(steps);
    }
    if (on && !ids.length) { const w = el('div', 'Not finished yet: the app does not know who can be a Scribe. Press this button, then Save these people.', 'st bad'), b = btn('Load who can be a Scribe', 'main', 'patload'); b.onclick = tools.load; out.push(w, row(b)); }
    const sw = btn(on ? 'Turn OFF' : 'Turn ON', on ? '' : 'main', 'patsw'); out.push(row(sw));
    run(sw, async () => { note('Saving…'); await B.saveSettings({ patients: { on: !on } }); if (on) await m.endAll(T); await changed(); await draw(on ? 'The patient records are OFF. The records are kept.' : 'The patient records are ON.', 'ok'); });
    if (n) out.push(P('Saved now: ' + n.patients + (n.patients === 1 ? ' patient' : ' patients') + ', in ' + n.saves + (n.saves === 1 ? ' record' : ' records') + '. They are never in the backup file. Patients of practice days are cleared with the other practice records.', 'muted'));

    // Real patients
    const d = el('details'); d.id = 'patreal'; d.append(el('summary', real ? 'Real patients: approved' : 'Real patients: not approved'));
    const far = on && !real ? await B.pairGet('real').catch(() => null) : null, ask = far && far.mine ? far.what.match(/^Approved by (.*), (\d{4}-\d\d-\d\d)$/) : null, allow = (who, when) => B.saveSettings({ patients: { real: true, approvedBy: who, approvedOn: when } }), DONE = 'Real patients are allowed on duty days from now on.';
    if (real) { d.append(P('Approved by ' + cfg.approvedBy + ', on ' + dayName(cfg.approvedOn) + '. Records on duty days are real. Records on practice days are still made-up.')); const b = btn('Take the approval back', '', 'patno'); d.append(row(b)); run(b, async () => { await B.saveSettings({ patients: { real: false } }); await changed(); await draw('The approval is taken back. On duty days, the patient pages are closed.', 'ok'); }); }
    else if (ask) { d.open = true; d.append(farCard(B, 'real', far, { finish: 'Finish: allow real patients', forget() {}, redraw: draw, work: async () => { await runFar(B, 'real', far); await changed(); await draw(DONE, 'ok'); } })); }
    else {
      const ul = el('ul'); ul.append(...['The records are kept in the group’s own Firebase, a Google service, for 5 years.', 'The Privacy Notice tells patients about it.', 'Who may read them: approved officers. A Scribe sees only their own station, today.'].map((x) => el('li', x)));
      const [l1, by] = field('patby', 'Who approved it (name and position)', 'text'), [l2, when] = field('patwhen', 'Date of the approval', 'date'), [l3, word] = field('patword', 'Type REAL to allow real patients'), b = btn('Allow real patients', 'danger', 'patyes');
      d.append(P('Until this is filled in, Firebase refuses every patient on a duty day. The group said yes to this for 2027:'), ul, l1, by, l2, when, l3, word, row(b));
      run(b, async () => {
        if (!on) return note('Turn the patient records ON first.', 'bad'); if (by.value.trim().length < 3 || !/^\d{4}-\d\d-\d\d$/.test(when.value)) return note('Type who approved it, and the date.', 'bad'); if (when.value > B.ymd(Date.now())) return note('The date of the approval can’t be in the future.', 'bad'); if (word.value.trim().toUpperCase() !== 'REAL') return note('Type REAL to allow real patients.', 'bad');
        const who = by.value.trim().slice(0, 120), ok = await twoPeople(B, 'real', 'Approved by ' + who + ', ' + when.value, 'Allow real patients. Approved by ' + who + ', on ' + dayName(when.value) + '.', () => allow(who, when.value), () => {}); if (ok && ok.later) return draw('Now send the link to the second person.', 'ok'); if (!ok) return note('Cancelled. Nothing was changed.'); await changed(); await draw(DONE, 'ok');
      });
    }
    out.push(d);

    // Keeping and deleting: 5 years, one patient who asks, and tidying up after the Tour of Duty
    if (cfg) {
      const w = el('details'), y = m.dueYear(people, Date.now()), box = el('div'), look = btn('See what may be deleted now', '', 'patdue'); w.id = 'patdel';
      w.append(el('summary', 'Keeping and deleting'), P('Patient records and private notes are kept for 5 years, counted from their Tour of Duty. The records of 2027 may be deleted after the Tour of Duty of 2032. Nothing is deleted by itself: an Admin looks here once a year. It takes two people.'), row(look), box);
      run(look, async () => {
        note('Looking…'); const r = await m.due(T, people); note(''); if (!r.saves && !r.notes) return box.replaceChildren(P(y < 2027 ? 'Nothing is old enough. The first records may be deleted in 2032.' : 'Nothing is left from ' + y + ' or earlier.'));
        if (r.notes && !on) return note('There are private notes to delete too. For that, first turn the patient records ON on this page. Turn them OFF again after it.', 'bad');
        const b = btn('Delete the records up to ' + r.year, 'danger', 'patduego'); box.replaceChildren(P(r.patients + (r.patients === 1 ? ' patient' : ' patients') + (r.notes ? ' and ' + r.notes + (r.notes === 1 ? ' private note' : ' private notes') : '') + ' up to the year ' + r.year + ' may be deleted now. The numbers for the daily reports stay.'), row(b));
        run(b, async () => { const k = await twoPeople(B, 'patients', 'due', 'Delete ' + r.patients + ' patients' + (r.notes ? ' and ' + r.notes + ' private notes' : '') + ', up to the year ' + r.year + ', forever.', () => m.deleteDue(T, people, (x) => note('Deleting: ' + x + '…'))); if (k === null) return note('Cancelled. Nothing was deleted.'); await draw('Deleted forever: ' + r.patients + (r.patients === 1 ? ' patient.' : ' patients.'), 'ok'); });
      });
      const o = el('details'), [l1, dy] = field('patoneday', 'Day of the visit', 'date'), [l2, no] = field('patoneno', 'Number of the patient, for example S1-A01', 'text'), f = btn('Find this patient', '', 'patone'), hit = el('div'); o.id = 'patoneb';
      o.append(el('summary', 'A patient asks to delete their record'), P('Do this only when the patient, or a parent for a child, asked for it, and you are sure that it is their record. If they came more than once, do it for each number.'), l1, dy, l2, no, row(f), hit);
      run(f, async () => {
        hit.replaceChildren(); if (!/^\d{4}-\d\d-\d\d$/.test(dy.value) || !no.value.trim()) return note('Choose the day and type the number.', 'bad'); note('Looking…'); const r = await m.findOne(T, dy.value, no.value); if (!r) return note('No patient ' + no.value.trim().toUpperCase() + ' on that day.', 'bad'); note('');
        if (r.notes && !on) return note('There are private notes to delete too. For that, first turn the patient records ON on this page. Turn them OFF again after it.', 'bad');
        const b = btn('Delete this patient', 'danger', 'patonego'); hit.append(P('Found: ' + r.no + ', ' + r.name + ', ' + dayName(r.day) + '.'), ...(r.notes ? [P('Private notes that go with it: ' + r.notes + '.')] : []), ...(r.elsewhere ? [P('There are private notes about this person too. They are kept with the visit ' + r.elsewhere.no + ', ' + dayName(r.elsewhere.day) + ', and go when that one is deleted.')] : []), row(b));
        run(b, async () => { const k = await twoPeople(B, 'patients', r.pid, 'Delete patient ' + r.no + ', ' + r.name + ', ' + dayName(r.day) + (r.notes ? ', and ' + r.notes + (r.notes === 1 ? ' private note' : ' private notes') : '') + ', forever.', () => m.deleteOne(T, r.pid)); if (k === null) return note('Cancelled. Nothing was deleted.'); await draw('Deleted forever: patient ' + r.no + '.', 'ok'); });
      }); w.append(o);
      const stop = m.tidyStop(people, Date.now()), z = el('details'); z.id = 'pattidyb'; z.append(el('summary', 'After the Tour of Duty: turn it off and tidy up'), P('It turns the patient records OFF and deletes the Scribes’ permissions and what the app knows about their emails. No patient record is deleted. First finish every daily report.'));
      if (stop) z.append(P(stop, 'muted')); else { const b = btn('Turn OFF and tidy up', 'danger', 'pattidy'); z.append(row(b)); run(b, async () => { note('Tidying up…'); await m.tidy(T, people); await changed(); await draw('Done. The patient records are OFF. All records are kept.', 'ok'); }); } w.append(z); out.push(w);
    }
    body.replaceChildren(...out); note(text || '', kind);
  }
  tools.again(() => draw().catch(() => {}));
  return draw().catch((e) => { note(B.why(e), 'bad'); throw e; });
}
