/*
 * logistics-page.js: the part "Logistics" of the Admin page. Loaded only when an Admin opens it.
 * ON and OFF, how much is saved, and emptying it (before the first duty day, or after the last one).
 */
import { twoPeople } from './two.js';
export function panel(box, { B, el, say, changed }) {
  const P = (t, c) => el('p', t, c), btn = (t, c, id) => { const b = el('button', t, c); b.id = id; return b; }, row = (...x) => { const r = el('div', undefined, 'row'); r.append(...x); return r; };
  const st = el('div', 'Loading…', 'st'), body = el('div'); st.id = 's15'; st.setAttribute('role', 'status'); box.replaceChildren(body, st); const note = (t, k) => say('s15', t, k);
  let busy = false, shown = null; const run = (b, fn) => { b.onclick = async () => { if (busy) return; busy = true; b.disabled = true; try { await fn(); } catch (e) { note(B.why(e), 'bad'); } finally { busy = false; b.disabled = false; } }; };
  async function draw(text, kind) {
    const { m, T, cfg, people } = await B.logisticsTools(), on = !!(cfg && cfg.on), out = [], n = cfg ? await m.howMany(T).catch(() => null) : null;
    out.push(P(on ? 'Logistics is ON.' : 'Logistics is OFF. Nothing of it shows on the laptop or on the website.'));
    if (on) { const ul = el('ul'); ul.append(...['On the Base laptop: Menu > Logistics. On a phone or any computer: the Logistics page of the website. Officers only; the one-day pass does not open it.', 'It starts blank. Its Set up screen says what to make first.', 'Never type a patient’s name in it.'].map((x) => el('li', x))); out.push(ul); }
    const sw = btn(on ? 'Turn OFF' : 'Turn ON', on ? '' : 'main', 'logisw'); out.push(row(sw)); run(sw, async () => { note('Saving…'); await B.saveSettings({ logistics: { on: !on } }); await changed(); await draw(on ? 'Logistics is OFF. Its records stay.' : 'Logistics is ON. On the Base laptop: Menu > Logistics.', 'ok'); });
    if (n) {
      out.push(P('Saved now: ' + n.records + (n.records === 1 ? ' record' : ' records') + ' and ' + n.pics + (n.pics === 1 ? ' photo' : ' photos') + '. They are in the backup file. Clear practice records does not touch them.', 'muted'));
      const w = el('details'), stop = m.emptyStop(people, Date.now()); w.id = 'logidel'; w.append(el('summary', 'Empty Logistics…'), P('For after practising, or after the Tour of Duty. This can’t be undone, so save a backup first. It takes two people on this device.'));
      if (stop) w.append(P(stop, 'muted'));
      else {
        const l = el('label', 'Type EMPTY', 'over'), i = el('input', undefined, 'typed'), a = btn('Delete the movements, keep the lists', 'danger', 'logimv'), z = btn('Delete everything', 'danger', 'logiall'); l.htmlFor = i.id = 'logiword'; i.autocomplete = 'off'; w.ontoggle = () => { if (w.open) i.focus(); };
        w.append(P('Keep the lists: the containers, items, kits, categories and photos stay, and every amount becomes zero. Everything: it is blank again.'), l, i, row(a, z));
        [[a, false], [z, true]].forEach(([b, all]) => run(b, async () => { if (i.value.trim().toUpperCase() !== 'EMPTY') return note('Type EMPTY first.', 'bad'); note(''); const what = all ? 'Everything: ' + n.records + ' records and ' + n.pics + ' photos' : 'The movements only, the lists stay', k = await twoPeople(B, 'logistics', what, 'Empty Logistics. ' + what + '. It can’t be undone, except from a backup.', (tell) => m.empty(T, all, (x) => tell('Deleting: ' + x + '…'))); if (k === null) return note('Cancelled. Nothing was deleted.'); await draw('Deleted: ' + k + (k === 1 ? ' record.' : ' records.') + (all ? ' Logistics is blank again.' : ' The lists stay.'), 'ok'); }));
      }
      out.push(w);
    }
    if (shown === null) { shown = on; changed().catch(() => {}); }          // the heading may be older than what was just read
    body.replaceChildren(...out); note(text || '', kind);
  }
  return draw().catch((e) => { note(B.why(e), 'bad'); throw e; });
}
