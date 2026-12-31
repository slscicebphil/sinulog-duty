/*
 * note-alert.js: "A patient at Station 3 has a private note." A small banner and a line in the bell on every open dashboard whose officer may open patient
 * records, also while the Patients screen is closed. Never a name, never a word of the note. Loaded by patients-dashboard.js, so only while Patients is
 * ON, never for a one-day pass and never on the TV view. Which records: lib/patients-alert.js.
 * One alert for each record. On this device only the codes of the records already said today are kept, so that a reload does not say them again.
 * TAKE OUT: see lib/patients-alert.js.
 */
window.SLSCINoteAlert = (o) => {
  const KEY = 'slsci.pnote', SEE = 2; let on = false, timer = 0, busy = false, list = [], kept = { day: '', said: [], read: [] };
  const today = () => ymd(Date.now());
  const load = () => { let k = null; try { k = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* not possible here */ } kept = k && k.day === today() && Array.isArray(k.said) && Array.isArray(k.read) ? k : { day: today(), said: [], read: [] }; };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch (e) { /* then only until the page closes */ } };
  const words = (n) => 'A patient at ' + ((places()[n.station] || {}).name || 'a station') + ' has a private note.';
  const box = () => { let b = $('pnotes'); if (!b) { b = document.createElement('div'); b.id = 'pnotes'; b.setAttribute('role', 'alert'); document.body.append(b);
    const s = document.createElement('style'); s.textContent = '#pnotes { position:fixed; z-index:100000; left:50%; transform:translateX(-50%); bottom:24px; width:min(460px, calc(100vw - 24px)); display:flex; flex-direction:column; gap:8px; } #pnotes:empty { display:none; } #pnotes > div { background:#fff; color:#111; border:1px solid #cbd5e1; border-left:6px solid #f59e0b; border-radius:10px; padding:12px 14px; box-shadow:0 8px 28px rgba(0,0,0,.35); font-size:16px; line-height:1.35; } #pnotes .row2 { display:flex; gap:8px; margin-top:10px; } #pnotes button { min-height:46px; font-size:16px; padding:8px 14px; } #pnotes .row2 .dark { flex:1; } body.phone #pnotes { bottom:calc(var(--sab, 0px) + 70px); }'; b.before(s); } return b; };
  /** The banner stays until someone presses a button. Two at a time; the others wait and are in the bell already. */
  const draw = () => {
    const l = list.filter((n) => n.show && !n.ack), sign = l.map((n) => n.key + n.text).join('|'), b = l.length || $('pnotes') ? box() : null; if (!b || b.dataset.s === sign) return; b.dataset.s = sign;
    b.innerHTML = l.slice(0, SEE).map((n) => '<div><b>' + esc(n.text) + '</b><div class="row2"><button class="dark" data-o="' + esc(n.key) + '">Open the record</button><button data-c="' + esc(n.key) + '">Close</button></div></div>').join('') + (l.length > SEE ? '<div>' + (l.length - SEE) + ' more in the bell.</div>' : '');
    b.querySelectorAll('[data-o]').forEach((x) => { x.onclick = () => go(x.dataset.o); }); b.querySelectorAll('[data-c]').forEach((x) => { x.onclick = () => api.read(x.dataset.c); });
  };
  const show = () => { draw(); renderBell(); if ($('bellbox') && !$('bl-back')) openBell(false); };
  const go = (key) => { const n = list.find((x) => x.key === key); if (!n) return; api.read(key); o.open(n.code); };
  async function look() {
    if (!on || busy || resting || !online() || !data || !data.patients || data.patients.closed) return; busy = true;
    try {
      const r = await call('patientAlerts', {}, 60000); if (!on) return; if (kept.day !== today()) { load(); list = []; } let moved = false;
      (r.list || []).forEach((p) => {
        const has = (l) => p.ids.some((i) => l.includes(i)), old = list.find((n) => p.ids.includes(n.code)); if (old) { old.station = p.station; const t = words(old); if (t !== old.text) { old.text = t; moved = true; } return; }
        const n = { key: 'pnote:' + p.code, code: p.code, station: p.station, action: 'pnote', at: Date.now(), ack: has(kept.read) ? Date.now() : 0, show: !has(kept.said) }; n.text = words(n); list.unshift(n); moved = true;
        if (n.show) { kept.said.push(p.code); keep(); }
      });
      if (moved) show();
    } catch (e) { /* asked again in a moment */ } finally { busy = false; }
  }
  const api = {
    start() { if (on) return; on = true; load(); NOTE_ACTIONS.pnote = ['Open the record', (n) => o.open(n.code)]; timer = setInterval(look, 2000); look(); },          // only asks this page: Firebase itself says when something is new
    stop() { on = false; clearInterval(timer); list = []; draw(); renderBell(); },
    lines: () => list,
    read(key) { const n = list.find((x) => x.key === key); if (!n || n.ack) return; n.ack = Date.now(); if (!kept.read.includes(n.code)) kept.read.push(n.code); keep(); draw(); renderBell(); },
    /** The one who writes the note here needs no alert about it here. */
    async mine(pid, save) { const had = kept.read.includes(pid); if (!had) { kept.said.push(pid); kept.read.push(pid); } try { const r = await save(); keep(); return r; } catch (e) { if (!had) { kept.said = kept.said.filter((x) => x !== pid); kept.read = kept.read.filter((x) => x !== pid); } throw e; } }
  };
  return api;
};
