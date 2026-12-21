import re, unicodedata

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


