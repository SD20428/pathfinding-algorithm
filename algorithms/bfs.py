"""BFS(너비 우선 탐색) 알고리즘: 이동 횟수가 가장 적은 경로를 찾습니다.

출발점에서 가까운 칸부터 차례로 확인합니다. 칸의 비용은 보지 않으므로
이동 횟수는 최소지만 누적 비용은 최소가 아닐 수 있습니다.
"""

from collections import deque

from .search_runner import rebuild_path, run_search


def find_path(grid, trace=None):
    """(경로, 확장한 칸 수)를 반환합니다. 길이 없으면 경로는 None입니다."""
    came_from = {}          # 바로 이전 칸
    found = {grid.start}    # 대기열에 넣은 적이 있는 칸
    queue = deque([grid.start])
    expanded = 0

    while queue:
        current = queue.popleft()
        expanded += 1
        if trace is not None:
            trace.append(current)
        if current == grid.goal:
            return rebuild_path(came_from, current), expanded

        for move in grid.moves[current]:
            if move.target not in found:
                found.add(move.target)
                came_from[move.target] = current
                queue.append(move.target)

    return None, expanded


def run(grid):
    """BFS를 실행하고 화면에 보낼 결과를 만듭니다."""
    return run_search(grid, find_path)
