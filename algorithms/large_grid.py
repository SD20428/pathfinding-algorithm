"""대형 그리드: 큰 무작위 지도에서 BFS, 다익스트라, A*의 탐색 범위와 시간을 비교합니다.

Q-learning은 칸마다 여러 번 방문해야 학습할 수 있어 큰 지도에서는 너무 오래 걸리므로 제외합니다.
"""

import random
import time
from statistics import median

from . import astar, bfs, city_map, dijkstra
from .grid_map import CROWD, NORMAL, PREFERRED, SLOPE, WALL, Costs, GridMap

COSTS = Costs(base=1, crowd=5, slope=3, preferred=0.4, diagonal=False)

# 지도의 종류: (장애물 비율, 장애물이 아닌 칸에 고르게 섞는 구역)
MAP_KINDS = {
    "평지": (0.0, [NORMAL]),
    "장애물 20%": (0.2, [NORMAL]),
    "비용 혼합(선호 없음)": (0.2, [NORMAL, CROWD, SLOPE]),
    "비용 혼합(선호 있음)": (0.2, [NORMAL, CROWD, SLOPE, PREFERRED]),
}
MIN_SIZE, MAX_SIZE = 20, 200
REPEATS = 5  # 같은 지도에서 시간을 재는 횟수 (중앙값을 사용)


def random_map(kind, size, seed):
    """왼쪽에서 출발해 오른쪽에 도착하는 무작위 지도. 길이 없으면 다시 만듭니다.

    출발지와 목적지의 상대 위치는 seed로만 정합니다. 따라서 seed가 같으면 두 지점의 거리가
    지도 크기에 비례하고, 크기별 비교에 위치 차이가 섞이지 않습니다.
    """
    if kind not in (*MAP_KINDS, city_map.KIND) or not MIN_SIZE <= size <= MAX_SIZE:
        raise ValueError(f"지도 종류를 확인하고 크기를 {MIN_SIZE}~{MAX_SIZE}로 정하세요.")
    if kind == city_map.KIND:
        return city_map.random_city(size, seed)
    wall_rate, zones = MAP_KINDS[kind]
    rng = random.Random(f"{kind}/{size}/{seed}")
    places = random.Random(f"위치/{seed}")
    start = (size * places.randrange(10) // 10, size // 10)
    goal = (size * places.randrange(10) // 10, size * 9 // 10)
    while True:
        cells = [
            [WALL if rng.random() < wall_rate else rng.choice(zones) for _ in range(size)]
            for _ in range(size)
        ]
        for row, col in (start, goal):
            cells[row][col] = NORMAL
        grid = GridMap(cells, start, goal, COSTS)
        if bfs.find_path(grid)[0]:
            return grid


def fitted_heuristic(grid):
    """지도에 실제로 있는 가장 싼 칸을 기준으로 추정하는 휴리스틱을 만듭니다.

    기본 휴리스틱은 선호 구역이 없는 지도에서도 모든 칸이 선호 구역이라고 가정합니다.
    """
    cheapest = min(grid.enter_cost(i) for i, kind in enumerate(grid.cells) if kind != WALL)
    goal_row, goal_col = grid.to_position(grid.goal)
    cols = grid.cols

    def estimate(_, index):
        return (abs(index // cols - goal_row) + abs(index % cols - goal_col)) * cheapest

    return estimate


SEARCHES = {
    "b": bfs.find_path,
    "d": dijkstra.find_path,
    "a": astar.find_path,
    # 가장 싼 칸을 찾는 준비 시간도 측정에 포함합니다.
    "f": lambda grid, trace=None: astar.find_path(grid, fitted_heuristic(grid), trace),
}


def measure(grid, repeats=REPEATS, names=tuple(SEARCHES)):
    """같은 지도에서 방법들을 실행해 ({방법: (경로, 확장한 칸 수)}, {방법: 시간 중앙값 ms})를 반환합니다."""
    names = list(names)
    times = {name: [] for name in names}
    outcome = {}
    # 방법을 번갈아 실행하고 순서도 돌려, 컴퓨터 상태나 실행 순서가 한 방법에만 영향을 주지 않게 합니다.
    for turn in range(repeats):
        shift = turn % len(names)
        for name in names[shift:] + names[:shift]:
            started = time.perf_counter()
            outcome[name] = SEARCHES[name](grid)
            times[name].append((time.perf_counter() - started) * 1000)
    return outcome, {name: median(values) for name, values in times.items()}


def run(kind, size, seed, detail):
    """detail이 True면 지도, 경로, 칸을 확인한 순서까지 보냅니다."""
    grid = random_map(kind, size, seed)
    outcome, times = measure(grid)
    results = {}
    for name, (path, expanded) in outcome.items():
        results[name] = {**grid.summarize_path(path), "expanded": expanded, "time": times[name]}
        if detail:
            trace = []
            SEARCHES[name](grid, trace=trace)
            results[name].update(path=path, trace=trace)
    if not detail:
        return {"results": results}
    return {"size": size, "cells": grid.cells, "start": grid.start, "goal": grid.goal, "results": results}
