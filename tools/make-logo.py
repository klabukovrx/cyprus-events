#!/usr/bin/env python3
"""Собирает логотип из контура острова (data/island.js): assets/logo.svg и assets/logo-wordmark.svg.
Запуск: python3 tools/make-logo.py"""
import json, math, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
src = (ROOT / "data/island.js").read_text(encoding="utf-8")
land = json.loads(re.search(r"window\.CY_ISLAND\s*=\s*(\{.*\});", src, re.S).group(1))["land"]

polys = []
for p in land:
    x, y, pts = p[0], p[1], [(p[0], p[1])]
    for i in range(2, len(p), 2):
        x += p[i]; y += p[i + 1]; pts.append((x, y))
    polys.append(pts)
main = max(polys, key=len)                      # главный остров
xs = [a for a, _ in main]; ys = [b for _, b in main]
x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)

def inside(px, py):
    c = False
    for i in range(len(main)):
        ax, ay = main[i]; bx, by = main[i - 1]
        if (ay > py) != (by > py) and px < (bx - ax) * (py - ay) / (by - ay) + ax:
            c = not c
    return c

SIZE, PAD, COLS = 512, 48, 25
w = SIZE - 2 * PAD
step = w / (COLS - 1)
sc = w / (x1 - x0)
h = (y1 - y0) * sc
top = (SIZE - h) / 2 + 6
rows = int(h / step) + 1
# «горячая точка» — Лимассол, на южном берегу
hot = (0.385, 0.86)

def mix(a, b, t):
    return "#" + "".join(f"{round(a[i] + (b[i] - a[i]) * t):02x}" for i in range(3))
VIOLET, PINK, ORANGE, GOLD = (150, 118, 255), (255, 79, 160), (255, 150, 70), (255, 216, 110)

dots = []
for r in range(rows + 1):
    for c in range(COLS):
        fx = c / (COLS - 1); px = x0 + fx * (x1 - x0)
        cy = top + r * step; py = y1 - (cy - top) / sc   # в данных ось Y направлена на север
        if not inside(px, py):
            continue
        d = math.hypot(fx - hot[0], (cy - top) / h * 0.62 - hot[1] * 0.62)
        t = max(0.0, 1 - d / 0.5)
        col = mix(VIOLET, PINK, min(1, t * 1.9)) if t < 0.52 else mix(PINK, ORANGE, (t - 0.52) / 0.3) if t < 0.82 else mix(ORANGE, GOLD, (t - 0.82) / 0.18)
        rad = step * (0.31 + 0.15 * t)
        dots.append(f'<circle cx="{PAD + c * step:.1f}" cy="{cy:.1f}" r="{rad:.1f}" fill="{col}" opacity="{0.8 + 0.2 * t:.2f}"/>')

hx, hy = PAD + hot[0] * w, top + hot[1] * h
pin = (f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="46" fill="#ff4fa0" opacity=".16"/>'
       f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="30" fill="#ff4fa0" opacity=".28"/>'
       f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="19" fill="#ff4fa0"/>'
       f'<circle cx="{hx:.1f}" cy="{hy:.1f}" r="9.5" fill="#fff"/>')
defs = ('<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1a52"/>'
        '<stop offset=".6" stop-color="#231a5c"/><stop offset="1" stop-color="#3a1a52"/></linearGradient></defs>')
mark = f'<rect width="{SIZE}" height="{SIZE}" rx="116" fill="url(#bg)"/>' + "".join(dots) + pin

(ROOT / "assets/logo.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" role="img" aria-label="CyprusEvents">{defs}{mark}</svg>\n', encoding="utf-8")
(ROOT / "assets/logo-wordmark.svg").write_text(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1840 512" role="img" aria-label="CyprusEvents">{defs}{mark}'
    '<text x="600" y="318" font-family="Inter,\'Helvetica Neue\',Arial,sans-serif" font-size="176" font-weight="800" textLength="1180" lengthAdjust="spacingAndGlyphs">'
    '<tspan fill="#f5f3ff">Cyprus</tspan><tspan fill="#ff4fa0">Events</tspan></text></svg>\n', encoding="utf-8")
print(f"точек: {len(dots)}")
