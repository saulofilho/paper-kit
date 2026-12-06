#!/usr/bin/env node
// paper-kit build: turn a paper source into the page that is printed.
//
//   node tools/build.mjs <paper.src.html> [-o index.html] [--refs refs.json] [--style acm|abnt]
//
// The source is plain HTML with four small markups, resolved here:
//   [@key]  [@key, p. 15]  [@a; @b]    a parenthetical citation
//   [!@key]                            a narrative citation: "Sims [1994]" (acm) / "Sims (1994)" (abnt)
//   [#id]                              "Figure 3" / "Table 2" / "Figura 3" / "Tabela 2", for <figure id> or <table id>
//   <ol class="refs"></ol>             filled with the references actually cited, in the style's order and format
// Figures and tables are numbered in document order. Their captions get the style's label: ACM puts
// "<b>Figure N:</b>" in front of the <figcaption>; ABNT moves the caption above the figure as "Figura N – ..." and
// adds "Fonte: ..." below from data-source (default: "Elaborada pelo autor" in the source's language).
// The style comes from --style, else <meta name="paper-style" content="...">, else acm.
// References: CSL-JSON (an array; the format Zotero, Crossref and doi.org export). No dependencies.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
if (!argv.length || argv.includes('-h')) {
  console.log(fs.readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 17).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(argv.length ? 0 : 2);
}
const opt = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const src = argv.find((a, i) => !a.startsWith('-') && !['-o', '--refs', '--style', '--numbers'].includes(argv[i - 1]));
const dir = path.dirname(path.resolve(src));
let html = fs.readFileSync(src, 'utf8');
const metaStyle = (html.match(/<meta\s+name="paper-style"\s+content="([^"]+)"/) || [])[1];
const STYLE = (opt('--style', metaStyle || 'acm')).toLowerCase();
if (!['acm', 'abnt'].includes(STYLE)) { console.error('unknown style ' + STYLE + ' (acm, abnt)'); process.exit(2); }
const out = opt('-o', path.join(dir, 'index.html'));
const refsFile = opt('--refs', fs.existsSync(path.join(dir, 'refs.json')) ? path.join(dir, 'refs.json') : null);
const REFS = refsFile ? JSON.parse(fs.readFileSync(refsFile, 'utf8')) : [];
const byId = Object.fromEntries(REFS.map(r => [r.id, r]));
const warn = [];

// ---------------------------------------------------------------- names, dates
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const year = r => (r.issued && r.issued['date-parts'] && r.issued['date-parts'][0][0]) || (STYLE === 'abnt' ? '[s. d.]' : 'n.d.');
const authorsOf = r => r.author || r.editor || [];
const family = a => a.family || a.literal || '';
const initials = g => (g || '').split(/[\s.]+/).filter(Boolean).map(p => p.split('-').map(q => q[0] + '.').join('-')).join(' ');
const MES = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const MON = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
// a range: "526-534", "526--534", "526–534"; pages that hold a hyphen ("26-11 – 26-15") keep it when the range
// is written with an en dash, a double hyphen or a spaced hyphen
const pages = p => {
  if (!p) return '';
  const d = STYLE === 'abnt' ? '-' : '–', s = String(p);
  const sep = s.match(/\s*(?:–|--)\s*|\s+-\s+/);
  if (sep) return s.split(sep[0]).map(x => x.trim()).join(d);
  return (s.match(/-/g) || []).length === 1 ? s.replace('-', d) : s;
};

// author-year labels, with a/b suffixes for the same name(s) and year
const nameKey = r => authorsOf(r).map(family).join('|');
const suffix = {};
{
  const groups = {};
  for (const r of REFS) (groups[nameKey(r) + '#' + year(r)] ||= []).push(r);
  for (const g of Object.values(groups)) if (g.length > 1) {
    g.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    g.forEach((r, i) => { suffix[r.id] = 'abcdefghijklmnopqrstuvwxyz'[i]; });
  }
}
const yearOf = r => year(r) + (suffix[r.id] || '');

// in-text name part: acm "Sims", "Sims and Smith", "Sims et al."; abnt the same with "e", per NBR 10520:2023
// (upper and lower case in the text; four or more authors may be "et al.")
function citeNames(r) {
  const A = authorsOf(r).map(family);
  if (!A.length) return esc((r.title || r.id).split(/[:.]/)[0]);
  const and = STYLE === 'abnt' ? '; ' : ' and ';
  if (STYLE === 'abnt') {
    if (A.length >= 4) return esc(A[0]) + ' <i>et al.</i>';
    return A.map(esc).join(and);
  }
  if (A.length >= 3) return esc(A[0]) + ' et al.';
  return A.map(esc).join(and);
}
function citeNarrative(r) {   // "Sims and Smith" / "Sims e Smith"
  const A = authorsOf(r).map(family);
  if (STYLE === 'abnt') {
    if (A.length >= 4) return esc(A[0]) + ' <i>et al.</i>';
    return A.length > 1 ? A.slice(0, -1).map(esc).join(', ') + ' e ' + esc(A.at(-1)) : citeNames(r);
  }
  return citeNames(r);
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
function resolve(key) {
  const r = byId[key];
  if (!r) { warn.push('no reference for @' + key); return null; }
  cited.add(key);
  return r;
}
html = html.replace(/\[(!?)((?:-?@[\w:.\-]+(?:,\s*[^;\]]+)?)(?:;\s*@[\w:.\-]+(?:,\s*[^;\]]+)?)*)\]/g, (m, narr, body) => {
  const parts = body.split(/;\s*/).map(p => {
    const mm = p.match(/^-?@([\w:.\-]+)(?:,\s*(.+))?$/);
    return mm ? { key: mm[1], loc: mm[2] } : null;
  }).filter(Boolean);
  const items = parts.map(p => ({ ...p, r: resolve(p.key) })).filter(p => p.r);
  if (!items.length) return m;
  const loc = p => p.loc ? ', ' + esc(p.loc) : '';
  if (narr) {
    const one = p => STYLE === 'abnt' ? `${citeNarrative(p.r)} (${yearOf(p.r)}${loc(p)})` : `${citeNarrative(p.r)} [${yearOf(p.r)}${loc(p)}]`;
    return items.map(one).join(STYLE === 'abnt' ? ', ' : ', ');
  }
  const groups = [];
  for (const p of items) {
    const g = groups.at(-1);
    if (g && nameKey(g[0].r) === nameKey(p.r) && nameKey(p.r)) g.push(p); else groups.push([p]);
  }
  const years = g => g.map(p => `${yearOf(p.r)}${loc(p)}`).join(', ');
  if (STYLE === 'abnt') return '(' + groups.map(g => `${citeNames(g[0].r)}, ${years(g)}`).join('; ') + ')';
  return '[' + groups.map(g => `${citeNames(g[0].r)} ${years(g)}`).join('; ') + ']';
});

// ---------------------------------------------------------------- figures, tables
const L = STYLE === 'abnt' ? { figure: 'Figura', table: 'Tabela', chart: 'Gráfico', source: 'Fonte', self: 'elaborada pelo autor (2026).' }
                           : { figure: 'Figure', table: 'Table' };
const num = {}; let nf = 0, nt = 0;
html = html.replace(/<(figure|table)\b([^>]*)\bid="([^"]+)"([^>]*)>/g, (m, tag, a, id, b) => {
  num[id] = tag === 'figure' ? { label: L.figure, n: ++nf } : { label: L.table, n: ++nt };
  return m;
});
// captions: figures
html = html.replace(/<figure\b([^>]*)\bid="([^"]+)"([^>]*)>([\s\S]*?)<\/figure>/g, (m, a, id, b, inner) => {
  const k = num[id]; if (!k) return m;
  const capM = inner.match(/<figcaption>([\s\S]*?)<\/figcaption>/);
  if (!capM) { warn.push(`figure #${id} has no caption`); return m; }
  const rest = inner.replace(capM[0], '');
  const srcAttr = (a + b).match(/data-source="([^"]*)"/);
  if (STYLE === 'abnt') {
    const fonte = srcAttr ? srcAttr[1] : 'elaborada pelo autor.';
    return `<figure${a} id="${id}"${b}><figcaption class="cap">${k.label} ${k.n} – ${capM[1].trim()}</figcaption>${rest}` +
      `<p class="fonte">${L.source}: ${fonte}</p></figure>`;
  }
  return `<figure${a} id="${id}"${b}>${rest}<figcaption><b>${k.label} ${k.n}:</b> ${capM[1].trim()}</figcaption></figure>`;
});
// captions: tables (<caption> stays first; ABNT adds the source after the table)
html = html.replace(/<table\b([^>]*)\bid="([^"]+)"([^>]*)>([\s\S]*?)<\/table>/g, (m, a, id, b, inner) => {
  const k = num[id]; if (!k) return m;
  const capM = inner.match(/<caption>([\s\S]*?)<\/caption>/);
  if (!capM) { warn.push(`table #${id} has no caption`); return m; }
  const srcAttr = (a + b).match(/data-source="([^"]*)"/);
  if (STYLE === 'abnt') {
    const cap = `<caption>${k.label} ${k.n} – ${capM[1].trim()}</caption>`;
    const fonte = srcAttr ? srcAttr[1] : 'elaborada pelo autor.';
    return `<div class="tablewrap"><table${a} id="${id}"${b}>${inner.replace(capM[0], cap)}</table><p class="fonte">${L.source}: ${fonte}</p></div>`;
  }
  return `<table${a} id="${id}"${b}>${inner.replace(capM[0], `<caption><b>${k.label} ${k.n}:</b> ${capM[1].trim()}</caption>`)}</table>`;
});
html = html.replace(/\[#([\w\-]+)\]/g, (m, id) => {
  const k = num[id];
  if (!k) { warn.push('no figure or table #' + id); return m; }
  return `<a href="#${id}">${k.label}&nbsp;${k.n}</a>`;
});

// ---------------------------------------------------------------- references
const tidy = s => s.replace(/(?<!\.)\.((?:<\/[ib]>)?)\.(?!\.)/g, '.$1');
function acmRef(r) {
  const A = authorsOf(r);
  const cut = A.length > 10;
  const names = (cut ? A.slice(0, 10) : A).map((a, i) => i === 0 ? `${esc(family(a))}, ${initials(a.given)}` : `${initials(a.given)} ${esc(family(a))}`);
  const who = cut ? names.join(', ') + ', et al.' : names.length > 1 ? names.slice(0, -1).join(', ') + ', and ' + names.at(-1) : (names[0] || '');
  const t = esc(r.title || '');
  const c = r['container-title'] ? esc(r['container-title']) : '';
  let s = `${who}${who && !who.endsWith('.') ? ' ' : who ? ' ' : ''}${yearOf(r)}. `.replace('n.d.. ', 'n.d. ');
  switch (r.type) {
    case 'book': s += `<i>${t}</i>.${r.edition ? ' ' + esc(r.edition) + ' ed.' : ''} ${esc(r.publisher || '')}.`; break;
    case 'article-journal': s += `${t}. <i>${c}</i> ${r.volume || ''}${r.issue ? ', ' + r.issue : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    case 'paper-conference': s += `${t}. In <i>${c || esc(r['event-title'] || '')}</i>${r.publisher ? ', ' + esc(r.publisher) : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    case 'chapter': s += `${t}. In <i>${c}</i>${r.publisher ? ', ' + esc(r.publisher) : ''}${r.page ? ', ' + pages(r.page) : ''}.`; break;
    default: s += `<i>${t}</i>.${r.publisher ? ' ' + esc(r.publisher) + '.' : ''}`;
  }
  if (r.DOI) s += ` https://doi.org/${esc(r.DOI)}`;
  else if (r.URL) s += ` ${esc(r.URL.replace(/^https?:\/\//, ''))}`;
  return tidy(s.replace(/\s+\./g, '.').replace(/ ,/g, ','));
}

// NBR 6023: SOBRENOME, Prenome; ... Título em destaque. Local: Editora, ano.
function abntRef(r) {
  const A = authorsOf(r);
  const nm = a => a.literal ? esc(a.literal.toUpperCase()) : `${esc(family(a).toUpperCase())}${a.given ? ', ' + esc(a.given) : ''}`;
  let who = A.length >= 4 ? nm(A[0]) + ' <i>et al.</i>' : A.map(nm).join('; ');
  if (!r.author && r.editor && who) who += A.length > 1 ? ' (org.).' : ' (org.).';
  const head = who ? (who.endsWith('.') ? who + ' ' : who + '. ') : '';
  const local = esc(r['publisher-place'] || '[<i>S. l.</i>]');
  const ed = esc(r.publisher || '[<i>s. n.</i>]');
  const yy = yearOf(r);
  const [tit, sub] = String(r.title || '').split(/:\s+/, 2);
  const T = esc(tit) + (sub ? ': ' + esc(sub) : '');
  const dp = r.issued && r.issued['date-parts'] && r.issued['date-parts'][0];
  const mes = dp && dp[1] ? MES[dp[1] - 1] + ' ' : '';
  let s = head;
  switch (r.type) {
    case 'book':
      s += `<b>${esc(tit)}</b>${sub ? ': ' + esc(sub) : ''}. ${r.edition ? esc(r.edition) + '. ed. ' : ''}${local}: ${ed}, ${yy}.`; break;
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
      s += `<b>${esc(tit)}</b>${sub ? ': ' + esc(sub) : ''}. ${yy}. ${esc(r.genre || 'Tese')} – ${esc(r.publisher || '')}, ${esc(r['publisher-place'] || '')}, ${yy}.`; break;
    default:   // webpage, software, report, dataset…
      s += `<b>${esc(tit)}</b>${sub ? ': ' + esc(sub) : ''}. ${r['publisher-place'] ? esc(r['publisher-place']) + ': ' : ''}${r.publisher ? esc(r.publisher) + ', ' : ''}${yy}.`;
  }
  if (r.DOI) s += ` DOI: ${esc(r.DOI)}.`;
  if (r.URL) {
    s += ` Disponível em: ${esc(r.URL)}.`;
    const ac = r.accessed && r.accessed['date-parts'] && r.accessed['date-parts'][0];
    if (ac) s += ` Acesso em: ${ac[2] || ''} ${MES[(ac[1] || 1) - 1]} ${ac[0]}.`.replace('  ', ' ');
    else warn.push(`@${r.id}: URL with no "accessed" date (NBR 6023 asks for "Acesso em")`);
  }
  return tidy(s.replace(/\s{2,}/g, ' '));
}

const list = [...cited].map(k => byId[k]).sort((a, b) => {
  const x = (nameKey(a) || a.title || '').localeCompare(nameKey(b) || b.title || '', STYLE === 'abnt' ? 'pt' : 'en');
  const yk = r => /^\d/.test(String(yearOf(r))) ? String(yearOf(r)) : '9999';   // undated last
  return x || yk(a).localeCompare(yk(b));
});
const fmt = STYLE === 'abnt' ? abntRef : acmRef;
html = html.replace(/<ol class="refs"[^>]*>\s*<\/ol>/, `<ol class="refs">\n${list.map(r => `<li id="ref-${r.id}">${fmt(r)}</li>`).join('\n')}\n</ol>`);
for (const r of REFS) if (!cited.has(r.id)) warn.push(`@${r.id} is in the references but never cited`);

// abstract length: NBR 6028:2021 asks 100–250 words for articles; SIGGRAPH abstracts run ~150–250
for (const m of html.matchAll(/<section class="(abstract|resumo)[^"]*"[^>]*>([\s\S]*?)<\/section>/g)) {
  const text = m[2].replace(/<h2[\s\S]*?<\/h2>/, '').replace(/<p class="keywords[\s\S]*?<\/p>/, '').replace(/<[^>]+>/g, ' ');
  const n = text.split(/\s+/).filter(w => /\w/.test(w)).length;
  const [lo, hi] = STYLE === 'abnt' ? [100, 250] : [100, 300];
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
