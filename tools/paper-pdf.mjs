#!/usr/bin/env node
// Print a paper page to PDF with headless Chrome (no LaTeX, no npm packages).
//   node tools/paper-pdf.mjs <index.html | url> <out.pdf> [--no-page-numbers]
// The page size and margins come from the paper's CSS (@page): ACM, IEEE and APA print US Letter, ABNT prints A4.
// Page numbers go where each norm puts them. An ABNT academic work (<article class="trabalho">) numbers its own
// pages in CSS (counted from the folha de rosto, shown from the text) and, when it has <nav class="sumario">, is
// printed twice: the first PDF's outline gives the page of each heading, written into the sumário, then the
// final print. Reports the page count, broken images and script errors; exits 1 if any.
// Chrome: $CHROME, else the usual macOS / Linux locations.
import fs from 'node:fs';
import path from 'node:path';
import { openChrome, toUrl } from './chrome.mjs';

const args = process.argv.slice(2);
const [input, out] = args.filter(a => !a.startsWith('--'));
if (!input || !out) { console.log('usage: node tools/paper-pdf.mjs <index.html | url> <out.pdf> [--no-page-numbers]'); process.exit(2); }

const c = await openChrome();
await c.load(toUrl(input));
const broken = await c.ev('[...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute("src"))');
const numbers = !args.includes('--no-page-numbers');
const style = await c.ev('document.documentElement.dataset.style || "acm"');
const academic = await c.ev('!!document.querySelector("article.trabalho")');
// Page numbers, where each norm puts them:
//   acm, ieee: centred at the foot;  abnt (NBR 14724): top right, 2 cm from the top and right edges;
//   apa: top right, in the 1 in header margin;  abnt academic work: by its own CSS (@page textual);
//   sbc: none ("Page numbers must be suppressed").
const top = { abnt: ['1.55cm 2cm 0 0', '10px Times,serif'], apa: ['1.27cm 2.54cm 0 0', '12px Times,serif'] }[style];
const header = top ? `<div style="font:${top[1]};width:100%;padding:${top[0]};color:#000;text-align:right"><span class="pageNumber"></span></div>` : '<span></span>';
const footer = top ? '<span></span>' : '<div style="font:8px Helvetica,Arial,sans-serif;width:100%;text-align:center;color:#666"><span class="pageNumber"></span></div>';
const print = outline => c.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true,
  displayHeaderFooter: numbers && !academic && style !== 'sbc', headerTemplate: header, footerTemplate: footer, generateDocumentOutline: outline });

// ---- the PDF's outline: [{ title, page }] in document order (Chrome writes plain, uncompressed outline objects)
function pdfString(s) {
  if (s.startsWith('<')) {             // <FEFF...> UTF-16BE
    const hex = s.slice(1, -1).replace(/\s/g, '');
    const b = Buffer.from(hex, 'hex');
    if (b[0] === 0xfe && b[1] === 0xff) { let t = ''; for (let i = 2; i + 1 < b.length; i += 2) t += String.fromCharCode(b.readUInt16BE(i)); return t; }
    return b.toString('latin1');
  }
  return s.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (m, e) => /\d/.test(e) ? String.fromCharCode(parseInt(e, 8)) : ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }[e] ?? e));
}
function outline(buf) {
  const s = buf.toString('latin1'), obj = {};
  for (const m of s.matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) obj[m[1]] = m[2];
  // pages in order: walk the page tree from the root /Pages
  const pages = [];
  const root = Object.entries(obj).find(([, b]) => /\/Type\s*\/Pages/.test(b) && !/\/Parent/.test(b));
  const walk = n => {
    const b = obj[n] || '';
    if (/\/Type\s*\/Pages/.test(b)) for (const k of (b.match(/\/Kids\s*\[([^\]]*)\]/) || [, ''])[1].matchAll(/(\d+) 0 R/g)) walk(k[1]);
    else pages.push(n);
  };
  if (root) walk(root[0]);
  // outline items: depth first from the outline root's /First, following /Next
  const items = [];
  const cat = Object.values(obj).find(b => /\/Type\s*\/Catalog/.test(b)) || '';
  const top = (cat.match(/\/Outlines\s+(\d+) 0 R/) || [])[1];
  const visit = n => {
    for (let k = n; k; ) {
      const b = obj[k] || '';
      const t = b.match(/\/Title\s*(\((?:\\.|[^\\)])*\)|<[0-9A-Fa-f\s]*>)/);
      const d = b.match(/\/Dest\s*\[\s*(\d+) 0 R/);
      if (t && d) items.push({ title: pdfString(t[1]), page: pages.indexOf(d[1]) + 1 });
      const f = (b.match(/\/First\s+(\d+) 0 R/) || [])[1]; if (f) visit(f);
      k = (b.match(/\/Next\s+(\d+) 0 R/) || [])[1];
    }
  };
  if (top) visit((obj[top].match(/\/First\s+(\d+) 0 R/) || [])[1]);
  return items;
}

let pdf;
const sumario = academic && await c.ev('!!document.querySelector("nav.sumario .pg")');
if (sumario) {
  const first = await print(true);
  if (!first.result) { console.error('printToPDF failed: ' + JSON.stringify(first.error)); c.close(1); }
  const items = outline(Buffer.from(first.result.data, 'base64'));
  // the number shown is the physical page minus the capa (NBR 14724: count from the folha de rosto)
  const capa = await c.ev('document.querySelector("article.trabalho .capa") ? 1 : 0');
  const missing = await c.ev(`(() => {
    const items = ${JSON.stringify(items)}, norm = s => s.replace(/\\s+/g, ' ').trim().toLowerCase();
    let from = 0, miss = [];
    for (const pg of document.querySelectorAll('nav.sumario .pg')) {
      const h = document.getElementById(pg.dataset.for), want = norm(h.textContent);
      const i = items.findIndex((it, j) => j >= from && norm(it.title) === want);
      if (i < 0) { miss.push(want); continue; }
      pg.textContent = items[i].page - ${capa}; from = i + 1;
    }
    return miss;
  })()`);
  if (missing.length) console.log('  warn: sumário entries with no page: ' + missing.join('; '));
}
pdf = await print(false);
if (!pdf.result) { console.error('printToPDF failed: ' + JSON.stringify(pdf.error)); c.close(1); }
else {
  const buf = Buffer.from(pdf.result.data, 'base64');
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, buf);
  const pages = (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  const errors = c.errors;
  console.log(`${out}: ${pages} pages; broken images: ${broken.length ? broken.join(', ') : 'none'}; errors: ${errors.length ? errors.join('; ') : 'none'}`);
  c.close(broken.length || errors.length ? 1 : 0);
}
