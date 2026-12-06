# paper-kit

Technical papers from HTML, in four norms:
- the 1990s **ACM SIGGRAPH** proceedings look (English, Letter, two columns);
- an **IEEE** conference paper (two columns, numbered references);
- **APA 7** (one column, double spaced, title page);
- the Brazilian **ABNT** norms (Portuguese, A4: NBR 6022, 6023:2025, 10520:2023, 6024, 6027, 6028, 14724), as a
  journal article or as an academic work (TCC, monografia, dissertação, tese) with capa, folha de rosto and a
  sumário whose page numbers come from the printed PDF.

Built from the GERMINATE, COLD CASE and ACID ENGINEER papers. No LaTeX and no packages: node, python3, Chrome.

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
node tools/pdf-pages.mjs docs/paper/paper.pdf --gaps
```

The first lists every decimal in the text that `fig/numbers.json` and the logs do not hold. The second
names pages where a figure jumped ahead and left a blank column foot. `node tools/shot.mjs <url> fig/ui.png
--selector '.panel'` screenshots part of the project's own interface for a figure.

The source is HTML with five markups the build resolves:

| Write | ACM gives | IEEE gives | APA gives | ABNT gives |
|---|---|---|---|---|
| `[@sims1994]` | [Sims 1994] | [1] | (Sims, 1994) | (Sims, 1994) |
| `[@sims1994, p. 15]` | [Sims 1994, p. 15] | [1, p. 15] | (Sims, 1994, p. 15) | (Sims, 1994, p. 15) |
| `[!@sims1994]` | Sims [1994] | Sims [1] | Sims (1994) | Sims (1994) |
| `[#fig-tree]` | Figure 2 | Fig. 2 | Figure 2 | Figura 2 |
| `{{cpu.wasm_pct}}` | the value from `fig/numbers.json` | the same | the same | the same |

`<ol class="refs"></ol>` becomes the reference list (only what is cited), from `refs.json` (CSL-JSON, the
format Zotero and doi.org export) or `refs.bib` (BibTeX, as Google Scholar and Overleaf export).
`node tools/doi.mjs refs.json 10.1145/192161.192167` adds one by DOI. Books, articles, conference papers,
chapters, theses, reports, standards (NBR, ISO), laws, software and web pages each have their own format.

Templates in `templates/` follow three papers by Karl Sims: `system` (Evolving Virtual Creatures, 1994),
`method-gallery` (Artificial Evolution for Computer Graphics, 1991), `technique` (Particle Animation and
Rendering Using Data Parallel Computation, 1990); plus `ieee-conference`, `apa-paper`, `abnt-artigo` and
`abnt-trabalho`.

## Sample

`make sample` builds [examples/sample](examples/sample) in every norm and checks it:
[ACM](examples/sample/acm/paper.pdf) (1 page), [IEEE](examples/sample/ieee/paper.pdf) (1 page),
[APA](examples/sample/apa/paper.pdf) (5 pages), [ABNT article](examples/sample/abnt/paper.pdf) (3 pages) and
[ABNT academic work](examples/sample/trabalho/paper.pdf) (10 pages). `make check` builds every template.

## Install as a skill

```bash
ln -s "$PWD" ~/.claude/skills/paper-kit
```

## Requirements

node 18+, python3, Chrome 131+ (page margin boxes, for the ABNT academic work). To look at the pages:
poppler (`apt install poppler-utils`, `brew install poppler`) anywhere, or swift on macOS.

## Limits

The ABNT profile follows the norms as summarised by university and library guides (UFV 2026, USP, UFES, IFCE,
Unifor); the norm texts themselves were not read. NBR 6023:2025's new models for podcasts and social media are
not in. The IEEE and APA profiles follow the IEEE conference template and the APA 7 manual's main rules, not
every case. A journal's or institution's own template comes first.
