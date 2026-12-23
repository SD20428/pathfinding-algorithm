// 후속 탐구(방향 전환과 되돌아가기 비용)의 CSV를 experiments/results에 만듭니다.
//
// 실행: node experiments/run.mjs exp3        (exp3, exp4, city 중 하나)
//
// - exp3: 방향 전환 비용에 따라 최소비용 경로가 달라지는 정도 (되돌아가기 비용은 전환 비용의 2배)
// - exp4: 동적 상황에서 네 방법 비교. 두 비용을 넣고 뺀 4가지 조건마다 변화 번호 1~200
// - city: 100×100 복합 도심 5만 시드 (프로세스 6개로 약 30분). 멈춰도 이어서 실행하며, 다 끝나면 ui/data의 예시 결과도 바꿉니다.
//
// 시간(ms)을 재므로 한 번에 하나씩, 다른 프로그램을 끄고 실행하세요.

import { fork } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as astar from '../ui/algorithms/astar.js';
import { COLUMNS, runSeed } from '../ui/algorithms/city-experiment.js';
import * as dijkstra from '../ui/algorithms/dijkstra.js';
import { MEASURES, summarize } from '../ui/algorithms/dynamic-stats.js';
import * as dynamic from '../ui/algorithms/dynamic.js';
import { DEFAULT_COSTS, GridMap } from '../ui/algorithms/grid-map.js';
import { MAP_KINDS, randomMap } from '../ui/algorithms/large-grid.js';
import { percentile, roundTo, sortNumbers } from '../ui/algorithms/stats.js';
import { COMPARISON_MAPS } from '../ui/maps.js';

const FOLDER = new URL('./results/', import.meta.url);
const SEEDS = Array.from({ length: 30 }, (_, i) => i);
const SETTINGS = { alpha: 0.4, gamma: 0.92, epsilon: 0.8, decay: 0.995, episodes: 5000, maxSteps: 300, goalReward: 100 }; // 화면의 초깃값
const SAME = 1e-6;

const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
const median = values => percentile(sortNumbers(values), 0.5);
const isSame = (a, b) => Math.abs(a - b) < SAME;

function save(name, rows) {
  mkdirSync(FOLDER, { recursive: true });
  const lines = [Object.keys(rows[0]), ...rows.map(row => Object.values(row))].map(line => line.join(','));
  writeFileSync(new URL(name, FOLDER), '\ufeff' + lines.join('\r\n') + '\r\n'); // BOM이 있어야 엑셀에서 한글이 깨지지 않습니다.
  console.log(`${name}: ${rows.length}줄`);
}

function groupBy(rows, ...names) {
  const groups = new Map();
  for (const row of rows) {
    const key = names.map(name => row[name]).join('/');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
}

export function comparisonMap(name, costs = DEFAULT_COSTS) {
  const rows = COMPARISON_MAPS.find(map => map.name === name).rows.trim().split(/\s+/);
  const find = mark => {
    const row = rows.findIndex(text => text.includes(mark));
    return [row, rows[row].indexOf(mark)];
  };
  const kinds = { '.': 0, S: 0, G: 0, '#': 1, C: 2, L: 3, P: 4 };
  return new GridMap(rows.map(text => [...text].map(mark => kinds[mark])), find('S'), find('G'), costs);
}

// ---------- 실험 3 ----------

// 총비용이 최소인 경로의 개수. 비용이 작은 상태부터 확정하며 이전 상태까지의 경로 수를 더합니다.
export function countBestPaths(grid) {
  const first = grid.toState(grid.start, grid.heading);
  const best = new Map([[first, { cost: 0, count: 1 }]]);
  const closed = new Set();
  const heap = [{ priority: 0, order: 0, cell: grid.start, heading: grid.heading, state: first }];
  let order = 0;
  let goal = { cost: Infinity, count: 0 };
  while (heap.length) {
    const { cell, heading, state } = astar.pop(heap);
    if (closed.has(state)) continue;
    closed.add(state);
    const { cost, count } = best.get(state);
    if (cost > goal.cost + SAME) break;
    if (cell === grid.goal) {
      goal = { cost: Math.min(cost, goal.cost), count: goal.count + count };
      continue;
    }
    for (const move of grid.moves[cell]) {
      const total = cost + move.cost + grid.turnCosts[heading][move.action];
      const next = grid.toState(move.target, move.action);
      const before = best.get(next);
      if (before && isSame(before.cost, total)) {
        before.count += count;
      } else if (!before || total < before.cost) {
        best.set(next, { cost: total, count });
        astar.push(heap, { priority: total, order: ++order, cell: move.target, heading: move.action, state: next });
      }
    }
  }
  return goal.count;
}

export function exp3Row(grid) {
  const [d, a] = [dijkstra, astar].map(({ findPath }) => findPath(grid));
  const [dSummary, aSummary] = [d, a].map(({ path }) => grid.summarizePath(path));
  return {
    '전환 비용': grid.costs.turn, 총비용: roundTo(dSummary.cost, 4), '이동 횟수': dSummary.steps,
    '다익스트라 전환': dSummary.turns, 'A* 전환': aSummary.turns, '동점 최적 경로 수': countBestPaths(grid),
    '같은 경로': d.path.join() === a.path.join() ? 'O' : 'X', '다익스트라 확장': d.expanded, 'A* 확장': a.expanded,
  };
}

function exp3() {
  const levels = [0, 0.5, 1, 2].map(turn => ({ ...DEFAULT_COSTS, turn, reverse: turn * 2 }));
  save('exp3_maps.csv', COMPARISON_MAPS.flatMap(({ name }) => levels.map(costs => ({ 지도: name, ...exp3Row(comparisonMap(name, costs)) }))));
  const raw = Object.keys(MAP_KINDS).flatMap(kind => SEEDS.flatMap(seed =>
    levels.map(costs => ({ 지도: kind, 시드: seed, ...exp3Row(randomMap(kind, 30, seed, costs)) }))));
  save('exp3_random_raw.csv', raw);
  const summary = groupBy(raw, '지도', '전환 비용').map(rows => ({
    지도: rows[0].지도, '전환 비용': rows[0]['전환 비용'],
    '같은 경로': `${rows.filter(row => row['같은 경로'] === 'O').length}/${rows.length}`,
    '동점 경로 수(중앙값)': median(rows.map(row => row['동점 최적 경로 수'])),
    '경로가 하나뿐인 지도': `${rows.filter(row => row['동점 최적 경로 수'] === 1).length}/${rows.length}`,
    '평균 전환 횟수': roundTo(mean(rows.map(row => row['다익스트라 전환'])), 1),
    '확장 비율(A*/다익스트라)': roundTo(mean(rows.map(row => row['A* 확장'] / row['다익스트라 확장'])), 2),
  }));
  save('exp3_random_summary.csv', summary);
}

// ---------- 실험 4 ----------

const NAMES = { b: 'BFS', d: '다익스트라', a: 'A*', q: 'Q-learning' };
const CHANGES = { interval: 4, count: 5, cells: 10, relearn: 500 }; // 화면의 초깃값
const CHANGE_COUNT = 200;
const { turn: TURN, reverse: REVERSE } = DEFAULT_COSTS;
const WEIGHTS = [[0, 0], [TURN, 0], [0, REVERSE], [TURN, REVERSE]]; // [방향 전환, 되돌아가기]: 두 비용의 효과를 따로 봅니다.

function exp4() {
  const [raw, summary, compare] = [[], [], []];
  for (const { name: map } of COMPARISON_MAPS) {
    for (const [turn, reverse] of WEIGHTS) {
      const condition = { 지도: map, '전환 가중치': turn, '되돌아가기 가중치': reverse };
      const grid = comparisonMap(map, { ...DEFAULT_COSTS, turn, reverse });
      const runs = [];
      for (let seed = 1; seed <= CHANGE_COUNT; seed++) {
        const { agents } = dynamic.run(grid, SETTINGS, CHANGES, seed);
        runs.push(Object.fromEntries(Object.entries(agents).map(([key, { metrics }]) => [key, metrics])));
        for (const [key, { metrics: m }] of Object.entries(agents)) {
          raw.push({
            ...condition, '변화 번호': seed, 방법: NAMES[key], 도착: m.arrived ? 'O' : 'X', '누적 비용': roundTo(m.cost, 4),
            '전환 비용': roundTo(m.turnCost, 4), '이동 횟수': m.steps, '방향 전환': m.turns, 되돌아가기: m.reversals,
            '지나온 칸 재방문': m.revisits, '제자리 대기': m.waits, '다시 계획한 횟수': m.replans, '확장(학습 횟수)': m.expanded,
            '처음 계획 ms': roundTo(m.firstTime, 4), '재계획 ms': roundTo(m.replanTime, 4),
          });
        }
      }
      const show = value => (value === null ? '' : roundTo(value, 4));
      for (const [measureKey, label] of Object.entries(MEASURES)) {
        const { methods, comparisons } = summarize(runs, measureKey);
        for (const [key, m] of Object.entries(methods)) {
          summary.push({ ...condition, 지표: label, 방법: NAMES[key], 도착: `${m.count}/${m.total}`, 평균: show(m.mean), '95% 하한': show(m.low), '95% 상한': show(m.high), 중앙값: show(m.median) });
        }
        for (const c of comparisons) {
          compare.push({
            ...condition, 지표: label, 비교: `${NAMES[c.key]} - A*`, '비교한 횟수': c.count, '평균 차이': show(c.mean), '95% 하한': show(c.low), '95% 상한': show(c.high),
            'A*보다 큼': c.larger, 같음: c.same, 'A*보다 작음': c.smaller, 'p값': c.p, 'p값(보정)': c.adjusted,
          });
        }
      }
      console.log(`${map}, 전환 ${turn}, 되돌아가기 ${reverse} 완료`);
    }
  }
  save('exp4_dynamic_raw.csv', raw);
  save('exp4_dynamic_summary.csv', summary);
  save('exp4_dynamic_compare.csv', compare);
}

// ---------- 복합 도심 ----------

const CITY_SEEDS = 50_000;
const WORKERS = 6; // 나눠서 실행하는 프로세스 수. 세 방법은 같은 프로세스에서 번갈아 재므로 짝지은 배율은 유지됩니다.
const partOf = worker => new URL(`city_100.part${worker}.csv`, FOLDER); // 다 끝날 때까지 여기에 모읍니다.

// 시드를 번갈아 나눠 맡습니다. 쓰다가 끊긴 마지막 줄은 버리고 그다음 시드부터 이어서 실행합니다.
function cityPart(worker) {
  const part = partOf(worker);
  const text = existsSync(part) ? readFileSync(part, 'utf8') : '';
  const saved = text.slice(0, text.lastIndexOf('\n') + 1);
  writeFileSync(part, saved);
  for (let seed = 1; seed <= 10; seed++) runSeed(100, seed); // 준비 운동
  let waiting = '';
  let count = 0;
  for (let seed = worker + 1 + (saved.split('\n').length - 1) * WORKERS; seed <= CITY_SEEDS; seed += WORKERS) {
    waiting += runSeed(100, seed) + '\n';
    if (++count % 100) continue;
    appendFileSync(part, waiting);
    waiting = '';
  }
  appendFileSync(part, waiting);
}

async function city() {
  const codes = await Promise.all(Array.from({ length: WORKERS }, (_, worker) => new Promise(resolve => {
    fork(fileURLToPath(import.meta.url), ['cityPart', worker]).on('exit', resolve);
  })));
  if (codes.some(code => code !== 0)) throw new Error('일부가 실패했습니다. 다시 실행하면 이어서 합니다.');
  const parts = Array.from({ length: WORKERS }, (_, worker) => partOf(worker));
  const lines = parts.flatMap(part => readFileSync(part, 'utf8').trim().split('\n')).sort((a, b) => parseInt(a) - parseInt(b));
  if (lines.length !== CITY_SEEDS || lines.some((line, i) => parseInt(line) !== i + 1)) throw new Error('빠지거나 겹친 시드가 있습니다.');
  const result = [COLUMNS.join(','), ...lines].join('\n') + '\n';
  writeFileSync(new URL('city_100.csv', FOLDER), '\ufeff' + result);
  writeFileSync(new URL('../ui/data/city_100.csv', import.meta.url), result);
  for (const part of parts) rmSync(part);
  console.log(`city_100.csv: ${lines.length}줄`);
}

const EXPERIMENTS = { exp3, exp4, city };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const run = EXPERIMENTS[process.argv[2]];
  if (process.argv[2] === 'cityPart') cityPart(Number(process.argv[3]));
  else if (run) await run();
  else console.error(`실험 이름을 고르세요: ${Object.keys(EXPERIMENTS).join(', ')}`);
}
