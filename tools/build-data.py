#!/usr/bin/env python3
"""Пересобирает data/data.js из data/*.json (снимок для запуска из файла и на случай сбоя сети).
Запуск: python3 tools/build-data.py"""
import json
from pathlib import Path

data = Path(__file__).resolve().parent.parent / "data"
names = ["places", "events", "districts", "city_points"]
bundle = {n: json.loads((data / f"{n}.json").read_text(encoding="utf-8")) for n in names}

events = bundle["events"]
ids = [e["id"] for e in events]
assert len(ids) == len(set(ids)), "повторяющиеся id ивентов"
for e in events:
    assert e["from"] <= e["to"], f"{e['id']}: from позже to"
    assert 34.5 <= e["lat"] <= 35.7 and 32.2 <= e["lon"] <= 34.6, f"{e['id']}: координаты вне Кипра"
    assert str(e.get("url", "")).startswith("https://"), f"{e['id']}: url не https"

out = "/* Те же данные, что в *.json, одним файлом. Не править руками: python3 tools/build-data.py */\n"
out += "window.CY_DATA = " + json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + ";\n"
(data / "data.js").write_text(out, encoding="utf-8")
print(f"data.js: {len(events)} ивентов, {len(bundle['places'])} мест, {len(out.encode()) // 1024} КБ")
