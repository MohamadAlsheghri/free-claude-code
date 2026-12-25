"""Build public/data/cities.json from the GeoNames cities15000 set.

Usage: python3 -I build-cities.py <cities15000.json> <cldr ar timeZoneNames.json> <arabic-names.json> <out.json>

Sources (see README): geonamescache 3.0.2 (GeoNames, CC BY 4.0) and
cldr-dates-full 49.1.0 (Unicode licence). One country per line, so diffs stay readable.
"""

# ruff: noqa: RUF001  (folding look-alike letters is this file's job)

import json
import re
import sys
import unicodedata
from pathlib import Path

# Standard Arabic letters only: this drops Persian, Urdu, Kurdish and Uyghur spellings.
ARABIC = re.compile(r"^[\u0621-\u063A\u0641-\u064A\u064B-\u0652\u0640\s\-'()]+$")
ARABIC_SCRIPT = re.compile(r"[\u0600-\u06FF]")
MARKS = re.compile(r"[\u064B-\u0652\u0640]")
ALEF_MAKSURA_INSIDE = re.compile(r"\u0649(?=\S)")
PREFIX = re.compile(r"^(مدينة|بلدية|محافظة|ولاية|منطقة|بلدة|مدينه)\s")
ARAB = {
    "SY",
    "SA",
    "JO",
    "EG",
    "PS",
    "LB",
    "IQ",
    "MA",
    "DZ",
    "TN",
    "LY",
    "SD",
    "YE",
    "OM",
    "AE",
    "QA",
    "KW",
    "BH",
    "MR",
    "SO",
    "DJ",
    "KM",
}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def fold_latin(text):
    text = re.sub(r"[ʻʼ‘’`´']", "", text)
    text = text.replace("ß", "ss").replace("ı", "i").replace("ø", "o").replace("ł", "l")
    text = text.replace("đ", "d").replace("æ", "ae").replace("ə", "a").replace("Ø", "O")
    text = text.replace("Ł", "L").replace("Đ", "D").replace("Ə", "A").replace("Æ", "Ae")
    text = "".join(
        c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)
    )
    return text


def fold_arabic(text):
    """Same folding as normalize() in public/js/places.js."""
    text = MARKS.sub("", text).replace("\u200c", " ")
    for a, b in (
        ("أإآٱ", "ا"),
        ("ىیېے", "ي"),
        ("کګگ", "ك"),
        ("پ", "ب"),
        ("چ", "ج"),
        ("ٹ", "ت"),
        ("ڈ", "د"),
        ("ڑ", "ر"),
        ("ں", "ن"),
        ("ةہھە", "ه"),
        ("ؤ", "و"),
        ("ئ", "ي"),
    ):
        text = re.sub(f"[{a}]", b, text)
    return re.sub(r"\s+", " ", re.sub(r"[-'()]", " ", text)).strip()


def pick_arabic(names, country):
    best, best_score = "", None
    for raw in names:
        if (
            not ARABIC.match(raw)
            or ALEF_MAKSURA_INSIDE.search(raw)
            or raw.startswith("ئا")
        ):
            continue
        name = re.sub(r"\s+", " ", MARKS.sub("", raw)).strip()
        if len(name) < 2 or any(len(w) == 1 for w in name.split()):
            continue
        score = 0
        score += 4 if "ة" in name else 0
        score += 2 if re.search("[أإآ]", name) else 0
        score += 3 if country in ARAB and name.startswith("ال") else 0
        score -= 4 if name.endswith("ه") else 0
        score -= 6 if PREFIX.match(name) else 0
        score -= len(name) / 20
        if best_score is None or score > best_score:
            best, best_score = name, score
    return best


def cldr_cities(path):
    zones = read(path)["main"]["ar"]["dates"]["timeZoneNames"]["zone"]
    out = {}

    def walk(node, trail):
        if "exemplarCity" in node:
            out["/".join(trail)] = node["exemplarCity"]
        for key, child in node.items():
            if isinstance(child, dict):
                walk(child, [*trail, key])

    walk(zones, [])
    return out


def main():
    cities = read(sys.argv[1]).values()
    exemplar = cldr_cities(sys.argv[2])
    # "SY/Tartus" -> Arabic name, where the automatic choice is wrong or missing.
    overrides = read(sys.argv[3])
    unused = set(overrides)
    zones, countries, seen_zone = [], {}, set()
    for c in sorted(cities, key=lambda c: -c["population"]):
        cc, tz = c["countrycode"], c["timezone"]
        if not tz:
            continue
        if tz not in zones:
            zones.append(tz)
        english = fold_latin(c["name"])
        key = f"{cc}/{english}"
        arabic = overrides[key] if key in unused else ""
        unused.discard(key)
        if (
            not arabic
            and tz not in seen_zone
            and fold_latin(tz.rsplit("/", 1)[-1].replace("_", " ")) == english
        ):
            arabic = exemplar.get(tz, "")
            seen_zone.add(tz)
        arabic = arabic or pick_arabic(c["alternatenames"], cc)

        known = {fold_arabic(arabic), english.lower()}
        aliases = []
        for alt in c["alternatenames"]:
            if ARABIC_SCRIPT.search(alt):
                folded = fold_arabic(alt)
                keep = bool(re.match(r"^[\u0621-\u064A ]+$", folded))
            else:
                folded = fold_latin(alt).lower()
                keep = c["population"] >= 100_000 and bool(
                    re.match(r"^[a-z][a-z .\-]{3,24}$", folded)
                )
            if keep and folded not in known:
                known.add(folded)
                aliases.append(folded)
        thousands = round(c["population"] / 1000)
        row = [
            english,
            arabic,
            round(c["latitude"], 3),
            round(c["longitude"], 3),
            zones.index(tz),
            thousands,
        ]
        if aliases:
            row.append("|".join(aliases))
        countries.setdefault(cc, []).append(row)

    if unused:
        sys.exit(f"names that match no city: {sorted(unused)}")

    def dump(v):
        return json.dumps(v, ensure_ascii=False, separators=(",", ":"))

    lines = ",\n".join(
        f"{dump(cc)}:{dump(rows)}" for cc, rows in sorted(countries.items())
    )
    with open(sys.argv[4], "w", encoding="utf-8", newline="\n") as f:
        f.write('{"zones":' + dump(zones) + ',\n"countries":{\n' + lines + "\n}}\n")


main()
