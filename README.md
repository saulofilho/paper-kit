# paper-kit

Technical papers from HTML, in two norms: the 1990s **ACM SIGGRAPH** proceedings look (English, Letter, two
columns) and the Brazilian **ABNT** article (Portuguese, A4: NBR 6022, 6023:2025, 10520:2023, 6024, 6028,
14724). Built from the GERMINATE and COLD CASE papers. No LaTeX and no packages: node, python3, Chrome.

It is also a Claude Code skill: [SKILL.md](SKILL.md) holds the process (facts from the repo, figures by
script, build, print, page-by-page review, number check).

## Use

```bash
node tools/build.mjs docs/paper/paper.src.html
```

```bash
node tools/paper-pdf.mjs docs/paper/index.html docs/paper/paper.pdf
```

Checks, each exits 1 when it finds something (put them in the project's `make paper`):

```bash
node tools/check-numbers.mjs docs/paper/index.html --source build/test.log
```

```bash
swift tools/pdf-pages.swift docs/paper/paper.pdf --gaps
```

The first lists every decimal in the text that `fig/numbers.json` and the logs do not hold. The second
names pages where a figure jumped ahead and left a blank column foot. `node tools/shot.mjs <url> fig/ui.png
--selector '.panel'` screenshots part of the project's own interface for a figure.

The source is HTML with five markups the build resolves:

| Write | ACM gives | ABNT gives |
|---|---|---|
| `[@sims1994]` | [Sims 1994] | (Sims, 1994) |
| `[@sims1994, p. 15]` | [Sims 1994, p. 15] | (Sims, 1994, p. 15) |
| `[!@sims1994]` | Sims [1994] | Sims (1994) |
| `[#fig-tree]` | Figure 2 | Figura 2 |
| `{{cpu.wasm_pct}}` | the value from `fig/numbers.json` | the same |

`<ol class="refs"></ol>` becomes the reference list (only what is cited), from `refs.json` (CSL-JSON, the
format Zotero and doi.org export). `node tools/doi.mjs refs.json 10.1145/192161.192167` adds one by DOI.

Templates in `templates/` follow three papers by Karl Sims: `system` (Evolving Virtual Creatures, 1994),
`method-gallery` (Artificial Evolution for Computer Graphics, 1991), `technique` (Particle Animation and
Rendering Using Data Parallel Computation, 1990), plus `abnt-artigo`.

## Sample

`make sample` builds [examples/sample](examples/sample) in both norms:
[ACM PDF](examples/sample/acm/paper.pdf) (1 page) and [ABNT PDF](examples/sample/abnt/paper.pdf) (3 pages).
`make check` builds every template.

## Install as a skill

```bash
ln -s "$PWD" ~/.claude/skills/paper-kit
```

## Limits

The ABNT profile follows the norms as summarised by university guides (UFV 2026, USP, UFES); the
2025 reference norm's details beyond the ISSN change were not read from the norm itself. A journal's own
template comes first. IEEE and APA are not in yet.
