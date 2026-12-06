# paper-kit: `make sample` rebuilds the sample in both norms; `make check` builds every template into build/.

sample:
	python3 examples/sample/figures.py
	for s in acm abnt; do \
	  node tools/build.mjs examples/sample/$$s/paper.src.html --refs examples/sample/refs.json && \
	  node tools/paper-pdf.mjs examples/sample/$$s/index.html examples/sample/$$s/paper.pdf || exit 1; \
	done

check:
	@mkdir -p build/check
	@for t in templates/*.src.html; do node tools/build.mjs $$t -o build/check/$$(basename $$t .src.html).html | grep -v " words$$" ; done

.PHONY: sample check
