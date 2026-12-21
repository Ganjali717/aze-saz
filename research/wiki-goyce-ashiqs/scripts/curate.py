"""Editorial curation on top of extract.py output: fixes, curated relations, roles, report."""
import json, os
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
L = lambda n: json.load(open(os.path.join(OUT, n), encoding="utf-8"))
ashiqs, places, sources = L("ashiqs.json"), L("places.json"), L("sources.json")
A = {a["id"]: a for a in ashiqs}
P = {p["id"]: p for p in places}

# --- 1. place fixes from article text (no Wikidata P19) ----------------------
if "place-basarkecer" in P and "place-qosabulaq" not in P:
    P["place-qosabulaq"] = {"id": "place-qosabulaq", "slug": "qosabulaq", "name": "Qoşabulaq", "level": "kend",
                            "parentId": "place-basarkecer", "historicalName": "Qoşabulaq", "modernName": None,
                            "isSample": False, "sourceStatus": "checking", "rights": "open",
                            "_research": {"wikidata": None, "basis": "Vikipediya mətni: 'Basarkeçər rayonundakı Qoşabulaq kəndində'"}}
if "place-basarkecer" in P:
    P["place-basarkecer"].update(historicalName="Basarkeçər", modernName="Vardenis")
if "place-krasnoselsk" in P:
    r = P.pop("place-krasnoselsk")
    r.update(id="place-cemberek", slug="cemberek", name="Çəmbərək rayonu",
             historicalName="Çəmbərək (Krasnoselsk)", modernName="Chambarak")
    P["place-cemberek"] = r
    for x in P.values():
        if x.get("parentId") == "place-krasnoselsk":
            x["parentId"] = "place-cemberek"
fix_place = {
    "ashiq-behbud": ("place-qosabulaq", "mətn: Basarkeçər rayonundakı Qoşabulaq kəndində anadan olmuşdur"),
    "ashiq-niftali": ("place-ardanis", "mətn: Göyçənin Ardanış kəndində anadan olub"),
}
for aid, (pid, basis) in fix_place.items():
    A[aid]["placeId"] = pid
    A[aid]["_research"]["placeBasis"] = basis

# --- 2. curated relations ----------------------------------------------------
WP = lambda aid: [s for s in A[aid]["sourceIds"] if s.startswith("src-wiki-")][0] if aid in A else None
rels = []


def rel(t, frm, to, status="checking", note=None, basis_of=None, to_external=None):
    r = {"type": t, "from": {"kind": "ashiq", "id": frm}, "status": status, "note": note,
         "sourceId": WP(basis_of or to if (basis_of or to) in A else frm)}
    if to_external:
        r["to"] = {"kind": "ashiq", "id": None, "candidate": to_external}
    else:
        r["to"] = {"kind": "ashiq", "id": to}
    rels.append(r)


T = "teacher_of"
# teacher → student (in-set)
rel(T, "ashiq-allahverdi", "ashiq-ali", note="Ağ Aşıq Alını ~17 yaşında şəyirdliyə götürüb (Allahverdi məqaləsi)", basis_of="ashiq-allahverdi")
rel(T, "ashiq-ali", "ashiq-elesger", note="'Ələsgər Alının şəyirdi olmuşdur'")
rel(T, "ashiq-ali", "ashiq-veli", note="'Aşıq Alının və qızılvəngli Aşıq Qulunun şəyirdi olub'")
rel(T, "ashiq-elesger", "ashiq-necef-daskendli", note="Dədə Ələsgərə 10 il şəyirdlik; Wikidata P1066 də təsdiqləyir")
rel(T, "ashiq-elesger", "ashiq-esed", note="'Aşıq Ələsgərə 4 il şəyird olur'")
rel(T, "ashiq-elesger", "ashiq-agayar", note="'Aşıq Ələsgərin son şəyirdlərindən'")
rel(T, "ashiq-elesger", "ashiq-qurban", note="'Aşıq Ələsgərin ən sevimli şəyirdi' (Qurban məqaləsi)", basis_of="ashiq-qurban")
rel(T, "ashiq-elesger", "ashiq-talib", note="'aşıqlıq sənətini atasından öyrənmişdir'")
rel(T, "ashiq-qurban", "ashiq-talib", note="'Aşıq Qurbanın şagirdlərindən biri də Aşıq Talıb olmuşdur'", basis_of="ashiq-qurban")
rel(T, "ashiq-talib", "ashiq-cahad", note="30-cu illərin II yarısında Aşıq Talıb və Aşıq Nəcəf şagirdliyə götürür")
rel(T, "ashiq-necef-agkilseli", "ashiq-cahad", status="checking",
    note="Mətndə sadəcə 'Aşıq Nəcəf'; 'ustadının oğlu və qardaşı oğlu' ifadəsinə görə Ağkilsəli Nəcəf ehtimal olunur — redaksiya yoxlamalıdır", basis_of="ashiq-cahad")
rel(T, "ashiq-esed", "ashiq-cahad", note="Havacatı Aşıq Əsəddən öyrənib (tam şəyirdlik deyil)", basis_of="ashiq-cahad")
rel(T, "ashiq-talib", "ashiq-eli-imamquliyev", note="'uzun illər Aşıq Talıb və Aşıq Nəcəfin yanında şəyirdlik etmiş'")
rel(T, "ashiq-necef-agkilseli", "ashiq-eli-imamquliyev",
    note="Mətndə 'Aşıq Nəcəf' — Ağkilsəli (qohum) ehtimal olunur, redaksiya yoxlamalıdır", basis_of="ashiq-eli-imamquliyev")
rel(T, "ashiq-islam-yarpizli", "ashiq-abbaseli", note="İslam Yarpızlı Abbasəli Xəlilovun ustadı")
rel(T, "ashiq-islam-yarpizli", "ashiq-muxayil-goyceli", note="saz havalarını və ifaçılığı öyrədib; Muxayıl el şairi kimi tanınıb", basis_of="ashiq-islam-yarpizli")
rel(T, "ashiq-esed", "ashiq-ziyad", note="'Aşıq Əsədin şəyirdi olmuşdur'")
rel(T, "ashiq-esed", "ashiq-mehemmed-rzayev", note="1903–1910 qardaşı Əsəddən öyrənib")
rel(T, "ashiq-esed", "ashiq-murad-niyazli", note="1949-dan əvvəl Aşıq Əsədin yetirməsi")
rel(T, "ashiq-mehemmed-rzayev", "ashiq-murad-niyazli", note="1954–1959 Məhəmməd Rzayevin yetirməsi", basis_of="ashiq-murad-niyazli")
rel(T, "ashiq-sirin", "ashiq-idris", note="12 yaşından atası Aşıq Şirindən dərs alıb; Wikidata P1066")
rel(T, "ashiq-haci-goyceli", "ashiq-nuriddin", note="1978-dən şəyird")
rel(T, "ashiq-niftali", "ashiq-kerim-pasayev", note="12 yaşından xalası oğlu Aşıq Niftalının yanında şagirdlik", basis_of="ashiq-kerim-pasayev")

# teacher → student where one side has no article yet (candidates for new ashiq records)
ext_teacher = [
    ("Aşıq Qulu (Qızılvəngli)", "ashiq-veli"), ("Aşıq Qulu (Qızılvəngli)", "ashiq-niftali"),
    ("Aşıq Qəhrəman Alırza oğlu (İnəkdağı)", "ashiq-behbud"), ("Aşıq İsa (Ardanış)", "ashiq-behmen-ardanisli"),
    ("Abbasəli Nəzərov (Daşkənd, 1919–1992)", "ashiq-haci-goyceli"), ("Aşıq Hüseyn (Bala Məzrə)", "ashiq-haci-goyceli"),
    ("Aşıq Mehdi (Qannı)", "ashiq-haci-goyceli"), ("Aşıq Mehdi", "ashiq-fetulla"), ("Aşıq Surxay", "ashiq-muxayil-goyceli"),
    ("Aşıq İbrahim Alışan oğlu", "ashiq-oruc"), ("Aşıq Temir", "ashiq-savad"), ("Aşıq Qasım", "ashiq-museyib"),
    ("Aşıq Dünyamalı", "ashiq-imran"), ("Aşıq Hüseyn Quliyev (Gədəbəy)", "ashiq-imran"),
    ("Aşıq Məhərrəm Hacıyev (Göyçə)", "ashiq-imran"), ("Aşıq Hüseyn Dəmirçi", "ashiq-imran"),
]
for ext, student in ext_teacher:
    rels.append({"type": T, "from": {"kind": "ashiq", "id": None, "candidate": ext}, "to": {"kind": "ashiq", "id": student},
                 "status": "checking", "note": "Ustadın ayrıca məqaləsi yoxdur — yeni aşıq qeydi üçün namizəd", "sourceId": WP(student)})
ext_student = [
    ("ashiq-abbaseli", "Aşıq Novruz (qardaşı)"), ("ashiq-islam-yarpizli", "Abbasəli Nəzərov (Daşkənd, 1919–1992)"),
    ("ashiq-necef-daskendli", "Aşıq Zülfüqar (Əlimərdanlı)"), ("ashiq-necef-daskendli", "Aşıq Mehdi (Cil)"),
    ("ashiq-eli-imamquliyev", "Aşıq Ədalət Nəsibov"), ("ashiq-musa-agkilseli", "Aşıq Hüseyn Cavan"),
    ("ashiq-cahad", "Aşıq Bəhmən (Kəlbəcər, Keşdək)"), ("ashiq-haci-goyceli", "Balakişi (Qannı)"),
    ("ashiq-haci-goyceli", "Aşıq Səlim (Qaraqoyunlu)"), ("ashiq-haci-goyceli", "Aşıq İslam (Aşağı Şorca)"),
    ("ashiq-niftali", "Aşıq Məhəmmədəli"), ("ashiq-niftali", "Aşıq Kərim"), ("ashiq-niftali", "Aşıq Mikayıl"),
    ("ashiq-niftali", "Aşıq Sultanəli"), ("ashiq-oruc", "Aşıq Şahsuvar"), ("ashiq-oruc", "Aşıq Nurəddin"),
]
for teacher, ext in ext_student:
    rel(T, teacher, None, to_external=ext, note="Şəyirdin ayrıca məqaləsi yoxdur — yeni aşıq qeydi üçün namizəd")

F = "family_of"
fam = [
    ("ashiq-sair-almemmed", "ashiq-elesger", "ata → oğul"), ("ashiq-sair-almemmed", "ashiq-coban-mehemmed", "ata → oğul"),
    ("ashiq-elesger", "ashiq-coban-mehemmed", "qardaş"), ("ashiq-elesger", "ashiq-talib", "ata → oğul"),
    ("ashiq-elesger", "ashiq-qurban", "əmi → qardaşı oğlu (Məşədi Salehin oğlu); həm də kürəkən (qızı Gülnisənin əri)"),
    ("ashiq-elesger", "ashiq-musa-agkilseli", "əmi → qardaşı oğlu (Məşədi Salehin kiçik oğlu)"),
    ("ashiq-elesger", "ashiq-novres-iman", "əmi → qardaşı oğlu (Məşədi Salehin oğlu)"),
    ("ashiq-elesger", "ashiq-necef-agkilseli", "əmi → qardaşı oğlu (Xəlilin oğlu)"),
    ("ashiq-elesger", "ashiq-eli-imamquliyev", "qardaşı nəvəsi (Məşədi Salehin nəvəsi)"),
    ("ashiq-qurban", "ashiq-musa-agkilseli", "qardaş (Məşədi Salehin oğulları)"),
    ("ashiq-qurban", "ashiq-novres-iman", "qardaş (Məşədi Salehin oğulları)"),
    ("ashiq-musa-agkilseli", "ashiq-novres-iman", "qardaş (Məşədi Salehin oğulları)"),
    ("ashiq-novres-iman", "ashiq-eli-imamquliyev", "dayı → bacısı oğlu"),
    ("ashiq-esed", "ashiq-mehemmed-rzayev", "qardaş"), ("ashiq-esed", "ashiq-ziyad", "qayınata → kürəkən (qızı Sürayə)"),
    ("ashiq-sirin", "ashiq-idris", "ata → oğul"), ("ashiq-veli", "ashiq-oruc", "ata → oğul"),
    ("ashiq-abbaseli", "ashiq-eli-sairov", "əmioğlu"), ("ashiq-islam-yarpizli", "ashiq-muxayil-goyceli", "dayıoğlu (Muxayıl İslamın dayısı Budağın oğlu)"),
    ("ashiq-niftali", "ashiq-kerim-pasayev", "xalaoğlu"),
]
for a, b, n in fam:
    rel(F, a, b, note=n, basis_of=b)

# --- 3. roles: ustad if known students (or lead says ustad) -------------------
teachers = Counter(r["from"]["id"] for r in rels if r["type"] == T and r["from"]["id"])
lead_ustad = {"ashiq-bahmen-goyceli", "ashiq-behmen-goyceli", "ashiq-murad-niyazli", "ashiq-vel", "ashiq-novres-iman"}
el_sairi = {"ashiq-sair-almemmed", "ashiq-muxayil-goyceli", "ashiq-coban-mehemmed", "ashiq-alqayit"}
for a in ashiqs:
    old = a["role"]
    if a["id"] in el_sairi:
        a["role"], basis = "senetkar", "el şairi"
    elif teachers[a["id"]] or a["id"] in lead_ustad:
        a["role"], basis = "ustad", f"{teachers[a['id']]} şəyird qeydə alınıb" if teachers[a["id"]] else "giriş: 'ustad'"
    elif "ifaçı" in a["_research"]["roleBasis"]:
        a["role"], basis = "ifaci", a["_research"]["roleBasis"]
    else:
        a["role"], basis = "senetkar", "standart (şəyirdi qeyd olunmayıb)"
    a["_research"]["roleBasis"] = basis + " — redaksiya təsdiqləməlidir"

# --- 4. alt-name clean-up ----------------------------------------------------
GENERIC = {"Aşıq", "Şair", "Çoban", "İslam", "Aşıq İslam", "Göyçəli", "Daşkəndli"}
for a in ashiqs:
    a["altNames"] = [n for n in a["altNames"] if n not in GENERIC]

# --- 5. flags for the editors -----------------------------------------------
flags = {
    "ashiq-allahverdi": "Doğum ili ziddiyyətli: Wikidata 1754 (Nəqədə), məqalə 1770–1775. Göyçədə doğulmayıb, sonradan köçüb.",
    "ashiq-miskin-abdal": "XV–XVI əsr; tarixlər rəvayətə əsaslanır — sourceStatus 'oral' ola bilər.",
    "ashiq-novres-iman": "Ölüm ili yoxdur: 1932-ci ildə itkin düşüb.",
    "ashiq-behbud": "1897–2010 (113 il) — uzunömürlülük mənbə ilə təsdiqlənməlidir.",
    "ashiq-behmen-ardanisli": "Yaşayan şəxs (1960). Şəkil/şəxsi məlumat üçün razılıq lazımdır.",
    "ashiq-fetulla": "Yaşayan şəxs ola bilər (1941, ölüm tarixi yoxdur). Razılıq/yoxlama.",
    "ashiq-savad": "Qadın aşıq — Göyçə məktəbi üçün nadir və dəyərli qeyd.",
    "ashiq-imran": "'Aşıq Əsəd' Tovuzlu Aşıq Əsəd ola bilər (Rzayev yox) — əlaqə qoyulmayıb.",
}
for aid, f in flags.items():
    if aid in A:
        A[aid]["_research"]["editorFlag"] = f

json.dump(sorted(A.values(), key=lambda a: a["slug"]), open(os.path.join(OUT, "ashiqs.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
json.dump(list(P.values()), open(os.path.join(OUT, "places.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
for i, r in enumerate(rels, 1):
    r["id"] = f"rel-wiki-{i:03d}"
json.dump(rels, open(os.path.join(OUT, "relations.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)

cands = sorted({r["from"].get("candidate") for r in rels if r["from"].get("candidate")} |
               {r["to"].get("candidate") for r in rels if r["to"].get("candidate")})
json.dump(cands, open(os.path.join(OUT, "ashiq-candidates.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("relations", Counter(r["type"] for r in rels), "candidates", len(cands))
print("roles", Counter(a["role"] for a in ashiqs))
