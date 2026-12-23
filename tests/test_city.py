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

from algorithms import bfs, city_experiment as city, city_explore, large_grid  # noqa: E402
from algorithms.city_map import KIND, random_city  # noqa: E402
from algorithms.grid_map import CROWD, PREFERRED, SLOPE, WALL  # noqa: E402
from algorithms.stats import correlation, histogram, t_value  # noqa: E402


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

    def test_reads_and_resumes_file_saved_by_excel(self):
        city.run(5, 50)
        path, rows = city.csv_path(50), city.load(50)
        path.write_bytes(path.read_bytes().decode("utf-8-sig").encode("cp949"))
        self.assertEqual(city.load(50), rows)
        city.run(8, 50)
        self.assertEqual(city.load(50)[:5], rows)
        self.assertEqual(len(city.load(50)), 8)

    def test_explore_agrees_with_rows(self):
        city.run(60, 50)
        rows = city.load(50)
        result = city_explore.explore(50, "직선거리", "시간 배율: 다익스트라 ÷ A*")["relation"]
        self.assertEqual(sum(group["count"] for group in result["groups"]), 60)
        for before, after in zip(result["groups"], result["groups"][1:]):
            self.assertLess(before["to"], after["from"])  # 거리가 같은 시드는 한 묶음에만 있습니다.
        for (seed, x, y), row in zip(result["points"], rows):
            self.assertEqual((seed, x), (row["시드"], row["직선거리"]))
            self.assertAlmostEqual(y, row["다익스트라 ms"] / row["A* ms"], places=3)
        city.run(70, 50)  # 시드가 늘면 기억해 둔 결과를 버리고 다시 읽습니다.
        self.assertEqual(city_explore.explore(50, "직선거리", "시드 수")["count"], 70)

    def test_explore_every_axis(self):
        city.run(12, 50)
        for name in city_explore.VARIABLES:
            with self.subTest(name=name):
                shape = city_explore.explore(50, name, city_explore.COUNT)["distribution"]
                self.assertEqual(sum(shape["histogram"]["counts"]), 12)
                self.assertEqual(sum(g["count"] for g in city_explore.explore(50, name, name)["relation"]["groups"]), 12)
        for x, y in (("없는 항목", "직선거리"), ("시드 수", "직선거리")):
            with self.assertRaises(ValueError):
                city_explore.explore(50, x, y)

    def test_no_result_yet(self):
        self.assertEqual(city_explore.explore(50, "직선거리", "시드 수")["count"], 0)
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

    def test_correlation(self):
        result = correlation([1, 2, 3, 4, 5], [2, 1, 4, 3, 5])
        self.assertAlmostEqual(result["r"], 0.8)
        self.assertAlmostEqual(result["low"], math.tanh(math.atanh(0.8) - 1.959964 / math.sqrt(2)))
        self.assertAlmostEqual(correlation([1, 2, 3, 4], [4, 3, 2, 1])["r"], -1)
        self.assertIsNone(correlation([1, 2, 3, 4], [5, 5, 5, 5]))

    def test_histogram_of_integers_is_even(self):
        shape = histogram(list(range(100)) * 5, step=1)
        self.assertEqual(shape["width"], 3)
        self.assertEqual(set(shape["counts"][1:-1]), {15})


if __name__ == "__main__":
    unittest.main()
