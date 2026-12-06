#!/usr/bin/env python3
"""Figures of the sample paper. Counts taken from the three Sims PDFs (pages; figure captions found
in the text by tools/pdf-pages.swift --text). Writes fig/*.svg and fig/numbers.json."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "tools"))
from figures import Fig, bars, save_numbers

PAPERS = {"1990": (9, 10), "1991": (10, 21), "1994": (8, 11)}   # year: (pages, figure captions)
os.chdir(HERE)
f = Fig(320, 170)
bars(f, list(PAPERS), [v[1] for v in PAPERS.values()], unit="", highlight=("1991",))
f.save("fig/figures-per-paper.svg")
save_numbers("fig/numbers.json", {f"pages_{y}": v[0] for y, v in PAPERS.items()} |
             {f"figures_{y}": v[1] for y, v in PAPERS.items()})
