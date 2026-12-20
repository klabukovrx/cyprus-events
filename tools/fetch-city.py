#!/usr/bin/env python3
"""Скачивает из OpenStreetMap (Overpass API) план города и собирает data/city/<id>.js:
здания с высотой, дороги с названиями, сушу по береговой линии, пляжи, зелень, воду и названия кварталов.

Запуск:  python3 tools/fetch-city.py limassol [--cache ПАПКА] [--refresh]
         python3 tools/fetch-city.py island     — точный контур всего острова (data/island.js)
Данные: © участники OpenStreetMap, лицензия ODbL.
"""
import argparse, datetime, hashlib, json, math, sys, time, urllib.parse, urllib.request
from pathlib import Path

CITIES = {
    # bbox: юг, запад, север, восток
    "limassol": {"name": "Лимассол", "bbox": (34.640, 32.985, 34.730, 33.130)},
    "nicosia": {"name": "Никосия", "bbox": (35.120, 33.300, 35.210, 33.420)},
    "larnaca": {"name": "Ларнака", "bbox": (34.870, 33.580, 34.960, 33.670)},
    "paphos": {"name": "Пафос", "bbox": (34.730, 32.390, 34.810, 32.470)},
}
MIRRORS = [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
UNIT = 0.5  # метров в единице координат
ROAD_CLASS = {"motorway": 0, "trunk": 0, "motorway_link": 0, "trunk_link": 0, "primary": 1, "primary_link": 1,
              "secondary": 2, "secondary_link": 2, "tertiary": 3, "tertiary_link": 3,
              "residential": 4, "unclassified": 4, "living_street": 4, "service": 5, "pedestrian": 6}
TYPE_H = {"house": 6, "detached": 6, "semidetached_house": 6, "terrace": 6, "bungalow": 4, "residential": 9,
          "apartments": 15, "hotel": 20, "dormitory": 12, "commercial": 11, "retail": 8, "office": 14, "supermarket": 7,
          "industrial": 8, "warehouse": 8, "church": 13, "chapel": 6, "cathedral": 18, "mosque": 12, "school": 9,
          "university": 12, "hospital": 14, "public": 10, "civic": 10, "stadium": 16, "parking": 9,
          "garage": 3, "garages": 3, "shed": 3, "hut": 3, "roof": 4, "carport": 3, "kiosk": 3, "greenhouse": 3, "ruins": 3}


def overpass(query, cache, refresh):
    key = cache / (hashlib.sha1(query.encode()).hexdigest()[:16] + ".json")
    if key.exists() and not refresh:
        return json.loads(key.read_text(encoding="utf-8"))
    body = urllib.parse.urlencode({"data": query}).encode()
    wait = 5
    for attempt in range(8):
        url = MIRRORS[attempt % len(MIRRORS)]
        try:
            req = urllib.request.Request(url, data=body, headers={"User-Agent": "city-map-builder/1.0"})
            with urllib.request.urlopen(req, timeout=300) as r:
                raw = r.read()
            data = json.loads(raw)
            if "elements" not in data:
                raise ValueError("нет elements")
            if data.get("remark"):
                raise ValueError(data["remark"][:120])
            key.write_bytes(raw)
            return data
        except Exception as e:  # noqa: BLE001
            print(f"  {url.split('/')[2]}: {str(e)[:100]} — повтор через {wait} с", file=sys.stderr)
            time.sleep(wait)
            wait = min(60, wait * 2)
    raise SystemExit("Overpass недоступен, попробуй позже")


def area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2


def simplify(p, tol):
    """Дуглас — Пекер для ломаной."""
    if len(p) < 3:
        return p
    keep = [False] * len(p); keep[0] = keep[-1] = True
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = p[a]; bx, by = p[b]; dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy)
        best, bi = 0, -1
        for i in range(a + 1, b):
            # у замкнутого кольца концы совпадают — тогда меряем расстояние до самой точки
            d = abs((p[i][0] - ax) * dy - (p[i][1] - ay) * dx) / L if L > 1e-6 else math.hypot(p[i][0] - ax, p[i][1] - ay)
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True; stack += [(a, bi), (bi, b)]
    return [q for q, k in zip(p, keep) if k]


def quant(p):
    out = []
    for x, y in p:
        q = (round(x / UNIT), round(y / UNIT))
        if not out or out[-1] != q:
            out.append(q)
    return out


def delta(q):
    flat = [q[0][0], q[0][1]]
    for i in range(1, len(q)):
        flat += [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]]
    return flat


def clip_line(p, R):
    """Куски ломаной внутри прямоугольника R=(x0,y0,x1,y1), с точками пересечения на границе."""
    x0, y0, x1, y1 = R
    inside = lambda q: x0 <= q[0] <= x1 and y0 <= q[1] <= y1
    def cut(a, b):  # отрезок a-b -> (t0, t1) внутри R или None
        t0, t1 = 0.0, 1.0; dx, dy = b[0] - a[0], b[1] - a[1]
        for pp, qq in ((-dx, a[0] - x0), (dx, x1 - a[0]), (-dy, a[1] - y0), (dy, y1 - a[1])):
            if pp == 0:
                if qq < 0: return None
            else:
                t = qq / pp
                if pp < 0:
                    if t > t1: return None
                    t0 = max(t0, t)
                else:
                    if t < t0: return None
                    t1 = min(t1, t)
        return t0, t1
    pieces, cur = [], []
    for i in range(len(p) - 1):
        a, b = p[i], p[i + 1]; c = cut(a, b)
        if c is None:
            if cur: pieces.append(cur); cur = []
            continue
        t0, t1 = c
        A = (a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0)
        B = (a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1)
        if not cur: cur = [A]
        cur.append(B)
        if t1 < 1.0:
            pieces.append(cur); cur = []
    if cur: pieces.append(cur)
    return [q for q in pieces if len(q) >= 2]


def land_polygons(chains, R):
    """Суша внутри R по береговой линии OSM (суша слева по ходу линии)."""
    x0, y0, x1, y1 = R; W, H = x1 - x0, y1 - y0; eps = 0.01
    def tpos(q):  # позиция на границе против часовой стрелки от юго-западного угла; None — точка не на границе
        x, y = q
        if abs(y - y0) < eps: return x - x0
        if abs(x - x1) < eps: return W + (y - y0)
        if abs(y - y1) < eps: return W + H + (x1 - x)
        if abs(x - x0) < eps: return 2 * W + H + (y1 - y)
        return None
    corners = [(W, (x1, y0)), (W + H, (x1, y1)), (2 * W + H, (x0, y1)), (2 * W + 2 * H, (x0, y0))]
    P = 2 * W + 2 * H
    polys, open_pieces = [], []
    for ch in chains:
        closed = ch[0] == ch[-1]
        pieces = clip_line(ch, R)
        if closed and len(pieces) == 1 and len(pieces[0]) == len(ch):
            polys.append(pieces[0][:-1]); continue
        if closed and len(pieces) > 1 and tpos(pieces[0][0]) is None and tpos(pieces[-1][-1]) is None:
            pieces = [pieces[-1] + pieces[0][1:]] + pieces[1:-1]  # кольцо разрезано в произвольной точке
        for pc in pieces:
            a, b = tpos(pc[0]), tpos(pc[-1])
            if a is not None and b is not None:
                open_pieces.append({"p": pc, "a": a, "b": b, "used": False})
    if not open_pieces:
        return polys, len(chains) == 0 or None
    for first in open_pieces:
        if first["used"]: continue
        ring, cur = [], first
        for _ in range(len(open_pieces) + 1):
            cur["used"] = True; ring += cur["p"]
            nxt = min(open_pieces, key=lambda o: (o["a"] - cur["b"]) % P)
            d = (nxt["a"] - cur["b"]) % P
            for ct, cp in corners + [(c + P, q) for c, q in corners]:
                if cur["b"] < ct < cur["b"] + d: ring.append(cp)
            if nxt is first: break
            if nxt["used"]: break
            cur = nxt
        if len(ring) >= 3: polys.append(ring)
    return polys, False


def build(city_id, cache, refresh):
    cfg = CITIES[city_id]; S, Wst, N, E = cfg["bbox"]; B = f"{S},{Wst},{N},{E}"
    lat0, lon0 = (S + N) / 2, (Wst + E) / 2
    kx, ky = math.cos(math.radians(lat0)) * 111320.0, 110540.0
    xy = lambda g: ((g["lon"] - lon0) * kx, (g["lat"] - lat0) * ky)
    R = ((Wst - lon0) * kx, (S - lat0) * ky, (E - lon0) * kx, (N - lat0) * ky)
    inR = lambda q: R[0] <= q[0] <= R[2] and R[1] <= q[1] <= R[3]

    print("здания…"); bd = overpass(f"[out:json][timeout:240];(way[building]({B});relation[building]({B}););out tags geom qt;", cache, refresh)
    hw = "|".join(sorted(ROAD_CLASS))
    print("дороги…"); rd = overpass(f'[out:json][timeout:180];way[highway~"^({hw})$"]({B});out tags geom qt;', cache, refresh)
    print("берег, зелень, вода…"); ms = overpass(
        f'[out:json][timeout:180];(way[natural~"^(coastline|beach|water|wood|scrub)$"]({B});way[leisure~"^(park|garden|pitch|golf_course|playground)$"]({B});'
        f'way[landuse~"^(grass|forest|recreation_ground|cemetery|meadow|orchard|farmland)$"]({B});node[place~"^(suburb|quarter|neighbourhood)$"]({B}););out tags geom qt;', cache, refresh)

    # --- здания
    b_flat, nb, tagged = [], 0, 0
    def add_building(geom, tags, oid):
        nonlocal nb, tagged
        p = [xy(g) for g in geom]
        if len(p) > 1 and p[0] == p[-1]: p = p[:-1]
        if len(p) < 3: return
        cx, cy = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)
        if not inR((cx, cy)): return
        a = abs(area(p))
        if a < 12: return
        if len(p) > 8: p = simplify(p + [p[0]], 0.6)[:-1]
        q = quant(p)
        if len(q) > 1 and q[0] == q[-1]: q = q[:-1]
        if len(q) < 3: return
        if area(q) < 0: q.reverse()  # против часовой стрелки: по обходу понятно, какая стена смотрит на зрителя
        h = None
        try:
            if tags.get("height"): h = float(str(tags["height"]).replace("m", "").replace(",", ".").strip())
            elif tags.get("building:levels"): h = float(str(tags["building:levels"]).split(";")[0].replace(",", ".")) * 3.2 + 1
        except ValueError: h = None
        if h: tagged += 1
        else:
            t = tags.get("building", "yes")
            h = TYPE_H.get(t) or (3.5 if a < 60 else 6.5 if a < 260 else 10 if a < 700 else 9)
            h *= 0.85 + (oid * 2654435761 % 1000) / 1000 * 0.35  # небольшой разброс, чтобы кварталы не были плоскими
        b_flat.extend([len(q), max(2, min(255, round(h)))] + delta(q)); nb += 1
    for e in bd["elements"]:
        tags = e.get("tags", {})
        if tags.get("building") == "no" or tags.get("location") == "underground": continue
        if e["type"] == "way" and e.get("geometry"): add_building(e["geometry"], tags, e["id"])
        elif e["type"] == "relation":
            for m in e.get("members", []):
                if m.get("role") == "outer" and m.get("geometry"): add_building(m["geometry"], tags, e["id"])

    # --- дороги
    names, name_ix, r_flat, nr = [], {}, [], 0
    Rm = (R[0] - 1, R[1] - 1, R[2] + 1, R[3] + 1)
    for e in rd["elements"]:
        tags = e.get("tags", {}); cls = ROAD_CLASS.get(tags.get("highway"))
        if cls is None or not e.get("geometry"): continue
        if tags.get("tunnel") in ("yes", "building_passage"): continue
        if cls == 5 and tags.get("service") in ("parking_aisle", "driveway", "drive-through"): continue
        if tags.get("area") == "yes": continue
        nm = tags.get("name:en") or tags.get("int_name") or tags.get("name") or ""
        ni = -1
        if nm and cls != 5:
            ni = name_ix.setdefault(nm, len(names))
            if ni == len(names): names.append(nm)
        for piece in clip_line([xy(g) for g in e["geometry"]], Rm):
            q = quant(simplify(piece, 0.8))
            if len(q) < 2: continue
            r_flat.extend([len(q), cls, ni] + delta(q)); nr += 1

    # --- берег, полигоны, подписи
    ways = [e for e in ms["elements"] if e["type"] == "way" and e.get("geometry")]
    coast = [[xy(g) for g in e["geometry"]] for e in ways if e.get("tags", {}).get("natural") == "coastline"]
    chains = []
    key = lambda q: (round(q[0], 2), round(q[1], 2))
    pool = coast[:]
    while pool:
        ch = pool.pop()
        grown = True
        while grown and key(ch[0]) != key(ch[-1]):
            grown = False
            for i, o in enumerate(pool):
                if key(o[0]) == key(ch[-1]): ch = ch + o[1:]; pool.pop(i); grown = True; break
                if key(o[-1]) == key(ch[0]): ch = o + ch[1:]; pool.pop(i); grown = True; break
        if key(ch[0]) == key(ch[-1]): ch[-1] = ch[0]
        chains.append(ch)
    land, all_land = land_polygons(chains, R)
    if not land: land = [[(R[0], R[1]), (R[2], R[1]), (R[2], R[3]), (R[0], R[3])]]
    land_out = [delta(quant(simplify(p + [p[0]], 1.5)[:-1])) for p in land]

    polys = []
    for e in ways:
        t = e.get("tags", {})
        kind = 0 if t.get("natural") == "beach" else 2 if t.get("natural") == "water" else 1 if (t.get("leisure") or t.get("landuse") or t.get("natural") in ("wood", "scrub")) else None
        if kind is None: continue
        p = [xy(g) for g in e["geometry"]]
        if len(p) < 4 or key(p[0]) != key(p[-1]): continue
        if not any(inR(q) for q in p) or abs(area(p[:-1])) < 150: continue
        q = quant(simplify(p, 1.5)[:-1])
        if len(q) >= 3: polys.append([kind] + delta(q))
    labels = []
    for e in ms["elements"]:
        if e["type"] != "node": continue
        t = e.get("tags", {}); nm = t.get("name:ru") or t.get("name:en") or t.get("name")
        if nm: x, y = xy(e); labels.append([round(x / UNIT), round(y / UNIT), nm])

    out = {"id": city_id, "name": cfg["name"], "unit": UNIT, "lat0": lat0, "lon0": lon0, "kx": kx, "ky": ky,
           "rect": [round(v / UNIT) for v in R], "updated": datetime.date.today().isoformat(),
           "source": "© OpenStreetMap contributors, ODbL", "land": land_out, "polys": polys, "labels": labels,
           "names": names, "roads": r_flat, "buildings": b_flat}
    dst = Path(__file__).resolve().parent.parent / "data" / "city"; dst.mkdir(parents=True, exist_ok=True)
    js = "/* План города из OpenStreetMap. Не править руками: python3 tools/fetch-city.py " + city_id + " */\n"
    js += "window.CY_CITY = window.CY_CITY || {}; window.CY_CITY[" + json.dumps(city_id) + "] = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n"
    (dst / f"{city_id}.js").write_text(js, encoding="utf-8")
    import gzip
    print(f"{city_id}: зданий {nb} (с высотой из OSM: {tagged}), дорог {nr}, названий улиц {len(names)}, суша: {len(land)} полигон(ов), "
          f"полигонов {len(polys)}, подписей {len(labels)}; файл {len(js.encode()) / 1e6:.2f} МБ, в gzip {len(gzip.compress(js.encode())) / 1e6:.2f} МБ")


def build_island(cache, refresh):
    """Точный контур всего острова — общая подложка, поверх которой при приближении появляются планы городов."""
    L0, B1, K, M = 32.22, 35.73, 0.81815, 110540.0   # та же проекция, что у карты острова в src/cymap.js
    unit = 5.0
    S, Wst, N, E = 34.50, 32.20, 35.75, 34.65
    print("берег острова…"); d = overpass(f"[out:json][timeout:240];way[natural=coastline]({S},{Wst},{N},{E});out geom qt;", cache, refresh)
    xy = lambda g: ((g["lon"] - L0) * K * M, (g["lat"] - B1) * M)
    key = lambda q: (round(q[0], 2), round(q[1], 2))
    pool = [[xy(g) for g in e["geometry"]] for e in d["elements"] if e.get("geometry")]
    ends = {}
    for i, w in enumerate(pool): ends.setdefault(key(w[0]), []).append(i)
    used, rings = [False] * len(pool), []
    for i, w in enumerate(pool):
        if used[i]: continue
        used[i] = True; ch = list(w)
        while key(ch[0]) != key(ch[-1]):
            nxt = [j for j in ends.get(key(ch[-1]), []) if not used[j]]
            if not nxt: break
            used[nxt[0]] = True; ch += pool[nxt[0]][1:]
        if key(ch[0]) == key(ch[-1]) and len(ch) > 3: rings.append(ch[:-1])
    out = []
    for r in rings:
        a = abs(area(r))
        if a < 4e4: continue                      # мелкие скалы
        tol = 25 if a > 1e8 else 12
        p = simplify(r + [r[0]], tol)[:-1]
        if len(p) < 3: continue
        q = []
        for x, y in p:
            c = (round(x / unit), round(y / unit))
            if not q or q[-1] != c: q.append(c)
        if len(q) >= 3: out.append(delta(q))
    out.sort(key=len, reverse=True)
    js = "/* Контур Кипра из OpenStreetMap. Не править руками: python3 tools/fetch-city.py island */\n"
    js += "window.CY_ISLAND = " + json.dumps({"unit": unit, "updated": datetime.date.today().isoformat(), "source": "© OpenStreetMap contributors, ODbL", "land": out}, separators=(",", ":")) + ";\n"
    (Path(__file__).resolve().parent.parent / "data" / "island.js").write_text(js, encoding="utf-8")
    print(f"island: колец {len(out)}, точек {sum(len(o) for o in out) // 2}, файл {len(js) / 1e3:.0f} КБ")

    # главные дороги всего острова: чтобы сеть не обрывалась на границе плана города
    main = {k: v for k, v in ROAD_CLASS.items() if v <= 3}
    hw = "|".join(sorted(main))
    print("главные дороги острова…"); d = overpass(f'[out:json][timeout:300];way[highway~"^({hw})$"]({S},{Wst},{N},{E});out tags geom qt;', cache, refresh)
    flat, n = [], 0
    for e in d["elements"]:
        t = e.get("tags", {}); cls = main.get(t.get("highway"))
        if cls is None or not e.get("geometry") or t.get("tunnel") == "yes": continue
        pts = simplify([xy(g) for g in e["geometry"]], 10)
        q = []
        for x, y in pts:
            c = (round(x / unit), round(y / unit))
            if not q or q[-1] != c: q.append(c)
        if len(q) < 2: continue
        flat.extend([len(q), cls] + delta(q)); n += 1
    js = "/* Главные дороги Кипра из OpenStreetMap. Не править руками: python3 tools/fetch-city.py island */\n"
    js += "window.CY_ROADS = " + json.dumps({"unit": unit, "updated": datetime.date.today().isoformat(), "source": "© OpenStreetMap contributors, ODbL", "roads": flat}, separators=(",", ":")) + ";\n"
    (Path(__file__).resolve().parent.parent / "data" / "island-roads.js").write_text(js, encoding="utf-8")
    import gzip
    print(f"island-roads: отрезков {n}, файл {len(js) / 1e6:.2f} МБ, в gzip {len(gzip.compress(js.encode())) / 1e6:.2f} МБ")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("city", choices=sorted(CITIES) + ["island"])
    ap.add_argument("--cache", default=str(Path(__file__).resolve().parent / ".cache"))
    ap.add_argument("--refresh", action="store_true", help="скачать заново, не брать из кеша")
    a = ap.parse_args()
    c = Path(a.cache); c.mkdir(parents=True, exist_ok=True)
    build_island(c, a.refresh) if a.city == "island" else build(a.city, c, a.refresh)
