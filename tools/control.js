/*
 * control.js: who can change the duty map, and the rules for the Incident Commander. Decided by the maintainer, 29 December 2026 (0.9.5). Used by tools/build.js only.
 * 1. The switch `mapLock` in settings/main (maintainer page > Duty map). Missing = OFF = every officer can change the map, as before.
 *    ON: only officers with the tick "Can change the duty map", the owner, the main Incident Commander (whoever is linked to that ID), and the stand-in while they
 *    hold the role. Everyone else gets the view: the TV view on a laptop, the map or the list of places on a phone. The lock itself is in firestore.rules (controller()).
 *    The view (?view) keeps its own small copy on the device: names and places, never phone numbers, clearance or health details.
 * 2. While the main Incident Commander is on duty, nobody else is offered the role. It is offered again when they timed out or are Excused, and they take it back by
 *    themselves when they time in or come back. They are not taken off it by hand.
 * 3. Base's card: Dashboard Manager comes right after Incident Commander. A place's card shows every role, filled or not, with Assign for the empty ones.
 */
exports.rules = (t, swap) => {
  t = swap(t, "const mark = st.ymd + ' ' + id;", "const mark = st.ymd + ' ' + id + ' ' + (p.from ? new Date(p.from).getTime() : '');       // once for each time they come on duty, so also after Excused");
  t = swap(t, "  const people = ids.map(function (id) { return needPerson_(st, id); });\n  const single = role.kind === BASE_KIND.ONE || lead;", `  const people = ids.map(function (id) { return needPerson_(st, id); });
  const main = role.name === needBaseRole_(BASE_IC).name && st.people[mainIc_()];
  if (main && main.state !== STATE.OUT && !main.excused && ids.indexOf(main.id) === -1) throw new Error(nameOf_(main.id) + ', the main Incident Commander, is on duty, so nobody else can have the role.');
  const single = role.kind === BASE_KIND.ONE || lead;`);
  return t;
};

const CSS = `  body.view #btn-home { display:inline-flex !important; } body.view .zoom { display:flex; } body.view #view-tag { display:inline-block !important; }
  .vtabs { display:none; } #view-tag { display:none; } #view-full { color:#fff; font-size:14px; }
  @media (max-width:860px) {
    body.view header { height:56px; } body.view header h1, body.view #tvbar, body.view #tv-clock, body.view header img, body.view header .grow, body.view .legend, body.view .layoutbox { display:none !important; } body.view header .day { display:block; flex:1 1 0; min-width:0; }
    body.view .main { height:calc(100dvh - 61px - 62px - env(safe-area-inset-bottom)); } body.view .main.with-banner { height:calc(100dvh - 61px - 62px - env(safe-area-inset-bottom) - var(--bh, 0px)); }
    body.view .right { width:100%; border:0; font-size:16px; } body.view .places td { font-size:16px; padding:12px 6px; }
    body.view[data-v="map"] .right, body.view[data-v="list"] .mapwrap { display:none; }
    .vtabs { position:fixed; left:0; right:0; bottom:0; z-index:8; grid-template-columns:1fr 1fr; background:#fff; border-top:1px solid var(--line); padding-bottom:env(safe-area-inset-bottom); }
    body.view .vtabs { display:grid; } .vtabs button { min-height:61px; border:0; border-radius:0; background:#fff; color:#475569; font-size:16px; font-weight:600; } .vtabs button.on { color:var(--navy); box-shadow:inset 0 4px 0 #f78c1e; }
    body.view .pcard { position:fixed; left:0 !important; right:0; top:auto !important; bottom:0; width:auto; max-height:78dvh; z-index:20 !important; border-radius:16px 16px 0 0; padding-bottom:calc(18px + env(safe-area-inset-bottom)); }
    body.view .pcard .x { min-width:46px; min-height:46px; font-size:20px; } body.view table.lineup td:first-child { width:118px; } body.view .pcard .ca { display:none; }
    body.view #gate { padding:24px 18px; }
  }
`;
exports.dashboard = (t, swap) => {
  // ---------- 1. The view ----------
  t = swap(t, 'const TV = /[?&]tv\\b/.test(location.search);', "const VIEW = /[?&]view\\b/.test(location.search), FULL = /[?&]full\\b/.test(location.search), TV = VIEW || /[?&]tv\\b/.test(location.search);        // VIEW: for officers who only look (tools/control.js)");
  t = swap(t, "const PREFIX = 'duty.dash.';", "const PREFIX = VIEW ? 'duty.view.' : 'duty.dash.';");
  t = swap(t, "if (/[?&]tv\\b/.test(location.search)) { el.remove(); return; }", "if (/[?&](tv|view)\\b/.test(location.search)) { el.remove(); return; }");
  t = swap(t, "if (TV) document.body.classList.add('tv');", "if (TV) document.body.classList.add('tv'); if (VIEW) { document.body.classList.add('view'); document.body.dataset.v = 'map'; }");
  t = swap(t, '  .homebtn {', CSS + '  .homebtn {');
  t = swap(t, '  <span class="tvonly pill dim" id="tv-clock"></span>', '  <span class="pill dim" id="view-tag">View only</span><a id="view-full" class="hidden" href="./?full">Open the full map</a>\n  <span class="tvonly pill dim" id="tv-clock"></span>');
  t = swap(t, '<div id="modal" class="modal hidden">', '<nav class="vtabs" aria-label="View"><button data-v="map" class="on">Map</button><button data-v="list">Places</button></nav>\n<div id="modal" class="modal hidden">');
  t = swap(t, 'async function refresh(manual, first) {\n', `/** Officers who only look: the whole day from the shared picture, up to about 90 seconds old. Nothing can be saved from here. */
let looking = false, lookAgain = false, mapAsked = false;
async function watchNow() {
  if (looking) { lookAgain = true; return; }
  if (!navigator.onLine) { if (!data && !$('gbtn').firstChild) showGate('No internet', 'Connect to see the duty map.', true); render(); return; }
  looking = true; lastError = '';
  try {
    const b = await bridge(); b.setRole('phone');
    if (!(await b.signedIn())) { data = null; session = null; store.del('data'); if (!document.querySelector('#gbtn button')) showGate('Sign in', 'Officers only. Sign in once with internet.'); return; }
    const r = await b.handle('watch', {}); setDuty(b);
    data = Object.assign({}, r, { fetchedAt: Date.now(), officer: r.officer }); store.set('data', data);
    $('view-full').classList.toggle('hidden', !(r.map && r.map.may));
    if ($('app').classList.contains('hidden')) showApp(); else render();
  } catch (e) {
    if (e.code === 'NOT_OFFICER') { data = null; session = null; store.del('data'); showGate('One moment…', '', true); noAccess(); }
    else { lastError = e.message; if (!data) showGate('The duty map could not load', (e.message || 'Check the internet.') + ' It tries again by itself.', true); else render(); }
  } finally { looking = false; if (lookAgain) { lookAgain = false; setTimeout(watchNow, 500); } }
}
if (VIEW) {
  setInterval(() => { if (!document.hidden) watchNow(); }, 30000); addEventListener('online', watchNow); document.addEventListener('visibilitychange', () => { if (!document.hidden) watchNow(); });
  const seat = () => (innerWidth <= 860 ? document.body : document.querySelector('.mapwrap')).appendChild($('cards')); seat(); addEventListener('resize', seat);      // on a phone a card also opens over the list
  document.querySelectorAll('.vtabs button').forEach(x => x.onclick = () => { document.body.dataset.v = x.dataset.v; document.querySelectorAll('.vtabs button').forEach(y => y.classList.toggle('on', y === x)); closeAllCards(); if (x.dataset.v === 'map') recenter(); });
}
/** Officers who may not change the map, and everyone on a phone, get the view. What waits to be sent stays on this device. */
function goView() { store.del('data'); location.replace('./?view'); }
async function refresh(manual, first) {
  if (VIEW) { watchNow(); return; }
`);
  t = swap(t, '    freshNow = null;\n    let rosterChanged = false;', `    freshNow = null;
    if (!mapAsked && !isPass() && !over) {                      // before anything is loaded: is this officer one who may change the map?
      const m = await (await bridge()).mapAccess(); mapAsked = true;
      if (m.lock && (!m.may || (!FULL && Math.min(innerWidth, innerHeight) < 600))) { goView(); return; }
    }
    let rosterChanged = false;`);
  t = swap(t, "    keepWho(res, needBoot);\n", "    keepWho(res, needBoot);\n    if (res.map && !res.map.may) { goView(); return; }\n    if (res.map && res.map.lock) nameStandIn();\n");
  t = swap(t, "    if (e.code === 'HANDS') return;\n", "    if (e.code === 'HANDS') return;\n    if (e.code === 'NO_MAP') { goView(); return; }\n");
  t = swap(t, '// ---------------- TV view (second screen) ----------------', `/** The stand-in Incident Commander can change the map from their own account while they hold the role: this laptop tells Firebase who it is. */
function nameStandIn() {
  const ic = baseRoles().find(r => r.code === 'IC'), h = ic && baseHolders(ic.name)[0];
  bridge().then(b => b.nameIc(h && h.id !== data.mainIc ? h.id : '')).catch(() => { /* tried again at the next refresh */ });
}

// ---------------- TV view (second screen) ----------------`);
  t = swap(t, 'function liveChange() { if (data && !TV) soon(120); }', 'function liveChange() { if (VIEW) watchNow(); else if (data && !TV) soon(120); }');
  t = swap(t, "  if (TV) { if (data) showApp();", "  if (VIEW) { if (data) showApp(); watchNow(); return; }\n  if (TV) { if (data) showApp();");
  t = swap(t, "if ('serviceWorker' in navigator && !TV) {", "if ('serviceWorker' in navigator && (!TV || VIEW)) {");
  t = swap(t, "  if (updateWorker && !TV) note(", "  if (updateWorker && VIEW) updateWorker.postMessage('skip');\n  if (updateWorker && !TV) note(");
  t = swap(t, "  if (lastError && !TV) b.push(", "  if (lastError && VIEW) b.push('<div>' + esc(lastError) + ' This is the last copy.</div>');\n  if (lastError && !TV) b.push(");
  t = swap(t, "  const pos = slotPos(slot);\n", "  if (VIEW && innerWidth <= 860) cards = [];                      // a phone shows one card at a time\n  const pos = slotPos(slot);\n");

  // ---------- 2. The Incident Commander ----------
  t = swap(t, "const icMay = (id) => /^@\\d{4}-SLVD?\\d{3,}$/.test(id) && !!byId[id] && !isWalkin(byId[id]);", `const icMay = (id) => /^@\\d{4}-SLVD?\\d{3,}$/.test(id) && !!byId[id] && !isWalkin(byId[id]) && (id === data.mainIc || !mainOn());
/** The main Incident Commander when they are timed in and on duty (not Excused), else null. */
const mainOn = () => (data.mainIc && peopleNow().find(x => x.id === data.mainIc && x.state !== 'Timed Out' && !x.excused)) || null;
/** The main one, holding the role now: nobody takes them off it by hand. */
const mainHolds = (id) => { const q = id === data.mainIc && mainOn(), h = q && heldBy(q), r = baseRoles().find(x => x.code === 'IC'); return !!(h && r && h.name === r.name); };
const MAIN_STAYS = () => person(data.mainIc).name + ' is the main Incident Commander and is on duty. The role can go to someone else when they time out or are Excused.';`);
  t = swap(t, "    : main.name + ', the main Incident Commander, is already on duty. The role will not go back by itself: an officer must give it back.';", "    : 'They stand in only until ' + main.name + ', the main Incident Commander, is back from Excused. Then the role changes hands by itself.';");
  t = swap(t, "  if (notReg) { toast(person(notReg).name", "  if (role.code === 'IC' && mainOn() && ids[0] !== data.mainIc) { toast(MAIN_STAYS()); return; }\n  if (notReg) { toast(person(notReg).name");
  t = swap(t, "  if (!heldBy(q)) return;\n  ask('Take '", "  if (!heldBy(q)) return;\n  if (mainHolds(id)) { toast(MAIN_STAYS()); return; }\n  ask('Take '");
  t = swap(t, "  const q = live().find(x => x.id === id), opts = [];\n  baseRoles()", "  const q = live().find(x => x.id === id), opts = [];\n  if (mainHolds(id)) { toast(MAIN_STAYS()); return; }\n  baseRoles()");
  t = swap(t, "  if (baseRoles().length && (st === BASE_STATE || heldBy(q))) acts.push(", "  const stays = mainHolds(id);\n  if (!stays && baseRoles().length && (st === BASE_STATE || heldBy(q))) acts.push(");
  t = swap(t, "  if (heldBy(q)) acts.push(['Deploy to a place…'", "  if (stays) { /* the main Incident Commander keeps the role */ }\n  else if (heldBy(q)) acts.push(['Deploy to a place…'");
  t = swap(t, ` <button data-off="\${esc(q.id)}" style="padding:0 7px;font-size:12px">Take off</button></td></tr>\``, `\${mainHolds(q.id) ? '' : \` <button data-off="\${esc(q.id)}" style="padding:0 7px;font-size:12px">Take off</button>\`}</td></tr>\``);
  t = swap(t, "      b.push(`<button data-as=\"${esc(r.code)}\">${h.length ? 'Change…' : 'Assign…'}</button>`);\n    } else if (r.kind === 'Team')", "      if (!(r.code === 'IC' && h.length && mainHolds(h[0].id))) b.push(`<button data-as=\"${esc(r.code)}\">${h.length ? 'Change…' : 'Assign…'}</button>`);\n    } else if (r.kind === 'Team')");

  // ---------- 3. The lists of roles ----------
  t = swap(t, "const baseRoles = () => (data && data.baseRoles) || [];", "const baseRoles = () => { const o = (r) => (r.code === 'IC' ? 0 : r.name === 'Dashboard Manager' ? 1 : 2); return ((data && data.baseRoles) || []).slice().sort((a, b) => o(a) - o(b)); };       // the others keep the maintainer's order");
  t = swap(t, `    if (!here.some(q => q.role === r)) lines.unshift(here.length ? \`<tr class="warnrow"><td>\${r}</td><td>No \${r} yet: use Edit roles</td></tr>\` : \`<tr><td>\${r}</td><td>—</td></tr>\`);
  });`, `    if (!here.some(q => q.role === r)) lines.unshift(\`<tr\${here.length ? ' class="warnrow"' : ''}><td>\${esc(r)}</td><td>\${here.length ? 'No ' + esc(r) + ' yet' : 'empty'}\${fill(r)}</td></tr>\`);
  });
  if (!isBase && st !== 'Occupied') {                              // every other role of this place, filled or not
    const s = here.filter(q => q.role === SCRIBE).length, m = here.filter(q => (q.role || 'Member') === 'Member').length;
    if (hasScribe(p) && s < scribeMax()) lines.push(\`<tr><td>\${SCRIBE}</td><td>\${s ? 'room for one more' : 'empty'}\${fill(SCRIBE)}</td></tr>\`);
    if (!p.max || here.length < p.max) lines.push(\`<tr><td>Member</td><td>\${m ? 'more' : 'empty'}\${fill('Member')}</td></tr>\`);
  }`);
  t = swap(t, "  const lines = here.map(q => `<tr><td>${esc(isBase ? 'At Base' : q.role || 'Member')}</td><td><a href=\"#\"", "  const fill = (r) => (st === 'Inactive' || placeLocked(code) ? '' : ` <button data-fill=\"${esc(r)}\" style=\"padding:0 9px;font-size:13px\">Assign…</button>`);\n  const lines = here.map(q => `<tr><td>${esc(isBase ? 'At Base' : q.role || 'Member')}</td><td><a href=\"#\"");
  t = swap(t, "  if (act('dep')) act('dep').onclick = () => deployHere(code);", "  if (act('dep')) act('dep').onclick = () => deployHere(code);\n  box.querySelectorAll('[data-fill]').forEach(x => x.onclick = () => fillRole(code, x.dataset.fill));");
  t = swap(t, 'function deployHere(code) {', `/** Assign beside an empty role on a place's card: someone from Base, or a member who is already there. */
function fillRole(code, role) {
  const pl = places()[code]; if (placeLocked(code)) { lockedToast(code); return; }
  const by = (a, b) => (person(a.id).name || '').localeCompare(person(b.id).name || ''), one = role !== 'Member', here = live().filter(q => q.state === 'Deployed' && q.place === code);
  const list = (one ? here.filter(q => (q.role || 'Member') === 'Member').sort(by) : []).concat(live().filter(q => q.state === BASE_STATE).sort(by));
  if (!list.length) { toast('Nobody is At Base and deployable.'); return; }
  openSheet(\`<h2>\${esc(role)} · \${esc(pl.name)}</h2><input id="fr-q" placeholder="Filter by name, ID or category" autocomplete="off">
    <div class="pick" id="fr-list">\${list.map(q => { const p = person(q.id); return \`<div class="row" data-id="\${esc(q.id)}"><label style="display:flex;gap:8px;align-items:center;margin:0;flex:1;cursor:pointer"><input type="\${one ? 'radio' : 'checkbox'}" name="fr" style="width:auto"><span class="nm">\${esc(p.name || q.name)}<span class="cat">\${esc(p.category || 'No category')}\${q.state === 'Deployed' ? ' · already here as Member' : ''}</span></span></label></div>\`; }).join('')}</div>
    <div class="actions"><button class="dark" id="fr-go">Assign</button><button id="fr-x">Cancel</button></div>\`);
  const rows = () => [...$('fr-list').querySelectorAll('[data-id]')];
  $('fr-q').oninput = () => { const v = $('fr-q').value.trim().toLowerCase(); rows().forEach(r => r.classList.toggle('hidden', !!v && !r.textContent.toLowerCase().includes(v) && !r.dataset.id.toLowerCase().includes(v))); };
  $('fr-x').onclick = closeSheet;
  $('fr-go').onclick = () => {
    const ids = rows().filter(r => r.querySelector('input').checked).map(r => r.dataset.id); if (!ids.length) { toast(one ? 'Pick one person.' : 'Tick at least one person.'); return; }
    if (role === SCRIBE) { const no = noScribe(ids[0], pl, here); if (no) { toast(no); return; } }
    if (here.some(q => q.id === ids[0])) { const all = here.map(q => q.id); queueOp('deploy', { ids: all, roles: here.map(q => q.id === ids[0] ? role : q.role || 'Member'), to: code, kind: 'Role change', anyway: all.length < Math.max(pl.min || 0, 2) }, person(ids[0]).name + ': ' + role + ' at ' + pl.name); return; }
    tryDeploy(ids, ids.map(() => role), code, (one ? person(ids[0]).name + ': ' + role : 'Deploy ' + ids.length) + ' to ' + pl.name);
  };
}
function deployHere(code) {`);
  return t;
};
