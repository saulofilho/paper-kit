#!/usr/bin/env node
// Print a paper page to PDF with headless Chrome (no LaTeX, no npm packages).
//   node tools/paper-pdf.mjs <index.html | url> <out.pdf> [--no-page-numbers]
// The page size and margins come from the paper's CSS (@page), so the ACM profile prints US Letter and the
// ABNT profile prints A4. Reports the page count, broken images and script errors; exits 1 if any.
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
// acm: centred at the foot; abnt (NBR 14724): top right corner, inside the 3 cm top margin
const style = await c.ev('document.documentElement.dataset.style || "acm"');
const num = s => `<div style="font:${s};width:100%;padding:${style === 'abnt' ? '1.55cm' : '0'} 2cm 0 3cm;color:#333;text-align:${style === 'abnt' ? 'right' : 'center'}"><span class="pageNumber"></span></div>`;
const pdf = await c.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: numbers,
  headerTemplate: style === 'abnt' ? num('10px Times,serif') : '<span></span>',
  footerTemplate: style === 'abnt' ? '<span></span>' : '<div style="font:8px Helvetica,Arial,sans-serif;width:100%;text-align:center;color:#666"><span class="pageNumber"></span></div>' });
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
