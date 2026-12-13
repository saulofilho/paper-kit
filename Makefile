# paper-kit: `make sample` rebuilds the sample in every norm and checks it; `make check` builds every template.
# The gap check runs where pages are not broken on purpose: APA (title page, abstract, references) and the ABNT
# academic work (one page per pre-textual element, each primary section on a new page) break pages by rule.

SAMPLES = acm abnt ieee apa trabalho sbc
GAPS = acm abnt ieee sbc

sample:
	python3 examples/sample/figures.py
	for s in $(SAMPLES); do \
	  node tools/build.mjs examples/sample/$$s/paper.src.html --refs examples/sample/refs.json && \
	  node tools/paper-pdf.mjs examples/sample/$$s/index.html examples/sample/$$s/paper.pdf && \
	  node tools/check-numbers.mjs examples/sample/$$s/index.html --numbers examples/sample/fig/numbers.json || exit 1; \
	done
	for s in $(GAPS); do node tools/pdf-pages.mjs examples/sample/$$s/paper.pdf --gaps || exit 1; done

check:
	@mkdir -p build/check
	@for t in templates/*.src.html; do node tools/build.mjs $$t -o build/check/$$(basename $$t .src.html).html | grep -v " words$$" ; done

.PHONY: sample check
