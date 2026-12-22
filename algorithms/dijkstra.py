"""다익스트라 알고리즘: 출발점에서 비용이 적게 드는 칸부터 확인합니다.

A*에서 남은 비용의 추정치 h를 항상 0으로 둔 것과 같습니다.
결과는 A*와 똑같이 최적이지만, 목적지 방향을 모르므로 보통 더 많은 칸을 확인합니다.
"""

from . import astar
from .search_runner import run_search


def no_estimate(grid, index):
    return 0.0


def find_path(grid, trace=None):
    """(경로, 확장한 칸 수)를 반환합니다. 길이 없으면 경로는 None입니다."""
    return astar.find_path(grid, estimate=no_estimate, trace=trace)


def run(grid):
    """다익스트라를 실행하고 화면에 보낼 결과를 만듭니다."""
    return run_search(grid, find_path)
