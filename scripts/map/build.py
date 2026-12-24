"""Builds the data of the Göyçə map into assets/map/. Run by hand, once:

    python3 -m venv /tmp/map && /tmp/map/bin/pip install -r scripts/map/requirements.txt
    /tmp/map/bin/python scripts/map/build.py [--cache DIR]

OpenStreetMap (ODbL, «© OpenStreetMap contributors» is on the map): the lake,
rivers, main roads. SRTM 1" (public domain): the shade of the hills and the
contour lines. Nothing here is fetched by the site: it serves the built files.
State borders are left out on purpose; villages come from the portal's own data.
"""

import argparse
import gzip
import json
import os
import pathlib
import urllib.parse
import urllib.request

import contourpy
import numpy as np
from PIL import Image, ImageDraw

import mapdata as m

BBOX = (44.72, 39.97, 46.08, 40.81)  # west, south, east, north; mapFrame.ts has the same
LAKE = 36956  # the OSM relation of the lake
OVERPASS = os.environ.get("OVERPASS_URL", "https://overpass-api.de/api/interpreter")
SRTM = "https://elevation-tiles-prod.s3.amazonaws.com/skadi"
ROADS = {"motorway": 1, "trunk": 1, "primary": 1, "secondary": 2}
QUALITY = 42
OUT = pathlib.Path(__file__).resolve().parents[2] / "assets" / "map"


def fetch(cache: pathlib.Path, name: str, url: str, data: bytes | None = None) -> bytes:
    f = cache / name
    if not f.exists():
        print("fetching", name)
        req = urllib.request.Request(url, data, {"User-Agent": "goyche-ashig map build"})  # noqa: S310
        with urllib.request.urlopen(req, timeout=300) as r:  # noqa: S310
            f.write_bytes(r.read())
    return f.read_bytes()


def osm(cache: pathlib.Path) -> list[dict]:
    w, s, e, n = BBOX
    b = f"({s},{w},{n},{e})"
    q = (
        f'[out:json][timeout:170];(way["waterway"="river"]{b};'
        f'way["highway"~"^(motorway|trunk|primary|secondary)$"]{b};'
        f'relation["natural"="water"]["name"]{b};way["natural"="water"]["name"]{b};);out geom;'
    )
    raw = json.loads(fetch(cache, "osm.json", OVERPASS, urllib.parse.urlencode({"data": q}).encode()))
    if raw.get("remark"):
        raise SystemExit(f"Overpass: {raw['remark']}")
    print("OpenStreetMap as of", raw["osm3s"]["timestamp_osm_base"])
    return raw["elements"]


def points(geometry: list[dict]) -> list[m.Point]:
    return [(p["lon"], p["lat"]) for p in geometry]


def feature(kind: str, geometry: str, coordinates: list, **props) -> dict:
    return {"type": "Feature", "properties": {"k": kind, **props}, "geometry": {"type": geometry, "coordinates": coordinates}}


def base(elements: list[dict]) -> tuple[list[dict], list[list[m.Point]]]:
    out, lake = [], []
    lines: dict[tuple, list[list[m.Point]]] = {}
    for e in elements:
        t = e["tags"]
        if t.get("natural") == "water":
            if e["type"] == "relation":
                by = {r: m.stitch([points(x["geometry"]) for x in e["members"] if x.get("role") == r and "geometry" in x]) for r in ("outer", "inner")}
            else:
                by = {"outer": [points(e["geometry"])], "inner": []}
            for ring in by["outer"]:
                if ring[0] != ring[-1]:
                    raise SystemExit(f"open ring in {e['type']} {e['id']}")
                is_lake = e["id"] == LAKE
                if not is_lake and m.length(ring) < 2000:
                    continue
                rings = [ring, *(r for r in by["inner"] if m.length(r) > 400)]
                if is_lake:
                    lake = rings
                out.append(feature("lake" if is_lake else "water", "Polygon", [m.quantise(m.simplify(r, 12), 5) for r in rings]))
        elif "waterway" in t:
            lines.setdefault(("river", 0), []).append(points(e["geometry"]))
        else:
            lines.setdefault(("road", ROADS[t["highway"]]), []).append(points(e["geometry"]))
    if not lake:
        raise SystemExit("the lake is missing")
    for (kind, c), ways in lines.items():
        parts = [m.quantise(m.simplify(p, 30 if kind == "river" else 15), 4) for line in m.stitch(ways) for p in m.clip(line, BBOX)]
        parts = [p for p in parts if len(p) > 1]
        out.append(feature(kind, "MultiLineString", parts, **({"c": c} if c else {})))
    return out, lake


def heights(cache: pathlib.Path) -> np.ndarray:
    """SRTM 1" of whole degrees around the frame, cut to it; row 0 is north."""
    w, s, e, n = BBOX
    lats, lons = range(int(np.ceil(n)) - 1, int(s) - 1, -1), range(int(w), int(np.ceil(e)))
    rows = []
    for lat in lats:
        row = []
        for lon in lons:
            name = f"N{lat:02d}E{lon:03d}.hgt.gz"
            a = np.frombuffer(gzip.decompress(fetch(cache, name, f"{SRTM}/N{lat:02d}/{name}")), dtype=">i2").reshape(3601, 3601)
            row.append(a[:-1, :-1])
        rows.append(np.hstack(row))
    dem = np.vstack(rows).astype(np.int16)
    top, left = round((lats[0] + 1 - n) * 3600), round((w - lons[0]) * 3600)
    return m.fill_voids(dem[top : top + round((n - s) * 3600), left : left + round((e - w) * 3600)])


def mask(rings: list[list[m.Point]], shape: tuple[int, int]) -> np.ndarray:
    w, s, e, n = BBOX
    img = Image.new("1", (shape[1], shape[0]))
    draw = ImageDraw.Draw(img)
    for i, ring in enumerate(rings):
        draw.polygon([((x - w) / (e - w) * shape[1], (n - y) / (n - s) * shape[0]) for x, y in ring], fill=0 if i else 1)
    return np.asarray(img)


def contours(dem: np.ndarray, lake: np.ndarray) -> list[dict]:
    w, s, e, n = BBOX
    step = 2
    a = m.smooth(dem, 6)[::step, ::step].copy()
    a = np.where(lake[::step, ::step], np.nan, a)
    lon = w + (np.arange(a.shape[1]) * step + 0.5) / 3600
    lat = n - (np.arange(a.shape[0]) * step + 0.5) / 3600
    gen = contourpy.contour_generator(lon, lat, np.ma.masked_invalid(a))
    out = []
    for h in range(int(np.nanmin(a) // 100 + 1) * 100, int(np.nanmax(a)) + 1, 100):
        lines = [[tuple(p) for p in c] for c in gen.lines(h)]
        parts = [m.quantise(m.simplify(c, 35), 4) for c in lines if m.length(c) > 2500]
        parts = [p for p in parts if len(p) > 2]
        if parts:
            out.append({"type": "Feature", "properties": {"h": h}, "geometry": {"type": "MultiLineString", "coordinates": parts}})
    return out


def relief(dem: np.ndarray, lake: np.ndarray, width: int) -> Image.Image:
    """Grey: 128 is flat ground, darker is shade, lighter is light. The page
    lays it over the land in the colours of the theme (relief.ts)."""
    w, s, e, n = BBOX
    dem = m.smooth(dem, 2)
    dy = np.radians(1 / 3600) * m.EARTH
    light = m.hillshade(dem, dy * np.cos(np.radians(40.4)), dy, exaggerate=1.4) - np.sin(np.radians(45))
    light[lake] = 0
    # The picture is stretched evenly in Web Mercator, so its rows must be too.
    ratio = np.degrees(np.arcsinh(np.tan(np.radians(n))) - np.arcsinh(np.tan(np.radians(s)))) / (e - w)
    height = round(width * ratio)
    row = np.clip(((n - m.mercator_rows(s, n, height)) * 3600).astype(int), 0, dem.shape[0] - 1)
    small = np.asarray(Image.fromarray(light.astype(np.float32)[row]).resize((width, height), Image.Resampling.BOX))
    grey = 128 + np.where(small < 0, small / np.sin(np.radians(45)), small / (1 - np.sin(np.radians(45)))) * 127
    return Image.fromarray(grey.round().clip(0, 255).astype(np.uint8))


def write(name: str, features: list[dict]) -> None:
    text = json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":"))
    (OUT / name).write_text(text)
    print(name, len(text) // 1024, "KB,", len(gzip.compress(text.encode(), 6)) // 1024, "KB gz")


def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--cache", type=pathlib.Path, default=pathlib.Path("/tmp/map-raw"))
    cache = args.parse_args().cache
    cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    features, lake = base(osm(cache))
    write("base.json", features)
    dem = heights(cache)
    wet = mask(lake, dem.shape)
    write("contours.json", contours(dem, wet))
    for name, width in (("relief.webp", 2400), ("relief-small.webp", 1200)):  # the second for phones
        relief(dem, wet, width).save(OUT / name, quality=QUALITY, method=6)
        print(name, (OUT / name).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
