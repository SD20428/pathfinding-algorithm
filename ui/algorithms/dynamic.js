// 동적 상황: 이동하는 동안 칸의 비용이 바뀌는 지도에서 네 방법을 비교합니다.
//
// - 네 방법이 같은 지도 위를 동시에 이동하고, 정해진 이동 횟수마다 일부 칸의 구역이 바뀝니다.
// - 비용이 오르는 구역(혼잡, 경사)은 네 방법이 앞으로 지나갈 길 위에, 선호 구역은 그 길 옆에 생깁니다.
//   한 방법만 불리하지 않도록 네 방법의 길에서 돌아가며 칸을 고릅니다. 장애물은 바뀌지 않습니다.
// - BFS, 다익스트라, A*는 지도가 바뀔 때마다 현재 칸에서 경로를 다시 계산합니다.
// - Q-learning은 출발 전에 학습하고, 지도가 바뀌면 기존 Q표에 이어서 현재 칸부터 추가로 학습합니다.

import * as astar from './astar.js';
import * as bfs from './bfs.js';
import * as dijkstra from './dijkstra.js';
import { CROWD, GridMap, PREFERRED, SLOPE, WALL } from './grid-map.js';
import { InputError } from './input-error.js';
import { MapRandom } from './map-random.js';
import { extractPath, train } from './q-learning.js';
import { measureTime } from './search-runner.js';

const COSTLY_KINDS = [CROWD, SLOPE];
const COSTLY_SHARE = 0.6; // 바뀌는 칸 중 비용이 오르는 칸의 비율 (나머지는 선호 구역)
export const NEAR_DISTANCE = 2; // 선호 구역이 생기는, 경로에서 떨어진 최대 거리(칸)

// ---------- 지도의 변화 만들기 ----------

export function distanceBetween(grid, a, b) {
  const [[rowA, colA], [rowB, colB]] = [grid.toPosition(a), grid.toPosition(b)];
  return Math.max(Math.abs(rowA - rowB), Math.abs(colA - colB));
}

// 각 방법이 앞으로 지나갈 길에서 돌아가며 아직 비싸지 않은 칸을 고릅니다.
function pickCostlyCells(grid, routes, amount, fixed, rng) {
  const waiting = routes.map(route =>
    rng.shuffled(route.filter(i => !fixed.has(i) && !COSTLY_KINDS.includes(grid.cells[i]))));
  rng.shuffle(waiting);

  const picked = [];
  while (picked.length < amount && waiting.some(cells => cells.length)) {
    for (const cells of waiting) {
      while (cells.length && picked.includes(cells.at(-1))) cells.pop(); // 다른 방법의 길에서 이미 고른 칸
      if (cells.length && picked.length < amount) picked.push(cells.pop());
    }
  }
  return picked;
}

// 길 위가 아닌 옆 칸 중에서, 비용이 오른 칸에 가까운 곳부터 골라 돌아갈 길을 만듭니다.
function pickPreferredCells(grid, routes, costly, amount, fixed, rng) {
  const onRoute = new Set(routes.flat());
  const nearby = [];
  grid.cells.forEach((kind, i) => {
    if (kind === WALL || kind === PREFERRED || fixed.has(i) || onRoute.has(i)) return;
    if ([...onRoute].some(j => distanceBetween(grid, i, j) <= NEAR_DISTANCE)) nearby.push(i);
  });
  rng.shuffle(nearby);
  const toCostly = i => (costly.length ? Math.min(...costly.map(j => distanceBetween(grid, i, j))) : 0);
  return nearby.map(i => [toCostly(i), i]).sort((a, b) => a[0] - b[0]).slice(0, amount).map(([, i]) => i);
}

// 바뀔 칸을 Map(칸 번호 → 새 종류)으로 정합니다. routes는 방법마다 앞으로 지나갈 칸의 목록입니다.
export function makeChange(grid, routes, amount, rng) {
  const fixed = new Set([grid.start, grid.goal]);
  const costlyAmount = Math.ceil(amount * COSTLY_SHARE);
  const costly = pickCostlyCells(grid, routes, costlyAmount, fixed, rng);
  const preferred = pickPreferredCells(grid, routes, costly, amount - costlyAmount, fixed, rng);
  return new Map([...costly.map(i => [i, rng.choice(COSTLY_KINDS)]), ...preferred.map(i => [i, PREFERRED])]);
}

function applyChange(grid, changed) {
  const kinds = grid.cells.map((kind, i) => changed.get(i) ?? kind);
  const rows = Array.from({ length: grid.rows }, (_, r) => kinds.slice(r * grid.cols, (r + 1) * grid.cols));
  return new GridMap(rows, grid.toPosition(grid.start), grid.toPosition(grid.goal), grid.costs);
}

// ---------- 이동하기 ----------

// 계획을 세우는 함수는 { path, amount: 확장한 칸 수(또는 학습한 에피소드 수), ms }를 반환합니다.

// 지도가 바뀔 때마다 처음부터 다시 탐색하는 방법
const searchPlanner = findPath => grid => {
  const { result: { path, expanded }, ms } = measureTime(() => findPath(grid));
  return { path, amount: expanded, ms };
};

// 처음에는 충분히 학습하고, 이후에는 기존 Q표에 이어서 조금만 더 학습하는 방법
function learningPlanner(settings, relearn, seed) {
  let q;
  return (grid, number) => {
    const started = performance.now(); // 다시 실행하면 학습이 더 되므로 한 번만 잽니다.
    const episodes = number === 0 ? settings.episodes : relearn;
    if (grid.moves[grid.start].length) ({ q } = train(grid, { ...settings, episodes }, seed + number, q));
    const path = extractPath(grid, q, settings.maxSteps);
    return { path, amount: episodes, ms: performance.now() - started };
  };
}

// 한 방법으로 이동하는 이동체. 갈 길을 모르면 다음 변화까지 제자리에서 기다립니다.
class Traveler {
  constructor(grid, plan) {
    this.plan = plan;
    this.goal = grid.goal;
    this.visited = [grid.start];
    this.heading = grid.heading; // 지도가 바뀌어도 보던 방향은 그대로이므로 되돌아가면 비용이 듭니다.
    this.route = [];   // 앞으로 지나갈 칸
    this.plans = [];   // 화면에 보낼, 시점마다의 계획
    this.cost = 0;
    this.moves = 0;
    this.turnCost = 0;  // cost 중 방향 전환과 되돌아가기에 든 비용
    this.turns = 0;
    this.reversals = 0;
    this.revisits = 0;  // 이미 지나온 칸에 다시 들어간 횟수
    this.expanded = 0; // Q-learning은 학습한 에피소드 수
    this.times = [];
  }

  get arrived() {
    return this.visited.at(-1) === this.goal;
  }

  makePlan(grid, step) {
    const { path, amount, ms } = this.plan(grid.startingFrom(this.visited.at(-1), this.heading), this.plans.length);
    this.times.push(ms);
    this.expanded += amount;
    this.route = path ? path.slice(1) : [];
    this.plans.push({ step, path: grid.pathToJson(path ?? []) });
  }

  move(grid) {
    let cell = this.visited.at(-1);
    if (this.route.length) {
      const target = this.route.shift();
      const step = grid.step(cell, target, this.heading);
      this.cost += step.cost;
      this.turnCost += step.turnCost;
      this.turns += step.turned;
      this.reversals += step.reversed;
      this.revisits += this.visited.includes(target);
      this.heading = step.action;
      this.moves++;
      cell = target;
    }
    this.visited.push(cell);
  }

  result(grid) {
    return {
      path: grid.pathToJson(this.visited),
      plans: this.plans,
      metrics: {
        arrived: this.arrived,
        cost: this.cost,
        steps: this.moves,
        turnCost: this.turnCost,
        turns: this.turns,
        reversals: this.reversals,
        revisits: this.revisits,
        waits: this.visited.length - 1 - this.moves,
        replans: this.plans.length - 1,
        expanded: this.expanded,
        firstTime: this.times[0],
        replanTime: this.times.slice(1).reduce((a, b) => a + b, 0),
      },
    };
  }
}

// 같은 변화를 겪는 네 방법의 이동 결과
// changes: { interval 몇 번 이동할 때마다, count 바뀌는 횟수, cells 한 번에 바뀌는 칸 수, relearn 추가 학습 에피소드 수 }
export function run(grid, settings, changes, seed) {
  if (!astar.findPath(grid).path) throw new InputError('목적지까지 갈 수 있는 경로가 없어 비교할 수 없습니다.');
  const rng = new MapRandom(seed);
  const travelers = {
    b: new Traveler(grid, searchPlanner(g => bfs.findPath(g))),
    d: new Traveler(grid, searchPlanner(g => dijkstra.findPath(g))),
    a: new Traveler(grid, searchPlanner(g => astar.findPath(g))),
    q: new Traveler(grid, learningPlanner(settings, changes.relearn, seed)),
  };
  const events = [];

  for (let step = 0; step < settings.maxSteps; step++) {
    let moving = Object.values(travelers).filter(traveler => !traveler.arrived);
    let changed = new Map();
    if (step && step % changes.interval === 0 && events.length < changes.count) {
      changed = makeChange(grid, moving.map(t => t.route).filter(route => route.length), changes.cells, rng);
      grid = applyChange(grid, changed);
      events.push({ step, cells: [...changed].map(([index, kind]) => ({ ...grid.pathToJson([index])[0], kind })) });
    }
    if (step === 0 || changed.size) for (const traveler of moving) traveler.makePlan(grid, step);
    if (events.length === changes.count) moving = moving.filter(t => t.route.length); // 더 바뀔 일이 없으면 기다려도 소용없음
    if (!moving.length) break;
    for (const traveler of moving) traveler.move(grid);
  }
  return { events, agents: Object.fromEntries(Object.entries(travelers).map(([name, t]) => [name, t.result(grid)])) };
}
