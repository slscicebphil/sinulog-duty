/**
 * auto-ready.js: what an Admin does with the button Do the final check, done by the app itself when the countdown is over (lib/countdown.js). Decided by Fritz, 2 Jan 2027.
 *  - When: from 6 PM on the day before the first duty day until midnight. Google's clock decides, not the clock of the device.
 *  - Where: on the first device of an Admin that has the scanner, the dashboard, the Admin page or the home page open then. The free plan has no computer of its own that could do it.
 *  - What: the same check as the button (finalCheck in lib/ready.js). It clears practice only: people, IDs, officers, filled in details, pins, Logistics and everything of a duty day stay.
 *    The locks of lib/practice.js and of firestore.rules hold here too. No backup file is saved: a file can't be saved without a press on an iPhone, and practice is not needed again.
 *  - Once: the result is kept in settings/main (ready.auto). The button stays, for when something has to be looked at.
 * To take it out: the lines with auto-ready in tools/practice.js, in index.html and in the website's js/wall.js.
 */
import { listDays, lockOn } from './practice.js';
const EVERY = 300000, CLAIM = 240000, mine = Math.random().toString(36).slice(2, 10);
/** Gives 'no' (not an Admin: never ask again), 'early', 'busy' (another device is doing it), or the result { at, by, n, bad, list, kept, first }. */
export async function autoReady(B) {
  const a = await B.access(); if (!a.manage) return 'no';
  const [settings, people] = await Promise.all([B.readSettings(), B.getPeople()]), first = listDays(people)[0] || ''; if (!people || !lockOn(people, Date.now())) return 'early';
  const year = people.dutyYear || '', R = settings.ready && String(settings.ready.year || '') === String(year) ? settings.ready : {}; if (R.auto && R.auto.first === first) return R.auto;
  if (R.claim && R.claim.dev !== mine && Date.now() - R.claim.at < CLAIM) return 'busy';
  const at = await B.serverTime(); if (!lockOn(people, at)) return 'early';                 // the clock of this device is wrong
  await B.saveSettings({ ready: { year, claim: { dev: mine, at: Date.now(), by: B.me() } } }); await new Promise((ok) => setTimeout(ok, 2500)); const again = (await B.readSettings()).ready || {}; if (!again.claim || again.claim.dev !== mine) return 'busy';
  const { finalCheck } = await import('./ready.js'), officers = await B.readOfficers(), r = await finalCheck(B, { people, settings, officers }, () => {}), t = Date.now(), by = B.me();
  const auto = { at: t, by, first, n: r.removed, bad: r.bad.length, list: r.bad.slice(0, 12), kept: r.kept };
  await B.saveSettings({ ready: Object.assign({ year, auto }, r.kept ? {} : { check: { at: t, by }, cleared: { at: t, by, n: r.removed } }, r.bad.length ? {} : { end: { at: t, by } }) }); return auto;
}
/** Waits for the moment on this device. getB gives lib/bridge.js, signed in. after = called with the result. */
export function watchReady(getB, after) {
  let next = 0, busy = false; const C = window.dutyCountdown;
  const look = async () => { if (busy || !C || !C.locked() || Date.now() < next || navigator.onLine === false) return; busy = true; next = Date.now() + EVERY;
    try { const B = await getB(); if (!B || !await B.signedIn()) return; const r = await autoReady(B); if (r === 'no') next = Infinity; else if (r === 'busy') next = Date.now() + 20000; else if (typeof r === 'object') { next = Infinity; C.set({ first: r.first, ready: r }); if (after) after(r); } } catch (e) { next = Date.now() + 60000; } finally { busy = false; } };
  setTimeout(look, 3000); setInterval(look, 20000); addEventListener('online', look);
}
