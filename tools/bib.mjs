#!/usr/bin/env node
// BibTeX / BibLaTeX -> CSL-JSON, the format build.mjs reads. Used two ways:
//   node tools/bib.mjs refs.bib > refs.json        convert once (then fix by eye, as with doi.mjs)
//   build.mjs reads refs.bib directly when there is no refs.json beside the source, or with --refs x.bib
// Handles @string, nested braces, "quoted" values, # concatenation, the usual LaTeX accents and dashes,
// {Braced Organisations} as one name, and the common entry types (article, inproceedings, book,
// incollection, thesis, techreport, misc/online, manual, software, standard, legislation).
import fs from 'node:fs';

const ACC = { "'": '́', '`': '̀', '^': '̂', '~': '̃', '"': '̈', '=': '̄', '.': '̇',
  c: '̧', u: '̆', v: '̌', H: '̋', k: '̨', r: '̊' };
const SYM = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ', oe: 'œ', OE: 'Œ', '&': '&', '%': '%', $: '$', _: '_', '#': '#' };

// LaTeX text -> plain Unicode (braces dropped, accents composed)
export function delatex(s) {
  s = String(s)
    .replace(/\\([cuvHkr])\s*\{(\\?[A-Za-z])\}/g, (m, a, ch) => ch.replace('\\', '') + ACC[a])
    .replace(/\\([cuvHkr]) +([A-Za-z])/g, (m, a, ch) => ch + ACC[a])
    .replace(/\\(['`^~"=.])\s*\{?\\?([A-Za-z])\}?/g, (m, a, ch) => ch + ACC[a])
    .replace(/\\(ss|ae|AE|aa|AA|oe|OE|o|O|l|L|i|j)\b\s?/g, (m, k) => SYM[k])
    .replace(/\\([&%$_#])/g, '$1')
    .replace(/\\(textit|emph|textbf|textsc|textrm|texttt|mbox|url|text)\s*/g, '')
    .replace(/---/g, '—').replace(/--/g, '–').replace(/~/g, ' ')
    .replace(/``|''/g, '"').replace(/[{}]/g, '');
  return s.normalize('NFC').replace(/\s+/g, ' ').trim();
}

// "Sims, Karl and Smith, J. and {ACM}" -> [{family, given} | {literal}]
function names(v) {
  const parts = []; let depth = 0, cur = '';
  const words = v.replace(/\s+/g, ' ');
  for (let i = 0; i < words.length; i++) {      // split on " and " outside braces
    const c = words[i];
    if (c === '{') depth++; else if (c === '}') depth--;
    if (depth === 0 && /^ and /i.test(words.slice(i, i + 5))) { parts.push(cur); cur = ''; i += 4; continue; }
    cur += c;
  }
  parts.push(cur);
  return parts.map(p => p.trim()).filter(Boolean).map(p => {
    if (/^\{[^{}]*\}$/.test(p) || /^\{.*\}$/.test(p) && !p.includes(',')) return { literal: delatex(p) };
    if (p.toLowerCase() === 'others') return { literal: 'others' };
    const c = p.split(',').map(x => x.trim());
    if (c.length >= 2) return { family: delatex(c[0]), given: delatex(c.slice(c.length === 3 ? 2 : 1).join(' ')) };
    const w = p.split(' ');                       // "Karl Sims", "Ludwig van Beethoven"
    let k = w.findIndex((x, i) => i > 0 && /^[a-z]/.test(x));
    if (k < 0) k = w.length - 1;
    return { family: delatex(w.slice(k).join(' ')), given: delatex(w.slice(0, k).join(' ')) };
  });
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function date(y, m, d) {
  const iso = String(y || '').match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
  if (!iso) return null;
  const parts = [+iso[1]];
  const mm = iso[2] ? +iso[2] : m ? (MONTHS[String(m).toLowerCase().slice(0, 3)] || +m || 0) : 0;
  if (mm) { parts.push(mm); const dd = iso[3] ? +iso[3] : +d || 0; if (dd) parts.push(dd); }
  return { 'date-parts': [parts] };
}

const TYPE = { article: 'article-journal', inproceedings: 'paper-conference', conference: 'paper-conference',
  book: 'book', mvbook: 'book', inbook: 'chapter', incollection: 'chapter', phdthesis: 'thesis', mastersthesis: 'thesis',
  thesis: 'thesis', techreport: 'report', report: 'report', manual: 'report', misc: 'document', online: 'webpage',
  electronic: 'webpage', www: 'webpage', software: 'software', standard: 'standard', legislation: 'legislation',
  legal: 'legislation', proceedings: 'book', unpublished: 'manuscript', dataset: 'dataset' };

export function parseBib(text) {
  const strings = {}; const out = []; let i = 0;
  const skipWs = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  function braced() {              // text[i] === '{' or '(' ; returns the inside, keeps nested braces
    const open = text[i], close = open === '(' ? ')' : '}'; let depth = 0, s = '';
    for (; i < text.length; i++) {
      const c = text[i];
      if (c === open || (open === '(' && c === '{')) depth++;
      if (c === close || (open === '(' && c === '}')) depth--;
      if (depth === 0) { i++; return s.slice(1); }
      s += c;
    }
    return s.slice(1);
  }
  function value() {
    let v = '';
    for (;;) {
      skipWs();
      if (text[i] === '{') v += braced();
      else if (text[i] === '"') { let depth = 0, s = ''; i++; for (; i < text.length; i++) { const c = text[i]; if (c === '{') depth++; if (c === '}') depth--; if (c === '"' && depth === 0) { i++; break; } s += c; } v += s; }
      else { const m = text.slice(i).match(/^[\w:.\-+/]+/); if (!m) break; i += m[0].length; v += /^\d+$/.test(m[0]) ? m[0] : (strings[m[0].toLowerCase()] ?? m[0]); }
      skipWs();
      if (text[i] === '#') { i++; continue; }
      break;
    }
    return v;
  }
  while ((i = text.indexOf('@', i)) >= 0) {
    i++;
    const tm = text.slice(i).match(/^(\w+)\s*([{(])/); if (!tm) continue;
    const type = tm[1].toLowerCase(); i += tm[0].length - 1;
    if (type === 'comment' || type === 'preamble') { braced(); continue; }
    i++;                                   // past the opening brace
    if (type === 'string') {
      skipWs(); const k = text.slice(i).match(/^[\w:.\-]+/)[0]; i += k.length; skipWs(); i++; // '='
      strings[k.toLowerCase()] = value(); skipWs(); if (text[i] === '}' || text[i] === ')') i++; continue;
    }
    skipWs();
    const key = text.slice(i).match(/^[^,\s]+/)[0]; i += key.length;
    const f = {};
    for (;;) {
      skipWs();
      if (text[i] === ',') { i++; skipWs(); }
      if (text[i] === '}' || text[i] === ')' || i >= text.length) { i++; break; }
      const nm = text.slice(i).match(/^[\w:.\-]+/); if (!nm) { i++; continue; }
      i += nm[0].length; skipWs();
      if (text[i] !== '=') continue;
      i++; f[nm[0].toLowerCase()] = value();
    }
    out.push(toCsl(type, key, f));
  }
  return out;
}

function toCsl(type, key, f) {
  const r = { id: key, type: TYPE[type] || 'document' };
  if (r.type === 'document' && (f.url || f.howpublished?.includes('url'))) r.type = 'webpage';
  const put = (k, v) => { if (v != null && v !== '') r[k] = v; };
  if (f.author) r.author = names(f.author);
  if (f.editor) r.editor = names(f.editor);
  put('title', f.title && delatex(f.title));
  put('container-title', delatex(f.journal || f.journaltitle || f.booktitle || f.maintitle || f.series && r.type === 'chapter' && f.series || ''));
  if (r.type === 'paper-conference' && f.eventtitle) put('event-title', delatex(f.eventtitle));
  put('publisher', delatex(f.publisher || f.school || f.institution || f.organization || ''));
  put('publisher-place', delatex(f.address || f.location || ''));
  put('volume', f.volume && delatex(f.volume));
  put('issue', (f.number || f.issue) && r.type !== 'report' && r.type !== 'standard' && r.type !== 'legislation' ? delatex(f.number || f.issue) : '');
  if (['report', 'standard', 'legislation'].includes(r.type)) put('number', f.number && delatex(f.number));
  put('page', f.pages && delatex(f.pages).replace(/–/g, '-'));
  put('edition', f.edition && delatex(f.edition));
  put('version', f.version && delatex(f.version));
  put('DOI', f.doi && f.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, ''));
  put('URL', f.url);
  put('ISBN', f.isbn);
  put('note', f.note && delatex(f.note));
  put('genre', f.type ? delatex(f.type) : type === 'phdthesis' ? 'PhD thesis' : type === 'mastersthesis' ? "Master's thesis" : '');
  put('section', f.section && delatex(f.section));
  const iss = date(f.date || f.year, f.month, f.day); if (iss) r.issued = iss;
  const acc = date(f.urldate); if (acc) r.accessed = acc;
  return r;
}

export const readRefs = file => file.endsWith('.bib') ? parseBib(fs.readFileSync(file, 'utf8')) : JSON.parse(fs.readFileSync(file, 'utf8'));

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = process.argv[2];
  if (!f) { console.log('usage: node tools/bib.mjs refs.bib > refs.json'); process.exit(2); }
  console.log(JSON.stringify(parseBib(fs.readFileSync(f, 'utf8')), null, 1));
}
