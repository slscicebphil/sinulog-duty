/*
 * logistics.js: the Logistics screens on the Base laptop. The dashboard loads this file only while the module is ON, and only for an officer.
 * Menu > Logistics. Six tabs: Kits, Stockpile, One by one, Away, History, Set up. It starts blank. What is where is worked out by book.js.
 * Every form keeps what was typed when a save fails, and pressing Save again never saves twice. To take it out: see lib/logistics.js.
 */
const V = new URL(import.meta.url).search;
const { workOut, check, tell, summary, amount, piecesAt, contents, refill, low, away, alive, name, AFTER, USUAL, STATES } = await import('./book.js' + V);

const CSS = `
#lg{position:fixed;inset:0;z-index:19;background:var(--bg);display:flex;flex-direction:column;font-size:15px}
#lg>.top{background:var(--navy);color:#fff;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:9px 14px;border-bottom:5px solid #f78c1e}
#lg>.top h2{margin:0 8px 0 0;font-size:18px}#lg .tabs{display:flex;flex-wrap:wrap;gap:5px;flex:1}
#lg .tabs button{background:rgba(255,255,255,.12);border:0;color:#fff;min-height:38px}#lg .tabs button.on{background:#fff;color:var(--navy);font-weight:600}
#lg .in{flex:1;overflow:auto;padding:14px}#lg .wide{max-width:1180px;margin:0 auto}
#lg button,#lg-f button{min-height:38px}#lg .bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}#lg .bar input{width:240px}
#lg .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:12px}
#lg .box{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:7px;overflow-wrap:anywhere}
#lg .box h3{margin:0;font-size:17px;text-transform:none;letter-spacing:0;color:#1e293b}#lg .box .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:auto}
#lg h4{margin:20px 0 8px;font-size:15px}#lg h4:first-child{margin-top:0}
#lg table{border-collapse:collapse;width:100%;background:#fff;border-radius:10px}#lg th,#lg td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}#lg th{font-size:13px;color:var(--muted)}#lg td.n,#lg th.n{text-align:right;font-variant-numeric:tabular-nums}
#lg .st,#lg-f .st{display:inline-block;padding:2px 9px;border-radius:12px;font-size:13px;background:var(--band)}.st.g{background:#dcf5e3!important;color:#14532d}.st.a{background:var(--amber)!important;color:var(--amberText)}.st.r{background:#fde2e2!important;color:#7f1d1d}
#lg ul{margin:4px 0;padding-left:20px}#lg .say{background:#fff;border-radius:10px;padding:18px;max-width:720px}#lg .off{opacity:.55;text-decoration:line-through}
#lg-f .ln{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)}#lg-f .ln small{display:block}#lg-f .ln input{text-align:right}
#lg-f .pc{display:flex;gap:10px;align-items:center;min-height:38px;margin:0;border-bottom:1px solid var(--line)}#lg-f .pc input{width:22px;height:22px;flex:none}
#lg-f .ls{max-height:44vh;overflow:auto;margin:8px 0}#lg-f .bad{color:#7f1d1d;background:#fde2e2;border-radius:8px;padding:8px 10px;margin-top:10px;white-space:pre-line}#lg-f .bad:empty{display:none}
#lg-f textarea{font:inherit;width:100%;min-height:58px;padding:8px 10px;border:1px solid #94a3b8;border-radius:7px}#lg-f img,#lg-f video{display:block;max-width:100%;max-height:230px;border-radius:8px;margin:8px 0;background:#e2e8f0}
@media(max-width:700px){#lg .hide{display:none}}`;

export function connect(D) {
  const { $, esc, toast, call, online, places, openSheet, closeSheet } = D;
  let on = false, open = false, recs = [], S = workOut([]), file = '', last = 0, timer = 0, loaded = false, busy = false, tab = 'kits', q = '', day = '', F = null, root = null, sureId = '', wait = null;
  const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10), time = (t) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(t)), date = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(d + 'T00:00:00Z'));
  const dayOf = (t) => new Date(t + 28800000).toISOString().slice(0, 10), when = (t) => (!t ? '' : (dayOf(t) === today() ? '' : date(dayOf(t)) + ', ') + time(t));
  const uid = () => 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), ids = (n, u = uid()) => Array.from({ length: n }, (_, i) => u + '-' + String(i).padStart(2, '0'));
  const who = (id) => { const p = D.people().find((x) => x.id === id); return p ? p.name : id || ''; }, left = (id) => !!id && D.state().some((p) => p.id === id && p.state === 'Timed Out');
  let goneWas = ''; const gone = () => [...alive(S, 'kit'), ...Object.values(S.piece)].map((x) => x.who).filter(left).sort().join();
  const spot = (c) => (c === 'BASE' ? 'Base' : (places()[c] || {}).name || c), label = (p) => (p === 'stock' ? 'the stockpile' : /^kit:/.test(p) ? (S.kit[p.slice(4)] || {}).name || 'a kit' : /^at:/.test(p) ? spot(p.slice(3)) : { missing: 'Missing', lost: 'Lost', used: 'Used', gone: 'Thrown away or given away' }[p] || p), Up = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const spots = () => Object.values(places()).filter((p) => p.active !== false && p.code !== 'BASE').sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
  /** Nobody works at an Inactive place, so nothing is sent there. Things that are there already can still come back. */
  const shutAt = (c) => c !== 'BASE' && D.status(c) === 'Inactive', closedNote = () => (spots().some((p) => shutAt(p.code)) ? '<p class="muted">Inactive places can’t be chosen. Set the place Active on the map first.</p>' : ''), openSpots = () => spots().filter((p) => !shutAt(p.code));
  const btn = (a, t, x = '', c = '') => `<button data-a="${a}" ${x} class="${c}">${esc(t)}</button>`, tag = (t, c = '') => `<span class="st ${c}">${esc(t)}</span>`;

  // ---------- Getting the records ----------
  async function load() {
    if (!on) return; const a = await call('logiLoad', { after: last, file }, 60000); if (a.fresh) recs = a.records.slice(); else recs.push(...a.records);
    const changed = a.fresh || a.records.length || !loaded; file = a.file; last = a.last; loaded = true; if (changed) { S = workOut(recs); draw(); }
  }
  const follow = () => { clearInterval(timer); timer = setInterval(() => { if (open && !document.hidden && online() && !busy) load().catch(() => {}); }, 3000); };

  // ---------- Saving ----------
  /** list = [[kind, d]]. The ids stay the same for one form, so a second press after a lost answer never saves twice. */
  async function save(list, done, pics) {
    if (busy) return; const err = $('lg-e'), tellBad = (t) => { if (err) err.textContent = t; else toast(t); }; const f = F || { id: uid() };
    let all = recs.slice(); for (let n = 0; n < list.length; n++) { const why = check(workOut(all), list[n][0], list[n][1]); if (why) return tellBad(why); all.push({ id: 'zz' + n, kind: list[n][0], d: list[n][1], by: '', srv: Date.now() + 1e6 + n }); }
    if (!online()) return tellBad('NOT saved: no internet. Write it on paper, or press Save again when it is back.');
    busy = true; const b = $('lg-save'); if (b) { b.disabled = true; b.textContent = 'Saving…'; } if (err) err.textContent = '';
    try { const u = ids(list.length, f.id); await call('logiSave', { records: list.map(([kind, d], n) => ({ id: u[n], kind, d })), pics }, 60000); for (let n = 0; n < 40 && !recs.some((r) => r.id === u[u.length - 1]); n++) { await load().catch(() => {}); if (!recs.some((r) => r.id === u[u.length - 1])) await new Promise((r) => setTimeout(r, 100)); }          // the screen shows it before the form closes
      busy = false; if (done) done(); else { shut(); toast('Saved.'); } }
    catch (e) { tellBad(e.message || 'Not saved. Try again.'); }
    finally { busy = false; const z = $('lg-save'); if (z) { z.disabled = false; z.textContent = z.dataset.t || 'Save'; } }
  }

  // ---------- Forms: one at a time, in the dashboard's own sheet ----------
  const shut = () => { stopCam(); F = null; closeSheet(); };
  function form(f, html, act, text = 'Save') {
    F = Object.assign({ id: uid() }, f); openSheet(`<div id="lg-f">${html}<div class="bad" id="lg-e" role="alert"></div><div class="actions"><button data-a="shut">Cancel</button>${act ? `<button class="dark" id="lg-save" data-t="${esc(text)}">${esc(text)}</button>` : ''}</div></div>`, true);
    const w = $('lg-f'); w.onclick = click; if (act) $('lg-save').onclick = act; const i = w.querySelector('input:not([type=checkbox]):not([type=file]),select'); if (i) i.focus(); return w;
  }
  const num = (i) => { const v = i.value.trim(); return v === '' ? null : /^\d{1,6}$/.test(v) ? +v : NaN; };
  const line = (i, sub, v, ph) => `<div class="ln"><label for="n-${esc(i)}" style="margin:0"><b>${esc(name(S, i))}</b><small class="muted">${esc(sub)}</small></label><input id="n-${esc(i)}" data-n="${esc(i)}" inputmode="numeric" autocomplete="off" value="${v === undefined || v === null ? '' : v}" placeholder="${esc(ph || '')}"></div>`;
  const piece = (p, ticked, sub) => `<label class="pc"><input type="checkbox" data-p="${esc(p.key)}" ${ticked ? 'checked' : ''}><span><b>${esc(p.code)}</b> ${esc(name(S, p.item))}${sub ? ' <small class="muted">' + esc(sub) + '</small>' : ''}</span></label>`;
  const typed = () => { const lines = []; let bad = false; $('lg-f').querySelectorAll('[data-n]').forEach((i) => { const n = num(i); if (Number.isNaN(n)) bad = true; else if (n !== null) lines.push({ i: i.dataset.n, n }); }); return { lines, bad, pieces: [...$('lg-f').querySelectorAll('[data-p]')].filter((x) => x.checked).map((x) => x.dataset.p) }; };
  const person = () => `<label for="lg-who">Who has it (you can leave this empty)</label><input id="lg-who" list="lg-ppl" autocomplete="off" placeholder="Type a name"><datalist id="lg-ppl">${D.people().map((p) => `<option value="${esc(p.name)} (${esc(p.id)})">`).join('')}</datalist>`;
  /** '' = nobody; null = typed, but it is nobody on the list. */
  const chosen = () => { const v = ($('lg-who') || { value: '' }).value.trim(); if (!v) return ''; const m = v.match(/\((@[^)]+)\)$/), p = D.people().filter((x) => (m ? x.id === m[1] : x.name.toLowerCase() === v.toLowerCase() || x.id.toLowerCase() === v.toLowerCase())); return p.length === 1 ? p[0].id : null; };
  const noOne = 'Choose the person from the list, or leave it empty.';
  const note = () => '<label for="lg-note">Note (you can leave this empty)</label><input id="lg-note" maxlength="300" autocomplete="off">', noteOf = () => (($('lg-note') || {}).value || '').trim() || undefined;

  /** Counting a place: what is really there. The difference is worked out and shown before it is saved. */
  function countForm(at, then) {
    const kit = /^kit:/.test(at) ? S.kit[at.slice(4)] : null, own = new Set([...contents(S, at).map((x) => x.i), ...((kit && kit.list) || []).filter((l) => l.n).map((l) => l.i), ...(at === 'stock' ? alive(S, 'item').map((x) => x.key) : [])]);
    const items = [...own].filter((i) => S.item[i] && !S.item[i].one).sort((a, b) => name(S, a).localeCompare(name(S, b))), ps = piecesAt(S, at);
    if (!items.length && !ps.length) return toast('There is nothing to count here yet.');
    form({}, `<h2>Count ${esc(label(at))}</h2><p>Type what is really there. An empty box means not counted: it stays as it is.</p><div class="bar">${btn('same', 'Everything is as expected')}</div><div class="ls">${items.map((i) => line(i, 'Should be ' + amount(S, at, i), null, String(amount(S, at, i)))).join('')}${ps.length ? '<p><b>Tick the ones that are here</b></p>' + ps.map((p) => piece(p, false)).join('') : ''}</div>`, () => {
      const x = typed(); if (x.bad) return ($('lg-e').textContent = 'Type whole numbers only.'); if (!x.lines.length && !ps.length) return ($('lg-e').textContent = 'Type how many first.');
      const d = { at, lines: x.lines }; if (ps.length) d.pieces = x.pieces;
      const t = workOut(recs.concat({ id: 'zz', kind: 'count', d, by: '', srv: Date.now() + 1e6 })), diff = tell(t, t.log[t.log.length - 1], label, who).items, f = F.id, empty = items.length - x.lines.length;
      form({ id: f }, `<h2>Is this right?</h2><p>${esc(Up(label(at)))}</p><ul class="ls">${diff.map((l) => '<li>' + esc(l) + '</li>').join('')}</ul>${empty ? '<p class="muted">Not counted: ' + empty + (empty === 1 ? ' item.' : ' items.') + '</p>' : ''}`, () => save([['count', d]], () => { shut(); if (then) then(); else toast('Counted.'); }), 'Yes, save');
    }, 'Next');
  }
  /** Moving things. o = { title, from, to, fill: {item: n}, tick: [pieces], person } ; without from and to the officer chooses them. */
  function moveForm(o) {
    const ends = [['stock', 'The stockpile'], ...alive(S, 'kit').map((k) => ['kit:' + k.key, k.name]), ...spots().map((p) => ['at:' + p.code, p.name + ' (loose, not in a kit)'])], outs = [['used', 'Used'], ['gone', 'Thrown away or given away'], ['lost', 'Lost']];
    const dead = (k) => /^at:/.test(k) && shutAt(k.slice(3)), first = ends.slice(1).find(([k]) => !dead(k)) || outs[0];
    const sel = (id, l, v) => `<select id="${id}">${l.map(([k, t]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''} ${id === 'lg-to' && dead(k) ? 'disabled' : ''}>${esc(t + (id === 'lg-to' && dead(k) ? ': Inactive' : ''))}</option>`).join('')}</select>`, from = o.from || 'stock';
    const rows = (p) => { const l = p === 'new' ? alive(S, 'item').filter((i) => !i.one).map((i) => ({ i: i.key, n: amount(S, 'stock', i.key) })) : contents(S, p).filter((x) => !S.item[x.i].one && x.n > 0), only = o.fill ? l.filter((x) => x.i in o.fill) : l, ps = p === 'new' ? [] : piecesAt(S, p).filter((x) => !o.pick || o.pick.includes(x.item));
      return only.map((x) => line(x.i, p === 'new' ? 'In the stockpile now: ' + x.n : 'There: ' + x.n, o.fill ? o.fill[x.i] || null : null, '0')).join('') + (ps.length ? '<p><b>Tracked one by one</b></p>' + ps.map((x) => piece(x, (o.tick || []).includes(x.key), x.state === 'Good' ? '' : x.state)).join('') : '') || '<p class="muted">Nothing is there.</p>'; };
    form({}, `<h2>${esc(o.title)}</h2>${o.text ? '<p>' + esc(o.text) + '</p>' : ''}${o.from ? '' : `<label for="lg-from">From</label>${sel('lg-from', ends, from)}`}${o.to ? '' : `<label for="lg-to">To</label>${sel('lg-to', ends.concat(outs), o.want || first[0])}${closedNote()}`}<div class="ls" id="lg-rows">${rows(from)}</div>${o.person ? person() : ''}${note()}`, () => {
      const x = typed(), d = { from: o.from || $('lg-from').value, to: o.to || $('lg-to').value, lines: x.lines.filter((l) => l.n > 0), pieces: x.pieces }; if (x.bad) return ($('lg-e').textContent = 'Type whole numbers only.');
      const w = chosen(); if (w === null) return ($('lg-e').textContent = noOne); if (w) d.who = w; const n = noteOf(); if (n) d.note = n; if (d.from === d.to) return ($('lg-e').textContent = 'From and To are the same.'); if (dead(d.to)) return ($('lg-e').textContent = Up(label(d.to)) + ' is Inactive. Set it Active on the map first.');
      save([['move', d]].concat(o.also || []));
    }, o.save || 'Save');
    if (!o.from) $('lg-from').onchange = () => { $('lg-rows').innerHTML = rows($('lg-from').value); };
  }
  function topUp(k) {
    const l = refill(S, k).filter((x) => x.need), fill = {}, tick = []; if (!l.length) return toast('This kit is full.');
    l.forEach((x) => { if (S.item[x.i].one) tick.push(...piecesAt(S, 'stock', x.i).filter((p) => p.state === 'Good').slice(0, x.need).map((p) => p.key)); else fill[x.i] = Math.max(0, Math.min(x.need, x.stock)); });
    const short = l.filter((x) => x.stock < x.need).map((x) => (x.need - Math.max(0, x.stock)) + ' ' + name(S, x.i));
    moveForm({ title: 'Top up ' + S.kit[k].name, text: 'From the stockpile. The missing amounts are filled in; change them if you put in less.' + (short.length ? ' Not enough in the stockpile: ' + short.join(', ') + '.' : ''), from: 'stock', to: 'kit:' + k, fill, tick, pick: l.map((x) => x.i), save: 'Put in the kit' });
  }
  function sendForm(k) {
    const kit = S.kit[k], need = refill(S, k).filter((x) => x.need).map((x) => x.need + ' ' + name(S, x.i)), opt = spots().filter((p) => p.code !== kit.where);
    form({}, `<h2>${esc(kit.name)} goes out</h2>${need.length ? '<div class="alert" style="cursor:default">Not full. Missing: ' + esc(need.join(', ')) + '</div>' : ''}<label for="lg-to">To</label><select id="lg-to"><option value="">Choose the place</option>${opt.map((p) => `<option value="${esc(p.code)}" ${shutAt(p.code) ? 'disabled' : ''}>${esc(p.name + (shutAt(p.code) ? ': Inactive' : ''))}</option>`).join('')}</select>${closedNote()}${person()}${note()}`, () => {
      const to = $('lg-to').value, w = chosen(); if (!to) return ($('lg-e').textContent = 'Choose the place first.'); if (shutAt(to)) return ($('lg-e').textContent = spot(to) + ' is Inactive. Set it Active on the map first.'); if (w === null) return ($('lg-e').textContent = noOne); const d = { kit: k, to }; if (w) d.who = w; const n = noteOf(); if (n) d.note = n; save([['go', d]]);
    }, 'It is going out');
  }
  function kitOpen(k) {
    const kit = S.kit[k], at = 'kit:' + k, l = refill(S, k), extra = contents(S, at).filter((x) => !l.some((y) => y.i === x.i));
    form({}, `<h2>${esc(kit.name)}</h2>${kit.note ? '<p>' + esc(kit.note) + '</p>' : ''}<p>${esc(kit.where === 'BASE' ? 'At Base' : 'At ' + spot(kit.where) + ', since ' + when(kit.since) + (kit.who ? ', with ' + who(kit.who) : ''))}</p><div class="ls">${l.length || extra.length ? '<table style="width:100%;border-collapse:collapse"><tr><th style="text-align:left">Item</th><th>In it</th><th>Should be</th></tr>' + l.map((x) => `<tr><td>${esc(name(S, x.i))}${piecesAt(S, at, x.i).map((p) => '<br><small class="muted">' + esc(p.code) + '</small>').join('')}</td><td style="text-align:center">${x.have}</td><td style="text-align:center">${x.want}</td></tr>`).concat(extra.map((x) => `<tr><td>${esc(name(S, x.i))}</td><td style="text-align:center">${x.n}</td><td style="text-align:center">not on the list</td></tr>`)).join('') + '</table>' : '<p class="muted">Empty, and nothing is on its list yet.</p>'}</div><div class="bar">${btn('put', 'Put something in', `data-k="${esc(k)}"`)}${btn('take', 'Take something out', `data-k="${esc(k)}"`)}${btn('kitedit', 'Change its list', `data-k="${esc(k)}"`)}</div>`);
  }

  // ---------- Set up forms ----------
  const set = (what, key, v) => ['set', { what, key, v }], opts = (l, v) => l.map((x) => `<option value="${esc(x.key)}" ${x.key === v ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  function wayForm(k) {
    const w = S.way[k] || {}, key = k || uid(); form({}, `<h2>${k ? 'Change a way of leaving' : 'New way of leaving'}</h2><label for="f-n">Name</label><input id="f-n" maxlength="80" value="${esc(w.name || '')}" autocomplete="off"><label for="f-a">What happens?</label><select id="f-a"><option value="">Choose one</option>${Object.keys(AFTER).map((a) => `<option value="${a}" ${w.after === a ? 'selected' : ''}>${esc(AFTER[a])}</option>`).join('')}</select>`, () => save([set('way', key, { name: $('f-n').value.trim(), after: $('f-a').value })]));
  }
  function itemForm(k) {
    if (!alive(S, 'way').length) return toast('First make the ways things leave.');
    const x = S.item[k] || {}, key = k || uid(); form({}, `<h2>${k ? 'Change an item' : 'New item'}</h2><label for="f-n">Name</label><input id="f-n" maxlength="80" value="${esc(x.name || '')}" autocomplete="off" placeholder="With the size, for example Gauze 4x4"><label for="f-w">How does it leave?</label><select id="f-w"><option value="">Choose one</option>${opts(alive(S, 'way'), x.way)}</select><label for="f-l">Warn when the stockpile has this many or fewer (you can leave this empty)</label><input id="f-l" inputmode="numeric" value="${x.low || ''}" autocomplete="off"><label class="check" style="margin-top:12px"><input type="checkbox" id="f-o" ${x.one ? 'checked' : ''}> <span>Track each one by itself, with its own code and photo. For example a blood pressure apparatus, a thermometer or a radio.</span></label>`, () => {
      const n = num($('f-l')); if (Number.isNaN(n)) return ($('lg-e').textContent = 'Type whole numbers only.'); save([set('item', key, { name: $('f-n').value.trim(), way: $('f-w').value, low: n || 0, one: $('f-o').checked })]); });
  }
  function kitForm(k) {
    const x = S.kit[k] || {}, key = k || uid(), l = {}; (x.list || []).forEach((q) => { l[q.i] = q.n; });
    form({}, `<h2>${k ? 'Change a kit' : 'New kit'}</h2><label for="f-n">Name</label><input id="f-n" maxlength="80" value="${esc(x.name || '')}" autocomplete="off" placeholder="For example Red bag, Station 1"><p><b>What should be in it when it is full?</b><br><span class="muted">Leave a box empty if it does not belong in this kit.</span></p><div class="ls">${alive(S, 'item').map((i) => line(i.key, (S.way[i.way] || {}).name || '', l[i.key] || null, '')).join('') || '<p class="muted">Make the items first. You can also save the kit now and add its list later.</p>'}</div>${note()}`, () => {
      const t = typed(); if (t.bad) return ($('lg-e').textContent = 'Type whole numbers only.'); save([set('kit', key, { name: $('f-n').value.trim(), list: t.lines.filter((q) => q.n > 0), note: noteOf() || '' })]); });
    $('lg-note').value = x.note || '';
  }

  // ---------- One by one, with a photo ----------
  let cam = null; const stopCam = () => { if (cam) { cam.getTracks().forEach((t) => t.stop()); cam = null; } };
  /** A small picture: at most 640 dots wide and under 90 KB. What the camera wrote in the file (place, time) does not go with it. */
  async function shrink(src, w, h) {
    for (let side = 640, quality = 0.72; side >= 240; side -= 100, quality -= 0.06) { const k = Math.min(1, side / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height); const u = c.toDataURL('image/jpeg', quality); if (u.length <= 88000) return u; }
    throw new Error('This photo can’t be made small enough. Choose another one.');
  }
  const picture = (f) => new Promise((ok, no) => { const u = URL.createObjectURL(f), i = new Image(); i.onload = () => { shrink(i, i.naturalWidth, i.naturalHeight).then(ok, no); URL.revokeObjectURL(u); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('This file is not a photo that can be opened. Choose a JPG or PNG.')); }; i.src = u; });
  const shown = (u) => { stopCam(); F.pic = u; F.picId = uid(); $('f-pv').innerHTML = `<img src="${u}" alt="The chosen photo">`; $('lg-e').textContent = ''; };
  const code = (i) => { const w = name(S, i).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter(Boolean), a = (w.length > 1 ? w.map((x) => x[0]).join('') : (w[0] || 'X').slice(0, 3)).slice(0, 4), have = new Set(Object.values(S.piece).map((p) => String(p.code).toUpperCase())); let n = 1; while (have.has(a + '-' + String(n).padStart(2, '0'))) n++; return a + '-' + String(n).padStart(2, '0'); };
  function pieceForm(k) {
    const items = alive(S, 'item').filter((i) => i.one), x = S.piece[k] || {}, key = k || uid(); if (!items.length) return toast('First make an item with the tick “Track each one by itself”.');
    form({}, `<h2>${k ? 'Change ' + esc(x.code) : 'Add one'}</h2><label for="f-i">What is it?</label><select id="f-i" ${k ? 'disabled' : ''}>${opts(items, x.item)}</select><label for="f-c">Short code, to write on it</label><input id="f-c" maxlength="20" value="${esc(x.code || code(items[0].key))}" autocomplete="off"><label>Photo (needed)</label><div id="f-pv">${k ? '<p class="muted">The photo stays, unless you choose a new one.</p>' : ''}</div><div class="bar"><input type="file" id="f-f" accept="image/*" style="width:auto;flex:1">${navigator.mediaDevices ? btn('cam', 'Use the camera') : ''}</div><label for="f-d">Description (you can leave this empty)</label><textarea id="f-d" maxlength="300" placeholder="Brand, color, serial number">${esc(x.note || '')}</textarea>`, () => {
      const v = { item: k ? x.item : $('f-i').value, code: $('f-c').value.trim().toUpperCase(), note: $('f-d').value.trim(), pic: F.picId || x.pic || '' }; save([set('piece', key, v)], null, F.pic ? { [F.picId]: F.pic } : undefined); });
    $('f-i').onchange = () => { $('f-c').value = code($('f-i').value); }; $('f-f').onchange = async () => { const f = $('f-f').files[0]; if (!f) return; try { const u = await picture(f); if (F && $('f-pv')) shown(u); } catch (e) { $('lg-e').textContent = e.message; } };
  }
  async function camera() {
    stopCam(); try { cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch (e) { $('lg-e').textContent = 'The camera could not start. Choose a photo file instead.'; return; }
    if (!$('f-pv')) return stopCam(); $('f-pv').innerHTML = '<video autoplay playsinline muted></video>' + btn('snap', 'Take the photo', '', 'dark'); $('f-pv').querySelector('video').srcObject = cam;
  }
  async function pieceOpen(k) {
    const p = S.piece[k], hist = S.log.filter((e) => !e.undone && ((e.d.pieces || []).includes(k) || e.d.piece === k || (e.kind === 'count' && e.diff.some((x) => x[2] === k)))).slice(-8).reverse();
    form({}, `<h2>${esc(p.code)}: ${esc(name(S, p.item))}</h2><div id="f-pv"><p class="muted">Loading the photo…</p></div>${p.note ? '<p>' + esc(p.note) + '</p>' : ''}<p>${tag(p.state, p.state === 'Good' ? 'g' : 'a')} ${esc(where(p))}</p><b>Last movements</b><ul class="ls">${hist.map((e) => '<li>' + esc(when(e.t) + ': ' + tell(S, e, label, who).text) + '</li>').join('') || '<li>None yet</li>'}</ul><div class="bar">${btn('pieceedit', 'Change its details', `data-k="${esc(k)}"`)}${btn('piecestate', 'Change its condition', `data-k="${esc(k)}"`)}${btn('piecelost', 'It is lost', `data-k="${esc(k)}"`)}</div>`);
    const f = F; let u = ''; try { u = (await call('logiPic', { id: p.pic }, 30000)).pic; } catch (e) { /* said below */ } if (F === f && $('f-pv')) $('f-pv').innerHTML = u ? `<img src="${esc(u)}" alt="Photo of ${esc(p.code)}">` : '<p class="muted">The photo could not be loaded.</p>';
  }
  const where = (p) => (p.place === 'stock' ? 'In the stockpile' : p.place === 'missing' ? 'Missing since ' + when(p.since) + ', last at ' + label(p.lastAt) : p.place === 'lost' ? 'Lost, since ' + when(p.since) : /^(used|gone)$/.test(p.place) ? label(p.place) + ', ' + when(p.since) : /^kit:/.test(p.place) ? 'In ' + label(p.place) : 'At ' + label(p.place) + ', since ' + when(p.since)) + (p.who ? ', with ' + who(p.who) + (left(p.who) ? ' (timed out already)' : '') : '');
  function stateForm(k, back) {
    const p = S.piece[k]; form({}, `<h2>${esc(p.code)}${back ? ' came back' : ''}</h2><label for="f-s">Condition</label><select id="f-s">${STATES.map((x) => `<option ${x === (back ? 'Good' : p.state) ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>${note()}`, () => { const n = noteOf(), l = []; if (back) l.push(['move', { from: p.place, to: 'stock', lines: [], pieces: [k] }]); if (!back || $('f-s').value !== p.state || n) l.push(['state', Object.assign({ piece: k, state: $('f-s').value }, n ? { note: n } : {})]); save(l); });
  }

  // ---------- The tabs ----------
  const T = {
    kits() {
      const l = alive(S, 'kit'); if (!l.length) return blank('No kits yet', 'A kit is a bag with its own list. Make the first one in Set up.');
      return `<div class="bar">${btn('move', 'Move things')}</div><div class="grid">${l.map((k) => { const need = refill(S, k.key).filter((x) => x.need), at = k.where === 'BASE', x = `data-k="${esc(k.key)}"`, back = at && k.since && k.counted === false;
        return `<div class="box"><h3>${esc(k.name)}</h3><div>${at ? tag('At Base', 'g') : tag('At ' + spot(k.where), 'a')} ${back ? tag('Count it', 'r') : !(k.list || []).length ? tag('No list yet') : need.length ? tag('Not full', 'a') : tag('Full', 'g')}</div>${at ? '' : `<small class="muted">Since ${esc(when(k.since))}${k.who ? ', with ' + esc(who(k.who)) + (left(k.who) ? ' (timed out already)' : '') : ''}</small>`}${need.length && !back ? '<div>Still needs:</div><ul>' + need.slice(0, 5).map((q) => '<li>' + esc(q.need + ' ' + name(S, q.i)) + '</li>').join('') + (need.length > 5 ? '<li>and ' + (need.length - 5) + ' more</li>' : '') + '</ul>' : ''}<div class="acts">${btn('kit', 'Open', x)}${btn('count', 'Count', `data-p="kit:${esc(k.key)}"`, back ? 'dark' : '')}${need.length && !back ? btn('topup', 'Top up', x, 'dark') : ''}${at ? btn('send', 'Goes out', x) : btn('back', 'Came back', x, 'dark') + btn('send', 'Goes to another place', x)}</div></div>`; }).join('')}</div>`; },
    stock() {
      const l = alive(S, 'item').filter((i) => !q || i.name.toLowerCase().includes(q.toLowerCase())), all = alive(S, 'item').length, warn = new Set(low(S).map((x) => x.i)); if (!all) return blank('No items yet', 'Make the items in Set up, then count what you have.');
      const sum = (i, re) => Object.keys(S.has).concat([...new Set(Object.values(S.piece).map((p) => p.place))]).filter((p, n, a) => a.indexOf(p) === n && re.test(p)).reduce((n, p) => n + amount(S, p, i), 0);
      return `<div class="bar">${btn('count', 'Count the stockpile', 'data-p="stock"', 'dark')}${btn('receive', 'New things came in')}${btn('move', 'Move things')}${btn('out', 'Used, thrown away or lost')}<input id="lg-q" type="search" placeholder="Find an item" value="${esc(q)}" aria-label="Find an item"></div><table><tr><th>Item</th><th class="hide">How it leaves</th><th class="n">Stockpile</th><th class="n">In kits</th><th class="n">Loose at stations</th></tr>${l.map((i) => { const n = amount(S, 'stock', i.key); return `<tr><td><b>${esc(i.name)}</b>${i.one ? ' <small class="muted">one by one</small>' : ''}</td><td class="hide">${esc((S.way[i.way] || {}).name || '')}</td><td class="n">${n} ${n < 0 ? tag('Count again', 'r') : warn.has(i.key) ? tag('Low', 'a') : ''}</td><td class="n">${sum(i.key, /^kit:/)}</td><td class="n">${sum(i.key, /^at:/)}</td></tr>`; }).join('') || '<tr><td>Nothing has that name.</td></tr>'}</table>`; },
    ones() {
      const l = alive(S, 'piece'); return `<div class="bar">${btn('piece', 'Add one', '', 'dark')}</div>` + (l.length ? `<div class="grid">${l.map((p) => { const x = `data-k="${esc(p.key)}"`, gone = ['missing', 'lost', 'gone', 'used'].includes(p.place), out = /^at:/.test(p.place); return `<div class="box"><h3>${esc(p.code)}</h3><div>${esc(name(S, p.item))}</div><div>${tag(p.state, p.state === 'Good' ? 'g' : 'a')} ${gone ? tag({ lost: 'Lost', missing: 'Missing' }[p.place] || 'Gone', 'r') : ''}</div><small class="muted">${esc(where(p))}</small><div class="acts">${btn('pieceopen', 'Open and photo', x)}${gone ? btn('found', 'It is here again', x, 'dark') : out ? btn('pieceback', 'Came back', x, 'dark') : p.place === 'stock' ? btn('give', 'Give out', x, 'dark') : ''}</div></div>`; }).join('')}</div>` : blank('Nothing is tracked one by one yet', 'For things that must come back, such as a blood pressure apparatus or a radio. Each one gets a short code and a photo.')); },
    away() {
      const a = away(S), none = !a.kits.length && !a.pieces.length && !a.loose.length && !a.missing.length; if (none) return blank('Everything is at Base', 'Kits and things that are out show here, with who has them and since when.');
      return (a.kits.length ? `<h4>Kits</h4><table>${a.kits.map((k) => `<tr><td><b>${esc(k.name)}</b><br><small class="muted">${esc('At ' + spot(k.where) + ', since ' + when(k.since) + (k.who ? ', with ' + who(k.who) + (left(k.who) ? ' (timed out already)' : '') : ''))}</small></td><td class="n">${btn('back', 'Came back', `data-k="${esc(k.key)}"`)}</td></tr>`).join('')}</table>` : '')
        + (a.pieces.length ? `<h4>One by one</h4><table>${a.pieces.map((p) => `<tr><td><b>${esc(p.code)}</b> ${esc(name(S, p.item))}<br><small class="muted">${esc(where(p))}</small></td><td class="n">${btn('pieceback', 'Came back', `data-k="${esc(p.key)}"`)}</td></tr>`).join('')}</table>` : '')
        + (a.loose.length ? `<h4>Loose at stations</h4><table>${a.loose.map((x) => `<tr><td><b>${esc(label(x.at))}</b><ul>${x.list.map((y) => '<li>' + esc(y.n + ' ' + name(S, y.i)) + '</li>').join('')}</ul></td><td class="n">${btn('count', 'Count what is left', `data-p="${esc(x.at)}"`)} ${btn('bring', 'Bring back', `data-p="${esc(x.at)}"`)}</td></tr>`).join('')}</table>` : '')
        + (a.missing.length ? `<h4>Missing or lost</h4><table>${a.missing.map((p) => `<tr><td><b>${esc(p.code)}</b> ${esc(name(S, p.item))}<br><small class="muted">${esc(where(p))}</small></td><td class="n">${btn('found', 'Found', `data-k="${esc(p.key)}"`)}</td></tr>`).join('')}</table>` : ''); },
    past() {
      const days = [...new Set(S.log.map((e) => dayOf(e.t)))].sort().reverse(); if (!days.length) return blank('Nothing has happened yet', 'Every movement and count is written here, with the time and who saved it.'); if (!days.includes(day)) day = days[0];
      const x = S.days[day] || {}, part = (t, k) => { const l = Object.keys(x[k] || {}); return l.length ? `<div class="box"><h3>${t}</h3><ul>${l.map((i) => '<li>' + esc(x[k][i] + ' ' + name(S, i)) + '</li>').join('')}</ul></div>` : ''; };
      return `<div class="bar"><label for="lg-day" style="margin:0">Day</label><select id="lg-day" style="width:auto">${days.map((d) => `<option value="${d}" ${d === day ? 'selected' : ''}>${esc(date(d))}</option>`).join('')}</select></div><div class="grid" style="margin-bottom:14px">${part('Used', 'used')}${part('Missing after a count', 'missing')}${part('Came in', 'came')}${part('Found', 'found')}${part('Thrown away or given away', 'gone')}${part('Lost', 'lost')}</div><table>${S.log.filter((e) => dayOf(e.t) === day).reverse().map((e) => { const w = tell(S, e, label, who); return `<tr><td style="white-space:nowrap">${esc(time(e.t))}</td><td class="${e.undone ? 'off' : ''}">${esc(w.text)}${w.items.length ? '<ul>' + w.items.map((i) => '<li>' + esc(i) + '</li>').join('') + '</ul>' : ''}${e.d.note ? '<small class="muted">Note: ' + esc(e.d.note) + '</small>' : ''}</td><td class="hide"><small class="muted">${esc(e.by)}</small></td><td class="n">${e.undone || e.kind === 'set' || e.kind === 'undo' ? '' : btn('undo', sureId === e.id ? 'Really undo?' : 'Undo', `data-k="${esc(e.id)}"`)}</td></tr>`; }).join('')}</table>`; },
    setup() {
      const W = alive(S, 'way'), I = alive(S, 'item'), K = alive(S, 'kit'), P = alive(S, 'piece'), some = Object.values(S.has.stock).some((n) => n), one = I.some((i) => i.one), step = (ok, t, b) => `<li style="margin:6px 0">${ok ? tag('Done', 'g') : tag('To do', 'a')} ${esc(t)} ${ok ? '' : b}</li>`;
      const list = (t, what, l, sub, add) => { const gone = Object.values(S[what]).filter((x) => x.off); return `<h4>${t}</h4><table>${l.map((x) => `<tr><td><b>${esc(x.name || x.code)}</b><br><small class="muted">${esc(sub(x))}</small></td><td class="n">${btn(what + 'edit', 'Change', `data-k="${esc(x.key)}"`)} ${btn('remove', sureId === x.key ? 'Really remove?' : 'Remove', `data-w="${what}" data-k="${esc(x.key)}"`)}</td></tr>`).join('')}${gone.map((x) => `<tr><td class="off">${esc(x.name || x.code)}</td><td class="n">${btn('again', 'Put back', `data-w="${what}" data-k="${esc(x.key)}"`)}</td></tr>`).join('')}</table><div class="bar" style="margin-top:8px">${add}</div>`; };
      return `<div class="say"><b>In this order</b><ol style="padding-left:20px">${step(W.length, 'Say how things can leave.', btn('usual', 'Add the four usual ones') + ' ' + btn('way', 'Make my own'))}${step(I.length, 'Make the items: gauze, gloves, thermometers…', btn('item', 'New item'))}${one ? step(P.length, 'Add each one that is tracked by itself.', btn('piece', 'Add one')) : ''}${step(K.length, 'Make the kits, each with its own list.', btn('kitnew', 'New kit'))}${step(some, 'Count everything into the stockpile.', btn('count', 'Count the stockpile', 'data-p="stock"'))}${K.length ? step(K.every((k) => !(k.list || []).length || !refill(S, k.key).some((x) => x.need)), 'Fill the kits from the stockpile: Kits, Top up.', btn('tab', 'Kits', 'data-t="kits"')) : ''}</ol><span class="muted">Never type a patient’s name here.</span></div>`
        + list('Ways things leave', 'way', W, (x) => AFTER[x.after], btn('way', 'New way') + (USUAL.every((u) => W.some((w) => w.name === u[0])) ? '' : btn('usual', 'Add the four usual ones'))) + list('Items', 'item', I, (x) => ((S.way[x.way] || {}).name || '') + (x.one ? ', tracked one by one' : '') + (x.low ? ', warn at ' + x.low : ''), btn('item', 'New item')) + list('Kits', 'kit', K, (x) => ((x.list || []).length || 'No') + ' items on its list', btn('kitnew', 'New kit')) + (P.length || one ? list('Tracked one by one', 'piece', P, (x) => name(S, x.item) + '. ' + where(x), btn('piece', 'Add one')) : ''); }
  };
  const blank = (t, x) => `<div class="say"><h4>${esc(t)}</h4><p>${esc(x)}</p>${btn('tab', 'Open Set up', 'data-t="setup"', 'dark')}</div>`;

  // ---------- Buttons ----------
  const A = {
    shut, tab: (b) => { if (F) shut(); tab = b.dataset.t; q = ''; draw(); $('lg').querySelector('.in').scrollTop = 0; }, close: () => hide(), same: () => { $('lg-f').querySelectorAll('[data-n]').forEach((i) => { i.value = i.placeholder; }); $('lg-f').querySelectorAll('[data-p]').forEach((i) => { i.checked = true; }); },
    kit: (b) => kitOpen(b.dataset.k), count: (b) => countForm(b.dataset.p, /^kit:/.test(b.dataset.p) && S.kit[b.dataset.p.slice(4)].where === 'BASE' ? () => { const k = b.dataset.p.slice(4); if (refill(S, k).some((x) => x.need)) { toast('Counted. Now top it up.'); topUp(k); } else toast('Counted. The kit is full.'); } : null), topup: (b) => topUp(b.dataset.k), send: (b) => sendForm(b.dataset.k),
    back: (b) => { const k = b.dataset.k; F = { id: uid() }; save([['go', { kit: k, to: 'BASE' }]], () => { F = null; toast(S.kit[k].name + ' is back. Count it now, or later in Kits.'); tab = 'kits'; draw(); countFirst(k); }); },
    put: (b) => moveForm({ title: 'Put in ' + S.kit[b.dataset.k].name, from: 'stock', to: 'kit:' + b.dataset.k, text: 'From the stockpile.' }), take: (b) => moveForm({ title: 'Take out of ' + S.kit[b.dataset.k].name, from: 'kit:' + b.dataset.k, want: 'stock' }), move: () => moveForm({ title: 'Move things', person: true }), out: () => moveForm({ title: 'Used, thrown away or lost', want: 'used' }),
    receive: () => moveForm({ title: 'New things came in', text: 'Bought or given. They go in the stockpile. For things tracked one by one, use Add one.', from: 'new', to: 'stock' }), bring: (b) => moveForm({ title: 'Back from ' + label(b.dataset.p), from: b.dataset.p, to: 'stock', text: 'Type what came back. After that, count what is left there: the rest was used.' }),
    way: () => wayForm(), wayedit: (b) => wayForm(b.dataset.k), item: () => itemForm(), itemedit: (b) => itemForm(b.dataset.k), kitnew: () => kitForm(), kitedit: (b) => kitForm(b.dataset.k), piece: () => pieceForm(), pieceedit: (b) => pieceForm(b.dataset.k), pieceopen: (b) => pieceOpen(b.dataset.k), piecestate: (b) => stateForm(b.dataset.k), pieceback: (b) => stateForm(b.dataset.k, true), cam: camera,
    snap: async () => { const v = $('f-pv').querySelector('video'); if (!v || !v.videoWidth) return; try { shown(await shrink(v, v.videoWidth, v.videoHeight)); } catch (e) { $('lg-e').textContent = e.message; } },
    give: (b) => { const p = S.piece[b.dataset.k]; moveForm({ title: 'Give out ' + p.code, from: 'stock', tick: [p.key], pick: [p.item], fill: {}, person: true, want: (openSpots()[0] && 'at:' + openSpots()[0].code) || undefined }); },
    found: (b) => { const p = S.piece[b.dataset.k]; F = null; save([['move', { from: p.place, to: 'stock', lines: [], pieces: [p.key] }]], () => toast(p.code + ' is in the stockpile again.')); }, piecelost: (b) => { const p = S.piece[b.dataset.k]; if (['missing', 'lost'].includes(p.place)) return ($('lg-e').textContent = 'It is already on the list of missing things.'); if (sureId !== p.key) { sureId = p.key; b.textContent = 'Really lost?'; return; } sureId = ''; save([['move', { from: p.place, to: 'lost', lines: [], pieces: [p.key] }]]); },
    usual: () => { const l = USUAL.filter((u) => !alive(S, 'way').some((w) => w.name.toLowerCase() === u[0].toLowerCase())); if (!l.length) return; F = null; save(l.map(([n, a]) => set('way', uid() + a, { name: n, after: a })), () => toast('Added. You can change or remove each one.')); },
    undo: (b) => { if (sureId !== b.dataset.k) { sureId = b.dataset.k; return draw(); } sureId = ''; F = null; save([['undo', { of: b.dataset.k }]], () => toast('Undone.')); draw(); },
    remove: (b) => { const { w, k } = b.dataset; if (sureId !== k) { sureId = k; return draw(); } sureId = ''; F = null; save([set(w, k, { off: true })], () => toast('Removed. You can put it back.')); draw(); }, again: (b) => { F = null; save([set(b.dataset.w, b.dataset.k, { off: false })], () => toast('It is back.')); }
  };
  const countFirst = (k) => { if (contents(S, 'kit:' + k).length) A.count({ dataset: { p: 'kit:' + k } }); };
  const click = (e) => { const b = e.target.closest('[data-a]'); if (!b || busy || b.disabled) return; if (!['undo', 'remove', 'piecelost'].includes(b.dataset.a)) sureId = ''; const f = A[b.dataset.a]; if (f) f(b); };
  function draw() {
    if (!root || !open) return; const names = { kits: 'Kits', stock: 'Stockpile', ones: 'One by one', away: 'Away', past: 'History', setup: 'Set up' }, a = away(S), n = a.kits.length + a.pieces.length, lo = low(S).length, box = root.querySelector('.in'), top = box ? box.scrollTop : 0, typing = document.activeElement && document.activeElement.id === 'lg-q';
    root.innerHTML = `<div class="top"><h2>Logistics</h2><div class="tabs">${Object.keys(names).map((t) => `<button data-a="tab" data-t="${t}" class="${t === tab ? 'on' : ''}">${names[t]}${t === 'away' && n ? ' (' + n + ')' : t === 'stock' && lo ? ' (' + lo + ' low)' : ''}</button>`).join('')}</div>${btn('close', 'Close')}</div><div class="in"><div class="wide">${loaded ? T[tab]() : '<div class="say">Loading…</div>'}</div></div>`;
    const s = $('lg-q'); if (s) { s.oninput = () => { q = s.value; const p = s.selectionStart; draw(); const z = $('lg-q'); z.focus(); z.setSelectionRange(p, p); }; if (typing && document.activeElement !== s) { s.focus(); s.setSelectionRange(q.length, q.length); } } const y = $('lg-day'); if (y) y.onchange = () => { day = y.value; draw(); }; root.querySelector('.in').scrollTop = top;
  }
  async function start() {
    if (!on) return; if (!online()) return toast('Logistics needs internet.'); open = true; if (!root) { const st = document.createElement('style'); st.id = 'lg-css'; st.textContent = CSS; document.head.append(st); root = document.createElement('div'); root.id = 'lg'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Logistics'); root.onclick = click; document.body.append(root); } sureId = ''; draw();
    try { await load(); if (!Object.keys(S.way).length && !Object.keys(S.item).length) { tab = 'setup'; draw(); } follow(); } catch (e) { hide(); toast(e.message || 'Logistics could not load. Check the internet.'); }
  }
  function hide() { open = false; clearInterval(timer); if (F) shut(); if (root) { root.remove(); root = null; } if ($('lg-css')) $('lg-css').remove(); }

  /** Under the box “Supplies” of the daily report: fills it from the counts of that day. The officer can still change it. */
  function report(d) {
    const t = $('rp-supplies'); if (!on || !t || $('lg-rep')) return; const b = document.createElement('button'); b.id = 'lg-rep'; b.type = 'button'; b.textContent = 'Fill in from Logistics'; b.style.marginTop = '5px'; t.after(b);
    b.onclick = async () => { b.disabled = true; try { if (!online()) throw new Error('No internet.'); await load(); D.repSay('supplies', summary(S, d)); D.renderRep(); } catch (e) { toast('Not filled in: ' + (e.message || 'no answer')); b.disabled = false; } };
  }
  return {
    /** Called after every refresh, and when someone else takes the laptop. Off = nothing of it is left on the screen or in memory. */
    show(yes) {
      if (yes && on && open) { const g = gone(); if (g !== goneWas && !busy) { goneWas = g; draw(); } }          // someone who has a kit or a thing timed out
      if (yes === on) return; on = yes;
      if (on) { if (!$('m-logi')) { const b = document.createElement('button'); b.id = 'm-logi'; b.textContent = 'Logistics…'; b.onclick = () => { $('menu').classList.add('hidden'); start(); }; $('m-rep').after(b); } }
      else { hide(); if ($('m-logi')) $('m-logi').remove(); if ($('lg-rep')) $('lg-rep').remove(); recs = []; S = workOut([]); file = ''; last = 0; loaded = false; q = ''; day = ''; tab = 'kits'; }
    }, open: start, report
  };
}
