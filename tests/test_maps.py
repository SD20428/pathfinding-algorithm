"""비교용 지도(ui/maps.js)가 설명대로 알고리즘의 차이를 보여 주는지 확인합니다.

실행: py -m unittest discover tests
"""

import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from algorithms import astar, bfs, dijkstra, repeat_experiment  # noqa: E402
from algorithms.grid_map import Costs, GridMap  # noqa: E402
from algorithms.q_learning import Settings  # noqa: E402

KINDS = {".": 0, "S": 0, "G": 0, "#": 1, "C": 2, "L": 3, "P": 4}
DEFAULT_COSTS = Costs(base=1, crowd=5, slope=3, preferred=0.4, diagonal=False)
DEFAULT_SETTINGS = Settings(0.4, 0.92, 0.8, 0.995, 5000, 300, 100)


def read_maps():
    source = (ROOT / "ui" / "maps.js").read_text(encoding="utf-8")
    found = re.findall(r"id: '(\w+)'.*?rows: `(.*?)`", source, re.DOTALL)
    return {map_id: text.split() for map_id, text in found}


def to_grid(rows):
    def find(mark):
        return next((r, row.index(mark)) for r, row in enumerate(rows) if mark in row)

    cells = [[KINDS[mark] for mark in row] for row in rows]
    return GridMap(cells, find("S"), find("G"), DEFAULT_COSTS)


MAPS = read_maps()


class ComparisonMapTest(unittest.TestCase):
    def measure(self, map_id):
        grid = to_grid(MAPS[map_id])
        return [module.run(grid)["metrics"] for module in (bfs, dijkstra, astar)]

    def test_format(self):
        self.assertEqual(set(MAPS), {"open", "cost", "trap", "maze", "city"})
        for map_id, rows in MAPS.items():
            with self.subTest(map_id):
                text = "".join(rows)
                self.assertTrue(6 <= len(rows) <= 20 and 6 <= len(rows[0]) <= 20)
                self.assertEqual({len(row) for row in rows}, {len(rows[0])})
                self.assertLessEqual(set(text), set(KINDS))
                self.assertEqual((text.count("S"), text.count("G")), (1, 1))

    def test_open_shows_astar_efficiency(self):
        b, d, a = self.measure("open")
        self.assertEqual(b["cost"], a["cost"])
        self.assertLess(a["expanded"], d["expanded"] / 2)

    def test_cost_shows_bfs_limit(self):
        b, _, a = self.measure("cost")
        self.assertLess(b["steps"], a["steps"])
        self.assertGreater(b["cost"], a["cost"] * 1.5)

    def test_trap_weakens_astar(self):
        _, d, a = self.measure("trap")
        self.assertLess(a["expanded"], d["expanded"])
        self.assertGreater(a["expanded"], d["expanded"] * 0.8)

    def test_maze_has_one_answer(self):
        b, d, a = self.measure("maze")
        self.assertEqual(b["steps"], d["steps"])
        self.assertEqual(b["steps"], a["steps"])

    def test_city_shows_q_learning_limit(self):
        result = repeat_experiment.run(to_grid(MAPS["city"]), DEFAULT_SETTINGS, 2026, 5)
        self.assertEqual(result["failures"], 0)
        self.assertGreater(result["stats"]["mean"], result["astar"]["metrics"]["cost"])


if __name__ == "__main__":
    unittest.main()
