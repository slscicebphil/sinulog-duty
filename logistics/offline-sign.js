// Made by tools/build.js from tools/offline.js. Don't edit by hand.
(function (LISTS) {
  if (window.OffSign) return;
  let P = null, offAt = 0, was = navigator.onLine === false, badAt = 0, misses = 0, back = null, lastTry = 0, dlg = null, told = '', offSeen = Date.now();
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const L = (k) => LISTS[k || P.page], dev = () => P.device(), say = (t) => t.replace(/DEVICE/g, dev());
  const clock = (t) => new Intl.DateTimeFormat(P.h24 ? 'en-GB' : 'en-US', { timeZone: 'Asia/Manila', hour: P.h24 ? '2-digit' : 'numeric', minute: '2-digit' }).format(new Date(t));
  const waits = () => (P.waiting ? P.waiting() : 0), recs = (n) => n + (n === 1 ? ' record' : ' records'), none = () => navigator.onLine === false, off = () => none() || misses > 1;
  const since = () => (none() ? offAt : badAt), title = () => (none() ? 'No internet' : 'The internet does not answer') + (since() ? ' since ' + clock(since()) : '');
  /** What waits, in words. Never "sent" before it is. */
  const left = () => { const n = waits(); return n ? recs(n) + (n === 1 ? ' waits' : ' wait') + ' on this ' + dev() : ''; };
  const kept = () => !!P.waiting;
  function backWords() {
    if (!back) return ''; const n = waits();
    if (!kept()) return 'The internet is back. ' + (L().back || '');
    if (!back.done) return 'The internet is back. ' + (P.signedOut && P.signedOut() ? 'Sign in again to send ' + (n ? recs(n) : 'and to get the newest records') + '.' : n ? 'Still to send: ' + recs(n) + '.' : 'Getting the newest records…');
    const no = P.refused ? P.refused() - back.refused : 0; return 'The internet is back. Everything is sent.' + (no > 0 ? ' ' + (no === 1 ? 'One was' : no + ' were') + ' not accepted: look at ' + P.refusedAt + '.' : '');
  }
  /** The line under the title of a page: state, what waits, and the way to the lists. */
  function inner(kind) {
    const l = L(kind);
    if (off()) return '<i></i><span><b>' + esc(title()) + '.</b> ' + (left() && kind !== 'logistics' ? '<b>' + esc(left()) + '.</b> ' : '') + (P.brief && Date.now() - offSeen > 20000 ? '' : esc(say(l.bar))) + '</span><u>What works?</u>';
    if (back) return '<i></i><span><b>' + esc(l.back ? 'The internet is back. ' + l.back : backWords()) + '</b></span>';
    const n = kind === 'logistics' ? 0 : waits();
    return '<i></i><span><b>Online</b>' + (kept() && kind !== 'logistics' ? ' · ' + (P.signedOut && P.signedOut() ? 'signed out' + (n ? ', ' + left() : '') : n ? 'still to send: ' + recs(n) : 'everything is sent') : '') + '</span><u>What works offline?</u>';
  }
  const cls = () => 'offs ' + (off() ? 'no' : back ? 'bk' : 'on');
  const strip = (kind) => '<button type="button" data-offs="' + (kind || '') + '" class="' + cls() + '">' + (P ? inner(kind || undefined) : '') + '</button>';
  /** The bar of the dashboard: only while there is something to say. */
  const bar = () => (off() || back ? '<div class="offbar ' + (off() ? 'no' : 'bk') + '" role="status"><span><b>' + esc(off() ? title() + '.' : backWords()) + '</b>' + (off() ? ' ' + esc(say(L().bar)) + (left() ? ' <b>' + esc(left()) + '.</b>' : '') : '') + '</span>' + (off() ? '<button type="button" data-offs="">What works?</button>' : '') + '</div>' : '');
  function show(html) {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'offd'; dlg.setAttribute('aria-labelledby', 'offd-h'); document.body.append(dlg);
      dlg.addEventListener('keydown', (e) => e.stopPropagation()); dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-offx]')) shut(); });
    }
    dlg.innerHTML = html; if (dlg.open) return; if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  function shut() { if (dlg.close) dlg.close(); else dlg.removeAttribute('open'); }
  const list = (a) => '<ul>' + a.map((x) => '<li>' + esc(say(x)) + '</li>').join('') + '</ul>', close = '<div class="end"><button type="button" data-offx>Close</button></div>';
  function lists(kind) {
    const l = L(kind), n = kind === 'logistics' ? 0 : waits(), s = !kind && P.synced ? P.synced() : 0;
    show('<h2 id="offd-h" tabindex="-1">' + esc(off() ? title() : 'Online') + '</h2><p>' + (off() ? (n ? esc(left()) + '. Don’t clear this browser. ' : '') + (s ? 'The last copy is from ' + esc(clock(s)) + '.' : '') : kept() && kind !== 'logistics' ? (n ? 'Still to send: ' + recs(n) + '.' : 'Everything is sent.') : 'You can save.') + '</p>'
      + '<div class="two"><section class="y"><h3>Works with no internet</h3>' + l.works.map((w) => '<h4>' + esc(say(w[0])) + '</h4>' + list(w[1])).join('') + '</section><section class="n"><h3>Needs internet</h3>' + list(l.needs) + '</section></div>' + close);
    dlg.scrollTop = 0; document.getElementById('offd-h').focus();
  }
  const why = (m) => show('<h2 id="offd-h" tabindex="-1">' + esc(m[1]) + ' needs internet</h2><p>' + esc(say(m[2])) + '</p><p><b>What to do:</b> connect this ' + dev() + ' to the internet, then press it again.</p><div class="end"><button type="button" data-offs="">What works now?</button><button type="button" data-offx>Close</button></div>');
  addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null; if (!t || !P) return; const b = t.closest('[data-offs]');
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); lists(b.dataset.offs || ''); return; }
    if (none()) { const m = L().marks.find((x) => t.closest(x[0])); if (m) { e.preventDefault(); e.stopImmediatePropagation(); why(m); } }
  }, true);
  addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-offs]:not(button)')) { e.preventDefault(); e.stopImmediatePropagation(); lists(''); } }, true);
  /** Looks at the state again, and writes it only when it changed. */
  function look() {
    if (!P) return; const o = off();
    if (misses && P.synced && P.synced() > badAt + 1000 && !none()) misses = 0;
    if (o && !was) { back = null; offSeen = Date.now(); }
    if (!off() && was) { back = { at: Date.now(), done: 0, refused: P.refused ? P.refused() : 0 }; }
    was = off(); if (!was && !none()) offAt = 0;
    if (back) { if (!back.done && (!kept() || (!waits() && P.synced() > back.at - 500))) back.done = Date.now(); if (back.done && Date.now() - back.done > 15000) back = null; }
    document.documentElement.classList.toggle('offs-no', none());
    document.querySelectorAll('button.offs').forEach((b) => { const h = inner(b.dataset.offs || undefined), c = cls(); if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; } if (b.className !== c) b.className = c; });
    document.querySelectorAll('[data-offin]').forEach((x) => { const h = off() ? 1 : 0; if (+x.dataset.on !== h) { x.dataset.on = h; x.innerHTML = h ? strip(x.dataset.offin) : ''; } });
    const s = [off(), !!back, backWords(), off() ? waits() : 0, title()].join('|'); if (s !== told) { told = s; if (P.changed) P.changed(); if (P.inForm) P.inForm(off() ? strip() : ''); }
    else if (P.inForm && off()) P.inForm(strip());
  }
  async function ask() {
    if (!P || document.hidden || none()) return; lastTry = Date.now(); let t;
    try { await Promise.race([fetch(P.ping + '?at=' + Date.now(), { method: 'HEAD', cache: 'no-store' }), new Promise((_, no) => { t = setTimeout(() => no(new Error('slow')), 9000); })]); misses = 0; }
    catch (e) { if (!none()) { if (!misses) badAt = Date.now(); misses++; if (misses === 1) setTimeout(ask, 4000); } }
    clearTimeout(t); look();
  }
  addEventListener('offline', () => { if (!offAt) offAt = Date.now(); misses = 0; look(); }); addEventListener('online', () => { misses = 0; look(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { look(); ask(); } });
  window.OffSign = {
    off, none, bar, strip, title: () => title(), text: () => (off() ? title() : 'Online'), look,
    start(p) {
      P = p; const st = document.createElement('style'), m = L().marks, all = (f, x) => m.filter(f).map((a) => x(a[0])).join(',');
      const mark = 'font-size:12.5px;font-weight:600;line-height:1.3;', off1 = 'html.offs-no ';
      st.textContent = `button.offs{display:flex;align-items:center;gap:9px;width:100%;min-height:0;margin:0;padding:7px 14px;border:0;border-radius:0;font:14px/1.35 Roboto,system-ui,Arial,sans-serif;text-align:left;cursor:pointer;color:#e8eefc;background:#24377a}
button.offs span{flex:1;min-width:0}button.offs i{width:9px;height:9px;border-radius:50%;background:#4ade80;flex:none}button.offs u{flex:none;font-weight:600;padding:4px 0}
button.offs.no{background:#fff4d6;color:#3b2a00;font-size:15px;min-height:46px;padding:9px 14px}button.offs.no i{background:#fff;border:3px solid #b45309;width:7px;height:7px}button.offs.bk{background:#e3f5e9;color:#0f3d22;min-height:46px}
#banners>.offbar.no{background:#fff4d6;color:#3b2a00;font-size:15px}#banners>.offbar.bk{background:#e3f5e9;color:#0f3d22;font-size:15px}#banners>.offbar button{min-height:34px;padding:6px 14px;font-size:14px;flex:none}
[data-offs]{cursor:pointer}
#offd{width:min(680px,calc(100vw - 24px));max-height:88vh;overflow:auto;border:0;border-radius:14px;padding:20px 22px 0;color:#1b2540;background:#fff;font:17px/1.45 Roboto,system-ui,Arial,sans-serif;box-shadow:0 10px 50px rgba(0,0,0,.4);color-scheme:light}#offd::backdrop{background:rgba(15,23,42,.6)}
#offd h2{margin:0 0 4px;font-size:22px;outline:0}#offd p{margin:6px 0}#offd .two{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}#offd section{border-radius:10px;padding:12px 14px}#offd .y{background:#eaf7ef}#offd .n{background:#f1f4f9}
#offd h3{margin:0;font-size:17px;text-transform:none;letter-spacing:0;color:#1b2540}#offd .y h3::before{content:"✓ ";color:#166534}#offd .n h3::before{content:"✕ ";color:#9a3412}#offd h4{margin:10px 0 0;font-size:14px;color:#475569}#offd ul{margin:4px 0 0;padding-left:20px}#offd li{margin:4px 0;font-size:16px}
#offd .end{position:sticky;bottom:0;background:#fff;display:flex;gap:8px;justify-content:flex-end;padding:12px 0 16px;margin-top:8px}#offd .end button{min-height:46px;min-width:46px;padding:8px 20px;border:1px solid #1b2a5c;border-radius:9px;background:#1b2a5c;color:#fff;font:600 16px Roboto,system-ui,Arial,sans-serif}#offd .end [data-offs]{background:#fff;color:#1b2a5c}
@media(max-width:600px){#offd .two{grid-template-columns:1fr}}@media print{button.offs,#offd,.offbar{display:none!important}}`
        + (m.length ? all((a) => !a[3], (s) => s + '::after') + '{content:"needs internet";float:right;margin-left:18px;color:#64748b;' + mark + '}'
          + all((a) => !a[3], (s) => off1 + s + '::after') + '{content:"no internet now";color:#9a3412}' + all(() => 1, (s) => off1 + s) + '{color:#64748b;background:#eef1f6;border-style:dashed}'
          + all((a) => a[3], (s) => off1 + s + '::after') + '{content:"(no internet now)";margin-left:8px;color:#9a3412;' + mark + '}' : '');
      document.head.append(st); look(); setInterval(() => { look(); if (Date.now() - lastTry > 30000 || (misses && Date.now() - lastTry > 10000)) ask(); }, 1000);
    }
  };
})({"dashboard":{"bar":"Go on working. Time in, deploying and walk-ins are kept on this DEVICE and sent by themselves later.","works":[["Kept on this DEVICE, sent later",["Time in and time out","Excused, and back again","Walk-ins with a Spare ID card","Deploy, swap and call back people","Standby Teams","Giving a Base role","Set a place Active, Occupied or Inactive","Spare ID cards: returned, lost or found","Fill in missing details","Roll call and requests","Messages to the phones","Typing in the daily report"]],["From the last copy on this DEVICE",["The map and the places","Find a volunteer","Details and emergency contacts","The Summary, with the time it is from","The TV view"]]],"needs":["Seeing what other phones and laptops do","Refresh now","Same as yesterday","One-day laptop pass","Patients and papers","The Scribes and their QR code","Logistics","Admin page","Tour of Duty report","New numbers in the daily report","New figures of earlier days in the Summary","Save and lock in Edit Mode","Add, change or remove a place","Add or remove a Base role","Change the order of the roles","New weather","Signing in, so don’t sign out with no internet"],"marks":[["#m-sync","Refresh now","It gets the newest records of all phones and laptops. When the internet is back, that happens by itself."],["#m-same","Same as yesterday","Yesterday’s statuses are not on this DEVICE. You can set each place Active on its card now: that works with no internet."],["#m-manage","Admin page","It works directly with the shared records, and keeps nothing on this DEVICE."],["#m-pass","One-day laptop pass","Two people must sign in with Google to give a pass."],["#m-pat","Patients and papers","Patient records are never kept on this DEVICE. Write on paper until the internet is back."],["#m-qr","Scribe QR code","The Scribe’s page needs internet, and so does the picture of its code. Scribes write on paper until the internet is back."],["#m-logi","Logistics","Its records are not kept on this DEVICE. Write on paper what goes out and what comes back."],["#m-tour","Tour of Duty report","It is made from the saved daily reports, and those are not on this DEVICE."],["#ed-save","Save and lock","The pins are shared with everyone when you save. Your changes stay on this DEVICE until then.","late"],["#sum-r","Refresh","It reads the saved daily reports again. The page shows the last figures this DEVICE has, with their time.","late"],["#rep-r","Refresh the numbers","The numbers are worked out from the shared records. You can go on typing: it is kept on this DEVICE.","late"]]},"view":{"bar":"This is the last copy. It does not change until the internet is back.","works":[["From the last copy on this DEVICE",["The map and the places","Who is where"]]],"needs":["Seeing what changes now","Signing in, so don’t sign out with no internet"],"marks":[]},"tv":{"bar":"This screen shows what the Base laptop knows.","works":[["From the Base laptop",["The map and the places","What is done on the Base laptop"]]],"needs":["Seeing what the phones do"],"marks":[]},"scanner":{"bar":"Go on scanning. Every scan is kept here and sent by itself later.","works":[["Kept on this phone, sent later",["Scan a card: time in and time out","Type an ID","Time in or out from Lookup","Register a walk-in","Give a Spare ID card to someone","Fill in missing details"]],["From the last copy on this phone",["Lookup: names and IDs","Details and emergency contacts"]]],"needs":["Seeing who was scanned on other phones","The newest list of people","Who is where, as it is now","New messages from Base","Sync now","Signing in, so don’t sign out or erase with no internet"],"marks":[["#btn-sync","Sync now","There is no way to send now. Nothing is lost: every scan is kept on this phone, and is sent by itself when the internet is back.","late"]]},"patients":{"bar":"Nothing can be saved here now. Write on paper. What you typed stays in the open form.","back":"You can save again.","works":[["On this screen, until you close the page",["Reading the records that are open now","Typing in the open form, to save it later"]]],"needs":["Saving anything: a new patient, vital signs, a correction, the time they left","What other people save","Papers and reports of earlier days","Looking in earlier days and years","Private notes","Signing in"],"marks":[["[data-act=hLook]","Look in earlier days","Records of earlier days are never kept on this DEVICE.","late"],["[data-act=hRead]","Read the private note","Private notes are never kept on this DEVICE.","late"]]},"scribe":{"bar":"Nothing can be saved here now. Write on paper. What you typed stays in the open form.","back":"You can save again.","works":[["On this screen, for about 10 minutes",["Reading today’s list of this station","Typing in the open form, to save it later"]]],"needs":["Saving anything: a new patient, vital signs, the time they left","What others save at this station","Being moved to another station","Signing in"],"marks":[]},"logistics":{"bar":"You can look, but nothing can be saved here now. Write it on paper. What you typed stays in the open form.","back":"You can save again.","works":[["On this screen, until you close Logistics",["Reading kits, the stockpile and what is away","Typing in the open form, to save it later"]]],"needs":["Saving anything: sending, bringing back, counting","What others save","Photos that are not on the screen yet","Opening Logistics again after you close it"],"marks":[]}});
