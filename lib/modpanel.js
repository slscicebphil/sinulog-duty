// The list of modules on the start page: one on/off switch for each. A switch works on every device at once (Firestore mods/switch).
import { MODS, isOn, setSwitch } from './mods.js';
export function panel(box, B, F) {
  let sw = {}, ready = false; const el = (t, x, c) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
  const where = { scanner: 'phones', dashboard: 'the map dashboard', start: 'this page' }, note = el('div', 'Loading…', 'st'); note.setAttribute('role', 'status');
  const say = (text, bad) => { note.textContent = text; note.className = 'st' + (bad ? ' bad' : ''); };
  const rows = MODS.map((x) => {
    const li = el('li'), top = el('label', undefined, 'tick'), c = document.createElement('input'), words = el('span'); li.dataset.no = x.no; c.type = 'checkbox'; c.disabled = true;
    words.append(el('b', x.name), el('span', x.what + ' Works on ' + x.on.map((p) => where[p]).join(' and ') + '.', 'muted')); top.append(c, words); li.append(top);
    c.onchange = async () => { c.disabled = true; try { await setSwitch(B, F, x.no, c.checked); say(x.name + (c.checked ? ' is on.' : ' is off.')); } catch (e) { c.checked = !c.checked; say(B.why(e), true); } c.disabled = false; };
    return { x, c };
  });
  const ul = document.createElement('ul'); ul.append(...rows.map((r) => r.c.closest('li'))); box.replaceChildren(ul, note);
  const draw = () => rows.forEach((r) => { r.c.checked = isOn(sw, r.x.no); r.c.disabled = !ready; }); draw();
  return F.onSnapshot(F.doc(B.db, 'mods', 'switch'), (s) => { B.counted(1, 0); sw = (s.data() || {}).on || {}; if (!ready) say(''); ready = true; draw(); }, (e) => say(B.why(e), true));
}
