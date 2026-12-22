"""BFS와 다익스트라가 A*와 비교해 이론대로 동작하는지 확인합니다.

실행: py -m unittest discover tests
"""

import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from algorithms import astar, bfs, dijkstra  # noqa: E402
from algorithms.grid_map import CROWD, NORMAL, PREFERRED, SLOPE, WALL, Costs, GridMap  # noqa: E402


def random_grids(kinds, diagonals=(False, True), count=100):
    rng = random.Random(2026)
    for i in range(count):
        cells = [[rng.choice(kinds) for _ in range(12)] for _ in range(10)]
        cells[0][0] = cells[9][11] = NORMAL
        costs = Costs(base=1, crowd=5, slope=3, preferred=0.4, diagonal=diagonals[i % len(diagonals)])
        yield GridMap(cells, (0, 0), (9, 11), costs)


class SearchTest(unittest.TestCase):
    def test_compare_on_random_maps(self):
        solved = 0
        for grid in random_grids([NORMAL, NORMAL, WALL, CROWD, SLOPE, PREFERRED]):
            a, b, d = (module.run(grid)["metrics"] for module in (astar, bfs, dijkstra))
            if a is None:
                self.assertIsNone(b)
                self.assertIsNone(d)
                continue
            solved += 1
            self.assertAlmostEqual(d["cost"], a["cost"])            # 둘 다 최소비용
            self.assertLessEqual(a["expanded"], d["expanded"])      # A*가 더 적게 확인
            self.assertLessEqual(b["steps"], a["steps"])            # BFS는 이동 횟수가 최소
            self.assertGreaterEqual(b["cost"], a["cost"] - 1e-9)    # 비용은 A*보다 작을 수 없음
        self.assertGreater(solved, 20)

    def test_bfs_is_optimal_when_costs_are_equal(self):
        for grid in random_grids([NORMAL, NORMAL, NORMAL, WALL], diagonals=(False,)):
            a, b = astar.run(grid)["metrics"], bfs.run(grid)["metrics"]
            self.assertEqual(a and a["cost"], b and b["cost"])

    def test_bfs_ignores_cost(self):
        cells = [[NORMAL, CROWD, NORMAL], [NORMAL, NORMAL, NORMAL]]
        grid = GridMap(cells, (0, 0), (0, 2), Costs(1, 5, 3, 0.4, False))
        self.assertEqual(bfs.run(grid)["metrics"]["cost"], 7)       # 혼잡 칸을 통과
        self.assertEqual(dijkstra.run(grid)["metrics"]["cost"], 4)  # 돌아가는 길

    def test_blocked(self):
        grid = GridMap([[NORMAL, WALL, NORMAL]], (0, 0), (0, 2), Costs(1, 5, 3, 0.4, False))
        for module in (bfs, dijkstra):
            self.assertEqual(module.run(grid), {"path": [], "metrics": None})


if __name__ == "__main__":
    unittest.main()
