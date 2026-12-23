"""대형 복합 도심의 지도 생성, 저장, 통계 계산을 확인합니다.

실행: py -m unittest discover tests
"""

import math
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from algorithms import bfs, city_experiment as city, large_grid  # noqa: E402
from algorithms.city_map import KIND, random_city  # noqa: E402
from algorithms.grid_map import CROWD, PREFERRED, SLOPE, WALL  # noqa: E402
from algorithms.stats import t_value  # noqa: E402


class CityMapTest(unittest.TestCase):
    def test_same_seed_same_map(self):
        first, again, other = (random_city(50, seed) for seed in (1, 1, 2))
        self.assertEqual((first.cells, first.start, first.goal), (again.cells, again.start, again.goal))
        self.assertNotEqual(first.cells, other.cells)
        self.assertEqual(large_grid.random_map(KIND, 50, 1).cells, first.cells)

    def test_every_road_is_connected(self):
        for size in city.SIZES[:2]:
            for seed in range(30):
                with self.subTest(size=size, seed=seed):
                    grid = random_city(size, seed)
                    reached, waiting = {grid.start}, [grid.start]
                    while waiting:
                        for move in grid.moves[waiting.pop()]:
                            if move.target not in reached:
                                reached.add(move.target)
                                waiting.append(move.target)
                    self.assertEqual(len(reached), len(grid.cells) - grid.cells.count(WALL))
                    self.assertTrue(bfs.find_path(grid)[0])

    def test_composition_matches_original_map(self):
        cells = sum((random_city(100, seed).cells for seed in range(40)), [])
        for kind, share in ((WALL, 0.187), (CROWD, 0.087), (SLOPE, 0.057), (PREFERRED, 0.073)):
            self.assertAlmostEqual(cells.count(kind) / len(cells), share, delta=0.015)


class CityExperimentTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        patch = mock.patch.object(city, "FOLDER", Path(folder.name))
        patch.start()
        self.addCleanup(patch.stop)

    def test_saves_every_seed_and_resumes(self):
        city.run(5, 50)
        path = city.csv_path(50)
        before = path.read_bytes()
        path.write_bytes(before + b"6,50,0.1")  # 쓰다가 끊긴 줄
        self.assertEqual(len(city.load(50)), 5)
        city.run(12, 50)
        self.assertTrue(path.read_bytes().startswith(before))
        self.assertEqual([row["시드"] for row in city.load(50)], list(range(1, 13)))
        self.assertEqual(len(path.read_text(encoding="utf-8-sig").splitlines()), 13)

    def test_analysis_agrees_with_rows(self):
        city.run(150, 50)
        rows, result = city.load(50), city.analyze(50)
        self.assertEqual((result["count"], result["costMismatch"]), (150, 0))
        self.assertEqual(sum(group["count"] for group in result["byDistance"]), 150)
        self.assertEqual(sum(result["speed"]["histogram"]["counts"]), 150)
        self.assertGreaterEqual(result["bfsCost"]["mean"], 1)
        self.assertEqual(result["convergence"][-1]["mean"], result["speed"]["mean"])
        self.assertTrue(all(r["A* 확장"] <= r["다익스트라 확장"] for r in rows))

    def test_no_result_yet(self):
        self.assertEqual(city.analyze(50)["count"], 0)
        with self.assertRaises(ValueError):
            city.analyze(5000)


class StatisticsTest(unittest.TestCase):
    def test_known_values(self):
        for df, expected in ((5, 2.5706), (9, 2.2622), (29, 2.0452)):  # t분포표
            self.assertAlmostEqual(t_value(df), expected, delta=0.003)
        self.assertAlmostEqual(city.ratio_interval([2, 0.5])["mean"], 1)
        wilson = city.share_interval(9, 30)
        self.assertAlmostEqual(wilson["low"], 0.1666, places=3)
        self.assertAlmostEqual(wilson["high"], 0.4788, places=3)
        exact = 2 * sum(math.comb(100, k) for k in range(41)) / 2 ** 100
        self.assertAlmostEqual(city.sign_test(60, 40), exact, delta=0.001)
        self.assertEqual(city.sign_test(50, 50), 1)


if __name__ == "__main__":
    unittest.main()
