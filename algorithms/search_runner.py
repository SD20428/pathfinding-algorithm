"""지도를 아는 탐색 알고리즘(BFS, 다익스트라, A*)을 같은 방법으로 실행하고 측정합니다."""

import time


def rebuild_path(came_from, index):
    """목적지에서 이전 칸을 거슬러 올라가 출발점부터의 경로를 만듭니다."""
    path = [index]
    while index in came_from:
        index = came_from[index]
        path.append(index)
    path.reverse()
    return path


def run_search(grid, find_path):
    """find_path(grid)를 실행하고 화면에 보낼 결과를 만듭니다.

    find_path는 (경로, 확장한 칸 수)를 반환해야 하며, 길이 없으면 경로는 None입니다.
    """
    started = time.perf_counter()
    path, expanded = find_path(grid)
    elapsed_ms = (time.perf_counter() - started) * 1000
    if path is None:
        return {"path": [], "metrics": None}
    metrics = grid.summarize_path(path)
    metrics.update(expanded=expanded, time=elapsed_ms)
    return {"path": grid.path_to_json(path), "metrics": metrics}
