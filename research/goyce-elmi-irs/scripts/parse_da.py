"""dede-alesker.com (Ələsgər ocağı site): publication list + poem index (titles only, no texts)."""
import glob, html, json, os, re
from textlib import slugify

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "https://dede-alesker.com/"


def clean(s):
    s = re.sub(r"<script.*?</script>|<style.*?</style>", "", s, flags=re.S)
    s = re.sub(r"<br\s*/?>|</p>|</li>|</div>|</h\d>|</td>|</tr>", "\n", s)
    t = html.unescape(re.sub(r"<[^>]+>", " ", s))
    t = re.sub(r"[ \t\xa0]+", " ", t)
    lines = [l.strip() for l in t.split("\n")]
    out = []
    for l in lines:
        if not l or l.startswith(("@media", "#section-id", "width:", "height:", "}")) or "sppb" in l:
            continue
        out.append(l)
    # cut site chrome
    txt = "\n".join(out)
    cut = txt.find("© 20")
    return txt[:cut] if cut > 0 else txt


SECTION = {
    "monographs": ("monoqrafiya", "about"), "dissertations": ("dissertasiya", "about"),
    "science-articles": ("meqale", "about"), "bibliography-books": ("kitab", "works"),
    "books-about-him": ("kitab", "about"), "books": ("kitab", "works"), "publishe-works": ("meqale", "works"),
    "musical-works": ("notation", "music"), "articles": ("meqale", "about"), "local-press": ("meqale", "about"),
    "foreign-press": ("meqale", "about"), "tv-shows": ("media", "media"), "radio-broadcasts": ("media", "media"),
    "poems": ("meqale", "dedication"), "anniversaries": ("tedbir", "event"), "conferences": ("konfrans-materiali", "event"),
    "conference-speeches": ("konfrans-materiali", "event"), "streets": ("xatire", "memory"), "statues": ("xatire", "memory"),
    "organizations": ("xatire", "memory"), "pictures-paitnings": ("xatire", "memory"),
}
PUBLINE = re.compile(r"(Bakı|Baku|Баку|Naxçıvan|Gəncə|Ankara|İstanbul|Istanbul|Təbriz|Tbilisi|Москва|Ərzurum|Konya)[^\n]{0,80}?\b(1[89]\d\d|20[0-2]\d)\b")

pubs, poems, people = {}, [], {}
for f in sorted(glob.glob(os.path.join(HERE, "web", "da", "*.html"))):
    name = os.path.basename(f)[:-5]
    url = BASE + name.replace("soc_", "en/alesger-society/").replace("_", "/") if name.startswith(("en_", "soc_")) else None
    if name.startswith("en_"):
        url = BASE + name.replace("_", "/")
    s = open(f, encoding="utf-8", errors="ignore").read()
    if "şeirləri" in name:
        genre = name.split("şeirləri_")[-1].split("_")[-1]
        for h, t in re.findall(r'<a[^>]+href="(/en/şeirləri/[^"]+/[^"/]+)"[^>]*>(.*?)</a>', s, re.S):
            title = html.unescape(re.sub(r"<[^>]+>", "", t)).strip()
            if title and h.count("/") >= 4:
                poems.append({"title": title, "genreSlug": genre, "url": BASE.rstrip("/") + h, "author": "Aşıq Ələsgər"})
        continue
    txt = clean(s)
    key = name.split("_")[-1]
    kind, rel = SECTION.get(key, ("kitab", "society" if name.startswith("soc_") else "other"))
    about = None
    if name.startswith("soc_"):
        about = name[4:]
        rel = "society"
    seen_local = set()
    for line in txt.split("\n"):
        line = re.sub(r"\s*\.pdf.*$", "", line).strip()
        line = re.sub(r"^Faylın adı:\s*", "", line)
        if len(line) < 20 or len(line) > 700 or not PUBLINE.search(line):
            continue
        k = slugify(line)[:110]
        if k in seen_local:
            continue
        seen_local.add(k)
        m = re.match(r"^\s*(?:(\d{4})\s*)?([^.“\"«]{3,80}?)\.\s*[“\"«]?(.+?)[”\"»]?\.\s*(.*)$", line)
        author = title = rest = None
        if m:
            author, title, rest = m.group(2).strip(), m.group(3).strip(), m.group(4)
            if re.search(r"Bakı|Azərnəşr|\[Mətn\]", author):
                author, title = None, line[:200]
        else:
            title = line[:200]
        y = PUBLINE.search(line)
        pg = re.search(r"(\d+)\s*səh", line)
        t = kind
        if re.search(r"dissertasiya|avtoreferat|diplom işi", line, re.I):
            t = "dissertasiya"
        elif re.search(r"monoqrafiya", line, re.I):
            t = "monoqrafiya"
        elif re.search(r"konfrans|simpozium|məruzə", line, re.I):
            t = "konfrans-materiali"
        rec = pubs.setdefault(k, {"id": "pub-da-" + k[:70], "title": (title or line)[:300], "author": author,
                                  "year": int(y.group(2)), "place": y.group(1), "extent": (pg.group(1) + " səh.") if pg else None,
                                  "pubType": t, "relation": rel, "aboutSociety": [], "raw": line[:500], "sources": []})
        if about and about not in rec["aboutSociety"]:
            rec["aboutSociety"].append(about)
        if url not in rec["sources"]:
            rec["sources"].append(url)

os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
json.dump(sorted(pubs.values(), key=lambda r: (r["pubType"], r["year"] or 0)), open(os.path.join(HERE, "out", "biblio-dede-alesker.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
json.dump(poems, open(os.path.join(HERE, "out", "poems-elesger-index.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
from collections import Counter
print(len(pubs), Counter(r["pubType"] for r in pubs.values()), "poems", len(poems), Counter(p["genreSlug"] for p in poems))
print(Counter(a for r in pubs.values() for a in r["aboutSociety"]))
