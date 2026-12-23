"""저장된 실험 1~3의 통계가 원본 CSV와 맞는지 확인합니다.

실행: py -m unittest discover tests
"""

import math
import sys
import unittest
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from algorithms import saved_results as saved  # noqa: E402
from algorithms.stats import holm, mean_interval, sign_test, t_value  # noqa: E402


class StatsTest(unittest.TestCase):
    def test_known_values(self):
        for df, expected in ((5, 2.5706), (9, 2.2622), (29, 2.0452), (1000, 1.9623)):  # t분포표
            self.assertAlmostEqual(t_value(df), expected, delta=0.003)
        self.assertEqual([round(p, 3) for p in holm([0.01, 0.04, 0.03, 0.5])], [0.04, 0.09, 0.09, 0.5])
        self.assertAlmostEqual(sign_test(8, 2), 2 * (1 + 10 + 45) / 1024)
        interval = mean_interval([1, 2, 3, 4, 5, 6])
        self.assertAlmostEqual(interval["high"] - 3.5, 2.5706 * math.sqrt(3.5 / 6), delta=0.005)


class SavedResultsTest(unittest.TestCase):
    """먼저 만들어 둔 요약 CSV를 원본에서 다시 계산해 확인합니다."""

    def test_exp1_summary(self):
        groups = saved.group_by(saved.read("exp1_raw.csv"), "지도", "크기")
        for row in saved.read("exp1_summary.csv"):
            group = groups[row["지도"], row["크기"]]
            for name in saved.ASTAR_KINDS:
                ratios = [r["다익스트라 ms"] / r[f"{name} ms"] for r in group]
                self.assertAlmostEqual(row[f"{name} 속도 배율"], median(ratios), delta=0.0051)
                self.assertEqual(row[f"{name} 더 빠른 지도"], f"{sum(x > 1 for x in ratios)}/{len(group)}")

    def test_exp2_summary(self):
        groups = saved.group_by(saved.read("exp2_raw.csv"), "단계", *saved.CONDITIONS)
        rows = saved.read("exp2_summary.csv")
        self.assertEqual(len(groups), len(rows))
        for row in rows:
            costs = [r["비용"] for r in groups[tuple(row[c] for c in ("단계", *saved.CONDITIONS))]]
            self.assertAlmostEqual(row["평균 비용"], mean(costs), delta=0.0051)
            self.assertEqual(row["최소비용 도달"], f"{sum(abs(c - 30.2) < 1e-6 for c in costs)}/30")

    def test_exp3_summary(self):
        groups = saved.group_by(saved.read("exp3_random_raw.csv"), "지도", "전환 비용")
        for row in saved.read("exp3_random_summary.csv"):
            group = groups[row["지도"], row["전환 비용"]]
            self.assertEqual(row["같은 경로"], f"{sum(r['같은 경로'] == 'O' for r in group)}/30")
            self.assertAlmostEqual(row["평균 전환 횟수"], mean(r["다익스트라 전환"] for r in group), delta=0.051)

    def test_every_condition_is_reported(self):
        experiments = {e["id"]: e for e in saved.analyze()["experiments"]}
        sizes = {t["name"]: len(t["rows"]) for e in experiments.values() for t in e["tables"]}
        self.assertEqual(sizes, {"exp1_stats": 32, "exp2_stats": 15, "exp2_compare": 11,
                                 "exp2_theory_stats": 5, "exp3_stats": 16, "exp3_maps_stats": 20})
        for experiment in experiments.values():
            for metric in experiment["metrics"]:
                for chart in metric["charts"]:
                    for series in chart["series"]:
                        for p in series["points"]:
                            self.assertLessEqual(p["low"], p["mean"] + 1e-9)
                            self.assertLessEqual(p["mean"], p["high"] + 1e-9)


if __name__ == "__main__":
    unittest.main()
