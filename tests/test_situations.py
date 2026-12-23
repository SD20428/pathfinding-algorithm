"""동적 상황과 대형 그리드가 설명대로 동작하는지 확인합니다.

실행: py -m unittest discover tests
"""

import random
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

from test_maps import DEFAULT_COSTS, DEFAULT_SETTINGS, MAPS, to_grid  # noqa: E402

import server  # noqa: E402
from algorithms import astar, bfs, dijkstra, dynamic, large_grid  # noqa: E402
from algorithms.grid_map import CROWD, PREFERRED, SLOPE, WALL, GridMap  # noqa: E402

SETTINGS = DEFAULT_SETTINGS._replace(episodes=800)
CHANGES = dynamic.Changes(interval=3, count=6, cells=10, relearn=200)


def cost_along(grid, events, agent):
    """화면이 받는 값만으로 이동을 재현해 비용을 다시 계산합니다."""
    kinds = list(grid.cells)
    schedule = dict((e["step"], e["cells"]) for e in events)
    path = [grid.to_index(p["r"], p["c"]) for p in agent["path"]]
    total = 0.0
    for step, (here, there) in enumerate(zip(path, path[1:])):
        for cell in schedule.get(step, []):
            kinds[grid.to_index(cell["r"], cell["c"])] = cell["kind"]
        if here == there:
            continue
        if kinds[there] == WALL:
            raise AssertionError("장애물로 이동했습니다.")
        now = GridMap([kinds[r * grid.cols:(r + 1) * grid.cols] for r in range(grid.rows)],
                      grid.to_position(grid.start), grid.to_position(grid.goal), grid.costs)
        total += next(m.cost for m in now.moves[here] if m.target == there)
    return total


class DynamicTest(unittest.TestCase):
    def test_searches_always_arrive_with_correct_cost(self):
        for map_id, rows in MAPS.items():
            for seed in range(5):
                with self.subTest(map=map_id, seed=seed):
                    grid = to_grid(rows)
                    result = dynamic.run(grid, SETTINGS._replace(episodes=50), CHANGES, seed)
                    for name, agent in result["agents"].items():
                        if name != "q":
                            self.assertTrue(agent["metrics"]["arrived"], name)
                            self.assertEqual(agent["metrics"]["waits"], 0)
                        self.assertAlmostEqual(
                            agent["metrics"]["cost"], cost_along(grid, result["events"], agent))

    def test_costly_cells_on_routes_and_preferred_cells_beside(self):
        for map_id, rows in MAPS.items():
            for seed in range(5):
                with self.subTest(map=map_id, seed=seed):
                    grid = to_grid(rows)
                    routes = [module.find_path(grid)[0][1:] for module in (bfs, astar)]
                    on_route = set(sum(routes, []))
                    changed = dynamic.make_change(grid, routes, 5, random.Random(seed))
                    for index, kind in changed.items():
                        self.assertNotEqual(grid.cells[index], WALL)
                        self.assertNotIn(index, (grid.start, grid.goal))
                        self.assertEqual(index in on_route, kind in (CROWD, SLOPE))
                        near = min(dynamic._distance(grid, index, i) for i in on_route)
                        self.assertLessEqual(near, dynamic.NEAR_DISTANCE)

    def test_every_route_gets_costly_cells(self):
        grid = to_grid(MAPS["open"])
        routes = [[grid.to_index(row, col) for col in range(3, 9)] for row in (0, 3, 8, 11)]
        changed = dynamic.make_change(grid, routes, 10, random.Random(1))
        costly = {i for i, kind in changed.items() if kind != PREFERRED}
        self.assertEqual((len(costly), len(changed)), (6, 10))
        for route in routes:
            self.assertTrue(costly & set(route))

    def test_changes_follow_settings(self):
        grid = to_grid(MAPS["city"])
        first, again, other = (dynamic.run(grid, SETTINGS, CHANGES, seed) for seed in (1, 1, 2))
        self.assertEqual(first["events"], again["events"])
        self.assertNotEqual(first["events"], other["events"])
        self.assertEqual([e["step"] for e in first["events"]], [3, 6, 9, 12, 15, 18])
        for agent in first["agents"].values():
            self.assertEqual([p["step"] for p in agent["plans"]], [0, 3, 6, 9, 12, 15, 18])

    def test_first_plan_matches_static_search(self):
        grid = to_grid(MAPS["city"])
        agents = dynamic.run(grid, SETTINGS, CHANGES, 1)["agents"]
        for name, module in (("b", bfs), ("d", dijkstra), ("a", astar)):
            self.assertEqual(agents[name]["plans"][0]["path"], module.run(grid)["path"])

    def test_relearning_continues_from_old_table(self):
        grid = to_grid(MAPS["open"])
        metrics = dynamic.run(grid, SETTINGS, CHANGES, 3)["agents"]["q"]["metrics"]
        self.assertEqual(metrics["expanded"], 800 + 200 * metrics["replans"])

    def test_no_path(self):
        grid = GridMap([[0, 1, 0]], (0, 0), (0, 2), DEFAULT_COSTS)
        with self.assertRaises(dynamic.NoPathError):
            dynamic.run(grid, SETTINGS, CHANGES, 1)


class LargeGridTest(unittest.TestCase):
    def test_searches_agree(self):
        for kind in large_grid.MAP_KINDS:
            for seed in range(3):
                with self.subTest(kind=kind, seed=seed):
                    data = large_grid.run(kind, 40, seed, True)
                    r = data["results"]
                    self.assertAlmostEqual(r["d"]["cost"], r["a"]["cost"])
                    self.assertAlmostEqual(r["d"]["cost"], r["f"]["cost"])
                    self.assertLessEqual(r["b"]["steps"], r["d"]["steps"])
                    self.assertLessEqual(r["f"]["expanded"], r["a"]["expanded"])
                    self.assertLessEqual(r["a"]["expanded"], r["d"]["expanded"])
                    for result in r.values():
                        self.assertEqual(len(set(result["trace"])), result["expanded"])
                        self.assertEqual((result["path"][0], result["path"][-1]), (data["start"], data["goal"]))

    def test_distance_grows_with_size(self):
        for seed in range(30):
            ratios = set()
            for kind in large_grid.MAP_KINDS:
                for size in (20, 50, 100):
                    grid = large_grid.random_map(kind, size, seed)
                    (r1, c1), (r2, c2) = grid.to_position(grid.start), grid.to_position(grid.goal)
                    ratios.add((abs(r1 - r2) / size, abs(c1 - c2) / size))
            self.assertEqual(len(ratios), 1, seed)

    def test_size_limit(self):
        with self.assertRaises(ValueError):
            server.handle_large({"kind": "평지", "size": 5000, "seed": 0, "detail": False})


if __name__ == "__main__":
    unittest.main()
