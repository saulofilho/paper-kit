// Headless Chrome over the DevTools protocol, with no npm packages. Shared by paper-pdf.mjs and shot.mjs.
//   const c = await openChrome();          // { send, ev, load, errors, close }
//   await c.load(url);                     // navigate, wait for load, fonts and images
//   ...; c.close(code)                     // kills Chrome, removes the temporary profile, exits
// Chrome: $CHROME, else the usual macOS / Linux locations.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const toUrl = input => /^[a-z]+:\/\//.test(input) ? input : pathToFileURL(path.resolve(input)).href;

export async function openChrome() {
  const bin = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
    .find(p => p && fs.existsSync(p));
  if (!bin) { console.error('no Chrome found; set CHROME=/path/to/chrome'); process.exit(2); }
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-kit-'));
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  const close = code => {
    try { proc.kill(); } catch {}
    setTimeout(() => { fs.rmSync(prof, { recursive: true, force: true }); process.exit(code); }, 300);
  };
  let port, t;
  for (let i = 0; i < 75 && !t; i++) {
    await sleep(200);
    try {
      port ||= fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page');
    } catch {}
  }
  if (!t) { console.error('Chrome did not start'); close(1); return; }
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
  const load = async url => {
    await send('Page.navigate', { url });
    for (let i = 0; i < 50 && (await ev('document.readyState')) !== 'complete'; i++) await sleep(100);
    await ev('document.fonts.ready.then(() => Promise.all([...document.images].map(i => i.complete || new Promise(r => i.onload = i.onerror = r))))');
    await sleep(300);
  };
  return { send, ev, load, errors, close: code => { ws.close(); close(code); } };
}
