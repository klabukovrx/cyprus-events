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
  ['night', 'Ночь и отдых', '#b46bff', 'M4 2h8l-4 6zM8 8v5M5 14h6'],
  ['bar', 'Секретные бары', '#ff7ad1', 'M3 3h10l-5 5zM8 8v5M5.5 13.5h5M10 2l1.5 2'],
  ['hike', 'Хайкинг', '#8fe07a', 'M2 14l3.5-7 2.5 4 2-3 4 6zM9.5 3.5a1 1 0 1 0 0-.01'],
  ['active', 'Активный отдых', '#ffb454', 'M8 8m-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M8 8m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M8 1v2M8 13v2M1 8h2M13 8h2']
];
/* значки нижнего меню */
const TABS = [['map', 'Карта', 'M2 3l4 2 4-2 4 2v9l-4-2-4 2-4-2zM6 5v9M10 3v9'], ['events', 'Ивенты', 'M3 4h10v9H3zM3 7h10M6 2v3M10 2v3'], ['places', 'Места', 'M8 14s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 10 8 14 8 14zM8 6.5m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0'], ['profile', 'Профиль', 'M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 14c.6-2.6 2.8-4 5.5-4s4.9 1.4 5.5 4']];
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
const S = {off: new Set(), sel: null, view: null, mv: {}, fly: null, tab: 'map', evf: 'all', evc: null, plf: null};
const PLACE_CATS = ['beach', 'sight', 'nature', 'hike', 'active', 'bar', 'night'];      /* лента «Места» */
const hit = (t, id) => { if (window.CyTrack) window.CyTrack.hit(t, id); };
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
function focusOn(item) { S.tab = 'map'; hit(item.cat === 'event' ? 'event' : 'card', item.id); S.sel = item.id; S.fly = {lat: item.lat, lon: item.lon, s: planOf(item) ? 1.7 : null}; dash.draw('cymap'); }
/* «Назад» в Telegram и Esc закрывают карточку */
const closeCard = () => { if (S.sel != null) S.sel = null; else if (S.tab !== 'map') S.tab = 'map'; else return; dash.draw('cymap'); };
document.addEventListener('cy:close', closeCard);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });
const touch = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (er) { return false; } };

/* ---- «ищу компанию»: отметки на ивентах (нужен сервер статистики) ---- */
const GO = {counts: {}, mine: new Set(), asked: false};
function loadGoing(ids, then) {
  const T = window.CyTrack; if (!T || !T.api || GO.asked || !ids.length) return; GO.asked = true;
  T.going({events: ids}).then((j) => { GO.counts = j.counts || {}; GO.mine = new Set(j.mine || []); then(); }).catch(() => {});
}
function company(e, auto) {
  const T = window.CyTrack; if (!T || !T.api) return null;
  const box = mk('div', 'cy-comp'), btn = mk('button', 'cy-go cy-comp-btn'), list = mk('div', 'cy-people'); btn.type = 'button';
  const paint = (j) => {
    if (j) { GO.counts[e.id] = j.count; j.me ? GO.mine.add(e.id) : GO.mine.delete(e.id); }
    const n = GO.counts[e.id] || 0, me = GO.mine.has(e.id);
    btn.textContent = (me ? '✓ Иду, ищу компанию' : 'Ищу компанию') + (n ? ' · ' + n : ''); btn.classList.toggle('is-on', me); btn.setAttribute('aria-pressed', String(me));
    if (!j) return;
    list.replaceChildren();
    if (!j.telegram) return list.append(mk('small', null, 'Отметиться и увидеть, кто идёт, можно в приложении внутри Telegram.'));
    if (!j.people.length) return list.append(mk('small', null, 'Пока никто не отметился — будьте первым.'));
    j.people.forEach((u) => { const ok = !u.me && /^[A-Za-z0-9_]{4,40}$/.test(u.username || ''); const a = mk(ok ? 'a' : 'span', 'cy-person' + (u.me ? ' is-me' : ''), u.name + (u.me ? ' (вы)' : '')); if (ok) { a.href = 'https://t.me/' + u.username; a.target = '_blank'; a.rel = 'noopener'; } list.append(a); });
    list.append(mk('small', null, me ? 'Ваше имя видят другие пользователи, пока стоит отметка. Нажмите на имя, чтобы написать человеку в Telegram.' : 'Нажмите на имя, чтобы написать человеку в Telegram.'));
  };
  const fail = () => { list.replaceChildren(mk('small', null, 'Не получилось загрузить — попробуйте позже.')); };
  btn.addEventListener('click', () => { btn.disabled = true; T.going(T.user() ? {event: e.id, on: !GO.mine.has(e.id)} : {event: e.id}).then(paint).catch(fail).then(() => { btn.disabled = false; }); });
  paint(null); box.append(btn, list);
  if (auto) T.going({event: e.id}).then(paint).catch(() => {});
  return box;
}

/* ---- «где я»: точка пользователя на карте. Координаты остаются в памяти этой страницы:
   не сохраняются, не попадают в статистику и никуда не отправляются. ---- */
const GEO = {on: false, pos: null, watch: null, mark: null, note: ''};
const onIsland = (p) => p.lat > 34.5 && p.lat < 35.75 && p.lon > 32.2 && p.lon < 34.65;
function geoStop() { if (GEO.watch != null) { try { navigator.geolocation.clearWatch(GEO.watch); } catch (er) {} } GEO.on = false; GEO.pos = null; GEO.watch = null; GEO.mark = null; }
function geoToggle() {
  if (GEO.on) { geoStop(); GEO.note = ''; return dash.draw('cymap'); }
  if (!navigator.geolocation) { GEO.note = 'Это устройство не сообщает местоположение.'; return dash.draw('cymap'); }
  GEO.on = true; GEO.note = 'Определяю местоположение…'; dash.draw('cymap');
  GEO.watch = navigator.geolocation.watchPosition((g) => {
    if (!GEO.on) return;
    const first = !GEO.pos; GEO.pos = {lat: g.coords.latitude, lon: g.coords.longitude};
    if (!onIsland(GEO.pos)) { geoStop(); GEO.note = 'Вы сейчас не на Кипре — точку на карте показать не получится.'; return dash.draw('cymap'); }
    if (first) { GEO.note = 'Точку видите только вы: она не сохраняется и никуда не отправляется.'; if (S.tab === 'map') S.fly = {lat: GEO.pos.lat, lon: GEO.pos.lon, s: planOf(GEO.pos) ? 1.4 : null}; return dash.draw('cymap'); }
    if (GEO.mark && VIEW) { const [x, y] = window.CyView.world(GEO.pos.lat, GEO.pos.lon); GEO.mark.x = x; GEO.mark.y = y; VIEW.refresh(); }
  }, (er) => { geoStop(); GEO.note = er && er.code === 1 ? 'Нет доступа к местоположению. Разрешите его в настройках браузера или Telegram.' : 'Не получилось определить местоположение.'; dash.draw('cymap'); },
  {enableHighAccuracy: true, maximumAge: 10000, timeout: 20000});
}

dash.draw('cymap', (el) => {
  if (VIEW) { VIEW.destroy(); VIEW = null; }
  if (window.CyProfile) window.CyProfile.stop();
  el.replaceChildren(); el.dataset.tab = S.tab;
  const redraw = () => dash.draw('cymap');
  const t = today();
  /* города и посёлки из OSM (cy_city_points): города подборки получают население и район, остальные — посёлки */
  const cityPts = rows('cy_city_points');
  const byName = new Map(cityPts.map((c) => [String(c.name), c]));
  const used = new Set();
  const places = rows('cy_places').map((p) => {
    const o = Object.assign({}, p, {cat: CAT[p.cat] && p.cat !== 'town' && p.cat !== 'district' && p.cat !== 'event' ? p.cat : 'sight'});
    const c = o.cat === 'city' ? byName.get(String(p.name)) : null;
    if (c) { used.add(c.id); o.osm = c; }
    return o;
  });
  const towns = cityPts.filter((c) => !used.has(c.id)).map((c) => ({id: 'osm-' + c.id, name: c.name, lat: c.lat, lon: c.lon, cat: c.kind === 'city' ? 'city' : 'town', osm: c}));
  const dists = rows('cy_city_districts');
  const allEvs = rows('cy_events');
  const evs = allEvs.map((e) => Object.assign({}, e, {cat: 'event', st: evState(e, t)})).filter((e) => e.st !== 'past');
  evs.sort((a, b) => (a.st === 'now' ? 0 : 1) - (b.st === 'now' ? 0 : 1) || String(a.from).localeCompare(String(b.from)));
  const all = places.concat(towns, evs);
  const sel = all.find((x) => x.id === S.sel) || null;
  const nNow = evs.filter((e) => e.st === 'now').length;
  loadGoing(evs.map((e) => e.id), redraw);

  const pageHead = (title, sub, extra) => { const h = mk('div', 'cy-hud'); const tt = mk('div', 'cy-ttl'); tt.append(mk('b', null, title)); if (sub) tt.append(mk('span', null, sub)); h.append(tt); if (extra) h.append(extra); return h; };
  const actions = (...xs) => { const a = mk('div', 'cy-acts'); xs.filter(Boolean).forEach((x) => a.append(x)); return a; };
  const btn = (cls, text, fn) => { const b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const source = (it) => { if (!it.url || !/^https?:/.test(it.url)) return null; const a = mk('a', 'cy-link', 'Источник ↗'); a.href = it.url; a.target = '_blank'; a.rel = 'noopener'; a.addEventListener('click', () => hit('link', it.id)); return a; };
  const pills = (items, cur, pick, label) => { const w = mk('div', 'cy-views'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', label); items.forEach(([id, name]) => { const b = btn(id === cur ? 'is-on' : '', name, () => pick(id)); b.setAttribute('aria-pressed', String(id === cur)); w.append(b); }); return w; };

  /* ================= Карта ================= */
  function mapTab() {
    const wrap = mk('div', 'cy-mapwrap');
    const stage = mk('div', 'cy-stage'); stage.setAttribute('aria-label', 'Карта Кипра');
    const chips = mk('div', 'cy-chips');
    CATS.forEach(([id, name, col, d]) => {
      const n = id === 'event' ? evs.length : id === 'district' ? dists.length : places.concat(towns).filter((p) => p.cat === id).length;
      if (!n) return;
      const b = btn('cy-chip' + (S.off.has(id) ? ' is-off' : ''), null, () => { S.off.has(id) ? S.off.delete(id) : S.off.add(id); redraw(); }); b.style.setProperty('--c', col);
      b.setAttribute('aria-pressed', String(!S.off.has(id)));
      b.append(icon(d), mk('span', null, name), mk('small', null, String(n)));
      chips.append(b);
    });
    /* быстрые переходы: остров и города. Это та же карта — кнопка просто плавно подлетает к месту */
    const tabs = [];
    const vs = mk('div', 'cy-views');
    [[null, 'Остров']].concat(PLANS.map((pl) => [pl.id, pl.name])).forEach(([id, name]) => {
      const b = btn(S.view === id ? 'is-on' : '', name, () => { if (!VIEW) return; const pl = PLANS.find((q) => q.id === id); VIEW.flyTo(pl ? {lat: pl.home[0], lon: pl.home[1], s: cityZoom()} : {home: true}); });
      b.setAttribute('aria-pressed', String(S.view === id)); tabs.push([id, b]); vs.append(b);
    });
    const over = mk('div', 'cy-over'); over.append(chips, vs);

    /* метки: кнопки поверх карты, их положение на каждом кадре задаёт cyview.js */
    const marks = [];
    all.forEach((p) => {
      if (S.off.has(p.cat) || !isFinite(Number(p.lat)) || !isFinite(Number(p.lon))) return;
      const c = CAT[p.cat];
      const b = mk('button', 'cy-blip is-' + p.cat + (p.st === 'now' ? ' is-now' : '') + (sel && sel.id === p.id ? ' is-sel' : ''));
      b.type = 'button'; b.style.setProperty('--c', c.col);
      b.setAttribute('aria-label', (p.title || p.name));
      const ic = mk('span', 'cy-ic'); ic.append(icon(c.d, p.cat === 'city' || p.cat === 'town' ? '#1d1530' : '#fff')); b.append(ic);
      if (p.cat === 'city') b.append(mk('span', 'cy-city', p.name));
      const sub = p.cat === 'event' ? span(p) + ' · ' + (p.where || '') : p.osm ? [c.name, p.osm.population ? nf(p.osm.population) + ' жит.' : '', p.osm.district ? 'район ' + p.osm.district : ''].filter(Boolean).join(' · ') : c.name;
      const tip = mk('span', 'cy-tip'); tip.append(mk('b', null, p.title || p.name), mk('small', null, sub)); b.append(tip);
      b.addEventListener('click', (ev) => { ev.stopPropagation(); hit(p.cat === 'event' ? 'event' : 'card', p.id); S.sel = p.id; redraw(); });
      stage.append(b); marks.push({el: b, lat: Number(p.lat), lon: Number(p.lon)});
    });
    const ctl = mk('div', 'cy-ctl');
    [['+', 1.8], ['−', 1 / 1.8], ['⤢', 0]].forEach(([s, f]) => { const b = btn(null, s, () => { if (VIEW) f ? VIEW.zoom(f) : VIEW.home(); }); b.setAttribute('aria-label', f ? (f > 1 ? 'Приблизить' : 'Отдалить') : 'Весь остров'); ctl.append(b); });
    const gb = btn(GEO.on ? 'is-on' : '', '◎', geoToggle); gb.setAttribute('aria-label', GEO.on ? 'Скрыть моё местоположение' : 'Показать моё местоположение'); gb.setAttribute('aria-pressed', String(GEO.on)); ctl.append(gb);
    stage.append(ctl);
    GEO.mark = null;
    if (GEO.on && GEO.pos) { const me = mk('div', 'cy-me'); me.setAttribute('aria-label', 'Вы здесь'); me.append(mk('i')); stage.append(me); GEO.mark = {el: me, lat: GEO.pos.lat, lon: GEO.pos.lon}; marks.push(GEO.mark); }
    if (GEO.note) { const tn = mk('div', 'cy-toast', GEO.note); tn.setAttribute('role', 'status'); wrap.append(tn); if (GEO.pos || !GEO.on) { const note = GEO.note; setTimeout(() => { if (GEO.note === note) GEO.note = ''; tn.remove(); }, 6000); } }
    const compass = mk('div', 'cy-compass', 'N'); stage.append(compass);
    const heatOn = !S.off.has('event') && evs.length > 0;
    if (heatOn) { const lg = mk('div', 'cy-legend'); lg.append(mk('span', null, 'Меньше'), mk('i'), mk('span', null, 'Больше ивентов')); stage.append(lg); }
    const osm = mk('a', 'cy-osm', '© OpenStreetMap'); osm.href = 'https://www.openstreetmap.org/copyright'; osm.target = '_blank'; osm.rel = 'noopener';
    wrap.append(stage, over, osm);

    /* карточка выбранного места или ивента: на телефоне — снизу карты, на широком экране — справа */
    if (sel) {
      const c = CAT[sel.cat]; const card = mk('div', 'cy-card'); card.style.setProperty('--c', c.col);
      const h = mk('div', 'cy-card-h'); const ic = mk('span', 'cy-ic'); ic.append(icon(c.d, sel.cat === 'city' || sel.cat === 'town' ? '#1d1530' : '#fff')); h.append(ic, mk('small', null, c.name)); card.append(h);
      card.append(mk('h4', null, sel.title || sel.name));
      if (sel.osm) {
        const facts = mk('p', 'cy-facts');
        if (sel.osm.population) facts.append(mk('b', null, nf(sel.osm.population)), document.createTextNode(' жителей'));
        if (sel.osm.district) facts.append(document.createTextNode((sel.osm.population ? ' · ' : '') + 'район ' + sel.osm.district));
        if (facts.childNodes.length) card.append(facts);
      }
      if (sel.cat === 'event') card.append(mk('p', 'cy-when', (sel.st === 'now' ? '● идёт сейчас · ' : '') + span(sel) + (sel.where ? ' · ' + sel.where : '')));
      if (sel.desc) card.append(mk('p', null, sel.desc));
      const sp = planOf(sel); let go = null;
      if (sp && sp.id !== S.view && (sel.cat !== 'city' || sel.id === sp.place) && sel.cat !== 'town')
        go = btn('cy-go', sel.id === sp.place ? 'Открыть план города' : 'Показать на плане', () => { if (VIEW) VIEW.flyTo(sel.id === sp.place ? {lat: sp.home[0], lon: sp.home[1], s: cityZoom()} : {lat: sel.lat, lon: sel.lon, s: 1.7}); });
      card.append(actions(go, source(sel)));
      if (sel.cat === 'event') { const cb = company(sel, true); if (cb) card.append(cb); }
      const x = btn('cy-x', '×', () => { S.sel = null; redraw(); }); x.setAttribute('aria-label', 'Закрыть'); card.append(x);
      const sheet = mk('div', 'cy-sheet'); sheet.append(card); wrap.append(sheet);
    }
    el.append(wrap);

    VIEW = window.CyView.mount(stage, {
      view: S.mv, markers: marks, plans: PLANS, roads: ROADS, fly: S.fly,
      pad: {top: 104, bottom: 96},
      heat: heatOn ? evs.filter((e) => isFinite(Number(e.lat)) && isFinite(Number(e.lon))).map((e) => [Number(e.lat), Number(e.lon)]) : [],
      districts: S.off.has('district') ? [] : dists,
      /* центр карты вошёл в город или вышел из него: обновляем кнопки городов, карту не трогаем */
      onRegion: (id) => { if (S.view === id) return; S.view = id; if (id) hit('city', id); tabs.forEach(([tid, b]) => { b.classList.toggle('is-on', tid === id); b.setAttribute('aria-pressed', String(tid === id)); }); },
      onView: (v) => { compass.style.transform = 'rotate(' + (v.bearing * 180 / Math.PI).toFixed(1) + 'deg)'; },
      onUser: () => hit('map')
    });
    S.fly = null;
  }

  /* ================= Ивенты ================= */
  function eventsTab() {
    const live = mk('div', 'cy-live'); live.append(mk('i'), mk('span', null, nNow ? 'сейчас идут: ' + nNow : 'ближайшие ивенты'));
    el.append(pageHead('Ивенты', evs.length + ' на Кипре · обновлено ' + dd((evs.map((e) => e.updated || '').sort().pop()) || ''), live));
    const fl = mk('div', 'cy-filters');
    fl.append(pills([['all', 'Все'], ['now', 'Идут сейчас'], ['soon', 'Скоро']], S.evf, (v) => { S.evf = v; redraw(); }, 'Когда'),
      pills([[null, 'Весь Кипр']].concat(PLANS.map((pl) => [pl.id, pl.name])), S.evc, (v) => { S.evc = v; redraw(); }, 'Город'));
    el.append(fl);
    const plan = PLANS.find((pl) => pl.id === S.evc) || null;
    const list = evs.filter((e) => (S.evf === 'all' || e.st === S.evf) && (!plan || inBox(plan, e)));
    const feed = mk('div', 'cy-feed');
    if (!list.length) feed.append(mk('p', 'cy-empty', 'По этим фильтрам ивентов нет. Список обновляется раз в неделю.'));
    list.forEach((e) => {
      const a = mk('article', 'cy-item' + (e.st === 'now' ? ' is-now' : '')); a.style.setProperty('--c', CAT.event.col);
      const top = mk('div', 'cy-item-top'); top.append(mk('span', 'cy-badge', e.st === 'now' ? 'идёт сейчас' : dd(e.from)), mk('small', null, span(e)));
      a.append(top, mk('h3', null, e.title));
      if (e.where) a.append(mk('p', 'cy-where', e.where));
      if (e.desc) a.append(mk('p', null, e.desc));
      a.append(actions(btn('cy-go', 'На карте', () => focusOn(e)), source(e)));
      const cb = company(e, false); if (cb) a.append(cb);
      feed.append(a);
    });
    el.append(feed, mk('p', 'cy-note', 'Даты берутся из афиш и блогов и иногда расходятся — сверяйте у организатора. Прошедшие ивенты исчезают сами.'));
  }

  /* ================= Места ================= */
  function placesTab() {
    const pool = places.filter((p) => PLACE_CATS.includes(p.cat));
    el.append(pageHead('Места', pool.length + ' интересных мест на Кипре'));
    const chips = mk('div', 'cy-chips');
    const chip = (id, name, n, col, d) => { const on = S.plf === id; const b = btn('cy-chip' + (on ? ' is-pick' : ''), null, () => { S.plf = id; redraw(); }); b.style.setProperty('--c', col || '#fff'); b.setAttribute('aria-pressed', String(on)); if (d) b.append(icon(d)); b.append(mk('span', null, name), mk('small', null, String(n))); return b; };
    chips.append(chip(null, 'Все', pool.length));
    PLACE_CATS.forEach((id) => chips.append(chip(id, CAT[id].name, pool.filter((p) => p.cat === id).length, CAT[id].col, CAT[id].d)));
    el.append(chips);
    const list = pool.filter((p) => !S.plf || p.cat === S.plf).sort((a, b) => PLACE_CATS.indexOf(a.cat) - PLACE_CATS.indexOf(b.cat) || String(a.name).localeCompare(String(b.name), 'ru'));
    const feed = mk('div', 'cy-feed');
    if (!list.length) feed.append(mk('p', 'cy-empty', 'В этой категории пока пусто — места ещё не добавлены.'));
    list.forEach((p) => {
      const c = CAT[p.cat]; const a = mk('article', 'cy-item'); a.style.setProperty('--c', c.col);
      const top = mk('div', 'cy-item-top'); const ic = mk('span', 'cy-ic'); ic.append(icon(c.d, '#fff')); top.append(ic, mk('small', null, c.name));
      a.append(top, mk('h3', null, p.name));
      if (p.desc) a.append(mk('p', null, p.desc));
      a.append(actions(btn('cy-go', 'На карте', () => focusOn(p)), source(p)));
      feed.append(a);
    });
    el.append(feed);
  }

  if (S.tab === 'events') eventsTab();
  else if (S.tab === 'places') placesTab();
  else if (S.tab === 'profile' && window.CyProfile) {
    el.append(pageHead('Профиль'));
    const titles = new Map(allEvs.map((e) => [e.id, e.title]));
    window.CyProfile.render(el, {redraw, cityName: (id) => (PLANS.find((pl) => pl.id === id) || {name: id}).name, evTitle: (id) => titles.get(id) || id});
  } else mapTab();

  /* нижнее меню */
  const bar = mk('nav', 'cy-tabbar'); bar.setAttribute('aria-label', 'Разделы');
  TABS.forEach(([id, name, d]) => {
    const b = btn(S.tab === id ? 'is-on' : '', null, () => { if (S.tab === id) return; S.tab = id; S.sel = null; redraw(); window.scrollTo(0, 0); });
    if (S.tab === id) b.setAttribute('aria-current', 'page');
    b.append(icon(d), mk('span', null, name)); bar.append(b);
  });
  el.append(bar);
  document.dispatchEvent(new CustomEvent('cy:select', {detail: {id: sel ? sel.id : S.tab !== 'map' ? 'tab:' + S.tab : null}}));
});
document.addEventListener('cy:owner', () => { if (S.tab === 'profile') dash.draw('cymap'); });
})();
