/*
 * labels.js: the QR labels as a PDF, made on this device. A4 portrait, 30 a page (5 x 6), codes 3 cm, 4 mm cutting strip: the look approved on 28 Dec 2026.
 * labelsPdf([{ id, name }], year) -> Blob. Nothing is sent anywhere. The QR code holds only the ID.
 */
import { shortNames } from './final.js';
let qr = null;
const loadQr = () => qr || (qr = new Promise((ok, no) => { if (window.qrcode) return ok(window.qrcode); const s = document.createElement('script'); s.src = new URL('./qrcode.js', import.meta.url).href; s.onload = () => (window.qrcode ? ok(window.qrcode) : no(new Error('The QR code maker did not start.'))); s.onerror = () => { qr = null; no(new Error('Could not load the QR code maker. Check the internet and try again.')); }; document.head.append(s); }));
const MM = 72 / 25.4, W = 210 * MM, H = 297 * MM, CW = 34 * MM, CH = 43 * MM, Q = 30 * MM, G = 4 * MM, C = 5, R = 6, X0 = (W - C * CW - (C - 1) * G) / 2, Y0 = H - (H - R * CH - (R - 1) * G) / 2;
// How wide each letter of Helvetica Bold is, in thousandths of the letter size (from Adobe's own table)
const WIDE = { ' ': 278, '.': 278, ',': 278, '-': 333, "'": 238, '@': 975, '*': 389, '(': 333, ')': 333, '/': 278 };
'0123456789'.split('').forEach((c) => { WIDE[c] = 556; });
Object.assign(WIDE, { A: 722, B: 722, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 556, K: 722, L: 611, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611, a: 556, b: 611, c: 556, d: 611, e: 556, f: 333, g: 611, h: 611, i: 278, j: 278, k: 556, l: 278, m: 889, n: 611, o: 611, p: 611, q: 611, r: 389, s: 556, t: 333, u: 611, v: 556, w: 778, x: 556, y: 556, z: 500 });
const base = (c) => c.normalize('NFD')[0], wide = (t, s) => [...t].reduce((n, c) => n + (WIDE[c] || WIDE[base(c)] || 611), 0) / 1000 * s;
/** Latin letters as the PDF's own font has them (ñ, é...). Any other letter loses its accent. */
const enc = (t) => [...t].map((c) => { const n = c.charCodeAt(0), x = n < 256 ? c : base(c).charCodeAt(0) < 128 ? base(c) : '?'; return /[()\\]/.test(x) ? '\\' + x : x; }).join('');
const f = (n) => (Math.round(n * 1000) / 1000).toString();
export async function labelsPdf(people, year) {
  const make = await loadQr(), short = shortNames(people.map((p) => p.name)), pages = []; let s = '';
  people.forEach((p, k) => {
    const j = k % 30, x = X0 + (j % C) * (CW + G), y = Y0 - Math.floor(j / C) * (CH + G); if (!j && k) { pages.push(s); s = ''; }
    const q = make(0, 'Q'); q.addData(p.id); q.make(); const n = q.getModuleCount(), m = Q / n; s += '0 g\n';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) { let w = 1; while (c + w < n && q.isDark(r, c + w)) w++; s += [f(x + 2 * MM + c * m), f(y - 2 * MM - (r + 1) * m), f(w * m), f(m)].join(' ') + ' re\n'; c += w; } s += 'f\n';
    const line = (t, size, dy) => { const w = wide(t, size); s += 'BT /F ' + f(size) + ' Tf ' + f(x + (CW - w) / 2) + ' ' + f(y - dy * MM) + ' Td (' + enc(t) + ') Tj ET\n'; };
    line(p.id, 10.5, 35.9); let size = 9; while (size > 5 && wide(short[k], size) > Q + 1.7 * MM) size -= .25; line(short[k], size, 40.2);
    s += '.62 G .35 w ' + [f(x), f(y - CH), f(CW), f(CH)].join(' ') + ' re S\n';
  }); if (s) pages.push(s);
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [' + pages.map((_, i) => (4 + i * 2) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  pages.forEach((t, i) => { obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f(W) + ' ' + f(H) + '] /Resources << /Font << /F 3 0 R >> >> /Contents ' + (5 + i * 2) + ' 0 R >>', '<< /Length ' + t.length + ' >>\nstream\n' + t + 'endstream'); });
  let out = '%PDF-1.4\n'; const at = []; obj.forEach((o, i) => { at.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const x = out.length; out += 'xref\n0 ' + (obj.length + 1) + '\n0000000000 65535 f \n' + at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (obj.length + 1) + ' /Root 1 0 R /Info << /Title (SLSCI Sinulog ToD ' + year + ' QR labels) >> >>\nstartxref\n' + x + '\n%%EOF';
  return new Blob([Uint8Array.from(out, (c) => c.charCodeAt(0))], { type: 'application/pdf' });
}
