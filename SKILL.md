---
name: paper-kit
description: Write a technical paper about one of the user's projects (SIGGRAPH/ACM style, or Brazilian ABNT article style), with figures drawn by script from the project's real data, printed to PDF from HTML, and checked page by page. Use when the user asks for a paper, artigo, technical paper, "paper like Karl Sims", an ABNT article, or a PDF write-up of a project's method and results.
---

# paper-kit

A paper is an HTML page (one column on screen, the norm's layout in print) built from a source file, a CSL-JSON
reference list and SVG figures drawn by a script that reads the project's own files. Headless Chrome prints it.
Kit path: the folder this file is in (`~/.claude/skills/paper-kit` links to it). No dependencies beyond
node, python3, Chrome and (for page review on macOS) swift.

| Tool | Does |
|---|---|
| `tools/build.mjs <src.html> [-o index.html] [--refs refs.json] [--style acm\|abnt]` | citations, figure/table numbers and captions, reference list, abstract length; copies `profiles/<style>/paper.css` beside the output |
| `tools/paper-pdf.mjs <index.html> <out.pdf>` | prints with the CSS page size; reports pages, broken images, script errors |
| `tools/pdf-pages.swift <pdf> <dir> [scale]` / `--text` / `--gaps [%]` | renders pages to PNG to look at them; prints the text; or reports blank column feet and bands (a figure that jumped a page), exit 1 |
| `tools/check-numbers.mjs <index.html> [--source log]... [--ints]` | lists every decimal in the text that `fig/numbers.json` and the `--source` files do not hold (rounding allowed), exit 1 |
| `tools/shot.mjs <url\|file> <out.png> [--selector css] [--scale 2] [--eval js]` | screenshots a page or the box around the elements a selector matches, for figures of the project's own UI |
| `tools/doi.mjs <refs.json> <doi>...` | adds references from doi.org as CSL-JSON |
| `tools/figures.py` | SVG helpers: `Fig`, `bars`, `lines`, `nice_axis`, `save_numbers` |
| `templates/*.src.html` | `system`, `method-gallery`, `technique` (ACM, after three Sims papers); `abnt-artigo` (NBR 6022) |

Source markup: `[@key]`, `[@key, p. 15]`, `[@a; @b]` parenthetical; `[!@key]` narrative; `[#id]` for
`<figure id>` / `<table id>`; `<ol class="refs"></ol>` is filled; `<h2 class="nonum">` skips numbering;
`{{key}}` / `{{a.b}}` inserts a value from `fig/numbers.json` (use it for every number a re-run can change);
`data-source="..."` on a figure or table gives the ABNT "Fonte"; `class="l"` left-aligns a text cell;
`class="wide"` on a figure spans both ACM columns.

## Process

1. **Choose the norm and the shape.** Ask only if the user has not said: ACM/SIGGRAPH (English, Letter, two
   columns) or ABNT (Portuguese, A4, one column; check whether a journal's own template applies). Pick the shape
   from what the work produced:
   - parts that combine into a working thing → `system` (Sims 1994, 8 pp.);
   - one idea applied to several cases, shown as pictures → `method-gallery` (Sims 1991, 10 pp.);
   - a set of operations plus making them fast → `technique` (Sims 1990, 9 pp.).
2. **Collect facts from the repo, not from memory.** Read the README, plan, source constants, test logs, build
   outputs, git log. Write down each number with the file it came from. Measure what is missing (run the build,
   the tests, the device logs) instead of estimating. A claim that no record supports is softened or cut.
3. **Figures by script.** `docs/paper/figures.py` (or `tools/paper_figures.py`) imports `figures.py` from the kit,
   reads the project's files, writes `docs/paper/fig/*.svg` and `fig/numbers.json`. No hand-drawn numbers.
   One column ≈ 340 px wide; a wide figure ≈ 680 px. One accent colour + grey.
   Screenshots of the project's own interface: `node <kit>/tools/shot.mjs <url> fig/x.png --selector '<css>'`
   (a selector, not pixel offsets, so the figure survives layout changes; `--eval` to open a panel first).
4. **References.** `node <kit>/tools/doi.mjs docs/paper/refs.json <doi>...` for papers with DOIs; hand-write the
   rest as CSL-JSON (`type` book, article-journal, paper-conference, chapter, thesis, webpage, software; web pages
   need `accessed`). Fix publisher metadata by eye: capitals, ordinal typos, missing place, event name.
5. **Write** `docs/paper/paper.src.html` from the template. Abstract first (ACM 150–250 words; ABNT 100–250,
   one paragraph, plus the English abstract). Introduction ends with checkable contributions. Every section
   says what was measured and how. Limitations are honest. End with "Reproducing this paper": the commands.
   Project accents go in `local.css` (e.g. `:root{--accent:#b0141c}` and figure sizes), never in the profile.
6. **Build and print.**
   `node <kit>/tools/build.mjs docs/paper/paper.src.html && node <kit>/tools/paper-pdf.mjs docs/paper/index.html docs/paper/<name>-paper.pdf`
   Fix every `warn:` line (missing keys, uncited references, abstract length, URL without access date).
   Add a `paper` target to the project's Makefile that runs figures → build → pdf → check-numbers → --gaps.
7. **Look at every page.** First `swift <kit>/tools/pdf-pages.swift <pdf> --gaps`: a page it names has a figure
   that did not fit and left blank space; move the figure earlier or shrink it in `local.css`. Then
   `swift <kit>/tools/pdf-pages.swift <pdf> <scratch>/pages 1.4` and read each PNG.
   Checklist: overlapping or cut labels; odd axis ticks; captions split from figures; code wider than the
   column; text tables right-aligned (use `class="l"`); widowed headings; empty pages; a figure that is
   too small to read; page numbers where the norm puts them (ACM foot centre; ABNT top right, 2 cm).
8. **Verify numbers.** `node <kit>/tools/check-numbers.mjs docs/paper/index.html --source <test log>...` lists
   every decimal with no source; fix the text or add the measurement, never `--allow` a number you cannot
   trace. `--ints` also checks whole numbers (counts); read those by hand. Words like "every", "always",
   "approved" need a record.
9. **Ship.** Link the paper from the README and the project site. Stage only your own files; if other sessions
   have uncommitted edits in a file you touched, stage your hunk alone (`git hash-object -w` +
   `git update-index --cacheinfo`). Commit only when the user asks; follow the project's branch rules.

Never open a file for writing before reading it (`open(p,'w').write(f(open(p).read()))` empties it first):
read into a variable, then write.

## Norm notes

**ACM / SIGGRAPH (profile `acm`).** Letter, 0.75 in top margin, two columns 0.33 in apart, Times 9.6 pt body,
Helvetica heads in caps, numbered sections. Citations `[Sims 1994]`, `[Sims 1990, 1991]`, narrative
`Sims [1994]`, `et al.` from three authors. References alphabetical: `Sims, K. 1994. Title. In Proceedings…,
Publisher, pages. https://doi.org/…`; more than ten authors are cut to ten + et al. Caption `Figure 1:` below
the figure, `Table 1:` above the table. A venue's current template (acmart) differs in detail; this profile
is the 1990s proceedings look the user liked.

**ABNT (profile `abnt`).** Editions in force (checked December 2026): NBR 6022:2018 (article structure),
NBR 6023:2025 (references; replaced 2018 in May 2025), NBR 10520:2023 (citations), NBR 6024:2012 (numbering),
NBR 6028:2021 (abstract), NBR 14724:2011 (academic-work layout, used for the page). In the kit:
- citations author-date in normal case: `(Sims, 1994)`, `(Sims, 1994, p. 15)`, `(Sims; Smith, 2020)`,
  `(Lehman et al., 2020)` from four authors, same author several years `(Sims, 1990, 1991)`, narrative
  `Sims (1994)`; a/b after the year when author and year repeat;
- references: `SOBRENOME, Prenome. Título: subtítulo. Local: Editora, ano.`, title of the whole work in
  bold, `In:` for parts, events in capitals with year and place, `[S. l.]`, `[s. n.]`, `[s. d.]` when
  missing, `Disponível em: … Acesso em: 6 dez. 2026.` for online documents, DOI when there is one;
  alphabetical, left-aligned, single spacing, a blank line between;
- page: A4, margins 3 cm top/left and 2 cm bottom/right, 12 pt, 1.5 spacing, 1.25 cm paragraph indent,
  long quotes (more than three lines) in `<blockquote>`: 4 cm indent, 10 pt, single spacing;
- sections: `1 INTRODUÇÃO` bold caps, `1.1 SEÇÃO` caps, `1.1.1 Seção` bold; Referências unnumbered, centred;
- figures and tables: `Figura 1 – Título` above, `Fonte: …` below, 10 pt.
Not verified against the norm texts (secondary sources only): NBR 6023:2025 details beyond ISSN becoming
complementary for periodicals; whether 10520:2023 italicises `et al.`. When the user has access to the norm
PDF or the target journal's guide, check the output against it and fix the profile, not the paper.

## Adding a norm

Copy `profiles/acm` to `profiles/<name>/paper.css`, add the citation and reference formats to `build.mjs`
(`citeNames`, `citeNarrative`, a `<name>Ref` function, labels in `L`), add a template, and add the profile to
`make sample`. IEEE (numbered `[1]`) and APA 7 are the likely next ones.
