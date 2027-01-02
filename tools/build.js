// Builds lib/rules.js, scanner/ and dashboard/ from a copy of the tracker's code and pages.
// Run: NODE_PATH=<folder with acorn> node tools/build.js <tracker backup folder>
const fs = require('fs'), path = require('path'), acorn = require('acorn');
const from = process.argv[2], root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(from, f), 'utf8');
const out = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); t = t.replace(/\bFritz\b/g, 'the maintainer'); fs.writeFileSync(path.join(root, f), /^lib\/fb/.test(f) ? t : words(t)); };   // these files are public: no names
const { words } = require('./words.js');                              // "maintainer" is "Admin" for everyone who reads it
const PAGE = '0.23.0';                                                // raise with every change to scanner, dashboard or lib

// ---------- 1. The rules: only the functions that are really used, without comments ----------
const PRESET = JSON.parse(fs.readFileSync(__dirname + '/preset.json', 'utf8')), PRESET_DAY = '2026-12-26';   // the locked layout, and the day it starts from here
const head = fs.readFileSync(__dirname + '/engine-head.js', 'utf8'), tail = fs.readFileSync(__dirname + '/engine-tail.js', 'utf8').replace('__PRESET__', () => JSON.stringify(PRESET)).split('__PRESET_DAY__').join(PRESET_DAY);
const decl = Object.create(null);
['Config', 'Helpers', 'Source', 'Scans', 'Deploy', 'Base', 'Walkins', 'Api', 'Roster', 'Report'].forEach((f) => {
  let src = read('tracker-code/' + f + '.gs');
  if (f === 'Helpers') src = src.replace('new Date(+m[1], +m[2] - 1, +m[3])', "Utilities.parseDate(m[1] + '-' + m[2] + '-' + m[3])");
  acorn.parse(src, { ecmaVersion: 2022 }).body.forEach((n) => {
    const names = n.type === 'FunctionDeclaration' ? [n.id.name] : n.type === 'VariableDeclaration' ? n.declarations.map((d) => d.id.name) : [];
    names.forEach((k) => { decl[k] = { n, src, f, names }; });
  });
});
const ids = (node, set) => { if (!node || typeof node !== 'object') return set; if (Array.isArray(node)) { node.forEach((x) => ids(x, set)); return set; }
  if (node.type === 'Identifier') set.add(node.name); Object.keys(node).forEach((k) => { if (k !== 'type' && k !== 'start' && k !== 'end') ids(node[k], set); }); return set; };
const own = new Set(['loadTabs_', 'dutyDays_', 'missingDetails_', 'closeOverPass_', 'presetBlock_', 'withPreset_', 'passOfficers_', 'isOfficer_', 'madeBy_', 'PASS_ROLE']);       // replaced, or left out on purpose
const want = [...ids(acorn.parse(head + tail, { ecmaVersion: 2022, sourceType: 'module' }), new Set())], keep = new Map();
while (want.length) { const k = want.pop(); if (own.has(k) || !decl[k] || keep.has(k)) continue; const d = decl[k]; d.names.forEach((x) => keep.set(x, d)); ids(d.n, new Set()).forEach((x) => want.push(x)); }
const strip = (src, node) => { const c = []; const text = src.slice(node.start, node.end); acorn.parse(text, { ecmaVersion: 2022, onComment: (b, t, s, e) => c.push([s, e]) });
  let o = '', p = 0; c.forEach(([s, e]) => { o += text.slice(p, s); p = e; }); return (o + text.slice(p)).replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n'); };
const seen = new Set(), body = [];
Object.keys(decl).forEach((k) => { const d = keep.get(k); if (!d || seen.has(d.n)) return; seen.add(d.n); body.push(strip(d.src, d.n)); });
const release = (read('tracker-code/Config.gs').match(/version: '([\d.]+)'/) || [])[1];
const swap = (t, a, b, n) => { const c = t.split(a).length - 1; if (c !== (n || 1)) throw new Error('Expected ' + (n || 1) + ' of: ' + a.slice(0, 70) + ' … found ' + c); return t.split(a).join(b); };
const logistics = require('./logistics.js');                          // the Logistics module: one menu item and one button on the Base laptop
const patients = require('./patients.js');                           // the patient module: the Scribe role, and patients/index.html
const control = require('./control.js');                             // who can change the duty map, and the Incident Commander's rules
const home = require('./home.js');                                   // the Home button, and one sign-in for everything
const offline = require('./offline.js');                             // the sign that says what works with no internet
const excused = require('./excused.js');                             // one time in and out a day, and Excused
const blocks = require('./blocks.js');                               // what is said when a rule stops an action: why, and what to do
out('lib/rules.js', blocks.rules(control.rules(patients.rules(excused.rules('// Made by tools/build.js from the tracker\'s own rules (back end ' + release + '). Don\'t edit by hand.\n' + head + body.join('\n') + tail.replace('__RULES__', release), swap), swap), swap), swap));

// ---------- Firebase's own files, kept here so the pages can start with no signal ----------
const FB = ['app', 'auth', 'firestore'], fbDir = path.dirname(require.resolve('firebase/package.json'));
FB.forEach((n) => out('lib/fb/firebase-' + n + '.js', fs.readFileSync(path.join(fbDir, 'firebase-' + n + '.js'), 'utf8').replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-app\.js/g, './firebase-app.js').replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '\n')));

const LIB = ['../lib/year.js', '../lib/countdown.js', '../lib/auto-ready.js', '../lib/bridge.js', '../lib/rules.js', '../lib/config.js', '../lib/practice.js', '../lib/people.js', '../lib/final.js', '../lib/stats.js', '../lib/mods.js'].concat(fs.readdirSync(path.join(root, 'mods')).filter((f) => f.endsWith('.js')).map((f) => '../mods/' + f)).concat(FB.map((n) => '../lib/fb/firebase-' + n + '.js'));

// ---------- 2. The pages ----------
const cut = (t, a, z, b) => { const i = t.indexOf(a), j = t.indexOf(z, i); if (i < 0 || j < 0) throw new Error('Not found: ' + a.slice(0, 60)); return t.slice(0, i) + b + t.slice(j); };
const noComment = (t, label) => { const i = t.indexOf('<!--'), j = t.indexOf('-->', i) + 3; return t.slice(0, i) + '<!--\n  Sinulog Duty ' + label + ' v' + PAGE + '. The Firebase version for real duty. It never writes to a spreadsheet.\n  Made by tools/build.js. Change tools/build.js, not this file.\n-->' + t.slice(j); };
/** The Base laptop changes hands safely: a new sign-in is first tried beside the old one, and takes over only when everything was sent. */
const signinLaptop = `async function showSignInButton(target) {
  target.innerHTML = '<div><button class="dark" style="min-height:46px;padding:10px 18px">Sign in with Google</button><p class="err hidden"></p></div>';
  bridge().catch(() => {});                                        // ready before the tap, so the Google window is not blocked
  const btn = target.querySelector('button'), err = target.querySelector('p');
  btn.onclick = async () => {
    err.classList.add('hidden');
    try {
      const b = await bridge(), next = await b.signInTry();
      if (mgCredential) { mgCredential(next.token); return; }          // the pass and the take-over have their own sign-in
      if (await otherHands(next)) return;                              // someone else signs in on this laptop
      await b.adopt(); session = { token: 'firebase', exp: Date.now() + 60 * 86400000 }; store.set('session', session); auth = next; store.set('auth', auth); closeSheet(); refresh(true, true);
    } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
  };
}
`;
const signin = (done) => `async function showSignInButton(target) {
  target.innerHTML = '<button class="dark" style="min-height:46px;padding:10px 18px">Sign in with Google</button><p class="err hidden"></p>';
  bridge().catch(() => {});                                        // ready before the tap, so the Google window is not blocked
  target.firstChild.onclick = async () => {
    const err = target.lastChild; err.classList.add('hidden');
    try { const email = await (await bridge()).signIn(); session = { token: 'firebase', exp: Date.now() + 60 * 86400000 }; store.set('session', session); auth = { email }; store.set('auth', auth); closeSheet(); ${done} }
    catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
  };
}
`;
const bridge = "let bridgeP = null, bridgeN = 0;\nconst bridge = () => bridgeP || (bridgeP = import('../lib/bridge.js' + (bridgeN ? '?again=' + bridgeN : '')).then(m => { m.onChange(() => liveChange()); return m; }).catch(e => { bridgeP = null; bridgeN++; throw new Error('Could not reach Firebase'); }));\n";
const manifest = (t, name) => { const m = JSON.parse(t); m.name = name; m.short_name = name; m.id = undefined; return JSON.stringify(m, null, 2) + '\n'; };
const worker = (kind, files) => `/* Offline file of the Sinulog Duty ${kind}. Raise VERSION with every change (tools/build.js does it). */
const PREFIX = 'duty-${kind}-', VERSION = PREFIX + '${PAGE}';     // never "scanner-" or "dashboard-": those belong to the other pages on this address
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(req, { ignoreSearch: true })).then((hit) => hit || fetch(req).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
`;

/** Practice or real, by the duty days (tools/practice.js). */
const practice = require('./practice.js'), STAGE = practice.STAGE;

// Walk-in details: only what duty needs. Home address, birthday, medication and the like are taken out of the forms (lib/bridge.js drops them too).
const details = (t) => {
  t = t.replace(/\n?[ \t]*const FULL_FIELDS = \[[\s\S]*?\n?\];/, (m) => m + "\nconst DUTY_FIELDS = ['Family Name', 'First Name', 'Middle Initial', 'Suffix', 'Nickname', 'Type', 'Category', 'Mobile', 'Under 18', 'Sex', 'Emergency Name', 'Emergency Relationship', 'Emergency Phone', 'Chronic Conditions', 'Allergies', 'Email'];\nfor (let i = FULL_FIELDS.length - 1; i >= 0; i--) if (!DUTY_FIELDS.includes(FULL_FIELDS[i][0])) FULL_FIELDS.splice(i, 1);");
  if (!/DUTY_FIELDS/.test(t)) throw new Error('Update details list not found');
  return swap(t, "      <b>Disabilities:</b> ${esc(p.disabilities || '—')}<br><b>Medication:</b> ${esc(p.medication || '—')}<br>\n", '');
};
/** When an officer's access is removed, records that were not sent yet stay on the device. After the last duty day, they are sent before anything is erased. */
const keepUnsent = (t, count, what) => {
  t = t.replace(/function wipe\(reason\) \{\n([\s\S]*?)\n\}/, (m, body) => {
    const kept = body.replace(/queue = (\{[^\n]*?\});/, (x, empty) => 'queue = kept || ' + empty + ';');
    if (kept === body) throw new Error('Erase not found');
    return 'function wipe(reason) {\n  const left = reason === \'removed\' ? ' + count + '() : 0, kept = left ? queue : null, seqKept = store.get(\'seq\', 0);\n' + kept +
      "\n  if (kept) { store.set('queue', kept); store.set('seq', seqKept); $('gate-text').textContent = 'Your access was removed, so the list of people was erased from this " + what + ". ' + left + ' record(s) were not sent yet and are still here. Don\\'t clear this browser. Tell a maintainer: once an approved officer signs in on this " + what + ", they are sent.'; }\n}";
  });
  if (!/seqKept/.test(t)) throw new Error('Erase not found');
  return t.replace(/if \(data && data\.lastDutyDay && ymd\(Date\.now\(\)\) > data\.lastDutyDay/, (m) => 'if (!' + count + '() && ' + m.slice(4));
};
const noSummary = (t) => { t = swap(t, "if (kind === 'email') return !sumReady() ? '' : ", "if (kind === 'email') return "); const a = t.match(/const sumReady = \(\) => [^\n]*/); if (!a) throw new Error('Summary switch not found'); return t.replace(a[0], 'const sumReady = () => false;                                 // the Summary stays in the spreadsheet'); };

/** The modules (lib/mods.js and mods/): the page works without them. */
const modules = (t, page) => swap(t, '</body>', "<script type=\"module\">if (!(typeof VIEW !== 'undefined' && VIEW)) import('../lib/mods.js').then((m) => m.start('" + page + "', bridge)).catch((e) => console.warn('Modules', e));</script>\n</body>");

/** The year in every header (lib/year.js), also before sign-in and before the people list is loaded. */
const YEAR = "(window.dutySeason ? ' ' + (dutySeason.set(data && data.dutyYear), dutySeason.year()) : data && data.dutyYear ? ' ' + data.dutyYear : '')";
const withYear = (t, firstScript) => {
  t = swap(t, "(data && data.dutyYear ? ' ' + data.dutyYear : '')", YEAR);
  t = swap(t, '<h2 id="intro-title">SLSCI Sinulog ToD</h2>', '<h2 id="intro-title">SLSCI Sinulog ToD <span data-year></span></h2>');
  return swap(t, firstScript, '<script src="../lib/year.js"></script>\n<script src="../lib/countdown.js"></script>\n' + firstScript);
};

/** Ask first (asked for by the maintainer, 28 Dec 2026): nothing is saved until the officer confirms. Scans are sent at once here, so an Undo afterwards came too late and is gone.
 *  The confirming tap takes the place of "Scan next": after it, the camera is ready again. A new Spare ID link is saved only together with the confirmed scan. */
const askFirst = (t) => {
  t = cut(t, 'function undo(scanId) {', '// ---------------- Scanning', `/** Saves the link of a Spare ID to its person, only when the scan is confirmed. */
function saveLink(l) {
  if (!l) return '';
  queue.links.push(l); links.push(l); store.set('links', links); saveQueue();
  return l.linkId;
}

`);
  t = cut(t, '/** After each scan the camera pauses', 'function pauseScan', '/** The camera stops while a question is open. After a confirmed scan it goes on by itself; after a warning it waits for "Scan next". */\n');
  t = swap(t, '  if (id === lastText && Date.now() - lastAt < 4000) return;', '  if (id === lastText && Date.now() - lastAt < 4000) { lastAt = Date.now(); return; }      // the same card is still in view');
  t = swap(t, `    const sid = record(scanned, holder, t, '', linkId);
    feedback('repeat'); showResult(card, 'Repeat scan within 5 minutes (counted once)', false, sid); return;`,
`    if (link) record(scanned, holder, t, '', saveLink(link));
    feedback('repeat'); showResult(card, link ? 'Spare ID given. They are already recorded.' : 'Already recorded ' + Math.max(1, Math.round((t - lastMine) / 60000)) + ' min ago: nothing new was saved', false); return;`);
  t = cut(t, "    const sid = record(scanned, holder, t, 'In', linkId);", "  if (st.out) { feedback('warn'); showResult(card, 'Already timed out", `    // an old copy may not know they are already on duty, so the officer can always say they are leaving (asked for by the maintainer, 29 December)
    const old = noNews();
    feedback(card.warnings.length ? 'warn' : 'ok');
    openSheet(\`<h2>Time in?</h2>\${who(card)}
      <div class="actions"><button id="ti-yes">Time in now</button><button class="ghost" id="ti-leave">Time out: they are leaving</button><button class="ghost" id="ti-no">Cancel (don't record)</button></div>
      \${old ? '<p class="hint"><b>This phone may not have the newest records</b> (last update ' + ago(syncedAt()) + '). If they are already on duty and are going home, choose the time out.</p>' : '<p class="hint">This phone knows no time in for them today. Choose the time out only if they are going home.' + (oneOut() ? ' A time out is final.' : '') + '</p>'}\`);
    $('ti-yes').onclick = sure(t, () => { record(scanned, holder, t, 'In', saveLink(link)); showResult(card, 'Time in · ' + hhmm(t), card.warnings.length > 0, true); });
    $('ti-leave').onclick = sure(t, () => { record(scanned, holder, t, 'Out', saveLink(link), 'Leaving; this phone had no time in for them'); showResult(card, 'Time out · ' + hhmm(t) + ' (counts once their time in reaches the tracker)', false, true); });
    $('ti-no').onclick = () => { closeSheet(); showResult(card, 'Cancelled: time in not recorded', true, true); };
    return;
  }
`);
  t = swap(t, '  if (lastMine && t - lastMine < REPEAT_MS) {', '  if (lastMine && st.tin && t - lastMine < REPEAT_MS) {      // a time out by mistake, with no time in, can be put right at once');
  t = swap(t, 'function decide(scanned, holder, t, linkId) {', `function decide(scanned, holder, t, link) {`);
  t = swap(t, '/** Applies the scan rules for one person and records (or asks first for a time out). */', `/** Who it is, in the question before a time in or a time out. */
const who = (c) => \`<p class="big" style="margin:0">\${esc(c.name)}</p><p class="hint" style="margin:2px 0 8px">\${esc(c.id || '')}\${c.category ? ' · ' + esc(c.category) : ''}</p>
  <div>\${c.minor ? '<span class="badge minor">Minor</span>' : ''}\${(c.warnings || []).map(x => '<span class="badge warn">' + esc(x) + '</span>').join('')}</div>\`;
/** True when this phone may not know what the others did: no signal, or nothing heard for 4 minutes. Then every question offers both directions. */
const noNews = () => hasBack() && (!navigator.onLine || !!lastError || Date.now() - syncedAt() > 4 * 60000);
/** One tap counts once, and a question left open past midnight is not saved on the wrong day. */
const sure = (t, fn) => { let done = false; return () => { if (done) return; done = true; closeSheet(); if (ymd(t) !== ymd(Date.now())) { toast('That scan was from another day. Scan the card again.'); resumeScan(); return; } fn(); }; };
/** Applies the scan rules for one person. Asks first, then records. */`);
  t = swap(t, '<h2>Time out?</h2><p class="big">${esc(card.name)}</p><p class="hint">', '<h2>Time out?</h2>${who(card)}<p class="hint">');
  t = swap(t, '<button id="to-yes">Time out now</button>', '<button id="to-yes">Time out now</button>${noNews() ? \'<button class="ghost" id="to-back">They are arriving: back on duty</button>\' : \'\'}');
  t = swap(t, "  $('to-yes').onclick = () =>", "  if ($('to-back')) $('to-back').onclick = sure(t, () => { record(scanned, holder, t, 'In', saveLink(link), 'Came back; this phone had no time out for them'); showResult(card, 'Back on duty · ' + hhmm(t) + ' (counts once their time out reaches the tracker)', false, true); });\n  $('to-yes').onclick = () =>");
  t = swap(t, "$('to-yes').onclick = () => { closeSheet(); const sid = record(scanned, holder, t, 'Out', linkId); showResult(card, 'Time out · ' + hhmm(t), false, sid); };", "$('to-yes').onclick = sure(t, () => { record(scanned, holder, t, 'Out', saveLink(link)); showResult(card, 'Time out · ' + hhmm(t), false, true); });");
  t = swap(t, "showResult(card, 'Time out cancelled: not recorded', true); };", "showResult(card, 'Time out cancelled: not recorded', true, true); };");
  t = swap(t, 'backSheet(scanned, holder, t, linkId, true); return; }', 'backSheet(scanned, holder, t, link, true); return; }');
  t = swap(t, 'function backSheet(scanned, holder, t, linkId, atScan) {', 'function backSheet(scanned, holder, t, link, atScan) {');
  t = swap(t, `    closeSheet();
    const sid = record(scanned, holder, at, action, linkId, why + (extra ? ' · ' + extra : ''));`, `    if (ymd(at) !== ymd(Date.now())) { closeSheet(); toast('That scan was from another day. Scan the card again.'); return; }
    closeSheet();
    record(scanned, holder, at, action, saveLink(link), why + (extra ? ' · ' + extra : ''));`);
  t = swap(t, "showResult(card, line + ' · ' + hhmm(at), false, sid); else", "showResult(card, line + ' · ' + hhmm(at), false, true); else");
  t = swap(t, "if (atScan) showResult(card, 'Not recorded', true); };", "if (atScan) showResult(card, 'Not recorded', true, true); };");
  t = swap(t, `  queue.links.push(l); links.push(l); store.set('links', links); saveQueue();
  decide(card, holder, t, l.linkId);`, '  decide(card, holder, t, l);                                      // saved when the time in is confirmed');
  t = swap(t, 'function showResult(c, line, warn, scanId) {\n  pauseScan();', '/** answered = the officer just answered a question, so the camera goes on at once. The same card counts again only after it was out of view for 4 seconds. */\nfunction showResult(c, line, warn, answered) {\n  if (answered) { paused = false; $(\'paused\').classList.add(\'hidden\'); lastAt = Date.now(); } else pauseScan();');
  t = cut(t, '    <div class="row" style="margin-top:10px"><button id="btn-next">Scan next</button></div>', '// ---------------- Camera', `    <div class="row" style="margin-top:10px">\${answered ? (stream ? '<span class="hint" id="ready">Ready for the next card.</span>' : '') : '<button id="btn-next">Scan next</button>'}\${byId[c.id] ? '<button class="ghost" id="btn-open">Details</button>' : ''}</div>\`;
  if ($('btn-next')) $('btn-next').onclick = resumeScan;
  if ($('btn-open')) $('btn-open').onclick = () => openPerson(c.id);
  r.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

`);
  t = swap(t, '<td>OK: recorded</td>', '<td>OK: read the question and confirm</td>');
  t = swap(t, '<td>Repeat scan within 5 minutes (counted once)</td>', '<td>Already recorded in the last 5 minutes: nothing new is saved</td>');
  t = swap(t, "$('sheet').innerHTML = ''; busy = false; }", "$('sheet').innerHTML = ''; busy = false; lastAt = Date.now(); }      // the card just answered may still be in view");
  // A time in by a phone with no news, for someone who was on duty already: once the phone knows, it asks if they were leaving.
  t = swap(t, '/** v1.6: someone who already timed out today.', `/** Time ins saved here for people who turn out to have been on duty already for 30 minutes or more: the newest one for each person. */
function already() {
  const today = ymd(Date.now()), seen = store.get('asked', []), out = {};
  if (!data || data.date !== today) return [];
  hist.filter(h => h.action === 'In' && h.sent && ymd(h.time) === today && !seen.includes(h.scanId)).forEach(h => {
    const p = (data.people || []).find(x => x.id === h.holder), at = new Date(h.time).getTime();
    if (!p || !p.timeIn || p.state === 'Timed Out' || statusOf(h.holder).out || at - new Date(p.from || p.timeIn).getTime() < MID_MS) return;
    if (!out[h.holder] || new Date(out[h.holder].h.time).getTime() < at) out[h.holder] = { h, at, since: new Date(p.from || p.timeIn).getTime() };
  });
  return Object.values(out).sort((a, b) => a.at - b.at);
}
/** Time outs saved here for people with no time in anywhere. Waits 2 minutes, so that other phones can send it; goes away by itself when the time in arrives. */
function noTimeIn() {
  const today = ymd(Date.now()), seen = store.get('asked', []), out = {};
  if (!data || data.date !== today) return [];
  hist.filter(h => h.action === 'Out' && h.sent && ymd(h.time) === today && !seen.includes(h.scanId)).forEach(h => {
    const at = new Date(h.time).getTime();
    if (syncedAt() - at < 2 * 60000 || statusOf(h.holder).tin) return;
    if (!out[h.holder] || out[h.holder].at < at) out[h.holder] = { h, at };
  });
  return Object.values(out).sort((a, b) => a.at - b.at);
}
function noTimeInSheet() {
  const list = noTimeIn(); if (!list.length) { closeSheet(); render(); return; }
  openSheet(\`<h2>Timed out, but never timed in</h2><p class="hint">This phone saved a time out for them, but no time in has arrived from any device, so the time out does not count yet. Another phone may still have to send it. If so, wait: this goes away by itself.</p>\${list.map((x, i) => \`<div class="card" style="margin:10px 0"><div class="name"><b>\${esc(nameOf(x.h.holder))}</b></div><div class="hint">Time out saved here at \${hhmm(x.at)}.</div>
    <div class="row" style="margin-top:8px"><button data-came="\${i}">They were arriving: time in at \${hhmm(x.at)}</button><button class="ghost" data-gone="\${i}">They really left</button></div></div>\`).join('')}<div class="actions"><button class="ghost" id="nt-x">Decide later</button></div>\`);
  const done = (x) => { store.set('asked', store.get('asked', []).slice(-300).concat(hist.filter(h => h.holder === x.h.holder && h.action === 'Out').map(h => h.scanId))); };
  $('sheet').querySelectorAll('[data-came]').forEach(b => b.onclick = () => { const x = list[b.dataset.came]; done(x); record(x.h.id, x.h.holder, x.at + 1000, 'In', '', 'Was arriving; time out pressed by mistake'); feedback('ok'); noTimeInSheet(); });
  $('sheet').querySelectorAll('[data-gone]').forEach(b => b.onclick = () => { const x = list[b.dataset.gone]; done(x); openSheet('<h2>Tell Base</h2><p><b>' + esc(nameOf(x.h.holder)) + '</b> left at ' + hhmm(x.at) + ', but nobody timed them in. Give Base their name and the time they arrived, so that a maintainer can add their hours.</p><div class="actions"><button id="nt-ok">OK</button></div>'); $('nt-ok').onclick = noTimeInSheet; });
  $('nt-x').onclick = closeSheet;
}
function alreadySheet() {
  const list = already(); if (!list.length) { closeSheet(); render(); return; }
  openSheet(\`<h2>Were they leaving?</h2><p class="hint">When this phone scanned them, it did not know yet that they were already on duty. Nothing is changed until you choose.</p>\${list.map((x, i) => \`<div class="card" style="margin:10px 0"><div class="name"><b>\${esc(nameOf(x.h.holder))}</b></div><div class="hint">On duty since \${hhmm(x.since)}. Scanned here at \${hhmm(x.at)}.</div>
    <div class="row" style="margin-top:8px"><button data-left="\${i}">Left at \${hhmm(x.at)}</button><button class="ghost" data-stay="\${i}">Still on duty</button></div></div>\`).join('')}<div class="actions"><button class="ghost" id="al-x">Decide later</button></div>\`);
  const done = (x) => { store.set('asked', store.get('asked', []).slice(-300).concat(hist.filter(h => h.holder === x.h.holder && h.action === 'In').map(h => h.scanId))); };
  $('sheet').querySelectorAll('[data-left]').forEach(b => b.onclick = () => { const x = list[b.dataset.left]; done(x); record(x.h.id, x.h.holder, x.at + 1000, 'Out', '', 'Leaving; scanned before this phone knew they were on duty'); feedback('ok'); alreadySheet(); });
  $('sheet').querySelectorAll('[data-stay]').forEach(b => b.onclick = () => { done(list[b.dataset.stay]); alreadySheet(); });
  $('al-x').onclick = closeSheet;
}
/** v1.6: someone who already timed out today.`);
  t = swap(t, "  if (syncing) b.push('<div class=\"info\">Syncing…</div>');\n  $('banners').innerHTML = b.join('');", "  const al = already();\n  if (al.length) b.push('<div class=\"stale\"><b>' + (al.length === 1 ? esc(nameOf(al[0].h.holder)) + ' was' : al.length + ' people were') + ' already on duty when scanned here.</b> Leaving?<button class=\"ghost\" id=\"bn-al\">Check</button></div>');\n  const nt = noTimeIn();\n  if (nt.length) b.push('<div class=\"stale\"><b>' + (nt.length === 1 ? esc(nameOf(nt[0].h.holder)) + ' was' : nt.length + ' people were') + ' timed out here, but never timed in.</b><button class=\"ghost\" id=\"bn-nt\">Check</button></div>');\n  if (syncing) b.push('<div class=\"info\">Syncing…</div>');\n  $('banners').innerHTML = b.join('');\n  if ($('bn-al')) $('bn-al').onclick = alreadySheet;\n  if ($('bn-nt')) $('bn-nt').onclick = noTimeInSheet;");
  if (/btn-undo|undo\(/.test(t)) throw new Error('Undo is still in the scanner');
  return t;
};

let s = noComment(read('web-pages/index.html'), 'scanner');
s = cut(s, 'const CONFIG = {', 'const APP_VERSION', '');
s = s.replace(/const APP_VERSION = '[^']*'/, "const APP_VERSION = 'Duty " + PAGE + "'");
s = cut(s, 'const TEST = ', 'const PREFIX', 'const TEST = false;\n');
s = cut(s, 'const PREFIX', 'const TZ', "const PREFIX = 'duty.scan.';\n" + bridge);
s = swap(s, "(/[?&]test\\b/.test(location.search) ? 'todtest.' : 'tod.')", "'duty.scan.'");
s = cut(s, 'let gisReady = null;', 'const googleOk', '');
s = swap(s, 'const googleOk = () => auth && auth.token && auth.exp * 1000 - 60000 > Date.now();', 'const googleOk = () => false;');
s = cut(s, 'async function showSignInButton', 'async function askSignIn', signin('syncNow(true);'));
s = swap(s, "  try { await loadGIS(); google.accounts.id.prompt(); } catch (e) { /* button is enough */ }\n", '');
s = swap(s, "    try { await loadGIS(); google.accounts.id.prompt(); } catch (e) { /* offline */ }\n", '');
s = swap(s, "try { google.accounts.id.disableAutoSelect(); } catch (e) { /* not loaded */ } render();", "bridge().then(b => b.signOut()).catch(() => {}); render();");
s = cut(s, 'async function call(action, payload) {', 'let syncing = false', `async function call(action, payload) { const b = await bridge(), r = await b.handle(action, payload || {}); setDuty(b); return r; }
${STAGE}
/** Firebase says something changed somewhere: show it at once. */
let liveTimer = 0;
function liveChange() { clearTimeout(liveTimer); liveTimer = setTimeout(() => { if (syncing) liveChange(); else if (data && !document.hidden) syncNow(false); }, 250); }
`);
s = swap(s, '} finally { syncing = false; render(); }', '} finally { syncing = false; render(); if ((lastError || moreWaiting) && pending() && navigator.onLine && tokenOk()) setTimeout(soonSync, lastError ? 4000 : 0); moreWaiting = false; }');
s = swap(s, '  if (syncing) return;\n  if (!navigator.onLine) { if (manual)', '  if (syncing) { moreWaiting = true; return; }\n  if (!navigator.onLine) { if (manual)');
s = swap(s, 'let syncing = false, syncTimer = 0', 'let moreWaiting = false, syncing = false, syncTimer = 0');
s = swap(s, 'const SYNC_BATCH_MS = 20000;', 'const SYNC_BATCH_MS = 150;');
s = swap(s, "  if (TEST) b.push('<div class=\"info\" style=\"font-weight:700\">TEST COPY: scans here go to the test tracker only.</div>');\n", '');
s = swap(s, 'href="privacy.html"', 'href="../privacy.html"');
if (/script\.google|accounts\.google|CONFIG\.|API_URL|google\.accounts/.test(s)) throw new Error('Scanner still points to the real tracker');
s = swap(s, 'reg.update();', 'reg.update().catch(() => {});');            // no signal: an iPhone reported this as an error
s = noSummary(keepUnsent(details(s), 'pending', 'phone'));
s = practice.scanner(excused.scanner(askFirst(s), swap), swap);
s = withYear(s, '<script src="jsQR.js"></script>');
s = home.scanner(s, swap);
s = require('./flags.js').scanner(s, swap);
s = require('./details.js').scanner(s, swap);                          // missing details can be filled in by an officer
s = offline.scanner(s, swap);
s = blocks.scanner(s, swap);
s = modules(s, 'scanner');
out('scanner/index.html', s);
out('scanner/manifest.webmanifest', manifest(read('web-pages/manifest.webmanifest'), 'Sinulog Duty Scanner'));
out('scanner/sw.js', worker('scan', ['./', 'index.html', 'jsQR.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'logo.png'].concat(LIB)));
['jsQR.js', 'icon-192.png', 'icon-512.png', 'logo.png'].forEach((f) => fs.copyFileSync(path.join(from, 'web-pages', f), path.join(root, 'scanner', f)));

let d = noComment(read('web-pages/dashboard/index.html'), 'dashboard');
d = cut(d, 'const CONFIG = {', 'const APP_VERSION', '');
d = d.replace(/const APP_VERSION = '[^']*'/, "const APP_VERSION = 'Duty " + PAGE + "'");
d = cut(d, 'const TEST = ', 'const TV', 'const TEST = false;\n');
d = cut(d, 'const API_URL', 'const TZ', "const PREFIX = 'duty.dash.';\n" + bridge);
d = swap(d, "(/[?&]test\\b/.test(location.search) ? 'dashtest.' : 'dash.')", "'duty.dash.'");
d = swap(d, "location.pathname + '?tv' + (TEST ? '&test' : '')", "location.pathname + '?tv'");
d = swap(d, 'try { google.accounts.id.disableAutoSelect(); } catch (e) { /* not loaded */ }', 'bridge().then(b => b.signOut()).catch(() => {});');
d = cut(d, 'let gisReady = null;', 'const googleOk', '');
d = cut(d, "  auth = next; store.set('auth', auth);\n  showGate('One moment…'", '/** Shows a message where the person signed in', `  showGate('One moment…', 'Loading the dashboard for ' + next.email + '.', true); $('gate-err').classList.add('hidden');
  bridge().then((b) => b.adopt()).then(() => { auth = next; store.set('auth', auth); session = { token: 'firebase', exp: Date.now() + 60 * 86400000 }; store.set('session', session); switching = false; lastSend = 0; refresh(true, true); })
    .catch((e) => { switching = false; showGate('Sign in', 'Sign in again. Nothing was lost.'); $('gate-err').textContent = e.message; $('gate-err').classList.remove('hidden'); });
}
`);
d = d.split('Menu > Manage… > Corrections').join('Menu > Maintainer page > Corrections');
d = swap(d, 'const googleOk = () => auth && auth.token && auth.exp * 1000 - 60000 > Date.now();', 'const googleOk = () => false;');
d = cut(d, 'async function showSignInButton', 'function askSignIn', signinLaptop);
d = cut(d, 'async function call(action, payload, waitMs, as) {', 'let soonTimer = 0;', `async function call(action, payload, waitMs, as) {
  const hand = hands, b = await bridge(), d = Object.assign({ device: devName() }, payload || {}), r = as ? await b.secondary(action, d) : await b.handle(action, d);
  if (hand !== hands) throw Object.assign(new Error('The laptop has changed hands'), { code: 'HANDS' });      // an answer for the last person is thrown away
  if (!as) { setDuty(b); if (r && r.session) delete r.session; }
  return r;
}
${STAGE}
/** Firebase says something changed somewhere: show it at once. */
function liveChange() { if (data && !TV) soon(120); }
`);
d = d.replace(/const BATCH_MS = 60000;[^\n]*/, 'const BATCH_MS = 400;   // actions are sent at once');
d = cut(d, 'function manageSheet() {', 'function mgSignIn', "function manageSheet() { window.open('../', '_blank'); }\n");
d = cut(d, '  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), waitMs || 40000);', 'function mgShow', "  throw new Error('Manage is not part of this version.');\n}\n\n");
d = cut(d, 'function mgFix(g, i) {', '/** The next person of the group', "function mgFix() {}\n");
d = d.split("'../logo.png'").join("'../scanner/logo.png'").split('../icon-').join('../scanner/icon-').split('"../logo.png"').join('"../scanner/logo.png"');
if (/script\.google|accounts\.google|CONFIG\.|API_URL|google\.accounts/.test(d)) throw new Error('Dashboard still points to the real tracker: ' + d.match(/.{40}(script\.google|accounts\.google|CONFIG\.|API_URL|google\.accounts).{40}/)[0]);
d = swap(d, 'reg.update();', 'reg.update().catch(() => {});');
d = noSummary(keepUnsent(details(d), 'pendingCount', 'laptop'));
d = swap(d, "  if (TEST) b.push('<div class=\"test\">TEST COPY: this dashboard talks to the test tracker only.</div>');\n", '');
d = swap(d, '<button id="m-manage">Manage…</button>', '<button id="m-manage">Maintainer page</button>');
d = d.split(', or raise Settings > Usable Spare IDs').join('').split(' or raise Settings &gt; Usable Spare IDs').join('').split('(Settings > Spare IDs, then FINAL: Make Spare IDs)').join('(make them in the spreadsheet, then load the people again)');
d = swap(d, "const saveQueue = () => { tagQueue(); store.set('queue', queue);", "const saveQueue = () => { tagQueue(); store.set('queue', queue); if (pendingCount()) soon(queue.scans.length ? 200 : 4000);");
d = swap(d, "offerUndo.t = setTimeout(() => u.style.display = 'none', 10000)", "offerUndo.t = setTimeout(() => u.style.display = 'none', 4000)");
{ const n = d.length; d = d.replace(/<p><b>Manage…<\/b> \(Menu[\s\S]*?<\/p>/, '<p><b>Maintainer page</b> (Menu): maintainers load people, give officers access, make backups and see the hours there.</p>'); if (d.length === n) throw new Error('Manage help not found'); }
// After a long time with no internet, many actions can be too late at once: one list, not one pop-up for each.
d = swap(d, "  if (refused.length) {\n    refusals = refused.map(", "  if (refused.length > 3) {\n    openSheet('<h2>' + refused.length + ' actions were not used</h2><p>While this laptop had no internet, things changed on other devices. Time ins and hours are not affected. Check these people on the map.</p><div class=\"pick plist\" style=\"max-height:46vh;overflow:auto\">' + refused.map(([o, m]) => '<div class=\"row\"><span class=\"nm\"><b>' + esc(o.label) + '</b><br><small>' + esc(m) + '</small></span></div>').join('') + '</div><div class=\"actions\"><button class=\"dark\" id=\"rf-ok\">OK</button></div>');\n    $('rf-ok').onclick = closeSheet;\n  } else if (refused.length) {\n    refusals = refused.map(");
d = practice.dashboard(excused.dashboard(d, swap), swap);
d = patients.dashboard(d, swap);
d = logistics.dashboard(d, swap);
d = require('./care.js').dashboard(d, swap);
d = withYear(d, "<script>\n'use strict';");
d = home.dashboard(d, swap);
d = control.dashboard(d, swap);
d = require('./flags.js').dashboard(d, swap);
d = require('./details.js').dashboard(d, swap);
d = require('./note-alert.js').dashboard(d, swap);                     // the alert about private notes, in the bell
d = require('./reports.js').dashboard(d, swap);                        // the daily report and the Tour of Duty report
d = require('./phone.js').dashboard(require('./roles.js').dashboard(d, swap), swap);                 // the full dashboard on a phone; the order of the roles on a place's card
d = require('./summary.js').dashboard(d, swap);                        // the page Summary: the results of the whole Tour of Duty
d = require('./rotation.js').dashboard(d, swap);                       // for rotations: where people were on earlier days, and where not yet
d = offline.dashboard(d, swap);
// 0.14: a scan that was just sent stays on the screen until the next picture has it. Before, that person looked not timed in for a second or two.
d = swap(d, 'function peopleNow() {\n', 'let lately = [];                                  // scans sent, not yet in the picture\nfunction peopleNow() {\n');
d = swap(d, '  queue.scans.map(x => [x.time, 0, x]).concat(', '  lately = lately.filter(x => Date.now() - x.sent < 20000 && !queue.scans.some(s => s.scanId === x.scanId));\n  lately.concat(queue.scans).map(x => [x.time, 0, x]).concat(');
d = swap(d, "    drop('scans', () => 'Time in / out', 'scanId');", "    { const no = {}; (Array.isArray(res.scans) ? res.scans : []).forEach((r, i) => { if (r && r.ok === false) no[take.scans[i].scanId] = true; }), take.scans.forEach(x => { const s = queue.scans.find(q => q.scanId === x.scanId); if (s && !no[x.scanId]) lately.push(Object.assign({}, s, { sent: Date.now() })); }); }\n    drop('scans', () => 'Time in / out', 'scanId');");
d = swap(d, "  data = Object.assign(data, now, { fetchedAt: Date.now() });", "  lately = []; data = Object.assign(data, now, { fetchedAt: Date.now() });");
d = swap(d, "    data = Object.assign(data || {}, res, { fetchedAt: Date.now() }", "    lately = []; data = Object.assign(data || {}, res, { fetchedAt: Date.now() }");
d = swap(d, "keeps today's pins in the tracker, and can", "keeps today's pins for everyone, and can");
d = swap(d, 'The tracker fills in the volunteers, hours and places; you type the patients, incidents, supplies and expenses.', 'The app fills in the volunteers, hours, places, patients and supplies; you type the incidents and expenses. Everyone can open what is saved.');
d = blocks.dashboard(d, swap);                                        // after everything that changes the page's texts
d = require('./look.js').dashboard(d, swap);                           // the new look (workshop/layout-review.md). Take this line out and the old one is back
d = modules(d, 'dashboard');
out('dashboard/index.html', d);
out('dashboard/manifest.webmanifest', manifest(read('web-pages/dashboard/manifest.webmanifest'), 'Sinulog Duty Dashboard').split('../icon-').join('../scanner/icon-'));
out('dashboard/sw.js', worker('dash', ['./', 'index.html', 'map.svg', 'manifest.webmanifest', '../scanner/logo.png', '../scanner/icon-192.png', '../scanner/icon-512.png', '../lib/reports.js', '../lib/reports-page.js', '../lib/summary-page.js'].concat(LIB)));
fs.copyFileSync(path.join(from, 'web-pages/dashboard/map.svg'), path.join(root, 'dashboard/map.svg'));
out('patients/index.html', offline.patients(blocks.patients(require('./guides.js').patients(fs.readFileSync(__dirname + '/patients-page.html', 'utf8'), swap, PAGE), swap).split('__PAGE__').join(PAGE), swap)); out('logistics/offline-sign.js', offline.own());       // since 0.12 the page has its own source here; tools/patients.js page() is only history
out('patients/scribe-qr.svg', patients.qr(new Function(fs.readFileSync(path.join(root, 'lib/qrcode.js'), 'utf8') + '\nreturn qrcode;')(), 'https://slscicebphil.github.io/sinulog-duty/patients/'));
// ---------- The Admin page: every part with its version in the address, so that a browser never mixes an old part with a new one after an update ----------
for (const page of ['index.html', 'confirm.html']) { const f = path.join(root, page), files = fs.readdirSync(path.join(root, 'lib')).filter((x) => x.endsWith('.js')).map((x) => './lib/' + x).concat(FB.map((n) => './lib/fb/firebase-' + n + '.js'));
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/<script type="importmap">[^<]*<\/script>/, () => '<script type="importmap">' + JSON.stringify({ imports: Object.fromEntries(files.map((x) => [x, x + '?v=' + PAGE])) }) + '</script>')); }
console.log('Built. Rules from back end', release + ',', keep.size, 'parts,', fs.statSync(path.join(root, 'lib/rules.js')).size, 'bytes');
