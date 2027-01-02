/*
 * two.js: two people for the crucial buttons (decided 31 Dec 2026). Used on the Admin page only, never on the dashboard.
 * The first person stays signed in. The second one signs in with their own Google account on the same device, only to confirm.
 * For the final IDs, real patients and Admins (FAR), the second person may also confirm on their own phone, anywhere: page confirm.html. Both then have a day.
 * This is not what keeps it safe: Firebase itself refuses these actions without the second person (firestore.rules, "Two people").
 * A new button that needs two people: add its name to ACTIONS here and to the list in firestore.rules, then call twoPeople() before the work.
 */
export const ACTIONS = {
  patients: 'Delete patient records or notes',
  ids: 'Finalize the IDs',
  restore: 'Restore a backup',
  logistics: 'Empty Logistics',
  real: 'Allow real patients',
  admin: 'Add or remove an Admin',
  key: 'Give or take a master key'
};
/**
 * Does what was confirmed from far, on the phone of either of the two. Not the final IDs: their list is only on the device of the one who asked.
 * p = from B.pairGet. Gives true when it is done.
 */
export async function runFar(B, action, p) {
  if (action === 'real') { const a = p.what.match(/^Approved by (.*), (\d{4}-\d\d-\d\d)$/); if (!a) return false; await B.saveSettings({ patients: { real: true, approvedBy: a[1], approvedOn: a[2] } }); }
  else if (action === 'admin') { // One line for each email, in the same order (index.html, changes()).
    const mails = p.what.split(','), lines = p.tell.split('\n'); if (mails.length !== lines.length || !mails.every((m, i) => lines[i].includes('(' + m + ')'))) return false;
    for (let i = 0; i < mails.length; i++) { const email = mails[i], t = lines[i]; if (/^Remove /.test(t)) await B.removeOfficer(email); else if (/^Take away all access /.test(t)) await B.saveOfficers([{ email, active: false, manage: false, approve: false, give: false }]); else { const make = /^Make /.test(t); await B.saveOfficers([Object.assign({ email, manage: make }, make ? { active: true } : {})]); } } }
  else if (action === 'key') { const [slot, email] = p.what.split(' '), o = email === 'none' ? null : (await B.readOfficers()).find((x) => x.email === email); if (o === undefined) return false; await B.setKey(slot, o); }
  else return false;
  await B.pairDone(action); return true;
}
/** These may also be confirmed on another phone. Never the ones that delete or put back records. */
export const FAR = ['real', 'ids', 'admin', 'key'];
/** With a master key these need no second person. Deleting patient records always does, and so does a key that is not your own. */
export const KEYED = ['ids', 'restore', 'logistics', 'real', 'admin'];
const el = (t, x, c) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
let open = null;
/**
 * Asks the second person. B = lib/bridge.js, what = in plain words what will happen (it is written in the log; for 'admin' the email, for one patient the code).
 * tell = what the second person reads. work = done only after Firebase accepted the second person. Gives what work gives, or null when cancelled,
 * or { later: true } when somebody on another phone was asked (only with keep: what this page must remember until then, may do nothing).
 */
export async function twoPeople(B, action, what, tell, work, keep) {
  if (!ACTIONS[action]) throw new Error('Unknown action'); if (open) open();
  if (KEYED.includes(action) && B.hasKey && await B.hasKey()) return withKey(B, action, what, tell, work);
  return new Promise((ok, no) => {
    const back = el('div', undefined, 'over2'), box = el('div', undefined, 'box2'), st = el('div', '', 'st'), row = el('div', undefined, 'row'), yes = el('button', 'Second person: sign in with Google', 'main'), x = el('button', 'Cancel'), away = el('button', 'Ask someone on another phone');
    let begun = false; back.id = 'two'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'A second person is needed'); st.id = 'twost'; st.setAttribute('role', 'status'); yes.id = 'twoyes'; x.id = 'twono'; away.id = 'twofar'; const can = !!keep && FAR.includes(action);
    const words = el('div', tell, 'st warn'), list = el('ul'); words.id = 'twowhat';
    list.append(el('li', 'The second person is another Admin, or the main Incident Commander.'), el('li', 'They sign in here with their own Google account, only to confirm. You stay signed in.'), el('li', 'Both names and the time are kept in a log.'));
    row.append(yes, ...(can ? [away] : []), x); if (can) list.append(el('li', 'Nobody beside you? Ask someone on another phone. They have a day to answer, and you finish it here after that.')); box.append(el('h2', 'A second person is needed'), el('p', ACTIONS[action] + '. You are ' + B.me() + '.'), words, list, row, st); back.append(box); document.body.append(back); yes.disabled = away.disabled = true;
    const say = (t, k) => { st.textContent = t; st.className = 'st' + (k ? ' ' + k : ''); }, done = () => { open = null; back.remove(); if (begun) B.pairDone(action); };
    open = () => { done(); ok(null); }; x.onclick = open;
    const begin = () => { begun = true; say('Getting ready…'); return B.pairStart(action, what, false, action === 'patients' ? '' : tell).then(() => { say(''); yes.disabled = away.disabled = false; yes.focus(); }, (e) => say(B.why(e), 'bad')); };
    away.onclick = async () => { yes.disabled = away.disabled = true; say('Saving…'); try { keep(); await B.pairStart(action, what, true, tell); open = null; back.remove(); ok({ later: true }); } catch (e) { yes.disabled = away.disabled = false; say(B.why(e), 'bad'); } };
    // Somebody else is waiting for an answer from far: starting here would end it, so that is asked first.
    (can ? B.pairGet(action).catch(() => null) : Promise.resolve(null)).then((p) => { if (!open) return; if (!p || p.no || (p.mine && p.what === what)) return begin();
      const over = el('button', 'Start mine instead'); over.id = 'twoover'; row.prepend(over); say(p.mine ? 'You have asked for this already: ' + p.tell + (p.second ? ' ' + p.second + ' confirmed it, but it is not finished.' : '') + ' Only one of a kind can wait. If you start this one, the other one ends.' : p.by + ' has asked for this already' + (p.second ? ', and ' + p.second + ' confirmed it' : '') + '. If you start yours, theirs ends.', 'warn'); over.onclick = () => { over.remove(); begin(); }; });
    yes.onclick = async () => {
      yes.disabled = away.disabled = true; say('Waiting for the Google window…');
      try { const who = await B.pairConfirm(action); say('Confirmed by ' + who + '. Working…', 'ok'); x.disabled = true; }
      catch (e) { yes.disabled = away.disabled = false; return say(B.why(e), 'bad'); }
      try { const r = await work((t) => say(t)); done(); ok(r === undefined ? true : r); } catch (e) { done(); no(e); }
    };
  });
}

/** The holder of a master key: one question, no second person. Changes to Admins were shown in a list just before, so they go on at once. */
function withKey(B, action, what, tell, work) {
  const go = async (say) => { await B.pairKey(action, what, action === 'patients' ? '' : tell); try { const r = await work(say); return r === undefined ? true : r; } finally { B.pairDone(action); } }; if (action === 'admin') return go(() => {});
  return new Promise((ok, no) => {
    const back = el('div', undefined, 'over2'), box = el('div', undefined, 'box2'), st = el('div', '', 'st'), row = el('div', undefined, 'row'), yes = el('button', 'Yes, do it', 'main'), x = el('button', 'Cancel'), w = el('div', tell, 'st warn'); back.id = 'two'; yes.id = 'keyyes'; x.id = 'keyno'; w.id = 'twowhat'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Master key'); st.setAttribute('role', 'status');
    row.append(yes, x); box.append(el('h2', ACTIONS[action] + '?'), w, el('p', 'You hold a master key, so no second person is asked. Your name and the time are kept in the log.'), row, st); back.append(box); document.body.append(back); yes.focus(); const end = () => { open = null; back.remove(); }; open = x.onclick = () => { end(); ok(null); };
    yes.onclick = async () => { yes.disabled = x.disabled = true; const say = (t) => { st.textContent = t; }; say('Working…'); try { const r = await go(say); end(); ok(r); } catch (e) { end(); no(e); } };
  });
}

const at = (t) => new Date(t + 28800000).toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
/**
 * Shown in place of the form while someone on another phone is asked. p = from B.pairGet, mine. work(tell) = the work itself, forget() = this page may forget what it kept,
 * redraw(text, kind) = draw the part again. finish = the words on the button. work is null when this device doesn't have what is needed to finish.
 */
export function farCard(B, action, p, { work, forget, redraw, finish }) {
  const box = el('div', undefined, 'box'), st = el('div', '', 'st'), row = el('div', undefined, 'row'), say = (t, k) => { st.textContent = t; st.className = 'st' + (k ? ' ' + k : ''); }, b = (t, id, c) => { const x = el('button', t, c); x.id = id; row.append(x); return x; };
  box.id = 'farcard'; st.id = 'farst'; st.setAttribute('role', 'status');
  const link = new URL('confirm.html', location.href).href, ask = 'Please confirm this for Sinulog Duty: ' + p.tell + ' Open it in Chrome or Safari and sign in with your own Google account: ' + link;
  const lock = (v) => box.querySelectorAll('button').forEach((x) => { x.disabled = v; }), run = (x, fn) => { x.onclick = async () => { lock(true); try { await fn(); } catch (e) { say(B.why(e), 'bad'); } finally { lock(false); } }; };
  if (p.second) {
    box.append(el('b', 'Confirmed by ' + p.second), el('p', p.tell), el('p', 'Confirmed ' + at(p.secondAt) + '. Finish it before ' + at(p.secondAt + 86400000) + '.', 'muted'));
    if (work) run(b(finish, 'farfin', 'main'), async () => { say('Working…'); await work((t) => say(t)); forget(); await B.pairDone(action); }); else box.append(el('p', 'This device doesn’t have the list. Finish it on the device where you asked, or take it back and begin again.', 'st warn'));
  } else if (p.no) box.append(el('b', p.no + ' said no'), el('p', p.tell));
  else {
    box.append(el('b', 'Waiting for the second person'), el('p', p.tell), el('p', 'Send them this link. It shows everything that waits for a second person. They confirm on their own phone before ' + at(p.at + 86400000) + '. It must be another Admin, or the main Incident Commander. ' + (action === 'ids' ? 'Then come back here and finish it.' : 'It happens as soon as they confirm. You can close this page.')), el('p', link, 'muted'));
    if (navigator.share) run(b('Send the link', 'farshare', 'main'), () => navigator.share({ text: ask }).catch(() => {}));
    run(b('Copy the message', 'farcopy', navigator.share ? '' : 'main'), async () => { try { await navigator.clipboard.writeText(ask); say('Copied. Paste it in Messenger.', 'ok'); } catch (e) { say(ask); } });
    run(b('Check again', 'faragain'), async () => { say('Looking…'); const q = await B.pairGet(action); if (q && q.mine && (q.second || q.no)) return redraw(''); say('No answer yet.'); });
  }
  run(b(p.no ? 'Close' : 'Take it back', 'farback'), async () => { forget(); await B.pairStart(action, ''); await redraw(p.no ? '' : 'Taken back. Nothing was changed.'); });
  box.append(row, st); return box;
}
