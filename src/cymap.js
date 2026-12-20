/* ---------- Кипр: места и ивенты на единой карте (остров → планы городов, см. src/cyview.js) ---------- */
(() => {
const ROADS = [[[35.17, 33.36], [35.06, 33.41], [34.93, 33.42], [34.8, 33.33], [34.72, 33.15], [34.7, 33.05]], [[35.17, 33.36], [35.05, 33.5], [34.95, 33.58], [34.92, 33.62]], [[34.92, 33.62], [34.94, 33.75], [34.99, 33.9], [34.98, 34.0]], [[34.7, 33.05], [34.68, 32.9], [34.66, 32.72], [34.7, 32.58], [34.77, 32.43]], [[34.7, 33.05], [34.8, 32.98], [34.88, 32.93], [34.94, 32.87]], [[35.17, 33.36], [35.1, 33.15], [35.02, 32.98], [34.94, 32.87]], [[34.77, 32.43], [34.9, 32.45], [35.03, 32.43]], [[35.17, 33.36], [35.26, 33.34], [35.34, 33.32]], [[35.17, 33.36], [35.15, 33.6], [35.12, 33.93]]];
const CATS = [
  ['event', 'Ивенты', '#ff3fa4', 'M8 1.5l2 4.3 4.6.5-3.4 3.1 1 4.6L8 11.7 3.8 14l1-4.6L1.4 6.3l4.6-.5z'],
  ['city', 'Города', '#f4f1ff', 'M3 14V5l5-3 5 3v9zM6 8h1M9 8h1M6 11h1M9 11h1'],
  ['town', 'Посёлки', '#c9b8ff', 'M5 14V8l3-2 3 2v6zM8 14v-3'],
  ['district', 'Районы', '#ff9a3c', 'M2 3l4 2 4-2 4 2v9l-4-2-4 2-4-2zM6 5v9M10 3v9'],
  ['beach', 'Пляжи', '#3ad1e8', 'M1 11c2-2 3-2 5 0s3 2 5 0 3-2 4 0M4 7a4 4 0 0 1 8 0'],
  ['sight', 'Достопримечательности', '#f7c948', 'M2 14h12M3 6h10M8 2l6 4H2zM4 6v8M8 6v8M12 6v8'],
  ['nature', 'Природа', '#5ee27a', 'M1 14l5-9 3 5 2-3 4 7z'],
  ['night', 'Ночь и отдых', '#b46bff', 'M4 2h8l-4 6zM8 8v5M5 14h6']
];
const CAT = Object.fromEntries(CATS.map((c) => [c[0], {name: c[1], col: c[2], d: c[3]}]));
const NS = 'http://www.w3.org/2000/svg';
const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const sv = (t, a) => { const e = document.createElementNS(NS, t); Object.entries(a || {}).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
const rows = (id) => { const g = dash.data(id); return g.status === 'ok' && Array.isArray(g.data) ? g.data : []; };
const MG = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const dd = (s) => s ? Number(s.slice(8, 10)) + ' ' + MG[Number(s.slice(5, 7)) - 1] : '';
const span = (e) => e.from === e.to || !e.to ? dd(e.from) : dd(e.from) + ' – ' + dd(e.to);
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const icon = (d, col) => { const s = sv('svg', {viewBox: '0 0 16 16', 'aria-hidden': 'true'}); s.append(sv('path', {d, fill: 'none', stroke: col || 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'})); return s; };
const S = {off: new Set(), sel: null, view: null, mv: {}, fly: null};
/* города с подробным планом (данные: data/city/<id>.js, собирает tools/fetch-city.py); bbox: юг, запад, север, восток */
const PLANS = [
  {id: 'limassol', name: 'Лимассол', place: 'lim', bbox: [34.640, 32.985, 34.730, 33.130], home: [34.6735, 33.0440]},
  {id: 'nicosia', name: 'Никосия', place: 'nic', bbox: [35.120, 33.300, 35.210, 33.420], home: [35.1725, 33.3650]},
  {id: 'larnaca', name: 'Ларнака', place: 'lar', bbox: [34.870, 33.580, 34.960, 33.670], home: [34.9160, 33.6360]},
  {id: 'paphos', name: 'Пафос', place: 'paf', bbox: [34.730, 32.390, 34.810, 32.470], home: [34.7560, 32.4090]}
];
const inBox = (pl, p) => { const la = Number(p.lat), lo = Number(p.lon); return la >= pl.bbox[0] && la <= pl.bbox[2] && lo >= pl.bbox[1] && lo <= pl.bbox[3]; };
const planOf = (p) => PLANS.find((pl) => inBox(pl, p)) || null;
let VIEW = null;
const nf = (n) => n == null || n === '' || !isFinite(Number(n)) ? '' : Math.round(Number(n)).toLocaleString('ru-RU');
const evState = (e, t) => (e.to || e.from) < t ? 'past' : e.from <= t ? 'now' : 'soon';
const narrow = () => { try { return matchMedia('(max-width: 760px)').matches; } catch (er) { return false; } };
const cityZoom = () => narrow() ? .9 : 1.15;      /* пикселей на метр при открытии города */
/* выбор ивента из списка: открыть карточку и плавно подлететь к месту */
function focusOn(item) { S.sel = item.id; S.fly = {lat: item.lat, lon: item.lon, s: planOf(item) ? 1.7 : null}; S.show = true; dash.draw('cymap'); }
/* «Назад» в Telegram и Esc закрывают карточку */
const closeCard = () => { if (S.sel == null) return; S.sel = null; dash.draw('cymap'); };
document.addEventListener('cy:close', closeCard);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });
const touch = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (er) { return false; } };

dash.draw('cymap', (el) => {
  if (VIEW) { VIEW.destroy(); VIEW = null; }
  const keep = el.querySelector('.cy-evs'); const keepTop = keep ? keep.scrollTop : 0;
  el.replaceChildren();
  const t = today();
  /* города и посёлки из OSM (cy_city_points): города подборки получают население и район, остальные — посёлки */
  const cityPts = rows('cy_city_points');
  const byName = new Map(cityPts.map((c) => [String(c.name), c]));
  const used = new Set();
  const places = rows('cy_places').map((p) => {
    const o = Object.assign({}, p, {cat: CAT[p.cat] && p.cat !== 'town' && p.cat !== 'district' ? p.cat : 'sight'});
    const c = o.cat === 'city' ? byName.get(String(p.name)) : null;
    if (c) { used.add(c.id); o.osm = c; }
    return o;
  });
  const towns = cityPts.filter((c) => !used.has(c.id)).map((c) => ({id: 'osm-' + c.id, name: c.name, lat: c.lat, lon: c.lon, cat: c.kind === 'city' ? 'city' : 'town', osm: c}));
  const dists = rows('cy_city_districts');
  const evs = rows('cy_events').map((e) => Object.assign({}, e, {cat: 'event', st: evState(e, t)})).filter((e) => e.st !== 'past');
  evs.sort((a, b) => (a.st === 'now' ? 0 : 1) - (b.st === 'now' ? 0 : 1) || String(a.from).localeCompare(String(b.from)));
  const all = places.concat(towns, evs);
  const sel = all.find((x) => x.id === S.sel) || null;

  /* HUD */
  const hud = mk('div', 'cy-hud');
  const ttl = mk('div', 'cy-ttl'); ttl.append(mk('b', null, 'Кипр'), mk('span', null, places.length + ' мест · ' + (towns.length ? towns.length + ' посёлков · ' : '') + evs.length + ' ивентов'));
  const live = mk('div', 'cy-live'); const nNow = evs.filter((e) => e.st === 'now').length;
  live.append(mk('i'), mk('span', null, nNow ? 'сейчас идут: ' + nNow : 'ближайшие ивенты — в списке'));
  hud.append(ttl, live); el.append(hud);

  const chips = mk('div', 'cy-chips');
  CATS.forEach(([id, name, col, d]) => {
    const n = id === 'event' ? evs.length : id === 'district' ? dists.length : places.concat(towns).filter((p) => p.cat === id).length;
    if (!n && (id === 'town' || id === 'district')) return;
    const b = mk('button', 'cy-chip' + (S.off.has(id) ? ' is-off' : '')); b.type = 'button'; b.style.setProperty('--c', col);
    b.setAttribute('aria-pressed', String(!S.off.has(id)));
    b.append(icon(d), mk('span', null, name), mk('small', null, String(n)));
    b.addEventListener('click', () => { S.off.has(id) ? S.off.delete(id) : S.off.add(id); dash.draw('cymap'); });
    chips.append(b);
  });
  el.append(chips);

  const body = mk('div', 'cy-body');
  const stage = mk('div', 'cy-stage'); stage.setAttribute('aria-label', 'Карта Кипра');
  /* на телефоне список ниже карты: после перелёта возвращаемся к карте */
  const toStage = () => { if (stage.getBoundingClientRect().top < 0) stage.scrollIntoView({block: 'start'}); };
  /* быстрые переходы: остров и города. Это та же карта — кнопка просто плавно подлетает к месту */
  const tabs = [];
  const vs = mk('div', 'cy-views');
  [[null, 'Остров']].concat(PLANS.map((pl) => [pl.id, pl.name])).forEach(([id, name]) => {
    const b = mk('button', S.view === id ? 'is-on' : '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(S.view === id));
    b.addEventListener('click', () => { if (!VIEW) return; const pl = PLANS.find((q) => q.id === id); VIEW.flyTo(pl ? {lat: pl.home[0], lon: pl.home[1], s: cityZoom()} : {home: true}); });
    tabs.push([id, b]); vs.append(b);
  });
  el.append(vs, body);

  /* метки: кнопки поверх карты, их положение на каждом кадре задаёт cyview.js */
  const marks = [];
  all.forEach((p) => {
    if (S.off.has(p.cat) || !isFinite(Number(p.lat)) || !isFinite(Number(p.lon))) return;
    const c = CAT[p.cat];
    const b = mk('button', 'cy-blip is-' + p.cat + (p.st === 'now' ? ' is-now' : '') + (sel && sel.id === p.id ? ' is-sel' : ''));
    b.type = 'button'; b.style.setProperty('--c', c.col);
    const fromOsm = String(p.id).startsWith('osm-');
    b.dataset.source = p.cat === 'event' ? 'cy_events' : fromOsm ? 'cy_city_points' : 'cy_places'; b.dataset.field = p.cat === 'event' ? 'title' : 'name'; b.dataset.where = 'id=' + encodeURIComponent(fromOsm ? p.osm.id : p.id);
    b.setAttribute('aria-label', (p.title || p.name));
    const ic = mk('span', 'cy-ic'); ic.append(icon(c.d, p.cat === 'city' || p.cat === 'town' ? '#1d1530' : '#fff')); b.append(ic);
    if (p.cat === 'city') b.append(mk('span', 'cy-city', p.name));
    const sub = p.cat === 'event' ? span(p) + ' · ' + (p.where || '') : p.osm ? [c.name, p.osm.population ? nf(p.osm.population) + ' жит.' : '', p.osm.district ? 'район ' + p.osm.district : ''].filter(Boolean).join(' · ') : c.name;
    const tip = mk('span', 'cy-tip'); tip.append(mk('b', null, p.title || p.name), mk('small', null, sub)); b.append(tip);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); S.sel = p.id; dash.draw('cymap'); });
    stage.append(b); marks.push({el: b, lat: Number(p.lat), lon: Number(p.lon)});
  });
  const ctl = mk('div', 'cy-ctl');
  [['−', 1 / 1.8], ['+', 1.8], ['⤢', 0]].forEach(([s, f]) => { const b = mk('button', null, s); b.type = 'button'; b.setAttribute('aria-label', f ? (f > 1 ? 'Приблизить' : 'Отдалить') : 'Весь остров'); b.addEventListener('click', () => { if (VIEW) f ? VIEW.zoom(f) : VIEW.home(); }); ctl.append(b); });
  stage.append(ctl);
  const compass = mk('div', 'cy-compass', 'N'); stage.append(compass);
  const heatOn = !S.off.has('event') && evs.length > 0;
  if (heatOn) { const lg = mk('div', 'cy-legend'); lg.append(mk('span', null, 'Меньше'), mk('i'), mk('span', null, 'Больше ивентов')); stage.append(lg); }
  body.append(stage);

  /* панель: карточка и список ивентов; в городе — только ивенты этого города */
  const side = mk('div', 'cy-side'); body.append(side);
  function renderSide(top) {
    const plan = PLANS.find((pl) => pl.id === S.view) || null;
    const evList = plan ? evs.filter((e) => inBox(plan, e)) : evs;
    side.replaceChildren();
    if (sel) {
      const c = CAT[sel.cat]; const card = mk('div', 'cy-card'); card.style.setProperty('--c', c.col);
      const h = mk('div', 'cy-card-h'); const ic = mk('span', 'cy-ic'); ic.append(icon(c.d, sel.cat === 'city' || sel.cat === 'town' ? '#1d1530' : '#fff')); h.append(ic, mk('small', null, c.name)); card.append(h);
      const selOsm = String(sel.id).startsWith('osm-');
      const nm = mk('h4', null, sel.title || sel.name); nm.dataset.source = sel.cat === 'event' ? 'cy_events' : selOsm ? 'cy_city_points' : 'cy_places'; nm.dataset.field = sel.cat === 'event' ? 'title' : 'name'; nm.dataset.where = 'id=' + encodeURIComponent(selOsm ? sel.osm.id : sel.id); card.append(nm);
      if (sel.osm) {
        const w = 'id=' + encodeURIComponent(sel.osm.id);
        const facts = mk('p', 'cy-facts');
        if (sel.osm.population) { const n = mk('b', null, nf(sel.osm.population)); Object.assign(n.dataset, {source: 'cy_city_points', field: 'population', where: w}); facts.append(n, document.createTextNode(' жителей')); }
        if (sel.osm.district) { const d = mk('span', null, sel.osm.district); Object.assign(d.dataset, {source: 'cy_city_points', field: 'district', where: w}); facts.append(document.createTextNode((sel.osm.population ? ' · ' : '') + 'район '), d); }
        if (facts.childNodes.length) card.append(facts);
      }
      if (sel.cat === 'event') { const w = mk('p', 'cy-when', (sel.st === 'now' ? '● идёт сейчас · ' : '') + span(sel) + (sel.where ? ' · ' + sel.where : '')); card.append(w); }
      if (sel.desc) card.append(mk('p', null, sel.desc));
      if (sel.url && /^https?:/.test(sel.url)) { const a = mk('a', 'cy-link', 'Источник ↗'); a.href = sel.url; a.target = '_blank'; a.rel = 'noopener'; card.append(a); }
      const sp = planOf(sel);
      if (sp && sp.id !== S.view && (sel.cat !== 'city' || sel.id === sp.place) && sel.cat !== 'town') {
        const go = mk('button', 'cy-go', sel.id === sp.place ? 'Открыть план города' : 'Показать на плане: ' + sp.name); go.type = 'button';
        go.addEventListener('click', () => { if (!VIEW) return; VIEW.flyTo(sel.id === sp.place ? {lat: sp.home[0], lon: sp.home[1], s: cityZoom()} : {lat: sel.lat, lon: sel.lon, s: 1.7}); toStage(); });
        card.append(go);
      }
      const x = mk('button', 'cy-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Закрыть'); x.addEventListener('click', () => { S.sel = null; dash.draw('cymap'); }); card.append(x);
      side.append(card);
    }
    const eh = mk('div', 'cy-eh'); eh.append(mk('b', null, plan ? 'Ивенты · ' + plan.name : 'Ивенты'), mk('small', null, evList.length ? 'обновлено ' + dd((evs.map((e) => e.updated || '').sort().pop()) || '') : ''));
    side.append(eh);
    const ul = mk('ul', 'cy-evs'); ul.dataset.source = 'cy_events';
    if (!evList.length) ul.append(mk('li', 'cy-empty', plan ? 'В этом городе ближайших ивентов пока нет.' : 'Ближайших ивентов пока нет — список обновляется раз в неделю.'));
    evList.forEach((e) => {
      const li = mk('li'); const b = mk('button', 'cy-ev' + (e.st === 'now' ? ' is-now' : '') + (sel && sel.id === e.id ? ' is-sel' : '')); b.type = 'button';
      const dt = mk('span', 'cy-dt', e.st === 'now' ? 'ИДЁТ' : dd(e.from)); const tx = mk('span', 'cy-tx');
      const tt = mk('b', null, e.title); tt.dataset.field = 'title'; tt.dataset.where = 'id=' + encodeURIComponent(e.id);
      tx.append(tt, mk('small', null, span(e) + (e.where ? ' · ' + e.where : '')));
      b.append(dt, tx); b.addEventListener('click', () => focusOn(e)); li.append(b); ul.append(li);
    });
    side.append(ul);
    ul.scrollTop = top || 0;
    side.append(mk('p', 'cy-note', 'Даты берутся из афиш и блогов и иногда расходятся — сверяй у организатора. Ивенты обновляются раз в неделю; прошедшие исчезают сами.'));
  }
  renderSide(keepTop);
  el.append(mk('p', 'cy-hint', (touch() ? 'Тяни карту, щипок — масштаб.' : 'Тяни карту; Ctrl/⌘ + колесо, щипок или двойной щелчок — масштаб.') + ' Приближай — в городах проявятся улицы и здания (их высота примерная). Нажми на значок — откроется карточка.'));
  const cr = mk('p', 'cy-credit', 'Карта: '); const osm = mk('a', null, '© OpenStreetMap contributors'); osm.href = 'https://www.openstreetmap.org/copyright'; osm.target = '_blank'; osm.rel = 'noopener'; cr.append(osm, document.createTextNode(' (ODbL).')); el.append(cr);

  VIEW = window.CyView.mount(stage, {
    view: S.mv, markers: marks, plans: PLANS, roads: ROADS, fly: S.fly,
    heat: heatOn ? evs.filter((e) => isFinite(Number(e.lat)) && isFinite(Number(e.lon))).map((e) => [Number(e.lat), Number(e.lon)]) : [],
    districts: S.off.has('district') ? [] : dists,
    /* центр карты вошёл в город или вышел из него: обновляем вкладки и список, карту не трогаем */
    onRegion: (id) => { if (S.view === id) return; S.view = id; tabs.forEach(([tid, b]) => { b.classList.toggle('is-on', tid === id); b.setAttribute('aria-pressed', String(tid === id)); }); renderSide(0); },
    onView: (v) => { compass.style.transform = 'rotate(' + (v.bearing * 180 / Math.PI).toFixed(1) + 'deg)'; }
  });
  S.fly = null;
  if (S.show) { S.show = false; toStage(); }
  document.dispatchEvent(new CustomEvent('cy:select', {detail: {id: sel ? sel.id : null}}));
});
})();
