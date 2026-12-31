/*
 * two.js: two people for the crucial buttons (decided 31 Dec 2026). Used on the Admin page only, never on the dashboard.
 * The first person stays signed in. The second one signs in with their own Google account on the same device, only to confirm.
 * This is not what keeps it safe: Firebase itself refuses these actions without the second person (firestore.rules, "Two people").
 * A new button that needs two people: add its name to ACTIONS here and to the list in firestore.rules, then call twoPeople() before the work.
 */
export const ACTIONS = {
  patients: 'Delete patient records or notes',
  ids: 'Finalize the IDs',
  restore: 'Restore a backup',
  real: 'Allow real patients',
  admin: 'Add or remove an Admin'
};
const el = (t, x, c) => { const n = document.createElement(t); if (c) n.className = c; if (x !== undefined) n.textContent = x; return n; };
let open = null;
/**
 * Asks the second person. B = lib/bridge.js, what = in plain words what will happen (it is written in the log; for 'admin' the email, for one patient the code).
 * tell = what the second person reads. work = done only after Firebase accepted the second person. Gives what work gives, or null when cancelled.
 */
export function twoPeople(B, action, what, tell, work) {
  if (!ACTIONS[action]) throw new Error('Unknown action'); if (open) open();
  return new Promise((ok, no) => {
    const back = el('div', undefined, 'over2'), box = el('div', undefined, 'box2'), st = el('div', '', 'st'), row = el('div', undefined, 'row'), yes = el('button', 'Second person: sign in with Google', 'main'), x = el('button', 'Cancel');
    back.id = 'two'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'A second person is needed'); st.id = 'twost'; st.setAttribute('role', 'status'); yes.id = 'twoyes'; x.id = 'twono';
    const words = el('div', tell, 'st warn'), list = el('ul'); words.id = 'twowhat';
    list.append(el('li', 'The second person is another Admin, or the main Incident Commander.'), el('li', 'They sign in here with their own Google account, only to confirm. You stay signed in.'), el('li', 'Both names and the time are kept in a log.'));
    row.append(yes, x); box.append(el('h2', 'A second person is needed'), el('p', ACTIONS[action] + '. You are ' + B.me() + '.'), words, list, row, st); back.append(box); document.body.append(back); yes.disabled = true;
    const say = (t, k) => { st.textContent = t; st.className = 'st' + (k ? ' ' + k : ''); }, done = () => { open = null; back.remove(); B.pairDone(action); };
    open = () => { done(); ok(null); }; x.onclick = open;
    say('Getting ready…'); B.pairStart(action, what).then(() => { say(''); yes.disabled = false; yes.focus(); }, (e) => say(B.why(e), 'bad'));
    yes.onclick = async () => {
      yes.disabled = true; say('Waiting for the Google window…');
      try { const who = await B.pairConfirm(action); say('Confirmed by ' + who + '. Working…', 'ok'); x.disabled = true; }
      catch (e) { yes.disabled = false; return say(B.why(e), 'bad'); }
      try { const r = await work((t) => say(t)); done(); ok(r === undefined ? true : r); } catch (e) { done(); no(e); }
    };
  });
}
