// 대형 그리드: 탐색한 범위를 나란히 보여 주고, 지도 크기를 늘리며 시간을 비교합니다.

import { requestLarge } from './api.js';
import { drawLineChart } from './line-chart.js';
import { fillTable, formatMs, median, readInteger, round, runJobs, saveCsv } from './tools.js';

const $ = id => document.getElementById(id);

const KINDS = ['평지', '장애물 20%', '비용 혼합(선호 없음)', '비용 혼합(선호 있음)', '복합 도심']; // algorithms/large-grid.js, city-map.js와 같아야 합니다.
const SIZES = [20, 50, 100, 150, 200];

const METHODS = {
  b: { name: 'BFS', color: '#0e9384', dash: '' },
  d: { name: '다익스트라', color: '#b54708', dash: '' },
  a: { name: 'A*(기본 추정)', color: '#101828', dash: '6 4' },
  f: { name: 'A*(맞춤 추정)', color: '#315efb', dash: '2 3' },
};

// 칸 종류(일반, 장애물, 혼잡, 경사, 선호)의 색. 확인한 칸이 잘 보이도록 연하게 칠합니다.
const PALE = ['#ffffff', '#344054', '#fde3ad', '#e0d5fd', '#c9e3fe'];
const MIN_PIXELS = 700; // 캔버스 해상도의 최솟값
const REPLAY_MS = 2500; // 가장 오래 걸리는 방법의 재생 시간

let data = null;
let views = {};
let animation = null;
let sizeReport = null;
let runLarge = null;

function showStatus(id, message, type = '') {
  $(id).textContent = message;
  $(id).className = 'status ' + type;
}

// ---------- 탐색 범위 ----------

function makeViews() {
  views = {};
  $('largeViews').replaceChildren(...Object.entries(METHODS).map(([key, { name, color }]) => {
    const box = document.createElement('div');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = cellSize() * data.size;
    canvas.setAttribute('role', 'img');
    const heading = document.createElement('h3');
    heading.textContent = name;
    const note = document.createElement('p');
    const { trace, turns, cost, time } = data.results[key];
    const checked = new Set(trace).size; // 같은 칸을 다른 방향으로 다시 확인해도 한 칸으로 셉니다.
    const open = data.cells.filter(kind => kind !== 1).length;
    note.textContent = `확인한 칸 ${checked.toLocaleString()}개 (${(checked / open * 100).toFixed(0)}%) · 비용 ${cost.toFixed(1)} · 전환 ${turns}회 · ${formatMs(time)} ms`;
    canvas.setAttribute('aria-label', `${name}: ${note.textContent}`);
    box.append(heading, canvas, note);
    views[key] = { ctx: canvas.getContext('2d'), color, drawn: 0, finished: false };
    return box;
  }));
}

const cellSize = () => Math.ceil(MIN_PIXELS / data.size); // 정수여야 칸 사이에 틈이 생기지 않습니다.

function paintCells(ctx, cells, color, alpha = 1) {
  const size = cellSize();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (const index of cells) {
    ctx.fillRect((index % data.size) * size, Math.floor(index / data.size) * size, size, size);
  }
  ctx.globalAlpha = 1;
}

function drawMarker(ctx, index, color) {
  const size = cellSize();
  ctx.beginPath();
  ctx.arc((index % data.size + 0.5) * size, (Math.floor(index / data.size) + 0.5) * size, 10, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function finish(view, path) {
  const size = cellSize();
  const { ctx } = view;
  const trace = () => {
    ctx.beginPath();
    for (const index of path) ctx.lineTo((index % data.size + 0.5) * size, (Math.floor(index / data.size) + 0.5) * size);
    ctx.stroke();
  };
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 9;
  trace();
  ctx.strokeStyle = '#e31b54';
  ctx.lineWidth = 5;
  trace();
  view.finished = true;
}

function restart() {
  cancelAnimationFrame(animation);
  const byKind = PALE.map((_, kind) => data.cells.flatMap((k, i) => (k === kind ? [i] : [])));
  for (const view of Object.values(views)) {
    byKind.forEach((cells, kind) => paintCells(view.ctx, cells, PALE[kind]));
    view.drawn = 0;
    view.finished = false;
  }
}

// 모든 방법을 같은 속도(칸 수)로 재생하므로 적게 확인한 방법이 먼저 끝납니다.
function advance(limit) {
  for (const [key, view] of Object.entries(views)) {
    const { trace, path } = data.results[key];
    if (view.finished) continue;
    paintCells(view.ctx, trace.slice(view.drawn, limit), view.color, 0.45);
    view.drawn = Math.min(limit, trace.length);
    if (view.drawn === trace.length) finish(view, path);
    drawMarker(view.ctx, data.start, '#12b76a');
    drawMarker(view.ctx, data.goal, '#f04438');
  }
}

function replay() {
  restart();
  const longest = Math.max(...Object.values(data.results).map(r => r.trace.length));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    advance(longest);
    return;
  }
  const began = performance.now();
  const step = now => {
    const progress = Math.max(0, Math.min(1, (now - began) / REPLAY_MS));
    advance(Math.ceil(longest * progress));
    if (progress < 1) animation = requestAnimationFrame(step);
  };
  animation = requestAnimationFrame(step);
}

// ---------- 크기별 비교 ----------

function makeSizeReport(results, kinds) {
  const raw = results.map(({ job, result }) => {
    const row = { 지도: job.kind, 크기: job.size, '지도 번호': job.seed + 1 };
    for (const [key, { name }] of Object.entries(METHODS)) {
      row[`${name} 비용`] = round(result.results[key].cost);
      row[`${name} 확장`] = result.results[key].expanded;
      row[`${name} ms`] = round(result.results[key].time, 4);
    }
    return row;
  });
  const summary = [];
  for (const kind of kinds) {
    for (const size of SIZES) {
      const group = raw.filter(row => row.지도 === kind && row.크기 === size);
      if (!group.length) continue;
      const middle = (column, digits) => round(median(group.map(row => row[column])), digits);
      const row = { 지도: kind, 크기: size, '지도 수': group.length };
      for (const { name } of Object.values(METHODS)) row[`${name} 확장`] = middle(`${name} 확장`, 0);
      for (const { name } of Object.values(METHODS)) row[`${name} ms`] = middle(`${name} ms`, 4);
      for (const { name } of [METHODS.a, METHODS.f]) {
        row[`${name} 속도 배율`] = round(median(group.map(r => r['다익스트라 ms'] / r[`${name} ms`])));
      }
      summary.push(row);
    }
  }
  const charts = (suffix, methods) => kinds.map(kind => ({
    title: kind,
    xName: '지도 한 변의 칸 수',
    xLabels: SIZES,
    series: methods.map(method => ({
      ...method,
      values: SIZES.map(size =>
        summary.find(row => row.지도 === kind && row.크기 === size)?.[`${method.name} ${suffix}`] ?? null),
    })),
  }));
  return {
    raw,
    summary,
    metrics: {
      '실행 시간 (ms)': charts('ms', Object.values(METHODS)),
      '확장한 칸 수': charts('확장', Object.values(METHODS)),
      'A* 속도 배율 (다익스트라 시간 ÷ A* 시간)': charts('속도 배율', [METHODS.a, METHODS.f]),
    },
  };
}

function drawSizeCharts() {
  if (!sizeReport) return;
  const metric = $('sizeMetric').value;
  const charts = sizeReport.metrics[metric];
  $('sizeLegend').replaceChildren(...charts[0].series.map(({ name, color, dash }) => {
    const item = document.createElement('span');
    item.innerHTML = `<svg width="26" height="14"><path d="M0 7H26" stroke="${color}" stroke-width="2" stroke-dasharray="${dash}"/></svg>`;
    item.append(name);
    return item;
  }));
  // 지도끼리 비교할 수 있게 세로축의 최댓값을 맞춥니다.
  const max = Math.max(...charts.flatMap(chart => chart.series.flatMap(s => s.values)));
  const boxes = charts.map(() => document.createElement('div'));
  $('sizeCharts').replaceChildren(...boxes); // 화면에 넣은 뒤라야 너비를 알 수 있습니다.
  charts.forEach((chart, i) => drawLineChart(boxes[i], chart, metric, max));
}

export const drawLarge = drawSizeCharts;

async function runSizes() {
  const kinds = [...document.querySelectorAll('#sizeKinds input:checked')].map(box => box.value);
  if (!kinds.length) {
    showStatus('sizeStatus', '지도 종류를 하나 이상 고르세요.', 'err');
    return;
  }
  const seeds = Array.from({ length: readInteger('sizeCount') }, (_, i) => i);
  const jobs = SIZES.flatMap(size => kinds.flatMap(kind => seeds.map(seed => ({ kind, size, seed }))));
  try {
    const results = await runJobs({
      jobs,
      work: job => requestLarge({ ...job, detail: false }),
      onProgress: ({ kind, size }, done) =>
        showStatus('sizeStatus', `${size}×${size} ${kind} 계산 중… (${done}/${jobs.length} 완료)`),
      stopButton: $('stopSizes'),
    });
    if (!results.length) return;
    sizeReport = makeSizeReport(results, kinds);
    $('sizeMetric').replaceChildren(...Object.keys(sizeReport.metrics).map(name => new Option(name)));
    $('sizeResult').classList.remove('hidden');
    drawSizeCharts();
    fillTable($('sizeTable'), sizeReport.summary);
    showStatus('sizeStatus', results.length === jobs.length
      ? `지도 ${results.length}개로 비교했습니다. 값은 크기마다 중앙값입니다.`
      : `중지했습니다. 끝난 지도 ${results.length}/${jobs.length}개만 표시합니다.`, 'ok');
  } catch (error) {
    showStatus('sizeStatus', error.message, 'err');
  }
}

// 통계 화면에서 고른 시드의 도심 지도를 탐색 범위 비교에 띄웁니다.
export function showCity(size, seed) {
  $('largeKind').value = '복합 도심';
  $('largeSize').value = size;
  $('largeSeed').value = seed;
  $('largeKind').scrollIntoView({ behavior: 'smooth', block: 'center' });
  return runLarge();
}

// ---------- 버튼 연결 ----------

export function setUpLarge({ whileLocked }) {
  $('largeKind').replaceChildren(...KINDS.map(kind => new Option(kind)));
  $('largeKind').value = '장애물 20%';
  for (const kind of KINDS) {
    const label = document.createElement('label');
    const box = document.createElement('input');
    Object.assign(box, { type: 'checkbox', value: kind, checked: kind !== '복합 도심' });
    label.append(box, kind);
    $('sizeKinds').append(label);
  }

  runLarge = whileLocked(async () => {
    cancelAnimationFrame(animation);
    data = await requestLarge({
      kind: $('largeKind').value, size: Number($('largeSize').value), seed: readInteger('largeSeed') - 1, detail: true,
    });
    makeViews();
    $('replayLarge').disabled = false;
    showStatus('largeStatus', `${data.size}×${data.size} 지도에서 네 탐색을 같은 속도로 재생합니다. 적게 확인한 방법이 먼저 끝납니다.`, 'ok');
    replay();
  }, (message, type) => showStatus('largeStatus', message, type));
  $('runLarge').onclick = runLarge;
  $('replayLarge').onclick = replay;

  $('runSizes').onclick = runSizes;
  $('sizeMetric').onchange = drawSizeCharts;
  $('saveSizes').onclick = () => saveCsv(sizeReport.raw, '대형그리드_크기별비교');
}
