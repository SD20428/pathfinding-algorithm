// 방향 전환·되돌아가기 비용과 동적 상황 통계를 확인합니다.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as astar from '../ui/algorithms/astar.js';
import * as bfs from '../ui/algorithms/bfs.js';
import * as dijkstra from '../ui/algorithms/dijkstra.js';
import { summarize } from '../ui/algorithms/dynamic-stats.js';
import * as dynamic from '../ui/algorithms/dynamic.js';
import { GridMap } from '../ui/algorithms/grid-map.js';
import { learn } from '../ui/algorithms/q-learning.js';
import { holm } from '../ui/algorithms/stats.js';
import { COSTS, MAPS, SETTINGS, assertSame, readJson, toGrid } from './helpers.mjs';

// 벨만-포드: 알고리즘 코드와 따로, 모든 (칸, 방향)의 비용을 더 줄어들지 않을 때까지 고칩니다.
function bestCost(grid, { turn, reverse }) {
  const directions = grid.actions;
  const penalty = (a, b) => {
    if (a === null) return 0;
    const [[r1, c1], [r2, c2]] = [directions[a], directions[b]];
    const cosine = (r1 * r2 + c1 * c2) / Math.hypot(r1, c1) / Math.hypot(r2, c2);
    const degrees = Math.round(Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI);
    return degrees === 180 ? reverse : turn * degrees / 90;
  };
  const best = new Map();
  const relax = (cell, heading, cost) => {
    let changed = false;
    for (const { action, target, cost: move } of grid.moves[cell]) {
      const total = cost + move + penalty(heading, action);
      const key = `${target}/${action}`;
      if (total < (best.get(key)?.total ?? Infinity) - 1e-12) {
        best.set(key, { target, action, total });
        changed = true;
      }
    }
    return changed;
  };
  relax(grid.start, null, 0);
  for (let changed = true; changed;) {
    changed = false;
    for (const { target, action, total } of [...best.values()]) changed = relax(target, action, total) || changed;
  }
  return Math.min(...[...best.values()].filter(({ target }) => target === grid.goal).map(({ total }) => total));
}

test('전환 비용이 있어도 다익스트라와 A*는 최소비용 (직접 구한 값과 비교)', () => {
  let solved = 0;
  for (const { cells, costs } of readJson('expected-python.json').searches) {
    for (const extra of [{ turn: 1, reverse: 2 }, { turn: 3, reverse: 0.5 }, { turn: 0, reverse: 4 }]) {
      for (const diagonal of [false, true]) {
        const grid = new GridMap(cells, [0, 0], [9, 11], { ...costs, ...extra, diagonal });
        const [b, d, a] = [bfs, dijkstra, astar].map(({ findPath }) => findPath(grid));
        assert.equal(Boolean(a.path), Boolean(b.path));
        if (!a.path) continue;
        solved++;
        const best = bestCost(grid, extra);
        for (const { path } of [d, a]) assertSame(grid.summarizePath(path).cost, best);
        assert.ok(a.expanded <= d.expanded);
        assert.ok(grid.summarizePath(b.path).cost >= best - 1e-9);
      }
    }
  }
  assert.ok(solved > 100);
});

test('전환 각도별 비용과 횟수, 첫 이동은 무료', () => {
  const cells = Array.from({ length: 4 }, () => Array(4).fill(0));
  const grid = new GridMap(cells, [0, 0], [3, 3], { ...COSTS, diagonal: true, turn: 2, reverse: 5 });
  // 오른쪽, 아래(90도), 오른쪽 아래(45도), 왼쪽(135도), 오른쪽(180도)
  const path = [[0, 0], [0, 1], [1, 1], [2, 2], [2, 1], [2, 2]].map(([r, c]) => grid.toIndex(r, c));
  const { turnCost, turns, reversals, cost } = grid.summarizePath(path);
  assertSame({ turnCost, turns, reversals, cost }, { turnCost: 2 + 1 + 3 + 5, turns: 3, reversals: 1, cost: 11 + 4 + Math.SQRT2 });
  assert.equal(grid.startingFrom(path[1], 1).summarizePath([path[1], path[0]]).reversals, 1); // 출발 방향도 셈
});

test('Q-learning: 탐험을 유지하고 할인하지 않으면 전환 비용까지 넣은 최소비용을 찾음', () => {
  const grid = toGrid(MAPS.cost, { ...COSTS, turn: 1, reverse: 2 });
  const best = grid.summarizePath(astar.findPath(grid).path).cost;
  const { metrics } = learn(grid, { ...SETTINGS, gamma: 1, decay: 1, episodes: 10000 }, 2026);
  assertSame(metrics.cost, best);
});

test('동적 상황: 되돌아가기와 전환 비용이 이동 경로와 일치', () => {
  const changes = { interval: 3, count: 6, cells: 10, relearn: 100 };
  let reversals = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const grid = toGrid(MAPS.city, { ...COSTS, turn: 1, reverse: 2 });
    const { agents } = dynamic.run(grid, { ...SETTINGS, episodes: 200 }, changes, seed);
    for (const { path, metrics } of Object.values(agents)) {
      const cells = path.map(({ r, c }) => grid.toIndex(r, c)).filter((cell, i, all) => cell !== all[i - 1]); // 대기는 뺌
      const expected = grid.summarizePath(cells); // 칸의 비용은 바뀌지만 전환은 지도와 상관없음
      for (const name of ['steps', 'turns', 'reversals', 'turnCost']) assert.equal(metrics[name], expected[name], name);
      assert.equal(metrics.revisits, cells.length - new Set(cells).size);
      reversals += metrics.reversals;
    }
  }
  assert.ok(reversals > 0);
});

test('통계: 도착한 실행만 짝지어 비교하고 p값을 보정', () => {
  const run = (a, b, q, arrived = true) => ({
    b: { arrived: true, cost: b }, d: { arrived: true, cost: a }, a: { arrived: true, cost: a }, q: { arrived, cost: q },
  });
  const { methods, comparisons } = summarize([run(1, 2, 1), run(1, 3, 9, false), run(2, 4, 1), run(3, 5, 3), run(2, 3, 4)], 'cost');
  assert.deepEqual([methods.q.count, methods.q.total, methods.b.mean], [4, 5, 3.4]);
  const [b, d, q] = comparisons;
  assertSame([b.mean, b.larger, b.p, d.same, q.count, q.larger, q.same, q.smaller], [1.6, 5, 0.0625, 5, 4, 1, 2, 1]);
  assertSame(b.adjusted, 0.1875);
  assertSame(holm([0.01, 0.04, 0.03]), [0.03, 0.06, 0.06]);
  assert.equal(summarize([run(1, 2, 3)], 'cost').comparisons[0].low, null); // 표본이 적으면 구간을 내지 않음
});
