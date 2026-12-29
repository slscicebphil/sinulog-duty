// Module 02: One sign-in. Signed in on one page = signed in on all of them, on this device.
export async function start(m) {
  m.wrap('wipe', (go, a) => { if (a[0] !== 'removed') m.B.signOut().catch(() => {}); return go(); });         // Erase also signs out, so nobody is signed in again by itself. Not when access is missing: then the page says whose account it is
  if (session || document.getElementById('app').classList.contains('hidden') === false) return;
  const u = await m.B.signedIn(); if (!u || session) return;
  session = { token: 'firebase', exp: Date.now() + 60 * 86400000 }; store.set('session', session); auth = { email: u.email }; store.set('auth', auth);
  if (m.page === 'scanner') syncNow(true); else refresh(true, true);
}
