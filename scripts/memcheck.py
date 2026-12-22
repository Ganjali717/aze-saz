"""Memory budgets of the local stack (EM M4.1), checked in CI job "memory".

usage: memcheck.py idle|watch SECONDS|after IDLE_JSON  (project goyce-portal-dev)
  idle            one reading; fails over the idle budgets; prints JSON
  watch SECONDS   samples every 2 s; fails over the peak budgets; prints JSON of maxima
  after IDLE_JSON one reading; fails unless every service is back within ±20 % of idle (or ≤ 32 MiB over)
"""
import json, re, subprocess, sys, time

PROJECT = "goyce-portal-dev"
IDLE = {"api": 120, "postgres": 256, "s3": 150, "media-worker": 120}
PEAK = {"api": 300, "postgres": 400, "s3": 250, "media-worker": 600}
TOTAL_IDLE = 700


def mib(s):
    n, u = re.match(r"([\d.]+)(\w+)", s).groups()
    n = float(n)
    return {"B": n / 1048576, "KiB": n / 1024, "MiB": n, "GiB": n * 1024}.get(u, n)


def reading():
    out = subprocess.run(["docker", "stats", "--no-stream", "--format", "{{.Name}} {{.MemUsage}}"],
                         capture_output=True, text=True, check=True).stdout
    vals = {}
    for line in out.splitlines():
        name, use = line.split(" ", 1)
        if not name.startswith(PROJECT + "-"):
            continue
        svc = name[len(PROJECT) + 1:].rsplit("-", 1)[0]
        vals[svc] = round(mib(use.split(" / ")[0]), 1)
    return vals


def fail(msgs):
    for m in msgs:
        print("::error::" + m)
    sys.exit(1 if msgs else 0)


mode = sys.argv[1]
if mode == "idle":
    v = reading()
    print(json.dumps(v))
    bad = [f"{s} idle {v.get(s, 0)} MiB > {b} MiB" for s, b in IDLE.items() if v.get(s, 0) > b]
    if sum(v.values()) > TOTAL_IDLE:
        bad.append(f"stack idle {sum(v.values()):.0f} MiB > {TOTAL_IDLE} MiB")
    fail(bad)
elif mode == "watch":
    end, mx = time.time() + int(sys.argv[2]), {}
    while time.time() < end:
        for s, x in reading().items():
            mx[s] = max(mx.get(s, 0), x)
        time.sleep(2)
    print(json.dumps(mx))
    fail([f"{s} peak {mx.get(s, 0)} MiB > {b} MiB" for s, b in PEAK.items() if mx.get(s, 0) > b])
elif mode == "after":
    idle, v = json.loads(sys.argv[2]), reading()
    print(json.dumps(v))
    fail([f"{s} after load {v[s]} MiB, idle was {i} MiB" for s, i in idle.items()
          if s in v and v[s] > max(i * 1.2, i + 32)])
