#!/usr/bin/env node
// pdf-pages for any system: render a PDF's pages to PNG, print its text, or find empty space.
//   node tools/pdf-pages.mjs <file.pdf> <out-dir> [scale]   -> out-dir/page-N.png
//   node tools/pdf-pages.mjs <file.pdf> --text              -> the text, page by page
//   node tools/pdf-pages.mjs <file.pdf> --gaps [percent]    -> pages with empty space (exit 1 if any)
// Uses poppler (pdftoppm, pdftotext: apt install poppler-utils, brew install poppler) when it is on the PATH;
// on macOS without poppler it runs tools/pdf-pages.swift, which does the same with PDFKit. The --gaps rules are
// the Swift tool's, ported: see the comments there.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const has = bin => spawnSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' }).status === 0;
const run = (bin, a) => { const r = spawnSync(bin, a, { encoding: 'utf8', maxBuffer: 1 << 28 }); if (r.status) { console.error(r.stderr || `${bin} failed`); process.exit(2); } return r.stdout; };

// ---- --gaps on 1-pt-per-pixel grey pages (P5 PGM), shared with tests
export function readPgm(buf) {
  let i = 0; const tok = () => { while (/\s/.test(String.fromCharCode(buf[i]))) i++; if (buf[i] === 35) { while (buf[i] !== 10) i++; return tok(); } let s = ''; while (!/\s/.test(String.fromCharCode(buf[i]))) s += String.fromCharCode(buf[i++]); return s; };
  if (tok() !== 'P5') throw new Error('not a P5 PGM');
  const w = +tok(), h = +tok(); tok(); i++;
  return { w, h, px: buf.subarray(i, i + w * h) };
}
function ink({ w, h, px }) {
  const left = new Array(h).fill(false), right = new Array(h).fill(false);
  let both = 0, gutter = 0;
  for (let y = 0; y < h; y++) {
    let l = 0, r = 0, mid = 0;
    for (let x = 0; x < w; x++) if (px[y * w + x] < 200) { if (x < w / 2) l++; else r++; if (Math.abs(x - (w >> 1)) <= 6) mid++; }
    left[y] = l > 0; right[y] = r > 0;
    if (l && r) { both++; if (!mid) gutter++; }
  }
  return { left, right, any: left.map((v, y) => v || right[y]), twoColumns: both > 0 && gutter / both > 0.6, w, h };
}
function bands(rows, join = 6) {
  const out = []; let y = 0;
  while (y < rows.length) {
    if (!rows[y]) { y++; continue; }
    let e = y;
    for (;;) { let k = e + 1; while (k < rows.length && !rows[k] && k - e <= join) k++; if (k < rows.length && rows[k] && k - e <= join) e = k; else break; }
    out.push([y, e]); y = e + 1;
  }
  return out;
}
export function gaps(pages, limit = 12) {
  const P = pages.map(ink);
  const content = p => {
    const b = bands(p.any);
    if (b.length && b[0][1] < p.h * 9 / 100 && b[0][1] - b[0][0] < 14) b.shift();
    if (b.length && b.at(-1)[0] > p.h * 91 / 100 && b.at(-1)[1] - b.at(-1)[0] < 14) b.pop();
    return b.length ? [b[0][0], b.at(-1)[1]] : null;
  };
  const boxes = P.map(content).filter(Boolean);
  if (!boxes.length) return { lines: ['no text found'], found: -1 };
  const top = Math.min(...boxes.map(b => b[0])), bottom = Math.max(...boxes.map(b => b[1])), height = bottom - top;
  const lines = []; let found = 0;
  P.forEach((p, i) => {
    const last = i === P.length - 1; let notes = [];
    const zones = p.twoColumns ? [['left', p.left], ['right', p.right]] : [['page', p.any]];
    for (const [name, rows] of zones) {
      const b = bands(rows.map((v, y) => y >= top && y <= bottom && v));
      if (!b.length) { if (!last) notes.push(`${name} half empty`); continue; }
      const foot = (bottom - b.at(-1)[1]) / height * 100;
      if (!last && foot > limit) notes.push(`${name}: ${foot.toFixed(0)}% blank at the foot`);
      for (let k = 1; k < b.length; k++) {
        const g = (b[k][0] - b[k - 1][1]) / height * 100;
        if (g > limit) notes.push(`${name}: ${g.toFixed(0)}% blank band ${(b[k - 1][1] / p.h * 100).toFixed(0)}% down the page`);
      }
    }
    if (notes.length === 2 && notes.every(n => n.includes('at the foot'))) {
      const [l, r] = notes.map(n => n.split(' ')[1]);
      notes = [`${l === r ? l : `${l} / ${r}`} blank at the foot of both columns`];
    }
    if (notes.length) { found++; lines.push(`page ${i + 1}: ${notes.join('; ')}`); }
  });
  lines.push(found ? `${found} of ${P.length} pages with gaps over ${limit}%` : `${P.length} pages, no gaps over ${limit}% of the text area`);
  return { lines, found };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [pdf, mode, extra] = process.argv.slice(2);
  if (!pdf || !mode) { console.log('usage: node tools/pdf-pages.mjs <file.pdf> <out-dir> [scale] | --text | --gaps [percent]'); process.exit(2); }
  if (!has('pdftoppm')) {
    if (process.platform === 'darwin' && has('swift')) {
      const r = spawnSync('swift', [path.join(path.dirname(fileURLToPath(import.meta.url)), 'pdf-pages.swift'), ...process.argv.slice(2)], { stdio: 'inherit' });
      process.exit(r.status ?? 2);
    }
    console.error('needs poppler: apt install poppler-utils (Debian, Ubuntu), dnf install poppler-utils, brew install poppler');
    process.exit(2);
  }
  if (mode === '--text') {
    const n = +(run('pdfinfo', [pdf]).match(/Pages:\s+(\d+)/) || [, 0])[1];
    for (let p = 1; p <= n; p++) { console.log(`=== page ${p}`); process.stdout.write(run('pdftotext', ['-f', p, '-l', p, '-layout', pdf, '-'].map(String))); }
  } else if (mode === '--gaps') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-pages-'));
    run('pdftoppm', ['-r', '72', '-gray', pdf, path.join(tmp, 'p')]);
    const files = fs.readdirSync(tmp).filter(f => f.endsWith('.pgm')).sort((a, b) => +a.match(/(\d+)\.pgm$/)[1] - +b.match(/(\d+)\.pgm$/)[1]);
    const { lines, found } = gaps(files.map(f => readPgm(fs.readFileSync(path.join(tmp, f)))), extra ? +extra : 12);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(lines.join('\n'));
    process.exit(found === 0 ? 0 : found < 0 ? 2 : 1);
  } else {
    fs.mkdirSync(mode, { recursive: true });
    const dpi = Math.round(72 * (extra ? +extra : 1.6));
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-pages-'));
    run('pdftoppm', ['-r', String(dpi), '-png', pdf, path.join(tmp, 'p')]);
    const files = fs.readdirSync(tmp).filter(f => f.endsWith('.png'));
    for (const f of files) fs.renameSync(path.join(tmp, f), path.join(mode, `page-${+f.match(/(\d+)\.png$/)[1]}.png`));
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(`${files.length} pages -> ${mode}`);
  }
}
