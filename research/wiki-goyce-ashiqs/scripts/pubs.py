"""Turn harvested references + 'Ədəbiyyat' lists into publication candidates (pub_type taxonomy)."""
import json, os, re
import extract  # noqa: re-runs the extraction pass
from extract import plain, slugify

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
titles = json.load(open(os.path.join(HERE, "titles.json"), encoding="utf-8"))
ashiqs = {a["displayName"]: a["id"] for a in json.load(open(os.path.join(OUT, "ashiqs.json"), encoding="utf-8"))}
sources = json.load(open(os.path.join(OUT, "sources.json"), encoding="utf-8"))

entries = []  # (text, about_id, origin)
for s in sources:
    if s["citeKind"] == "vikipediya":
        continue
    for a in s["about"]:
        if s["citeKind"] == "plain":
            entries.append((s["title"], a, "ref", s.get("url")))
        else:
            txt = "; ".join(x for x in [s.get("author"), f'"{s["title"]}"', s.get("newspaper"), s.get("publisher"), s.get("place"), s.get("year")] if x)
            entries.append((txt, a, "cite-" + s["citeKind"], s.get("url")))

for t in titles:
    w = open(os.path.join(HERE, "raw", f"{t}.wiki"), encoding="utf-8").read()
    m = re.search(r"==\s*(Ədəbiyyat|Haqqında yazılan[^=]*|Kitabları|Əsərləri|Mənbə[^=]*)\s*==(.*?)(\n==[^=]|\Z)", w, re.S)
    if not m:
        continue
    for line in m.group(2).splitlines():
        if line.strip().startswith(("*", "#")):
            txt = plain(line.strip("*# ")).strip()
            if len(txt) > 12:
                entries.append((txt, ashiqs[t], "list:" + m.group(1).strip(), None))

ARTICLE = re.compile(r"//|qəzet|jurnal|Mədəniyyət\.-|Xalq cəbhəsi|Respublika\.-|Azad Azərbaycan|Ozan dünyası|Palitra|Türküstan|Литературная", re.I)
DISS = re.compile(r"dissertasiya|avtoreferat", re.I)
MONO = re.compile(r"monoqrafiya", re.I)
WEB = re.compile(r"https?://|sayt|youtube|veb", re.I)


def classify(txt, origin):
    if DISS.search(txt):
        return "dissertasiya"
    if MONO.search(txt):
        return "monoqrafiya"
    if ARTICLE.search(txt):
        return "meqale"
    if origin in ("cite-veb",) or (WEB.search(txt) and not re.search(r"Bakı|nəşriyyat|Nurlan|Elm|Azərnəşr|Yazıçı", txt)):
        return "veb"
    if re.search(r"Bakı|Nurlan|Elm və təhsil|Azərnəşr|Yazıçı|Maarif|Təbib|Savad|nəşriyyat|kitab", txt, re.I):
        return "kitab"
    return "biblioqrafik-qeyd"


PUBLISHERS = {"Nurlan", "Savad", "Azərnəşr", "Elm və təhsil", "Yazıçı", "Maarif", "Təbib", "E.L.", "AKE NPM", "Elm"}
JOURNALS = ["Ozan dünyası", "Musiqi dünyası", "Folklor və Etnoqrafiya", "Mədəniyyət", "Xalq cəbhəsi", "Respublika",
            "Azad Azərbaycan", "Palitra", "Türküstan", "Bütöv Azərbaycan", "Azərbaycan gəncləri", "Yada düşdü", "Diplomat", "Литературная газета"]


def parse(txt):
    author = None
    m = re.match(r"^\.?\s*([A-ZƏÖÜŞÇĞİ][\wəöüşçğı]+(?:,? [A-ZƏÖÜŞÇĞİ][\wəöüşçğı.]*)?(?:,? [A-ZƏÖÜŞÇĞİ][\wəöüşçğı]+)?)[.,]\s", txt)
    if m and len(m.group(1)) < 40 and not re.match(r"Aşıq|Göyçə|Azərbaycan|Bakı|Bu|Klassik", m.group(1)):
        author = m.group(1).strip(" .,")
    quoted = [q.strip() for q in re.findall(r"[\"«“]([^\"»”]{3,160})[\"»”]", txt)]
    good = [q for q in quoted if q not in PUBLISHERS and not any(j.lower() == q.lower() or q.lower().startswith(j.lower()) for j in JOURNALS)]
    journal = next((j for j in JOURNALS if j.lower() in txt.lower()), None)
    if good:
        title = good[0]
    elif author:
        title = re.sub(r"^.*?[.,]\s", "", txt, count=1).split(". Bakı")[0].split(" Bakı")[0][:160]
    else:
        title = txt.split(". Bakı")[0][:160]
    year = (re.findall(r"\b(1[89]\d\d|20[0-2]\d)\b", txt) or [None])[-1]
    pages = re.search(r"səh\.?\s*([\d–\-, ]+)", txt)
    return author, title.strip(" .,:;"), year, pages.group(1).strip() if pages else None, journal


pubs = {}
for txt, about, origin, url in entries:
    kind = classify(txt, origin)
    author, title, year, pages, journal = parse(txt)
    if kind == "veb" and (url or "").lower().endswith(".pdf"):
        kind = "kitab"
    key = slugify(f"{author or ''} {title}")[:90]
    if not key:
        continue
    p = pubs.setdefault(key, {"id": "pub-wiki-" + key[:60], "title": title, "author": author, "year": int(year) if year else None,
                              "pubType": kind, "rights": "biblio_only", "sourceStatus": "checking", "isSample": False,
                              "workflow": "draft", "url": url, "journal": journal if kind == "meqale" else None, "about": [], "_research": {"citations": []}})
    if about not in p["about"]:
        p["about"].append(about)
    p["_research"]["citations"].append({"text": txt[:300], "origin": origin, "pages": pages})

out = sorted(pubs.values(), key=lambda p: (-len(p["about"]), p["pubType"], p["title"]))
json.dump(out, open(os.path.join(OUT, "publications.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
from collections import Counter
print(len(out), Counter(p["pubType"] for p in out))
for p in out[:25]:
    print(len(p["about"]), p["pubType"], "|", p["author"], "|", p["title"][:80], "|", p["year"])
