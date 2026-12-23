"""대형 복합 도심: 비교용 지도 '복합 도심'(ui/maps.js)을 큰 지도로 확장합니다.

원래 지도처럼 건물 블록 사이로 도로가 이어지고, 그 위에 혼잡·경사·선호 구역이 띠 모양으로 놓입니다.
건물 배치, 구역의 양과 위치, 출발지와 목적지는 모두 시드로 정해지므로 시드가 같으면 같은 지도입니다.
"""

import random

from .grid_map import CROWD, NORMAL, PREFERRED, SLOPE, WALL, Costs, GridMap

KIND = "복합 도심"
COSTS = Costs(base=1, crowd=5, slope=3, preferred=0.4, diagonal=False)

EMPTY_LOT_RATE = 0.4  # 건물이 없는 블록의 비율 (건물 칸이 원래 지도처럼 약 19%가 되는 값)
# 원래 지도 전체 칸에서 각 구역이 차지하는 비율. 지도마다 0.5~1.5배로 달라집니다.
ZONE_RATES = {CROWD: 0.087, SLOPE: 0.057, PREFERRED: 0.073}
MIN_TRIP = 0.5  # 출발지와 목적지 사이의 최소 거리 (지도 한 변에 대한 비율)


def _place_buildings(cells, rng):
    """가로 도로와 건물 줄을 번갈아 놓습니다. 건물 사이가 항상 비어 있어 모든 도로가 이어집니다."""
    size = len(cells)
    top = 1
    while top < size - 1:
        height = rng.choice((2, 2, 3))
        left = rng.randint(1, 3)
        while left < size - 1:
            width = rng.choice((2, 2, 3))
            if rng.random() >= EMPTY_LOT_RATE:
                for row in range(top, min(top + height, size - 1)):
                    for col in range(left, min(left + width, size - 1)):
                        cells[row][col] = WALL
            left += width + rng.randint(1, 3)
        top += height + rng.randint(1, 2)


def _place_zone(cells, kind, target, rng):
    """폭 1~2칸, 길이 2~5칸의 띠를 도로 위에 target칸만큼 놓습니다."""
    size = len(cells)
    # 혼잡은 실제 도시처럼 도심(지도 가운데)에 더 자주 생깁니다.
    position = (lambda: int(rng.triangular(0, size))) if kind == CROWD else (lambda: rng.randrange(size))
    while target > 0:
        row, col = position(), position()
        length, width = rng.randint(2, 5), rng.randint(1, 2)
        rows, cols = (length, width) if rng.random() < 0.5 else (width, length)
        for r in range(row, min(row + rows, size)):
            for c in range(col, min(col + cols, size)):
                if target > 0 and cells[r][c] == NORMAL:
                    cells[r][c] = kind
                    target -= 1


def _nearest_road(cells, row, col):
    size = len(cells)
    return min(
        ((r, c) for r in range(max(0, row - 4), min(size, row + 5))
         for c in range(max(0, col - 4), min(size, col + 5)) if cells[r][c] != WALL),
        key=lambda place: abs(place[0] - row) + abs(place[1] - col),
    )


def _choose_trip(seed):
    """출발지와 목적지의 상대 위치(0~1). 지도 크기와 상관없이 시드로만 정합니다."""
    rng = random.Random(f"도심 위치/{seed}")
    while True:
        r1, c1, r2, c2 = (rng.random() for _ in range(4))
        if abs(r1 - r2) + abs(c1 - c2) >= MIN_TRIP:
            return (r1, c1), (r2, c2)


def random_city(size, seed):
    rng = random.Random(f"{KIND}/{size}/{seed}")
    cells = [[NORMAL] * size for _ in range(size)]
    _place_buildings(cells, rng)
    for kind, rate in ZONE_RATES.items():
        _place_zone(cells, kind, int(size * size * rate * rng.uniform(0.5, 1.5)), rng)
    start, goal = (
        _nearest_road(cells, int(row * size), int(col * size)) for row, col in _choose_trip(seed)
    )
    for row, col in (start, goal):
        cells[row][col] = NORMAL
    return GridMap(cells, start, goal, COSTS)
