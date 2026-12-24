// 화면에서 고른 x축과 y축으로 복합 도심 결과를 분석합니다.
// y축에 '시드 수'를 고르면 x축 값의 분포를, 나머지를 고르면 두 값의 관계를 계산합니다.

import { METHODS } from './city-experiment.js';
import { InputError } from './input-error.js';
import { correlation, histogram, makeBins, meanInterval, percentile, ratioInterval, roundTo, sortNumbers } from './stats.js';

export const COUNT = '시드 수'; // y축에만 있는 항목
const MAX_POINTS = 10_000;      // 그래프에 찍는 점의 최대 개수 (통계는 항상 모든 시드로 계산)
const GROUPS = 10;
const HEATMAP_BINS = { x: 36, y: 24 };
const ITEMS = { 비용: '비용', '이동 횟수': '이동 횟수', 확장: '확장한 칸 수', ms: '시간(ms)', '방향 전환': '방향 전환 횟수' };

// 축으로 고를 수 있는 항목. kind는 표시 방법, columns는 계산에 쓰는 CSV의 열입니다.
function makeVariables() {
  const result = { 직선거리: { group: '지도', kind: 'integer', columns: ['직선거리'] } };
  for (const name of ['건물', '혼잡', '경사', '선호']) {
    result[`${name} 비율`] = { group: '지도', kind: 'share', columns: [`${name} 비율`] };
  }
  result['시드 번호'] = { group: '지도', kind: 'integer', columns: ['시드'] };
  for (const name of Object.values(METHODS)) {
    for (const [item, label] of Object.entries(ITEMS)) {
      const kind = ['이동 횟수', '확장', '방향 전환'].includes(item) ? 'integer' : 'number';
      result[`${name} ${label}`] = { group: name, kind, columns: [`${name} ${item}`] };
    }
  }
  // 다익스트라와 A*의 비용은 항상 같으므로 비용과 이동 횟수는 BFS와 비교하는 배율만 둡니다.
  const pairs = {
    ms: [['다익스트라', 'A*'], ['BFS', 'A*'], ['다익스트라', 'BFS']],
    확장: [['다익스트라', 'A*'], ['BFS', 'A*'], ['BFS', '다익스트라']],
    비용: [['BFS', '다익스트라']],
    '이동 횟수': [['다익스트라', 'BFS']],
  };
  for (const [item, list] of Object.entries(pairs)) {
    for (const [top, bottom] of list) {
      const label = item === 'ms' ? '시간' : ITEMS[item];
      result[`${label} 배율: ${top} ÷ ${bottom}`] = {
        group: '배율 (앞의 값 ÷ 뒤의 값)', kind: 'ratio', columns: [`${top} ${item}`, `${bottom} ${item}`],
      };
    }
  }
  return result;
}

export const VARIABLES = makeVariables();

function valuesOf(rows, name) {
  const [top, bottom] = VARIABLES[name].columns;
  return rows.map(row => (bottom ? row[top] / row[bottom] : row[top]));
}

// 0.5는 가까운 짝수로 반올림합니다.
function roundHalfEven(value) {
  const low = Math.floor(value);
  return value - low === 0.5 ? low + low % 2 : Math.round(value);
}

// x가 작은 순서로 시드 수가 비슷하게 나눕니다. x가 같은 시드는 같은 묶음에 넣습니다.
function splitGroups(pairs) {
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const n = pairs.length;
  const target = n / Math.min(GROUPS, Math.max(1, Math.floor(n / 5)));
  const groups = [];
  let start = 0;
  while (start < n) {
    let end = Math.min(n, Math.max(start + 2, roundHalfEven(start + target)));
    while (end < n && pairs[end][0] === pairs[end - 1][0]) end++;
    if (n - end < target / 2) end = n; // 너무 작은 마지막 묶음은 앞의 묶음에 합칩니다.
    groups.push(pairs.slice(start, end));
    start = end;
  }
  return groups;
}

// 아주 큰 값 몇 개 때문에 그래프가 눌리지 않도록 양 끝 0.5%를 뺀 범위입니다.
function axisRange(values) {
  const ordered = sortNumbers(values);
  return [percentile(ordered, 0.005), percentile(ordered, 0.995)];
}

// 값의 최소 단위. 정수나 칸의 비율은 막대 너비를 이 단위에 맞춥니다.
const stepOf = (name, size) => ({ integer: 1, share: 1 / size ** 2 })[VARIABLES[name].kind];

export function explore(rows, size, x, y) {
  if (!Object.hasOwn(VARIABLES, x) || (y !== COUNT && !Object.hasOwn(VARIABLES, y))) {
    throw new InputError('고를 수 없는 축입니다.');
  }
  const n = rows.length;
  const result = {
    count: n, x, y,
    variables: Object.entries(VARIABLES).map(([name, { group, kind }]) => ({ name, group, kind })),
  };
  if (n < 2) return result;

  const averageOf = name => (VARIABLES[name].kind === 'ratio' ? ratioInterval : meanInterval);
  const xs = valuesOf(rows, x);
  if (y === COUNT) {
    const ordered = sortNumbers(xs);
    result.distribution = {
      ...averageOf(x)(xs), p5: percentile(ordered, 0.05), median: percentile(ordered, 0.5),
      p95: percentile(ordered, 0.95), histogram: histogram(xs, stepOf(x, size)),
    };
    return result;
  }

  const ys = valuesOf(rows, y);
  const step = Math.ceil(n / MAX_POINTS);
  result.relation = {
    correlation: correlation(xs, ys),
    groups: splitGroups(xs.map((value, i) => [value, ys[i]])).map(group => ({
      count: group.length, from: group[0][0], to: group.at(-1)[0],
      x: group.reduce((total, pair) => total + pair[0], 0) / group.length,
      ...averageOf(y)(group.map(pair => pair[1])),
    })),
    xRange: axisRange(xs),
    yRange: axisRange(ys),
    points: rows.map((row, i) => [row.시드, roundTo(xs[i], 4), roundTo(ys[i], 4)]).filter((_, i) => i % step === 0),
    // 같은 열로 계산한 두 값은 알고리즘의 성질과 관계없이 함께 움직입니다.
    shared: x !== y && VARIABLES[x].columns.some(column => VARIABLES[y].columns.includes(column)),
  };
  return result;
}

// 상자그림(묶음별 백분위수)과 히트맵(칸별 시드 수)에 쓰는 값. 점과 달리 모든 시드로 계산합니다.
export function exploreShapes(rows, size, x, y) {
  if (rows.length < 2 || y === COUNT) return {};
  const xs = valuesOf(rows, x);
  const ys = valuesOf(rows, y);
  const boxes = splitGroups(xs.map((value, i) => [value, ys[i]])).map(group => {
    const ordered = sortNumbers(group.map(pair => pair[1]));
    const [p5, p25, median, p75, p95] = [0.05, 0.25, 0.5, 0.75, 0.95].map(share => percentile(ordered, share));
    return { count: group.length, from: group[0][0], to: group.at(-1)[0], p5, p25, median, p75, p95 };
  });

  const binsX = makeBins(xs, stepOf(x, size), HEATMAP_BINS.x);
  const binsY = makeBins(ys, stepOf(y, size), HEATMAP_BINS.y);
  const place = (value, { low, high, width, bins }) => {
    const i = Math.floor((value - low) / width + 1e-6);
    return i === bins && value <= high ? i - 1 : i; // 가장 큰 값은 마지막 칸에 넣습니다.
  };
  const counts = Array.from({ length: binsX.bins }, () => Array(binsY.bins).fill(0));
  xs.forEach((value, i) => {
    const [column, row] = [place(value, binsX), place(ys[i], binsY)];
    if (counts[column]?.[row] !== undefined) counts[column][row]++; // 범위를 벗어난 값은 뺍니다.
  });
  return { boxes, heatmap: { x: binsX, y: binsY, counts } };
}
