#!/usr/bin/env node
// paper-kit build: turn a paper source into the page that is printed.
//
//   node tools/build.mjs <paper.src.html> [-o index.html] [--refs refs.json|refs.bib] [--style acm|abnt|ieee|apa]
//
// The source is plain HTML with five small markups, resolved here:
//   [@key]  [@key, p. 15]  [@a; @b]    a parenthetical citation: [Sims 1994] / (Sims, 1994) / [1]
//   [!@key]                            a narrative citation: "Sims [1994]" / "Sims (1994)" / "Sims [1]"
//   [#id]                              "Figure 3" / "Figura 3" / "Fig. 3" / "Table II", for <figure id> or <table id>
//   {{key}} {{a.b}}                    a value from fig/numbers.json
//   <ol class="refs"></ol>             filled with the references actually cited, in the style's order and format
//   <nav class="sumario"></nav>        (ABNT academic work) the table of contents; paper-pdf.mjs adds the pages
// Figures and tables are numbered in document order and their captions get the style's label and place.
// The style comes from --style, else <meta name="paper-style" content="...">, else acm.
// References: refs.json (CSL-JSON, the format Zotero, Crossref and doi.org export) or refs.bib (BibTeX, read by
// tools/bib.mjs). No dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { readRefs } from './bib.mjs';

const STYLES = ['acm', 'abnt', 'ieee', 'apa', 'sbc'];
const argv = process.argv.slice(2);
if (!argv.length || argv.includes('-h')) {
  console.log(fs.readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 19).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(argv.length ? 0 : 2);
}
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const src = argv.find((a, i) => !a.startsWith('-') && !['-o', '--refs', '--style', '--numbers'].includes(argv[i - 1]));
const dir = path.dirname(path.resolve(src));
let html = fs.readFileSync(src, 'utf8');
const metaStyle = (html.match(/<meta\s+name="paper-style"\s+content="([^"]+)"/) || [])[1];
const STYLE = (opt('--style', metaStyle || 'acm')).toLowerCase();
if (!STYLES.includes(STYLE)) { console.error(`unknown style ${STYLE} (${STYLES.join(', ')})`); process.exit(2); }
const out = opt('-o', path.join(dir, 'index.html'));
const refsFile = opt('--refs', ['refs.json', 'refs.bib'].map(f => path.join(dir, f)).find(f => fs.existsSync(f)) || null);
const REFS = refsFile ? readRefs(refsFile) : [];
const byId = Object.fromEntries(REFS.map(r => [r.id, r]));
const warn = [];
const AUTHOR_DATE = STYLE !== 'ieee';
const PT = /<html[^>]*lang="pt/.test(html);      // sbc papers are in English or Portuguese

// ---------------------------------------------------------------- names, dates
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dp = d => (d && d['date-parts'] && d['date-parts'][0]) || [];
const year = r => dp(r.issued)[0] || (STYLE === 'abnt' ? '[s. d.]' : 'n.d.');
const authorsOf = r => r.author || r.editor || [];
const family = a => a.family || a.literal || '';
const initials = g => (g || '').split(/[\s.]+/).filter(Boolean).map(p => p.split('-').map(q => q[0] + '.').join('-')).join(' ');
const MES = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const MON = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = d => { const [y, m, dd] = dp(d); return m ? `${MONTH[m - 1]}${dd ? ' ' + dd : ''}, ${y}` : String(y || ''); };
// a range: "526-534", "526--534", "526–534"; pages that hold a hyphen ("26-11 – 26-15") keep it when the range
// is written with an en dash, a double hyphen or a spaced hyphen
const pages = p => {
  if (!p) return '';
  const d = STYLE === 'abnt' ? '-' : '–', s = String(p);
  const sep = s.match(/\s*(?:–|--)\s*|\s+-\s+/);
  if (sep) return s.split(sep[0]).map(x => x.trim()).join(d);
  return (s.match(/-/g) || []).length === 1 ? s.replace('-', d) : s;
};
const manyPages = p => /[-–,]/.test(String(p || ''));
const edNum = e => String(e || '').match(/^\d+/)?.[0];
const ordinal = n => n + (/1[123]$/.test(n) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n.at(-1)] || 'th'));
const edition = e => { if (!e) return ''; const n = edNum(e); return n ? (n === '1' ? '' : ordinal(n) + ' ed.') : esc(e); };
const url = u => esc(u);

// author-year labels, with a/b suffixes for the same name(s) and year
const nameKey = r => authorsOf(r).map(family).join('|');
const suffix = {};
if (AUTHOR_DATE) {
  const groups = {};
  for (const r of REFS) (groups[nameKey(r) + '#' + year(r)] ||= []).push(r);
  for (const g of Object.values(groups)) if (g.length > 1) {
    g.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    g.forEach((r, i) => { suffix[r.id] = 'abcdefghijklmnopqrstuvwxyz'[i]; });
  }
}
const yearOf = r => year(r) + (suffix[r.id] || '');

// in-text name part.
//   acm  "Sims", "Sims and Smith", "Sims et al." (from three)
//   abnt "Sims", "Sims; Smith", "Sims et al." (from four; NBR 10520:2023 allows et al. from four authors)
//   apa  "Sims", "Sims & Smith", "Sims et al." (from three); narrative "Sims and Smith"
//   ieee "Sims", "Sims and Smith", "Sims et al." (narrative only; the citation itself is a number)
//   sbc  "Sims", "Sims and Smith", "Sims et al." (from three; sbc.bst writes "and" in Portuguese papers too)
const shortTitle = r => esc((r.title || r.id).split(/[:.]/)[0]);
function citeNames(r, narrative = false) {
  const A = authorsOf(r).map(family);
  if (!A.length) return STYLE === 'apa' ? `<i>${shortTitle(r)}</i>` : shortTitle(r);
  const etal = STYLE === 'abnt' ? ' <i>et al.</i>' : ' et al.';
  if (STYLE === 'abnt') {
    if (A.length >= 4) return esc(A[0]) + etal;
    return narrative && A.length > 1 ? A.slice(0, -1).map(esc).join(', ') + ' e ' + esc(A.at(-1)) : A.map(esc).join('; ');
  }
  if (A.length >= 3) return esc(A[0]) + etal;
  const and = STYLE === 'apa' && !narrative ? ' &amp; ' : ' and ';
  return A.map(esc).join(and);
}

// ---------------------------------------------------------------- numbers
// {{key}} or {{a.b}} is replaced by that value from the figures' numbers.json (--numbers, default fig/numbers.json
// beside the source), so numbers that change between runs (timings) stay equal in the text and the figures.
{
  const nf = opt('--numbers', path.join(dir, 'fig', 'numbers.json'));
  const N = fs.existsSync(nf) ? JSON.parse(fs.readFileSync(nf, 'utf8')) : null;
  html = html.replace(/\{\{([\w.\-]+)\}\}/g, (m, key) => {
    const v = N && key.split('.').reduce((o, k) => (o == null ? o : o[k]), N);
    if (v == null || typeof v === 'object') { warn.push(`no number {{${key}}}` + (N ? '' : ` (no ${path.relative(process.cwd(), nf)})`)); return m; }
    return esc(typeof v === 'number' && v < 0 ? '−' + String(-v) : v);   // a real minus sign
  });
}

// ---------------------------------------------------------------- citations
const cited = new Set();
const order = {};          // ieee: the number of each reference, by first citation
function resolve(key) {
  const r = byId[key];
  if (!r) { warn.push('no reference for @' + key); return null; }
  if (!cited.has(key)) { cited.add(key); order[key] = cited.size; }
  return r;
}
// IEEE numbers: [1], [3]; a run of three or more becomes [2]–[4]
function ieeeNumbers(items) {
  const withLoc = items.filter(p => p.loc), plain = [...new Set(items.filter(p => !p.loc).map(p => order[p.key]))].sort((a, b) => a - b);
  const runs = [];
  for (const n of plain) { const r = runs.at(-1); if (r && n === r[1] + 1) r[1] = n; else runs.push([n, n]); }
  const parts = runs.flatMap(([a, b]) => b - a >= 2 ? [`[${a}]–[${b}]`] : a === b ? [`[${a}]`] : [`[${a}]`, `[${b}]`]);
  return [...parts, ...withLoc.map(p => `[${order[p.key]}, ${esc(p.loc)}]`)].join(', ');
}
html = html.replace(/\[(!?)((?:-?@[\w:.\-]+(?:,\s*[^;\]]+)?)(?:;\s*@[\w:.\-]+(?:,\s*[^;\]]+)?)*)\]/g, (m, narr, body) => {
  const parts = body.split(/;\s*/).map(p => {
    const mm = p.match(/^-?@([\w:.\-]+)(?:,\s*(.+))?$/);
    return mm ? { key: mm[1], loc: mm[2] } : null;
  }).filter(Boolean);
  const items = parts.map(p => ({ ...p, r: resolve(p.key) })).filter(p => p.r);
  if (!items.length) return m;
  const loc = p => p.loc ? ', ' + esc(p.loc) : '';
  if (STYLE === 'ieee') {
    if (narr) return items.map(p => `${citeNames(p.r, true)} ${ieeeNumbers([p])}`).join(', ');
    return ieeeNumbers(items);
  }
  if (narr) {
    const one = p => STYLE === 'acm' || STYLE === 'sbc' ? `${citeNames(p.r, true)} [${yearOf(p.r)}${loc(p)}]` : `${citeNames(p.r, true)} (${yearOf(p.r)}${loc(p)})`;
    return items.map(one).join(', ');
  }
  const groups = [];
  for (const p of items) {
    const g = groups.at(-1);
    if (g && nameKey(g[0].r) === nameKey(p.r) && nameKey(p.r)) g.push(p); else groups.push([p]);
  }
  const years = g => g.map(p => `${yearOf(p.r)}${loc(p)}`).join(', ');
  if (STYLE === 'acm') return '[' + groups.map(g => `${citeNames(g[0].r)} ${years(g)}`).join('; ') + ']';
  // sbc (\cite{a,b} with sbc.bst): every work with its own name, "[Knuth 1984, Boulic and Renault 1991]"
  if (STYLE === 'sbc') return '[' + items.map(p => `${citeNames(p.r)} ${yearOf(p.r)}${loc(p)}`).join(', ') + ']';
  return '(' + groups.map(g => `${citeNames(g[0].r)}, ${years(g)}`).join('; ') + ')';
});

// ---------------------------------------------------------------- figures, tables
const roman = n => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  .reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
const L = {
  acm: { figure: 'Figure', table: 'Table' },
  abnt: { figure: 'Figura', table: 'Tabela', source: 'Fonte' },
  ieee: { figure: 'Fig.', table: 'Table' },
  apa: { figure: 'Figure', table: 'Table', note: 'Note' },
  sbc: PT ? { figure: 'Figura', table: 'Tabela' } : { figure: 'Figure', table: 'Table' },
}[STYLE];
const num = {}; let nf = 0, nt = 0;
html = html.replace(/<(figure|table)\b([^>]*)\bid="([^"]+)"([^>]*)>/g, (m, tag, a, id, b) => {
  num[id] = tag === 'figure' ? { label: L.figure, n: ++nf, shown: String(nf) } : { label: L.table, n: ++nt, shown: STYLE === 'ieee' ? roman(nt) : String(nt) };
  return m;
});
const sourceOf = (a, b) => ((a + b).match(/data-source="([^"]*)"/) || [])[1];
// captions: figures
html = html.replace(/<figure\b([^>]*)\bid="([^"]+)"([^>]*)>([\s\S]*?)<\/figure>/g, (m, a, id, b, inner) => {
  const k = num[id]; if (!k) return m;
  const capM = inner.match(/<figcaption>([\s\S]*?)<\/figcaption>/);
  if (!capM) { warn.push(`figure #${id} has no caption`); return m; }
  const rest = inner.replace(capM[0], ''), cap = capM[1].trim(), src = sourceOf(a, b);
  const open = `<figure${a} id="${id}"${b}>`;
  if (STYLE === 'abnt')
    return `${open}<figcaption class="cap">${k.label} ${k.shown} – ${cap}</figcaption>${rest}<p class="fonte">${L.source}: ${src || 'elaborada pelo autor.'}</p></figure>`;
  if (STYLE === 'apa')
    return `${open}<figcaption class="cap"><b>${k.label} ${k.shown}</b><span class="ftitle">${cap}</span></figcaption>${rest}${src ? `<p class="fonte"><i>${L.note}.</i> ${src}</p>` : ''}</figure>`;
  if (STYLE === 'ieee' || STYLE === 'sbc') return `${open}${rest}<figcaption>${k.label} ${k.shown}. ${cap}</figcaption></figure>`;
  return `${open}${rest}<figcaption><b>${k.label} ${k.shown}:</b> ${cap}</figcaption></figure>`;
});
// captions: tables (<caption> stays first)
html = html.replace(/<table\b([^>]*)\bid="([^"]+)"([^>]*)>([\s\S]*?)<\/table>/g, (m, a, id, b, inner) => {
  const k = num[id]; if (!k) return m;
  const capM = inner.match(/<caption>([\s\S]*?)<\/caption>/);
  if (!capM) { warn.push(`table #${id} has no caption`); return m; }
  const cap = capM[1].trim(), src = sourceOf(a, b), open = `<table${a} id="${id}"${b}>`;
  if (STYLE === 'abnt')
    return `<div class="tablewrap">${open}${inner.replace(capM[0], `<caption>${k.label} ${k.shown} – ${cap}</caption>`)}</table><p class="fonte">${L.source}: ${src || 'elaborada pelo autor.'}</p></div>`;
  if (STYLE === 'apa')
    return `<div class="tablewrap">${open}${inner.replace(capM[0], `<caption><b>${k.label} ${k.shown}</b><span class="ftitle">${cap}</span></caption>`)}</table>${src ? `<p class="fonte"><i>${L.note}.</i> ${src}</p>` : ''}</div>`;
  if (STYLE === 'sbc') return `${open}${inner.replace(capM[0], `<caption>${k.label} ${k.shown}. ${cap}</caption>`)}</table>`;
  if (STYLE === 'ieee') return `${open}${inner.replace(capM[0], `<caption>${k.label.toUpperCase()} ${k.shown}<span class="ftitle">${cap}</span></caption>`)}</table>`;
  return `${open}${inner.replace(capM[0], `<caption><b>${k.label} ${k.shown}:</b> ${cap}</caption>`)}</table>`;
});
html = html.replace(/\[#([\w\-]+)\]/g, (m, id) => {
  const k = num[id];
  if (!k) { warn.push('no figure or table #' + id); return m; }
  return `<a href="#${id}">${k.label}&nbsp;${k.shown}</a>`;
});

// ---------------------------------------------------------------- references
const tidy = s => s.replace(/(?<!\.)\.((?:<\/[ib]>)?)\s*\.(?!\.)/g, '.$1').replace(/\s+([.,])/g, '$1').replace(/ {2,}/g, ' ').trim();
const doiUrl = r => r.DOI ? `https://doi.org/${esc(r.DOI)}` : '';
const end = s => /[.?!][”"]?$/.test(s.replace(/<\/?[ib]>/g, '').trim()) ? s.trim() : s.trim() + '.';

// ACM (the 1990s SIGGRAPH reference list): "Sims, K. 1994. Title. In Proceedings…, ACM, 15–22."
function acmRef(r) {
  const A = authorsOf(r);
  const cut = A.length > 10;
  const nm = (a, i) => a.literal ? esc(a.literal) : i === 0 ? `${esc(family(a))}, ${initials(a.given)}` : `${initials(a.given)} ${esc(family(a))}`;
  const names = (cut ? A.slice(0, 10) : A).map(nm);
  let who = cut ? names.join(', ') + ', et al.' : names.length > 2 ? names.slice(0, -1).join(', ') + ', and ' + names.at(-1)
    : names.join(' and ');
  if (!r.author && r.editor && who) who += A.length > 1 ? ', Eds.' : ', Ed.';
  const t = esc(r.title || ''), c = esc(r['container-title'] || '');
  const pub = r.publisher && !(A.length === 1 && A[0].literal === r.publisher) ? esc(r.publisher) : '';
  let s = who ? `${end(who)} ${yearOf(r)}. ` : `${yearOf(r)}. `;
  const ed = edition(r.edition);
  switch (r.type) {
    case 'book': s += `<i>${t}</i>.${ed ? ' ' + ed : ''} ${pub}.`; break;
    case 'article-journal': s += `${t}. <i>${c}</i> ${r.volume || ''}${r.issue ? ', ' + r.issue : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    case 'paper-conference': s += `${t}. In <i>${c || esc(r['event-title'] || '')}</i>${pub ? ', ' + pub : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    case 'chapter': s += `${t}. In <i>${c}</i>${pub ? ', ' + pub : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    case 'thesis': s += `<i>${t}</i>. ${esc(r.genre || 'Ph.D. Dissertation')}. ${pub}.`; break;
    case 'report': s += `<i>${t}</i>. ${esc(r.genre || 'Technical Report')}${r.number ? ' ' + esc(r.number) : ''}. ${pub}.`; break;
    case 'standard': s += `<i>${r.number ? esc(r.number) + ': ' : ''}${t}</i>. ${pub}.`; break;
    case 'software': s += `<i>${t}</i>${r.version ? ` (version ${esc(r.version)})` : ''}. ${pub}.`; break;
    default: s += `<i>${t}</i>.${pub ? ' ' + pub + '.' : ''}`;
  }
  if (r.DOI) s += ' ' + doiUrl(r);
  else if (r.URL) s += r.accessed ? ` Retrieved ${longDate(r.accessed)} from ${url(r.URL)}` : ` ${url(r.URL.replace(/^https?:\/\//, ''))}`;
  return tidy(s);
}

// SBC (sbc.bst, an apalike): "Knuth, D. E. (1984). <i>The TeX Book</i>. Addison-Wesley, 15th edition."
//   "Smith, A. and Jones, B. (1999). On the complexity of computing. In Smith-Jones, A. B., editor,
//    <i>Advances in Computer Science</i>, pages 555–566. Publishing Press."
function sbcRef(r) {
  const nm = a => a.literal ? esc(a.literal) : `${esc(family(a))}, ${initials(a.given)}`;
  const list = A => A.length > 2 ? A.slice(0, -1).map(nm).join(', ') + ', and ' + nm(A.at(-1)) : A.map(nm).join(' and ');
  const A = authorsOf(r), E = r.editor || [];
  const t = esc(r.title || ''), c = esc(r['container-title'] || r['event-title'] || '');
  const pub = r.publisher && !(A.length === 1 && A[0].literal === r.publisher) ? esc(r.publisher) : '';
  const place = r['publisher-place'] ? esc(r['publisher-place']) : '';
  const n = edNum(r.edition), ed = n ? (n === '1' ? '' : `${ordinal(n)} edition`) : r.edition ? esc(r.edition) : '';
  const pg = r.page ? (/[-–]/.test(r.page) ? 'pages ' : 'page ') + pages(r.page) : '';
  const join = (...x) => x.filter(Boolean).join(', ');
  const eds = E.length && r.author ? `${list(E)}, ${E.length > 1 ? 'editors' : 'editor'}, ` : '';
  let s = A.length ? `${end(list(A))} (${yearOf(r)}). ` : `${yearOf(r)}. `;
  if (!r.author && E.length) s = `${list(E)}, ${E.length > 1 ? 'editors' : 'editor'} (${yearOf(r)}). `;
  switch (r.type) {
    case 'book': s += `<i>${t}</i>. ${join(place ? `${place}: ${pub}` : pub, ed)}.`; break;
    case 'article-journal': s += `${t}. <i>${c}</i>${r.volume ? ', ' + esc(r.volume) : ''}${r.issue ? `(${esc(r.issue)})` : ''}${r.page ? (r.volume ? ':' : ', ') + pages(r.page) : ''}.`; break;
    case 'paper-conference': case 'chapter':
      s += `${t}. In ${eds}<i>${c}</i>${pg ? ', ' + pg : ''}${place ? ', ' + place : ''}. ${pub}.`; break;
    case 'thesis': s += `<i>${t}</i>. ${join(esc(r.genre || 'PhD thesis'), pub, place)}.`; break;
    case 'report': s += `${t}. ${join(esc(r.genre || 'Technical Report') + (r.number ? ' ' + esc(r.number) : ''), pub, place)}.`; break;
    case 'standard': s += `<i>${r.number ? esc(r.number) + ': ' : ''}${t}</i>. ${join(pub, place)}.`; break;
    case 'software': s += `<i>${t}</i>${r.version ? ` (version ${esc(r.version)})` : ''}. ${pub}.`; break;
    default: s += `<i>${t}</i>.${pub ? ' ' + pub + '.' : ''}`;
  }
  if (r.DOI) s += ' ' + doiUrl(r) + '.';
  else if (r.URL) s += ` ${url(r.URL)}${r.accessed ? `. Accessed ${longDate(r.accessed)}` : ''}.`;
  return tidy(s);
}

// NBR 6023:2025: SOBRENOME, Prenome; ... Título em destaque. Local: Editora, ano.
function abntRef(r) {
  const A = authorsOf(r);
  const nm = a => a.literal ? esc(a.literal.toUpperCase()) : `${esc(family(a).toUpperCase())}${a.given ? ', ' + esc(a.given) : ''}`;
  let who = A.length >= 4 ? nm(A[0]) + ' <i>et al.</i>' : A.map(nm).join('; ');
  if (!r.author && r.editor && who) who += ' (org.)';
  const head = who ? end(who) + ' ' : '';
  const local = r['publisher-place'] ? esc(r['publisher-place']) : '[<i>S. l.</i>]';
  const ed = r.publisher ? esc(r.publisher) : '[<i>s. n.</i>]';
  const yy = yearOf(r);
  // the title stops at the first colon; the rest is the subtitle, not in bold
  const title = String(r.title || ''), colon = title.search(/:\s+/);
  const [tit, sub] = colon < 0 ? [title, ''] : [title.slice(0, colon), title.slice(colon).replace(/^:\s+/, '')];
  const T = esc(tit) + (sub ? ': ' + esc(sub) : '');
  const B = `<b>${esc(tit)}</b>${sub ? ': ' + esc(sub) : ''}`;
  const d = dp(r.issued);
  const mes = d[1] ? MES[d[1] - 1] + ' ' : '';
  const edn = edNum(r.edition) ? (edNum(r.edition) === '1' ? '' : edNum(r.edition) + '. ed. ') : r.edition ? esc(r.edition) + '. ' : '';
  let s = head;
  switch (r.type) {
    case 'book':
      s += `${B}. ${edn}${local}: ${ed}, ${yy}.`; break;
    case 'article-journal':
      s += `${T}. <b>${esc(r['container-title'] || '')}</b>${r['publisher-place'] ? ', ' + esc(r['publisher-place']) : ''}` +
        `${r.volume ? ', v. ' + esc(r.volume) : ''}${r.issue ? ', n. ' + esc(r.issue) : ''}${r.page ? ', p. ' + pages(r.page) : ''}, ${mes}${yy}.`; break;
    case 'paper-conference': {
      const ev = esc((r['event-title'] || r['container-title'] || '').toUpperCase());
      const evPlace = r['event-place'] ? ', ' + esc(r['event-place']) : '';
      s += `${T}. <i>In</i>: ${ev}, ${year(r)}${evPlace}. <b>${esc(r['container-title'] || 'Proceedings')}</b> [...]. ${local}: ${ed}, ${yy}.${r.page ? ' p. ' + pages(r.page) + '.' : ''}`;
      break;
    }
    case 'chapter': {
      const E = (r.editor || []).map(nm).join('; ');
      s += `${T}. <i>In</i>: ${E ? E + ' (org.). ' : ''}<b>${esc(r['container-title'] || '')}</b>. ${local}: ${ed}, ${yy}.${r.page ? ' p. ' + pages(r.page) + '.' : ''}`;
      break;
    }
    case 'thesis':
      s += `${B}. ${yy}. ${esc(r.genre || 'Tese')} – ${esc(r.publisher || '')}, ${esc(r['publisher-place'] || '')}, ${yy}.`; break;
    // normas técnicas: ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. NBR 6023: título. Rio de Janeiro: ABNT, 2025.
    case 'standard':
      s += `<b>${esc(r.number || '')}</b>${r.number ? ': ' : ''}${T}. ${local}: ${ed}, ${yy}.`; break;
    // legislação: BRASIL. Lei nº 9.610, de 19 de fevereiro de 1998. Ementa. Diário Oficial da União: seção 1, Brasília, DF, p. 3, 20 fev. 1998.
    case 'legislation': {
      const pubd = r['container-title'] ? ` <b>${esc(r['container-title'])}</b>${r.section ? ': ' + esc(r.section) : ''}, ${esc(r['publisher-place'] || '')}${r.page ? ', p. ' + pages(r.page) : ''}, ${d[2] ? d[2] + ' ' : ''}${mes}${d[0] || ''}.` : '';
      s += `${T}.${r.note ? ' ' + end(esc(r.note)) : ''}${pubd}`; break;
    }
    // relatório técnico: AUTOR. Título. Local: Instituição, ano. (Relatório técnico, n. X).
    case 'report':
      s += `${B}. ${local}: ${ed}, ${yy}.${r.genre || r.number ? ` (${esc(r.genre || 'Relatório técnico')}${r.number ? ', n. ' + esc(r.number) : ''}).` : ''}`; break;
    // programa de computador: AUTOR. Título. Versão 2.1. Local: Editora, ano.
    case 'software':
      s += `${B}. ${r.version ? 'Versão ' + esc(r.version) + '. ' : ''}${r['publisher-place'] ? local + ': ' : ''}${r.publisher ? ed + ', ' : ''}${yy}.`; break;
    default:   // webpage, dataset…
      s += `${B}. ${r['publisher-place'] ? esc(r['publisher-place']) + ': ' : ''}${r.publisher ? ed + ', ' : ''}${yy}.`;
  }
  // NBR 6023:2025: the DOI as a full address; "Acesso em" is required only for content that may change or go
  // away (web pages), and kept for any other online document that has an access date
  if (r.DOI) s += ` DOI: ${doiUrl(r)}.`;
  if (r.URL && !(r.DOI && r.URL.includes(r.DOI))) {
    s += ` Disponível em: ${url(r.URL)}.`;
    const ac = dp(r.accessed);
    if (ac.length) s += ` Acesso em: ${ac[2] ? ac[2] + ' ' : ''}${MES[(ac[1] || 1) - 1]} ${ac[0]}.`;
    else if (r.type === 'webpage') warn.push(`@${r.id}: web page with no "accessed" date (NBR 6023:2025 asks "Acesso em" for content that can change)`);
  }
  return tidy(s);
}

// IEEE: [1] K. Sims, "Title," in Proc. ..., 1994, pp. 15–22, doi: ...
function ieeeRef(r) {
  const A = authorsOf(r);
  const nm = a => a.literal ? esc(a.literal) : `${initials(a.given)} ${esc(family(a))}`.trim();
  const who = A.length > 6 ? nm(A[0]) + ' <i>et al.</i>' : A.length > 2 ? A.slice(0, -1).map(nm).join(', ') + ', and ' + nm(A.at(-1)) : A.map(nm).join(' and ');
  const eds = !r.author && r.editor ? (A.length > 1 ? ', Eds.' : ', Ed.') : '';
  const t = esc(r.title || ''), c = esc(r['container-title'] || ''), place = esc(r['publisher-place'] || '');
  const pub = r.publisher && !(A.length === 1 && A[0].literal === r.publisher) ? esc(r.publisher) : '';
  const d = dp(r.issued), yy = d[0] || 'n.d.', mon = d[1] ? MON[d[1] - 1] + ' ' : '';
  const pp = r.page ? (manyPages(r.page) ? 'pp. ' : 'p. ') + pages(r.page) : '';
  const ed = edition(r.edition);
  const head = who ? who + eds + ', ' : '';
  const q = `“${t},”`;
  const at = [place, pub].filter(Boolean).join(': ');
  let s;
  switch (r.type) {
    case 'article-journal': s = `${head}${q} <i>${c}</i>, ${[r.volume && 'vol. ' + esc(r.volume), r.issue && 'no. ' + esc(r.issue), pp, mon + yy].filter(Boolean).join(', ')}`; break;
    case 'paper-conference': s = `${head}${q} in <i>${c || esc(r['event-title'] || '')}</i>, ${[r['event-place'] && esc(r['event-place']), yy, pp].filter(Boolean).join(', ')}`; break;
    case 'book': s = `${head}<i>${t}</i>${ed ? ', ' + ed : ''}. ${at}${at ? ', ' : ''}${yy}`; break;
    case 'chapter': s = `${head}${q} in <i>${c}</i>${r.editor ? ', ' + r.editor.map(nm).join(', ') + (r.editor.length > 1 ? ', Eds.' : ', Ed.') : ''} ${at}${at ? ', ' : ''}${yy}${pp ? ', ' + pp : ''}`; break;
    case 'thesis': s = `${head}${q} ${esc(r.genre || 'Ph.D. dissertation')}, ${[pub, place, yy].filter(Boolean).join(', ')}`; break;
    case 'report': s = `${head}${q} ${[pub, place].filter(Boolean).join(', ')}${pub || place ? ', ' : ''}${esc(r.genre || 'Tech. Rep.')}${r.number ? ' ' + esc(r.number) : ''}, ${mon}${yy}`; break;
    case 'standard': s = `<i>${t}</i>, ${r.number ? esc(r.number) + ', ' : ''}${yy}`; break;
    case 'software': s = `${head}<i>${t}</i>${r.version ? ` (version ${esc(r.version)})` : ''}. ${pub ? pub + ', ' : ''}${yy}`; break;
    default: s = `${head}“${t}.” ${pub ? pub + '. ' : ''}${d[0] ? mon + yy : ''}`;
  }
  s = end(s);
  if (r.DOI) s = s.replace(/\.$/, '') + `, doi: ${esc(r.DOI)}.`;
  else if (r.URL) {
    const ac = dp(r.accessed);
    s += `${ac.length ? ` Accessed: ${MON[(ac[1] || 1) - 1]} ${ac[2] ? ac[2] + ', ' : ''}${ac[0]}.` : ''} [Online]. Available: ${url(r.URL)}`;
  }
  return tidy(`<span class="n">[${order[r.id]}]</span> ` + s);
}

// APA 7: Sims, K. (1994). Title. In Proceedings (pp. 15–22). ACM. https://doi.org/…
function apaRef(r) {
  const A = authorsOf(r);
  const nm = a => a.literal ? esc(a.literal) : `${esc(family(a))}, ${initials(a.given)}`;
  let who = A.length > 20 ? A.slice(0, 19).map(nm).join(', ') + ', … ' + nm(A.at(-1))
    : A.length > 1 ? A.slice(0, -1).map(nm).join(', ') + ', &amp; ' + nm(A.at(-1)) : A.map(nm).join('');
  if (!r.author && r.editor && who) who += A.length > 1 ? ' (Eds.)' : ' (Ed.)';
  const d = dp(r.issued);
  const when = r.type === 'webpage' && d[1] ? `${d[0]}, ${MONTH[d[1] - 1]}${d[2] ? ' ' + d[2] : ''}` : String(yearOf(r));
  const t = esc(r.title || ''), c = esc(r['container-title'] || ''), pub = esc(r.publisher || '');
  const pubNotAuthor = pub && pub !== who.replace(/\.$/, '') ? pub + '.' : '';
  const pp = r.page ? `(${manyPages(r.page) ? 'pp.' : 'p.'} ${pages(r.page)})` : '';
  const edn = edNum(r.edition) && edNum(r.edition) !== '1' ? ` (${ordinal(edNum(r.edition))} ed.)` : '';
  // no author: the title takes the author's place, before the date
  const titled = (tt, extra = '') => who ? `${end(who)} (${when}). ${end(tt + extra)} ` : `${end(tt + extra)} (${when}). `;
  let s;
  switch (r.type) {
    case 'article-journal':
      s = `${titled(t)}<i>${c}</i>${r.volume ? `, <i>${esc(r.volume)}</i>` : ''}${r.issue ? `(${esc(r.issue)})` : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    case 'paper-conference':
    case 'chapter': {
      const en = (r.editor || []).map(a => a.literal ? esc(a.literal) : `${initials(a.given)} ${esc(family(a))}`);
      const E = r.editor && r.author ? (en.length > 2 ? en.slice(0, -1).join(', ') + ', &amp; ' + en.at(-1) : en.join(' &amp; ')) + (en.length > 1 ? ' (Eds.), ' : ' (Ed.), ') : '';
      s = `${titled(t)}In ${E}<i>${c || esc(r['event-title'] || '')}</i>${pp ? ' ' + pp : ''}. ${pubNotAuthor}`; break;
    }
    case 'book': s = `${titled(`<i>${t}</i>`, edn)}${pubNotAuthor}`; break;
    case 'thesis': s = `${titled(`<i>${t}</i>`, ` [${esc(r.genre || 'Doctoral dissertation')}${pub ? ', ' + pub : ''}]`)}`; break;
    case 'report': s = `${titled(`<i>${t}</i>`, r.number ? ` (${esc(r.genre || 'Report')} No. ${esc(r.number)})` : '')}${pubNotAuthor}`; break;
    case 'standard': s = `${titled(`<i>${t}</i>`, r.number ? ` (${esc(r.number)})` : '')}${pubNotAuthor}`; break;
    case 'software': s = `${titled(`<i>${t}</i>`, `${r.version ? ` (Version ${esc(r.version)})` : ''} [Computer software]`)}${pubNotAuthor}`; break;
    default: s = `${titled(`<i>${t}</i>`)}${pubNotAuthor}`;
  }
  if (r.DOI) s += ' ' + doiUrl(r);
  else if (r.URL) s += r.accessed && r.type === 'webpage' ? ` Retrieved ${longDate(r.accessed)}, from ${url(r.URL)}` : ' ' + url(r.URL);
  return tidy(s);
}

const sortKey = r => (STYLE === 'apa' && !authorsOf(r).length ? r.title : nameKey(r) || r.title || '').toLowerCase();
const list = [...cited].map(k => byId[k]).sort((a, b) => {
  if (STYLE === 'ieee') return order[a.id] - order[b.id];
  const x = sortKey(a).localeCompare(sortKey(b), STYLE === 'abnt' ? 'pt' : 'en');
  // undated: last in ACM and ABNT; first in APA ("n.d." precedes the dated works of the same author)
  const yk = r => /^\d/.test(String(yearOf(r))) ? String(yearOf(r)) : STYLE === 'apa' ? '0000' : '9999';
  return x || yk(a).localeCompare(yk(b));
});
const fmt = { acm: acmRef, abnt: abntRef, ieee: ieeeRef, apa: apaRef, sbc: sbcRef }[STYLE];
html = html.replace(/<ol class="refs"[^>]*>\s*<\/ol>/, `<ol class="refs">\n${list.map(r => `<li id="ref-${r.id}">${fmt(r)}</li>`).join('\n')}\n</ol>`);
for (const r of REFS) if (!cited.has(r.id)) warn.push(`@${r.id} is in the references but never cited`);

// ---------------------------------------------------------------- table of contents (ABNT academic work, NBR 6027)
// <nav class="sumario"></nav> lists the headings of the text (h2–h4 inside .body), numbered as the profile numbers
// them, each with an id; paper-pdf.mjs prints once, reads the PDF's outline and fills in the page numbers.
if (/<nav class="sumario"[^>]*>\s*<\/nav>/.test(html)) {
  const entries = []; let c2 = 0, c3 = 0, c4 = 0, k = 0;
  const bodyStart = html.indexOf('<div class="body"');
  if (bodyStart < 0) warn.push('no <div class="body"> for the sumário');
  else html = html.slice(0, bodyStart) + html.slice(bodyStart).replace(/<(h[234])([^>]*)>([\s\S]*?)<\/\1>/g, (m, h, attrs, text) => {
    const nonum = /class="[^"]*nonum/.test(attrs);
    let n = '';
    if (!nonum) { if (h === 'h2') { c2++; c3 = c4 = 0; n = `${c2}`; } else if (h === 'h3') { c3++; c4 = 0; n = `${c2}.${c3}`; } else { c4++; n = `${c2}.${c3}.${c4}`; } }
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1] || `sec-${++k}`;
    entries.push({ h, n, id, text: text.replace(/<[^>]+>/g, '').trim() });
    return /\bid="/.test(attrs) ? m : `<${h}${attrs} id="${id}">${text}</${h}>`;
  });
  const lis = entries.map(e => `<li class="${e.h}${e.n ? '' : ' nonum'}"><a href="#${e.id}"><span class="sn">${e.n}</span><span class="st">${esc(e.text)}</span><span class="pg" data-for="${e.id}"></span></a></li>`);
  html = html.replace(/<nav class="sumario"([^>]*)>\s*<\/nav>/, `<nav class="sumario"$1><ol>\n${lis.join('\n')}\n</ol></nav>`);
}

// abstract length: NBR 6028:2021 asks 100–250 words in articles and 150–500 in academic work; IEEE 150–250;
// APA up to 250; SIGGRAPH abstracts run ~150–250; SBC "not more than 10 lines" each (about 140 words at 12 pt)
const academic = /<section class="(?:[^"]*\s)?(capa|folha-rosto)\b/.test(html);
for (const m of html.matchAll(/<section class="(abstract|resumo)[^"]*"[^>]*>([\s\S]*?)<\/section>/g)) {
  const text = m[2].replace(/<h2[\s\S]*?<\/h2>/, '').replace(/<p class="keywords[\s\S]*?<\/p>/, '').replace(/<[^>]+>/g, ' ');
  const n = text.split(/\s+/).filter(w => /\w/.test(w)).length;
  const [lo, hi] = { acm: [100, 300], abnt: academic ? [150, 500] : [100, 250], ieee: [150, 250], apa: [100, 250], sbc: [50, 140] }[STYLE];
  console.log(`  ${m[1]}: ${n} words`);
  if (n < lo || n > hi) warn.push(`${m[1]} has ${n} words (aim ${lo}–${hi})`);
}

// the style sheet travels with the paper: profiles/<style>/paper.css -> <out dir>/paper.css
const kit = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
fs.copyFileSync(path.join(kit, 'profiles', STYLE, 'paper.css'), path.join(path.dirname(path.resolve(out)), 'paper.css'));

html = html.replace(/<html([^>]*)>/, (m, a) => /data-style/.test(a) ? m : `<html${a} data-style="${STYLE}">`);
fs.writeFileSync(out, html);
console.log(`${path.relative(process.cwd(), out)}: style ${STYLE}, ${nf} figures, ${nt} tables, ${cited.size} references cited`);
for (const w of warn) console.log('  warn: ' + w);
process.exit(warn.some(w => w.startsWith('no ')) ? 1 : 0);
