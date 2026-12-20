/* Статистика: личные счётчики на устройстве и отправка событий на сервер (если он задан в src/config.js).
   События: open — запуск, map — пользовался картой, city — открыл план города, card — карточка места,
   event — карточка ивента, link — переход к источнику, ping — приложение открыто (раз в 30 секунд). */
(() => {
  const API = String((window.CY_CONFIG || {}).api || '').replace(/\/+$/, '');
  const inTelegram = /tgWebApp(Data|Version|Platform)=/.test(location.hash) || !!window.TelegramWebviewProxy;
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const tg = () => window.Telegram && window.Telegram.WebApp || null;
  const tgUser = () => { const t = tg(); return t && t.initDataUnsafe && t.initDataUnsafe.user || null; };
  const ready = () => !inTelegram || !!tg();
  let anon = ls.get('cy:anon');
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(anon || '')) {
    const a = new Uint8Array(12); (window.crypto || {getRandomValues: (x) => x.forEach((_, i) => { x[i] = Math.random() * 256; })}).getRandomValues(a);
    anon = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); ls.set('cy:anon', anon);
  }
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  /* ---- личные счётчики на устройстве ---- */
  const key = () => 'cy:stats:' + (tgUser() ? 't' + tgUser().id : 'anon');
  const blank = () => ({first: today(), sessions: 0, dayList: [], seconds: 0, events: 0, places: 0, links: 0, cities: {}});
  const load = () => { try { return Object.assign(blank(), JSON.parse(ls.get(key()) || '{}')); } catch (e) { return blank(); } };
  function count(t, id) {
    const s = load(), d = today();
    if (!s.dayList.includes(d)) s.dayList = s.dayList.concat(d).slice(-400);
    if (t === 'open') s.sessions++; else if (t === 'event') s.events++; else if (t === 'card') s.places++; else if (t === 'link') s.links++;
    else if (t === 'city' && id) s.cities[id] = (s.cities[id] || 0) + 1; else if (t === 'ping') s.seconds += 30;
    ls.set(key(), JSON.stringify(s));
  }
  const local = () => { const s = load(); return {first: s.first, sessions: s.sessions, days: s.dayList.length, seconds: s.seconds, events: s.events, places: s.places, links: s.links, cities: s.cities}; };

  /* ---- сервер ---- */
  let queue = [], busy = false, owner = false, once = {};
  const auth = () => { const t = tg(); const o = {anon}; if (t && t.initData) o.init = t.initData; const k = ls.get('cy:okey'); if (k) o.key = k; return o; };
  const post = (path, body) => fetch(API + path, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body: JSON.stringify(Object.assign(auth(), body || {})), keepalive: true})
    .then((r) => r.json().then((j) => { if (!r.ok) { const e = new Error(j.error || String(r.status)); e.status = r.status; throw e; } return j; }));
  const setOwner = (v) => { if (v === owner) return; owner = v; document.dispatchEvent(new CustomEvent('cy:owner', {detail: {owner}})); };
  function flush() {
    if (!API || busy || !queue.length || !ready()) return;
    const batch = queue; queue = []; busy = true;
    post('/api/track', {events: batch}).then((j) => setOwner(!!j.owner)).catch(() => { queue = batch.filter((e) => e.t !== 'ping').concat(queue).slice(-50); }).then(() => { busy = false; });
  }
  function hit(t, id) {
    if (t === 'map') { if (once.map) return; once.map = true; }                 /* «пользовался картой» — раз за запуск */
    if (t === 'city') { if (once['c' + id]) return; once['c' + id] = true; }    /* город — раз за запуск */
    count(t, id);
    if (API) { queue.push(id ? {t, id: String(id).slice(0, 80)} : {t}); if (t !== 'ping') setTimeout(flush, 400); else flush(); }
  }
  setInterval(() => { if (document.visibilityState === 'visible') hit('ping'); else flush(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  /* в Telegram ждём его скрипт, чтобы запуск записался на пользователя, а не на анонимное устройство */
  (function start(n) { if (ready() || n > 40) { hit('open'); flush(); } else setTimeout(() => start(n + 1), 150); })(0);

  window.CyTrack = {
    hit, local, api: !!API, inTelegram,
    user: () => { const u = tgUser(); return u ? {id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' '), username: u.username || '', photo: u.photo_url || ''} : null; },
    isOwner: () => owner,
    me: () => API ? post('/api/me').then((j) => { setOwner(!!j.owner); return j; }) : Promise.reject(new Error('no api')),
    owner: (range) => post('/api/owner', {range}),
    going: (body) => API ? post('/api/going', body) : Promise.reject(new Error('no api')),
    hasKey: () => !!ls.get('cy:okey'),
    setKey: (k) => { ls.set('cy:okey', k || ''); return API ? post('/api/me').then((j) => { setOwner(!!j.owner); if (!j.owner) ls.set('cy:okey', ''); return !!j.owner; }) : Promise.resolve(false); },
    logout: () => { ls.set('cy:okey', ''); setOwner(false); }
  };
})();
