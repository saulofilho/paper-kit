#!/usr/bin/env node
// Start a paper in a project: copies a template and writes the files around it.
//   node <kit>/tools/new.mjs <template> [dir] [--force]
//     template: system | method-gallery | technique (ACM), ieee-conference, apa-paper, abnt-artigo, abnt-trabalho
//     dir:      where the paper lives (default docs/paper, from the current folder)
// Writes paper.src.html, refs.json, local.css, paper_figures.py, NOTES.md, fig/numbers.json and a Makefile whose
// `make` runs figures -> build -> pdf -> check-numbers (-> --gaps where the norm does not break pages by rule).
// Existing files are kept unless --force. The kit's path is written relative when the kit sits beside the
// project, absolute otherwise; `make KIT=...` overrides it. A fresh copy does not build yet: the template's
// example citations (@key) have no reference until refs.json has them, and build.mjs stops on that.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES = fs.readdirSync(path.join(KIT, 'templates')).filter(f => f.endsWith('.src.html')).map(f => f.replace('.src.html', ''));
const args = process.argv.slice(2);
const force = args.includes('--force');
const [template, dirArg = 'docs/paper'] = args.filter(a => !a.startsWith('--'));
if (!TEMPLATES.includes(template)) {
  console.log(`usage: node <kit>/tools/new.mjs <template> [dir] [--force]\ntemplates: ${TEMPLATES.join(', ')}`);
  process.exit(2);
}

const dir = path.resolve(dirArg);
let near = dir; while (!fs.existsSync(near)) near = path.dirname(near);   // the project is the repo the folder goes in
const git = spawnSync('git', ['-C', near, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
const root = git.status === 0 ? fs.realpathSync(git.stdout.trim()) : process.cwd();
const rel = p => path.relative(dir, p).split(path.sep).join('/') || '.';
// the kit relative when it sits beside the project (projects/paper-kit next to projects/app), else absolute
const kitPath = path.relative(path.dirname(root), KIT).startsWith('..') ? KIT : rel(KIT);
const src = fs.readFileSync(path.join(KIT, 'templates', template + '.src.html'), 'utf8');
const style = (src.match(/name="paper-style" content="(\w+)"/) || [, 'acm'])[1];
const pt = style === 'abnt';
// APA (title page, abstract, references) and the ABNT academic work break pages by rule: --gaps would report them
const gaps = !['apa-paper', 'abnt-trabalho'].includes(template);

const files = {
  'paper.src.html': src,
  'refs.json': '[]\n',
  'fig/numbers.json': '{}\n',
  'local.css': `/* This paper's own accents; the norm's layout stays in paper.css (copied by the build, do not edit). */
:root { --accent: #352879; }
/* figure sizes, e.g. #fig-overview img { width: 100%; } */
`,
  'paper_figures.py': `"""Figures for this paper, drawn from the project's own files. Run by \`make\` from this folder.
Every number a figure shows goes into fig/numbers.json, so check-numbers can trace the text back to it."""
import os
import sys

KIT = os.environ.get("KIT", ${JSON.stringify(kitPath)})
ROOT = ${JSON.stringify(rel(root))}  # the project, relative to this folder
sys.path.insert(0, os.path.join(KIT, "tools"))
from figures import Fig, bars, lines, nice_axis, save_numbers  # noqa: E402

numbers = {}

# Example: read a measurement from the project, draw it, keep the numbers.
# sizes = {"core": os.path.getsize(os.path.join(ROOT, "src/core.c"))}
# f = Fig(340, 200)
# bars(f, list(sizes), list(sizes.values()), title="Source size", unit="bytes")
# f.save("fig/sizes.svg")
# numbers["sizes"] = sizes

save_numbers("fig/numbers.json", numbers)
`,
  'NOTES.md': `# Paper notes

Facts for the paper, collected before writing (paper-kit step 2). In economy mode a fresh session writes the
paper from this file without re-reading the project.

- Template: ${template} (${style})
- Language: ${pt ? 'Portuguese' : 'English'}

## Numbers

| Value | What it is | Source file (and line or command) |
|---|---|---|

## Figures

1.

## References (keys in refs.json)

-

## Claims to check

-
`,
  'Makefile': `# This paper, built with paper-kit (github.com/saulofilho/paper-kit).
#   make        figures -> index.html -> paper.pdf, then the checks: every decimal has a source${gaps ? ',\n#               no page leaves blank space' : ''}.
#   make pages  renders the pages to PNG in build/pages to look at them.
KIT ?= ${kitPath}
ROOT = ${rel(root)}
# Files that hold the numbers the text quotes (test logs, constants, a changelog), relative to this folder:
SOURCES =

paper:
\tpython3 paper_figures.py
\tnode $(KIT)/tools/build.mjs paper.src.html
\tnode $(KIT)/tools/paper-pdf.mjs index.html paper.pdf
\tnode $(KIT)/tools/check-numbers.mjs index.html $(addprefix --source ,$(SOURCES))
${gaps ? '\tnode $(KIT)/tools/pdf-pages.mjs paper.pdf --gaps\n' : ''}
pages:
\tnode $(KIT)/tools/pdf-pages.mjs paper.pdf build/pages 1.4

.PHONY: paper pages
`,
};
// a grey placeholder for each figure the template shows, so the first `make` prints; paper_figures.py replaces them
for (const [, f] of src.matchAll(/src="(fig\/[\w.-]+\.svg)"/g)) files[f] ??=
  `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="180" viewBox="0 0 340 180"><rect width="340" height="180" fill="#eee"/>` +
  `<text x="170" y="94" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#888" text-anchor="middle">${f} · drawn by paper_figures.py</text></svg>\n`;

const made = [], kept = [];
for (const [name, body] of Object.entries(files)) {
  const p = path.join(dir, name);
  if (fs.existsSync(p) && !force) { kept.push(name); continue; }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  made.push(name);
}
const shown = path.relative(process.cwd(), dir).startsWith('../..') ? dir : path.relative(process.cwd(), dir) || '.';
console.log(`${shown}: ${template} (${style})`);
if (made.length) console.log(`  wrote ${made.join(', ')}`);
if (kept.length) console.log(`  kept ${kept.join(', ')} (already there; --force to overwrite)`);
console.log(`  next: fill NOTES.md, then paper_figures.py, refs.json and paper.src.html; make -C ${shown}`);
