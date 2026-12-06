#!/usr/bin/env node
// Screenshot a page, or one element of it, for a paper figure (headless Chrome, no npm packages).
//   node tools/shot.mjs <url | file.html> <out.png> [options]
//     --size 1440x1000       viewport in CSS pixels (default 1440x1000)
//     --scale 2              device pixel ratio: 2 gives sharp print figures (default 2)
//     --selector ".rack"     capture only the box around every element it matches; else the viewport
//     --pad 8                pixels added around the element (default 0)
//     --wait 1500            ms to wait after load, for animations and audio engines to settle (default 1000)
//     --eval "js"            run this in the page before the capture (open a panel, set a knob, pick a style)
//     --clip x,y,w,h         capture this rectangle (CSS pixels from the page's top-left) instead
// A selector is better than pixel offsets: the figure stays right when the page's layout moves.
// Prints the size written. Exits 1 if the selector matches nothing or the page throws.
import fs from 'node:fs';
import path from 'node:path';
import { openChrome, sleep, toUrl } from './chrome.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const takes = ['--size', '--scale', '--selector', '--pad', '--wait', '--eval', '--clip'];
const pos = args.filter((a, i) => !a.startsWith('--') && !takes.includes(args[i - 1]));
const [input, out] = pos;
if (!input || !out) {
  console.log(fs.readFileSync(new URL(import.meta.url)).toString().split('\n').slice(1, 12).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(2);
}
const [w, h] = opt('--size', '1440x1000').split('x').map(Number);
const scale = Number(opt('--scale', '2'));
const c = await openChrome();
await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });
await c.load(toUrl(input));
const js = opt('--eval');
if (js) await c.ev(`(async () => { ${js} })()`);
await sleep(Number(opt('--wait', '1000')));

let clip;
const sel = opt('--selector'), pad = Number(opt('--pad', '0'));
if (sel) {
  const r = await c.ev(`(() => { const bs = [...document.querySelectorAll(${JSON.stringify(sel)})].map(e => e.getBoundingClientRect());
    if (!bs.length) return null;
    const x = Math.min(...bs.map(b => b.left)), y = Math.min(...bs.map(b => b.top));
    return { x: x + scrollX, y: y + scrollY, w: Math.max(...bs.map(b => b.right)) - x, h: Math.max(...bs.map(b => b.bottom)) - y }; })()`);
  if (!r) { console.error(`no element matches ${sel}`); c.close(1); }
  clip = r && { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.w + 2 * pad, height: r.h + 2 * pad, scale: 1 };
} else if (opt('--clip')) {
  const [x, y, cw, ch] = opt('--clip').split(',').map(Number);
  clip = { x, y, width: cw, height: ch, scale: 1 };
}
if (!sel || clip) {
  const shot = await c.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!clip, ...(clip ? { clip } : {}) });
  if (!shot.result) { console.error('capture failed: ' + JSON.stringify(shot.error)); c.close(1); }
  else {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    const buf = Buffer.from(shot.result.data, 'base64');
    fs.writeFileSync(out, buf);
    const pw = buf.readUInt32BE(16), ph = buf.readUInt32BE(20);
    console.log(`${out}: ${pw}x${ph} px${sel ? ` (${sel})` : ''}; errors: ${c.errors.length ? c.errors.join('; ') : 'none'}`);
    c.close(c.errors.length ? 1 : 0);
  }
}
