/*
 * names.js: takes the names out of a file for Finalize IDs: a spreadsheet (.xlsx, .csv), Word (.docx), a normal PDF, or pasted text.
 * Everything happens on this device. Nothing of the file is sent or saved, only the names that an Admin accepts later.
 * A scanned PDF is a picture, so it has no names to take out: paste them.
 */
import { parseCsv } from './people.js';
const stop = (t) => { throw Object.assign(new Error(t), { code: 'NAMES' }); };

// ---------- A zip file (.xlsx and .docx are zip files) ----------
async function unzip(buf) {
  const v = new DataView(buf), n = buf.byteLength; let e = n - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) stop('This file can\'t be read. Is it a real spreadsheet or Word file? Files with a password can\'t be read.');
  const files = {}, dec = new TextDecoder(); let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) { const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), a = v.getUint16(p + 28, true), b = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true); files[dec.decode(new Uint8Array(buf, p + 46, a))] = { how, size, at }; p += 46 + a + b + c; }
  return { names: Object.keys(files), async text(name) {
    const f = files[name]; if (!f) return ''; const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = new Uint8Array(buf, s, f.size);
    return f.how === 0 ? dec.decode(raw) : new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  } };
}
const xml = (t) => new DOMParser().parseFromString(t, 'application/xml'), all = (n, tag) => [...n.getElementsByTagNameNS('*', tag)];

async function xlsx(buf) {
  const z = await unzip(buf), shared = all(xml(await z.text('xl/sharedStrings.xml') || '<a/>'), 'si').map((s) => all(s, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')), out = [];
  const col = (r) => { let n = 0; for (const c of r.replace(/\d+/g, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  const sheets = z.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
  if (!sheets.length) stop('No sheet was found in this file.');
  for (const s of sheets) out.push(all(xml(await z.text(s)), 'row').filter((r) => r.getAttribute('hidden') !== '1').map((r) => { const row = []; all(r, 'c').forEach((c) => { const v = all(c, 'v')[0], t = c.getAttribute('t'); row[col(c.getAttribute('r') || 'A1')] = t === 's' ? shared[+(v || {}).textContent] || '' : t === 'inlineStr' ? all(c, 't').map((x) => x.textContent).join('') : v ? v.textContent : ''; }); return Array.from(row, (x) => x || ''); }));
  return out;
}
async function docx(buf) {
  const z = await unzip(buf), d = xml(await z.text('word/document.xml')), words = (n) => all(n, 'p').map((p) => all(p, 't').map((t) => t.textContent).join('')).join(' ').trim();
  const tables = all(d, 'tbl').map((t) => all(t, 'tr').map((r) => all(r, 'tc').map(words))), inTable = (p) => { for (let n = p.parentNode; n; n = n.parentNode) if (n.localName === 'tbl') return true; return false; };
  const lines = all(d, 'p').filter((p) => !inTable(p)).map((p) => [all(p, 't').map((t) => t.textContent).join('')]);
  return tables.concat([lines]);
}
async function pdf(buf) {
  const lib = await import('./pdf/pdf.min.mjs'); lib.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.min.mjs', import.meta.url).href;
  let d; try { d = await lib.getDocument({ data: buf, isEvalSupported: false }).promise; } catch (e) { stop(/password/i.test(e.name || e.message) ? 'This PDF has a password. Save it without one, or paste the names.' : 'This PDF can\'t be read. Paste the names instead.'); }
  const rows = [];
  for (let i = 1; i <= d.numPages; i++) {
    const items = (await (await d.getPage(i)).getTextContent()).items.filter((t) => t.str && t.str.trim()).map((t) => ({ x: t.transform[4], y: t.transform[5], w: t.width, h: Math.abs(t.transform[3]) || 10, s: t.str })).sort((a, b) => b.y - a.y || a.x - b.x), lines = [];
    items.forEach((t) => { const l = lines.find((q) => Math.abs(q.y - t.y) < t.h * .4); if (l) l.t.push(t); else lines.push({ y: t.y, t: [t] }); });
    lines.forEach((l) => { l.t.sort((a, b) => a.x - b.x); const row = []; let end = -1e9; l.t.forEach((t) => { if (t.x - end > t.h * 1.1) row.push(t.s); else row[row.length - 1] += (t.x - end > t.h * .15 ? ' ' : '') + t.s; end = t.x + t.w; }); rows.push(row.map((s) => s.trim())); });
  }
  if (!rows.length) stop('This PDF has no text in it. It is probably a scan, which is a picture. Paste the names instead.');
  return [rows];
}

// ---------- From rows of cells to names ----------
const low = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(), LAST = /^(family name|last name|surname|family)$/, FIRST = /^(first name|given name|given names|first)$/, MID = /^(middle initial|m\.?i\.?|middle name|middle)$/, SUF = /^(suffix|ext\.?|extension)$/, FULL = /^(full name|name|names|complete name|name of volunteer|volunteer name|volunteer|volunteers|display name|name \(.*\))$/;
const clean = (s) => String(s || '').replace(/[\u00a0\s]+/g, ' ').replace(/^[\s•●▪◦*·–-]+/, '').replace(/^\(?\d{1,4}\s*[.)\]:-]?\s+(?=\D)/, '').replace(/^\(?\d{1,4}[.)]\s*/, '').trim();
const looks = (s) => { const t = clean(s); return t.length >= 4 && t.length <= 70 && /\p{L}{2}/u.test(t) && !/[@/\\:=?!]|https?|\d/.test(t) && !/\b(list|final|volunteers?|sinulog|total|names?|duty|registration|cebu|page)\b/i.test(t) && t.split(/[\s,]+/).filter((w) => /\p{L}/u.test(w)).length >= 2 && t.split(' ').length <= 9; };
/** One table: { names, left: lines that don't look like a name }. */
export function fromGrid(grid) {
  const names = [], left = []; let head = null;
  grid.forEach((r) => {
    const c = r.map(low), at = (re) => c.findIndex((x) => re.test(x)), l = at(LAST), f = at(FIRST), n = at(FULL);
    if ((l >= 0 && f >= 0) || n >= 0) { head = l >= 0 && f >= 0 ? { l, f, m: at(MID), s: at(SUF) } : { n }; return; }
    if (head && head.l !== undefined) { const v = (i) => (i >= 0 ? clean(r[i]) : ''); if (v(head.l) || v(head.f)) { const m = v(head.m); (v(head.l) && v(head.f) ? names : left).push([v(head.l) + ',', v(head.f), m && m.length === 1 ? m + '.' : m, v(head.s)].filter((x) => x && x !== ',').join(' ')); } return; }
    if (head) { const t = clean(r[head.n]); if (looks(t)) names.push(t); else if (t) left.push(t); return; }
    const cells = r.map(clean).filter(Boolean); if (!cells.length) return;
    const one = cells.find(looks); if (one) names.push(one); else if (cells.length > 1 && looks(cells.filter((x) => !/\d/.test(x)).slice(0, 2).join(', '))) names.push(cells.filter((x) => !/\d/.test(x)).slice(0, 2).join(', ')); else left.push(cells.join(' '));
  });
  return { names, left };
}
const gather = (tables) => { const out = { names: [], left: [] }; tables.forEach((t) => { const r = fromGrid(t); out.names.push(...r.names); out.left.push(...r.left); }); return out; };
export const fromText = (text) => gather([String(text || '').split(/\r?\n/).map((l) => l.split('\t'))]);
export async function fromFile(file) {
  const n = file.name.toLowerCase(); if (file.size > 15e6) stop('This file is too large. Is it the right one?');
  if (/\.(csv|tsv|txt)$/.test(n)) { const t = await file.text(); return /\.txt$/.test(n) ? fromText(t) : gather([parseCsv(t)]); }
  const buf = await file.arrayBuffer();
  if (/\.xlsx$/.test(n)) return gather(await xlsx(buf)); if (/\.docx$/.test(n)) return gather(await docx(buf)); if (/\.pdf$/.test(n)) return gather(await pdf(buf));
  return stop(/\.(xls|doc)$/.test(n) ? 'This is an old kind of file. Open it, save it again as .xlsx or .docx, then choose that one.' : 'Choose a spreadsheet (.xlsx or .csv), a Word file (.docx) or a PDF. Or paste the names.');
}
