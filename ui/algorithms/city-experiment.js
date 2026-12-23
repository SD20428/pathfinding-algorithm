// 대형 복합 도심에서 시드를 바꿔 가며 BFS, 다익스트라, A*를 비교합니다. 시드 하나가 CSV의 한 줄입니다.
// Q-learning은 큰 지도에서 학습이 너무 오래 걸려 제외합니다. 이 도심에는 선호 구역이 있어
// A*의 기본 추정과 맞춤 추정이 같은 값이므로 기본 추정만 실행합니다.

import { randomCity } from './city-map.js';
import { CROWD, PREFERRED, SLOPE, WALL } from './grid-map.js';
import { measure } from './large-grid.js';
import { histogram, percentile, ratioInterval, roundTo, shareInterval, signTest, sortNumbers } from './stats.js';

const REPEATS = 3; // 지도마다 시간을 재는 횟수 (중앙값을 사용)
export const METHODS = { b: 'BFS', d: '다익스트라', a: 'A*' };
export const COLUMNS = ['시드', '직선거리', '건물 비율', '혼잡 비율', '경사 비율', '선호 비율',
  ...Object.values(METHODS).flatMap(name => ['비용', '이동 횟수', '확장', 'ms'].map(item => `${name} ${item}`)),
  ...Object.values(METHODS).map(name => `${name} 방향 전환`)];

// 시드 하나를 실행한 CSV 한 줄. 시드는 1부터 세며, 화면의 '지도 번호'와 같습니다.
export function runSeed(size, seed) {
  const grid = randomCity(size, seed - 1);
  const outcome = measure(grid, REPEATS, Object.keys(METHODS));
  const [[r1, c1], [r2, c2]] = [grid.toPosition(grid.start), grid.toPosition(grid.goal)];
  const row = [seed, Math.abs(r1 - r2) + Math.abs(c1 - c2)];
  for (const kind of [WALL, CROWD, SLOPE, PREFERRED]) {
    row.push(roundTo(grid.cells.filter(cell => cell === kind).length / size ** 2, 4));
  }
  const allTurns = [];
  for (const { path, expanded, time } of Object.values(outcome)) {
    const { cost, steps, turns } = grid.summarizePath(path);
    row.push(roundTo(cost, 4), steps, expanded, roundTo(time, 4));
    allTurns.push(turns);
  }
  return [...row, ...allTurns].join(',');
}

// CSV의 줄(제목 제외)을 시드 순서의 { 열 이름: 숫자 } 목록으로 바꿉니다.
export function parseRows(lines) {
  return lines
    .map(line => {
      const values = line.split(',').map(Number);
      return Object.fromEntries(COLUMNS.map((name, i) => [name, values[i]]));
    })
    .sort((a, b) => a.시드 - b.시드);
}

// ---------- 통계 분석 ----------

export function analyze(rows, size) {
  const n = rows.length;
  const result = { size, count: n };
  if (n < 2) return result;

  const ratios = (top, bottom, group = rows) => group.map(row => row[top] / row[bottom]);

  result.methods = {};
  for (const [key, name] of Object.entries(METHODS)) {
    result.methods[key] = {};
    for (const item of ['비용', '확장', 'ms']) {
      const ordered = sortNumbers(rows.map(row => row[`${name} ${item}`]));
      result.methods[key][item] = {
        mean: ordered.reduce((a, b) => a + b, 0) / n,
        p5: percentile(ordered, 0.05),
        median: percentile(ordered, 0.5),
        p95: percentile(ordered, 0.95),
      };
    }
  }

  const speed = ratios('다익스트라 ms', 'A* ms');
  const expanded = ratios('다익스트라 확장', 'A* 확장');
  const extra = ratios('BFS 비용', '다익스트라 비용');
  const count = (values, test) => values.filter(test).length;
  const [wins, losses] = [count(speed, x => x > 1), count(speed, x => x < 1)];
  result.speed = { ...ratioInterval(speed), wins: shareInterval(wins, n), p: signTest(wins, losses), histogram: histogram(speed) };
  result.expanded = { ...ratioInterval(expanded), histogram: histogram(expanded) };
  result.bfsCost = {
    ...ratioInterval(extra), optimal: shareInterval(count(extra, x => x < 1 + 1e-6), n), histogram: histogram(extra),
  };
  result.costMismatch = count(rows, row => Math.abs(row['다익스트라 비용'] - row['A* 비용']) > 1e-3);

  // 이동 거리별 배율: 지도 한 변에 대한 직선거리로 나눕니다.
  result.byDistance = [];
  const edges = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 2.01];
  for (let i = 0; i + 1 < edges.length; i++) {
    const [low, high] = [edges[i], edges[i + 1]];
    // 가까운 도로로 옮기면서 0.5보다 조금 짧아진 경우도 첫 구간에 넣습니다.
    const group = rows.filter(({ 직선거리: d }) => (i === 0 || low <= d / size) && d / size < high);
    if (group.length < 2) continue;
    result.byDistance.push({
      label: `${Math.round(low * size)}~${Math.round(Math.min(high, 2) * size)}`,
      count: group.length,
      speed: ratioInterval(ratios('다익스트라 ms', 'A* ms', group)),
      expanded: ratioInterval(ratios('다익스트라 확장', 'A* 확장', group)),
    });
  }

  // 시드 수에 따른 신뢰구간: 앞에서부터 k개만 썼을 때의 결과
  const steps = [10, 30, 100, 300, 1000, 3000, 10_000, 30_000, 100_000].filter(k => k < n);
  result.convergence = [...steps, n].map(k => ({ count: k, ...ratioInterval(speed.slice(0, k)) }));
  return result;
}
