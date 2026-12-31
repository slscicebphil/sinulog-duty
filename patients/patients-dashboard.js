/*
 * patients-dashboard.js 1.1, 28 Dec 2026: the patient module inside the Base laptop's dashboard. The dashboard loads this file only while the
 * maintainer page says the module is ON, and only for an officer. It adds: Menu > Patients and papers, Menu > Scribe QR code, and a button in the daily report.
 * The records come from the group's own Firebase (lib/patients.js), and are never written on this laptop.
 * To take it out: delete this file. The dashboard works without it.
 */
window.SLSCIDash = (() => {
  const stop = (t) => (typeof window.blocked === 'function' ? window.blocked : toast)(t);          // the box that stays until closed (tools/blocks.js)
  const VER = '?v=' + encodeURIComponent(APP_VERSION);
  let app = null, on = false, last = 0, file = '', active = {}, noted = {}, scribes = {}, timer = 0, busy = '', busyDay = '';          // busyDay: which day it counts. Another day can be opened meanwhile
  const script = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '../patients/patients-plug.js' + VER; s.onload = ok; s.onerror = no; document.head.append(s); });
  // The alert about private notes, on every open dashboard (patients/note-alert.js, lib/patients-alert.js)
  let alerts = null; { const s = document.createElement('script'); s.src = '../patients/note-alert.js' + VER; s.onload = () => { alerts = window.SLSCINoteAlert({ open }); if (on) alerts.start(); }; document.head.append(s); }
  const least = (d) => (d === 'all' ? '' : [].concat(d || []).sort()[0] || '');
  const early = (d) => d === 'all' || [].concat(d || []).some(x => x < ymd(Date.now() - 86400000));      // an earlier day: every record is needed
  const get = async (all, days) => { const a = await call('patientLoad', all ? { all: early(days), from: least(days) } : { after: last, file }, 60000); last = a.last; file = a.file; active = a.active || {}; const nw = a.noted || {}, moved = JSON.stringify(nw) !== JSON.stringify(noted); noted = nw; const ns = a.scribes || {}, other = JSON.stringify(ns) !== JSON.stringify(scribes); scribes = ns; if ((moved || other) && app) app.refresh(); return a; };
  const store = {
    load: async (days) => { const a = await get(true, days); return { entries: a.entries, all: true }; },
    save: async (entries) => { const a = await call('patientSave', { entries }, 60000); return { ids: a.ids, nos: a.nos }; },
    history: (d) => call('patientHistory', d, 60000), note: (d) => (alerts && d.do === 'add' ? alerts.mine(d.pid, () => call('patientNote', d, 60000)) : call('patientNote', d, 60000)),
    watch: (fn) => { clearInterval(timer); timer = setInterval(async () => { if (!on || document.hidden || !online()) return; try { const a = await get(false); if (a.fresh || a.entries.length) fn(a.entries, a.fresh); } catch (e) { /* tried again */ } }, 3000); return () => clearInterval(timer); }
  };
  const context = () => {
    const today = todayYmd(), days = (data.dutyDays || []).filter(d => !d.test).map(d => [d.ymd, d.title || d.ymd]);
    if (!days.some(d => d[0] === today)) days.push([today, 'Practice day']);
    return { places: Object.values(places()).filter(p => p.active).map(p => [p.code, p.name, p.type]), days, active, noted, scribes, real: data.patients.real === true, any: true, canSetup: true, volunteer: 'BASE',
      station: (Object.values(places()).filter(p => p.active && p.type === 'Station').map(p => p.code).sort()[0]) || '',
      volunteers: [['BASE', 'Base laptop, ' + ((who && who.email) || data.officer || 'officer'), 'Officer']].concat(Object.values(byId).filter(p => !/^Spare/.test(p.type || '')).map(p => [p.id, p.name, p.category || ''])) };
  };
  const ready = async () => { await script; if (!app) app = SLSCIPatients.connect({ url: '../patients/index.html' + VER + '&base', context, store }); return app; };
  const item = (id, text, fn) => { const b = document.createElement('button'); b.id = id; b.textContent = text; b.onclick = () => { $('menu').classList.add('hidden'); fn(); }; $('m-rep').after(b); return b; };
  async function open(pid) {
    if (data.patients.closed) { stop(data.patients.closed); return; }
    if (!online()) { stop('Patient records need internet, because they are never kept on this laptop. There is none now. Use the paper forms, and copy them when it is back.'); return; }
    try { const a = await ready(); if (typeof pid === 'string') a.go(pid); else a.open(); } catch (e) { stop('The patient records could not open. Check the internet, then try again. Until then, use the paper forms.'); }
  }
  async function papers(day) {
    if (data.patients.closed) { toast(data.patients.closed); return; } if (!online()) { toast('Patients need internet.'); return; }
    try { (await ready()).papers(day); } catch (e) { toast('The patient app could not load. Check the internet.'); }
  }
  const qr = () => { openSheet('<h2>Scribe QR code</h2><p>One code for every Scribe. They scan it, sign in with Google, and the app opens at the station where they are deployed as Scribe.</p>' + (data.patients.closed ? '<div class="note warn">' + esc(data.patients.closed) + '</div>' : data.patients.real ? '' : '<p><b>Practice: made-up patients only.</b></p>') + '<img src="../patients/scribe-qr.svg" alt="QR code for the Scribe page" style="display:block;width:min(300px,70vw);margin:10px auto;background:#fff;padding:10px"><div class="actions"><button class="dark" id="qr-ok">Close</button></div>'); $('qr-ok').onclick = closeSheet; };
  /** Counts one day: numbers only. Nothing is saved. For the daily report and for the Summary (lib/summary-page.js). */
  async function numbersOf(day) {
    const r = await (await ready()).report(day), x = r.report, end = q => (!q.id ? 2 : q.id === 'other' ? 1 : 0), g = x.groups.filter(q => q.all > 0).sort((a, b) => end(a) - end(b) || b.all - a.all).map(q => [String(q.label), q.all]);
    // Patients and visits apart: one record is one visit. A paper card knows only visits, so with cards the number of people is 'at least' the one of the app
    const v = { patients: x.visits.all, hospital: x.kinds.hospital.all }, who = x.patients.app || (x.visits.all ? null : 0), sheets = Number.isInteger(r.papersLeft) ? r.papersLeft : r.papers ? 0 : 1;
    let words = '', left = 0; g.forEach(q => { const t = (words ? ', ' : '') + q[1] + ' ' + q[0].toLowerCase(); if (words.length + t.length < 150) words += t; else left += q[1]; }); if (left) words += ', ' + left + ' others';
    return { r, g, words, who, v, all: { patients: who, visits: v.patients, paper: x.visits.paper, hospital: v.hospital, cases: words, hours: x.hours, stay: { min: x.times.stay, n: x.times.stayN, of: x.visits.all }, care: { open: x.open, pairs: x.pairs || 0, papers: x.visits.all || r.papersLeft ? sheets : 0 } } };
  }
  /** The box in the daily report. Fills the three boxes with numbers only, and saves the same numbers for the other laptops. */
  function report(el, day) {
    if (!el) return; if (!on) { el.innerHTML = ''; return; } if (busyDay !== day) busy = '';
    const kept = rep.data && rep.data.patients;
    el.innerHTML = '<div class="note"><b>Patient numbers</b><br>' + (busy ? esc(busy) : kept ? 'Last sent: ' + kept.patients + ' visits, ' + kept.hospital + ' taken to hospital.' + (kept.papers ? '' : ' The papers were not all checked.') : 'Not filled in yet.') + '<br><button id="rep-fill" style="margin-top:6px"' + (busy === 'Counting…' ? ' disabled' : '') + '>Fill in from the patient records</button></div>';
    $('rep-fill').onclick = async () => {
      busy = 'Counting…'; busyDay = day; report($('rep-pat'), day); let m = '';
      try {
        const { r, g, who, v, all } = await numbersOf(day);
        await call('patientTotals', { day, patients: v.patients, hospital: v.hospital, groups: g, papers: r.papers === true }, 60000);
        if (rep.date !== day) return;
        repAuto(all);          // the app's own numbers: what a person typed stays
        if (rep.data) rep.data.patients = { patients: v.patients, hospital: v.hospital, papers: r.papers === true };
        m = (who === null ? '' : who + (who === 1 ? ' individual, ' : ' individuals, ')) + v.patients + (v.patients === 1 ? ' visit' : ' visits') + ' filled in.' + (r.papers ? '' : ' Not every paper is checked yet: open Patients and papers, then Papers.');
      } catch (e) { m = 'Not filled in: ' + (e.message || 'no answer') + '. Try again, or type the numbers by hand.'; }
      if (rep.date !== day || busyDay !== day) return; busy = m; renderRep(); busy = '';
    };
  }
  const api = {
    /** Called by the dashboard after every refresh, and when someone else takes the laptop. Off = everything about patients is gone from the screen. */
    show(yes) {
      if (yes === on) return; on = yes;
      if (on) { item('m-qr', 'Scribe QR code…', qr); item('m-pat', 'Patients and papers…', () => open()); if (alerts) alerts.start(); }
      else { ['m-pat', 'm-qr'].forEach(i => { if ($(i)) $(i).remove(); }); if (alerts) alerts.stop(); clearInterval(timer); if (app) { app.remove(); app = null; } last = 0; file = ''; active = {}; noted = {}; scribes = {}; }
    }, report, papers, numbers: async (day) => (on ? (await numbersOf(day)).all : null), open: () => open(), lines: () => (alerts ? alerts.lines() : []), read: (key) => { if (alerts) alerts.read(key); }
  };
  return api;
})();
