"""Extract Göyçə ashiq data from az.wikipedia + Wikidata into the portal's seed shape.

Input: raw/*.wiki, html/*.html (meta.json), wd/*.json, wdref/*.json.
Output: out/*.json + out/REPORT.md. Every record is a research draft:
sourceStatus=checking, workflow=draft, editorial review required.
"""
import json, os, re, unicodedata
from collections import Counter, defaultdict
from wdlib import ent, ids, label, times, strings

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
os.makedirs(OUT, exist_ok=True)

meta = json.load(open(os.path.join(HERE, "meta.json"), encoding="utf-8"))
titles = json.load(open(os.path.join(HERE, "titles.json"), encoding="utf-8"))

# --- helpers -----------------------------------------------------------------
AZ_FOLD = str.maketrans({"ə": "e", "Ə": "e", "ı": "i", "I": "i", "İ": "i", "ö": "o", "Ö": "o",
                         "ü": "u", "Ü": "u", "ş": "s", "Ş": "s", "ç": "c", "Ç": "c", "ğ": "g", "Ğ": "g"})


def slugify(s):
    s = unicodedata.normalize("NFC", s).translate(AZ_FOLD).lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def roman(n):
    vals = [(10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]
    out = ""
    for v, r in vals:
        while n >= v:
            out += r
            n -= v
    return out


def century(y):
    return (y - 1) // 100 + 1 if y else None


def period(by, dy):
    cs = [c for c in (century(by), century(dy)) if c]
    if not cs:
        return None
    a, b = min(cs), max(cs)
    return f"{roman(a)} əsr" if a == b else f"{roman(a)}–{roman(b)} əsr"


def wd_year(ts):
    if not ts:
        return None, None
    t = ts[0]
    m = re.match(r"([+-])(\d+)-(\d\d)-(\d\d)", t["time"])
    y = int(m.group(2)) * (-1 if m.group(1) == "-" else 1)
    p = t["precision"]
    if p >= 11:
        return y, f"{m.group(2).lstrip('0')}-{m.group(3)}-{m.group(4)}"
    if p == 10:
        return y, f"{m.group(2).lstrip('0')}-{m.group(3)}"
    if p == 9:
        return y, str(y)
    return None, None  # decade/century precision: too vague for a year


def strip_refs(t):
    t = re.sub(r"<ref[^>/]*/>", "", t)
    t = re.sub(r"<ref[^>]*>.*?</ref>", "", t, flags=re.S)
    return t


def strip_templates(t):
    prev = None
    while prev != t:
        prev = t
        t = re.sub(r"\{\{[^{}]*\}\}", "", t)
    return t


def plain(t):
    t = strip_templates(strip_refs(t))
    t = re.sub(r"\[\[(?:Fayl|File|Şəkil|Image):[^\]]*\]\]", "", t)
    t = re.sub(r"\[\[([^|\]]+)\|([^\]]+)\]\]", r"\2", t)
    t = re.sub(r"\[\[([^\]]+)\]\]", r"\1", t)
    t = re.sub(r"\[https?://\S+ ([^\]]+)\]", r"\1", t)
    t = re.sub(r"'''?", "", t)
    t = re.sub(r"<[^>]+>", "", t)
    return t


def infobox(w):
    m = re.search(r"\{\{\s*(Yazıçı|Şair|Şəxs|Musiqiçi|Aşıq|Infobox[^|\n]*)\s*\n?(.*?)\n\s*\}\}", w, re.S)
    if not m:
        return None, {}
    kv = {}
    for line in re.split(r"\n\s*\|", "\n" + m.group(2)):
        if "=" in line:
            k, v = line.split("=", 1)
            v = plain(v).strip().strip("|").strip()
            if v:
                kv[k.strip().lstrip("|").strip()] = v
    return m.group(1), kv


def sections(w):
    parts = re.split(r"^==\s*([^=].*?)\s*==\s*$", w, flags=re.M)
    lead = parts[0]
    secs = {parts[i].strip(): parts[i + 1] for i in range(1, len(parts) - 1, 2)}
    return lead, secs


def sentences(t):
    t = re.sub(r"\s+", " ", t)
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-ZƏÖÜŞÇĞİ\"«])", t) if s.strip()]


GENRES = {
    "qosma": [r"qoşma"], "gerayli": [r"gəraylı"], "tecnis": [r"təcnis"],
    "ustadname": [r"ustadnamə"], "dodaqdeymez": [r"dodaqdəyməz"], "divani": [r"divani"],
    "dastan": [r"dastan"],
}
OTHER_FORMS = {
    "müxəmməs": r"müxəmməs", "bayatı": r"bayatı", "qıfılbənd": r"qıfılbənd", "deyişmə": r"deyiş(mə|ib|di|ər)",
    "müstəzad": r"müstəzad", "təxmis": r"təxmis", "zəncirləmə": r"zəncirləmə", "cığalı təcnis": r"cığalı təcnis",
    "qəzəl": r"qəzəl", "mürəbbe": r"mürəbbe", "vücudnamə": r"vücudnamə", "şikəstə": r"şikəstə", "qəsidə": r"qəsidə",
}
KIN = {
    "qardaşı": "qardaş", "bacısı": "bacı", "oğlu": "oğul", "qızı": "qız", "atası": "ata", "anası": "ana",
    "əmisi": "əmi", "dayısı": "dayı", "nəvəsi": "nəvə", "babası": "baba", "əmisi oğlu": "əmioğlu",
    "qardaşı oğlu": "qardaşoğlu", "bacısı oğlu": "bacıoğlu",
}

# --- aliases between article titles ------------------------------------------
title_set = set(titles)
redirect_like = {}
for t in titles:
    base = re.sub(r"^(Aşıq|Ağ Aşıq|Şair|Çoban)\s+", "", t)
    redirect_like[t] = t
    redirect_like[base] = t


def link_target(raw):
    tgt = raw.split("|")[0].strip().replace("_", " ")
    tgt = tgt[0].upper() + tgt[1:] if tgt else tgt
    return tgt if tgt in title_set else None


# --- places ------------------------------------------------------------------
places_wd = json.load(open(os.path.join(HERE, "places.json"), encoding="utf-8"))
RAYON_QIDS = {}  # parent QIDs that are Göyçə-region rayons


def goyce_rayon(q):
    """Return (rayon_label, rayon_qid) when the place lies in historical Göyçə."""
    p = places_wd.get(q)
    if not p:
        return None
    names = [n for _, n in p["in"]]
    for qid, n in p["in"]:
        if n in ("Basarkeçər rayonu", "Krasnoselsk rayonu", "Kəvər rayonu", "Kamo rayonu", "Martuni rayonu",
                 "Sevan rayonu", "Çəmbərək rayonu", "Qızılkənd rayonu"):
            return n, qid
    if "Yeni Bəyazid qəzası" in names or "Geğarkunik mərzi" in names:
        return ("Göyçə (rayon dəqiqləşdiriləcək)", None)
    return None


place_rows = {"place-goyce": {"id": "place-goyce", "slug": "goyce", "name": "Göyçə", "level": "mahal",
                              "isSample": False, "sourceStatus": "checking", "rights": "open"}}


def ensure_place(q):
    p = places_wd.get(q)
    if not p:
        return None
    gr = goyce_rayon(q)
    if not gr:
        return None
    rname, rq = gr
    rid = None
    if rq:
        rid = "place-" + slugify(rname.replace(" rayonu", ""))
        if rid not in place_rows:
            place_rows[rid] = {"id": rid, "slug": slugify(rname.replace(" rayonu", "")), "name": rname,
                               "level": "rayon", "parentId": "place-goyce", "isSample": False,
                               "sourceStatus": "checking", "rights": "open",
                               "_research": {"wikidata": rq}}
    kid = "place-" + slugify(p["label"])
    if kid not in place_rows:
        labels = p.get("labels", {})
        modern = labels.get("en") or labels.get("hy")
        place_rows[kid] = {"id": kid, "slug": slugify(p["label"]), "name": p["label"], "level": "kend",
                           "parentId": rid or "place-goyce", "historicalName": p["label"],
                           "modernName": modern if modern and modern != p["label"] else None,
                           "isSample": False, "sourceStatus": "checking", "rights": "open",
                           "_research": {"wikidata": q, "coord": p.get("coord"), "labels": labels}}
    return kid


# --- bibliography ------------------------------------------------------------
pubs = {}


def parse_cite(body):
    kv = {}
    for part in body.split("|")[1:]:
        if "=" in part:
            k, v = part.split("=", 1)
            kv[k.strip().lower()] = plain(v).strip()
    return kv


def harvest_refs(w, ashiq_id):
    found = []
    for ref in re.findall(r"<ref[^>/]*>(.*?)</ref>", w, flags=re.S):
        m = re.search(r"\{\{\s*[Cc]ite\s+(book|journal|news|newspaper|web)(.*?)\}\}", ref, re.S)
        if m:
            kv = parse_cite("x" + m.group(2))
            title = kv.get("title") or kv.get("başlıq")
            if not title:
                continue
            author = " ".join(x for x in [kv.get("last") or kv.get("last1") or "", kv.get("first") or kv.get("first1") or ""] if x).strip() or kv.get("author") or kv.get("müəllif")
            kind = {"book": "kitab", "journal": "meqale", "news": "meqale", "newspaper": "meqale", "web": "veb"}[m.group(1)]
            rec = {"title": title, "author": author or None, "year": (re.findall(r"\d{4}", kv.get("year", "") + " " + kv.get("date", "")) or [None])[0],
                   "publisher": kv.get("publisher"), "place": kv.get("location"), "url": kv.get("url") or kv.get("archiveurl"),
                   "pages": kv.get("page") or kv.get("pages"), "citeKind": kind,
                   "newspaper": kv.get("newspaper") or kv.get("journal") or kv.get("work")}
        else:
            txt = plain(ref).strip()
            if len(txt) < 15:
                continue
            url = re.search(r"https?://\S+", ref)
            rec = {"title": txt[:300], "author": None, "year": (re.findall(r"\b(1[89]\d\d|20\d\d)\b", txt) or [None])[0],
                   "publisher": None, "place": None, "url": url.group(0).rstrip("]") if url else None, "pages": None,
                   "citeKind": "plain", "newspaper": None}
        key = slugify((rec["author"] or "") + " " + rec["title"])[:120]
        if key not in pubs:
            pubs[key] = dict(rec, id="src-" + key[:60], about=[])
        if ashiq_id not in pubs[key]["about"]:
            pubs[key]["about"].append(ashiq_id)
        found.append(pubs[key]["id"])
    return sorted(set(found))


# --- main pass ---------------------------------------------------------------
ashiqs, relations, report_rows = [], [], []
by_title = {}

for t in titles:
    w = open(os.path.join(HERE, "raw", f"{t}.wiki"), encoding="utf-8").read()
    m = meta[t]
    e = ent(m["qid"], download=False)
    aid = "ashiq-" + slugify(re.sub(r"^(Aşıq|Ağ Aşıq)\s+", "", t))
    by_title[t] = aid
    box_type, box = infobox(w)
    lead, secs = sections(w)
    body = plain(w)
    by, bdate = wd_year(times(e, "P569"))
    dy, ddate = wd_year(times(e, "P570"))
    # text fallback for years
    if not by:
        mm = re.search(r"(\d{4})[-–]?c[iıuü] il[a-zəı]* .*?anadan olmuş", body)
        by = int(mm.group(1)) if mm else None
    if not dy:
        mm = re.search(r"(\d{4})[-–]?c[iıuü] il[a-zəı]* .*?vəfat etmiş", body)
        dy = int(mm.group(1)) if mm else None
    birth_q = (ids(e, "P19") or [None])[0]
    death_q = (ids(e, "P20") or [None])[0]
    burial_q = (ids(e, "P119") or [None])[0]
    place_id = ensure_place(birth_q) if birth_q else None
    # text fallback: "[[X]] kəndində anadan olmuş"
    birth_text = None
    mm = re.search(r"([A-ZƏÖÜŞÇĞİ][\wəöüşçğı]+(?: [A-ZƏÖÜŞÇĞİ][\wəöüşçğı]+)?) kəndində anadan olmuş", plain(lead + "\n".join(secs.values())))
    if mm:
        birth_text = mm.group(1)

    alt = []
    for k in ("doğum adı", "orijinal adı", "digər adları", "təxəllüsü", "əsl adı"):
        if box.get(k):
            alt += [x.strip() for x in re.split(r"[,;]| və ", box[k]) if x.strip()]
    alt += strings(e, "P742") + strings(e, "P1559") + strings(e, "P1477")
    lead_plain = plain(lead)
    alt += [x for x in re.findall(r"və ya ([A-ZƏÖÜŞÇĞİ][^()—,;]+?)\s*(?:\(|—|,)", lead_plain)]
    alt = [a.strip() for a in alt if a.strip() and a.strip() != t]
    alt = list(dict.fromkeys(alt))

    low = body.lower()
    genres = [g for g, pats in GENRES.items() if any(re.search(p, low) for p in pats)]
    other_forms = [n for n, p in OTHER_FORMS.items() if re.search(p, low)]

    dastans = sorted(set(x.strip() for x in re.findall(r"[\"«“]([^\"»”]{3,60})[\"»”]\s+dastan", body)))

    # role heuristic
    lead_low = lead_plain.lower()
    has_students = bool(re.search(r"şagird|şəyird", low))
    if re.search(r"ustad aşıq|ustad şair|ustad sənətkar", lead_low) or (has_students and re.search(r"ustad", lead_low)):
        role, role_basis = "ustad", "lead: 'ustad'"
    elif re.search(r"el şairi|şair", lead_low) and not re.search(r"aşıq", lead_low):
        role, role_basis = "senetkar", "lead: şair/el şairi"
    elif re.search(r"ifaçı|saz çal|oxuyan", lead_low):
        role, role_basis = "ifaci", "lead: ifaçı"
    else:
        role, role_basis = "senetkar", "default"

    occupations = [label(ent(q, download=False)) for q in ids(e, "P106")]
    instruments = [label(ent(q, download=False)) for q in ids(e, "P1303")]
    awards = [label(ent(q, download=False)) for q in ids(e, "P166")]
    awards = [a for a in awards if a]

    image = box.get("şəkil") or (strings(e, "P18") or [None])[0]

    src_ids = harvest_refs(w, aid)
    wiki_src = f"src-wiki-{slugify(t)}"
    pubs[f"wiki-{slugify(t)}"] = {"id": wiki_src, "title": f"Vikipediya: {t}", "author": "Vikipediya töhfəçiləri",
                                  "year": None, "publisher": "Vikipediya (az)", "place": None,
                                  "url": f"https://az.wikipedia.org/w/index.php?title={t.replace(' ', '_')}&oldid={m['revid']}",
                                  "pages": None, "citeKind": "vikipediya", "newspaper": None,
                                  "license": "CC BY-SA 4.0", "about": [aid]}

    # relations from Wikidata (authoritative-ish) and text (candidates)
    for p, kind in (("P1066", "student_of"), ("P802", "teacher_of"), ("P22", "kin:ata"), ("P25", "kin:ana"),
                    ("P40", "kin:övlad"), ("P3373", "kin:qardaş/bacı"), ("P1038", "kin:qohum")):
        for q in ids(e, p):
            relations.append({"from": aid, "kind": kind, "toLabel": label(ent(q, download=False)), "toWikidata": q,
                              "basis": f"wikidata {p}", "confidence": "medium"})

    text_all = strip_templates(strip_refs("\n".join(secs.values()) + "\n" + lead))
    for sent in sentences(text_all):
        links = [link_target(x) for x in re.findall(r"\[\[([^\]]+)\]\]", sent)]
        links = [x for x in links if x and x != t]
        if not links:
            continue
        s_low = plain(sent).lower()
        kinds = []
        if re.search(r"şagird|şəyird|yetirmə", s_low):
            kinds.append("shagird/ustad")
        if re.search(r"ustad[ıi]|ustadı|yanında .*?öyrən|dərs al|saz çalmağı .*?öyrən", s_low):
            kinds.append("ustad/shagird")
        if re.search(r"deyiş", s_low):
            kinds.append("deyishme")
        for k, v in KIN.items():
            if re.search(rf"\b{k}\b", s_low):
                kinds.append("kin:" + v)
        if re.search(r"cavab|nəzirə|bənzətmə", s_low):
            kinds.append("cavab/nəzirə")
        if not kinds:
            kinds = ["mention"]
        for l in links:
            for k in dict.fromkeys(kinds):
                relations.append({"from": aid, "kind": k, "toTitle": l, "basis": "text",
                                  "confidence": "low" if k == "mention" else "needs-review",
                                  "evidence": plain(sent)[:220]})

    rec = {
        "id": aid, "slug": slugify(re.sub(r"^(Aşıq|Ağ Aşıq)\s+", "", t)) if not t.startswith("Aşıq") else slugify(t.replace("Aşıq ", "", 1)),
        "displayName": t, "altNames": alt, "role": role,
        "period": period(by, dy), "placeId": place_id, "genres": genres,
        "birthYear": by, "deathYear": dy, "bio": None, "portrait": None,
        "sourceStatus": "checking", "rights": "open", "isSample": False, "workflow": "draft",
        "sourceIds": [wiki_src] + src_ids,
        "_research": {
            "wikipedia": f"https://az.wikipedia.org/wiki/{t.replace(' ', '_')}", "revid": m["revid"], "wikidata": m["qid"],
            "birthDate": bdate, "deathDate": ddate,
            "birthPlace": label(ent(birth_q, download=False)) if birth_q else birth_text,
            "birthPlaceWikidata": birth_q,
            "deathPlace": label(ent(death_q, download=False)) if death_q else None, "deathPlaceWikidata": death_q,
            "burialPlace": label(ent(burial_q, download=False)) if burial_q else None,
            "roleBasis": role_basis, "otherForms": other_forms, "dastans": dastans,
            "occupations": [o for o in occupations if o], "instruments": [i for i in instruments if i], "awards": awards,
            "imageFile": image, "imageRights": "unknown — Commons/local lisenziyası yoxlanmalı",
            "infobox": box, "wikiCategories": m["cats"],
            "articleBytes": len(w), "maintenanceTags": re.findall(r"\{\{(mənbə azlığı|tərəfli|vikiləşdirmək|Mənbəsiz|stub|qaralama)[^}]*\}\}", w, flags=re.I),
        },
    }
    ashiqs.append(rec)

# resolve text relations to ids and dedupe
for r in relations:
    if "toTitle" in r:
        r["to"] = by_title.get(r["toTitle"])
seen, rel_out = set(), []
for r in relations:
    k = (r["from"], r["kind"], r.get("to") or r.get("toWikidata"))
    if k in seen:
        continue
    seen.add(k)
    rel_out.append(r)

# finalize slugs unique
cnt = Counter(a["slug"] for a in ashiqs)
for a in ashiqs:
    if cnt[a["slug"]] > 1:
        a["slug"] = slugify(a["displayName"])

def dump(name, obj):
    json.dump(obj, open(os.path.join(OUT, name), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

dump("ashiqs.json", sorted(ashiqs, key=lambda a: a["slug"]))
dump("places.json", list(place_rows.values()))
dump("sources.json", sorted(pubs.values(), key=lambda p: p["id"]))
dump("relations.json", rel_out)
print(len(ashiqs), "ashiqs;", len(place_rows), "places;", len(pubs), "sources;", len(rel_out), "relations")
