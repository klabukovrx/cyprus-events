#!/usr/bin/env python3
"""Сервер статистики CyprusEvents: принимает события приложения, отдаёт личную статистику и сводку владельцу.

Без зависимостей: стандартная библиотека Python 3.9+ и SQLite.

Переменные окружения:
  PORT             порт (по умолчанию 8080)
  DB_PATH          файл базы (по умолчанию ./stats.db; на хостинге — путь на постоянном диске, например /data/stats.db)
  BOT_TOKEN        токен бота из BotFather — нужен, чтобы проверять подпись Telegram и узнавать пользователей
  OWNER_ID         Telegram ID владельца (число); ему доступна сводка
  OWNER_KEY        необязательный ключ владельца для входа из обычного браузера (длинная случайная строка)
  ALLOWED_ORIGINS  адреса сайта через запятую, например https://klabukovrx.github.io
"""
import datetime, hashlib, hmac, json, os, re, sqlite3, threading, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8080"))
DB_PATH = os.environ.get("DB_PATH", "stats.db")
BOT_TOKEN = os.environ.get("BOT_TOKEN", "").strip()
OWNER_ID = os.environ.get("OWNER_ID", "").strip()
OWNER_KEY = os.environ.get("OWNER_KEY", "").strip()
ORIGINS = [o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]

TYPES = {"open", "map", "city", "card", "event", "link", "ping"}
ONLINE_SEC = 90            # «онлайн» — был сигнал за последние полторы минуты
PING_MAX = 60              # один сигнал добавляет ко времени в приложении не больше минуты
MAX_BODY = 16 * 1024
try:
    from zoneinfo import ZoneInfo
    TZ = ZoneInfo("Asia/Nicosia")
except Exception:                                   # нет базы часовых поясов — берём зимнее время Кипра
    TZ = datetime.timezone(datetime.timedelta(hours=2))

lock = threading.Lock()
db = sqlite3.connect(DB_PATH, check_same_thread=False)
db.executescript("""
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users (uid TEXT PRIMARY KEY, kind TEXT, name TEXT, username TEXT, first_ts INTEGER, last_ts INTEGER, seconds INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, uid TEXT, type TEXT, ref TEXT, ts INTEGER, day TEXT);
CREATE INDEX IF NOT EXISTS ev_day ON events(day, type);
CREATE INDEX IF NOT EXISTS ev_uid ON events(uid, type);
CREATE TABLE IF NOT EXISTS presence (uid TEXT, hour INTEGER, PRIMARY KEY (uid, hour));
CREATE TABLE IF NOT EXISTS going (uid TEXT, event TEXT, ts INTEGER, PRIMARY KEY (uid, event));
""")


def local(ts):
    return datetime.datetime.fromtimestamp(ts, TZ)


def day_of(ts):
    return local(ts).strftime("%Y-%m-%d")


def check_init(init, max_age):
    """Проверяет подпись initData из Telegram. Возвращает данные пользователя или None."""
    if not BOT_TOKEN or not isinstance(init, str) or not init or len(init) > 4096:
        return None
    try:
        pairs = dict(urllib.parse.parse_qsl(init, keep_blank_values=True, strict_parsing=True))
        got = pairs.pop("hash", "")
        data = "\n".join(f"{k}={pairs[k]}" for k in sorted(pairs))
        secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
        want = hmac.new(secret, data.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(want, got):
            return None
        if time.time() - int(pairs.get("auth_date", "0")) > max_age:
            return None
        user = json.loads(pairs.get("user", "{}"))
        return user if isinstance(user.get("id"), int) else None
    except Exception:
        return None


def identify(body):
    """Кто прислал запрос: проверенный пользователь Telegram или анонимное устройство."""
    user = check_init(body.get("init"), 7 * 86400)
    if user:
        name = " ".join(x for x in [user.get("first_name", ""), user.get("last_name", "")] if x)[:80]
        return "t:%d" % user["id"], "tg", name, str(user.get("username", ""))[:40]
    anon = body.get("anon")
    if isinstance(anon, str) and re.fullmatch(r"[A-Za-z0-9_-]{8,40}", anon):
        return "a:" + anon, "anon", "", ""
    return None, None, "", ""


def is_owner(body):
    if OWNER_ID:
        user = check_init(body.get("init"), 86400)
        if user and str(user["id"]) == OWNER_ID:
            return True
    key = body.get("key")
    return bool(OWNER_KEY and isinstance(key, str) and hmac.compare_digest(key.encode(), OWNER_KEY.encode()))


def track(body):
    uid, kind, name, username = identify(body)
    if not uid:
        return 400, {"error": "no identity"}
    now = int(time.time())
    evs = body.get("events")
    evs = evs[:50] if isinstance(evs, list) else []
    with lock:
        row = db.execute("SELECT last_ts FROM users WHERE uid=?", (uid,)).fetchone()
        if row is None:
            db.execute("INSERT INTO users (uid, kind, name, username, first_ts, last_ts) VALUES (?,?,?,?,?,?)", (uid, kind, name, username, now, now))
            last = now
        else:
            last = row[0]
            db.execute("UPDATE users SET last_ts=?, name=?, username=? WHERE uid=?", (now, name, username, uid))
        added = 0
        for e in evs:
            if not isinstance(e, dict) or e.get("t") not in TYPES:
                continue
            if e["t"] == "ping":
                added = max(added, min(PING_MAX, max(0, now - last)))
                continue
            ref = e.get("id")
            ref = ref[:80] if isinstance(ref, str) else ""
            db.execute("INSERT INTO events (uid, type, ref, ts, day) VALUES (?,?,?,?,?)", (uid, e["t"], ref, now, day_of(now)))
        if added:
            db.execute("UPDATE users SET seconds=seconds+? WHERE uid=?", (added, uid))
        db.execute("INSERT OR IGNORE INTO presence (uid, hour) VALUES (?,?)", (uid, now // 3600))
        db.commit()
    return 200, {"ok": True, "owner": is_owner(body)}


def me(body):
    uid, kind, _, _ = identify(body)
    if not uid:
        return 400, {"error": "no identity"}
    with lock:
        u = db.execute("SELECT first_ts, seconds FROM users WHERE uid=?", (uid,)).fetchone()
        counts = dict(db.execute("SELECT type, COUNT(*) FROM events WHERE uid=? GROUP BY type", (uid,)).fetchall())
        days = db.execute("SELECT COUNT(DISTINCT day) FROM events WHERE uid=?", (uid,)).fetchone()[0]
        cities = dict(db.execute("SELECT ref, COUNT(*) FROM events WHERE uid=? AND type='city' GROUP BY ref", (uid,)).fetchall())
    return 200, {"verified": kind == "tg", "owner": is_owner(body), "stats": {
        "first": day_of(u[0]) if u else None, "seconds": u[1] if u else 0, "sessions": counts.get("open", 0), "days": days,
        "events": counts.get("event", 0), "places": counts.get("card", 0), "links": counts.get("link", 0), "cities": cities}}


def owner(body):
    if not is_owner(body):
        return 403, {"error": "forbidden"}
    try:
        rng = int(body.get("range", 7))
    except Exception:
        rng = 7
    rng = rng if rng in (1, 7, 30, 0) else 7                     # 0 — всё время
    now = int(time.time())
    since = day_of(now - (rng - 1) * 86400) if rng else "0000-00-00"
    with lock:
        online = db.execute("SELECT COUNT(*) FROM users WHERE last_ts>=?", (now - ONLINE_SEC,)).fetchone()[0]
        total = db.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        new = db.execute("SELECT COUNT(*) FROM users WHERE first_ts>=?", (0 if not rng else int(datetime.datetime.strptime(since, "%Y-%m-%d").replace(tzinfo=TZ).timestamp()),)).fetchone()[0]
        flags = db.execute("""SELECT uid, MAX(type IN ('map','city','card','event','link')), MAX(type='event'), MAX(type='link')
                              FROM events WHERE day>=? GROUP BY uid""", (since,)).fetchall()
        daily = db.execute("SELECT day, COUNT(DISTINCT uid) FROM events WHERE day>=? GROUP BY day ORDER BY day", (day_of(now - 29 * 86400) if not rng else since,)).fetchall()
        h0 = now // 3600 - 23
        hours = dict(db.execute("SELECT hour, COUNT(*) FROM presence WHERE hour>=? GROUP BY hour", (h0,)).fetchall())
        top = db.execute("SELECT ref, COUNT(*), COUNT(DISTINCT uid) FROM events WHERE type='event' AND day>=? AND ref<>'' GROUP BY ref ORDER BY 2 DESC LIMIT 10", (since,)).fetchall()
        users = db.execute("""SELECT u.uid, u.kind, u.name, u.username, u.first_ts, u.last_ts, u.seconds,
                                     SUM(e.type='open'), SUM(e.type='event'), SUM(e.type='link')
                              FROM users u LEFT JOIN events e ON e.uid=u.uid GROUP BY u.uid ORDER BY u.last_ts DESC LIMIT 50""").fetchall()
        db.execute("DELETE FROM presence WHERE hour<?", (now // 3600 - 24 * 40,))
        db.commit()
    visited = len(flags)
    active = sum(1 for f in flags if f[1])
    viewed = sum(1 for f in flags if f[2])
    clicked = sum(1 for f in flags if f[2] and f[3])
    return 200, {
        "range": rng, "online": online, "users_total": total, "users_new": new, "users_range": visited,
        "funnel": [{"key": "visit", "n": visited}, {"key": "active", "n": active}, {"key": "event", "n": viewed}, {"key": "link", "n": clicked}],
        "daily": [{"day": d, "users": n} for d, n in daily],
        "hours": [{"hour": local((h0 + i) * 3600).strftime("%H:00"), "users": hours.get(h0 + i, 0)} for i in range(24)],
        "top_events": [{"id": r, "opens": n, "users": u} for r, n, u in top],
        "users": [{"id": r[0][2:] if r[1] == "tg" else "", "kind": r[1], "name": r[2], "username": r[3], "first": day_of(r[4]), "last_ts": r[5],
                   "online": r[5] >= now - ONLINE_SEC, "seconds": r[6], "sessions": r[7] or 0, "events": r[8] or 0, "links": r[9] or 0} for r in users],
    }


def going(body):
    """«Ищу компанию»: кто собирается на ивент. Отметиться и увидеть имена могут только пользователи Telegram."""
    uid, kind, _, _ = identify(body)
    if not uid:
        return 400, {"error": "no identity"}
    ok_id = lambda x: isinstance(x, str) and re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", x)
    tg = kind == "tg"
    with lock:
        if isinstance(body.get("events"), list):                 # счётчики для ленты
            ids = [x for x in body["events"][:200] if ok_id(x)]
            counts, mine = {}, []
            if ids:
                q = ",".join("?" * len(ids))
                counts = dict(db.execute(f"SELECT event, COUNT(*) FROM going WHERE event IN ({q}) GROUP BY event", ids).fetchall())
                mine = [r[0] for r in db.execute(f"SELECT event FROM going WHERE uid=? AND event IN ({q})", [uid] + ids).fetchall()]
            return 200, {"telegram": tg, "counts": counts, "mine": mine}
        ev = body.get("event")
        if not ok_id(ev):
            return 400, {"error": "bad event"}
        if "on" in body:
            if not tg:
                return 403, {"error": "telegram only"}
            if body["on"]:
                db.execute("INSERT OR IGNORE INTO going (uid, event, ts) VALUES (?,?,?)", (uid, ev, int(time.time())))
            else:
                db.execute("DELETE FROM going WHERE uid=? AND event=?", (uid, ev))
            db.commit()
        rows = db.execute("SELECT g.uid, u.name, u.username FROM going g JOIN users u ON u.uid=g.uid WHERE g.event=? ORDER BY g.ts LIMIT 30", (ev,)).fetchall()
        n = db.execute("SELECT COUNT(*) FROM going WHERE event=?", (ev,)).fetchone()[0]
    return 200, {"telegram": tg, "count": n, "me": any(r[0] == uid for r in rows),
                 "people": [{"name": r[1] or "Без имени", "username": r[2], "me": r[0] == uid} for r in rows] if tg else []}


ROUTES = {"/api/track": track, "/api/me": me, "/api/owner": owner, "/api/going": going}


class Handler(BaseHTTPRequestHandler):
    server_version = "CyprusEventsStats/1"

    def cors(self):
        origin = (self.headers.get("Origin") or "").rstrip("/")
        if origin and (origin in ORIGINS or re.fullmatch(r"https?://(localhost|127\.0\.0\.1)(:\d+)?", origin)):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")

    def reply(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.cors()
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        if self.path in ("/", "/health"):
            return self.reply(200, {"ok": True, "telegram": bool(BOT_TOKEN), "owner": bool(OWNER_ID or OWNER_KEY)})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        fn = ROUTES.get(self.path.split("?")[0])
        if not fn:
            return self.reply(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n <= 0 or n > MAX_BODY:
                return self.reply(413, {"error": "bad size"})
            body = json.loads(self.rfile.read(n).decode("utf-8"))
            if not isinstance(body, dict):
                raise ValueError
        except Exception:
            return self.reply(400, {"error": "bad json"})
        try:
            code, out = fn(body)
        except Exception as e:                                   # ошибка сервера не должна ронять процесс
            print("error:", repr(e), flush=True)
            code, out = 500, {"error": "server"}
        self.reply(code, out)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"stats server on :{PORT}, db {DB_PATH}, telegram check {'on' if BOT_TOKEN else 'off'}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
