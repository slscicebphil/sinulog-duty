// One site, one sign-in (asked for by the maintainer, 29 December 2026).
//  - A Home button on the scanner and the dashboard. It opens the team page of the group's site. Nothing on the device is touched: scans that wait stay.
//  - Someone who is signed in but not approved is told so, with no second sign-in button. Another account is chosen on the site's Account page.
//  - While the page finds out who is signed in, it says One moment, in place of a sign-in button that would go away again.
// To take it out: delete this file and its two calls in tools/build.js, then build.
const TEAM = '/team/', ACCOUNT = '/account/';
const ICON = '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8M5 9.500V21h14V9.500M10 21v-6h4v6"/></svg>';
const link = (extra) => `<a id="btn-home" class="homebtn${extra || ''}" href="${TEAM}" aria-label="Home: all apps of the team">${ICON}<span>Home</span></a>`;
const CSS = `  .homebtn { display:inline-flex; align-items:center; gap:6px; min-height:40px; padding:6px 10px; border:1px solid rgba(255,255,255,.45); border-radius:10px; color:#fff; text-decoration:none; font-weight:600; font-size:14px; white-space:nowrap; }
  @media (min-width:700px) and (max-width:1600px) { .homebtn span { display:none; } }
  .homebtn:focus-visible { outline:3px solid #f78c1e; outline-offset:2px; }
  .noacc { display:flex; flex-direction:column; gap:12px; align-items:center; }
</style>
</head>`;
const CODE = (where, again, go) => `/** The Home button. With no internet, and when the team page was never opened on this device, it stays here and says so. */
$('btn-home').addEventListener('click', async (e) => {
  if (navigator.onLine) return;
  e.preventDefault(); let kept = false; try { kept = !!(await caches.match('${TEAM}')); } catch (x) { /* no offline files */ }
  if (kept) location.href = '${TEAM}'; else toast('No internet. The home page opens when you are connected again.');
});
/** Signed in, but not approved: no sign-in button here. A maintainer adds the account, or the person chooses another one on the Account page. */
async function noAccess() {
  let mail = ''; try { mail = (await bridge()).me(); } catch (e) { /* no internet */ }
  if (session) return;
  $('gate-title').textContent = 'You don\\'t have access';
  $('gate-text').textContent = (mail ? mail + ' is signed in on this ${where}, but it' : 'This account') + ' is not on the list of approved officers. Ask a maintainer to add it.';
  $('gbtn').innerHTML = '<div class="noacc"><button class="dark" id="na-again" style="min-height:46px;padding:10px 18px">Check again</button><a href="${ACCOUNT}">Wrong Google Account? Open your account</a></div>';
  $('na-again').onclick = async () => { try { if (!(await bridge()).me()) { showGate('Sign in', 'Officers only. Sign in once with internet.'); return; } } catch (e) { toast('No internet. Try again.'); return; } $('na-again').disabled = true; $('na-again').textContent = 'Checking…'; ${again} ${go} };
}
/** The first time the page asks for a sign-in, it waits a moment: the person may be signed in already (module One sign-in goes on from there). */
let firstAsk = true;
async function waitFirst(target) {
  if (!firstAsk || (typeof over !== 'undefined' && over)) return true;               // a pass that ended: an officer signs in here
  firstAsk = false;
  target.innerHTML = '<p class="hint muted">One moment…</p>';
  let u = null; try { const b = await bridge(); u = await Promise.race([b.signedIn(), new Promise((ok) => setTimeout(ok, 4000))]); } catch (e) { /* the button says it */ }
  if (u) await new Promise((ok) => setTimeout(ok, 6000));
  return !session && target.isConnected && !document.getElementById('na-again');
}
`;
const AGAIN = "session = { token: 'firebase', exp: Date.now() + 60 * 86400000 }; store.set('session', session); auth = { email: (await bridge()).me() }; store.set('auth', auth);";
const both = (t, swap, where, go) => {
  t = swap(t, '</style>\n</head>', CSS);
  t = swap(t, 'async function showSignInButton(target) {\n', CODE(where, AGAIN, go) + 'async function showSignInButton(target) {\n  if (target.id === \'gbtn\' && !(await waitFirst(target))) return;\n');
  return t;
};
exports.scanner = (t, swap) => {
  t = both(t, swap, 'phone', 'syncNow(true);');
  t = swap(t, '  <span class="hint" id="who" style="color:#cbd5e1"></span>\n', '  <span class="hint" id="who" style="color:#cbd5e1"></span>\n  ' + link() + '\n');
  // removed with nothing waiting: the dead end above. With scans waiting, the words about them stay.
  t = swap(t, "they are sent.'; }\n}", "they are sent.'; }\n  if (reason === 'removed' && !kept) noAccess();\n}");
  return t;
};
exports.dashboard = (t, swap) => {
  t = both(t, swap, 'laptop', 'refresh(true, true);');
  t = swap(t, '<header>\n', '<header>\n  ' + link(' tvhide') + '\n');
  t = swap(t, "they are sent.'; }\n}", "they are sent.'; }\n  if (reason === 'removed' && !kept) noAccess();\n}");
  return t;
};
