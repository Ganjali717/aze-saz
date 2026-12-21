"""Göyçə villages from az.wikipedia + Wikidata → portal Place records (draft)."""
import json, os, re, sys
from textlib import plain, strip_refs, strip_templates, slugify
from wdlib import ent, ids, label

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)
L = json.load(open(os.path.join(HERE, "lists.json"), encoding="utf-8"))
meta = json.load(open(os.path.join(HERE, "meta.json"), encoding="utf-8"))
ashiqs = json.load(open("/home/claude/wiki/out/ashiqs.json", encoding="utf-8"))
ash_by_wd = {a["_research"]["wikidata"]: a["id"] for a in ashiqs}
ash_by_title = {a["displayName"]: a["id"] for a in ashiqs}

# Soviet-era rayons the mahal was split into (Göyçə mahalı article) — key: words that identify them
RAYONS = {
    "basarkecer": ("Basarkeçər rayonu", "Vardenis", ["Basarkeçər", "Vardenis"]),
    "cemberek": ("Çəmbərək rayonu", "Chambarak", ["Çəmbərək", "Krasnoselsk", "Krasnoselo", "Chambarak"]),
    "kever": ("Kəvər rayonu", "Gavar", ["Kəvər", "Kamo", "Gavar", "Nor-Bayazet", "Nor Bayazet"]),
    "asagi-qaranliq": ("Aşağı Qaranlıq rayonu", "Martuni", ["Aşağı Qaranlıq", "Martuni", "Qaranlıq"]),
    "yelenovka": ("Yelenovka rayonu", "Sevan", ["Yelenovka", "Sevan"]),
}


def rayon_of(box, text, wd_parents):
    hay = " ".join([box.get("rayon", ""), box.get("bölgə", "")] + wd_parents)
    for k, (_, _, keys) in RAYONS.items():
        if any(x in hay for x in keys):
            return k, "infobox/Wikidata"
    for k, (_, _, keys) in RAYONS.items():
        if any(re.search(rf"\b{re.escape(x)}\b", text[:1500]) for x in keys):
            return k, "mətn"
    return None, None


def infobox(w):
    m = re.search(r"\{\{\s*Yaşayış məntəqəsi(.*?)\n\s*\}\}", w, re.S)
    kv = {}
    if m:
        for line in m.group(1).split("\n|"):
            if "=" in line:
                k, v = line.split("=", 1)
                v = plain(v).strip()
                if v:
                    kv[k.strip(" |")] = v
    return kv


def coord(e):
    c = e.get("claims", {}).get("P625") if e else None
    if not c or "datavalue" not in c[0]["mainsnak"]:
        return None
    v = c[0]["mainsnak"]["datavalue"]["value"]
    return {"lat": round(v["latitude"], 5), "lon": round(v["longitude"], 5)}


places = {}
for rk, (name, modern, _) in RAYONS.items():
    places["place-" + rk] = {"id": "place-" + rk, "slug": rk, "name": name, "level": "rayon", "parentId": "place-goyce",
                             "historicalName": name.replace(" rayonu", ""), "modernName": modern,
                             "isSample": False, "sourceStatus": "checking", "rights": "open", "workflow": "draft",
                             "_research": {"basis": "Göyçə mahalı (az.wikipedia): sovet dövründə 5 rayona bölünüb"}}

for t in L["villages"]:
    w = open(os.path.join(HERE, "raw", f"{t}.wiki"), encoding="utf-8").read()
    m = meta[t]
    e = ent(m["qid"], download=False)
    box = infobox(w)
    body = plain(w)
    lead = plain(re.split(r"^==", w, maxsplit=1, flags=re.M)[0])
    name = re.sub(r"\s*\(.*?\)$", "", t)
    # alternative names: bold words in lead
    bold = [plain(x).strip() for x in re.findall(r"'''(.+?)'''", re.split(r"^==", w, maxsplit=1, flags=re.M)[0])]
    hy = re.findall(r"\{\{dil-hy\|([^}|]+)", w)
    alts = [x for x in dict.fromkeys(bold + [x.strip() for x in re.findall(r"''([^'\n]{2,40})''", lead)]) if x and x != name]
    labels = {k: e["labels"][k]["value"] for k in ("az", "en", "ru", "hy") if e and k in e.get("labels", {})}
    parents = [label(ent(q)) or q for q in ids(e, "P131")] if e else []
    rk, rbasis = rayon_of(box, body, parents)
    # renaming facts: "X-ci ildə ... adlandırılmışdır" / "adı ... dəyişdirilib"
    renames = []
    for mm in re.finditer(r"(\d{4})[-–]?c[iıuü] il(?:dən|də)?[^.]{0,80}?(?:adı|adlandırıl|dəyişdiril)[^.]{0,120}", body):
        renames.append(mm.group(0).strip()[:200])
    pops = []
    for mm in re.finditer(r"(\d{4})[-–]?c[iıuü] il(?:də|in)[^.]{0,80}?(\d[\d\s.]{1,7})\s*(?:nəfər|azərbaycanlı|türk|ev|həyət|tüstü)", body):
        pops.append({"year": int(mm.group(1)), "text": mm.group(0).strip()[:160]})
    deport = sorted(set(re.findall(r"\b(1918|1948|1949|1950|1951|1952|1953|1988)\b[^.]{0,60}(?:deportasiya|köçürül|sürgün|qovul|çıxarıl)", body)))
    # notable people: links in 'Tanınmış' / 'Görkəmli' sections
    sec = re.search(r"==\s*(Tanınmış|Görkəmli|Məşhur)[^=]*==(.*?)(\n==[^=]|\Z)", w, re.S)
    notables = []
    if sec:
        for x in re.findall(r"\[\[([^\]|]+)(?:\|[^\]]+)?\]\]", sec.group(2)):
            notables.append({"title": x, "ashiqId": ash_by_title.get(x)})
        for line in sec.group(2).splitlines():
            if line.strip().startswith("*") and not re.search(r"\[\[", line):
                txt = plain(line.strip("* ")).strip()
                if txt:
                    notables.append({"title": txt[:120], "ashiqId": None})
    ash_born = [a["id"] for a in ashiqs if a["_research"].get("birthPlaceWikidata") == m["qid"]]
    pid = "place-" + slugify(name)
    if pid in places:
        pid = "place-" + slugify(t)
    places[pid] = {
        "id": pid, "slug": pid[6:], "name": name, "level": "kend",
        "parentId": ("place-" + rk) if rk else "place-goyce",
        "historicalName": name, "modernName": labels.get("en") if labels.get("en") and labels.get("en") != name else None,
        "altNames": alts, "isSample": False, "sourceStatus": "checking", "rights": "open", "workflow": "draft",
        "_research": {
            "wikipedia": f"https://az.wikipedia.org/wiki/{t.replace(' ', '_')}", "revid": m["revid"], "wikidata": m["qid"],
            "coord": coord(e), "labels": labels, "armenianName": hy[0].strip() if hy else labels.get("hy"),
            "rayonBasis": rbasis, "wikidataParents": parents, "infobox": box,
            "renamingEvidence": renames[:6], "populationEvidence": pops[:12], "deportationYears": deport,
            "notablePeople": notables[:40], "ashiqsBornHere": ash_born, "articleBytes": len(w),
        },
    }

json.dump(list(places.values()), open(os.path.join(OUT, "places-goyce.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
from collections import Counter
print(len(places), Counter(p.get("parentId") for p in places.values() if p["level"] == "kend"))
print("no coord", [p["name"] for p in places.values() if p["level"] == "kend" and not p["_research"]["coord"]])
print("no rayon", [p["name"] for p in places.values() if p["level"] == "kend" and p["parentId"] == "place-goyce"])
