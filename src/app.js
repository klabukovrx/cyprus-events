/* Оболочка приложения: загрузка данных, объект `dash`, которого ждёт cymap.js, и интеграция с Telegram Mini App.
   Подключается до cymap.js. */
(() => {
  const FILES = {cy_places: 'places', cy_events: 'events', cy_city_districts: 'districts', cy_city_points: 'city_points'};
  const DRAW = {};
  const DATA = {};
  let state = 'loading';
  const rowsOf = (v) => Array.isArray(v) ? v : v && Array.isArray(v.rows) ? v.rows : [];
  const targets = (name) => document.querySelectorAll('[data-draw="' + name + '"]');
  const message = (text, retry) => targets('cymap').forEach((el) => {
    const p = document.createElement('p'); p.className = 'cy-msg'; p.textContent = text;
    if (retry) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Повторить'; b.addEventListener('click', load); p.append(' ', b); }
    el.replaceChildren(p);
  });

  window.dash = {
    data: (id) => ({status: state === 'ok' ? 'ok' : state, data: DATA[id] || [], columns: []}),
    draw: (name, fn) => { if (fn) DRAW[name] = fn; const f = DRAW[name]; if (f && state === 'ok') targets(name).forEach((el) => f(el)); }
  };

  /* По HTTP(S) берём свежие *.json; из файла (file://) или при сбое сети — снимок data/data.js. */
  const fetchAll = () => Promise.all(Object.entries(FILES).map(([id, f]) =>
    fetch('data/' + f + '.json', {cache: 'no-cache'}).then((r) => { if (!r.ok) throw new Error(f + ': ' + r.status); return r.json(); }).then((v) => [id, v])));
  const snapshot = () => new Promise((ok, fail) => {
    if (window.CY_DATA) return ok();
    const s = document.createElement('script'); s.src = 'data/data.js'; s.onload = ok; s.onerror = () => fail(new Error('data.js')); document.head.append(s);
  }).then(() => Object.entries(FILES).map(([id, f]) => [id, (window.CY_DATA || {})[f]]));

  function load() {
    state = 'loading'; message('Загружаю карту…');
    const viaHttp = /^https?:$/.test(location.protocol);
    (viaHttp ? fetchAll().catch(snapshot) : snapshot())
      .then((pairs) => { pairs.forEach(([id, v]) => { DATA[id] = rowsOf(v); }); state = 'ok'; Object.keys(DRAW).forEach((n) => window.dash.draw(n)); })
      .catch(() => { state = 'error'; message('Не получилось загрузить данные.', true); });
  }

  /* ---------- Telegram Mini App ---------- */
  /* Скрипт Telegram грузим только внутри Telegram: он передаёт параметры запуска в адресе после #. */
  const inTelegram = /tgWebApp(Data|Version|Platform)=/.test(location.hash) || !!window.TelegramWebviewProxy;
  let tg = null;
  const BG = '#0e0c26';
  function initTelegram() {
    tg = window.Telegram && window.Telegram.WebApp; if (!tg) return;
    const safe = (fn) => { try { fn(); } catch (e) {} };
    document.documentElement.classList.add('is-tg');
    safe(() => tg.ready());
    safe(() => tg.expand());
    safe(() => tg.setHeaderColor(BG));
    safe(() => tg.setBackgroundColor(BG));
    safe(() => tg.setBottomBarColor && tg.setBottomBarColor(BG));
    /* карту тянут пальцем — свайп вниз не должен закрывать приложение */
    safe(() => tg.disableVerticalSwipes && tg.disableVerticalSwipes());
    safe(() => tg.BackButton.onClick(() => document.dispatchEvent(new CustomEvent('cy:close'))));
  }
  if (inTelegram) {
    const s = document.createElement('script'); s.src = 'https://telegram.org/js/telegram-web-app.js'; s.onload = initTelegram; document.head.append(s);
  }
  /* cymap.js сообщает, какая карточка открыта: в Telegram показываем кнопку «Назад» */
  document.addEventListener('cy:select', (e) => {
    if (!tg) return;
    try { e.detail && e.detail.id ? tg.BackButton.show() : tg.BackButton.hide(); } catch (er) {}
  });
  /* внешние ссылки в Telegram открываем через его API, иначе они могут открыться внутри веб-вью */
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="http"]');
    if (!a || !tg || !tg.openLink) return;
    e.preventDefault(); try { tg.openLink(a.href); } catch (er) { window.open(a.href, '_blank', 'noopener'); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
