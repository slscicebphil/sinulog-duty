/*
 * history.js: "Seen before?" with earlier days and years, and private notes, on the patient page of the Base laptop. Loaded by patients/index.html
 * only when the dashboard opened it, never on a Scribe's phone. It fills in the places called MORE. The other half is lib/patients-history.js.
 *  - Earlier records are read only after an officer pressed Look now. They are in memory only, apart from today's records, and gone when the page closes.
 *  - Same name and same birthday = "Same name and birthday". Without a birthday: name, fitting age and same sex = "May be". A person always decides.
 *  - Use the details from last time (Fritz, 31 Dec 2026): only after Same person, only into empty places of today's record, only the lasting details (LAST), each with
 *    its day and time (data.from = { at, no }). Never "None" or "No known allergies", never the complaint, vitals or care. The earlier record is not changed.
 *  - The decision is saved like the other ones: an entry 'visit' (same person) or 'apart' (not the same) with today's record. Undo is an entry too.
 * TAKE OUT: see lib/patients-history.js.
 */
'use strict';
(() => {
  const YEAR = 365.25 * 86400000, H = { old: null, real: new Set(), n: 0, at: 0, db: null, hits: {}, noted: {}, marks: {}, may: null };
  /** Tags of a private note. Neutral words about care and safety, never about what someone is. */
  const TAGS = ['Comes back often', 'Comes to rest', 'Needs someone with them', 'Needs a calm place'];
  const EMPTY = /^(n[\s./]*a\.?|none|no name.*|not known|not given|unknown.*|unidentified.*|can.?.?t (give|say|tell|speak).*|wala|[-?.\s]*)$/i;
  const names = (l) => l.filter((x) => !EMPTY.test(String(x).trim())), bd = (l) => l.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x));

  // ---------- Who may be the same person ----------
  const who = (p) => ({ name: nobody(p) ? [] : names(real_(p.get('name'))), bd: bd(p.get('birthday')), age: p.get('age'), sex: p.get('sex').filter((s) => s !== 'Not known'), at: p.arrived });
  /** The age at that visit, from and to. From the birthday when it is known. */
  const ages = (w) => (w.bd.length ? w.bd.map((b) => { const a = (w.at - Date.parse(b + 'T00:00:00+08:00')) / YEAR; return [a, a]; }) : w.age.map(ageOf).filter(Boolean).map(([a, z]) => [a, a === z ? z + 0.99 : z]));
  /** '' = no match, 'may', or 'same' (same name and birthday). a and b: see who(). */
  function match(a, b) {
    let best = null; a.name.forEach((x) => b.name.forEach((y) => { const r = nameLike(x, y); if (r && r.score >= 0.8 && (!best || r.full)) best = r; })); if (!best) return '';
    const sexKnown = a.sex.length && b.sex.length, sexSame = sexKnown && a.sex.some((s) => b.sex.includes(s));
    if (a.bd.length && b.bd.length) return !a.bd.some((x) => b.bd.includes(x)) ? '' : best.full && (sexSame || !sexKnown) ? 'same' : 'may';
    const [o, n] = a.at <= b.at ? [a, b] : [b, a], gap = (n.at - o.at) / YEAR;
    return best.full && sexSame && ages(o).some((x) => ages(n).some((y) => x[0] + gap <= y[1] + 1 && y[0] <= x[1] + gap + 1)) ? 'may' : '';          // a year more or less: people round their age
  }
  const isReal = (p) => H.real.has(ymd(p.arrived));
  /** The people of earlier days who may be w, best first. Real patients are compared with real ones only. */
  function find(w, real, day, skip) {
    if (!H.db || !w.name.length) return []; const out = [];
    H.db.people.forEach((v) => { const l = v.filter((q) => H.oldPid.has(q.pid) && ymd(q.arrived) < day && isReal(q) === real); if (!l.length || (skip && skip(v))) return; const r = l.map((q) => match(w, who(q))); if (r.some(Boolean)) out.push({ visits: l, same: r.includes('same') }); });
    const same = out.filter((x) => x.same), rest = out.filter((x) => !x.same), one = same.length ? [{ visits: [].concat(...same.map((x) => x.visits)), same: true }] : [];          // the same name and birthday twice is asked once
    return one.concat(rest).sort((x, y) => y.same - x.same || y.visits[y.visits.length - 1].arrived - x.visits[x.visits.length - 1].arrived);
  }
  const mark = async (p) => { const n = who(p).name[0], b = bd(p.get('birthday'))[0]; if (!n || !b) return ''; const k = words(n).sort().join(' ') + '|' + b; if (!mark.was) mark.was = {};
    return mark.was[k] || (mark.was[k] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map((x) => x.toString(16).padStart(2, '0')).join('')); };
  MORE.fresh = async () => {
    H.hits = {}; H.db = null; const now = db, all = [...now.all];
    if (H.old) {
      const d = build(H.old.concat(entries), true); H.oldPid = H.oldPid || new Set(H.old.map((e) => e.pid));
      H.db = d; now.all.forEach((p) => { const me_ = d.out[d.find(p.pid)]; if (!me_) return; H.hits[p.pid] = find(who(p), isReal(p), ymd(p.arrived), (v) => v.includes(me_) || v.some((q) => me_.visits.some((m) => d.apartHas(q.pid, m.pid)))); }); all.push(...d.all);
    }
    const m = {}; for (const p of all) if (!m[p.pid]) m[p.pid] = await mark(p); H.marks = m;
  };

  // ---------- Private notes ----------
  /** Every way to find this person's notes: the codes of all their visits, and name + birthday. */
  const ways = (p) => { const l = new Set(), q = H.db && H.db.out[H.db.find(p.pid)]; [p].concat(p.visits || [], q ? q.visits : []).forEach((x) => { x.pids.forEach((i) => l.add(i)); if (H.marks[x.pid]) l.add(H.marks[x.pid]); });
    entries.forEach((e) => { if (e.kind === 'visit' && l.has(e.pid) && !gone().has(e.id)) l.add(e.data.other); }); return [...l]; };
  const keysOf = (p) => [...new Set(ways(p).map((w) => H.noted[w]).filter(Boolean))];
  const ask1 = (left = 3) => Host_.ask('note', { do: 'may' }).then((r) => { if (H.may !== r.may) { H.may = r.may; if (me && !sheet) draw(); } }).catch(() => { if (left > 0) setTimeout(() => ask1(left - 1), 2000); });          // asked again when the answer did not come
  MORE.context = (m) => { H.noted = m.noted && typeof m.noted === 'object' ? m.noted : {}; if (m.store === true) ask1(); };
  const noteLine = (p) => (!keysOf(p).length ? '' : '<div class="note" data-pnote><b>There is a private note.</b> ' + (H.may ? '<br><button class="ghost" data-act="hRead" data-p="' + p.pid + '">Read the private note</button>' : 'Ask an Admin or the Incident Commander.') + '</div>');

  // ---------- What shows on the page ----------
  const gone = () => new Set(entries.filter((e) => e.kind === 'undo').map((e) => e.data.entry));
  const visitLine = (q) => '<li style="margin-top:8px"><b>' + esc(full(q.arrived)) + '</b><br>' + esc(q.stations.map(stationName).join(' / ') + ', ' + q.no) + '<br>Complaint: ' + esc(q.get('complaint').join(' / ') || 'Not written') + '<br>How it ended: ' + esc(q.open || q.noTime ? 'Not written' : say('end', q.end)) + '</li>';
  const visitList = (l) => '<ul style="list-style:none;padding:0">' + l.slice().sort((a, b) => b.arrived - a.arrived).map(visitLine).join('') + '</ul>';
  const person = (q) => [q.text('name'), bd(q.get('birthday')).map((x) => 'Born ' + full(Date.parse(x + 'T12:00:00+08:00')).split(',')[0]).join(' or '), q.text('age') + ' at that visit', q.text('sex')].filter(Boolean).map((x) => esc(x)).join('<br>');
  const last = (l) => l.reduce((a, b) => (a.arrived > b.arrived ? a : b));
  const hitBox = (p, h) => { const q = last(h.visits), x = 'data-p="' + p.pid + '" data-o="' + h.visits.map((v) => v.pid).join(' ') + '"';
    return '<div class="note" data-hit><b>Seen before? ' + (h.same ? 'Same name and same birthday.' : 'This may be the same person.') + '</b><br>' + person(q) + visitList(h.visits) + (h.visits.some((v) => keysOf(v).some((k) => !keysOf(p).includes(k))) ? '<p style="margin-top:8px">There is a private note about this person.' + (H.may ? '' : ' Ask an Admin or the Incident Commander.') + '</p>' : '') +
      '<p style="margin-top:8px">Ask the patient. You decide.</p><div class="row"><button data-act="hSame" ' + x + '>Same person</button><button class="ghost" data-act="hNot" ' + x + '>Not the same</button></div></div>'; };
  MORE.has = (p, o) => (H.hits[p.pid] || []).some((h) => h.visits.some((q) => q.pid === o.pid));
  MORE.tags = (p) => ((H.hits[p.pid] || []).length ? tag('Seen on an earlier day?', 'amb') : '') + (keysOf(p).length ? tag('Private note', 'amb') : '');
  MORE.top = (p) => noteLine(p) + lastBox(p) + (H.hits[p.pid] || []).slice(0, 5).map((h) => hitBox(p, h)).join('');
  MORE.box = (p, box) => {
    const off = gone(), q = H.db && H.db.out[H.db.find(p.pid)], early = q ? q.visits.filter((v) => v !== q && !db.out[v.pid]) : [], links = entries.filter((e) => e.kind === 'visit' && !off.has(e.id) && p.pids.includes(e.pid) && !db.out[db.find(e.data.other)]);
    const nots = q ? entries.filter((e) => e.kind === 'apart' && !off.has(e.id) && p.pids.includes(e.pid) && H.oldPid.has(e.data.other) && !db.out[db.find(e.data.other)] && H.db.out[H.db.find(e.data.other)]) : [], nh = (H.hits[p.pid] || []).length, undo = (e) => { const o = q && H.db.out[H.db.find(e.data.other)]; return '<button class="ghost" style="margin-top:6px" data-act="hUndo" data-e="' + e.id + '">Undo' + (o ? ': ' + esc(o.no + ', ' + full(o.arrived).split(',')[0]) : '') + '</button>'; };
    const body = (early.length ? '<p>The same person came before:</p>' + visitList(early) + links.map(undo).join(' ') : links.length ? '<p>This person came on an earlier day too. Press the button to see it.</p>' : '') +
      nots.map((e) => { const o = H.db.out[H.db.find(e.data.other)]; return '<p style="margin-top:10px">Not the same person as ' + esc(o.no + ', ' + full(o.arrived)) + '</p>' + undo(e); }).join('') +
      (H.old ? '<p class="hint" style="margin-top:8px">' + (nh ? 'Decide at the top of this record.' : early.length ? 'Nobody else looks the same.' : !who(p).name.length ? 'This patient has no name yet, so nobody can be compared.' : 'Nobody from an earlier day looks the same.') + ' Looked at ' + clock(H.at) + '.</p>' : '<p class="hint" style="margin-top:8px">Looks for the same name and birthday in earlier days and years. A person decides.</p>') +
      '<button class="ghost" style="margin-top:8px;min-height:46px" data-act="hLook">' + (H.old ? 'Look again' : 'Look in earlier days and years') + '</button>';
    return box('Seen before?', '', '', body) + (H.may ? box('Private notes', '', '', '<p class="hint">Only Admins and the main Incident Commander can read them.</p><button class="ghost" style="margin-top:8px;min-height:46px" data-act="hWrite" data-p="' + p.pid + '">Write a private note</button>') : '');
  };
  /** While a new patient is typed. Nothing is decided here: the record asks after saving. */
  MORE.form = (v) => {
    const day = v.cday || ymd(Date.now()), w = { name: names(real_([v.name || ''])), bd: bd([v.birthday || '']), age: [readAge(v)].filter(Boolean), sex: [v.sex].filter((s) => s && s !== 'Not known'), at: Date.parse(day + 'T12:00:00+08:00') }, h = find(w, H.real.has(day), day)[0]; if (!h) return '';
    return '<div class="note" data-hit><b>Seen before? ' + (h.same ? 'Same name and same birthday.' : 'This may be the same person.') + '</b>' + visitList(h.visits.slice(-2)) + '<p style="margin-top:8px">Save this patient first. Then the record asks if it is the same person.</p></div>';
  };

  // ---------- Use the details from last time ----------
  /** What lasts from one visit to the next. Not age, sex and name (the match itself), not pregnant (it changes). */
  const LAST = ['birthday', 'address', 'mobile', 'allergies', 'meds', 'history', 'contact', 'phone'], NONE = /^(no|none|nothing|nil|n\/?a|not known|unknown|wala)\b/i;
  const early_ = (p) => { const q = H.db && H.db.out[H.db.find(p.pid)]; return q ? q.visits.filter((v) => v !== q && !db.out[v.pid]).sort((a, b) => b.arrived - a.arrived) : []; };
  const said = (v, f) => v.get(f).filter((x) => { const l = String(x).split('\n').map((y) => y.trim()).filter(Boolean); return l.length && !l.some((y) => NONE.test(y) || EMPTY.test(y)); });
  /** [{ f, v, from }], the newest visit that has it. */
  const lastTime = (p) => { const l = early_(p); return LAST.filter((f) => SET.fields.some((x) => x.id === f && on(x)) && !p.get(f).length).flatMap((f) => { const q = l.find((v) => said(v, f).length); if (!q) return []; const v = said(q, f); return [{ f, v: fld(f).type === 'lines' ? [...new Map(v.join('\n').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => [norm(x), x])).values()].join('\n') : v[0], from: q }]; }); };
  /** Allergies of an earlier visit that today's record doesn't have: always said, also when nothing was brought over. */
  const algs = (p) => early_(p).filter((q) => said(q, 'allergies').length).map((q) => ({ q, l: said(q, 'allergies').join('\n').split('\n').map((x) => x.trim()).filter((x) => x && !p.get('allergies').join('\n').split('\n').some((y) => norm(y) === norm(x))) })).filter((x) => x.l.length);
  const unasked = (p) => entries.filter((e) => e.kind === 'set' && e.data.from && p.pids.includes(e.pid) && Object.keys(e.data.fields).some((f) => (p.fields[f] || []).some((i) => i.e.id === e.id)) && !entries.some((c) => c.kind === 'confirm' && c.data.of === e.id));
  const lastBox = (p) => {
    const l = lastTime(p), a = algs(p), u = unasked(p), x = 'data-p="' + p.pid + '"';
    return a.map((y) => '<div class="note red" data-alg><b>Allergies written on ' + esc(full(y.q.arrived)) + ':</b> ' + bullets(y.l.join('\n')) + '<div>Not in today’s record. Ask the patient.</div></div>').join('') +
      (u.length ? '<div class="note" data-ask><b>Some details are from an earlier visit.</b> Ask the patient if they are still right. Wrong? Press Edit and correct it.<br><button class="ghost" data-act="hAsked" ' + x + '>Asked: all still right</button></div>' : '') +
      (l.length ? '<div class="note" data-last><b>This person came before.</b> These details can be used again: ' + esc(l.map((y) => fld(y.f).label.toLowerCase()).join(', ')) + '.<br><button class="ghost" data-act="hLast" ' + x + '>Use the details from last time</button></div>' : '');
  };
  MORE.hand = (p) => algs(p).map((y) => 'Allergies written on ' + full(y.q.arrived) + ', not in today’s record: ' + y.l.join(', '));

  // ---------- Buttons ----------
  const why = (e) => (e.code ? esc(e.message) : '<b>No signal.</b> Try again.'), nice = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
  const byPid = (b) => db.out[db.find(b.dataset.p)];
  Object.assign(ACT, {
    hLook: async () => {
      let r; try { r = await Host_.ask('history', {}); } catch (e) { return blocked(e.code ? e.message : 'There is no signal, so this could not be opened. Nothing was changed. Try again when it is back.'); }
      if (!r.n) { H.old = []; H.oldPid = null; H.at = Date.now(); await refresh(); draw(); return toast('There are no records of earlier days yet.'); }
      openSheet({ title: 'Look in earlier days and years?', label: 'Look now', body: '<p><b>' + nice(r.n) + (r.n === 1 ? ' record' : ' records') + '</b> of earlier days will be read.</p><p style="margin-top:8px">The free plan allows 50,000 reads each day for the whole app. This uses ' + nice(r.n) + ' of them.</p><p style="margin-top:8px">They stay on this screen until the dashboard is closed. Nothing is kept on this laptop.</p>',
        save: async () => { try { const a = await Host_.ask('history', { go: true }); H.old = a.entries.filter(goodEntry); H.oldPid = null; H.real = new Set(a.real); H.n = a.n; H.at = Date.now(); } catch (e) { say_(why(e)); return; } await refresh(); closeSheet(); draw(); const p = cur(), n = p ? (H.hits[p.pid] || []).length : 0; toast(n ? 'Someone looks the same. Please decide.' : 'Nobody new looks the same.'); if (n) $('right').scrollIntoView({ block: 'start' }); } });
    },
    hSame: (b) => commit(b.dataset.o.split(' ').map((o) => entry('visit', b.dataset.p, { other: o })), 'Saved: the same person'),
    hNot: (b) => commit(b.dataset.o.split(' ').map((o) => entry('apart', b.dataset.p, { other: o })), 'Saved: not the same person'),
    hLast: (b) => {
      const p = byPid(b), l = lastTime(p); if (!l.length) return draw();
      openSheet({ title: 'Use the details from last time?', label: 'Use the ticked ones', wide: true, body: '<p>Only what is empty today is filled in. Each one stays marked with the date it is from.</p>' + l.map((y) => '<label class="ck" style="align-items:flex-start"><input type="checkbox" name="hl" value="' + y.f + '" checked><span><b>' + esc(fld(y.f).label) + '</b><br>' + bullets(say(y.f, y.v)) + '<span class="hint" style="display:block">From ' + esc(full(y.from.arrived)) + '</span></span></label>').join('') + '<p class="hint" style="margin-top:8px">“None” and “No known allergies” are never brought over: ask again. The complaint, vitals and care always start new.</p>',
        save: async (v) => {
          const want = (v.hl || '').split('\n').filter(Boolean), now = byPid(b), by = new Map(); if (!want.length) return say_('Tick at least one, or press Cancel.');
          lastTime(now).filter((y) => want.includes(y.f)).forEach((y) => { const k = y.from.pid; if (!by.has(k)) by.set(k, { q: y.from, fields: {}, over: {} }); by.get(k).fields[y.f] = y.v; by.get(k).over[y.f] = []; });
          const list = [...by.values()].map((g, i) => entry('set', now.pid, { fields: g.fields, over: g.over, from: { at: g.q.arrived, no: g.q.no, pid: g.q.pid } }, 0, sheet.id + (i ? '-' + i : ''))); if (list.length && await commit(list, 'Saved. Now ask the patient if it is still right.')) closeSheet();
        } });
    },
    hAsked: (b) => { const p = byPid(b); commit(unasked(p).map((e) => entry('confirm', p.pid, { of: e.id })), 'Saved'); },
    hUndo: (b) => { const e = entries.find((x) => x.id === b.dataset.e); if (e) { const c = e.kind === 'visit' ? entries.filter((x) => x.kind === 'set' && x.pid === e.pid && x.data.from && x.data.from.pid === e.data.other && !gone().has(x.id)) : []; ask('Undo this decision?', 'The app will ask again if it is the same person.' + (c.length ? ' The details that were used from that visit are taken out too.' : ''), 'Undo it', () => commit([e].concat(c).map((x) => entry('undo', e.pid, { entry: x.id })), 'Undone')); } },
    hRead: async (b) => {
      const p = byPid(b); let r; try { r = await Host_.ask('note', { do: 'read', keys: keysOf(p) }); } catch (e) { if (e.code === 'NOTE_NO') { H.may = false; draw(); } return blocked(e.code ? e.message : 'There is no signal, so this could not be opened. Nothing was changed. Try again when it is back.'); }
      openSheet({ title: 'Private notes, ' + esc(p.no), wide: true, body: '<p class="hint">Only Admins and the main Incident Commander can read this. Close it before you leave the laptop.</p>' + r.notes.map((n) => '<div class="box" data-n><p style="white-space:pre-line">' + esc(n.text) + '</p>' + (n.tags.length ? '<ul style="margin:8px 0 0;padding-left:20px">' + n.tags.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') + '<p class="hint" style="margin-top:8px">' + esc(n.by) + '<br>' + esc(full(n.at)) + '</p></div>').join('') + (r.notes.length ? '' : '<p>No note is left.</p>'), foot: '<button type="button" data-act="hWrite" data-p="' + p.pid + '">Write another note</button>' });
    },
    hWrite: (b) => {
      const p = byPid(b); closeSheet(true);
      openSheet({ title: 'Private note, ' + esc(p.no), wide: true, label: 'Save the note', body: '<p>For care and safety when this person comes back. Write what was seen or said, and what helps. Not what you think of the person.</p><p class="hint" style="margin-top:6px">A note never changes how we care for them. Only Admins and the main Incident Commander can read it. It can’t be changed later, and it is kept for 5 years.</p>' +
        '<label for="hnt">The note <span class="need">needed</span></label><textarea id="hnt" name="hnt" maxlength="1000" style="min-height:130px"></textarea><div class="lab">Tags <span class="hint">optional</span></div>' + TAGS.map((t) => '<label class="ck" style="min-height:46px;align-items:center"><input type="checkbox" name="htag" value="' + esc(t) + '"><span>' + esc(t) + '</span></label>').join(''),
        save: async (v) => {
          const t = (v.hnt || '').trim(); if (t.length < 3) return say_('Write the note first.'); const l = ways(p), key = keysOf(p)[0] || p.pid;
          try { const r = await Host_.ask('note', { do: 'add', id: sheet.id, pid: p.pid, key, ids: p.pids.concat(H.marks[p.pid] || []), text: t, tags: (v.htag || '').split('\n').filter(Boolean) }); H.noted = Object.assign({}, H.noted, Object.fromEntries(p.pids.concat(H.marks[p.pid] || []).filter((i) => l.includes(i) && !H.noted[i]).map((i) => [i, r.key]))); }
          catch (e) { if (e.code === 'NOTE_NO') H.may = false; return say_('<b>NOT SAVED.</b> ' + why(e)); }
          closeSheet(); draw(); toast('The private note is saved.');
        } });
    }
  });
  if (Host_.on) { ask1(); refresh().then(() => { if (me) draw(); }); }
})();
