// 꺾은선 그래프 하나를 그립니다. 가로축은 조건을 같은 간격으로 놓습니다.

const HEIGHT = 230;
const MARGIN = { top: 14, right: 18, bottom: 44, left: 52 };
const TEXT = { fill: '#667085', 'font-size': 12 };

function makeTicks(max) {
  const rough = (max || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map(n => n * power).find(n => n >= rough * 0.999);
  return Array.from({ length: Math.ceil((max || 1) / step - 1e-9) + 1 }, (_, i) => Number((i * step).toPrecision(6)));
}

const format = value => (value === null ? '-' : value.toLocaleString(undefined, value < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 }));

// series: [{ name, color, dash, values }], values의 null은 값이 없는 지점입니다.
export function drawLineChart(box, { title, xName, xLabels, series }, metric, max) {
  box.className = 'line-chart';
  const heading = document.createElement('h3');
  heading.textContent = title;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${title}: ${xName}에 따른 ${metric}`);
  const tooltip = document.createElement('div');
  tooltip.className = 'line-tooltip hidden';
  box.replaceChildren(heading, svg, tooltip);

  const add = (name, attributes, text) => {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    if (text !== undefined) shape.textContent = text;
    svg.append(shape);
    return shape;
  };

  const width = svg.clientWidth;
  svg.setAttribute('viewBox', `0 0 ${width} ${HEIGHT}`);
  const ticks = makeTicks(max);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = i => MARGIN.left + plotWidth * (xLabels.length === 1 ? 0.5 : i / (xLabels.length - 1));
  const y = value => MARGIN.top + plotHeight * (1 - value / ticks.at(-1));

  for (const tick of ticks) {
    add('line', { x1: MARGIN.left, x2: width - MARGIN.right, y1: y(tick), y2: y(tick), stroke: '#e4e7ec' });
    add('text', { ...TEXT, x: MARGIN.left - 8, y: y(tick) + 4, 'text-anchor': 'end' }, tick.toLocaleString());
  }
  xLabels.forEach((label, i) =>
    add('text', { ...TEXT, x: x(i), y: HEIGHT - 26, 'text-anchor': 'middle' }, label.toLocaleString(undefined, { maximumFractionDigits: 5 })));
  add('text', { ...TEXT, x: MARGIN.left + plotWidth / 2, y: HEIGHT - 6, 'text-anchor': 'middle' }, xName);
  const guide = add('line', { y1: MARGIN.top, y2: HEIGHT - MARGIN.bottom, stroke: '#667085', visibility: 'hidden' });

  for (const { color, dash, values } of series) {
    let path = '';
    values.forEach((value, i) => {
      if (value === null) return;
      path += `${i && values[i - 1] !== null ? 'L' : 'M'}${x(i)},${y(value)}`;
    });
    add('path', { d: path, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-dasharray': dash });
    values.forEach((value, i) => {
      if (value !== null) add('circle', { cx: x(i), cy: y(value), r: 4, fill: color, stroke: 'white', 'stroke-width': 1.5 });
    });
  }

  svg.onpointermove = event => {
    const pointer = event.clientX - svg.getBoundingClientRect().left;
    const i = xLabels.reduce((best, _, k) => (Math.abs(x(k) - pointer) < Math.abs(x(best) - pointer) ? k : best), 0);
    guide.setAttribute('x1', x(i));
    guide.setAttribute('x2', x(i));
    guide.setAttribute('visibility', 'visible');
    tooltip.textContent = [`${xName} ${xLabels[i]}`, ...series.map(s => `${s.name}: ${format(s.values[i])}`)].join('\n');
    tooltip.classList.remove('hidden');
    const onRight = x(i) + 12 + tooltip.offsetWidth < width;
    tooltip.style.left = (onRight ? x(i) + 12 : Math.max(0, x(i) - 12 - tooltip.offsetWidth)) + 'px';
  };
  svg.onpointerleave = () => {
    guide.setAttribute('visibility', 'hidden');
    tooltip.classList.add('hidden');
  };
}
