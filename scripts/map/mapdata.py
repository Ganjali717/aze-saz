"""Pure steps of the Göyçə map build: no network, no files. See build.py."""

import math

import numpy as np

EARTH = 6_371_008.8
Point = tuple[float, float]  # lon, lat


def stitch(ways: list[list[Point]]) -> list[list[Point]]:
    """Joins ways that share an end into longer lines (rings where they close).

    A joint is used only where exactly two ends meet: a crossing stays one.
    """
    ends: dict[Point, list[int]] = {}
    for i, w in enumerate(ways):
        for p in (w[0], w[-1]):
            ends.setdefault(p, []).append(i)
    used = [False] * len(ways)

    def follow(line: list[Point]) -> None:
        while line[0] != line[-1]:
            here = ends[line[-1]]
            nxt = [i for i in here if not used[i]]
            if len(here) != 2 or len(nxt) != 1:
                return
            w = ways[nxt[0]]
            used[nxt[0]] = True
            line.extend(w[1:] if w[0] == line[-1] else w[-2::-1])

    out = []
    for i, w in enumerate(ways):
        if used[i]:
            continue
        used[i] = True
        line = list(w)
        follow(line)
        line.reverse()
        follow(line)
        out.append(line)
    return out


def metres(line: list[Point]) -> np.ndarray:
    """The line in metres on a flat plane; right to a fraction of a percent here."""
    a = np.radians(np.asarray(line, dtype=float))
    return np.column_stack([a[:, 0] * math.cos(math.radians(40.4)), a[:, 1]]) * EARTH


def length(line: list[Point]) -> float:
    return float(np.hypot(*np.diff(metres(line), axis=0).T).sum())


def simplify(line: list[Point], tolerance: float) -> list[Point]:
    """Douglas-Peucker: no dropped point lies further than tolerance metres."""
    if len(line) < 3:
        return list(line)
    xy = metres(line)
    keep = np.zeros(len(line), dtype=bool)
    keep[[0, -1]] = True
    todo = [(0, len(line) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        seg = xy[b] - xy[a]
        rel = xy[a + 1 : b] - xy[a]
        size = float(seg @ seg)
        along = np.clip(rel @ seg / size, 0, 1) if size else np.zeros(len(rel))
        far = np.hypot(*(rel - along[:, None] * seg).T)
        i = int(far.argmax())
        if far[i] > tolerance:
            i += a + 1
            keep[i] = True
            todo += [(a, i), (i, b)]
    return [p for p, k in zip(line, keep, strict=True) if k]


def quantise(line: list[Point], digits: int) -> list[list[float]]:
    """Rounds the points and drops the ones that fall together."""
    out: list[list[float]] = []
    for lon, lat in line:
        p = [round(lon, digits), round(lat, digits)]
        if not out or out[-1] != p:
            out.append(p)
    return out


def clip(line: list[Point], bbox: tuple[float, float, float, float]) -> list[list[Point]]:
    """The parts of a line inside (west, south, east, north), whole segments."""
    w, s, e, n = bbox
    parts: list[list[Point]] = []
    now: list[Point] = []
    for p in line:
        if w <= p[0] <= e and s <= p[1] <= n:
            now.append(p)
        else:
            if len(now) > 1:
                parts.append(now)
            now = []
    if len(now) > 1:
        parts.append(now)
    return parts


def fill_voids(dem: np.ndarray, void: int = -32768) -> np.ndarray:
    """SRTM has holes on steep slopes: each takes the mean of its neighbours."""
    a = dem.astype(np.float32)
    a[dem == void] = np.nan
    while (hole := np.isnan(a)).any():
        if hole.all():
            raise ValueError("no heights at all")
        p = np.pad(a, 1, constant_values=np.nan)
        near = np.stack([p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]])
        known = (~np.isnan(near)).sum(0)
        total = np.nansum(near, 0)
        ready = hole & (known > 0)
        a[ready] = total[ready] / known[ready]
    return a


def smooth(a: np.ndarray, times: int) -> np.ndarray:
    """A small 1-2-1 blur, `times` over: takes the radar speckle away."""
    for _ in range(times):
        for axis in (0, 1):
            p = np.pad(a, [(1, 1) if x == axis else (0, 0) for x in (0, 1)], mode="edge")
            lo, mid, hi = (np.take(p, range(k, k + a.shape[axis]), axis) for k in range(3))
            a = (lo + 2 * mid + hi) / 4
    return a


def hillshade(dem: np.ndarray, dx: float, dy: float, azimuth: float = 315, altitude: float = 45, exaggerate: float = 1.0) -> np.ndarray:
    """Light on the slopes, 0..1. Row 0 is north; flat ground is sin(altitude)."""
    down, right = np.gradient(dem * exaggerate, dy, dx)
    az, alt = math.radians(azimuth), math.radians(altitude)
    # The normal of the ground is (-dz/deast, -dz/dnorth, 1).
    light = -right * math.sin(az) * math.cos(alt) + down * math.cos(az) * math.cos(alt) + math.sin(alt)
    return np.clip(light / np.sqrt(1 + right**2 + down**2), 0, 1)


def mercator_rows(south: float, north: float, rows: int) -> np.ndarray:
    """Latitudes of evenly spaced Web Mercator rows, north first."""

    def y(lat: float) -> float:
        return math.asinh(math.tan(math.radians(lat)))

    ys = y(north) - (np.arange(rows) + 0.5) / rows * (y(north) - y(south))
    return np.degrees(np.arctan(np.sinh(ys)))
