#!/usr/bin/env node
// Every number in a paper needs a source. This lists the numbers in the built page that no source contains.
//   node tools/check-numbers.mjs <index.html> [--numbers fig/numbers.json] [--source file]... [--allow 16,48]
//                                [--ints] [--comma]
// Sources: fig/numbers.json beside the page (default) plus any --source files (test logs, source code,
// a README with measured values). A number in the text counts as sourced when a source has it as written,
// or a source value rounds to it at the decimals shown (7.86 -> 7.9), or its mantissa does (3.05e-05 -> 3.05).
// Skipped: section numbers, Figure/Table/Section labels, the reference list, citations' years, <code>, and
// numbers inside <script>/<style>. Decimals are always checked; whole numbers only with --ints (they are
// often counts the reader can see, like "16 voices"). --comma reads 0,31 as a decimal (default for lang="pt").
// Exits 1 if anything is unsourced, so `make paper` can run it.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const takes = ['--numbers', '--source', '--allow'];
const page = args.find((a, i) => !a.startsWith('--') && !takes.includes(args[i - 1]));
if (!page) {
  console.log(fs.readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 12).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(2);
}
const all = name => args.flatMap((a, i) => a === name ? [args[i + 1]] : []);
let html = fs.readFileSync(page, 'utf8');
const comma = args.includes('--comma') || /<html[^>]*lang="pt/.test(html);
const ints = args.includes('--ints');

// ---- the text a reader sees
const ent = { nbsp: ' ', minus: '-', times: '×', ndash: '–', mdash: '—', amp: '&', lt: '<', gt: '>', quot: '"', thinsp: ' ', deg: '°' };
html = html.replace(/<!--[\s\S]*?-->/g, ' ')
  .replace(/<(script|style|code|pre)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<ol class="refs"[\s\S]*?<\/ol>/, ' ')
  .replace(/<sup>([^<]*)<\/sup>/g, '^$1')
  .replace(/(<h[1-6][^>]*>\s*)\d+(\.\d+)*\.?/gi, '$1');                          // hand-numbered headings: 3.1 Title
let text = html.replace(/<[^>]+>/g, ' ')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ent[e] ?? ' '))
  .replace(/[−–]/g, '-').replace(/\s+/g, ' ');
// labels and structure, not data
text = text
  .replace(/\b(Figure|Fig\.|Table|Section|Figura|Tabela|Gráfico|Quadro|Seção|Capítulo|Chapter|Appendix|Equation|Eq\.)\s*\d+(\.\d+)*/gi, ' ')
  .replace(/\[[^\]]*\b(1[89]|20)\d\d[a-z]?[^\]]*\]/g, ' ')                       // [Sims 1994, p. 3]
  .replace(/\([^()]*\b(1[89]|20)\d\d[a-z]?(, ?p\. ?[\d\-–]+)?\)/g, ' ')          // (Sims, 1994)
  .replace(/\b[A-ZÀ-Ý][\wÀ-ÿ'-]+( et al\.)? \[(1[89]|20)\d\d[a-z]?\]/g, ' ');    // Sims [1994]

// ---- the sources
const nf = (() => { const i = args.indexOf('--numbers'); return i >= 0 ? args[i + 1] : path.join(path.dirname(page), 'fig', 'numbers.json'); })();
const values = [];
const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  else if (typeof v === 'number') values.push(v); else if (typeof v === 'string' && /^-?[\d.]+(e-?\d+)?$/.test(v)) values.push(+v); };
if (fs.existsSync(nf)) walk(JSON.parse(fs.readFileSync(nf, 'utf8')));
else console.log(`  (no ${nf})`);
let raw = '';
for (const f of all('--source')) {
  const s = fs.readFileSync(f, 'utf8'); raw += '\n' + s;
  for (const m of s.matchAll(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi)) values.push(+m[0]);
}
const allow = new Set(all('--allow').flatMap(a => a.split(',')).map(s => s.trim()));
const decimalsOf = s => (s.split('.')[1] || '').length;
function sourced(shown) {
  const v = Math.abs(+shown), d = decimalsOf(shown);
  if (allow.has(shown)) return true;
  for (const x0 of values) {
    const x = Math.abs(x0);
    if (Math.abs(x - v) < 1e-9) return true;
    if (Math.abs(+x.toFixed(d) - v) < 1e-9) return true;                         // rounded as shown
    if (x !== 0 && x < 1e-2) {                                                  // 3.05e-05 shown as 3.05×10^-5
      const e = Math.floor(Math.log10(x)), m = x / 10 ** e;
      if (Math.abs(+m.toFixed(d) - v) < 1e-9) return true;
    }
    if (Math.abs(+(x * 100).toFixed(d) - v) < 1e-9 && x <= 1) return true;      // 0.147 shown as 14.7 %
  }
  return d === 0 && raw.includes(shown);
}

// ---- the check
const re = comma ? /(?<![\w.,^])-?\d{1,3}(?:\.\d{3})*(?:,\d+)?(?![\w,]*\d)/g : /(?<![\w.^])-?\d+(?:,\d{3})*(?:\.\d+)?(?![\w.]*\d)/g;
const bad = new Map();
let checked = 0;
for (const m of text.matchAll(re)) {
  let s = m[0];
  s = comma ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const isInt = !s.includes('.');
  if (isInt && !ints) continue;
  if (isInt && /^(1[89]|20)\d\d$/.test(s.replace('-', ''))) continue;           // years
  checked++;
  if (sourced(s)) continue;
  const at = m.index, ctx = text.slice(Math.max(0, at - 50), at + m[0].length + 30).trim();
  if (!bad.has(s)) bad.set(s, ctx);
}
console.log(`${page}: ${checked} numbers checked against ${values.length} source values; ${bad.size} without a source`);
for (const [s, ctx] of bad) console.log(`  ${s.padEnd(8)} …${ctx}…`);
process.exit(bad.size ? 1 : 0);
