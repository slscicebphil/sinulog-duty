/*
 * patients-page.js: the part "Patient records" of the Admin page. Loaded only when an Admin opens it.
 * ON and OFF, who can be a Scribe, allowing real patients (who approved it, and when), and deleting everything after the Tour of Duty.
 */
import { twoPeople } from './two.js';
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
    const sw = btn(on ? 'Turn OFF' : 'Turn ON, with made-up patients', on ? '' : 'main', 'patsw'); out.push(row(sw));
    run(sw, async () => { note('Saving…'); await B.saveSettings({ patients: { on: !on } }); if (on) await m.endAll(T); await changed(); await draw(on ? 'The patient records are OFF. The records stay until they are deleted.' : 'The patient records are ON.', 'ok'); });
    if (n) out.push(P('Saved now: ' + n.patients + (n.patients === 1 ? ' patient' : ' patients') + ', in ' + n.saves + (n.saves === 1 ? ' record' : ' records') + '. They are never in the backup file. Patients of practice days are cleared with the other practice records.', 'muted'));

    // Real patients
    const d = el('details'); d.id = 'patreal'; d.append(el('summary', real ? 'Real patients: approved' : 'Real patients: not approved'));
    if (real) { d.append(P('Approved by ' + cfg.approvedBy + ', on ' + dayName(cfg.approvedOn) + '. Records on duty days are real. Records on practice days are still made-up.')); const b = btn('Take the approval back', '', 'patno'); d.append(row(b)); run(b, async () => { await B.saveSettings({ patients: { real: false } }); await changed(); await draw('The approval is taken back. On duty days, the patient pages are closed.', 'ok'); }); }
    else {
      const ul = el('ul'); ul.append(...['Is it okay to keep the records in the group’s own Firebase? Firebase is a Google service.', 'Who decides when the records are deleted?', 'Does the yes count for the whole Board?'].map((x) => el('li', x)));
      const [l1, by] = field('patby', 'Who approved it (name and position)', 'text'), [l2, when] = field('patwhen', 'Date of the approval', 'date'), [l3, word] = field('patword', 'Type REAL to allow real patients'), b = btn('Allow real patients', 'danger', 'patyes');
      d.append(P('Until this is filled in, Firebase refuses every patient on a duty day. First the group must have answered:'), ul, l1, by, l2, when, l3, word, row(b));
      run(b, async () => {
        if (!on) return note('Turn the patient records ON first.', 'bad'); if (by.value.trim().length < 3 || !/^\d{4}-\d\d-\d\d$/.test(when.value)) return note('Type who approved it, and the date.', 'bad'); if (when.value > B.ymd(Date.now())) return note('The date of the approval can’t be in the future.', 'bad'); if (word.value.trim().toUpperCase() !== 'REAL') return note('Type REAL to allow real patients.', 'bad');
        const who = by.value.trim().slice(0, 120), ok = await twoPeople(B, 'real', 'Approved by ' + who + ', ' + when.value, 'Allow real patients. Approved by ' + who + ', on ' + dayName(when.value) + '.', () => B.saveSettings({ patients: { real: true, approvedBy: who, approvedOn: when.value } })); if (!ok) return note('Cancelled. Nothing was changed.'); await changed(); await draw('Real patients are allowed on duty days from now on.', 'ok');
      });
    }
    out.push(d);

    // Delete everything
    if (cfg) {
      const w = el('details'), stop = m.wipeStop(people, Date.now()); w.id = 'patdel'; w.append(el('summary', 'Delete ALL patient records'), P('For after the Tour of Duty. It deletes every patient, the Scribes’ permissions and what the app knows about their emails, forever, and turns the module OFF. The numbers for the daily reports stay. First finish every daily report.'));
      if (stop) w.append(P(stop, 'muted')); else { const wd = m.wipeWord(people.dutyYear), [l, i] = field('patwipe', 'Type ' + wd), b = btn('Delete ALL patient records', 'danger', 'patgo'); w.append(l, i, row(b)); run(b, async () => { note('Deleting…'); const k = await m.wipe(T, i.value, people, (x) => note('Deleting: ' + x + '…')); await changed(); await draw('Deleted forever: ' + k + (k === 1 ? ' patient' : ' patients') + '. The patient records are OFF.', 'ok'); }); }
      if (cfg.deletedAt) w.append(P('Last deleted: ' + dayName(B.ymd(cfg.deletedAt.toMillis())) + ', ' + (cfg.deleted || 0) + ' patients.', 'muted'));
      out.push(w);
    }
    body.replaceChildren(...out); note(text || '', kind);
  }
  tools.again(() => draw().catch(() => {}));
  return draw().catch((e) => { note(B.why(e), 'bad'); throw e; });
}
