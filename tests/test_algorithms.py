"""파이썬 계산 결과가 기존 HTML(JavaScript) 버전과 같은지 확인합니다.

실행: py -m unittest discover tests
expected.json은 기존 '알고리즘 비교.html'의 코드를 실행해 얻은 결과입니다.
"""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import server  # noqa: E402

CASES = json.loads(Path(__file__).with_name("expected.json").read_text(encoding="utf-8"))


class SameAsOriginalTest(unittest.TestCase):
    def assert_same(self, actual, expected, where=""):
        """소수는 아주 작은 계산 오차만 허용하고 나머지는 완전히 같아야 합니다."""
        if isinstance(expected, dict):
            for key, value in expected.items():
                self.assert_same(actual[key], value, f"{where}.{key}")
        elif isinstance(expected, list):
            self.assertEqual(len(actual), len(expected), where)
            for i, value in enumerate(expected):
                self.assert_same(actual[i], value, f"{where}[{i}]")
        elif expected is None:
            self.assertIsNone(actual, where)
        else:
            self.assertAlmostEqual(actual, expected, places=9, msg=where)

    def test_astar(self):
        for case in CASES:
            with self.subTest(case["name"]):
                self.assert_same(server.handle_astar(case["input"]), case["astar"])

    def test_q_learning(self):
        for case in CASES:
            with self.subTest(case["name"]):
                self.assert_same(server.handle_q_learning(case["input"]), case["qLearning"])

    def test_repeat(self):
        for case in CASES:
            with self.subTest(case["name"]):
                result = server.handle_repeat({**case["input"], "repeats": 2})
                self.assertEqual(result["count"], 2)
                self.assert_same(result["astar"], case["astar"])


if __name__ == "__main__":
    unittest.main()
