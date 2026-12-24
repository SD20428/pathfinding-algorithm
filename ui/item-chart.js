// 값을 묶지 않고 하나씩 그리는 그래프: 산점도, 막대, 꺾은선, 영역, 히트맵, 누적
// 시드가 수만 개여도 느려지지 않도록, 스크롤해서 보이는 부분만 캔버스에 그립니다.

import { COLOR, niceTicks } from './stat-chart.js';

const HEIGHT = 440;
const TOP = 30;
const BOTTOM = 44;
const LEFT = 70;
const RIGHT = 14;
const INK = '#101828';
const MUTED = '#667085';
const GRID = '#e4e7ec';
const FONT = '12px "Segoe UI", "Malgun Gothic", sans-serif';
const HEAT = [[214, 223, 254], [109, 139, 251], [49, 94, 251], [16, 32, 110]]; // 작은 값부터 큰 값까지

// 크기 조절 막대의 단계
const ZOOMS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 40]; // 그래프 너비의 배율
const CELLS = [4, 6, 8, 10, 12, 16, 20, 26, 32, 40]; // 히트맵 칸의 크기(px)
const COMFORTABLE = 4; // 처음에는 하나의 너비가 이 정도(px)는 되게 합니다.

const levels = new WeakMap(); // 그래프 → 고른 크기. 화면 크기가 바뀌어 다시 그려도 유지합니다.

function rangeOf(values) {
  let [low, high] = [Infinity, -Infinity];
  for (const value of values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  return [low, high];
}

function pad([low, high]) {
  const space = (high - low) * 0.03 || Math.abs(low) * 0.05 || 1;
  return [low - space, high + space];
}

// 작은 순서로 정렬된 값에서 target 이상인 첫 번째 위치
function lowerBound(values, target) {
  let [start, end] = [0, values.length];
  while (start < end) {
    const middle = (start + end) >> 1;
    if (values[middle] < target) start = middle + 1;
    else end = middle;
  }
  return start;
}

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function heatColor(share) {
  const place = Math.max(0, Math.min(1, share)) * (HEAT.length - 1);
  const i = Math.min(HEAT.length - 2, Math.floor(place));
  return `rgb(${HEAT[i].map((from, k) => Math.round(from + (HEAT[i + 1][k] - from) * (place - i)))})`;
}

// type: 'scatter' | 'bar' | 'line' | 'area' | 'heatmap'
// place: 'rank'(하나씩 같은 간격으로 놓음) | 'value'(x값의 실제 위치에 놓음)
// items: { x, y, seed } 같은 길이의 배열. x가 작은 순서로 정렬되어 있어야 합니다.
// reference: 기준선 { value, label }, labelOf(i): i번째 표시의 가로축 글자, describe(i): 마우스를 올렸을 때의 설명
export function drawItems(box, options) {
  const { type, place, title, description, xName, yName, items, formatX, formatY, reference, describe, onPick } = options;
  const { x: xs, y: ys } = items;
  const labelOf = options.labelOf ?? (i => formatX(xs[i]));
  const count = xs.length;
  const heatmap = type === 'heatmap';

  box.className = 'line-chart item-chart';
  const head = make('div', 'item-head');
  const slider = make('input');
  Object.assign(slider, { type: 'range', min: 1, max: ZOOMS.length, step: 1 });
  const control = make('label', '', '크기');
  control.append(slider);
  head.append(make('h3', '', title), control);
  const scroller = make('div', 'item-scroll');
  scroller.tabIndex = 0;
  const inner = make('div');
  const holder = make('div', 'item-view');
  const canvas = make('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${title}. ${description}`);
  const mark = make('div', 'item-mark hidden');
  holder.append(canvas, mark);
  inner.append(holder);
  scroller.append(inner);
  const tooltip = make('div', 'line-tooltip hidden');
  box.replaceChildren(head, scroller, make('p', 'small', description), tooltip);

  scroller.style.height = HEIGHT + (heatmap ? 0 : 16) + 'px'; // 16은 가로 스크롤 막대 자리
  scroller.style.overflow = heatmap ? 'hidden scroll' : 'auto hidden';
  const view = scroller.clientWidth;
  const plot = view - LEFT - RIGHT;
  if (plot <= 0) return; // 숨겨져 있으면 너비를 알 수 없습니다.
  const pixels = window.devicePixelRatio || 1;
  canvas.width = view * pixels;
  canvas.height = HEIGHT * pixels;
  holder.style.width = canvas.style.width = view + 'px';
  holder.style.height = canvas.style.height = HEIGHT + 'px';
  const ctx = canvas.getContext('2d');

  // ---------- 값의 범위 ----------

  const fromZero = type === 'bar' || type === 'area';
  const yRange = rangeOf(ys);
  if (reference) yRange.push(reference.value);
  const [lowest, highest] = [Math.min(...yRange), Math.max(...yRange)];
  const [y0, y1] = fromZero ? [0, highest * 1.05 || 1] : pad([lowest, highest]);
  const yOf = value => HEIGHT - BOTTOM - (value - y0) / (y1 - y0) * (HEIGHT - TOP - BOTTOM);
  const [x0, x1] = pad([xs[0], xs[count - 1]]);
  let minGap = Infinity; // 이웃한 두 값의 가장 좁은 간격. 막대가 겹치지 않는 너비를 정합니다.
  if (place === 'value') for (let i = 1; i < count; i++) if (xs[i] > xs[i - 1]) minGap = Math.min(minGap, xs[i] - xs[i - 1]);
  // 히트맵의 색은 양 끝 0.5%를 뺀 범위로 정해, 아주 큰 값 몇 개 때문에 옅어지지 않게 합니다.
  const ordered = heatmap ? Float64Array.from(ys).sort() : null;
  const [c0, c1] = heatmap ? [0.005, 0.995].map(share => ordered[Math.round((count - 1) * share)]) : [];

  if (heatmap) {
    const legend = make('div', 'legend', yName);
    const bar = make('i', 'item-gradient');
    bar.style.background = `linear-gradient(to right, ${HEAT.map(color => `rgb(${color})`)})`;
    legend.append(`${formatY(c0)} 이하`, bar, `${formatY(c1)} 이상`);
    legend.firstChild.textContent += ': ';
    scroller.after(legend);
  }

  // ---------- 크기 ----------

  let slot, width, cell, columns; // 표시 하나의 너비, 전체 너비, 히트맵 칸의 크기와 한 줄의 칸 수
  const fit = Math.max(1, plot / count);
  const autoLevel = () => {
    if (heatmap) return Math.max(3, CELLS.findLastIndex(size => Math.ceil(count / Math.floor(plot / size)) * size <= HEIGHT - TOP) + 1);
    return place === 'value' ? 1 : ZOOMS.findIndex(zoom => fit * zoom >= COMFORTABLE) + 1;
  };
  const key = `${type}/${xName}/${yName}/${count}`;
  const saved = levels.get(box);
  slider.value = saved?.key === key ? saved.level : autoLevel();

  function resize() {
    const level = slider.value - 1;
    if (heatmap) {
      cell = CELLS[level];
      columns = Math.max(1, Math.floor(plot / cell));
      inner.style.height = TOP + Math.ceil(count / columns) * cell + 8 + 'px';
      return;
    }
    slot = fit * ZOOMS[level];
    width = place === 'rank' ? slot * count : plot * ZOOMS[level];
    inner.style.width = LEFT + width + RIGHT + 'px';
  }
  const positionOf = i => (place === 'rank' ? (i + 0.5) * slot : (xs[i] - x0) / (x1 - x0) * width);
  const indexAt = position => (place === 'rank'
    ? Math.max(0, Math.min(count, Math.floor(position / slot)))
    : lowerBound(xs, x0 + position / width * (x1 - x0)));

  // ---------- 그리기 ----------

  function text(value, x, y, align = 'center', color = MUTED) {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  }

  function horizontal(y, color, dash = []) {
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(LEFT, y);
    ctx.lineTo(view - RIGHT, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawHeatmap() {
    const firstRow = Math.max(0, Math.floor((scroller.scrollTop - TOP) / cell));
    const lastRow = Math.ceil((scroller.scrollTop + HEIGHT) / cell);
    let labelled = -Infinity;
    for (let row = firstRow; row <= lastRow; row++) {
      const top = TOP + row * cell - scroller.scrollTop;
      const start = row * columns;
      if (start >= count) break;
      for (let i = start; i < Math.min(count, start + columns); i++) {
        ctx.fillStyle = heatColor((ys[i] - c0) / (c1 - c0 || 1));
        ctx.fillRect(LEFT + (i - start) * cell, top, cell - 1, cell - 1);
      }
      if (top - labelled >= 44) { // 줄의 첫 칸에 해당하는 x값
        text(labelOf(start), LEFT - 8, top + Math.min(cell, 12), 'right');
        labelled = top;
      }
    }
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, view, TOP - 6);
    text(`${xName}: 작은 값부터 왼쪽 → 오른쪽, 위 → 아래`, 0, 14, 'left');
  }

  function drawMarks(offset) {
    const start = Math.max(0, indexAt(offset) - 1);
    const end = Math.min(count, indexAt(offset + plot) + 2);
    const screenX = i => LEFT + positionOf(i) - offset;
    const base = yOf(y0);
    ctx.fillStyle = ctx.strokeStyle = COLOR;
    if (type === 'bar') {
      const room = place === 'rank' ? slot : minGap / (x1 - x0) * width;
      const barWidth = Math.min(40, Math.max(1, room >= 3 ? room - 1 : room * 0.75));
      for (let i = start; i < end; i++) ctx.fillRect(screenX(i) - barWidth / 2, yOf(ys[i]), barWidth, base - yOf(ys[i]));
      return;
    }
    if (type === 'scatter') {
      const radius = Math.min(6, 2 + slider.value * 0.4);
      ctx.globalAlpha = Math.max(0.15, Math.min(0.8, plot * 3 / (end - start)));
      // 점 하나를 미리 그려 두고 찍어서 5만 개도 빠르게 그립니다.
      const dot = make('canvas');
      dot.width = dot.height = Math.ceil(radius * 2 * pixels);
      const pen = dot.getContext('2d');
      pen.fillStyle = COLOR;
      pen.arc(dot.width / 2, dot.width / 2, radius * pixels, 0, Math.PI * 2);
      pen.fill();
      for (let i = start; i < end; i++) ctx.drawImage(dot, screenX(i) - radius, yOf(ys[i]) - radius, radius * 2, radius * 2);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.beginPath();
    for (let i = start; i < end; i++) ctx.lineTo(screenX(i), yOf(ys[i]));
    ctx.lineWidth = slot < 3 && place === 'rank' ? 1 : 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineWidth = 1;
    if (type === 'area') {
      ctx.lineTo(screenX(end - 1), base);
      ctx.lineTo(screenX(start), base);
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (plot / (end - start) >= 8) {
      for (let i = start; i < end; i++) {
        ctx.beginPath();
        ctx.arc(screenX(i), yOf(ys[i]), 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawLabels(offset) {
    const y = HEIGHT - BOTTOM + 18;
    if (place === 'rank') {
      let next = -Infinity;
      const every = Math.max(1, Math.ceil(80 / slot));
      for (let i = Math.ceil(indexAt(offset) / every) * every; i < count; i += every) {
        const x = LEFT + positionOf(i) - offset;
        if (x > view - RIGHT) break;
        if (x >= next) text(labelOf(i), x, y);
        next = x + 70;
      }
    } else {
      const valueAt = position => x0 + position / width * (x1 - x0);
      for (const tick of niceTicks(valueAt(offset), valueAt(offset + plot), Math.max(3, Math.min(10, Math.floor(plot / 90))))) {
        text(formatX(tick), LEFT + (tick - x0) / (x1 - x0) * width - offset, y);
      }
    }
    text(xName, LEFT + plot / 2, HEIGHT - 6);
  }

  function draw() {
    ctx.setTransform(pixels, 0, 0, pixels, 0, 0);
    ctx.clearRect(0, 0, view, HEIGHT);
    ctx.font = FONT;
    if (heatmap) return drawHeatmap();
    const offset = scroller.scrollLeft;
    for (const tick of niceTicks(y0, y1)) {
      horizontal(yOf(tick), GRID);
      text(formatY(tick), LEFT - 8, yOf(tick) + 4, 'right');
    }
    text(yName, 0, 14, 'left');
    ctx.save();
    ctx.beginPath();
    ctx.rect(LEFT, TOP - 8, plot + RIGHT, HEIGHT - TOP - BOTTOM + 8);
    ctx.clip();
    drawMarks(offset);
    ctx.restore();
    if (reference) {
      horizontal(yOf(reference.value), INK, [4, 3]);
      text(reference.label, view - RIGHT, 14, 'right', INK);
    }
    drawLabels(offset);
  }

  // ---------- 마우스 ----------

  // 마우스 아래의 표시: { i, x, y } (화면 위치)
  function find(event) {
    const area = canvas.getBoundingClientRect();
    const [x, y] = [event.clientX - area.left, event.clientY - area.top];
    if (heatmap) {
      const column = Math.floor((x - LEFT) / cell);
      const row = Math.floor((y - TOP + scroller.scrollTop) / cell);
      const i = row * columns + column;
      if (column < 0 || column >= columns || row < 0 || i >= count || y < TOP - 6) return null;
      return { i, x: LEFT + (column + 0.5) * cell - 0.5, y: TOP + (row + 0.5) * cell - scroller.scrollTop - 0.5 };
    }
    const offset = scroller.scrollLeft;
    if (x < LEFT || x > view - RIGHT || y > HEIGHT - BOTTOM) return null;
    const position = x - LEFT + offset;
    const spot = i => ({ i, x: LEFT + positionOf(i) - offset, y: yOf(ys[i]) });
    if (type === 'scatter') {
      let [best, limit] = [null, 12];
      for (let i = indexAt(position - 12); i < count && positionOf(i) <= position + 12; i++) {
        const distance = Math.hypot(positionOf(i) - position, yOf(ys[i]) - y);
        if (distance < limit) [best, limit] = [i, distance];
      }
      return best === null ? null : spot(best);
    }
    const near = Math.min(count - 1, indexAt(position));
    if (place === 'rank' || near === 0) return spot(near);
    return spot(position - positionOf(near - 1) < positionOf(near) - position ? near - 1 : near);
  }

  function hide() {
    mark.classList.add('hidden');
    tooltip.classList.add('hidden');
    canvas.style.cursor = '';
  }

  holder.onpointermove = event => {
    const target = find(event);
    if (!target) return hide();
    const size = heatmap ? cell + 3 : 12;
    mark.style.width = mark.style.height = size + 'px';
    mark.style.left = target.x - size / 2 + 'px';
    mark.style.top = target.y - size / 2 + 'px';
    mark.style.borderRadius = heatmap ? '2px' : '50%';
    mark.classList.remove('hidden');
    tooltip.textContent = describe(target.i);
    tooltip.classList.remove('hidden');
    const after = target.x + 14;
    tooltip.style.left = (after + tooltip.offsetWidth < view ? after : Math.max(0, target.x - 14 - tooltip.offsetWidth)) + 'px';
    tooltip.style.top = scroller.offsetTop + Math.max(0, Math.min(target.y, HEIGHT - BOTTOM - tooltip.offsetHeight)) + 'px';
    canvas.style.cursor = onPick ? 'pointer' : '';
  };
  holder.onpointerleave = hide;
  holder.onclick = event => {
    const target = find(event);
    if (target) onPick?.(target.i);
  };

  let waiting = false;
  scroller.onscroll = () => {
    hide();
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      draw();
    });
  };
  slider.oninput = () => {
    // 보고 있던 곳이 크기를 바꿔도 가운데에 남게 합니다.
    const middle = heatmap
      ? (scroller.scrollTop + HEIGHT / 2) / inner.offsetHeight
      : (scroller.scrollLeft + plot / 2) / width;
    levels.set(box, { key, level: slider.value });
    resize();
    if (heatmap) scroller.scrollTop = middle * inner.offsetHeight - HEIGHT / 2;
    else scroller.scrollLeft = middle * width - plot / 2;
    hide();
    draw();
  };
  resize();
  draw();
}
