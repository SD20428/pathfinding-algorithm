// 두 값의 관계를 산점도 말고 다른 모양으로 보여 주는 그래프: 막대, 꺾은선, 상자그림, 히트맵
// 네 함수 모두 drawScatter와 같은 옵션을 받습니다.

import { COLOR, MARGIN, MEAN_COLOR, TALL_HEIGHT, TEXT, describeGroup, drawAxes, makeFrame, niceTicks, padRange } from './stat-chart.js';

const BOX_FILL = '#c7d3fd';
const HEAT_COLORS = ['#d6dffe', '#a3b6fc', '#6d8bfb', '#315efb', '#1a349b']; // 시드가 적은 칸부터 많은 칸까지

// 가로축에 시드 묶음을 같은 간격으로 놓습니다. 막대와 상자그림에 씁니다.
function drawSlots({ width, height, add }, { xName, yName, formatX, formatY }, groups, [y0, y1]) {
  const bottom = height - MARGIN.bottom;
  const left = MARGIN.left + 14;
  const right = width - MARGIN.right;
  const slot = (right - left) / groups.length;
  const y = value => bottom - (value - y0) / (y1 - y0) * (bottom - MARGIN.top);
  for (const tick of niceTicks(y0, y1)) {
    add('line', { x1: left, x2: right, y1: y(tick), y2: y(tick), stroke: '#e4e7ec' });
    add('text', { ...TEXT, x: left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, formatY(tick));
  }
  const labels = groups.map(({ from, to }) => (from === to ? formatX(from) : `${formatX(from)}~${formatX(to)}`));
  const every = Math.ceil((Math.max(...labels.map(label => label.length)) * 7.5 + 8) / slot); // 글자가 겹치면 건너뜁니다.
  labels.forEach((label, i) => {
    if (i % every === 0) add('text', { ...TEXT, 'font-size': 11, x: Math.max(left + slot * (i + 0.5), label.length * 3.5), y: bottom + 18, 'text-anchor': 'middle' }, label);
  });
  add('text', { ...TEXT, x: (left + right) / 2, y: height - 6, 'text-anchor': 'middle' }, xName);
  add('text', { ...TEXT, x: 0, y: 12 }, yName);
  return { y, slot, left, bottom, center: i => left + slot * (i + 0.5) };
}

// 세로선과 양 끝의 짧은 가로선
function drawRange(add, x, top, bottom, color) {
  add('line', { x1: x, x2: x, y1: top, y2: bottom, stroke: color, 'stroke-width': 2 });
  for (const end of [top, bottom]) add('line', { x1: x - 5, x2: x + 5, y1: end, y2: end, stroke: color, 'stroke-width': 2 });
}

// 막대: 묶음별 평균. 길이를 비교할 수 있도록 세로축은 항상 0에서 시작합니다.
export function drawBars(box, options) {
  const { title, description, groups } = options;
  const frame = makeFrame(box, title, description, TALL_HEIGHT);
  const { add, addTarget } = frame;
  const highest = Math.max(...groups.map(group => group.high)) * 1.05 || 1;
  const { y, slot, left, bottom, center } = drawSlots(frame, options, groups, [0, highest]);
  const barWidth = Math.min(64, slot * 0.7);
  groups.forEach((group, i) => {
    const [start, top] = [center(i) - barWidth / 2, y(group.mean)];
    const corner = Math.min(4, bottom - top);
    add('path', { d: `M${start},${bottom}V${top + corner}q0,${-corner} ${corner},${-corner}H${start + barWidth - corner}q${corner},0 ${corner},${corner}V${bottom}Z`, fill: COLOR });
    drawRange(add, center(i), y(group.high), y(Math.max(0, group.low)), MEAN_COLOR);
    addTarget(left + slot * i, slot, describeGroup(group, options));
  });
}

// 꺾은선: 묶음별 평균과 신뢰구간 띠. 가로축은 실제 값의 위치입니다.
export function drawMeanLine(box, options) {
  const { title, description, groups } = options;
  const frame = makeFrame(box, title, description, TALL_HEIGHT);
  const { add, addTarget } = frame;
  const { x, y, left, right } = drawAxes(frame, options, padRange(groups[0].x, groups.at(-1).x),
    padRange(Math.min(...groups.map(g => g.low)), Math.max(...groups.map(g => g.high))));
  const path = (list, key) => list.map(group => `${x(group.x)},${y(group[key])}`).join('L');
  add('path', { d: `M${path(groups, 'high')}L${path([...groups].reverse(), 'low')}Z`, fill: COLOR, 'fill-opacity': 0.15 });
  add('path', { d: `M${path(groups, 'mean')}`, fill: 'none', stroke: COLOR, 'stroke-width': 2, 'stroke-linejoin': 'round' });
  if (groups.length === 1) drawRange(add, x(groups[0].x), y(groups[0].high), y(groups[0].low), COLOR);
  for (const group of groups) add('circle', { cx: x(group.x), cy: y(group.mean), r: 5, fill: COLOR, stroke: 'white', 'stroke-width': 2 });
  groups.forEach((group, i) => {
    const start = i ? x((groups[i - 1].x + group.x) / 2) : left;
    const end = i < groups.length - 1 ? x((group.x + groups[i + 1].x) / 2) : right;
    addTarget(start, end - start, describeGroup(group, options));
  });
}

// 상자그림: 상자는 가운데 50%, 상자 안의 선은 중앙값, 세로선은 가운데 90%
export function drawBoxes(box, options) {
  const { title, description, boxes, xName, formatX, formatY } = options;
  const frame = makeFrame(box, title, description, TALL_HEIGHT);
  const { add, addTarget } = frame;
  const { y, slot, left, center } = drawSlots(frame, options, boxes,
    padRange(Math.min(...boxes.map(b => b.p5)), Math.max(...boxes.map(b => b.p95))));
  const boxWidth = Math.min(56, slot * 0.6);
  boxes.forEach((b, i) => {
    const start = center(i) - boxWidth / 2;
    drawRange(add, center(i), y(b.p95), y(b.p5), COLOR);
    add('rect', { x: start, y: y(b.p75), width: boxWidth, height: Math.max(1, y(b.p25) - y(b.p75)), rx: 3, fill: BOX_FILL, stroke: COLOR, 'stroke-width': 1.5 });
    add('line', { x1: start, x2: start + boxWidth, y1: y(b.median), y2: y(b.median), stroke: MEAN_COLOR, 'stroke-width': 2.5 });
    addTarget(left + slot * i, slot, `${xName} ${formatX(b.from)} ~ ${formatX(b.to)}\n중앙값 ${formatY(b.median)}\n가운데 50% ${formatY(b.p25)} ~ ${formatY(b.p75)}\n가운데 90% ${formatY(b.p5)} ~ ${formatY(b.p95)}\n시드 ${b.count.toLocaleString()}개`);
  });
}

// 히트맵: 칸마다 시드 수를 색의 진하기로 나타냅니다.
export function drawHeatmap(box, options) {
  const { title, description, heatmap, xName, yName, formatX, formatY } = options;
  const frame = makeFrame(box, title, description, TALL_HEIGHT);
  const { svg, tooltip, add, showTooltip } = frame;
  const { x: binsX, y: binsY, counts } = heatmap;
  const edge = ({ low, width }, i) => low + width * i;
  const { x, y } = drawAxes(frame, options, [binsX.low, edge(binsX, binsX.bins)], [binsY.low, edge(binsY, binsY.bins)]);

  // 시드가 적은 칸도 구별되도록 제곱근으로 단계를 나눕니다.
  const most = Math.max(1, ...counts.flat());
  const limits = HEAT_COLORS.map((_, i) => Math.floor(most * ((i + 1) / HEAT_COLORS.length) ** 2));
  const colorOf = count => HEAT_COLORS[limits.findIndex(limit => count <= limit)];
  counts.forEach((column, i) => column.forEach((count, j) => {
    if (!count) return;
    const [left, top] = [x(edge(binsX, i)), y(edge(binsY, j + 1))];
    add('rect', {
      x: left + 0.5, y: top + 0.5, width: Math.max(1, x(edge(binsX, i + 1)) - left - 1),
      height: Math.max(1, y(edge(binsY, j)) - top - 1), fill: colorOf(count),
    });
  }));

  const legend = document.createElement('div');
  legend.className = 'legend';
  legend.append('칸마다 시드 수', ...limits.flatMap((limit, i) => {
    const from = (limits[i - 1] ?? 0) + 1;
    if (limit < from) return []; // 시드가 적어 비어 있는 단계
    const item = document.createElement('span');
    const dot = document.createElement('i');
    dot.className = 'dot';
    dot.style.background = HEAT_COLORS[i];
    item.append(dot, from === limit ? String(limit) : `${from.toLocaleString()}~${limit.toLocaleString()}`);
    return [item];
  }));
  svg.after(legend);

  const picked = add('rect', { fill: 'none', stroke: MEAN_COLOR, 'stroke-width': 2, visibility: 'hidden', 'pointer-events': 'none' });
  const hide = () => {
    tooltip.classList.add('hidden');
    picked.setAttribute('visibility', 'hidden');
  };
  svg.onpointermove = event => {
    const area = svg.getBoundingClientRect();
    const i = Math.floor((event.clientX - area.left - x(binsX.low)) / (x(edge(binsX, 1)) - x(binsX.low)));
    const j = Math.floor((y(binsY.low) - (event.clientY - area.top)) / (y(binsY.low) - y(edge(binsY, 1))));
    const count = counts[i]?.[j];
    if (!count) return hide();
    const [left, right, top, bottom] = [x(edge(binsX, i)), x(edge(binsX, i + 1)), y(edge(binsY, j + 1)), y(edge(binsY, j))];
    for (const [key, value] of Object.entries({ x: left, y: top, width: right - left, height: bottom - top, visibility: 'visible' })) picked.setAttribute(key, value);
    showTooltip(`${xName}: ${formatX(edge(binsX, i))} ~ ${formatX(edge(binsX, i + 1))}\n${yName}: ${formatY(edge(binsY, j))} ~ ${formatY(edge(binsY, j + 1))}\n시드 ${count.toLocaleString()}개`, right, top);
  };
  svg.onpointerleave = hide;
}
