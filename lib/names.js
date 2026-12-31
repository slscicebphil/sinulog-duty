/*
 * names.js: takes the names out of a file for Finalize IDs: a spreadsheet (.xlsx, .csv), Word (.docx), a normal PDF, or pasted text.
 * Everything happens on this device. Nothing of the file is sent or saved, only the names that an Admin accepts later.
 * Gives { names, left, notes }: left = every line, cell and column that was not used, notes = hidden sheets, columns and rows that were not read.
 * A scanned PDF is a picture, so it has no names to take out: paste them.
 */
import { parseCsv } from './people.js';
import { alike } from './final.js';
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

async function xlsx(buf, notes) {
  const z = await unzip(buf), shared = all(xml(await z.text('xl/sharedStrings.xml') || '<a/>'), 'si').map((s) => all(s, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('')), out = [];
  const col = (r) => { let n = 0; for (const c of r.replace(/\d+/g, '')) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
  const sheets = z.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]), info = {};
  // the names of the sheets, and which are hidden
  const to = {}; all(xml(await z.text('xl/_rels/workbook.xml.rels') || '<a/>'), 'Relationship').forEach((r) => { to[r.getAttribute('Id')] = 'xl/' + String(r.getAttribute('Target')).replace(/^\/?(xl\/)?/, ''); });
  all(xml(await z.text('xl/workbook.xml') || '<a/>'), 'sheet').forEach((x) => { info[to[x.getAttribute('r:id')]] = { name: x.getAttribute('name') || '', hidden: /hidden/i.test(x.getAttribute('state') || '') }; });
  if (!sheets.length) stop('No sheet was found in this file.');
  for (const s of sheets) {
    const name = (info[s] || {}).name || s.match(/sheet\d+/)[0]; if ((info[s] || {}).hidden) { notes.push('The hidden sheet “' + name + '” was not read'); continue; }
    const d = xml(await z.text(s)), off = all(d, 'col').filter((c) => c.getAttribute('hidden') === '1').map((c) => [c.getAttribute('min') - 1, c.getAttribute('max') - 1]), isOff = (i) => off.some(([a, b]) => i >= a && i <= b), away = new Set(); let gone = 0;
    out.push(all(d, 'row').map((r) => { const row = []; let next = 0; all(r, 'c').forEach((c) => { const v = all(c, 'v')[0], t = c.getAttribute('t'), i = c.getAttribute('r') ? col(c.getAttribute('r')) : next, w = t === 's' ? shared[+(v || {}).textContent] || '' : t === 'inlineStr' ? all(c, 't').map((x) => x.textContent).join('') : v ? v.textContent : ''; next = i + 1; if (isOff(i)) { if (w) away.add(i); } else row[i] = w; });
      const cells = Array.from(row, (x) => x || ''); if (r.getAttribute('hidden') === '1') { if (cells.some((x) => x.trim())) gone++; return []; } return cells; }));
    if (gone) notes.push((gone === 1 ? '1 hidden row was' : gone + ' hidden rows were') + ' not read in the sheet “' + name + '”'); if (away.size) notes.push((away.size === 1 ? '1 hidden column was' : away.size + ' hidden columns were') + ' not read in the sheet “' + name + '”');
  }
  return out;
}
async function docx(buf) {
  const z = await unzip(buf), d = xml((await z.text('word/document.xml')).replace(/<w:(br|cr)\b[^>]*\/>/g, '<w:t>\n</w:t>').replace(/<w:tab\/>/g, '<w:t>\t</w:t>')), line = (p) => all(p, 't').map((t) => t.textContent).join(''), words = (n) => all(n, 'p').map(line).join('\n').trim();
  const tables = all(d, 'tbl').map((t) => all(t, 'tr').map((r) => all(r, 'tc').map(words))), inTable = (p) => { for (let n = p.parentNode; n; n = n.parentNode) if (n.localName === 'tbl') return true; return false; };
  const lines = all(d, 'p').filter((p) => !inTable(p)).flatMap((p) => textRows(line(p)));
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
const low = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(), headOf = (s) => low(s).replace(/\(s\)/g, 's').replace(/[*:]+/g, '').trim();
const LAST = /^(family ?names?|last ?names?|surnames?|family|last|apelyido)$/, FIRST = /^((first|given) ?names?|first|given|pangalan)( \(.*\))?$/, MID = /^(middle ?initials?|m\.? ?i\.?|middle ?names?|middle)$/, SUF = /^(suffix|suffixes|ext\.?|extension|name extension|suffix \(.*\))$/, FULL = /^(full ?names?|names?|complete names?|names? of (the )?volunteers?|volunteer'?s? names?|volunteers?|display names?|names? \(.*\)|full names? \(.*\))$/, NUM = /^(no|nos|no\.|#|nr\.?|number|item( no\.?)?|)$/;
const clean = (s) => String(s || '').replace(/Ã±/g, 'ñ').replace(/Ã‘/g, 'Ñ').replace(/[\u00a0\s]+/g, ' ').replace(/^[\s•●▪◦*·–-]+/, '').replace(/^\(?\d{1,4}\s*[.,)\]:-]?\s+(?=\D)/, '').replace(/^\(?\d{1,4}[.)]\s*/, '').replace(/[\s,;]+$/, '').trim();
// words that a title has, and words of a school, a place or a job. Page and Cebu can also be someone's name
const TITLE = new Set('list final volunteer volunteers total name names registration sinulog duty tour attendance roster masterlist sheet'.split(' ')), PLACE = new Set('page cebu city philippines of the for and by to in ng sa mga surf life saving basilica minore del santo niño nino january day days new year'.split(' ')), JOB = new Set('hospital university college school institute academy barangay brgy street clinic medical center centre department organization company inc nurse nurses doctor doctors physician student students others male female yes none cleared pending uniform officer officers team station group committee signature prepared approved noted certified'.split(' '));
const ONLYSUF = /^(jr|sr|ii|iii|iv)\.?$/i, INITIAL = /^\p{L}\.?$/u, wordsOf = (t) => t.split(/[\s,]+/).filter((w) => /\p{L}/u.test(w)), bare = (w) => w.toLowerCase().replace(/[^\p{L}]/gu, ''), known = (w) => TITLE.has(w) || PLACE.has(w) || JOB.has(w);
/** 'Family, First': both sides have something that can be a name. */
const comma = (t) => { const l = t.split(',').map((x) => x.trim()).filter((x) => x && !ONLYSUF.test(x)); return l.length > 1 && /\p{L}{2}/u.test(l[0]) && /\p{L}/u.test(l[1]); };
const looks = (s) => { const t = clean(s), w = wordsOf(t), b = w.map(bare); if (t.length < 4 || t.length > 70 || !/\p{L}{2}/u.test(t) || /[@/\\:=?!]|https?|\d/.test(t) || w.length < 2 || t.split(' ').length > 9 || w.filter((x) => !ONLYSUF.test(x)).length < 2) return false;
  if (b.every(known)) return false; return comma(t) ? !b.slice(1).some((x) => JOB.has(x)) : !b.some((x) => TITLE.has(x) || JOB.has(x) || x === 'of' || x === 'the' || x === 'by'); };
const full = (t) => comma(t) && looks(t);
/** 'Ocampo, Ana; Reyes, Tino', or several lines in one cell. One name over two lines stays one name. */
function several(cell) {
  const t = String(cell || ''), lines = t.split(/\n/).map(clean).filter(Boolean), semi = t.split(/[;/|\n]/).map(clean).filter(Boolean), name = (l) => l.length > 1 && l.every(full); if (name(semi)) return semi;
  if (lines.length > 1 && (lines.filter(full).length > 1 || (lines.every(looks) && (lines.length > 2 || t.split(/\n/).every((l) => !l.trim() || /^\s*\(?\d/.test(l)))))) return lines;
  const c = clean(t).split(',').map((x) => x.trim()), real = c.filter((x) => !ONLYSUF.test(x) && !INITIAL.test(x)); if (c.length >= 4 && real.length === c.length && c.length % 2 === 0) { const l = []; for (let i = 0; i < c.length; i += 2) l.push(c[i] + ', ' + c[i + 1]); if (l.every(full)) return l; }
  return null;
}
/** Family name and first name from two cells. Two complete names are never joined. */
const join = (f, g, m, s) => { const t = [f.replace(/,\s*(?=(jr|sr|ii|iii|iv)\b)/i, ' ').replace(/,+$/, '') + ',', g, m && m.length === 1 ? m + '.' : m, s].filter((x) => x && x !== ',').join(' '); return t; };
const PART = /^(de|del|dela|delos|delas|de la|de los|de las|san|santa|santo|sta\.?|sto\.?|la|los|von|van|da|di) \S+$/i, single = (t) => !/\s/.test(t.replace(/\s+(jr|sr|ii|iii|iv)\.?$/i, '')) || PART.test(t);
/** One table: { names, left: everything that was not used }. */
export function fromGrid(grid) {
  const names = [], left = []; let head = null, other = null;
  const flush = () => { if (other) Object.values(other).forEach((o) => { if (o.n) left.push('The column “' + o.title + '” (' + o.n + ' filled' + (o.like ? ', ' + o.like + ' look like a name' : '') + ')'); }); other = null; };
  const isHead = (r) => { const c = r.map(headOf); return (c.some((x) => LAST.test(x)) && c.some((x) => FIRST.test(x))) || c.some((x) => FULL.test(x)); };
  // several names in one cell: one row for each
  const rowsAll = grid.flatMap((r) => { const l = r.map(several), n = Math.max(0, ...l.filter(Boolean).map((x) => x.length)); if (!n) return [r]; const own = r.map((c, i) => l[i] || (String(c || '').split('\n').length === n ? String(c).split('\n') : null)); return Array.from({ length: n }, (_, k) => r.map((c, i) => (own[i] ? own[i][k] || '' : k ? '' : c))); });
  // without headers, the columns tell what is a family name, and what is the same on many lines (a school, a job)
  const stat = []; let on = false; rowsAll.forEach((r) => { if (isHead(r)) { on = true; return; } if (on) return; r.forEach((c, i) => { const t = clean(c); if (!t || !/\p{L}{2}/u.test(t) || /\d/.test(t)) return; const s = (stat[i] = stat[i] || { n: 0, one: 0, part: 0, v: new Set() }); s.n++; if (single(t)) s.one++; if (PART.test(t)) s.part++; s.v.add(low(t)); }); });
  const often = (i) => { const s = stat[i]; return !!s && !head && s.n >= 6 && s.v.size <= s.n / 3; };
  /** Cells without a header: [[text, column]]. */
  const loose = (cells) => {
    const got = [], used = new Set(), good = cells.filter(([t]) => full(t)); good.forEach((c) => { got.push(c[0]); used.add(c); });
    if (good.length) cells.forEach((c) => { if (!used.has(c) && !often(c[1]) && looks(c[0])) { got.push(c[0]); used.add(c); } });
    else {
      const parts = [[]]; cells.forEach((c) => { if (/\d/.test(c[0]) || !/\p{L}/u.test(c[0])) { if (parts[parts.length - 1].length) parts.push([]); } else parts[parts.length - 1].push(c); });
      parts.forEach((g) => { const w = g.filter((c) => !INITIAL.test(c[0]) && !ONLYSUF.test(c[0]) && !often(c[1]) && !/[@/\\:=?!]/.test(c[0]) && !wordsOf(c[0]).map(bare).every((x) => known(x) && x !== 'page' && x !== 'cebu')), a = w[0], b = w[1]; if (!a) return;
        const s = stat[a[1]], fam = b && (single(a[0]) || single(b[0]) || (s && !head && s.one / s.n >= .15)) && !wordsOf(a[0] + ' ' + b[0]).map(bare).some((x) => JOB.has(x) || TITLE.has(x));
        if (fam && !(looks(a[0]) && looks(b[0]) && !(s && s.one / s.n >= .15) && !PART.test(a[0]) && !PART.test(b[0]))) { const sb = stat[b[1]], flip = !head && s && sb && sb.part > s.part, [f, n] = flip ? [b, a] : [a, b], rest = g.slice(g.indexOf(b) + 1), m = rest.find((c) => INITIAL.test(c[0])), x = g.find((c) => ONLYSUF.test(c[0])), t = join(f[0], n[0], m && m[0], x && x[0]); if (looks(t)) { got.push(t); [a, b, m, x].forEach((c) => c && used.add(c)); return; } }
        w.forEach((c) => { if (looks(c[0])) { got.push(c[0]); used.add(c); } }); });
    }
    return { got, rest: cells.filter((c) => !used.has(c)) };
  };
  const word = (t) => /\p{L}/u.test(t);
  rowsAll.forEach((r) => {
    if (isHead(r)) { flush(); other = {}; const h = r.map(headOf), at = (re) => h.map((x, i) => (re.test(x) ? i : -1)).filter((i) => i >= 0), L = at(LAST), F = at(FIRST), N = at(FULL), M = at(MID), S = at(SUF); head = { h, groups: [], full: N };
      // Name | First Name: there, Name is the family name
      const lasts = !L.length && F.length && F.length === N.length ? N : L; if (lasts === N) head.full = [];
      if (F.length) lasts.forEach((l, i) => { if (F[i] !== undefined) head.groups.push({ l, f: F[i] }); else head.full.push(l); }); F.slice(lasts.length).forEach((f) => head.full.push(f)); const start = (g) => Math.min(g.l, g.f), of = (i) => head.groups.filter((g) => start(g) <= i).pop() || head.groups[0]; M.forEach((i) => { const g = of(i); if (g && g.m === undefined) g.m = i; }); S.forEach((i) => { const g = of(i); if (g && g.s === undefined) g.s = i; });
      head.cols = new Set([...head.full, ...head.groups.flatMap((g) => [g.l, g.f, g.m, g.s])].filter((i) => i !== undefined)); return; }
    const cells = r.map((c, i) => [clean(c), i]).filter((c) => c[0]); if (!cells.length) return;
    if (!head) { const x = loose(cells); names.push(...x.got); const rest = x.rest.filter((c) => word(c[0]) || !x.got.length); if (rest.length) left.push(rest.map((c) => c[0]).join(' ')); return; }
    const v = (i) => (i === undefined ? '' : clean(r[i])), got = [], no = [];
    head.groups.forEach((g) => { const l = v(g.l), f = v(g.f), m = v(g.m), s = v(g.s); if (!l && !f) { if (word(m + s)) no.push(m, s); return; } if (full(l) || full(f)) [l, f].forEach((t) => { if (looks(t)) got.push(t); else if (t && !full(l)) no.push(t); }); else if (l && f && word(l) && word(f)) got.push(join(l, f, m, s)); else if (looks(l || f)) got.push(l || f); else no.push([l, f, m, s].filter(Boolean).join(' ')); });
    head.full.forEach((i) => { const t = v(i); if (looks(t)) { if (!got.some((g) => (head.groups.length || head.h.indexOf(head.h[i]) === head.h.lastIndexOf(head.h[i])) && alike(g, t) < 9)) got.push(t); } else if (t) no.push(t); });
    // cells that no header explains
    const free = cells.filter((c) => !head.cols.has(c[1]) && NUM.test(head.h[c[1]] || '')), x = loose(free.filter((c) => word(c[0]))); got.push(...x.got); no.push(...x.rest.map((c) => c[0]));
    cells.filter((c) => !head.cols.has(c[1]) && !NUM.test(head.h[c[1]] || '')).forEach(([t, i]) => { if (!got.length) { no.push(t); return; } const o = (other[i] = other[i] || { title: String(grid.length ? head.h[i] : ''), n: 0, like: 0 }); o.n++; if (looks(t)) o.like++; });
    names.push(...got); const rest = no.filter(Boolean); if (rest.length) left.push(rest.join(' ')); else if (!got.length && cells.some((c) => word(c[0]))) left.push(cells.map((c) => c[0]).join(' '));
  });
  flush(); return { names, left };
}
const gather = (tables, notes = []) => { const out = { names: [], left: [], notes }; tables.forEach((t) => { const r = fromGrid(t); out.names.push(...r.names); out.left.push(...r.left); }); return out; };
const textRows = (text) => String(text || '').split(/\r\n|\r|\n/).map((l) => l.split(/\t| {4,}/));
export const fromText = (text) => gather([textRows(text)]);
/** Text files: normally UTF-8. An older Excel saves .csv in the Windows way, and then ñ would be lost. */
export function decode(buf) { const b = new Uint8Array(buf); if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf); if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf); try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); } }
export async function fromFile(file) {
  const n = file.name.toLowerCase(), notes = []; if (file.size > 15e6) stop('This file is too large. Is it the right one?');
  const buf = await file.arrayBuffer(); if (/\.(csv|tsv|txt)$/.test(n)) { const t = decode(buf); return /\.txt$/.test(n) ? fromText(t) : gather([parseCsv(t)]); }
  if (/\.xlsx$/.test(n)) return gather(await xlsx(buf, notes), notes); if (/\.docx$/.test(n)) return gather(await docx(buf)); if (/\.pdf$/.test(n)) return gather(await pdf(buf));
  return stop(/\.(xls|doc)$/.test(n) ? 'This is an old kind of file. Open it, save it again as .xlsx or .docx, then choose that one.' : 'Choose a spreadsheet (.xlsx or .csv), a Word file (.docx) or a PDF. Or paste the names.');
}
