"""Parse library bibliographies (Respublika Gənclər Kitabxanası, 'Aşıq Ələsgər-200' DB) into publication records."""
import json, os, re, sys
from textlib import slugify

HERE = os.path.dirname(os.path.abspath(__file__))
SRC_BASE = "https://ryl.az/melumat-bazalari/ashiq_elesger_el_melumat_bazasi/pdf/"
FILES = {
    "haqqinda_kitablar": ("about", "kitab"),
    "haqqinda_metbuatda": ("about", "meqale"),
    "haqqinda_metbuatda_ru": ("about", "meqale"),
    "referatlar": ("about", "dissertasiya"),
    "avtoreferat_ru": ("about", "dissertasiya"),
    "eserleri_kitablar": ("works", "kitab"),
    "eserleri_metbuat": ("works", "meqale"),
    "xarici_dillerde": ("works", "kitab"),
    "musiqi_eserleri": ("music", "notation"),
    "not_ru": ("music", "notation"),
    "elektron_resurs": ("media", "elektron"),
    "filmoqrafiya": ("media", "film"),
    "xatire": ("memory", "diger"),
}
HEADER = re.compile(r"^\s*(Aşıq Ələsgər-200|\d{4}|Yanvar|Fevral|Mart|Aprel|May|İyun|İyul|Avqust|Sentyabr|Oktyabr|Noyabr|Dekabr|"
                    r"Dövri mətbuatda|Dissertasiya və avtoreferatlar|Kitablar|.{0,3})\s*$")


def paragraphs(txt):
    paras, cur, year = [], [], None
    for raw in txt.splitlines():
        line = raw.rstrip()
        if not line.strip():
            continue
        m = re.match(r"^\s*(\d{4})\s*$", line)
        if m:
            year = int(m.group(1))
            if cur:
                paras.append((year_prev, " ".join(cur))); cur = []
            continue
        if HEADER.match(line):
            continue
        indent = len(line) - len(line.lstrip())
        if indent >= 4 and cur:
            paras.append((year_prev, " ".join(cur))); cur = []
        if not cur:
            year_prev = year
        cur.append(line.strip())
    if cur:
        paras.append((year_prev, " ".join(cur)))
    return paras


def is_entry(p):
    return bool(re.search(r"\[Mətn\]|\[Текст\]|\[Ноты\]|\[Not\]|dis\.|дис|//|‒ Bakı|- Bakı|Bakı:|Баку|\.- \d{4}|\.‒ \d{4}", p))


def parse_entry(p, kind, section):
    p = re.sub(r"\s+", " ", p).replace("‒", "-").replace("–", "-")
    rec = {"raw": p[:600]}
    author = None
    m = re.match(r"^([A-ZƏÖÜŞÇĞİА-ЯЁ][\wəöüşçğıа-яё'-]+,\s*[A-ZƏÖÜŞÇĞİА-ЯЁ][\wəöüşçğıа-яё.' -]{0,40}?)\.\s", p)
    if m and len(m.group(1)) < 60:
        author = m.group(1)
        rest = p[m.end():]
    else:
        rest = p
    title = re.split(r"\s*\[(?:Mətn|Текст|Not|Ноты|Elektron resurs)\]|\s/\s?[A-ZƏÖÜŞÇĞİА-Я]|\s//", rest)[0].strip(" .:")
    rec["author"] = author
    rec["title"] = title[:300]
    j = re.search(r"//\s*([^.]+?)\.?-\s*(\d{4})\.?-?\s*([^.]*?)\.?-\s*(?:S|С)\.\s*([\d\-;, ]+)", p)
    if j:
        rec["journal"], rec["year"], rec["issueDate"], rec["pages"] = j.group(1).strip(), int(j.group(2)), j.group(3).strip(), j.group(4).strip(" ;,")
    pub = re.search(r"(Bakı|Баку|Naxçıvan|Gəncə|Lənkəran|Ankara|İstanbul|Москва|Təbriz|Tbilisi|Ərzurum)\s*[:,]\s*([^,]{0,60}?),?\s*(\d{4})", p)
    if pub:
        rec["place"], rec["publisher"] = pub.group(1), pub.group(2).strip(" [].") or None
        rec.setdefault("year", int(pub.group(3)))
    if "year" not in rec:
        ys = re.findall(r"\b(1[89]\d\d|20[0-2]\d)\b", p)
        rec["year"] = int(ys[0]) if ys else None
    pg = re.search(r"(\d+)\s*(?:,\s*\[\d+\])?\s*s\.", p)
    if pg and "pages" not in rec:
        rec["extent"] = pg.group(1) + " s."
    isbn = re.search(r"ISBN\s*([\d\-X]+)", p)
    if isbn:
        rec["isbn"] = isbn.group(1)
    # type
    t = kind
    if kind == "dissertasiya":
        t = "dissertasiya"
        rec["isAutoreferat"] = bool(re.search(r"avtoreferat|автореферат", p, re.I))
        rec["specialty"] = (re.search(r"(\d{4}\.\d{2}|\d{2}\.\d{2}\.\d{2})", p) or [None, None])[1] if re.search(r"(\d{4}\.\d{2}|\d{2}\.\d{2}\.\d{2})", p) else None
        inst = re.search(r"/\s*[^;]+;\s*([^.]*?(?:İn-tu|Un-ti|Akademiya|İnstitut|ин-т|ун-т)[^.]*)", p)
        rec["institution"] = inst.group(1).strip() if inst else None
        part = re.search(r"Aşıq Ələsgər haqqında:\s*\[([^\]]+)\]", p)
        rec["mentionPages"] = part.group(1) if part else None
    elif kind == "kitab" and re.search(r"monoqrafiya|монография", p, re.I):
        t = "monoqrafiya"
    elif kind in ("kitab", "meqale") and re.search(r"konfrans|simpozium|конференц|məruzə", p, re.I):
        t = "konfrans-materiali"
    elif "//" in p and kind == "kitab":
        t = "meqale"
    rec["pubType"] = t
    rec["section"] = section
    return rec


out = []
for fname, (rel, kind) in FILES.items():
    path = os.path.join(HERE, "ryl", fname + ".txt")
    txt = open(path, encoding="utf-8").read()
    entries = []
    for year, p in paragraphs(txt):
        if is_entry(p):
            r = parse_entry(p, kind, fname)
            if r["title"] and len(r["title"]) > 2:
                r["yearHeader"] = year
                r["relation"] = rel
                r["source"] = SRC_BASE + fname + ".pdf"
                entries.append(r)
    out += entries
    print(f"{fname}: {len(entries)}")

for r in out:
    key = slugify(f"{r.get('author') or ''} {r['title']} {r.get('year') or ''}")[:80]
    r["id"] = "pub-ryl-" + key
seen, dedup = set(), []
for r in out:
    if r["id"] in seen:
        continue
    seen.add(r["id"]); dedup.append(r)
json.dump(dedup, open(os.path.join(HERE, "out", "biblio-elesger.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
from collections import Counter
print(len(dedup), Counter(r["pubType"] for r in dedup))
