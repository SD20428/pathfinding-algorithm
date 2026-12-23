// 조건 변화 그래프: 조건 하나를 단계별로 바꿔 가며 A*와 Q-learning의 경로 비용을 비교합니다.
// 계산은 값마다 반복 실험(algorithms/repeat-experiment.js)을 호출해서 합니다.

import { requestRepeat } from './api.js';
import { saveCsv } from './tools.js';

const asNumber = value => value.toLocaleString();
const asPercent = value => Math.round(value * 100) + '%';

// even이 true면 값의 크기와 상관없이 같은 간격으로 그립니다.
// group은 계산에 넣는 입력에서 이 조건이 들어 있는 위치입니다.
const CONDITIONS = {
  crowd: { label: '혼잡 추가 비용', group: 'costs', values: [0, 1, 2, 3, 4, 6, 8, 10, 12], format: asNumber },
  slope: { label: '경사 추가 비용', group: 'costs', values: [0, 1, 2, 3, 4, 6, 8, 10, 12], format: asNumber },
  preferred: { label: '선호 구역 비용 감소', group: 'costs', values: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8], format: asPercent },
  turn: { label: '방향 전환 비용', group: 'costs', values: [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6], format: asNumber },
  gamma: { label: '할인율 γ', group: 'settings', values: [0.5, 0.6, 0.7, 0.8, 0.85, 0.92, 0.95, 0.99, 1], format: asNumber },
  episodes: { label: '학습 에피소드', group: 'settings', values: [100, 500, 1000, 2000, 5000, 10000], format: asNumber, even: true },
  epsilon: { label: '초기 탐험률 ε', group: 'settings', values: [0.05, 0.2, 0.4, 0.6, 0.8, 1], format: asNumber },
  decay: { label: '탐험률 감소', group: 'settings', values: [0.98, 0.99, 0.995, 0.999, 0.9995, 1], format: value => String(value), even: true },
  alpha: { label: '학습률 α', group: 'settings', values: [0.05, 0.1, 0.2, 0.4, 0.6, 0.8, 1], format: asNumber },
};

const ASTAR_COLOR = '#101828'; // 지도의 경로 색과 같습니다.
const Q_COLOR = '#e31b54';
const TEXT_COLOR = '#667085';
const GRID_COLOR = '#e4e7ec';

const HEIGHT = 340;
const MARGIN = { top: 16, right: 24, bottom: 48, left: 52 };

const chart = document.getElementById('sweepChart');
const tooltip = document.getElementById('sweepTooltip');
let current = null; // 그려진 결과: { condition, points }

// ---------- 실험 실행 ----------

export async function runSweep(inputs, conditionKey, seedCount, onProgress) {
  const condition = CONDITIONS[conditionKey];
  const points = [];
  for (const value of condition.values) {
    onProgress(`${condition.label} ${condition.format(value)} 계산 중… (${points.length + 1}/${condition.values.length})`);
    const result = await requestRepeat({
      ...inputs,
      [condition.group]: { ...inputs[condition.group], [conditionKey]: value },
      repeats: seedCount,
    });
    if (!result.astar.metrics) throw new Error('목적지까지 갈 수 있는 경로가 없어 비교할 수 없습니다.');
    points.push({
      value,
      astarCost: result.astar.metrics.cost,
      astarSteps: result.astar.metrics.steps,
      astarPath: JSON.stringify(result.astar.path),
      q: result.stats, // { mean, min, max } 또는 모든 시드가 실패하면 null
      optimalCount: result.optimalCount,
      failures: result.failures,
      count: result.count,
    });
  }
  current = { condition, points };
  document.getElementById('sweepResult').classList.remove('hidden');
  drawSweep();
  showSummary();
  showTable();
}

export function saveSweep() {
  const { condition, points } = current;
  saveCsv(points.map(p => ({
    조건: condition.label,
    값: p.value,
    'A* 비용': p.astarCost,
    'A* 이동 횟수': p.astarSteps,
    'Q-learning 평균 비용': p.q?.mean ?? '',
    'Q-learning 최소 비용': p.q?.min ?? '',
    'Q-learning 최대 비용': p.q?.max ?? '',
    '최소비용 도달': p.optimalCount,
    '도달 실패': p.failures,
    '시드 수': p.count,
  })), `조건변화_${condition.label}`);
}

export function clearSweep() {
  current = null;
  document.getElementById('sweepResult').classList.add('hidden');
}

// ---------- 그래프 ----------

function addShape(name, attributes, text) {
  const shape = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
  if (text !== undefined) shape.textContent = text;
  chart.append(shape);
  return shape;
}

// 눈금 간격을 1, 2, 5의 배수로 정해 0부터 max를 덮는 눈금을 만듭니다.
function makeTicks(max) {
  const rough = max / 5;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map(n => n * power).find(n => n >= rough);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function makeScales() {
  const { condition, points } = current;
  const width = chart.clientWidth;
  const ticks = makeTicks(Math.max(...points.flatMap(p => [p.astarCost, p.q?.max ?? 0])));
  const place = value => (condition.even ? condition.values.indexOf(value) : value);
  const first = place(condition.values[0]);
  const range = place(condition.values.at(-1)) - first;
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  return {
    width,
    ticks,
    x: value => MARGIN.left + plotWidth * (place(value) - first) / range,
    y: cost => MARGIN.top + plotHeight * (1 - cost / ticks.at(-1)),
  };
}

const toLine = coordinates => coordinates.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join('');

// 모든 시드가 실패한 지점에서 Q-learning 선을 끊습니다.
function splitByFailure(points) {
  const parts = [[]];
  for (const point of points) {
    if (point.q) parts.at(-1).push(point);
    else parts.push([]);
  }
  return parts.filter(part => part.length);
}

export function drawSweep() {
  if (!current) return;
  const { condition, points } = current;
  const { width, ticks, x, y } = makeScales();
  chart.replaceChildren();
  tooltip.classList.add('hidden');
  chart.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
  chart.setAttribute('aria-label', `${condition.label}에 따른 A*와 Q-learning의 누적 비용 그래프`);

  // 축과 눈금
  const text = { fill: TEXT_COLOR, 'font-size': 12 };
  for (const tick of ticks) {
    addShape('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick), stroke: GRID_COLOR });
    addShape('text', { ...text, x: MARGIN.left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, asNumber(tick));
  }
  let lastLabelX = -Infinity;
  for (const { value } of points) {
    if (x(value) - lastLabelX < 34) continue; // 좁은 화면에서 글자가 겹치지 않게
    lastLabelX = x(value);
    addShape('text', { ...text, x: x(value), y: HEIGHT - 28, 'text-anchor': 'middle' }, condition.format(value));
  }
  addShape('text', { ...text, x: (MARGIN.left + width - MARGIN.right) / 2, y: HEIGHT - 6, 'text-anchor': 'middle' }, condition.label);
  addShape('text', { ...text, x: 14, y: HEIGHT / 2 - 16, 'text-anchor': 'middle', transform: `rotate(-90 14 ${HEIGHT / 2 - 16})` }, '경로의 누적 비용');

  // Q-learning: 최소~최대 범위와 평균 선
  for (const part of splitByFailure(points)) {
    const upper = part.map(p => [x(p.value), y(p.q.max)]);
    const lower = part.map(p => [x(p.value), y(p.q.min)]).reverse();
    addShape('path', { d: toLine([...upper, ...lower]) + 'Z', fill: Q_COLOR, opacity: 0.15 });
    addShape('path', { d: toLine(part.map(p => [x(p.value), y(p.q.mean)])), fill: 'none', stroke: Q_COLOR, 'stroke-width': 2 });
    for (const p of part) addShape('circle', { cx: x(p.value), cy: y(p.q.mean), r: 4, fill: Q_COLOR });
  }

  for (const p of points.filter(p => !p.q)) {
    addShape('text', { x: x(p.value), y: y(0) - 6, 'text-anchor': 'middle', 'font-size': 16, fill: Q_COLOR }, '✕');
  }

  // A*: 두 선이 겹쳐도 둘 다 보이도록 점선과 빈 원으로 위에 그립니다.
  addShape('path', {
    d: toLine(points.map(p => [x(p.value), y(p.astarCost)])),
    fill: 'none', stroke: ASTAR_COLOR, 'stroke-width': 2, 'stroke-dasharray': '6 5',
  });
  for (const p of points) {
    addShape('circle', { cx: x(p.value), cy: y(p.astarCost), r: 7, fill: 'none', stroke: ASTAR_COLOR, 'stroke-width': 2 });
  }

  addHover(x);
}

function describeQ(point) {
  if (!point.q) return '모든 시드 도달 실패';
  const { mean, min, max } = point.q;
  return `${mean.toFixed(2)} (${min.toFixed(2)}~${max.toFixed(2)})`;
}

function addHover(x) {
  const { condition, points } = current;
  const guide = addShape('line', { y1: MARGIN.top, y2: HEIGHT - MARGIN.bottom, stroke: TEXT_COLOR, visibility: 'hidden' });

  chart.onpointermove = event => {
    const pointerX = event.clientX - chart.getBoundingClientRect().left;
    const nearest = points.reduce((a, b) =>
      Math.abs(x(b.value) - pointerX) < Math.abs(x(a.value) - pointerX) ? b : a);
    const pointX = x(nearest.value);
    guide.setAttribute('x1', pointX);
    guide.setAttribute('x2', pointX);
    guide.setAttribute('visibility', 'visible');

    tooltip.textContent = [
      `${condition.label} ${condition.format(nearest.value)}`,
      `A*: ${nearest.astarCost.toFixed(2)} (${nearest.astarSteps}보)`,
      `Q-learning: ${describeQ(nearest)}`,
      `최소비용 도달: ${nearest.optimalCount}/${nearest.count}회`,
    ].join('\n');
    tooltip.classList.remove('hidden');
    const onRight = pointX + 16 + tooltip.offsetWidth < chart.clientWidth;
    tooltip.style.left = (onRight ? pointX + 16 : Math.max(0, pointX - 16 - tooltip.offsetWidth)) + 'px';
  };
  chart.onpointerleave = () => {
    guide.setAttribute('visibility', 'hidden');
    tooltip.classList.add('hidden');
  };
}

// ---------- 해석 문장과 표 ----------

const excessRate = point => (point.q.mean - point.astarCost) / point.astarCost * 100;

function showSummary() {
  const { condition, points } = current;
  const lines = [];

  const changes = points.slice(1).flatMap((p, i) =>
    p.astarPath === points[i].astarPath ? [] : [`${condition.format(points[i].value)}→${condition.format(p.value)}`]);
  lines.push(changes.length
    ? `A*의 경로가 바뀐 구간: ${changes.join(', ')}`
    : 'A*의 경로는 모든 단계에서 같습니다.');

  const matched = points.filter(p => p.optimalCount === p.count).length;
  lines.push(`Q-learning이 모든 시드에서 최소비용에 도달한 단계: ${points.length}개 중 ${matched}개`);

  const reached = points.filter(p => p.q);
  if (reached.length) {
    const worst = reached.reduce((a, b) => (excessRate(b) > excessRate(a) ? b : a));
    if (excessRate(worst) >= 0.05) {
      lines.push(`평균 비용 차이가 가장 큰 단계: ${condition.format(worst.value)} (A*보다 ${excessRate(worst).toFixed(1)}% 높음)`);
    }
  }
  const failures = points.reduce((sum, p) => sum + p.failures, 0);
  if (failures) lines.push(`목적지에 도달하지 못한 학습 ${failures}회는 평균에서 제외했습니다.`);

  document.getElementById('sweepSummary').replaceChildren(...lines.map(line => {
    const item = document.createElement('li');
    item.textContent = line;
    return item;
  }));
}

function showTable() {
  const { condition, points } = current;
  document.getElementById('sweepConditionName').textContent = condition.label;
  document.getElementById('sweepRows').replaceChildren(...points.map(p => {
    const row = document.createElement('tr');
    const values = [
      condition.format(p.value),
      p.astarCost.toFixed(2),
      p.astarSteps,
      describeQ(p),
      p.q ? excessRate(p).toFixed(1) + '%' : '-',
      `${p.optimalCount}/${p.count}`,
    ];
    for (const value of values) row.insertCell().textContent = value;
    return row;
  }));
}
