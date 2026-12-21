"""A* 알고리즘: 지도와 비용을 모두 알고 최소비용 경로를 찾습니다.

    f(칸) = g(칸) + h(칸)
    g: 출발점에서 그 칸까지 실제로 든 비용
    h: 그 칸에서 목적지까지 남은 비용의 추정치 (휴리스틱)

f가 가장 작은 칸부터 확인하며, h가 실제 비용보다 크지 않으므로 결과는 최적입니다.
"""

import heapq
import math
import time

from .grid_map import MIN_CELL_COST


def heuristic(grid, index):
    """남은 길이 모두 가장 싼 칸(선호 구역)이라고 가정한 낙관적 추정 비용."""
    row, col = grid.to_position(index)
    goal_row, goal_col = grid.to_position(grid.goal)
    d_row, d_col = abs(row - goal_row), abs(col - goal_col)
    cheapest = max(MIN_CELL_COST, grid.costs.base * (1 - grid.costs.preferred))
    if grid.costs.diagonal:
        distance = max(d_row, d_col) + (math.sqrt(2) - 1) * min(d_row, d_col)
    else:
        distance = d_row + d_col
    return distance * cheapest


def find_path(grid):
    """(경로, 확장한 칸 수)를 반환합니다. 길이 없으면 경로는 None입니다."""
    best_cost = {grid.start: 0.0}  # 지금까지 찾은 g
    came_from = {}                 # 바로 이전 칸
    closed = set()                 # 확인을 마친 칸
    order = 0                      # f가 같으면 먼저 넣은 칸을 먼저 꺼내기 위한 번호
    queue = [(heuristic(grid, grid.start), order, 0.0, grid.start)]

    while queue:
        _, _, cost, current = heapq.heappop(queue)
        if current in closed:
            continue
        closed.add(current)

        if current == grid.goal:
            return _rebuild_path(came_from, current), len(closed)

        for move in grid.moves[current]:
            new_cost = cost + move.cost
            if new_cost < best_cost.get(move.target, math.inf):
                best_cost[move.target] = new_cost
                came_from[move.target] = current
                order += 1
                priority = new_cost + heuristic(grid, move.target)
                heapq.heappush(queue, (priority, order, new_cost, move.target))

    return None, len(closed)


def _rebuild_path(came_from, index):
    path = [index]
    while index in came_from:
        index = came_from[index]
        path.append(index)
    path.reverse()
    return path


def run(grid):
    """A*를 실행하고 화면에 보낼 결과를 만듭니다."""
    started = time.perf_counter()
    path, expanded = find_path(grid)
    elapsed_ms = (time.perf_counter() - started) * 1000
    if path is None:
        return {"path": [], "metrics": None}
    metrics = grid.summarize_path(path)
    metrics.update(expanded=expanded, time=elapsed_ms)
    return {"path": grid.path_to_json(path), "metrics": metrics}
