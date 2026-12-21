"""격자 지도와 이동 비용 계산. 모든 알고리즘이 함께 사용합니다.

칸의 위치는 (행, 열) 대신 번호 하나로 나타냅니다.
    칸 번호 = 행 * 열 수 + 열
"""

import math
from typing import NamedTuple

NORMAL, WALL, CROWD, SLOPE, PREFERRED = range(5)

# 행동 번호 = 목록의 순서. 0~3은 상우하좌, 4~7은 대각선입니다.
STRAIGHT_ACTIONS = [(-1, 0), (0, 1), (1, 0), (0, -1)]
DIAGONAL_ACTIONS = [(-1, 1), (1, 1), (1, -1), (-1, -1)]

MIN_CELL_COST = 0.02


class Costs(NamedTuple):
    """화면에서 사용자가 정한 비용 가중치."""

    base: float       # 기본 이동 비용
    crowd: float      # 혼잡 구역 추가 비용
    slope: float      # 경사 구역 추가 비용
    preferred: float  # 선호 구역 비용 감소 비율 (0~1)
    diagonal: bool    # 대각선 이동 허용 여부


class Move(NamedTuple):
    """한 칸에서 할 수 있는 이동 하나."""

    action: int
    target: int  # 도착하는 칸 번호
    cost: float


class GridMap:
    def __init__(self, cells, start, goal, costs):
        self.rows = len(cells)
        self.cols = len(cells[0])
        self.cells = [kind for row in cells for kind in row]
        self.costs = costs
        self.start = self.to_index(*start)
        self.goal = self.to_index(*goal)
        self.actions = STRAIGHT_ACTIONS + (DIAGONAL_ACTIONS if costs.diagonal else [])
        # moves[칸 번호] = 그 칸에서 가능한 이동 목록 (미리 한 번만 계산)
        self.moves = [self._find_moves(i) for i in range(len(self.cells))]

    def to_index(self, row, col):
        if not (0 <= row < self.rows and 0 <= col < self.cols):
            raise ValueError("출발점 또는 목적지가 지도 밖에 있습니다.")
        return row * self.cols + col

    def to_position(self, index):
        return divmod(index, self.cols)

    def enter_cost(self, index):
        """해당 칸에 들어갈 때 드는 비용."""
        kind = self.cells[index]
        cost = self.costs.base
        if kind == CROWD:
            cost += self.costs.crowd
        elif kind == SLOPE:
            cost += self.costs.slope
        elif kind == PREFERRED:
            cost *= 1 - self.costs.preferred
        return max(MIN_CELL_COST, cost)

    def _find_moves(self, index):
        row, col = self.to_position(index)
        moves = []
        for action, (d_row, d_col) in enumerate(self.actions):
            r, c = row + d_row, col + d_col
            if not (0 <= r < self.rows and 0 <= c < self.cols):
                continue
            target = r * self.cols + c
            if self.cells[target] == WALL:
                continue
            distance = math.sqrt(2) if d_row and d_col else 1
            moves.append(Move(action, target, self.enter_cost(target) * distance))
        return moves

    def summarize_path(self, path):
        """경로의 이동 횟수, 누적 비용, 구역별 통과 칸 수를 계산합니다."""
        cost = 0.0
        for here, there in zip(path, path[1:]):
            cost += next(m.cost for m in self.moves[here] if m.target == there)
        kinds = [self.cells[i] for i in path[1:]]  # 출발 칸은 제외
        return {
            "steps": len(path) - 1,
            "cost": cost,
            "crowd": kinds.count(CROWD),
            "slope": kinds.count(SLOPE),
            "preferred": kinds.count(PREFERRED),
        }

    def path_to_json(self, path):
        return [{"r": r, "c": c} for r, c in map(self.to_position, path)]
