import json, os, subprocess, time

UA = "GoyceHeritagePortal/0.1 (heritage research; https://github.com/Ganjali717/aze-saz)"
HERE = os.path.dirname(os.path.abspath(__file__))


def _valid(path):
    try:
        with open(path, encoding="utf-8") as f:
            json.load(f)
        return True
    except Exception:
        return False


def fetch(q, folder="wdref"):
    path = os.path.join(HERE, folder, f"{q}.json")
    for d in ("wd", "wdref"):
        p = os.path.join(HERE, d, f"{q}.json")
        if os.path.exists(p) and _valid(p):
            return p
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for a in range(5):
        r = subprocess.run(["curl", "-s", "-m", "20", "-A", UA, "-o", path, "-w", "%{http_code}",
                            f"https://www.wikidata.org/wiki/Special:EntityData/{q}.json"],
                           capture_output=True, text=True)
        if r.stdout == "200" and _valid(path):
            time.sleep(0.8)
            return path
        time.sleep(6 * (a + 1))
    return None


def ent(q, download=True):
    p = fetch(q) if download else None
    if not p:
        for d in ("wd", "wdref"):
            c = os.path.join(HERE, d, f"{q}.json")
            if os.path.exists(c) and _valid(c):
                p = c
    if not p:
        return None
    return list(json.load(open(p, encoding="utf-8"))["entities"].values())[0]


def ids(e, p):
    return [s["mainsnak"]["datavalue"]["value"]["id"] for s in e.get("claims", {}).get(p, [])
            if "datavalue" in s["mainsnak"] and s.get("rank") != "deprecated"]


def label(e, langs=("az", "en", "ru", "hy")):
    if not e:
        return None
    L = e.get("labels", {})
    for l in langs:
        if l in L:
            return L[l]["value"]
    return None


def times(e, p):
    out = []
    for s in e.get("claims", {}).get(p, []):
        if s.get("rank") == "deprecated":
            continue
        dv = s["mainsnak"].get("datavalue")
        if dv and dv["type"] == "time":
            v = dv["value"]
            out.append({"time": v["time"], "precision": v["precision"]})
    return out


def strings(e, p):
    out = []
    for s in e.get("claims", {}).get(p, []):
        dv = s["mainsnak"].get("datavalue")
        if not dv:
            continue
        v = dv["value"]
        if isinstance(v, dict) and "text" in v:
            out.append(v["text"])
        elif isinstance(v, str):
            out.append(v)
    return out
