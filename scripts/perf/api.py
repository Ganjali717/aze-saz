#!/usr/bin/env python3
"""Response time and SQL statements of the public API, without the 30-second cache.

A made-up session cookie takes a request past the cache (microcache.go), so
the numbers are what the first visitor waits for. Statements are counted from
the Postgres log: the role needs log_statement = 'all'.

  python3 scripts/perf/api.py http://127.0.0.1:8099 [postgres.log] [hey]
"""
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request

base = sys.argv[1]
log = sys.argv[2] if len(sys.argv) > 2 else ""
hey = sys.argv[3] if len(sys.argv) > 3 else "hey"
COOKIE = "goyce_session=perf"

def get(path):
    r = urllib.request.Request(base + "/api/v1" + path, headers={"Cookie": COOKIE})
    with urllib.request.urlopen(r) as f:
        return f.read()

def first(kind, want=None):
    items = json.loads(get(f"/{kind}?limit=48"))["items"]
    slugs = [x["slug"] for x in items]
    return urllib.parse.quote(want if want in slugs else slugs[0])

paths = ["/home", "/site", "/meta", "/ashiqs?limit=24", f"/ashiqs/{first('ashiqs', 'asiq-elesger')}", "/lineage",
         "/havas?limit=24", f"/havas/{first('havas')}", "/poems?limit=24", f"/poems/{first('poems')}",
         "/publications?limit=24", f"/publications/{first('publications')}", "/media?limit=24", "/places",
         f"/places/{first('places', 'goyce')}", "/images", "/instruments", "/instruments/saz", "/search?q=el%C9%99sg%C9%99r"]

print("| Запрос | SQL | КБ |\n|---|---|---|" if log else "| Запрос | p50, мс | p95, мс | запросов/с |\n|---|---|---|---|")
for p in paths:
    name = f"| `{urllib.parse.unquote(p)}` |"
    size = len(get(p)) / 1024
    if log:
        time.sleep(0.3)
        at = os.path.getsize(log)
        get(p)
        time.sleep(0.3)
        with open(log, errors="replace") as f:
            f.seek(at)
            print(name, len(re.findall(r"LOG:  execute ", f.read())), f"| {size:.1f} |", flush=True)
    elif p.startswith("/search"):  # rate limited: a few by hand
        ms = []
        for _ in range(8):
            t = time.time()
            get(p)
            ms.append((time.time() - t) * 1000)
        ms.sort()
        print(name, f"{ms[4]:.1f} | {ms[-1]:.1f} | – |")
    else:
        out = subprocess.run([hey, "-n", "600", "-c", "8", "-H", "Cookie: " + COOKIE, base + "/api/v1" + p], capture_output=True, text=True).stdout
        q = {k: float(v) * 1000 for k, v in re.findall(r"(\d+)%+ in ([\d.]+) secs", out)}
        rate = re.search(r"Requests/sec:\s+([\d.]+)", out)
        ok = re.search(r"\[200\]\s+(\d+)", out)
        assert rate and ok and int(ok[1]) == 600, (p, out)
        print(name, f"{q['50']:.1f} | {q['95']:.1f} | {float(rate[1]):.0f} |", flush=True)
