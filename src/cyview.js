/* ---------- Единая карта: остров из точек, который при приближении наклоняется и превращается в план города ----------
   Один canvas, без библиотек. Мир — метры в проекции карты острова: X = (lon − L0)·K·M, Y = (lat − B1)·M.
   Данные: data/island.js (контур острова) и data/city/<id>.js (планы городов, подгружаются при приближении);
   и то и другое собирает tools/fetch-city.py из OpenStreetMap.
   CyView.mount(stage, opt) → {zoom, flyTo, home, destroy}. */
(() => {
  const L0 = 32.22, B1 = 35.73, K = 0.81815, M = 110540;
  const U = M / 509.27924;                 /* метров в «единице» старой карты острова: шаг точек = 10 U */
  const BEAR = 18 * Math.PI / 180, TILT_KY = 0.62, TILT_KZ = 0.78;   /* поворот и наклон на плане города */
  const H_SCALE = 1.25, TILE = 800, S_MAX = 4;
  const FEATHER = 900;                     /* метров: на такой ширине край плана города растворяется */
  const COL = {sea: '#4b48b5', sea2: '#5a50c4', land: '#25235e', beach: '#6d5d78', green: '#2c5560',
    roof: '#8d9cf0', roofTall: '#a9b4ff', wallL: '#6b79d1', wallD: '#5261b6', edge: 'rgba(255,255,255,.28)',
    road: ['#c4c1ee', '#bcb9ea', '#b0ade2', '#a29fd8', '#8683c4', '#5d5ba4', '#9a8fd0']};
  const ROAD_W = [17, 14, 12, 10, 7, 4, 6];
  const HEAT = [[0, [98, 86, 214]], [.3, [150, 108, 255]], [.55, [255, 79, 160]], [.8, [255, 150, 70]], [1, [255, 216, 110]]];
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const world = (lat, lon) => [(Number(lon) - L0) * K * M, (Number(lat) - B1) * M];
  const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lsm = (a, b, s) => sm(Math.log(a), Math.log(b), Math.log(s));       /* плавная ступень по логарифму масштаба */
  function heatColor(h) { let i = 1; while (i < HEAT.length - 1 && h > HEAT[i][0]) i++; const [a, ca] = HEAT[i - 1], [b, cb] = HEAT[i]; const t = Math.max(0, Math.min(1, (h - a) / (b - a))); return 'rgb(' + ca.map((v, k) => Math.round(v + (cb[k] - v) * t)).join(',') + ')'; }

  /* ---- остров: контур и сетка точек (считаем один раз) ---- */
  let ISLE = null;
  function island() {
    if (ISLE) return ISLE;
    const raw = window.CY_ISLAND || {unit: 1, land: []}; const u = raw.unit;
    const rings = raw.land.map((f) => { const p = new Float32Array(f.length); let x = 0, y = 0; for (let i = 0; i < f.length; i += 2) { x += f[i]; y += f[i + 1]; p[i] = x * u; p[i + 1] = y * u; } return p; });
    const path = new Path2D(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    rings.forEach((p) => { path.moveTo(p[0], p[1]); for (let i = 0; i < p.length; i += 2) { path.lineTo(p[i], p[i + 1]); if (p[i] < x0) x0 = p[i]; if (p[i] > x1) x1 = p[i]; if (p[i + 1] < y0) y0 = p[i + 1]; if (p[i + 1] > y1) y1 = p[i + 1]; } path.closePath(); });
    if (!rings.length) { x0 = 0; x1 = 1000 * U; y0 = -611 * U; y1 = 0; }
    /* точки: узлы сетки внутри контура; построчно ищем пересечения строки с контуром */
    const G = 10 * U, dots = [];
    for (let y = -G / 2; y > y0; y -= G) {
      const xs = [];
      rings.forEach((p) => { const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const yi = p[i * 2 + 1], yj = p[j * 2 + 1]; if ((yi > y) !== (yj > y)) xs.push(p[i * 2] + (p[j * 2] - p[i * 2]) * (y - yi) / (yj - yi)); } });
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil((xs[k] - G / 2) / G) * G + G / 2; x < xs[k + 1]; x += G) dots.push([x, y]);
    }
    ISLE = {path, dots, x0, y0, x1, y1};
    return ISLE;
  }

  /* ---- главные дороги всего острова (data/island-roads.js): подгружаются при первом приближении ---- */
  let ROADS = null, roadsAsked = false;
  function loadRoads(then) {
    if (ROADS || roadsAsked) return; roadsAsked = true;
    const done = () => {
      const raw = window.CY_ROADS; if (!raw) return; const u = raw.unit, R = raw.roads, T = 8000, tiles = new Map();
      for (let i = 0; i < R.length;) {
        const n = R[i], cls = R[i + 1]; let x = 0, y = 0, t = null;
        for (let k = 0; k < n; k++) {
          x += R[i + 2 + k * 2]; y += R[i + 3 + k * 2]; const X = x * u, Y = y * u;
          if (!k) { const key = Math.floor(X / T) + ':' + Math.floor(Y / T); t = tiles.get(key); if (!t) { t = {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, roads: []}; tiles.set(key, t); } if (!t.roads[cls]) t.roads[cls] = new Path2D(); t.roads[cls].moveTo(X, Y); }
          else t.roads[cls].lineTo(X, Y);
          if (X < t.x0) t.x0 = X; if (X > t.x1) t.x1 = X; if (Y < t.y0) t.y0 = Y; if (Y > t.y1) t.y1 = Y;
        }
        i += 2 + n * 2;
      }
      ROADS = [...tiles.values()]; delete window.CY_ROADS; then();
    };
    if (window.CY_ROADS) return done();
    const sc = document.createElement('script'); sc.src = 'data/island-roads.js'; sc.onload = done; document.head.append(sc);
  }

  /* ---- планы городов ---- */
  const CITY = {}, LOADING = {};
  function loadCity(id) {
    if (CITY[id]) return Promise.resolve(CITY[id]);
    if (LOADING[id]) return LOADING[id];
    LOADING[id] = new Promise((ok, fail) => {
      const done = () => { const raw = (window.CY_CITY || {})[id]; if (!raw) return fail(new Error('нет данных')); CITY[id] = prepare(raw); delete window.CY_CITY[id]; ok(CITY[id]); };
      if ((window.CY_CITY || {})[id]) return done();
      const s = document.createElement('script'); s.src = 'data/city/' + id + '.js'; s.onload = done;
      s.onerror = () => { delete LOADING[id]; fail(new Error('сеть')); }; document.head.append(s);
    });
    return LOADING[id];
  }
  /* распаковка: координаты города — целые числа с дельтами, в метрах от центра города */
  function prepare(raw) {
    const u = raw.unit, tiles = new Map();
    const tileAt = (x, y) => { const k = Math.floor(x / TILE) + ':' + Math.floor(y / TILE); let t = tiles.get(k); if (!t) { t = {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, roads: [], roofs: new Path2D(), b: []}; tiles.set(k, t); } return t; };
    const grow = (t, x, y) => { if (x < t.x0) t.x0 = x; if (x > t.x1) t.x1 = x; if (y < t.y0) t.y0 = y; if (y > t.y1) t.y1 = y; };
    const ring = (flat, from, n) => { const p = new Float32Array(n * 2); let x = 0, y = 0; for (let i = 0; i < n; i++) { x += flat[from + i * 2]; y += flat[from + i * 2 + 1]; p[i * 2] = x * u; p[i * 2 + 1] = y * u; } return p; };
    const pathOf = (p, close, path) => { path.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]); if (close) path.closePath(); };
    const land = new Path2D(); raw.land.forEach((f) => pathOf(ring(f, 0, f.length / 2), true, land));
    const polys = [new Path2D(), new Path2D(), new Path2D()];
    raw.polys.forEach((f) => pathOf(ring(f, 1, (f.length - 1) / 2), true, polys[f[0]]));
    const rc = raw.rect.map((v) => v * u);
    const B = raw.buildings; let maxH = 0;
    for (let i = 0; i < B.length;) {
      const n = B[i], h = B[i + 1] * H_SCALE, p = ring(B, i + 2, n); i += 2 + n * 2;
      let cx = 0, cy = 0; for (let k = 0; k < p.length; k += 2) { cx += p[k]; cy += p[k + 1]; } cx /= n; cy /= n;
      const t = tileAt(cx, cy); for (let k = 0; k < p.length; k += 2) grow(t, p[k], p[k + 1]);
      t.b.push({p, h, cx, cy, d: 0, e: Math.min(cx - rc[0], rc[2] - cx, cy - rc[1], rc[3] - cy)}); pathOf(p, true, t.roofs); if (h > maxH) maxH = h;
    }
    const R = raw.roads, named = [];
    for (let i = 0; i < R.length;) {
      const n = R[i], cls = R[i + 1], ni = R[i + 2], p = ring(R, i + 3, n); i += 3 + n * 2;
      const t = tileAt(p[0], p[1]); for (let k = 0; k < p.length; k += 2) grow(t, p[k], p[k + 1]);
      if (!t.roads[cls]) t.roads[cls] = new Path2D(); pathOf(p, false, t.roads[cls]);
      if (ni >= 0 && n >= 2) { const m = Math.floor(n / 2) * 2 - 2; let len = 0; for (let k = 2; k < p.length; k += 2) len += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]); named.push({name: raw.names[ni], cls, len, x: (p[m] + p[m + 2]) / 2, y: (p[m + 1] + p[m + 3]) / 2, dx: p[m + 2] - p[m], dy: p[m + 3] - p[m + 1]}); }
    }
    named.sort((a, b) => a.cls - b.cls || b.len - a.len);
    /* место города в общем мире: сдвиг и небольшая поправка масштаба по X (у города своя широта) */
    const [cx0, cy0] = world(raw.lat0, raw.lon0), rx = K * M / raw.kx;
    /* море города: рамка минус суша (заливка по правилу «чёт-нечет») */
    const sea = new Path2D(); sea.rect(rc[0], rc[1], rc[2] - rc[0], rc[3] - rc[1]); sea.addPath(land);
    return {rect: rc, land, sea, polys, tiles: [...tiles.values()], named, maxH, cx0, cy0, rx, shownAt: 0,
      labels: raw.labels.map(([x, y, name]) => ({x: x * u, y: y * u, name}))};
  }

  function mount(stage, opt) {
    const view = opt.view, isle = island(), plans = (opt.plans || []).map((pl) => { const [x0, y0] = world(pl.bbox[0], pl.bbox[1]), [x1, y1] = world(pl.bbox[2], pl.bbox[3]); return {id: pl.id, x0, y0, x1, y1, failed: false}; });
    const cv = document.createElement('canvas'); cv.className = 'cy-canvas'; stage.prepend(cv);
    const ctx = cv.getContext('2d');
    let oc = null, octx = null;          /* запасной слой: на нём край плана города растворяется перед наложением */
    let W = 1, H = 1, dpr = 1, raf = 0, dead = false, anim = null, region;
    let COS = 1, SIN = 0, KY = 1, KZ = 0, tilt = 0;
    const tw = new Map();
    (opt.markers || []).forEach((m) => { const [x, y] = world(m.lat, m.lon); m.x = x; m.y = y; });

    /* точки острова: «тепло» от ближайших ивентов */
    const hot = (opt.heat || []).map(([la, lo]) => world(la, lo));
    const dots = isle.dots.map(([x, y]) => { let sum = 0; for (let i = 0; i < hot.length; i++) { const dx = (x - hot[i][0]) / U, dy = (y - hot[i][1]) / U, q = dx * dx + dy * dy; if (q < 20000) sum += Math.exp(-q / 2400); } const h = 1 - Math.exp(-sum * .5); return {x, y, r: (2.7 + h * 1.3) * U, col: heatColor(h), a: .5 + h * .5}; });
    const clusters = []; hot.forEach(([x, y]) => { const c = clusters.find((c) => Math.hypot(c.x - x, c.y - y) < 34 * U); if (c) { c.x = (c.x * c.n + x) / (c.n + 1); c.y = (c.y * c.n + y) / (c.n + 1); c.n++; } else clusters.push({x, y, n: 1}); });
    const dist = (opt.districts || []).map((d) => { const path = new Path2D(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; (d.rings || []).forEach((r, ri) => { r.forEach(([la, lo], i) => { const [x, y] = world(la, lo); if (i) path.lineTo(x, y); else path.moveTo(x, y); if (!ri) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }); path.closePath(); }); return {path, name: d.name, x: (x0 + x1) / 2, y: (y0 + y1) / 2}; });
    const hwy = new Path2D(); (opt.roads || []).forEach((r) => r.forEach(([la, lo], i) => { const [x, y] = world(la, lo); if (i) hwy.lineTo(x, y); else hwy.moveTo(x, y); }));

    /* pad — полосы сверху и снизу, занятые фильтрами и меню: весь остров вписываем в свободную часть */
    const pad = Object.assign({top: 0, bottom: 0}, opt.pad || {});
    const fit = () => Math.min(W / ((isle.x1 - isle.x0) * 1.08), Math.max(120, H - pad.top - pad.bottom) / ((isle.y1 - isle.y0) * 1.08));
    const homeY = (s) => (isle.y0 + isle.y1) / 2 + (pad.top - pad.bottom) / 2 / s;
    const params = () => { tilt = lsm(.012, .12, view.s); const b = BEAR * tilt; COS = Math.cos(b); SIN = Math.sin(b); KY = 1 - (1 - TILT_KY) * tilt; KZ = TILT_KZ * tilt; };
    const clamp = () => {
      if (!(view.s > 0)) { view.s = fit(); view.x = (isle.x0 + isle.x1) / 2; view.y = homeY(view.s); }
      view.s = Math.max(fit() * .85, Math.min(S_MAX, view.s));
      view.x = Math.max(isle.x0, Math.min(isle.x1, view.x)); view.y = Math.max(isle.y0, Math.min(isle.y1, view.y)); params();
    };
    const unproject = (px, py) => { const rx = (px - W / 2) / view.s, ry = -(py - H / 2) / (view.s * KY); return [view.x + rx * COS + ry * SIN, view.y - rx * SIN + ry * COS]; };

    function draw(now) {
      raf = 0; if (dead || W < 2) return;
      const t0 = performance.now();
      if (anim) stepAnim(now);
      const s = view.s;
      const ax = COS * s, bx = -SIN * s, ay = -SIN * s * KY, by = -COS * s * KY;
      const ox = W / 2 - (view.x * COS - view.y * SIN) * s, oy = H / 2 + (view.x * SIN + view.y * COS) * s * KY;
      const ground = () => ctx.setTransform(dpr * ax, dpr * ay, dpr * bx, dpr * by, dpr * ox, dpr * oy);
      const flat = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cs = [unproject(-40, -40), unproject(W + 40, -40), unproject(W + 40, H + 240), unproject(-40, H + 240)];
      const vx0 = Math.min(...cs.map((c) => c[0])), vx1 = Math.max(...cs.map((c) => c[0])), vy0 = Math.min(...cs.map((c) => c[1])), vy1 = Math.max(...cs.map((c) => c[1]));
      let again = false;

      /* море и суша: издалека их нет (только точки), вблизи — сплошные */
      const landA = lsm(.006, .025, s), dotA = 1 - lsm(.008, .03, s), farA = 1 - lsm(.012, .04, s);
      const dotMax = 7 / s;      /* точки не раздуваются при приближении, а тают */
      flat(); ctx.clearRect(0, 0, W, H);
      if (landA > .01) { ctx.globalAlpha = landA; ctx.fillStyle = COL.sea; ctx.fillRect(0, 0, W, H); ground(); ctx.fillStyle = COL.land; ctx.fill(isle.path); ctx.globalAlpha = 1; }
      /* точки */
      if (dotA > .01) {
        ground();
        for (let i = 0; i < dots.length; i++) { const d = dots[i]; if (d.x < vx0 || d.x > vx1 || d.y < vy0 || d.y > vy1) continue; ctx.globalAlpha = d.a * dotA; ctx.fillStyle = d.col; ctx.beginPath(); ctx.arc(d.x, d.y, Math.min(d.r, dotMax), 0, 6.2832); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
      /* районы и схема шоссе — только на общем виде */
      if (farA > .01) {
        ground(); ctx.globalAlpha = farA; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        if (dist.length) { ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1 / s; ctx.setLineDash([3 / s, 4 / s]); dist.forEach((d) => ctx.stroke(d.path)); }
        ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1.4 / s; ctx.setLineDash([2 / s, 5 / s]); ctx.stroke(hwy); ctx.setLineDash([]);
        flat(); ctx.globalAlpha = farA * dotA;
        clusters.forEach((c) => { const x = ox + c.x * ax + c.y * bx, y = oy + c.x * ay + c.y * by, r = (16 + Math.min(4, c.n) * 5) * U * s; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,170,90,.34)'); g.addColorStop(.7, 'rgba(255,90,150,.16)'); g.addColorStop(1, 'rgba(255,90,150,.05)'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * KY, 0, 0, 6.2832); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.34)'; ctx.lineWidth = 1; ctx.stroke(); });
        ctx.globalAlpha = farA;
        if (dist.length) { ctx.font = '600 ' + Math.max(9, Math.min(15, 13 * U * s)) + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.32)'; try { ctx.letterSpacing = '2px'; } catch (er) {} dist.forEach((d) => ctx.fillText(String(d.name).toUpperCase(), ox + d.x * ax + d.y * bx, oy + d.x * ay + d.y * by)); try { ctx.letterSpacing = '0px'; } catch (er) {} }
        ctx.globalAlpha = 1;
      }

      /* главные дороги острова: видны со среднего масштаба и не обрываются на границах городов */
      if (s > .005) {
        if (!ROADS) loadRoads(() => render());
        else {
          const ra = lsm(.006, .02, s); ground(); ctx.globalAlpha = ra; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          const rv = ROADS.filter((t) => t.x1 >= vx0 && t.x0 <= vx1 && t.y1 >= vy0 && t.y0 <= vy1);
          for (let k = 3; k >= 0; k--) {
            if ((k === 3 && s < .03) || (k === 2 && s < .012)) continue;
            ctx.strokeStyle = COL.road[k]; ctx.lineWidth = Math.max(ROAD_W[k], (k === 0 ? 1.7 : k === 1 ? 1.3 : 1) / s);
            rv.forEach((t) => { if (t.roads[k]) ctx.stroke(t.roads[k]); });
          }
          ctx.globalAlpha = 1;
        }
      }

      /* планы городов: подгружаем при приближении и плавно проявляем */
      const placed = [], cityA = lsm(.02, .05, s);
      const free = (x, y, rad) => { for (let i = 0; i < placed.length; i++) { const o = placed[i]; if (Math.hypot(o[0] - x, o[1] - y) < (o[2] + rad) * .8) return false; } return true; };
      plans.forEach((pl) => {
        if (s < .012 || pl.x1 < vx0 || pl.x0 > vx1 || pl.y1 < vy0 || pl.y0 > vy1) return;
        const c = CITY[pl.id];
        if (!c) { if (!pl.failed) loadCity(pl.id).then((c) => { c.shownAt = performance.now(); render(); }, () => { pl.failed = true; }); return; }
        if (!c.shownAt) c.shownAt = now || performance.now();
        const born = Math.min(1, ((now || performance.now()) - c.shownAt) / 400); if (born < 1) again = true;
        const A = cityA * born; if (A < .01) return;
        /* видимая область в координатах города */
        const lx0 = (vx0 - c.cx0) / c.rx, lx1 = (vx1 - c.cx0) / c.rx, ly0 = vy0 - c.cy0 - c.maxH, ly1 = vy1 - c.cy0;
        const vis = c.tiles.filter((t) => t.x1 >= lx0 && t.x0 <= lx1 && t.y1 >= ly0 && t.y0 <= ly1);
        const r = c.rect;
        /* если в кадр попадает край плана — рисуем на запасном слое и растворяем край; иначе прямо на холсте */
        const inner = lx0 > r[0] + FEATHER && lx1 < r[2] - FEATHER && vy0 - c.cy0 > r[1] + FEATHER && ly1 < r[3] - FEATHER;
        if (!inner && (!oc || oc.width !== cv.width || oc.height !== cv.height)) { oc = document.createElement('canvas'); oc.width = cv.width; oc.height = cv.height; octx = oc.getContext('2d'); }
        const g = inner ? ctx : octx;
        const local = () => { g.setTransform(dpr * ax, dpr * ay, dpr * bx, dpr * by, dpr * ox, dpr * oy); g.transform(c.rx, 0, 0, 1, c.cx0, c.cy0); };
        if (!inner) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, oc.width, oc.height); }
        local(); g.globalAlpha = inner ? A : 1;
        g.save(); g.beginPath(); g.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); g.clip();
        g.fillStyle = COL.sea; g.fill(c.sea, 'evenodd');
        g.fillStyle = COL.land; g.fill(c.land);
        g.save(); g.clip(c.land);
        g.fillStyle = COL.green; g.fill(c.polys[1]); g.fillStyle = COL.beach; g.fill(c.polys[0]); g.fillStyle = COL.sea2; g.fill(c.polys[2]);
        g.restore();
        g.lineCap = 'round'; g.lineJoin = 'round';
        for (let k = 6; k >= 0; k--) {
          if ((k === 5 && s < .55) || (k >= 4 && s < .16) || (k === 3 && s < .045)) continue;
          g.strokeStyle = COL.road[k]; g.lineWidth = Math.max(ROAD_W[k], (k <= 3 ? 1.5 : .9) / s);
          vis.forEach((t) => { if (t.roads[k]) g.stroke(t.roads[k]); });
        }
        g.restore();
        /* здания */
        let count = 0; vis.forEach((t) => { count += t.b.length; });
        const mode = s < .1 ? 0 : (s < .75 || count > 9000) ? 1 : 2;      /* 0 — слишком мелко, 1 — плоские контуры, 2 — объёмные */
        if (mode === 1) {
          /* издалека: контуры двумя слоями со сдвигом — дёшево и даёт намёк на объём */
          g.fillStyle = COL.wallD; vis.forEach((t) => g.fill(t.roofs));
          const m = g.getTransform(); g.setTransform(m.a, m.b, m.c, m.d, m.e, m.f - 9 * s * KZ * dpr);
          g.fillStyle = COL.roof; vis.forEach((t) => g.fill(t.roofs));
        }
        if (!inner) {
          /* растворяем четыре края плана и накладываем слой на холст */
          local(); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1;
          const big = 4000, w = r[2] - r[0], h = r[3] - r[1];
          const strip = (x0, y0, x1, y1, rx0, ry0, rw, rh) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(rx0, ry0, rw, rh); };
          strip(r[0], 0, r[0] + FEATHER, 0, r[0] - big, r[1] - big, FEATHER + big, h + 2 * big);
          strip(r[2], 0, r[2] - FEATHER, 0, r[2] - FEATHER, r[1] - big, FEATHER + big, h + 2 * big);
          strip(0, r[1], 0, r[1] + FEATHER, r[0] - big, r[1] - big, w + 2 * big, FEATHER + big);
          strip(0, r[3], 0, r[3] - FEATHER, r[0] - big, r[3] - FEATHER, w + 2 * big, FEATHER + big);
          g.globalCompositeOperation = 'source-over';
          ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = A; ctx.drawImage(oc, 0, 0); ctx.globalAlpha = 1;
        }
        if (mode === 2) {
          const list = [];
          vis.forEach((t) => { for (let i = 0; i < t.b.length; i++) { const b = t.b[i]; b.d = b.cx * c.rx * SIN + b.cy * COS; list.push(b); } });
          list.sort((a, b) => b.d - a.d);     /* дальние раньше */
          flat(); ctx.lineWidth = 1; ctx.strokeStyle = COL.edge;
          const X = new Float32Array(600), Y = new Float32Array(600);
          const cax = ax * c.rx, cay = ay * c.rx, cox = ox + c.cx0 * ax + c.cy0 * bx, coy = oy + c.cx0 * ay + c.cy0 * by;
          for (let q = 0; q < list.length; q++) {
            const b = list[q], p = b.p, n = Math.min(300, p.length / 2), hz = b.h * s * KZ;
            if (b.e < 40) continue; ctx.globalAlpha = b.e >= FEATHER ? A : A * b.e / FEATHER;      /* у края плана здания тают */
            let inx = false;
            for (let i = 0; i < n; i++) { X[i] = cox + p[i * 2] * cax + p[i * 2 + 1] * bx; Y[i] = coy + p[i * 2] * cay + p[i * 2 + 1] * by; if (X[i] > -20 && X[i] < W + 20 && Y[i] > -20 && Y[i] - hz < H + 20) inx = true; }
            if (!inx) continue;
            /* стены, обращённые к зрителю: контур идёт против часовой стрелки, значит на экране такая стена идёт слева направо */
            for (let pass = 0; pass < 2; pass++) {
              let any = false; ctx.beginPath();
              for (let i = 0; i < n; i++) {
                const j = (i + 1) % n, ex = X[j] - X[i]; if (ex <= 0.01) continue;
                const light = (Y[j] - Y[i]) < 0; if (light !== (pass === 0)) continue;
                ctx.moveTo(X[i], Y[i]); ctx.lineTo(X[j], Y[j]); ctx.lineTo(X[j], Y[j] - hz); ctx.lineTo(X[i], Y[i] - hz); ctx.closePath(); any = true;
              }
              if (any) { ctx.fillStyle = pass === 0 ? COL.wallL : COL.wallD; ctx.fill(); }
            }
            ctx.beginPath(); ctx.moveTo(X[0], Y[0] - hz); for (let i = 1; i < n; i++) ctx.lineTo(X[i], Y[i] - hz); ctx.closePath();
            ctx.fillStyle = b.h > 45 ? COL.roofTall : COL.roof; ctx.fill(); if (s > 1.1) ctx.stroke();
          }
        }
        /* подписи улиц и кварталов */
        flat(); ctx.globalAlpha = A; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        const px = (x, y) => ox + (c.cx0 + x * c.rx) * ax + (c.cy0 + y) * bx, py = (x, y) => oy + (c.cx0 + x * c.rx) * ay + (c.cy0 + y) * by;
        if (s > .3) {
          ctx.font = '600 11px ' + FONT; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,18,58,.85)'; ctx.fillStyle = '#fff';
          const seen = new Map(); let n = 0;
          for (let i = 0; i < c.named.length && n < 60; i++) {
            const rd = c.named[i];
            if ((rd.cls === 4 || rd.cls === 6) && s < 1.5) continue; if (rd.cls === 3 && s < .7) continue;
            if (rd.x < lx0 || rd.x > lx1 || rd.y < ly0 || rd.y > ly1) continue;
            const x = px(rd.x, rd.y), y = py(rd.x, rd.y); if (x < 30 || x > W - 30 || y < 16 || y > H - 16) continue;
            let w = tw.get(rd.name); if (w == null) { w = ctx.measureText(rd.name).width; tw.set(rd.name, w); }
            if (rd.len * s < w * .9) continue;
            const pr = seen.get(rd.name); if (pr && Math.hypot(pr[0] - x, pr[1] - y) < 420) continue;
            if (!free(x, y, w / 2)) continue;
            let ang = Math.atan2(rd.dx * c.rx * ay + rd.dy * by, rd.dx * c.rx * ax + rd.dy * bx); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
            ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.strokeText(rd.name, 0, 0); ctx.fillText(rd.name, 0, 0); ctx.restore();
            placed.push([x, y, w / 2]); seen.set(rd.name, [x, y]); n++;
          }
        }
        if (s > .1 && s < 1.6) {
          ctx.font = '700 11px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.72)'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,18,58,.7)';
          c.labels.forEach((l) => { const x = px(l.x, l.y), y = py(l.x, l.y); if (x < 0 || x > W || y < 0 || y > H) return; const t = l.name.toUpperCase(); const w = ctx.measureText(t).width; if (!free(x, y, w / 2 + 10)) return; ctx.strokeText(t, x, y); ctx.fillText(t, x, y); placed.push([x, y, w / 2 + 10]); });
        }
        ctx.globalAlpha = 1;
      });
      flat(); ctx.globalAlpha = 1;
      cv.dataset.ms = (performance.now() - t0).toFixed(1);   /* время кадра, для отладки */

      /* метки мест и ивентов — обычные кнопки поверх canvas */
      (opt.markers || []).forEach((m) => { const x = ox + m.x * ax + m.y * bx, y = oy + m.x * ay + m.y * by; const on = x > -30 && x < W + 30 && y > -30 && y < H + 30; m.el.style.display = on ? '' : 'none'; if (on) { m.el.style.left = x + 'px'; m.el.style.top = y + 'px'; m.el.classList.toggle('tip-l', x < W * .18); m.el.classList.toggle('tip-r', x > W * .82); m.el.classList.toggle('tip-b', y < H * .22); } });
      stage.classList.toggle('is-near', s > .1); stage.classList.toggle('is-mid', s > .012);
      /* в каком городе мы сейчас: по центру экрана */
      const here = s > .06 ? (plans.find((pl) => view.x >= pl.x0 && view.x <= pl.x1 && view.y >= pl.y0 && view.y <= pl.y1) || {}).id || null : null;
      if (here !== region) { region = here; if (opt.onRegion) opt.onRegion(here); }
      if (opt.onView) opt.onView({s, tilt, bearing: BEAR * tilt});
      if (anim || again) render();
    }
    const render = () => { if (!raf && !dead) raf = requestAnimationFrame(draw); };
    function resize() {
      const w = stage.clientWidth || 1, h = stage.clientHeight || 1; dpr = Math.min(2, window.devicePixelRatio || 1);
      if (w === W && h === H && cv.width === Math.round(w * dpr)) return;
      W = w; H = h; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); clamp(); render();
    }
    function zoomAt(f, px, py) { anim = null; const [wx, wy] = unproject(px, py); view.s *= f; clamp(); const [nx, ny] = unproject(px, py); view.x += wx - nx; view.y += wy - ny; clamp(); render(); }

    /* ---- плавный перелёт ---- */
    function stepAnim(now) {
      const a = anim; if (a.t0 == null) a.t0 = now;
      const u = Math.min(1, (now - a.t0) / a.ms), e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      const s = Math.exp(a.l0 + (a.l1 - a.l0) * e);
      /* сдвигаемся пропорционально «метрам на пиксель»: пока далеко — быстро, вблизи — медленно */
      const p = Math.abs(a.s1 - a.s0) < a.s0 * .01 ? e : (1 / s - 1 / a.s0) / (1 / a.s1 - 1 / a.s0);
      view.s = s; view.x = a.x0 + (a.x1 - a.x0) * p; view.y = a.y0 + (a.y1 - a.y0) * p; clamp();
      if (u >= 1) { anim = null; if (a.then) a.then(); }
    }
    function animTo(x, y, s, then) {
      s = Math.max(fit() * .85, Math.min(S_MAX, s));
      const ms = Math.min(2200, 450 + 260 * Math.abs(Math.log(s / view.s)) + Math.min(600, Math.hypot(x - view.x, y - view.y) * Math.min(s, view.s) * .5));
      anim = {x0: view.x, y0: view.y, s0: view.s, l0: Math.log(view.s), x1: x, y1: y, s1: s, l1: Math.log(s), ms, t0: null, then}; render();
    }
    function flyTo(t) {
      if (W < 2) resize();
      let x, y, s;
      if (t.home) { x = (isle.x0 + isle.x1) / 2; s = fit(); y = homeY(s); }
      else { [x, y] = world(t.lat, t.lon); s = t.s || Math.max(view.s, fit() * 3); }
      const pl = plans.find((p) => x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1); if (pl && s > .012) loadCity(pl.id).catch(() => {});
      /* далёкий перелёт на крупном масштабе: сначала отъезжаем, потом приближаемся */
      const far = Math.hypot(x - view.x, y - view.y), sMid = Math.max(fit(), Math.min(view.s, s, W / (far * 1.6 || 1)));
      if (far * Math.min(view.s, s) > W * 2.5 && sMid < Math.min(view.s, s) * .6) animTo((view.x + x) / 2, (view.y + y) / 2, sMid, () => animTo(x, y, s));
      else animTo(x, y, s);
    }

    /* ---- жесты ---- */
    /* Палец может лечь и на значок (это кнопка поверх карты): такое касание тоже участвует в щипке и перетаскивании.
       Нажатие на значок остаётся нажатием, пока палец не сдвинулся и не появился второй. */
    const pts = new Map(); let drag = null, pinch = 0, moved = false, used = false;
    const on = (t, f, o) => stage.addEventListener(t, f, o);
    const grab = (id) => { try { stage.setPointerCapture(id); } catch (er) {} };
    const touched = () => { if (!used) { used = true; if (opt.onUser) opt.onUser(); } };
    on('wheel', (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); touched(); const r = stage.getBoundingClientRect(); zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .012), e.clientX - r.left, e.clientY - r.top); }, {passive: false});
    on('dblclick', (e) => { if (e.target.closest('button')) return; touched(); const r = stage.getBoundingClientRect(); const [x, y] = unproject(e.clientX - r.left, e.clientY - r.top); animTo((x + view.x) / 2, (y + view.y) / 2, view.s * 2.2); });
    on('pointerdown', (e) => {
      if (e.target.closest('.cy-ctl')) return;
      /* первое касание жеста: забываем пальцы, чьё отпускание до нас не дошло */
      if (e.isPrimary) { pts.clear(); moved = false; }
      anim = null; pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0;
      const onMark = !!e.target.closest('button');
      if (pts.size >= 2) { moved = true; drag = null; pts.forEach((v, id) => grab(id)); return; }
      drag = {px: e.clientX, py: e.clientY, x: view.x, y: view.y, hold: onMark};
      if (!onMark) grab(e.pointerId);
    });
    on('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size >= 2) {
        const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch > 8 && d > 8) { const r = stage.getBoundingClientRect(); touched(); zoomAt(d / pinch, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); }
        pinch = d; drag = null; return;
      }
      if (!drag) return;
      if (drag.hold) { if (Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 8) return; drag = {px: e.clientX, py: e.clientY, x: view.x, y: view.y}; grab(e.pointerId); }
      if (!moved && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) > 4) { moved = true; touched(); }
      const rx = -(e.clientX - drag.px) / view.s, ry = (e.clientY - drag.py) / (view.s * KY);
      view.x = drag.x + rx * COS + ry * SIN; view.y = drag.y - rx * SIN + ry * COS; clamp(); render();
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; drag = null; if (pts.size === 1) { const [p] = [...pts.values()]; drag = {px: p[0], py: p[1], x: view.x, y: view.y}; } };
    on('pointerup', up); on('pointercancel', up);
    /* после перетаскивания или щипка значок под пальцем не должен «нажаться» */
    on('click', (e) => { if (moved && !e.target.closest('.cy-ctl')) { e.stopPropagation(); e.preventDefault(); } moved = false; }, true);
    /* Safari: не даём странице масштабироваться вместо карты */
    ['gesturestart', 'gesturechange'].forEach((t) => on(t, (e) => e.preventDefault(), {passive: false}));
    on('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, {passive: false});
    let ro = null; try { ro = new ResizeObserver(resize); ro.observe(stage); } catch (er) {}
    resize();
    if (opt.fly) flyTo(opt.fly);

    return {
      zoom: (f) => { if (W < 2) return; animTo(view.x, view.y, view.s * f); },
      refresh: () => render(),
      flyTo, home: () => flyTo({home: true}),
      destroy: () => { dead = true; if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect(); }
    };
  }

  window.CyView = {mount, world};
})();
