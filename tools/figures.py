"""paper-kit figure helpers: plain SVG for print, Python standard library only.

    import sys; sys.path.insert(0, "<path to paper-kit>/tools")
    from figures import Fig, nice_axis, bars, lines, save_numbers

    f = Fig(340, 200)                       # one column ~ 3.3 in; a wide figure ~ 7 in (680 px)
    bars(f, ["a", "b"], [3, 7], title="...", unit="KB")
    f.save("docs/paper/fig/sizes.svg")
    save_numbers("docs/paper/fig/numbers.json", {"size_a": 3})

Rules the helpers keep (learned on two papers):
  - axis maxima are "nice" numbers (1, 2, 2.5, 5 x 10^n), ticks never land on odd values;
  - labels have room: the plot area leaves margins for tick labels and the axis title;
  - one accent colour and grey; a second series gets the second colour, never more than four series;
  - every number a figure shows is written to numbers.json, so the text can be checked against it.
"""
import json
import math
import os

INK = "#111"
GREY = "#888"
LIGHT = "#ddd"
COLOURS = ["#352879", "#c0602a", "#4a7a3a", "#9a2f6a"]
FONT = "font-family='Helvetica Neue, Helvetica, Arial, sans-serif'"


def esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class Fig:
    def __init__(self, w, h):
        self.w, self.h, self.parts = w, h, []

    def add(self, s):
        self.parts.append(s)
        return self

    def text(self, x, y, s, size=10, anchor="start", weight="normal", fill=INK, extra=""):
        return self.add(f"<text x='{x:.1f}' y='{y:.1f}' font-size='{size}' text-anchor='{anchor}' "
                        f"font-weight='{weight}' fill='{fill}' {extra}>{esc(s)}</text>")

    def rect(self, x, y, w, h, fill, stroke="none", sw=0.6, rx=0):
        return self.add(f"<rect x='{x:.2f}' y='{y:.2f}' width='{max(w, 0):.2f}' height='{max(h, 0):.2f}' rx='{rx}' "
                        f"fill='{fill}' stroke='{stroke}' stroke-width='{sw}'/>")

    def line(self, x1, y1, x2, y2, stroke=INK, sw=0.7, dash=""):
        d = f" stroke-dasharray='{dash}'" if dash else ""
        return self.add(f"<line x1='{x1:.2f}' y1='{y1:.2f}' x2='{x2:.2f}' y2='{y2:.2f}' stroke='{stroke}' stroke-width='{sw}'{d}/>")

    def path(self, pts, stroke=INK, sw=1.2, fill="none"):
        d = " ".join(("M" if i == 0 else "L") + f"{x:.2f},{y:.2f}" for i, (x, y) in enumerate(pts))
        return self.add(f"<path d='{d}' stroke='{stroke}' stroke-width='{sw}' fill='{fill}' stroke-linejoin='round'/>")

    def arrow(self, x1, y1, x2, y2, col=INK, sw=0.8):
        a = math.atan2(y2 - y1, x2 - x1)
        hx = [x2 - 6 * math.cos(a - s) for s in (0.4, -0.4)]
        hy = [y2 - 6 * math.sin(a - s) for s in (0.4, -0.4)]
        self.line(x1, y1, x2, y2, col, sw)
        return self.add(f"<path d='M{x2:.1f},{y2:.1f} L{hx[0]:.1f},{hy[0]:.1f} L{hx[1]:.1f},{hy[1]:.1f} Z' fill='{col}'/>")

    def svg(self):
        return (f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {self.w} {self.h}' width='{self.w}' height='{self.h}' "
                f"{FONT} font-size='10' fill='{INK}'>\n" + "\n".join(self.parts) + "\n</svg>\n")

    def save(self, path):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        with open(path, "w") as f:      # a new file of our own: safe to open for writing
            f.write(self.svg())
        print("wrote", path)


def nice_axis(vmax, ticks=5):
    """(top, step) with top >= vmax, step in 1, 2, 2.5, 5 x 10^n."""
    if vmax <= 0:
        return 1, 0.2
    raw = vmax / ticks
    mag = 10 ** math.floor(math.log10(raw))
    for m in (1, 2, 2.5, 5, 10):
        step = m * mag
        if step * ticks >= vmax:
            break
    top = math.ceil(vmax / step - 1e-9) * step
    return top, step


def fmt(v):
    return f"{v:g}" if abs(v) < 1e6 else f"{v:.3g}"


def _frame(f, ymax, unit, left=38, right=10, top=22, bottom=28, title=None):
    top_v, step = nice_axis(ymax)
    x0, x1, y0, y1 = left, f.w - right, f.h - bottom, top
    sy = lambda v: y0 - (y0 - y1) * v / top_v
    v = 0.0
    while v <= top_v + 1e-9:
        f.line(x0, sy(v), x1, sy(v), LIGHT if v else INK, 0.5 if v else 0.8)
        f.text(x0 - 4, sy(v) + 3, fmt(round(v, 6)), 8, "end", fill=GREY)
        v += step
    if unit:
        f.text(x0 - 4, y1 - 9, unit, 8, "end", fill=GREY)
    if title:
        f.text(f.w / 2, 12, title, 10, "middle", "bold")
    return x0, x1, y0, y1, sy


def bars(f, labels, values, unit="", title=None, colour=COLOURS[0], value_labels=True, highlight=()):
    x0, x1, y0, y1, sy = _frame(f, max(values), unit, title=title)
    n = len(values)
    slot = (x1 - x0) / n
    bw = slot * 0.62
    for i, (lab, v) in enumerate(zip(labels, values)):
        x = x0 + slot * i + (slot - bw) / 2
        f.rect(x, sy(v), bw, y0 - sy(v), COLOURS[1] if lab in highlight else colour)
        if value_labels:
            f.text(x + bw / 2, sy(v) - 3, fmt(v), 8, "middle")
        f.text(x + bw / 2, y0 + 11, lab, 8, "middle")
    return f


def lines(f, xs, series, unit="", title=None, xlabel="", names=None):
    """series: list of y lists sharing xs. Legend at the top right when names are given."""
    x0, x1, y0, y1, sy = _frame(f, max(max(s) for s in series), unit, title=title)
    xmin, xmax = min(xs), max(xs)
    sx = lambda v: x0 + (x1 - x0) * (v - xmin) / ((xmax - xmin) or 1)
    xtop, xstep = nice_axis(xmax - xmin, 6)
    v = xmin
    while v <= xmax + 1e-9:
        f.line(sx(v), y0, sx(v), y0 + 3, INK, 0.6)
        f.text(sx(v), y0 + 12, fmt(round(v, 6)), 8, "middle", fill=GREY)
        v += xstep
    if xlabel:
        f.text((x0 + x1) / 2, f.h - 3, xlabel, 8, "middle", fill=GREY)
    for k, ys in enumerate(series):
        f.path([(sx(x), sy(y)) for x, y in zip(xs, ys)], COLOURS[k % len(COLOURS)])
    for k, name in enumerate(names or []):
        y = y1 + 4 + 11 * k
        f.line(x1 - 70, y, x1 - 58, y, COLOURS[k % len(COLOURS)], 2)
        f.text(x1 - 54, y + 3, name, 8)
    return f


def save_numbers(path, numbers):
    """Merge numbers into a JSON file; the text of the paper is checked against it."""
    old = {}
    if os.path.exists(path):
        with open(path) as fh:
            old = json.load(fh)
    old.update(numbers)
    with open(path, "w") as fh:
        json.dump(old, fh, indent=1, ensure_ascii=False, sort_keys=True)
        fh.write("\n")
    print("wrote", path, f"({len(old)} numbers)")
