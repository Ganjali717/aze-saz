"""python3 -m unittest discover -s scripts/map"""

import json
import math
import pathlib
import unittest

import numpy as np

import mapdata as m

DATA = pathlib.Path(__file__).resolve().parents[2] / "assets" / "map"


class Lines(unittest.TestCase):
    def test_stitch_makes_a_ring_whatever_the_direction(self):
        a, b, c = (0.0, 0.0), (1.0, 0.0), (1.0, 1.0)
        [ring] = m.stitch([[a, b], [c, b], [c, a]])
        self.assertEqual(ring[0], ring[-1])
        self.assertEqual(set(ring), {a, b, c})

    def test_stitch_goes_both_ways_and_stops_at_a_crossing(self):
        ways = [[(1.0, 0.0), (2.0, 0.0)], [(0.0, 0.0), (1.0, 0.0)], [(2.0, 0.0), (3.0, 0.0)], [(2.0, 0.0), (2.0, 1.0)]]
        self.assertEqual(sorted(len(x) for x in m.stitch(ways)), [2, 2, 3])

    def test_simplify_keeps_within_the_tolerance(self):
        line = [(45 + i / 1000, 40.4 + math.sin(i / 20) / 100) for i in range(400)]
        out = m.simplify(line, 30)
        self.assertLess(len(out), len(line) / 4)
        self.assertEqual((out[0], out[-1]), (line[0], line[-1]))
        xy, short = m.metres(line), m.metres(out)
        for p in xy:
            a, b = short[:-1], short[1:]
            t = np.clip(((p - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
            self.assertLessEqual(np.hypot(*(p - a - t[:, None] * (b - a)).T).min(), 30.001)

    def test_a_closed_ring_does_not_collapse(self):
        ring = [(45 + math.cos(t) / 10, 40.4 + math.sin(t) / 10) for t in np.linspace(0, 2 * math.pi, 200)]
        ring[-1] = ring[0]
        self.assertGreater(len(m.simplify(ring, 50)), 8)

    def test_clip_and_quantise(self):
        parts = m.clip([(0, 0), (1, 1), (9, 9), (2, 2), (3, 3)], (0, 0, 5, 5))
        self.assertEqual(parts, [[(0, 0), (1, 1)], [(2, 2), (3, 3)]])
        self.assertEqual(m.quantise([(1.00001, 2), (1.00002, 2), (1.1, 2)], 3), [[1.0, 2], [1.1, 2]])


class Relief(unittest.TestCase):
    def test_voids_are_filled_from_the_neighbours(self):
        dem = np.full((5, 5), 100, dtype=np.int16)
        dem[2, 1:4] = -32768
        self.assertTrue((m.fill_voids(dem) == 100).all())
        with self.assertRaises(ValueError):
            m.fill_voids(np.full((2, 2), -32768, dtype=np.int16))

    def test_light_comes_from_the_north_west(self):
        y, x = np.mgrid[0:50, 0:50] * 30.0
        flat = m.hillshade(np.zeros((50, 50)), 30, 30)
        self.assertAlmostEqual(float(flat[5, 5]), math.sin(math.radians(45)))
        # Rises to the south-east: the slope looks at the light.
        self.assertGreater(m.hillshade((x + y) * 0.3, 30, 30)[25, 25], flat[25, 25])
        self.assertLess(m.hillshade(-(x + y) * 0.3, 30, 30)[25, 25], flat[25, 25])

    def test_mercator_rows_go_north_to_south_inside_the_frame(self):
        rows = m.mercator_rows(40, 41, 100)
        self.assertTrue((np.diff(rows) < 0).all())
        self.assertTrue(40 < rows[-1] < rows[0] < 41)


class Built(unittest.TestCase):
    """The files in the repository are what the page expects."""

    def setUp(self):
        self.base = json.loads((DATA / "base.json").read_text())["features"]
        self.contours = json.loads((DATA / "contours.json").read_text())["features"]

    def test_the_lake_is_where_it_is(self):
        [lake] = [f for f in self.base if f["properties"]["k"] == "lake"]
        ring = np.array(lake["geometry"]["coordinates"][0])
        self.assertEqual(ring[0].tolist(), ring[-1].tolist())
        x, y = m.metres(ring.tolist()).T
        area = abs(np.dot(x[:-1], y[1:]) - np.dot(x[1:], y[:-1])) / 2e6
        self.assertTrue(1200 < area < 1320, area)  # km²

    def test_all_layers_are_there(self):
        self.assertEqual({f["properties"]["k"] for f in self.base}, {"lake", "water", "river", "road"})

    def test_contours_are_every_100_m(self):
        self.assertTrue(self.contours)
        self.assertEqual({f["properties"]["h"] % 100 for f in self.contours}, {0})

    def test_the_whole_map_stays_light(self):
        import gzip

        size = sum(len(gzip.compress((DATA / n).read_bytes(), 6)) for n in ("base.json", "contours.json"))
        size += sum((DATA / n).stat().st_size for n in ("relief.webp", "relief-small.webp"))
        self.assertLessEqual(size, 1_500_000)


if __name__ == "__main__":
    unittest.main()
