#!/usr/bin/env node
// Print a paper page to PDF with headless Chrome (no LaTeX, no npm packages).
//   node tools/paper-pdf.mjs <index.html | url> <out.pdf> [--no-page-numbers]
// The page size and margins come from the paper's CSS (@page), so the ACM profile prints US Letter and the
// ABNT profile prints A4. Reports the page count, broken images and script errors; exits 1 if any.
// Chrome: $CHROME, else the usual macOS / Linux locations.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const [input, out] = args.filter(a => !a.startsWith('--'));
if (!input || !out) { console.log('usage: node tools/paper-pdf.mjs <index.html | url> <out.pdf> [--no-page-numbers]'); process.exit(2); }
const url = /^[a-z]+:\/\//.test(input) ? input : pathToFileURL(path.resolve(input)).href;
const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
  .find(p => p && fs.existsSync(p));
if (!CHROME) { console.error('no Chrome found; set CHROME=/path/to/chrome'); process.exit(2); }

const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-pdf-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof,
  '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const done = code => { try { chrome.kill(); } catch {} ; setTimeout(() => { fs.rmSync(prof, { recursive: true, force: true }); process.exit(code); }, 300); };

let port, t;
for (let i = 0; i < 75 && !t; i++) {
  await sleep(200);
  try {
    port ||= fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
  } catch {}
}
if (!t) { console.error('Chrome did not start'); done(1); }
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; const errors = [];
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
};
const send = (method, params = {}) => new Promise(r => { pend[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async e => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url });
for (let i = 0; i < 50 && (await ev('document.readyState')) !== 'complete'; i++) await sleep(100);
await ev('document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.complete || new Promise(r => i.onload = i.onerror = r))))');
await sleep(300);
const broken = await ev('[...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute("src"))');
const numbers = !args.includes('--no-page-numbers');
// acm: centred at the foot; abnt (NBR 14724): top right corner, inside the 3 cm top margin
const style = await ev('document.documentElement.dataset.style || "acm"');
const num = s => `<div style="font:${s};width:100%;padding:${style === 'abnt' ? '1.55cm' : '0'} 2cm 0 3cm;color:#333;text-align:${style === 'abnt' ? 'right' : 'center'}"><span class="pageNumber"></span></div>`;
const pdf = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, displayHeaderFooter: numbers,
  headerTemplate: style === 'abnt' ? num('10px Times,serif') : '<span></span>',
  footerTemplate: style === 'abnt' ? '<span></span>' : '<div style="font:8px Helvetica,Arial,sans-serif;width:100%;text-align:center;color:#666"><span class="pageNumber"></span></div>' });
if (!pdf.result) { console.error('printToPDF failed: ' + JSON.stringify(pdf.error)); done(1); }
const buf = Buffer.from(pdf.result.data, 'base64');
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, buf);
const pages = (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
console.log(`${out}: ${pages} pages; broken images: ${broken.length ? broken.join(', ') : 'none'}; errors: ${errors.length ? errors.join('; ') : 'none'}`);
ws.close();
done(broken.length || errors.length ? 1 : 0);
