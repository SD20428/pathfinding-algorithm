"""대형 복합 도심에서 시드를 1만 개 이상 바꿔 가며 BFS, 다익스트라, A*를 비교하고 전부 CSV에 저장합니다.

실행: py -m algorithms.city_experiment [시드 개수] [지도 크기]     (기본: 10000 100)

시드 하나가 CSV의 한 줄입니다. 중간에 멈춰도 저장된 시드는 건너뛰고 이어서 실행합니다.
Q-learning은 큰 지도에서 학습이 너무 오래 걸려 제외합니다. 이 도심에는 선호 구역이 있어
A*의 기본 추정과 맞춤 추정이 같은 값이므로 기본 추정만 실행합니다.
"""

import csv
import sys
import time
from pathlib import Path

from . import large_grid
from .city_map import random_city
from .grid_map import CROWD, PREFERRED, SLOPE, WALL
from .stats import histogram, percentile, ratio_interval, share_interval, sign_test

FOLDER = Path(__file__).resolve().parent.parent / "experiments" / "results"
DEFAULT_COUNT, MAX_COUNT = 10_000, 100_000
SIZES = (50, 100, 200)
REPEATS = 3  # 지도마다 시간을 재는 횟수 (중앙값을 사용)
METHODS = {"b": "BFS", "d": "다익스트라", "a": "A*"}
COLUMNS = ["시드", "직선거리", "건물 비율", "혼잡 비율", "경사 비율", "선호 비율"] + [
    f"{name} {item}" for name in METHODS.values() for item in ("비용", "이동 횟수", "확장", "ms")
]


def csv_path(size):
    if size not in SIZES:
        raise ValueError(f"지도 크기는 {SIZES} 중에서 고르세요.")
    return FOLDER / f"city_{size}.csv"


def run_seed(size, seed):
    """시드 하나를 실행합니다. 시드는 1부터 세며, 화면의 '지도 번호'와 같습니다."""
    grid = random_city(size, seed - 1)
    outcome, times = large_grid.measure(grid, REPEATS, METHODS)
    (r1, c1), (r2, c2) = grid.to_position(grid.start), grid.to_position(grid.goal)
    row = [seed, abs(r1 - r2) + abs(c1 - c2)]
    row += [round(grid.cells.count(kind) / size ** 2, 4) for kind in (WALL, CROWD, SLOPE, PREFERRED)]
    for key in METHODS:
        path, expanded = outcome[key]
        metrics = grid.summarize_path(path)
        row += [round(metrics["cost"], 4), metrics["steps"], expanded, round(times[key], 4)]
    return row


def load(size):
    """저장된 결과를 시드 순서로 읽습니다. 쓰다가 끊긴 줄과 중복된 시드는 버립니다."""
    path = csv_path(size)
    rows = {}
    if path.exists():
        content = path.read_bytes()
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:  # 한국어 엑셀에서 CSV로 저장하면 인코딩이 CP949로 바뀝니다.
            text = content.decode("cp949")
        complete = text[:text.rfind("\n") + 1]
        for line in csv.DictReader(complete.splitlines()):
            try:
                row = {name: float(line[name]) for name in COLUMNS}
            except (KeyError, TypeError, ValueError):
                continue
            rows.setdefault(int(row["시드"]), row)
    return [rows[seed] for seed in sorted(rows)]


def run(count, size, on_progress=lambda done: None, should_stop=lambda: False):
    """시드 1~count 중 저장되지 않은 것만 실행하고 한 줄씩 저장합니다."""
    path = csv_path(size)
    path.parent.mkdir(parents=True, exist_ok=True)
    saved = {int(row["시드"]) for row in load(size)}
    if path.exists():
        content = path.read_bytes()
        if not content.endswith(b"\n"):  # 쓰다가 끊긴 마지막 줄을 지웁니다.
            path.write_bytes(content[:content.rfind(b"\n") + 1])
    is_new = not path.exists() or path.stat().st_size == 0
    with open(path, "a", encoding="utf-8", newline="") as file:
        writer = csv.writer(file)
        if is_new:
            file.write("\ufeff")  # 엑셀에서 한글이 깨지지 않게 합니다.
            writer.writerow(COLUMNS)
        for seed in range(1, count + 1):
            if should_stop():
                break
            if seed in saved:
                continue
            writer.writerow(run_seed(size, seed))
            file.flush()
            saved.add(seed)
            on_progress(len(saved))


# ---------- 통계 분석 ----------

def analyze(size):
    rows = load(size)
    n = len(rows)
    result = {"size": size, "count": n, "file": f"experiments/results/{csv_path(size).name}"}
    if n < 2:
        return result

    def column(name):
        return [row[name] for row in rows]

    def ratios(top, bottom, group=rows):
        return [row[top] / row[bottom] for row in group]

    result["methods"] = {}
    for key, name in METHODS.items():
        result["methods"][key] = {}
        for item in ("비용", "확장", "ms"):
            ordered = sorted(column(f"{name} {item}"))
            result["methods"][key][item] = {
                "mean": sum(ordered) / n,
                "p5": percentile(ordered, 0.05),
                "median": percentile(ordered, 0.5),
                "p95": percentile(ordered, 0.95),
            }

    speed = ratios("다익스트라 ms", "A* ms")
    expanded = ratios("다익스트라 확장", "A* 확장")
    extra = ratios("BFS 비용", "다익스트라 비용")
    wins, losses = sum(x > 1 for x in speed), sum(x < 1 for x in speed)
    result["speed"] = {**ratio_interval(speed), "wins": share_interval(wins, n), "p": sign_test(wins, losses),
                       "histogram": histogram(speed)}
    result["expanded"] = {**ratio_interval(expanded), "histogram": histogram(expanded)}
    bfs_optimal = sum(x < 1 + 1e-6 for x in extra)
    result["bfsCost"] = {**ratio_interval(extra), "optimal": share_interval(bfs_optimal, n),
                         "histogram": histogram(extra)}
    result["costMismatch"] = sum(abs(r["다익스트라 비용"] - r["A* 비용"]) > 1e-3 for r in rows)

    # 이동 거리별 배율: 지도 한 변에 대한 직선거리로 나눕니다.
    result["byDistance"] = []
    edges = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 2.01]
    for low, high in zip(edges, edges[1:]):
        # 가까운 도로로 옮기면서 0.5보다 조금 짧아진 경우도 첫 구간에 넣습니다.
        group = [r for r in rows if (low <= r["직선거리"] / size or low == edges[0]) and r["직선거리"] / size < high]
        if len(group) >= 2:
            result["byDistance"].append({
                "label": f"{round(low * size)}~{round(min(high, 2) * size)}", "count": len(group),
                "speed": ratio_interval(ratios("다익스트라 ms", "A* ms", group)),
                "expanded": ratio_interval(ratios("다익스트라 확장", "A* 확장", group)),
            })

    # 시드 수에 따른 신뢰구간: 앞에서부터 k개만 썼을 때의 결과
    steps = [k for k in (10, 30, 100, 300, 1000, 3000, 10_000, 30_000, 100_000) if k < n] + [n]
    result["convergence"] = [{"count": k, **ratio_interval(speed[:k])} for k in steps]
    return result


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    count = int(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_COUNT
    size = int(sys.argv[2]) if len(sys.argv) > 2 else 100
    if not 1 <= count <= MAX_COUNT:
        sys.exit(f"시드 개수는 1~{MAX_COUNT}로 정하세요.")
    started = time.time()

    def show(done):
        if done % 100 == 0:
            print(f"{done}/{count} 저장 ({time.time() - started:.0f}초)", flush=True)

    run(count, size, show)
    print(f"완료: {csv_path(size)}")


if __name__ == "__main__":
    main()
