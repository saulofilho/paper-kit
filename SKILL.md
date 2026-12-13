---
name: paper-kit
description: Write a technical paper about one of the user's projects (SIGGRAPH/ACM, IEEE conference, APA 7, the SBC template for Brazilian computing events, or the Brazilian ABNT norms: article or academic work/TCC), with figures drawn by script from the project's real data, printed to PDF from HTML, and checked page by page. Use when the user asks for a paper, artigo, TCC, monografia, technical paper, "paper like Karl Sims", an ABNT, SBC, IEEE or APA paper, or a PDF write-up of a project's method and results.
---

# paper-kit

A paper is an HTML page (one column on screen, the norm's layout in print) built from a source file, a reference
list (CSL-JSON or BibTeX) and SVG figures drawn by a script that reads the project's own files. Headless Chrome prints it.
Kit path (`<kit>` below): `${CLAUDE_PLUGIN_ROOT}` when installed as a plugin, otherwise the folder this file is in. No dependencies beyond
node, python3 and Chrome (131 or later); page review needs poppler (`pdftoppm`) or, on macOS, swift.

| Tool | Does |
|---|---|
| `tools/build.mjs <src.html> [-o index.html] [--refs refs.json\|refs.bib] [--style acm\|abnt\|ieee\|apa]` | citations, figure/table numbers and captions, reference list, sumário, abstract length; copies `profiles/<style>/paper.css` beside the output |
| `tools/paper-pdf.mjs <index.html> <out.pdf>` | prints with the CSS page size and the norm's page numbers; an ABNT academic work twice, to put the pages in the sumário; reports pages, broken images, script errors |
| `tools/pdf-pages.mjs <pdf> <dir> [scale]` / `--text` / `--gaps [%]` | renders pages to PNG to look at them; prints the text; or reports blank column feet and bands (a figure that jumped a page), exit 1. Poppler anywhere; `pdf-pages.swift` (same arguments, PDFKit) on a Mac without it |
| `tools/new.mjs <template> [dir]` | starts a paper in a project (default `docs/paper`): the template, `refs.json`, `local.css`, `paper_figures.py`, `NOTES.md`, placeholder figures and a Makefile whose `make` runs figures → build → pdf → checks; keeps existing files unless `--force` |
| `tools/bib.mjs <refs.bib>` | BibTeX/BibLaTeX → CSL-JSON (build.mjs also reads a `.bib` directly) |
| `tools/check-numbers.mjs <index.html> [--source log]... [--ints]` | lists every decimal in the text that `fig/numbers.json` and the `--source` files do not hold (rounding allowed), exit 1 |
| `tools/shot.mjs <url\|file> <out.png> [--selector css] [--scale 2] [--eval js]` | screenshots a page or the box around the elements a selector matches, for figures of the project's own UI |
| `tools/doi.mjs <refs.json> <doi>...` | adds references from doi.org as CSL-JSON |
| `tools/figures.py` | SVG helpers: `Fig`, `bars`, `lines`, `nice_axis`, `save_numbers` |
| `templates/*.src.html` | `system`, `method-gallery`, `technique` (ACM, after three Sims papers); `ieee-conference`; `apa-paper`; `sbc-artigo` (SBC events); `abnt-artigo` (NBR 6022); `abnt-trabalho` (NBR 14724: TCC, monografia, dissertação, tese) |

Source markup: `[@key]`, `[@key, p. 15]`, `[@a; @b]` parenthetical; `[!@key]` narrative; `[#id]` for
`<figure id>` / `<table id>`; `<ol class="refs"></ol>` is filled; `<h2 class="nonum">` skips numbering;
`{{key}}` / `{{a.b}}` inserts a value from `fig/numbers.json` (use it for every number a re-run can change);
`data-source="..."` on a figure or table gives the ABNT "Fonte" or the APA "Note."; `class="l"` left-aligns a
text cell; `class="wide"` on a figure spans both ACM or IEEE columns; `<nav class="sumario"></nav>` (ABNT academic
work) becomes the table of contents with page numbers.

## Process

1. **Choose the norm and the shape.** Ask only if the user has not said: ACM/SIGGRAPH (English, Letter, two
   columns), IEEE conference (English, Letter, two columns, numbered references), SBC (English or Portuguese, A4, one column: `sbc-artigo` for SBES, SBSeg, SBBD, WebMedia, SBGames and the
   other SBC events), APA 7 (English, Letter, one
   column, double spaced), or ABNT (Portuguese, A4, one column: `abnt-artigo` for a journal article,
   `abnt-trabalho` for a TCC or thesis). A venue's or institution's own template comes first. For ACM and IEEE,
   pick the shape from what the work produced:
   - parts that combine into a working thing → `system` (Sims 1994, 8 pp.);
   - one idea applied to several cases, shown as pictures → `method-gallery` (Sims 1991, 10 pp.);
   - a set of operations plus making them fast → `technique` (Sims 1990, 9 pp.).
2. **Collect facts from the repo, not from memory.** Read the README, plan, source constants, test logs, build
   outputs, git log. Write down each number with the file it came from. Measure what is missing (run the build,
   the tests, the device logs) instead of estimating. A claim that no record supports is softened or cut.
   Start the folder with `node <kit>/tools/new.mjs <template>` (from the project root); it writes `NOTES.md` for
   these facts.
3. **Figures by script.** `docs/paper/paper_figures.py` (never `figures.py`: it would shadow the kit's module) imports `figures.py` from the kit,
   reads the project's files, writes `docs/paper/fig/*.svg` and `fig/numbers.json`. No hand-drawn numbers.
   One column ≈ 340 px wide; a wide figure ≈ 680 px. One accent colour + grey.
   Screenshots of the project's own interface: `node <kit>/tools/shot.mjs <url> fig/x.png --selector '<css>'`
   (a selector, not pixel offsets, so the figure survives layout changes; `--eval` to open a panel first).
4. **References.** `node <kit>/tools/doi.mjs docs/paper/refs.json <doi>...` for papers with DOIs; a `refs.bib`
   exported from Zotero, Google Scholar or Overleaf works as it is (`node <kit>/tools/bib.mjs refs.bib > refs.json`
   to edit it as CSL-JSON); hand-write the rest as CSL-JSON (`type` book, article-journal, paper-conference,
   chapter, thesis, report, standard, legislation, software, webpage; web pages need `accessed`; a standard
   has `number` "NBR 6023"; a law has `note` (the ementa), `container-title` (Diário Oficial), `section`, the
   full date in `issued`). Fix publisher metadata by eye: capitals, ordinal typos, missing place, event name.
5. **Write** `docs/paper/paper.src.html` from the template. Abstract first (ACM 150–250 words; IEEE 150–250;
   APA up to 250; SBC up to 10 lines each, about 140 words; ABNT article 100–250 and academic work 150–500, one paragraph, plus the English abstract). Introduction ends with checkable contributions. Every section
   says what was measured and how. Limitations are honest. End with "Reproducing this paper": the commands.
   Project accents go in `local.css` (e.g. `:root{--accent:#b0141c}` and figure sizes), never in the profile.
6. **Build and print.**
   `node <kit>/tools/build.mjs docs/paper/paper.src.html && node <kit>/tools/paper-pdf.mjs docs/paper/index.html docs/paper/<name>-paper.pdf`
   Fix every `warn:` line (missing keys, uncited references, abstract length, URL without access date).
   `new.mjs` wrote `docs/paper/Makefile` for this (`make -C docs/paper`); put the logs and files the text quotes
   in its `SOURCES`.
7. **Look at every page.** First `node <kit>/tools/pdf-pages.mjs <pdf> --gaps`: a page it names has a figure
   that did not fit and left blank space; move the figure earlier or shrink it in `local.css`. (APA and the ABNT
   academic work break pages on purpose: the title page, the pre-textual pages, the page before a new chapter or
   the references are reported too; judge those by eye.) Then
   `node <kit>/tools/pdf-pages.mjs <pdf> <scratch>/pages 1.4` and read each PNG (in economy mode, below, only
  some pages).
   Checklist: overlapping or cut labels; odd axis ticks; captions split from figures; code wider than the
   column; text tables right-aligned (use `class="l"`); widowed headings; empty pages; a figure that is
   too small to read; page numbers where the norm puts them (ACM and IEEE foot centre; APA top right;
   ABNT top right, 2 cm; academic work: none before the Introdução, which shows the count from the folha de
   rosto); sumário pages equal to the pages shown.
8. **Verify numbers.** `node <kit>/tools/check-numbers.mjs docs/paper/index.html --source <test log>...` lists
   every decimal with no source; fix the text or add the measurement, never `--allow` a number you cannot
   trace. `--ints` also checks whole numbers (counts); read those by hand. Words like "every", "always",
   "approved" need a record.
9. **Ship.** Link the paper from the README and the project site. Stage only your own files; if other sessions
   have uncommitted edits in a file you touched, stage your hunk alone (`git hash-object -w` +
   `git update-index --cacheinfo`). Commit only when the user asks; follow the project's branch rules.

## Economy mode

Use it when the user asks for a cheaper run or says their usage is running low, and for short papers. The
paper's standard does not drop; what changes is what is read into context. Reading page images is the most
expensive step, then reading whole source files, then rewriting the paper source.

- **Two sessions, not one.** Session 1 does steps 1–4 and writes `docs/paper/NOTES.md`: the norm and shape, every
  number with the file it came from, the figure list, the reference keys. Session 2 starts fresh from NOTES.md
  and the template, and does steps 5–9 without re-reading the repo. A long conversation re-sends its whole
  history on every turn, so a fresh session for the writing is cheaper than continuing.
- **Step 2, facts.** Read the README, the plan and the test summary. Search the source for the constants you need
  (`grep -n`) instead of reading whole files; never read lockfiles, generated or vendored code. Run the tests
  with output to a file and read only the summary lines (`tail`, `grep -E 'passed|failed|ms'`); cite that file
  with `check-numbers --source`.
- **Step 3, figures.** Two or three figures, from the `figures.py` helpers. A screenshot only when the interface
  is the point of the paper.
- **Step 5, writing.** Target length: ACM or IEEE 4 pages, APA and ABNT article the minimum the content needs.
  Write the source in one pass from the template; later changes are targeted replacements, never a rewrite of
  the whole file.
- **Step 6, build.** Read only the warnings: `build.mjs ... | grep warn`.
- **Step 7, pages: text first.** `pdf-pages.mjs <pdf> --gaps` and `pdf-pages.mjs <pdf> --text` cover blank space,
  page count, a heading left as the last line of a page, captions on the page of their figure, and the sumário
  numbers against the page each heading falls on. Render images at scale 1 (`pdf-pages.mjs <pdf> <dir> 1`) and
  open only the pages `--gaps` named, the pages with a figure or a wide table, and the first page (title block,
  page number position). After a fix, re-check only the pages it moved.
- **Step 8** is already text; run it as usual.

Say at the end which checks ran by text and which pages were looked at, so the user knows what was not seen.

Never open a file for writing before reading it (`open(p,'w').write(f(open(p).read()))` empties it first):
read into a variable, then write.

## Norm notes

**ACM / SIGGRAPH (profile `acm`).** Letter, 0.75 in top margin, two columns 0.33 in apart, Times 9.6 pt body,
Helvetica heads in caps, numbered sections. Citations `[Sims 1994]`, `[Sims 1990, 1991]`, narrative
`Sims [1994]`, `et al.` from three authors. References alphabetical: `Sims, K. 1994. Title. In Proceedings…,
Publisher, pages. https://doi.org/…`; more than ten authors are cut to ten + et al. Caption `Figure 1:` below
the figure, `Table 1:` above the table. A venue's current template (acmart) differs in detail; this profile
is the 1990s proceedings look.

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
- academic work (`abnt-trabalho`, NBR 14724:2011): capa, folha de rosto, resumo, abstract, sumário (NBR 6027),
  each on its own page; each primary section on a new page; pages counted from the folha de rosto, numbered from
  the text on, top right 2 cm from the edges (CSS page margin boxes); the sumário's pages come from the PDF.
Checked in December 2026 against university and library guides (several agree), not the norm texts: NBR
10520:2023 writes `et al.` in italics (the kit does), and it is optional from four authors but must be used the
same way throughout; NBR 6023:2025 writes the DOI as a full address (`DOI: https://doi.org/…`, the kit does),
asks "Acesso em" only for content that can change (web pages; the kit warns only for those), makes ISSN
complementary, and adds models for podcasts and social media posts (not in the kit). When the user has the norm
PDF or the target journal's guide, check the output against it and fix the profile, not the paper.

**IEEE (profile `ieee`).** Letter, two columns 0.25 in apart, Times 10 pt; title 24 pt; "Abstract—" and "Index
Terms—" run in, bold, in the first column; sections `I. INTRODUCTION` in small caps, subsections `A. Italic`.
Citations are numbers in order of first use: `[1]`, `[2], [5]`, `[3]–[6]`, `[1, p. 15]`, narrative `Sims [1]`.
References in that order: `K. Sims, “Title,” in Proc…, 1994, pp. 15–22, doi: …`; journals with `vol.`, `no.`,
`pp.` and the month; more than six authors: first + *et al.* Caption `Fig. 1.` below; `TABLE I` and the title in
small caps above. Page numbers at the foot (a camera-ready copy usually has none: `--no-page-numbers`).

**APA 7 (profile `apa`).** Letter, 1 in margins, Times 12 pt, double spacing, 0.5 in indent; a title page, the
abstract on its own page, the references on a new page; page number top right. Headings unnumbered: level 1
centred bold, 2 left bold, 3 left bold italic. Citations `(Sims, 1994)`, `(Sims & Smith, 2020)`,
`(Lehman et al., 2020)` from three authors, narrative `Sims and Smith (2020)`, `(Sims, 1994, p. 15)`.
References alphabetical, hanging indent: `Sims, K. (1994). Title. In <i>Proceedings</i> (pp. 15–22). ACM.
https://doi.org/…`; up to 20 authors with `&`, then `…` and the last; "n.d." works before dated ones.
`Figure 1` bold and the title in italic above the figure; `Note.` below.

**SBC (profile `sbc`).** From the SBC's own template (sbc-template.sty 2017 and sbc.bst, in
`modelosparapublicaodeartigos.zip` on sbc.org.br, checked December 2026). A4, margins 3.5 cm top, 2.5 cm bottom,
3 cm sides; no page numbers, headers or footers. Times 12 pt, 6 pt before paragraphs, 1.27 cm indent except the
first paragraph of a section. Title 16 pt bold; authors 12 pt bold on one line; e-mails Courier 10 pt. Abstract
(and Resumo in a Portuguese paper, `lang="pt-BR"`) inline after a bold label, 0.8 cm in on both sides, at most
10 lines each, on the first page. Sections `1.` 13 pt bold, `1.1.` 12 pt bold. Citations `[Knuth 1984]`,
`[Boulic and Renault 1991]`, `[Smith et al. 1999]` from three authors, several works `[Knuth 1984, Sims 1991]`,
narrative `Knuth [1984]`. References (apalike): `Knuth, D. E. (1984). <i>The TeX Book</i>. Addison-Wesley, 15th
edition.`; `In Editor, A., editor, <i>Book</i>, pages 555–566. Publisher.`; every author listed. Captions
Helvetica 10 pt bold, `Figure 1.` below, `Table 1.` above (Figura/Tabela in Portuguese). The kit adds the DOI or
URL at the end of a reference, which sbc.bst leaves out; the event's page limit comes first.

## Adding a norm

Copy the closest profile to `profiles/<name>/paper.css`, add the name to `STYLES` in `build.mjs` with its
citation form (`citeNames`, the citation replace), a `<name>Ref` function, its labels in `L` and its caption
placement; add its page-number place to `paper-pdf.mjs`; add a template and a sample, and add it to
`make sample` (and to `GAPS` if its pages are not broken on purpose). Vancouver and Chicago are the likely next.
