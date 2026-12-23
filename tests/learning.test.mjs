// Q-learning, 반복 실험, 동적 상황이 기존 HTML 버전과 파이썬 버전의 결과와 같은지 확인합니다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as astar from '../ui/algorithms/astar.js';
import * as bfs from '../ui/algorithms/bfs.js';
import * as dynamic from '../ui/algorithms/dynamic.js';
import { CROWD, GridMap, PREFERRED, SLOPE, WALL } from '../ui/algorithms/grid-map.js';
import { HANDLERS } from '../ui/algorithms/handlers.js';
import { InputError } from '../ui/algorithms/input-error.js';
import { MapRandom } from '../ui/algorithms/map-random.js';
import * as repeat from '../ui/algorithms/repeat-experiment.js';
import { COSTS, MAPS, SETTINGS, assertSame, readJson, toGrid } from './helpers.mjs';

const python = readJson('expected-python.json');

test('처음 HTML 버전과 같은 결과 (expected.json)', () => {
  for (const { name, input, astar: a, qLearning } of readJson('expected.json')) {
    assertSame(HANDLERS.astar(input), a, name);
    assertSame(HANDLERS.qLearning(input), qLearning, name);
    assertSame(HANDLERS.repeat({ ...input, repeats: 2 }).astar, a, name);
  }
});

test('반복 실험: 파이썬 버전과 같은 결과', () => {
  assertSame(repeat.run(toGrid(MAPS.city), { ...SETTINGS, episodes: 600 }, 2026, 3), python.repeat);
});

test('동적 상황: 파이썬 버전과 같은 결과', () => {
  for (const { map, seed, changes, result } of python.dynamic) {
    assertSame(dynamic.run(toGrid(MAPS[map]), { ...SETTINGS, episodes: 400 }, changes, seed), result, `${map}/${seed}`);
  }
});

test('동적 상황: 비싼 칸은 길 위에, 선호 구역은 길 옆에 생김', () => {
  for (const [map, rows] of Object.entries(MAPS)) {
    for (let seed = 0; seed < 5; seed++) {
      const grid = toGrid(rows);
      const routes = [bfs, astar].map(({ findPath }) => findPath(grid).path.slice(1));
      const onRoute = new Set(routes.flat());
      for (const [index, kind] of dynamic.makeChange(grid, routes, 5, new MapRandom(seed))) {
        assert.notEqual(grid.cells[index], WALL, map);
        assert.ok(index !== grid.start && index !== grid.goal);
        assert.equal(onRoute.has(index), [CROWD, SLOPE].includes(kind));
        assert.ok(kind !== PREFERRED || [...onRoute].some(i => dynamic.distanceBetween(grid, index, i) <= dynamic.NEAR_DISTANCE));
      }
    }
  }
});

test('길이 없거나 출발점이 막힌 지도는 이유를 알려 줌', () => {
  const changes = { interval: 3, count: 6, cells: 10, relearn: 200 };
  assert.throws(() => dynamic.run(new GridMap([[0, 1, 0]], [0, 0], [0, 2], COSTS), SETTINGS, changes, 1), InputError);
  const blocked = { map: { cells: [[0, 1, 0]], start: { r: 0, c: 0 }, goal: { r: 0, c: 2 } }, costs: COSTS, settings: SETTINGS, seed: 1 };
  assert.throws(() => HANDLERS.qLearning(blocked), InputError);
  assert.throws(() => HANDLERS.qLearning({ ...blocked, seed: NaN }), InputError);
  assert.deepEqual(HANDLERS.bfs(blocked), { path: [], metrics: null });
});
