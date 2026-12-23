// 대형 그리드: 큰 무작위 지도에서 BFS, 다익스트라, A*의 탐색 범위와 시간을 비교합니다.
// Q-learning은 칸마다 여러 번 방문해야 학습할 수 있어 큰 지도에서는 너무 오래 걸리므로 제외합니다.

import * as astar from './astar.js';
import * as bfs from './bfs.js';
import * as cityMap from './city-map.js';
import * as dijkstra from './dijkstra.js';
import { CROWD, GridMap, NORMAL, PREFERRED, SLOPE, WALL } from './grid-map.js';
import { InputError } from './input-error.js';
import { MapRandom } from './map-random.js';
import { measureTime } from './search-runner.js';

const COSTS = { base: 1, crowd: 5, slope: 3, preferred: 0.4, diagonal: false };

// 지도의 종류: [장애물 비율, 장애물이 아닌 칸에 고르게 섞는 구역]
export const MAP_KINDS = {
  평지: [0, [NORMAL]],
  '장애물 20%': [0.2, [NORMAL]],
  '비용 혼합(선호 없음)': [0.2, [NORMAL, CROWD, SLOPE]],
  '비용 혼합(선호 있음)': [0.2, [NORMAL, CROWD, SLOPE, PREFERRED]],
};
const [MIN_SIZE, MAX_SIZE] = [20, 200];
const REPEATS = 5; // 같은 지도에서 시간을 재는 횟수 (중앙값을 사용)

// 왼쪽에서 출발해 오른쪽에 도착하는 무작위 지도. 길이 없으면 다시 만듭니다.
// 출발지와 목적지의 상대 위치는 seed로만 정합니다. 따라서 seed가 같으면 두 지점의 거리가
// 지도 크기에 비례하고, 크기별 비교에 위치 차이가 섞이지 않습니다.
export function randomMap(kind, size, seed) {
  if (!(kind in MAP_KINDS || kind === cityMap.KIND) || !(size >= MIN_SIZE && size <= MAX_SIZE)) {
    throw new InputError(`지도 종류를 확인하고 크기를 ${MIN_SIZE}~${MAX_SIZE}로 정하세요.`);
  }
  if (kind === cityMap.KIND) return cityMap.randomCity(size, seed);
  const [wallRate, zones] = MAP_KINDS[kind];
  const rng = new MapRandom(`${kind}/${size}/${seed}`);
  const places = new MapRandom(`위치/${seed}`);
  const start = [Math.floor(size * places.below(10) / 10), Math.floor(size / 10)];
  const goal = [Math.floor(size * places.below(10) / 10), Math.floor(size * 9 / 10)];
  for (;;) {
    const cells = Array.from({ length: size }, () =>
      Array.from({ length: size }, () => (rng.random() < wallRate ? WALL : rng.choice(zones))));
    for (const [row, col] of [start, goal]) cells[row][col] = NORMAL;
    const grid = new GridMap(cells, start, goal, COSTS);
    if (bfs.findPath(grid).path) return grid;
  }
}

// 지도에 실제로 있는 가장 싼 칸을 기준으로 추정하는 휴리스틱을 만듭니다.
// 기본 휴리스틱은 선호 구역이 없는 지도에서도 모든 칸이 선호 구역이라고 가정합니다.
function fittedHeuristic(grid) {
  let cheapest = Infinity;
  grid.cells.forEach((kind, i) => {
    if (kind !== WALL) cheapest = Math.min(cheapest, grid.enterCost(i));
  });
  const [goalRow, goalCol] = grid.toPosition(grid.goal);
  const { cols } = grid;
  return (_, index) => (Math.abs(Math.floor(index / cols) - goalRow) + Math.abs(index % cols - goalCol)) * cheapest;
}

const SEARCHES = {
  b: bfs.findPath,
  d: dijkstra.findPath,
  a: (grid, trace) => astar.findPath(grid, trace),
  // 가장 싼 칸을 찾는 준비 시간도 측정에 포함합니다.
  f: (grid, trace) => astar.findPath(grid, trace, fittedHeuristic(grid)),
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

// 같은 지도에서 방법들을 실행해 { 방법: { path, expanded, time: 시간 중앙값 ms } }를 반환합니다.
export function measure(grid, repeats = REPEATS, names = Object.keys(SEARCHES)) {
  const times = Object.fromEntries(names.map(name => [name, []]));
  const outcome = {};
  // 방법을 번갈아 실행하고 순서도 돌려, 기기 상태나 실행 순서가 한 방법에만 영향을 주지 않게 합니다.
  for (let turn = 0; turn < repeats; turn++) {
    const shift = turn % names.length;
    for (const name of [...names.slice(shift), ...names.slice(0, shift)]) {
      const { result, ms } = measureTime(() => SEARCHES[name](grid));
      outcome[name] = result;
      times[name].push(ms);
    }
  }
  return Object.fromEntries(names.map(name => [name, { ...outcome[name], time: median(times[name]) }]));
}

// detail이 true면 지도, 경로, 칸을 확인한 순서까지 보냅니다.
export function run(kind, size, seed, detail) {
  const grid = randomMap(kind, size, seed);
  const results = {};
  for (const [name, { path, expanded, time }] of Object.entries(measure(grid))) {
    results[name] = { ...grid.summarizePath(path), expanded, time };
    if (detail) {
      const trace = [];
      SEARCHES[name](grid, trace);
      Object.assign(results[name], { path, trace });
    }
  }
  if (!detail) return { results };
  return { size, cells: grid.cells, start: grid.start, goal: grid.goal, results };
}
