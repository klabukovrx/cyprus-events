/* Экран «Профиль»: личная статистика пользователя и сводка владельца (воронка, онлайн, пользователи).
   Данные даёт src/track.js; сводку владельца сервер отдаёт только владельцу. */
(() => {
  const mk = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const nf = (n) => Math.round(Number(n) || 0).toLocaleString('ru-RU');
  const MG = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const dd = (s) => s ? Number(s.slice(8, 10)) + ' ' + MG[Number(s.slice(5, 7)) - 1] + (s.slice(0, 4) !== String(new Date().getFullYear()) ? ' ' + s.slice(0, 4) : '') : '—';
  const dur = (sec) => { sec = Math.round(sec || 0); if (sec < 60) return sec ? '< 1 мин' : '0 мин'; const m = Math.round(sec / 60); return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч ' + (m % 60) + ' мин'; };
  const ago = (ts) => { const s = Math.max(0, Date.now() / 1000 - ts); return s < 90 ? 'сейчас' : s < 3600 ? Math.round(s / 60) + ' мин назад' : s < 86400 ? Math.round(s / 3600) + ' ч назад' : Math.round(s / 86400) + ' дн назад'; };
  const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
  const P = {view: 'me', range: 7, timer: null, token: 0};
  const stop = () => { if (P.timer) clearInterval(P.timer); P.timer = null; P.token++; };
  const seg = (items, cur, onPick, label) => {
    const w = mk('div', 'cy-seg'); w.setAttribute('role', 'group'); if (label) w.setAttribute('aria-label', label);
    items.forEach(([id, name]) => { const b = mk('button', id === cur ? 'is-on' : '', name); b.type = 'button'; b.setAttribute('aria-pressed', String(id === cur)); b.addEventListener('click', () => onPick(id)); w.append(b); });
    return w;
  };
  const tile = (label, value, note, cls) => { const t = mk('div', 'cy-tile' + (cls ? ' ' + cls : '')); t.append(mk('small', null, label), mk('b', null, value)); if (note) t.append(mk('span', null, note)); return t; };
  const panel = (title, sub) => { const p = mk('section', 'cy-panel'); const h = mk('div', 'cy-panel-h'); h.append(mk('b', null, title)); if (sub) h.append(mk('small', null, sub)); p.append(h); return p; };

  /* ---- личная статистика ---- */
  function mine(box, ctx) {
    const T = window.CyTrack, tok = P.token;
    const paint = (s, remote) => {
      if (tok !== P.token) return;
      box.replaceChildren();
      const g = mk('div', 'cy-tiles');
      g.append(tile('Визиты', nf(s.sessions)), tile('Дней с нами', nf(s.days)), tile('Время в приложении', dur(s.seconds)),
        tile('Открыто ивентов', nf(s.events)), tile('Открыто мест', nf(s.places)), tile('Переходов к источникам', nf(s.links)));
      box.append(g);
      const cities = Object.entries(s.cities || {}).sort((a, b) => b[1] - a[1]);
      const pc = panel('Города', cities.length ? 'сколько раз открывали план' : '');
      if (!cities.length) pc.append(mk('p', 'cy-note', 'Приблизьте карту к городу — он появится здесь.'));
      else { const max = cities[0][1]; const l = mk('div', 'cy-bars'); cities.forEach(([id, n]) => { const r = mk('div', 'cy-bar'); const tr = mk('i'); tr.append(mk('u')); tr.firstChild.style.width = Math.max(4, n / max * 100) + '%'; r.append(mk('span', null, ctx.cityName(id)), tr, mk('b', null, nf(n))); l.append(r); }); pc.append(l); }
      box.append(pc);
      box.append(mk('p', 'cy-note', 'С нами с ' + dd(s.first) + '. ' + (remote ? 'Статистика привязана к вашему профилю.' : 'Статистика хранится на этом устройстве.') + ' Приложение считает визиты, время, открытые карточки и переходы к источникам — без геолокации и личных данных.'));
    };
    paint(T.local(), false);
    if (T.api) T.me().then((j) => paint(j.stats, true)).catch(() => {});
  }

  /* ---- сводка владельца ---- */
  const STEPS = {visit: 'Зашли в приложение', active: 'Пользовались картой и карточками', event: 'Открыли ивент', link: 'Перешли к источнику'};
  function columns(rows, label, value, everyN) {
    const max = Math.max(1, ...rows.map(value)); const w = mk('div', 'cy-cols'); w.setAttribute('role', 'img');
    w.setAttribute('aria-label', rows.map((r) => label(r) + ': ' + value(r)).join(', '));
    rows.forEach((r, i) => { const c = mk('div', 'cy-col'); c.tabIndex = 0; const v = value(r); const bar = mk('i'); bar.style.height = (v ? Math.max(4, v / max * 100) : 0) + '%'; c.append(mk('em', null, label(r) + ' · ' + nf(v)), bar, mk('small', null, i % everyN === 0 || i === rows.length - 1 ? label(r) : '')); w.append(c); });
    const wrap = mk('div', 'cy-chart'); wrap.append(mk('span', 'cy-max', nf(max)), w); return wrap;
  }
  function boss(box, ctx) {
    const T = window.CyTrack, tok = P.token;
    box.replaceChildren(mk('p', 'cy-note', 'Загружаю сводку…'));
    const paint = (d) => {
      if (tok !== P.token) return;
      box.replaceChildren();
      const g = mk('div', 'cy-tiles');
      g.append(tile('Онлайн сейчас', nf(d.online), 'активны последние 1,5 мин', 'is-live'), tile(d.range ? 'Пользователей за период' : 'Пользователей', nf(d.users_range)), tile('Новых за период', nf(d.users_new)), tile('Всего за всё время', nf(d.users_total)));
      box.append(g);
      /* воронка: каждый шаг — пользователи, прошедшие и все предыдущие шаги */
      const pf = panel('Воронка', 'уникальные пользователи'); const fl = mk('div', 'cy-funnel'); const first = d.funnel[0].n;
      d.funnel.forEach((s, i) => {
        const r = mk('div', 'cy-fstep'); const head = mk('div', 'cy-fhead'); head.append(mk('span', null, (i + 1) + '. ' + STEPS[s.key]), mk('b', null, nf(s.n)), mk('small', null, pct(s.n, first)));
        const tr = mk('i'); tr.append(mk('u')); tr.firstChild.style.width = (first ? Math.max(s.n ? 1.5 : 0, s.n / first * 100) : 0) + '%';
        r.append(head, tr); if (i) r.append(mk('em', null, 'из предыдущего шага: ' + pct(s.n, d.funnel[i - 1].n)));
        fl.append(r);
      });
      pf.append(fl); if (!first) pf.append(mk('p', 'cy-note', 'За этот период никто не заходил.')); box.append(pf);
      const po = panel('Онлайн по часам', 'последние 24 часа, время Кипра'); po.append(columns(d.hours, (r) => r.hour, (r) => r.users, 6)); box.append(po);
      if (d.daily.length > 1) { const pd = panel('Пользователи по дням', ''); pd.append(columns(d.daily, (r) => dd(r.day), (r) => r.users, Math.ceil(d.daily.length / 5))); box.append(pd); }
      const pt = panel('Популярные ивенты', 'открытия карточек');
      if (!d.top_events.length) pt.append(mk('p', 'cy-note', 'Ивенты пока никто не открывал.'));
      else { const tb = mk('table', 'cy-table'); const hr = mk('tr'); ['Ивент', 'Открытий', 'Пользователей'].forEach((x) => hr.append(mk('th', null, x))); tb.append(hr); d.top_events.forEach((e) => { const tr = mk('tr'); tr.append(mk('td', null, ctx.evTitle(e.id)), mk('td', null, nf(e.opens)), mk('td', null, nf(e.users))); tb.append(tr); }); pt.append(tb); }
      box.append(pt);
      const pu = panel('Пользователи', 'последние ' + d.users.length);
      const sc = mk('div', 'cy-scroll'); const tb = mk('table', 'cy-table'); const hr = mk('tr'); ['Пользователь', 'Был', 'Визиты', 'Время', 'Ивенты', 'Переходы'].forEach((x) => hr.append(mk('th', null, x))); tb.append(hr);
      d.users.forEach((u) => { const tr = mk('tr'); const nm = mk('td'); nm.append(mk('b', null, u.kind === 'tg' ? (u.name || 'Без имени') : 'Гость'), mk('small', null, u.kind === 'tg' ? (u.username ? '@' + u.username + ' · ' : '') + 'ID ' + u.id : 'без Telegram')); const last = mk('td', u.online ? 'is-on' : '', u.online ? '● онлайн' : ago(u.last_ts)); tr.append(nm, last, mk('td', null, nf(u.sessions)), mk('td', null, dur(u.seconds)), mk('td', null, nf(u.events)), mk('td', null, nf(u.links))); tb.append(tr); });
      sc.append(tb); pu.append(sc); box.append(pu);
      box.append(mk('p', 'cy-note', 'Онлайн обновляется каждые 15 секунд. Гости — посетители без Telegram: их считает браузер, один человек с двух устройств — это два гостя.'));
    };
    const pull = () => T.owner(P.range).then(paint).catch((e) => { if (tok !== P.token) return; if (!box.querySelector('.cy-tiles')) box.replaceChildren(mk('p', 'cy-note', e.status === 403 ? 'Сводка доступна только владельцу.' : 'Не получилось загрузить сводку. Проверьте, что сервер статистики работает.')); });
    pull(); P.timer = setInterval(() => { if (document.visibilityState === 'visible') pull(); }, 15000);
  }

  function render(el, ctx) {
    stop();
    const T = window.CyTrack, u = T.user(), owner = T.isOwner();
    if (!owner) P.view = 'me';
    const wrap = mk('div', 'cy-prof');
    const head = mk('div', 'cy-who'); const av = mk('span', 'cy-ava');
    if (u && /^https:\/\//.test(u.photo)) { const im = mk('img'); im.src = u.photo; im.alt = ''; im.referrerPolicy = 'no-referrer'; av.append(im); } else av.textContent = (u && u.name ? u.name : 'Г').slice(0, 1).toUpperCase();
    const who = mk('div'); who.append(mk('b', null, u ? (u.name || 'Пользователь Telegram') : 'Гость'), mk('small', null, u ? 'Telegram · ID ' + u.id + (owner ? ' · владелец' : '') : (owner ? 'владелец' : T.api ? 'откройте приложение в Telegram, чтобы статистика сохранялась в профиле' : 'статистика хранится на этом устройстве')));
    head.append(av, who); wrap.append(head);
    if (owner) wrap.append(seg([['me', 'Мой профиль'], ['boss', 'Владелец']], P.view, (v) => { P.view = v; ctx.redraw(); }, 'Вид профиля'));
    if (owner && P.view === 'boss') wrap.append(seg([[1, 'Сегодня'], [7, '7 дней'], [30, '30 дней'], [0, 'Всё время']], P.range, (v) => { P.range = v; ctx.redraw(); }, 'Период'));
    const box = mk('div', 'cy-pbox'); wrap.append(box);
    if (owner && P.view === 'boss') boss(box, ctx); else mine(box, ctx);
    /* вход владельца из обычного браузера: по ключу, заданному на сервере */
    if (T.api && !owner) {
      const f = mk('form', 'cy-okey'); const d = mk('details'); d.append(mk('summary', null, 'Вход для владельца'));
      const inp = mk('input'); inp.type = 'password'; inp.placeholder = 'Ключ владельца'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', 'Ключ владельца');
      const b = mk('button', 'cy-go', 'Войти'); b.type = 'submit'; const msg = mk('small');
      f.append(inp, b, msg); d.append(f); wrap.append(d);
      f.addEventListener('submit', (e) => { e.preventDefault(); if (!inp.value) return; msg.textContent = 'Проверяю…'; T.setKey(inp.value.trim()).then((ok) => { if (ok) { P.view = 'boss'; ctx.redraw(); } else msg.textContent = 'Ключ не подошёл.'; }).catch(() => { msg.textContent = 'Сервер недоступен.'; }); });
    } else if (owner && T.hasKey()) { const out = mk('button', 'cy-textbtn', 'Выйти из режима владельца'); out.type = 'button'; out.addEventListener('click', () => { T.logout(); ctx.redraw(); }); wrap.append(out); }
    el.append(wrap);
  }
  window.CyProfile = {render, stop};
})();
