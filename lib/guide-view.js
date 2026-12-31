/*
 * guide-view.js: the button "How this works" in Patients and in Logistics. It shows the guide of the tab that is open, and with one press everything.
 * The words are NOT here: patients/guide.js and logistics/guide.js. Change those files to correct a text; their first comment says how.
 * It draws in its own box on top of the page, so it changes nothing of the page, and it saves nothing and reads nothing from Firebase.
 * TAKE OUT: delete this file, patients/guide.js, logistics/guide.js and tools/guides.js, the line with guides.js in tools/build.js, and the lines with "guide" in logistics/logistics.js. Build again.
 */
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), t = (s) => esc(s).replace(/\*([^*]+)\*/g, '<b>$1</b>');          // *Save* = the name of a button
const CSS = `
:host{all:initial}*{box-sizing:border-box}
dialog{color-scheme:light;font:17px/1.5 Roboto,system-ui,-apple-system,"Segoe UI",sans-serif;color:#0A2A54;background:#fff;border:0;padding:0;width:760px;max-width:calc(100vw - 32px);height:calc(100dvh - 48px);max-height:none;border-radius:14px;overflow:hidden;overflow-wrap:anywhere}
dialog::backdrop{background:rgba(10,20,45,.6)}
.f{display:flex;flex-direction:column;height:100%}
.top{display:flex;align-items:center;gap:10px;background:#0A2A54;color:#fff;padding:9px 16px}.top h1{flex:1;margin:0;font-size:19px;line-height:1.25}
.in{flex:1;overflow:auto;padding:16px 20px 28px;-webkit-overflow-scrolling:touch}
button{font:inherit;font-weight:600;min-height:46px;padding:8px 18px;border-radius:9px;border:1px solid #0B57A4;background:#fff;color:#0B57A4;cursor:pointer}.top button{border-color:#fff;color:#0A2A54}
button:focus-visible,summary:focus-visible{outline:3px solid #F78C1E;outline-offset:2px}h1:focus,h2:focus{outline:none}
h2{font-size:23px;line-height:1.25;margin:4px 0}h3{font-size:16px;margin:24px 0 8px;color:#3F5470}p{margin:6px 0}
.part{border-top:3px solid #0A2A54;margin-top:34px;padding-top:12px}.part:first-of-type{border-top:0;margin-top:0;padding-top:0}
details{border:1px solid #C3D0DE;border-radius:11px;margin:8px 0;background:#fff}details[open]{border-color:#0B57A4}
summary{display:flex;align-items:center;gap:10px;min-height:52px;padding:10px 14px;font-weight:600;cursor:pointer;list-style:none;border-radius:11px}summary::-webkit-details-marker{display:none}
summary::after{content:"";flex:none;width:9px;height:9px;border:solid #0B57A4;border-width:0 2.5px 2.5px 0;transform:rotate(45deg);margin:0 4px 4px auto}details[open]>summary::after{transform:rotate(-135deg);margin-bottom:-4px}
.b{padding:0 14px 14px}ol,ul{margin:4px 0;padding-left:26px}li{margin:7px 0}li::marker{font-weight:700;color:#0B57A4}
.after{background:#EAF3FC;border-radius:9px;padding:9px 12px;margin-top:10px}.after>b,.net>b{display:block}
.net{background:#FFF4D6;border-radius:11px;padding:11px 14px;margin-top:24px}.end{margin-top:26px;border-top:1px solid #C3D0DE;padding-top:18px}.end button{width:100%}
@media(max-width:700px){dialog{max-width:none;width:100vw;height:100dvh;margin:0;border-radius:0}.in{padding:14px 14px calc(28px + env(safe-area-inset-bottom))}.top{padding:8px 10px 8px 14px}h2{font-size:21px}ol,ul{padding-left:24px}}`;

const mine = (l, who) => (l || []).filter((x) => !x.only || x.only === who);
const list = (l, who) => '<ul>' + mine(l.map((x) => (typeof x === 'string' ? { t: x } : x)), who).map((x) => '<li>' + t(x.t) + '</li>').join('') + '</ul>';
const fold = (title, body, open) => `<details${open ? ' open' : ''}><summary>${t(title)}</summary><div class="b">${body}</div></details>`;
const job = (j, open) => fold(j.job, (j.when ? '<p>' + t(j.when) + '</p>' : '') + '<ol>' + j.steps.map((s) => '<li>' + t(s) + '</li>').join('') + '</ol>' + (j.after ? '<div class="after"><b>What happens then</b>' + [].concat(j.after).map((s) => '<div>' + t(s) + '</div>').join('') + '</div>' : ''), open);
function part(p, who, one) {
  const jobs = mine(p.jobs, who), bad = mine(p.wrong, who);
  return `<section class="part" data-part="${esc(p.tab)}"><h2 tabindex="-1">${t(p.name)}</h2><p>${t(p.what)}</p>${p.know ? '<h3>Good to know</h3>' + list(p.know, who) : ''}<h3>How do I…</h3>${jobs.map((j, i) => job(j, one && !i)).join('')}`
    + `${bad.length ? '<h3>Something went wrong</h3>' + bad.map((x) => fold(x.oops, '<ul>' + [].concat(x.fix).map((s) => '<li>' + t(s) + '</li>').join('') + '</ul>')).join('') : ''}${p.net ? '<div class="net"><b>Internet</b>' + list(p.net, who) + '</div>' : ''}</section>`;
}

let box = null;
export const close = () => { if (box) box.shut(); };
/** guide = the words: { title, parts: [{ tab, name, what, know, jobs, wrong, net }] }. at = the tab that is open. who = leaves out what is `only` for somebody else. */
export function show({ guide, at, who }) {
  close(); const parts = mine(guide.parts, who), here = parts.find((p) => p.tab === at) || parts[0], from = document.activeElement, was = document.body.style.overflow;
  const host = document.createElement('div'); host.id = 'how-guide'; const root = host.attachShadow({ mode: 'open' }); let all = false;
  root.innerHTML = `<style>${CSS}</style><dialog aria-label="How this works"><div class="f"><div class="top"><h1>How this works</h1><button id="g-x">Close</button></div><div class="in"></div></div></dialog>`;
  const d = root.querySelector('dialog'), i = root.querySelector('.in');
  const draw = () => {
    i.innerHTML = (all ? '<p>' + t(guide.title) + '</p>' + parts.map((p) => part(p, who)).join('') : part(here, who, true)) + (parts.length > 1 ? `<div class="end"><button id="g-all">${all ? 'Only: ' + esc(here.name) : 'See everything'}</button></div>` : '');
    i.scrollTop = 0; const b = root.getElementById('g-all'); if (b) b.onclick = () => { all = !all; draw(); i.querySelector('h2').focus({ preventScroll: true }); };
  };
  box = { shut() { box = null; document.body.style.overflow = was; host.remove(); const f = from && from.isConnected && from !== document.body ? from : document.querySelector('[data-guide]'); if (f) f.focus({ preventScroll: true }); } };
  const mineOnly = box; root.getElementById('g-x').onclick = () => mineOnly.shut();
  d.addEventListener('cancel', (e) => { e.preventDefault(); mineOnly.shut(); }); d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); mineOnly.shut(); } });          // Esc closes the guide only, not what is under it
  d.addEventListener('click', (e) => { if (e.target === d) mineOnly.shut(); });
  draw(); document.body.append(host); document.body.style.overflow = 'hidden'; if (d.showModal) d.showModal(); else { d.setAttribute('open', ''); host.style.cssText = 'position:fixed;inset:0;z-index:99'; } i.querySelector('h2').focus({ preventScroll: true });
}
