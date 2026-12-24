// 화면에서 고른 x축과 y축으로 복합 도심 결과를 분석합니다.
// y축에 '시드 수'를 고르면 x축 값의 분포를, 나머지를 고르면 두 값의 관계를 계산합니다.

import { METHODS } from './city-experiment.js';
import { InputError } from './input-error.js';
import { correlation, histogram, meanInterval, percentile, ratioInterval, roundTo, sortNumbers } from './stats.js';

export const COUNT = '시드 수'; // y축에만 있는 항목
const MAX_POINTS = 10_000;      // 그래프에 찍는 점의 최대 개수 (통계는 항상 모든 시드로 계산)
const GROUPS = 10;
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
    const step = { integer: 1, share: 1 / size ** 2 }[VARIABLES[x].kind];
    result.distribution = {
      ...averageOf(x)(xs), p5: percentile(ordered, 0.05), median: percentile(ordered, 0.5),
      p95: percentile(ordered, 0.95), histogram: histogram(xs, step),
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

// 그래프에 하나씩 그릴 값. 묶거나 골라내지 않고 모든 시드를 x가 작은 순서로 돌려줍니다.
// x가 같으면 시드 번호 순서입니다. y 순서로 놓으면 실제로는 없는 톱니 모양이 생깁니다.
// y축이 '시드 수'이면 x축의 서로 다른 값마다 그 값이 나온 시드의 수를 셉니다.
export function listItems(rows, x, y) {
  // 나눗셈의 오차 때문에 같은 배율이 다른 값으로 세어지지 않게 합니다.
  const cleanValues = name => valuesOf(rows, name).map(value => Number(value.toPrecision(12)));
  const xs = cleanValues(x);
  if (y === COUNT) {
    const counts = new Map();
    for (const value of xs) counts.set(value, (counts.get(value) ?? 0) + 1);
    const values = Float64Array.from(counts.keys()).sort();
    return { x: values, y: values.map(value => counts.get(value)) };
  }
  const ys = cleanValues(y);
  const order = rows.map((_, i) => i).sort((a, b) => xs[a] - xs[b] || rows[a].시드 - rows[b].시드);
  const pick = values => Float64Array.from(order, i => values[i]);
  return { x: pick(xs), y: pick(ys), seed: pick(rows.map(row => row.시드)) };
}
