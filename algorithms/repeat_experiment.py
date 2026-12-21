"""반복 실험: 시드를 바꿔 가며 Q-learning을 여러 번 학습하고 A*와 비교합니다."""

import math

from . import astar, q_learning

SEED_STEP = 7919  # 실험마다 시드를 이만큼씩 바꿉니다 (소수)


def run(grid, settings, first_seed, count):
    astar_result = astar.run(grid)
    optimal = astar_result["metrics"]["cost"] if astar_result["metrics"] else None

    costs = []
    success_rates = []
    for i in range(count):
        result = q_learning.learn(grid, settings, first_seed + i * SEED_STEP)
        success_rates.append(result["successRate"])
        if result["metrics"]:
            costs.append(result["metrics"]["cost"])

    summary = {
        "count": count,
        "firstSeed": first_seed,
        "lastSeed": first_seed + (count - 1) * SEED_STEP,
        "failures": count - len(costs),
        "successRate": sum(success_rates) / count,
        "optimalCount": 0,
        "stats": None,
        "astar": astar_result,
    }
    if costs:
        mean = sum(costs) / len(costs)
        summary["stats"] = {
            "mean": mean,
            "deviation": math.sqrt(sum((c - mean) ** 2 for c in costs) / len(costs)),
            "min": min(costs),
            "max": max(costs),
        }
        if optimal is not None:
            summary["optimalCount"] = sum(abs(c - optimal) < 1e-6 for c in costs)
    return summary
