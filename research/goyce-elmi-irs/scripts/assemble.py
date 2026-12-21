"""Assemble the Göyçə + Elmi irs research package in the portal's model."""
import json, os, re
from collections import Counter
from textlib import slugify

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pkg")
os.makedirs(OUT, exist_ok=True)
J = lambda p: json.load(open(os.path.join(HERE, p), encoding="utf-8"))
W = lambda n, o: json.dump(o, open(os.path.join(OUT, n), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
meta = J("meta.json")
meta2 = json.load(open("/home/claude/wiki/meta.json", encoding="utf-8"))
def WIKI(t):
    m = meta.get(t) or meta2.get(t)
    base = f"https://az.wikipedia.org/w/index.php?title={t.replace(' ', '_')}"
    return base + (f"&oldid={m['revid']}" if m else "")
ash = {a["id"]: a for a in json.load(open("/home/claude/wiki/out/ashiqs.json", encoding="utf-8"))}

# ---------------------------------------------------------------- 1. overview facts (own wording, each sourced)
S_MAHAL, S_GOL, S_PARK = WIKI("Göyçə mahalı"), WIKI("Göyçə gölü"), WIKI("Göyçə Milli Parkı")
WD_GOL = "https://www.wikidata.org/wiki/Q181932"
S_HAVA, S_DICT = WIKI("Aşıq havaları"), "https://ashygart.musigi-dunya.az/"
overview = {
    "id": "page-goyce-umumi", "slug": "goyce-haqqinda", "title": "Göyçə haqqında ümumi məlumat",
    "workflow": "draft", "sourceStatus": "checking", "rights": "open",
    "facts": [
        {"topic": "tərif", "text": "Göyçə — Göyçə gölü ətrafında yerləşən tarixi mahal (bu gün Ermənistanın Geğarkunik mərzi ərazisi).", "src": [S_MAHAL]},
        {"topic": "inzibati tarix", "text": "1747–1828-ci illərdə İrəvan xanlığının mahalı, sonra İrəvan quberniyasının (Yeni Bəyazid qəzası) tərkibində olub.", "src": [S_MAHAL]},
        {"topic": "inzibati tarix", "text": "Sovet rayonlaşdırmasında mahal beş rayona bölünüb: Çəmbərək, Basarkeçər, Aşağı Qaranlıq, Kəvər və Yelenovka.", "src": [S_MAHAL]},
        {"topic": "əhali", "text": "1988-ci ilə qədər azərbaycanlıların kompakt yaşadığı ərazilərdən biri olub; 1948–1953-cü illərdə və 1988-ci ildə əhali deportasiya olunub.", "src": [S_MAHAL]},
        {"topic": "təsərrüfat", "text": "Əhalinin əsas məşğuliyyəti: əkinçilik, maldarlıq, arıçılıq, bağçılıq, xalçaçılıq, balıqçılıq.", "src": [S_MAHAL]},
        {"topic": "coğrafiya", "text": "Mahalı cənubdan Ağlağan təpəsi, Dəlik, Çənlibel dağları və Səlimgədiyi, şimaldan Murğuz və Şahdağ silsiləsi əhatə edir.", "src": [S_MAHAL]},
        {"topic": "Göyçə gölü", "text": "Cənubi Qafqazın ən böyük şirin sulu gölü; dəniz səviyyəsindən təxminən 1900 m hündürlükdə.", "src": [S_GOL, WD_GOL]},
        {"topic": "Göyçə gölü", "text": "Sahəsi təxminən 1270 km² (Wikidata); az.Vikipediya 1400 km² göstərir — rəqəm redaksiya tərəfindən dəqiqləşdirilməlidir. Maksimal dərinlik 81–83 m, sahil xətti ~260 km.", "src": [S_GOL, WD_GOL], "flag": "rəqəmlər mənbələr arasında fərqlidir"},
        {"topic": "Göyçə gölü", "text": "Gölün əsas qida mənbəyi Arpaçaydır; göl alabalığı (forel) ilə tanınır.", "src": [S_GOL]},
        {"topic": "təbiət", "text": "Göyçə Milli Parkı 1978-ci ildə yaradılıb.", "src": [S_PARK, "https://www.wikidata.org/wiki/Q6378421"]},
        {"topic": "aşıq mühiti", "text": "Göyçə Azərbaycan aşıq sənətinin beşiklərindən biri sayılır; mahal Aşıq Alı, Aşıq Ələsgər, Aşıq Əsəd, Aşıq Qurban kimi ustadlar yetişdirib.", "src": [S_MAHAL]},
        {"topic": "aşıq mühiti", "text": "Ustad-şəyird xətti: Ağ Aşıq (Allahverdi) → Aşıq Alı → Aşıq Ələsgər → Nəcəf, Qurban, Əsəd, Talıb və s. (bax: research/wiki-goyce-ashiqs).", "src": [WIKI("Göyçə mahalı")], "internal": "relations.json"},
        {"topic": "folklor", "text": "\"Kitabi-Dədə Qorqud\"da rast gəlinən Göyçə gölü, Ağlağan dağı, Ayğır bulağı kimi toponimlər Göyçə ərazisi ilə əlaqələndirilir.", "src": [S_MAHAL]},
    ],
}

# Şopen kameral siyahısı (1829–1832) and villages destroyed in 1826–1829 wars — names from the Göyçə mahalı article
w = open(os.path.join(HERE, "raw", "Göyçə mahalı.wiki"), encoding="utf-8").read()
sec = re.search(r"== Göyçə mahalının kəndləri ==(.*?)== Tanınmış", w, re.S).group(1)
parts = sec.split("dağıdılmış kəndlərin siyahısı")
def names(block):
    block = re.sub(r"\[\[([^|\]]+\|)?([^\]]+)\]\]", r"\2", block)
    block = re.sub(r"<[^>]+>|'''?", "", block)
    lines = [l for l in block.splitlines() if l.count(",") > 5]
    out = []
    for l in lines:
        out += [x.strip(" .") for x in l.split(",") if x.strip(" .")]
    return [x for x in out if not re.search(r"adı unudulub|\d+ kənd", x)]
chopin, destroyed = names(parts[0]), names(parts[1]) if len(parts) > 1 else []
overview["chopinVillages1829"] = chopin
overview["destroyedVillages1826_1829"] = destroyed
overview["chopinSource"] = "İ. Şopen, 1829–1832-ci illər kameral siyahıyaalınması (az.Vikipediya, Göyçə mahalı məqaləsi vasitəsilə)"
W("goyce-overview.json", overview)

# ---------------------------------------------------------------- 2. places
places = J("out/places-goyce.json")
P = {p["id"]: p for p in places}
P["place-goyce"] = {"id": "place-goyce", "slug": "goyce", "name": "Göyçə", "level": "mahal", "parentId": None,
                    "isSample": False, "sourceStatus": "checking", "rights": "open", "workflow": "draft",
                    "_research": {"wikipedia": WIKI("Göyçə mahalı"), "wikidata": meta["Göyçə mahalı"]["qid"]}}
# villages known only from Şopen's list (no article): add as name-only records
known = {slugify(p["name"]) for p in P.values()}
for n in chopin:
    s = slugify(re.sub(r"\(.*?\)", "", n))
    if s and s not in known:
        pid = "place-" + s if "place-" + s not in P else "place-" + s + "-kend"
        P[pid] = {"id": pid, "slug": pid[6:], "name": re.sub(r"\s*\(.*?\)", "", n).strip(), "level": "kend",
                           "parentId": "place-goyce", "historicalName": n, "modernName": None, "isSample": False,
                           "sourceStatus": "checking", "rights": "open", "workflow": "draft",
                           "_research": {"basis": "yalnız Şopen siyahısında (1829–1832); rayon və koordinat yoxdur"}}
        known.add(s)
for p in P.values():
    r = p.get("_research", {})
    par = [x for x in r.get("wikidataParents", []) if x and re.search(r"rayonu|Municipality|bələdiyyə", x)]
    rays = {k for k in ("Basarkeçər", "Krasnoselsk", "Çəmbərək", "Chambarak", "Kəvər", "Gavar", "Aşağı Qaranlıq", "Martuni", "Yelenovka", "Sevan", "Vardenis") if any(k in x for x in par)}
    groups = {"basarkecer" if k in ("Basarkeçər", "Vardenis") else "cemberek" if k in ("Krasnoselsk", "Çəmbərək", "Chambarak") else
              "kever" if k in ("Kəvər", "Gavar") else "asagi-qaranliq" if k in ("Aşağı Qaranlıq", "Martuni") else "yelenovka" for k in rays}
    if len(groups) > 1:
        r["editorFlag"] = "Rayon mənsubiyyəti birmənalı deyil (Wikidata bir neçə rayon göstərir): " + ", ".join(sorted(groups))
    if p["level"] == "kend" and p["parentId"] == "place-goyce" and "basis" not in r:
        r["editorFlag"] = (r.get("editorFlag", "") + " Rayon müəyyən edilməyib.").strip()
W("places.json", sorted(P.values(), key=lambda p: ({"mahal": 0, "rayon": 1, "kend": 2}[p["level"]], p["slug"])))

# ---------------------------------------------------------------- 3. publications (Elmi irs)
PUB_TYPES = {"kitab", "monoqrafiya", "meqale", "dissertasiya", "konfrans-materiali", "arxiv-menbesi", "biblioqrafik-qeyd", "diger"}
pubs = {}
def add(rec, origin):
    t = rec.get("pubType")
    if t not in PUB_TYPES:
        return
    key = slugify(f"{(rec.get('author') or '').split(',')[0]} {rec['title']}")[:70] + f"-{rec.get('year') or ''}"
    cur = pubs.get(key)
    if cur:
        cur["_research"]["origins"].append(origin)
        for a in rec.get("about", []):
            if a not in cur["about"]:
                cur["about"].append(a)
        return
    pubs[key] = {
        "id": "pub-" + key[:80], "slug": key[:80], "title": rec["title"].strip(" .:;/"), "author": rec.get("author"),
        "year": rec.get("year"), "pubType": t, "publisher": rec.get("publisher"), "place": rec.get("place"),
        "journal": rec.get("journal"), "pages": rec.get("pages") or rec.get("extent"), "isbn": rec.get("isbn"),
        "about": list(rec.get("about", [])), "rights": "biblio_only", "sourceStatus": "checking",
        "isSample": False, "workflow": "draft",
        "_research": {"origins": [origin], "raw": rec.get("raw"), "institution": rec.get("institution"),
                      "specialty": rec.get("specialty"), "isAutoreferat": rec.get("isAutoreferat"),
                      "mentionPages": rec.get("mentionPages")},
    }

for r in J("out/biblio-elesger.json"):
    if r["relation"] in ("about", "works"):
        r = dict(r, about=["ashiq-elesger"])
        if r["relation"] == "works":
            r["_works"] = True
        add(r, {"src": r["source"], "kind": "Respublika Gənclər Kitabxanası, 'Aşıq Ələsgər-200' e-baza", "section": r["section"]})
for r in J("out/biblio-dede-alesker.json"):
    if not any(x in s for s in r["sources"] for x in ("monographs", "dissertations", "science-articles", "books-about-him", "alesger-society", "conferences")):
        continue  # other sections duplicate the library bibliography
    add(dict(r, about=["ashiq-elesger"] if not r["aboutSociety"] else []), {"src": r["sources"][0], "kind": "dede-alesker.com"})
for r in json.load(open("/home/claude/wiki/out/publications.json", encoding="utf-8")):
    t = {"veb": "diger"}.get(r["pubType"], r["pubType"])
    add({"title": r["title"], "author": r["author"], "year": r["year"], "pubType": t, "journal": r.get("journal"),
         "about": r["about"], "raw": r["_research"]["citations"][0]["text"]}, {"src": "az.wikipedia (aşıq məqalələrinin istinadları)", "kind": "wikipedia-ref"})
# link publications to ashiqs named in their titles
NAMES = [(r"Ələsgər(?!ov)|Алескер", "ashiq-elesger"), (r"Aşıq Alı|Ашуг Али\b", "ashiq-ali"), (r"Nəcəf", "ashiq-necef-daskendli"),
         (r"Miskin Abdal", "ashiq-miskin-abdal"), (r"Növrəs İman", "ashiq-novres-iman"), (r"Aşıq Talıb", "ashiq-talib"),
         (r"Aşıq Əsəd", "ashiq-esed"), (r"Ağ Aşıq|Allahverdi", "ashiq-allahverdi"), (r"Aşıq Musa", "ashiq-musa"),
         (r"Aşıq Qurban", "ashiq-qurban"), (r"Çoban Məhəmməd", "ashiq-coban-mehemmed"), (r"Niftalı", "ashiq-niftali"),
         (r"Aşıq Şirin", "ashiq-sirin"), (r"Aşıq İdris", "ashiq-idris"), (r"Hacı Göyçəli|Aşıq Hacı", "ashiq-haci-goyceli")]
for p in pubs.values():
    for pat, aid in NAMES:
        if re.search(pat, p["title"]) and aid not in p["about"]:
            p["about"].append(aid)
    p["about"] = [a for a in p["about"] if a in ash]
    p["aboutGoyce"] = bool(re.search(r"Göyçə|Гейч|Гёйч|Qərbi Azərbaycan", (p["title"] or "") + " " + (p["_research"].get("raw") or "")))

# clean dissertation descriptors, mark likely duplicates (same title + year, different author spelling)
for p in pubs.values():
    p["title"] = re.split(r":\s*(?:filol|filologiya|sənətşünaslıq|tarix)\S*\s+(?:e\.|elmləri|üzrə)|\s*:\s*Автореферат", p["title"])[0].strip(" .:;”“\"")
    p["title"] = re.sub(r"^[“\"]|[”\"]$", "", p["title"]).strip()
groups = {}
for p in pubs.values():
    groups.setdefault((slugify(p["title"])[:45], p["year"]), []).append(p)
for (k, y), g in groups.items():
    if len(g) > 1:
        keep = sorted(g, key=lambda p: (-(len(p["_research"]["origins"])), p["id"]))[0]
        for p in g:
            if p is not keep:
                p["_research"]["possibleDuplicateOf"] = keep["id"]
W("publications.json", sorted(pubs.values(), key=lambda p: (p["pubType"], -(p["year"] or 0))))

# ---------------------------------------------------------------- 4. music settings (Ələsgər poems set to music) — for Notation/Media later
music = [r for r in J("out/biblio-elesger.json") if r["relation"] == "music"] + \
        [r for r in J("out/biblio-dede-alesker.json") if r["pubType"] == "notation"]
W("music-on-elesger-poems.json", [{"title": r["title"], "year": r.get("year"), "raw": r.get("raw"),
                                   "source": r.get("source") or r.get("sources", [None])[0]} for r in music])

# ---------------------------------------------------------------- 5. havas tied to Göyçə (names + attribution)
H = lambda name, **k: dict({"name": name, "slug": slugify(name), "workflow": "draft", "sourceStatus": "checking",
                            "rights": "open", "isSample": False}, **k)
havas = [
    H("Göyçəgülü", group=None, region="Göyçə", _research={"basis": "yer adı ilə bağlı hava; şən, oynaq xarakter", "src": [S_HAVA, S_DICT + "a.html", S_DICT + "m.html"]}),
    H("Göyçə qaytağı", altNames=["Qaytağı"], tuning="Şah pərdə", region="Göyçə", _research={"src": [S_DICT + "g.html"]}),
    H("Göyçə qaytarması", region="Göyçə", _research={"src": [S_DICT + "m.html"]}),
    H("Göyçə gözəlləməsi", poemForm="qoşma", region="Göyçə", _research={"src": [S_DICT + "g.html"]}),
    H("Göyçə gəraylısı", poemForm="gəraylı", region="Göyçə", _research={"src": [S_DICT + "m.html"]}),
    H("Göyçə havası", region="Göyçə", _research={"src": [S_DICT + "m.html"]}),
    H("Ağır Şərili", region="Şərili (Göyçə ilə əlaqələndirilir)", _research={"src": [S_DICT + "m.html", "https://dergipark.org.tr/tr/download/article-file/4872769"]}),
    H("Yastı Şərili", relations=[{"type": "created", "ashiq": "ashiq-necef-daskendli", "note": "lüğətdə 'Aşıq Nəcəf' — hansı Nəcəf olduğu dəqiqləşdirilməli"}], _research={"src": [S_DICT + "y.html"]}),
    H("Yüngül Şərili", altNames=["Nəcəfi"], tuning="Şah pərdə", relations=[{"type": "attributed", "ashiq": "ashiq-necef-daskendli", "note": "adı 'Nəcəfi' ilə bağlıdır"}], _research={"src": [S_DICT + "y.html"]}),
    H("Ələsgəri", poemForm="gəraylı", tuning="Şah pərdə", relations=[{"type": "created", "ashiqCandidate": "Aşıq Haqverdi Talıboğlu (Aşıq Talıbın oğlu)"}], _research={"src": [S_DICT + "a.html"]}),
    H("Süsənbəri", relations=[{"type": "attributed", "ashiq": "ashiq-allahverdi"}], _research={"src": [S_DICT + "s.html", WIKI("Ağ Aşıq Allahverdi")]}),
    H("Aşıq Musa gözəlləməsi", relations=[{"type": "attributed", "ashiq": "ashiq-musa", "note": "hansı Aşıq Musa olduğu dəqiqləşdirilməli"}], _research={"src": [S_DICT + "m.html"]}),
    H("Bir gül", relations=[{"type": "performed", "ashiq": "ashiq-mehemmed-rzayev"}], _research={"src": [S_DICT + "b.html"]}),
    H("Bahari", poemForm="gəraylı", tuning="Şah pərdə", relations=[{"type": "created", "ashiq": "ashiq-imran"}], _research={"src": [S_DICT + "b.html"]}),
    H("İmranın divanisi", relations=[{"type": "created", "ashiq": "ashiq-imran"}], _research={"src": [S_DICT + "i.html"]}),
    H("Sahibi", relations=[{"type": "created", "ashiq": "ashiq-imran"}], _research={"src": [S_DICT + "s.html"]}),
    H("Sallama bayatı", relations=[{"type": "created", "ashiq": "ashiq-imran"}], _research={"src": [S_DICT + "s.html"]}),
    H("Vurğunu", tuning="Dilqəmi kökü", relations=[{"type": "created", "ashiqCandidate": "Aşıq Ədalət Nəsibov (Aşıq Əli İmamquliyevin şəyirdi)"}], _research={"src": [S_DICT + "v.html"]}),
    H("Ayaq Cəlili", _research={"src": [WIKI("Aşıq Nəcəf Daşkəndli") if "Aşıq Nəcəf Daşkəndli" in meta else "https://az.wikipedia.org/wiki/Aşıq_Nəcəf_Daşkəndli"]}),
    H("Qəmərcan", group="aşıq təsnifi", relations=[{"type": "attributed", "ashiq": "ashiq-ali", "note": "ilk nümunələr Aşıq Alının yaradıcılığına aid edilir"}], _research={"src": [S_DICT + "a.html"]}),
    H("Qaragöz", group="aşıq təsnifi", relations=[{"type": "attributed", "ashiq": "ashiq-ali"}], _research={"src": [S_DICT + "a.html"]}),
    H("Qaraqız bala", group="aşıq təsnifi", relations=[{"type": "attributed", "ashiq": "ashiq-ali"}], _research={"src": [S_DICT + "a.html"]}),
    H("Bir gecə", group="aşıq təsnifi", relations=[{"type": "attributed", "ashiq": "ashiq-ali"}], _research={"src": [S_DICT + "a.html"]}),
]
for h in havas:
    for r in h.get("relations", []):
        if r.get("ashiq") and r["ashiq"] not in ash:
            r["note"] = (r.get("note", "") + " [id yoxdur]").strip()
W("havas-goyce.json", havas)

# ---------------------------------------------------------------- 6. aşıq məclisi (facts, own wording)
meclis = {
    "id": "page-asiq-meclisleri", "slug": "asiq-meclisleri", "title": "Aşıq məclisləri", "workflow": "draft", "sourceStatus": "checking",
    "facts": [
        {"text": "Ənənəyə görə ustad məclisi divani ilə açılır, duvaqqapma (ayaq müxəmməs, 'toy axırı') ilə bağlanır; divani 'məclisin qapısı' adlanır.", "src": [S_DICT + "d.html", S_DICT + "a.html"]},
        {"text": "Dastan gecələri dastançı aşıq tərəfindən aparılır; dastanın sonunda sevənlərin qovuşmasını tərənnüm edən duvaqqapma oxunur.", "src": [S_DICT + "d.html"]},
        {"text": "Deyişmə — aşıqlar arasında yarışın ən geniş yayılmış forması; hissə-hissə gərginləşir, kulminasiyası qıfılbənd mərhələsidir.", "src": [S_DICT + "d.html"]},
        {"text": "Meydan divanisi — baş divaninin digər adı.", "src": [S_DICT + "m.html"]},
        {"text": "Məclis — aşıq, nağılçı, dərviş və s. sənətkarların çayxana, karvansara və evlərdə hər hansı hadisə münasibətilə keçirdiyi qapalı yığıncaq.", "src": [S_DICT + "m.html"]},
        {"text": "Toy məclislərində aşıq havaları saz və balaban müşayiəti ilə ifa olunur; toyağası (toy idarəçisi) məclisi idarə edir.", "src": [S_HAVA, S_DICT + "t.html"]},
        {"text": "Göyçə ustadlarının 'ağır toy məclisləri' apardığı qeyd olunur (məs. Aşıq Ələsgər, Aşıq Nəcəf Daşkəndli).", "src": ["https://az.wikipedia.org/wiki/Aşıq_Ələsgər", "https://az.wikipedia.org/wiki/Aşıq_Nəcəf_Daşkəndli"]},
    ],
    "sazTunings": [
        {"name": "Şah pərdə kökü", "alt": "Qaraçı kökü"}, {"name": "Baş pərdə kökü", "alt": "Dilqəmi kökü"},
        {"name": "Orta pərdə kökü", "alt": "Ürfani kökü"}, {"name": "Ayaq divani kökü"}, {"name": "Bayatı", "alt": "Atüstü Kərəmi"},
    ],
    "sazTuningsSrc": [S_HAVA],
    "notes": "Göyçəyə xas məclis ənənələri (ardıcıllıq, yerli adət) üçün sahə toplaması və elmi redaksiyanın mətni lazımdır — açıq mənbələrdə ümumi məlumat var.",
}
W("asiq-meclisleri.json", meclis)

# ---------------------------------------------------------------- 7. images with usable licenses (historical photos/maps)
OPEN = re.compile(r"PD|Public domain|CC0|CC BY|GFDL", re.I)
imgs = []
for i in J("out/images-raw.json"):
    lic = " ".join(i["license"])
    usable = bool(OPEN.search(lic)) and "Sistem tərəfindən" not in lic
    imgs.append({"for": i["for"], "file": i["file"], "page": i["page"], "license": i["license"], "author": i["author"], "date": i["date"],
                 "usable": usable, "rights": "open" if usable else "pending",
                 "note": None if usable else "lisenziya göstərilməyib — istifadə üçün hüquq sahibi müəyyən edilməlidir"})
W("images.json", sorted(imgs, key=lambda x: (not x["usable"], x["for"])))

# ---------------------------------------------------------------- 8. poem index (titles only)
W("poems-elesger-index.json", J("out/poems-elesger-index.json"))

print("places", Counter(p["level"] for p in P.values()))
print("publications", len(pubs), Counter(p["pubType"] for p in pubs.values()))
print("chopin", len(chopin), "destroyed", len(destroyed))
print("havas", len(havas), "images usable", sum(i["usable"] for i in imgs), "/", len(imgs))
