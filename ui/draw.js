// 캔버스 그리기: 지도, Q값 방향, 학습 과정 그래프

import { TYPES, state, samePosition } from './state.js';

const CELL_COLORS = ['#ffffff', '#344054', '#fdb022', '#8b5cf6', '#2e90fa']; // TYPES 순서
const ARROWS = ['↑', '→', '↓', '←', '↗', '↘', '↙', '↖'];                    // algorithms/grid-map.js의 행동 번호 순서
const LINE_COLOR = '#d0d5dd';

const mapCanvas = document.getElementById('grid');
const qCanvas = document.getElementById('qgrid');
const chartCanvas = document.getElementById('chart');

export function drawAll() {
  drawMap();
  drawQMap();
}

// 화면 너비에 맞춰 캔버스 크기를 정하고 칸 하나의 크기를 반환합니다.
function fitCanvas(canvas) {
  const panel = document.getElementById('centerPanel');
  const available = panel.clientWidth ? panel.clientWidth - 36 : 0;
  const maxWidth = Math.min(820, Math.max(480, available));
  const size = Math.max(24, Math.floor(Math.min(maxWidth / state.cols, 620 / state.rows)));
  canvas.width = size * state.cols;
  canvas.height = size * state.rows;
  return size;
}

function forEachCell(callback) {
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) callback(r, c);
  }
}

function drawCell(ctx, r, c, size, color) {
  ctx.fillStyle = color;
  ctx.fillRect(c * size, r * size, size, size);
  ctx.strokeStyle = LINE_COLOR;
  ctx.strokeRect(c * size, r * size, size, size);
}

// 네 경로가 겹쳐도 모두 보이도록 offset만큼 비켜서 그립니다.
function drawPath(ctx, path, color, size, offset) {
  if (path.length < 2) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, size * 0.12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const { r, c } of path) {
    ctx.lineTo((c + 0.5) * size + offset, (r + 0.5) * size - offset);
  }
  ctx.stroke();
}

function drawText(ctx, text, r, c, size, color, font) {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, (c + 0.5) * size, (r + 0.5) * size);
}

function drawMarker(ctx, { r, c }, text, color, size) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc((c + 0.5) * size, (r + 0.5) * size, size * 0.32, 0, Math.PI * 2);
  ctx.fill();
  drawText(ctx, text, r, c, size, 'white', `bold ${Math.max(11, size * 0.34)}px sans-serif`);
}

// 동적 상황의 한 시점: 바뀐 지도 위에 지나온 길, 계획한 길, 현재 위치를 그립니다.
// agents: [{ letter, color, slot, trail, plan }], slot은 겹치지 않게 비켜 그리는 순서(0~3)입니다.
export function drawMoment({ cells, changed = [], agents = [] }) {
  const ctx = mapCanvas.getContext('2d');
  const size = fitCanvas(mapCanvas);
  forEachCell((r, c) => drawCell(ctx, r, c, size, CELL_COLORS[cells[r][c]]));

  const inset = Math.max(1.5, size * 0.06);
  ctx.strokeStyle = '#d92d20';
  ctx.lineWidth = inset * 1.5;
  for (const { r, c } of changed) {
    ctx.strokeRect(c * size + inset, r * size + inset, size - 2 * inset, size - 2 * inset);
  }

  const offsetOf = slot => (slot - 1.5) * size * 0.14;
  for (const { color, slot, trail, plan } of agents) {
    ctx.setLineDash([size * 0.12, size * 0.2]);
    ctx.globalAlpha = 0.6;
    drawPath(ctx, plan, color, size, offsetOf(slot));
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    drawPath(ctx, trail, color, size, offsetOf(slot));
  }
  ctx.lineWidth = 1;
  drawStartAndGoal(ctx, size);

  // 네 위치가 한 칸에 겹쳐도 보이도록 칸을 넷으로 나누어 놓습니다.
  for (const { letter, color, slot, trail } of agents) {
    const { r, c } = trail.at(-1);
    const x = (c + (slot % 2 ? 0.74 : 0.26)) * size;
    const y = (r + (slot > 1 ? 0.74 : 0.26)) * size;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'white';
    ctx.font = `bold ${Math.max(9, size * 0.26)}px sans-serif`;
    ctx.fillText(letter, x, y + 0.5);
  }
}

function drawStartAndGoal(ctx, size) {
  drawMarker(ctx, state.start, 'S', '#12b76a', size);
  drawMarker(ctx, state.goal, 'G', '#f04438', size);
}

function drawMap() {
  const ctx = mapCanvas.getContext('2d');
  const size = fitCanvas(mapCanvas);
  forEachCell((r, c) => drawCell(ctx, r, c, size, CELL_COLORS[state.cells[r][c]]));
  const gap = size * 0.14;
  drawPath(ctx, state.bPath, '#0e9384', size, -1.5 * gap);
  drawPath(ctx, state.dPath, '#b54708', size, -0.5 * gap);
  drawPath(ctx, state.aPath, '#101828', size, 0.5 * gap);
  drawPath(ctx, state.qPath, '#e31b54', size, 1.5 * gap);
  drawStartAndGoal(ctx, size);
}

function drawQMap() {
  const ctx = qCanvas.getContext('2d');
  const size = fitCanvas(qCanvas);
  const { values = [], actions = [] } = state.qMap ?? {};
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 1);

  forEachCell((r, c) => {
    const index = r * state.cols + c;
    const isWall = state.cells[r][c] === TYPES.WALL;

    let color = '#fff';
    if (isWall) color = CELL_COLORS[TYPES.WALL];
    else if (state.qMap) color = `rgba(49,94,251,${0.08 + 0.55 * (values[index] - min) / (max - min)})`;
    drawCell(ctx, r, c, size, color);

    if (state.qMap && !isWall && !samePosition({ r, c }, state.goal)) {
      drawText(ctx, ARROWS[actions[index]], r, c, size, '#101828', `${Math.max(11, size * 0.42)}px sans-serif`);
    }
  });
  drawStartAndGoal(ctx, size);
}

// 에피소드를 최대 100여 개 구간으로 묶어 구간별 평균 비용을 구합니다. 실패(null)는 제외합니다.
function averageByBucket(episodeCosts) {
  const bucket = Math.max(1, Math.floor(episodeCosts.length / 100));
  const points = [];
  for (let i = 0; i < episodeCosts.length; i += bucket) {
    const costs = episodeCosts.slice(i, i + bucket).filter(cost => cost !== null);
    if (costs.length) {
      points.push({ episode: i + bucket / 2, cost: costs.reduce((a, b) => a + b, 0) / costs.length });
    }
  }
  return points;
}

export function drawChart(episodeCosts) {
  const ctx = chartCanvas.getContext('2d');
  const { width, height } = chartCanvas;
  const left = 35, top = 12, plotWidth = width - 48, plotHeight = height - 40;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);

  // 축
  ctx.strokeStyle = LINE_COLOR;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, height - 25);
  ctx.lineTo(width - 8, height - 25);
  ctx.stroke();

  if (!episodeCosts.length) {
    ctx.fillStyle = '#667085';
    ctx.font = '12px sans-serif';
    ctx.fillText('학습 후 에피소드별 이동 비용이 표시됩니다.', 48, height / 2);
    return;
  }

  const points = averageByBucket(episodeCosts);
  const max = Math.max(...points.map(p => p.cost), 1);
  const min = 0; // 비용은 음수가 없으므로 0부터 표시

  // 비용 곡선
  ctx.strokeStyle = '#315efb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const p of points) {
    ctx.lineTo(
      left + plotWidth * p.episode / episodeCosts.length,
      top + plotHeight * (max - p.cost) / (max - min),
    );
  }
  ctx.stroke();

  // 눈금과 이름
  ctx.fillStyle = '#667085';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'right';
  for (const t of [0, 0.5, 1]) {
    ctx.fillText((max - (max - min) * t).toFixed(1), 32, top + plotHeight * t + 3);
  }
  ctx.fillText('에피소드 ' + episodeCosts.length.toLocaleString(), width - 8, height - 7);
  ctx.textAlign = 'left';
  ctx.fillText('평균 비용', 3, 10);
}
