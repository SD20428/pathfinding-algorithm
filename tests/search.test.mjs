// BFS, 다익스트라, A*와 비교용 지도, 대형 그리드를 확인합니다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as astar from '../ui/algorithms/astar.js';
import * as bfs from '../ui/algorithms/bfs.js';
import * as dijkstra from '../ui/algorithms/dijkstra.js';
import { DEFAULT_COSTS, GridMap } from '../ui/algorithms/grid-map.js';
import { InputError } from '../ui/algorithms/input-error.js';
import * as largeGrid from '../ui/algorithms/large-grid.js';
import { COSTS, MAPS, assertSame, readJson, toGrid } from './helpers.mjs';

const python = readJson('expected-python.json');

function solve(grid) {
  return [bfs, dijkstra, astar].map(({ findPath }) => {
    const { path, expanded } = findPath(grid);
    return path && { ...grid.summarizePath(path), expanded };
  });
}

test('무작위 지도: 파이썬 버전과 같은 경로, 그리고 이론과 일치', () => {
  let solved = 0;
  for (const { cells, costs, ...expected } of python.searches) {
    const grid = new GridMap(cells, [0, 0], [9, 11], costs);
    for (const [name, { findPath }] of Object.entries({ b: bfs, d: dijkstra, a: astar })) {
      const { path, expanded } = findPath(grid);
      assert.deepEqual([path, expanded], expected[name]);
    }
    const [b, d, a] = solve(grid);
    if (!a) continue;
    solved++;
    assertSame(d.cost, a.cost);                 // 둘 다 최소비용
    assert.ok(a.expanded <= d.expanded);        // A*가 더 적게 확인
    assert.ok(b.steps <= a.steps);              // BFS는 이동 횟수가 최소
    assert.ok(b.cost >= a.cost - 1e-9);         // 비용은 A*보다 작을 수 없음
  }
  assert.ok(solved > 20);
});

for (const costs of [COSTS, DEFAULT_COSTS]) test(`비교용 지도가 의도한 차이를 보여 줌 (전환 비용 ${costs.turn ?? 0})`, () => {
  const [openB, openD, openA] = solve(toGrid(MAPS.open, costs));
  assert.equal(openB.cost, openA.cost);
  assert.ok(openA.expanded < openD.expanded / 2);
  const [costB, , costA] = solve(toGrid(MAPS.cost, costs));
  assert.ok(costB.steps < costA.steps && costB.cost > costA.cost * 1.5);
  const [, trapD, trapA] = solve(toGrid(MAPS.trap, costs));
  assert.ok(trapA.expanded < trapD.expanded && trapA.expanded > trapD.expanded * 0.8);
  const [mazeB, mazeD, mazeA] = solve(toGrid(MAPS.maze, costs));
  assert.ok(mazeB.steps === mazeD.steps && mazeB.steps === mazeA.steps);
});

test('시드로 만드는 지도: 파이썬 버전과 같은 지도', () => {
  for (const { kind, size, seed, cells, start, goal } of python.maps) {
    const grid = largeGrid.randomMap(kind, size, seed);
    assert.equal(grid.cells.join(''), cells, `${kind}/${size}/${seed}`);
    assert.deepEqual([grid.start, grid.goal], [start, goal]);
  }
});

test('대형 그리드: 방법끼리 결과가 맞고 시간이 0보다 큼', () => {
  for (const kind of Object.keys(largeGrid.MAP_KINDS)) {
    const { start, goal, results } = largeGrid.run(kind, 40, 1, true);
    assertSame(results.d.cost, results.a.cost);
    assertSame(results.d.cost, results.f.cost);
    assert.ok(results.f.expanded <= results.a.expanded && results.a.expanded <= results.d.expanded);
    for (const { path, trace, expanded, time } of Object.values(results)) {
      assert.equal(trace.length, expanded); // 전환 비용이 있으면 같은 칸을 다른 방향으로 다시 확인할 수 있습니다.
      assert.deepEqual([path[0], path.at(-1)], [start, goal]);
      assert.ok(time > 0);
    }
  }
  assert.throws(() => largeGrid.run('평지', 5000, 0, false), InputError);
});
