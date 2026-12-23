// 통계 그래프 두 가지: 분포(막대)와 신뢰구간(점과 세로선). 값에 마우스를 올리면 자세히 보입니다.

const HEIGHT = 250;
const MARGIN = { top: 26, right: 18, bottom: 44, left: 56 };
const TEXT = { fill: '#667085', 'font-size': 12 };
const COLOR = '#315efb';
const REFERENCE = '#667085';

function niceTicks(low, high) {
  const rough = (high - low || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map(n => n * power).find(n => n >= rough * 0.999);
  const ticks = [];
  for (let i = Math.ceil(low / step - 1e-9); i * step <= high + step * 1e-9; i++) ticks.push(Number((i * step).toPrecision(8)));
  return ticks;
}

function makeFrame(box, title, description) {
  box.className = 'line-chart stat-chart';
  const heading = document.createElement('h3');
  heading.textContent = title;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${title}. ${description}`);
  svg.style.height = HEIGHT + 'px';
  const note = document.createElement('p');
  note.className = 'small';
  note.textContent = description;
  const tooltip = document.createElement('div');
  tooltip.className = 'line-tooltip hidden';
  box.replaceChildren(heading, svg, note, tooltip);

  const width = svg.clientWidth;
  svg.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
  const add = (name, attributes, text) => {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    if (text !== undefined) shape.textContent = text;
    svg.append(shape);
    return shape;
  };
  // 막대나 점보다 넓은 투명한 칸이 마우스를 받습니다.
  const addTarget = (left, targetWidth, text) => {
    const target = add('rect', { x: left, y: MARGIN.top, width: targetWidth, height: HEIGHT - MARGIN.top - MARGIN.bottom, fill: 'transparent' });
    target.onpointerenter = () => {
      target.setAttribute('fill', 'rgba(16,24,40,.06)');
      tooltip.textContent = text;
      tooltip.classList.remove('hidden');
      const right = left + targetWidth + 8;
      tooltip.style.left = (right + tooltip.offsetWidth < width ? right : Math.max(0, left - 8 - tooltip.offsetWidth)) + 'px';
    };
    target.onpointerleave = () => {
      target.setAttribute('fill', 'transparent');
      tooltip.classList.add('hidden');
    };
  };
  return { width, add, addTarget };
}

const plotBottom = HEIGHT - MARGIN.bottom;

// histogram: { low, width, counts }, marker: 기준선 { value, label }
export function drawHistogram(box, { title, description, xName, histogram, marker, format }) {
  const { width, add, addTarget } = makeFrame(box, title, description);
  const { low, width: binWidth, counts } = histogram;
  const total = counts.reduce((a, b) => a + b, 0);
  const from = Math.min(low, marker.value);
  const to = Math.max(low + binWidth * counts.length, marker.value);
  const x = value => MARGIN.left + (value - from) / (to - from) * (width - MARGIN.left - MARGIN.right);
  const ticks = niceTicks(0, Math.max(...counts) * 1.05);
  const top = Math.max(ticks.at(-1), Math.max(...counts));
  const y = value => plotBottom - value / top * (plotBottom - MARGIN.top);

  for (const tick of ticks) {
    add('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick), stroke: '#e4e7ec' });
    add('text', { ...TEXT, x: MARGIN.left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, tick.toLocaleString());
  }
  for (const tick of niceTicks(from, to)) {
    add('text', { ...TEXT, x: x(tick), y: HEIGHT - 26, 'text-anchor': 'middle' }, format(tick));
  }
  add('text', { ...TEXT, x: (MARGIN.left + width - MARGIN.right) / 2, y: HEIGHT - 6, 'text-anchor': 'middle' }, xName);
  counts.forEach((count, i) => {
    const left = x(low + binWidth * i);
    const barWidth = x(low + binWidth * (i + 1)) - left;
    if (count) add('rect', { x: left + 0.75, y: y(count), width: Math.max(1, barWidth - 1.5), height: plotBottom - y(count), rx: 1.5, fill: COLOR });
  });
  add('line', { x1: x(marker.value), x2: x(marker.value), y1: MARGIN.top - 6, y2: plotBottom, stroke: '#101828', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' });
  const nearRight = x(marker.value) > width * 0.6;
  add('text', { ...TEXT, fill: '#101828', x: x(marker.value) + (nearRight ? -6 : 6), y: MARGIN.top - 10, 'text-anchor': nearRight ? 'end' : 'start' }, marker.label);
  counts.forEach((count, i) => {
    const start = low + binWidth * i;
    // 양 끝 막대에는 범위를 벗어난 값도 들어 있습니다.
    const range = i === 0 ? `${format(start + binWidth)} 미만`
      : i === counts.length - 1 ? `${format(start)} 이상` : `${format(start)} ~ ${format(start + binWidth)}`;
    addTarget(x(start), x(start + binWidth) - x(start), `${range}\n시드 ${count.toLocaleString()}개 (${(count / total * 100).toFixed(1)}%)`);
  });
}

// points: [{ label, count, mean, low, high }], reference: 차이가 없음을 뜻하는 값
export function drawIntervals(box, { title, description, xName, points, reference, format }) {
  const { width, add, addTarget } = makeFrame(box, title, description);
  const lowest = Math.min(reference, ...points.map(p => p.low));
  const highest = Math.max(reference, ...points.map(p => p.high));
  const padding = (highest - lowest) * 0.08 || 0.1;
  const from = lowest - padding;
  const to = highest + padding;
  const y = value => plotBottom - (value - from) / (to - from) * (plotBottom - MARGIN.top);
  const slot = (width - MARGIN.left - MARGIN.right) / points.length;
  const x = i => MARGIN.left + slot * (i + 0.5);

  for (const tick of niceTicks(from, to)) {
    add('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick), stroke: '#e4e7ec' });
    add('text', { ...TEXT, x: MARGIN.left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, format(tick));
  }
  add('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(reference), y2: y(reference), stroke: REFERENCE, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' });
  add('text', { ...TEXT, x: MARGIN.left, y: MARGIN.top - 12 }, '점선: 두 방법이 같음');
  add('text', { ...TEXT, x: (MARGIN.left + width - MARGIN.right) / 2, y: HEIGHT - 6, 'text-anchor': 'middle' }, xName);
  points.forEach((point, i) => {
    add('text', { ...TEXT, 'font-size': slot < 48 ? 10 : 12, x: x(i), y: HEIGHT - 26, 'text-anchor': 'middle' }, point.label);
    add('line', { x1: x(i), x2: x(i), y1: y(point.low), y2: y(point.high), stroke: COLOR, 'stroke-width': 2 });
    for (const end of [point.low, point.high]) add('line', { x1: x(i) - 5, x2: x(i) + 5, y1: y(end), y2: y(end), stroke: COLOR, 'stroke-width': 2 });
    add('circle', { cx: x(i), cy: y(point.mean), r: 4.5, fill: COLOR, stroke: 'white', 'stroke-width': 2 });
    addTarget(MARGIN.left + slot * i, slot,
      `${xName} ${point.label}\n평균 ${format(point.mean)}\n95% 구간 ${format(point.low)} ~ ${format(point.high)}\n시드 ${point.count.toLocaleString()}개`);
  });
}
