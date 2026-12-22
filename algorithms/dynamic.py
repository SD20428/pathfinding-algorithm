"""동적 상황: 이동하는 동안 칸의 비용이 바뀌는 지도에서 네 방법을 비교합니다.

- 네 방법이 같은 지도 위를 동시에 이동하고, 정해진 이동 횟수마다 일부 칸의 구역이 바뀝니다.
- 비용이 오르는 구역(혼잡, 경사)은 네 방법이 앞으로 지나갈 길 위에, 선호 구역은 그 길 옆에 생깁니다.
  한 방법만 불리하지 않도록 네 방법의 길에서 돌아가며 칸을 고릅니다. 장애물은 바뀌지 않습니다.
- BFS, 다익스트라, A*는 지도가 바뀔 때마다 현재 칸에서 경로를 다시 계산합니다.
- Q-learning은 출발 전에 학습하고, 지도가 바뀌면 기존 Q표에 이어서 현재 칸부터 추가로 학습합니다.
"""

import copy
import math
import random
import time
from typing import NamedTuple

from . import astar, bfs, dijkstra, q_learning
from .grid_map import CROWD, PREFERRED, SLOPE, WALL, GridMap

COSTLY_KINDS = [CROWD, SLOPE]
COSTLY_SHARE = 0.6  # 바뀌는 칸 중 비용이 오르는 칸의 비율 (나머지는 선호 구역)
NEAR_DISTANCE = 2   # 선호 구역이 생기는, 경로에서 떨어진 최대 거리(칸)


class Changes(NamedTuple):
    """화면에서 사용자가 정한 변화 조건."""

    interval: int  # 몇 번 이동할 때마다 바뀌는지
    count: int     # 바뀌는 횟수
    cells: int     # 한 번에 바뀌는 칸 수
    relearn: int   # 바뀔 때마다 Q-learning이 추가로 학습하는 에피소드 수


class NoPathError(Exception):
    """처음 지도에서 목적지까지 갈 수 없는 경우."""


# ---------- 지도의 변화 만들기 ----------

def _distance(grid, a, b):
    (row_a, col_a), (row_b, col_b) = grid.to_position(a), grid.to_position(b)
    return max(abs(row_a - row_b), abs(col_a - col_b))


def _pick_costly_cells(grid, routes, amount, fixed, rng):
    """각 방법이 앞으로 지나갈 길에서 돌아가며 아직 비싸지 않은 칸을 고릅니다."""
    waiting = []
    for route in routes:
        cells = [i for i in route if i not in fixed and grid.cells[i] not in COSTLY_KINDS]
        waiting.append(rng.sample(cells, len(cells)))
    rng.shuffle(waiting)

    picked = []
    while len(picked) < amount and any(waiting):
        for cells in waiting:
            while cells and cells[-1] in picked:  # 다른 방법의 길에서 이미 고른 칸
                cells.pop()
            if cells and len(picked) < amount:
                picked.append(cells.pop())
    return picked


def _pick_preferred_cells(grid, routes, costly, amount, fixed, rng):
    """길 위가 아닌 옆 칸 중에서, 비용이 오른 칸에 가까운 곳부터 골라 돌아갈 길을 만듭니다."""
    on_route = {i for route in routes for i in route}
    nearby = [
        i for i, kind in enumerate(grid.cells)
        if kind not in (WALL, PREFERRED) and i not in fixed and i not in on_route
        and any(_distance(grid, i, j) <= NEAR_DISTANCE for j in on_route)
    ]
    rng.shuffle(nearby)
    nearby.sort(key=lambda i: min((_distance(grid, i, j) for j in costly), default=0))
    return nearby[:amount]


def make_change(grid, routes, amount, rng):
    """바뀔 칸을 {칸 번호: 새 종류}로 정합니다. routes는 방법마다 앞으로 지나갈 칸의 목록입니다."""
    fixed = {grid.start, grid.goal}
    costly = _pick_costly_cells(grid, routes, math.ceil(amount * COSTLY_SHARE), fixed, rng)
    preferred = _pick_preferred_cells(grid, routes, costly, amount - math.ceil(amount * COSTLY_SHARE), fixed, rng)
    return {**{i: rng.choice(COSTLY_KINDS) for i in costly}, **{i: PREFERRED for i in preferred}}


def apply_change(grid, changed):
    kinds = [changed.get(i, kind) for i, kind in enumerate(grid.cells)]
    rows = [kinds[r * grid.cols:(r + 1) * grid.cols] for r in range(grid.rows)]
    return GridMap(rows, grid.to_position(grid.start), grid.to_position(grid.goal), grid.costs)


# ---------- 이동하기 ----------

def _from_cell(grid, index):
    """지도는 같고 출발점만 다른 지도."""
    moved = copy.copy(grid)
    moved.start = index
    return moved


def search_planner(find_path):
    """지도가 바뀔 때마다 처음부터 다시 탐색하는 방법."""
    return lambda grid, number: find_path(grid)


def learning_planner(settings, relearn, seed):
    """처음에는 충분히 학습하고, 이후에는 기존 Q표에 이어서 조금만 더 학습하는 방법."""
    q = None

    def plan(grid, number):
        nonlocal q
        episodes = settings.episodes if number == 0 else relearn
        if grid.moves[grid.start]:
            q, _ = q_learning.train(grid, settings._replace(episodes=episodes), seed + number, q)
        return q_learning.extract_path(grid, q, settings.max_steps), episodes

    return plan


class Traveler:
    """한 방법으로 이동하는 이동체. 갈 길을 모르면 다음 변화까지 제자리에서 기다립니다."""

    def __init__(self, grid, plan):
        self.plan = plan
        self.goal = grid.goal
        self.visited = [grid.start]
        self.route = []       # 앞으로 지나갈 칸
        self.plans = []       # 화면에 보낼, 시점마다의 계획
        self.cost = 0.0
        self.moves = 0
        self.expanded = 0     # Q-learning은 학습한 에피소드 수
        self.times = []

    @property
    def arrived(self):
        return self.visited[-1] == self.goal

    def make_plan(self, grid, step):
        cell = self.visited[-1]
        started = time.perf_counter()
        path, amount = self.plan(_from_cell(grid, cell), len(self.plans))
        self.times.append((time.perf_counter() - started) * 1000)
        self.expanded += amount
        self.route = path[1:] if path else []
        self.plans.append({"step": step, "path": grid.path_to_json(path or [])})

    def move(self, grid):
        cell = self.visited[-1]
        if self.route:
            target = self.route.pop(0)
            self.cost += next(m.cost for m in grid.moves[cell] if m.target == target)
            self.moves += 1
            cell = target
        self.visited.append(cell)

    def result(self, grid):
        return {
            "path": grid.path_to_json(self.visited),
            "plans": self.plans,
            "metrics": {
                "arrived": self.arrived,
                "cost": self.cost,
                "steps": self.moves,
                "waits": len(self.visited) - 1 - self.moves,
                "replans": len(self.plans) - 1,
                "expanded": self.expanded,
                "firstTime": self.times[0],
                "replanTime": sum(self.times[1:]),
            },
        }


def run(grid, settings, changes, seed):
    """같은 변화를 겪는 네 방법의 이동 결과."""
    if astar.find_path(grid)[0] is None:
        raise NoPathError
    rng = random.Random(seed)
    travelers = {
        "b": Traveler(grid, search_planner(bfs.find_path)),
        "d": Traveler(grid, search_planner(dijkstra.find_path)),
        "a": Traveler(grid, search_planner(astar.find_path)),
        "q": Traveler(grid, learning_planner(settings, changes.relearn, seed)),
    }
    events = []

    for step in range(settings.max_steps):
        moving = [t for t in travelers.values() if not t.arrived]
        changed = {}
        if step and step % changes.interval == 0 and len(events) < changes.count:
            changed = make_change(grid, [t.route for t in moving if t.route], changes.cells, rng)
            grid = apply_change(grid, changed)
            events.append({"step": step, "cells": [
                {**grid.path_to_json([index])[0], "kind": kind} for index, kind in changed.items()
            ]})
        if step == 0 or changed:
            for traveler in moving:
                traveler.make_plan(grid, step)
        if len(events) == changes.count:
            moving = [t for t in moving if t.route]  # 더 바뀔 일이 없으면 기다려도 소용없음
        if not moving:
            break
        for traveler in moving:
            traveler.move(grid)

    return {"events": events, "agents": {name: t.result(grid) for name, t in travelers.items()}}
