// 대형 복합 도심: 비교용 지도 '복합 도심'(ui/maps.js)을 큰 지도로 확장합니다.
// 원래 지도처럼 건물 블록 사이로 도로가 이어지고, 그 위에 혼잡·경사·선호 구역이 띠 모양으로 놓입니다.
// 건물 배치, 구역의 양과 위치, 출발지와 목적지는 모두 시드로 정해지므로 시드가 같으면 같은 지도입니다.

import { CROWD, GridMap, NORMAL, PREFERRED, SLOPE, WALL } from './grid-map.js';
import { MapRandom } from './map-random.js';

export const KIND = '복합 도심';
const COSTS = { base: 1, crowd: 5, slope: 3, preferred: 0.4, diagonal: false };

const EMPTY_LOT_RATE = 0.4; // 건물이 없는 블록의 비율 (건물 칸이 원래 지도처럼 약 19%가 되는 값)
// 원래 지도 전체 칸에서 각 구역이 차지하는 비율. 지도마다 0.5~1.5배로 달라집니다.
const ZONE_RATES = [[CROWD, 0.087], [SLOPE, 0.057], [PREFERRED, 0.073]];
const MIN_TRIP = 0.5; // 출발지와 목적지 사이의 최소 거리 (지도 한 변에 대한 비율)

// 가로 도로와 건물 줄을 번갈아 놓습니다. 건물 사이가 항상 비어 있어 모든 도로가 이어집니다.
function placeBuildings(cells, rng) {
  const size = cells.length;
  let top = 1;
  while (top < size - 1) {
    const height = rng.choice([2, 2, 3]);
    let left = rng.integer(1, 3);
    while (left < size - 1) {
      const width = rng.choice([2, 2, 3]);
      if (rng.random() >= EMPTY_LOT_RATE) {
        for (let row = top; row < Math.min(top + height, size - 1); row++) {
          for (let col = left; col < Math.min(left + width, size - 1); col++) cells[row][col] = WALL;
        }
      }
      left += width + rng.integer(1, 3);
    }
    top += height + rng.integer(1, 2);
  }
}

// 폭 1~2칸, 길이 2~5칸의 띠를 도로 위에 target칸만큼 놓습니다.
function placeZone(cells, kind, target, rng) {
  const size = cells.length;
  // 혼잡은 실제 도시처럼 도심(지도 가운데)에 더 자주 생깁니다.
  const position = () => (kind === CROWD ? Math.floor(rng.triangular(0, size)) : rng.below(size));
  while (target > 0) {
    const [row, col] = [position(), position()];
    const [length, width] = [rng.integer(2, 5), rng.integer(1, 2)];
    const [rows, cols] = rng.random() < 0.5 ? [length, width] : [width, length];
    for (let r = row; r < Math.min(row + rows, size); r++) {
      for (let c = col; c < Math.min(col + cols, size); c++) {
        if (target > 0 && cells[r][c] === NORMAL) {
          cells[r][c] = kind;
          target--;
        }
      }
    }
  }
}

function nearestRoad(cells, row, col) {
  const size = cells.length;
  let best = null;
  let bestDistance = Infinity;
  for (let r = Math.max(0, row - 4); r < Math.min(size, row + 5); r++) {
    for (let c = Math.max(0, col - 4); c < Math.min(size, col + 5); c++) {
      const distance = Math.abs(r - row) + Math.abs(c - col);
      if (cells[r][c] !== WALL && distance < bestDistance) [best, bestDistance] = [[r, c], distance];
    }
  }
  return best;
}

// 출발지와 목적지의 상대 위치(0~1). 지도 크기와 상관없이 시드로만 정합니다.
function chooseTrip(seed) {
  const rng = new MapRandom(`도심 위치/${seed}`);
  for (;;) {
    const [r1, c1, r2, c2] = Array.from({ length: 4 }, () => rng.random());
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) >= MIN_TRIP) return [[r1, c1], [r2, c2]];
  }
}

export function randomCity(size, seed) {
  const rng = new MapRandom(`${KIND}/${size}/${seed}`);
  const cells = Array.from({ length: size }, () => Array(size).fill(NORMAL));
  placeBuildings(cells, rng);
  for (const [kind, rate] of ZONE_RATES) placeZone(cells, kind, Math.floor(size * size * rate * rng.uniform(0.5, 1.5)), rng);
  const [start, goal] = chooseTrip(seed).map(([row, col]) => nearestRoad(cells, Math.floor(row * size), Math.floor(col * size)));
  for (const [row, col] of [start, goal]) cells[row][col] = NORMAL;
  return new GridMap(cells, start, goal, COSTS);
}
