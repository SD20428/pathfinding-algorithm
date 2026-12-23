// 화면의 시작점: 버튼과 입력을 연결합니다. 경로 계산은 algorithms 폴더의 코드가 합니다.

import { requestAstar, requestBfs, requestDijkstra, requestQLearning, requestRepeat } from './api.js';
import { drawCity, openCity, setUpCity } from './city.js';
import { drawAll, drawChart } from './draw.js';
import { drawDynamic, drawRepeatChart, pauseDynamic, resetDynamic, setUpDynamic } from './dynamic.js';
import { drawLarge, setUpLarge } from './large.js';
import { COMPARISON_MAPS } from './maps.js';
import { clearResults, showMetrics, showRepeatResult, showStatus, showTrainingStats } from './results.js';
import {
  TYPES, state, samePosition, isInside,
  clearPaths, loadDrawnMap, loadEmptyMap, loadExampleMap, loadExperimentMap,
} from './state.js';
import { clearSweep, drawSweep, runSweep, saveSweep } from './sweep.js';

const $ = id => document.getElementById(id);
const numberOf = id => Number($(id).value);

// ---------- 계산에 필요한 값 읽기 ----------

function readInputs() {
  return {
    map: { cells: state.cells, start: state.start, goal: state.goal },
    costs: {
      base: numberOf('baseCost'),
      crowd: numberOf('crowdCost'),
      slope: numberOf('slopeCost'),
      preferred: numberOf('preferredBonus'),
      diagonal: $('diagonal').checked,
      turn: numberOf('turnCost'),
      reverse: numberOf('reverseCost'),
    },
    settings: {
      alpha: numberOf('alpha'),
      gamma: numberOf('gamma'),
      epsilon: numberOf('epsilon'),
      decay: numberOf('decay'),
      episodes: numberOf('episodes'),
      maxSteps: numberOf('maxSteps'),
      goalReward: numberOf('goalReward'),
    },
    seed: numberOf('seed'),
    repeats: numberOf('repeats') || 5,
  };
}

// ---------- 알고리즘 실행 ----------

// 지도를 아는 탐색 알고리즘. 이름은 결과 표의 열(bCost, dCost, aCost ...)과 같습니다.
const SEARCHES = {
  b: { name: 'BFS', request: requestBfs },
  d: { name: '다익스트라', request: requestDijkstra },
  a: { name: 'A*', request: requestAstar },
};

function showSearchResult(column, result) {
  state[column + 'Path'] = result.path;
  showMetrics(column, result.metrics);
  drawAll();
}

async function runSearch(column) {
  const { name, request } = SEARCHES[column];
  const result = await request(readInputs());
  showSearchResult(column, result);
  if (result.metrics) {
    const { expanded, cost } = result.metrics;
    showStatus(`${name}가 ${expanded}개 칸을 확인해 누적 비용 ${cost.toFixed(2)}의 경로를 찾았습니다.`, 'ok');
  } else {
    showStatus(`${name}: 목적지까지 도달 가능한 경로가 없습니다.`, 'err');
  }
}

async function runQLearning() {
  const inputs = readInputs();
  const result = await requestQLearning(inputs);
  state.qPath = result.path;
  state.qMap = { values: result.stateValues, actions: result.bestActions };
  drawAll();
  drawChart(result.episodeCosts);
  showMetrics('q', result.metrics);
  showTrainingStats(result.successRate, result.averageCost);
  if (result.metrics) {
    showStatus(`Q-learning이 ${inputs.settings.episodes.toLocaleString()}회 학습 후 누적 비용 ${result.metrics.cost.toFixed(2)}의 정책 경로를 만들었습니다.`, 'ok');
  } else {
    showStatus('Q-learning은 학습을 마쳤지만 현재 정책이 목적지에 도달하지 못했습니다.', 'err');
  }
}

async function runAll() {
  for (const column of Object.keys(SEARCHES)) await runSearch(column);
  await runQLearning();
}

async function runRepeat() {
  const result = await requestRepeat(readInputs());
  showSearchResult('a', result.astar);
  showRepeatResult(result);
  if (result.stats) {
    showStatus(`${result.count}개 시드로 반복 학습을 마쳤습니다. 개별 실행 대신 평균과 범위로 해석하세요.`, 'ok');
  } else {
    showStatus('반복 학습을 마쳤지만 모든 시드에서 목적지에 도달하지 못했습니다.', 'err');
  }
}

function lockScreen(locked) {
  document.querySelector('main').inert = locked;
  $('modes').inert = locked;
}

// 계산이 끝날 때까지 화면을 잠그고, 오류가 나면 상태 칸에 표시합니다.
function whileLocked(run, show = showStatus) {
  return async () => {
    lockScreen(true);
    show('계산 중입니다…');
    try {
      await run();
    } catch (error) {
      show(error.message, 'err');
    } finally {
      lockScreen(false);
    }
  };
}

$('runB').onclick = whileLocked(() => runSearch('b'));
$('runD').onclick = whileLocked(() => runSearch('d'));
$('runA').onclick = whileLocked(() => runSearch('a'));
$('trainQ').onclick = whileLocked(runQLearning);
$('runAll').onclick = whileLocked(runAll);
$('runRepeat').onclick = whileLocked(runRepeat);

// ---------- 조건 변화 그래프 ----------

function showSweepStatus(message, type = '') {
  $('sweepStatus').textContent = message;
  $('sweepStatus').className = 'status ' + type;
}

$('runSweep').onclick = whileLocked(async () => {
  const seedCount = Math.max(1, Math.min(20, Math.floor(numberOf('sweepSeeds')) || 3));
  try {
    await runSweep(readInputs(), $('sweepCondition').value, seedCount, showSweepStatus);
  } catch (error) {
    clearSweep(); // 이전 조건의 그래프가 남아 있지 않게 지웁니다.
    throw error;
  }
  showSweepStatus(`단계마다 시드 ${seedCount}개로 비교했습니다. 그래프에 마우스를 올리면 값을 볼 수 있습니다.`, 'ok');
}, showSweepStatus);

$('saveSweep').onclick = saveSweep;

function resetSweep() {
  clearSweep();
  showSweepStatus('조건을 고르고 ‘그래프 만들기’를 누르세요.');
}

// ---------- 지도 불러오기 ----------

// note는 지도에서 무엇을 비교하면 좋은지 알려 주는 설명입니다.
function refreshAfterLoad(note = '') {
  $('rows').value = state.rows;
  $('cols').value = state.cols;
  $('mapNote').textContent = note;
  resetDynamic();
  redraw();
  drawChart([]);
  clearResults();
  resetSweep();
}

function showExampleMap() {
  loadExampleMap();
  refreshAfterLoad();
  showStatus('예시 지도를 불러왔습니다.');
}

$('preset').onclick = showExampleMap;

$('preset2').onclick = () => {
  loadExperimentMap();
  refreshAfterLoad('실험 지도는 윗길(13보·혼잡 5칸), 가운뎃길(21보·경사 5칸), 아랫길(27보·선호 5칸)의 세 경로만 있어, 비용 가중치를 바꾸면 선택 경로가 실제로 바뀝니다.');
  showStatus('실험 지도: 윗길 13보(혼잡 5칸), 가운뎃길 21보(경사 5칸), 아랫길 27보(선호 5칸). 예상 비용은 13+5×혼잡, 21+5×경사+2×전환, 27-5×선호감소+2×전환입니다.');
};

for (const map of COMPARISON_MAPS) {
  const button = document.createElement('button');
  button.className = 'secondary';
  button.textContent = map.name;
  button.onclick = () => {
    loadDrawnMap(map.rows);
    refreshAfterLoad(map.note);
    showStatus(`비교용 지도 ‘${map.name}’을(를) 불러왔습니다.`);
  };
  $('comparisonMaps').append(button);
}

$('clear').onclick = () => {
  loadEmptyMap(state.rows, state.cols);
  refreshAfterLoad();
};

$('resize').onclick = () => {
  loadEmptyMap(numberOf('rows'), numberOf('cols'));
  refreshAfterLoad();
};

// ---------- 지도 편집 ----------

const PAINT_TYPES = {
  wall: TYPES.WALL,
  crowd: TYPES.CROWD,
  slope: TYPES.SLOPE,
  preferred: TYPES.PREFERRED,
  normal: TYPES.NORMAL,
  erase: TYPES.NORMAL,
};

const canvas = $('grid');
let tool = 'start';
let dragging = false;

function cellAt(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    r: Math.floor((event.clientY - rect.top) / rect.height * state.rows),
    c: Math.floor((event.clientX - rect.left) / rect.width * state.cols),
  };
}

function editCell(event) {
  const { r, c } = cellAt(event);
  if (!isInside(r, c)) return;

  if (tool === 'start' || tool === 'goal') {
    state[tool] = { r, c };
    state.cells[r][c] = TYPES.NORMAL;
  } else {
    state.cells[r][c] = PAINT_TYPES[tool];
  }
  if (samePosition(state.start, state.goal)) moveGoalToNeighbor();

  clearPaths();
  resetDynamic();
  redraw();
  clearResults();
  resetSweep();
}

// 출발점과 목적지가 겹치면 목적지를 주변의 빈 칸으로 옮깁니다.
function moveGoalToNeighbor() {
  const { r, c } = state.goal;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const next = { r: r + dr, c: c + dc };
      const isFree = isInside(next.r, next.c) && state.cells[next.r][next.c] !== TYPES.WALL;
      if ((dr || dc) && isFree) {
        state.goal = next;
        return;
      }
    }
  }
}

canvas.addEventListener('pointerdown', event => {
  dragging = true;
  canvas.setPointerCapture(event.pointerId);
  editCell(event);
});
canvas.addEventListener('pointermove', event => {
  if (dragging && tool in PAINT_TYPES) editCell(event);
});
canvas.addEventListener('pointerup', () => { dragging = false; });

$('tools').addEventListener('click', event => {
  if (!event.target.dataset.tool) return;
  tool = event.target.dataset.tool;
  for (const button of document.querySelectorAll('.tool')) {
    button.classList.toggle('active', button.dataset.tool === tool);
  }
});

// ---------- 탭과 슬라이더 ----------

document.querySelector('.tabs').addEventListener('click', event => {
  const { tab } = event.target.dataset;
  if (!tab) return;
  for (const button of document.querySelectorAll('.tabs button')) {
    button.classList.toggle('active', button === event.target);
  }
  $('mapTab').classList.toggle('hidden', tab !== 'map');
  $('qmapTab').classList.toggle('hidden', tab !== 'qmap');
  redraw();
});

window.addEventListener('resize', () => {
  redraw();
  drawSweep();
});

function bindSlider(inputId, outputId, format) {
  const update = () => { $(outputId).textContent = format(numberOf(inputId)); };
  $(inputId).addEventListener('input', update);
  update();
}

const decimals = digits => value => value.toFixed(digits);
bindSlider('baseCost', 'vBase', decimals(1));
bindSlider('crowdCost', 'vCrowd', decimals(1));
bindSlider('slopeCost', 'vSlope', decimals(1));
bindSlider('preferredBonus', 'vPreferred', value => (value * 100).toFixed(0) + '%');
bindSlider('turnCost', 'vTurn', decimals(1));
bindSlider('reverseCost', 'vReverse', decimals(1));
bindSlider('alpha', 'vAlpha', decimals(2));
bindSlider('gamma', 'vGamma', decimals(2));
bindSlider('epsilon', 'vEpsilon', decimals(2));
bindSlider('decay', 'vDecay', decimals(3));

// ---------- 상황 선택 ----------

const MODES = ['static', 'dynamic', 'large'];
let mode = 'static';

function redraw() {
  if (mode === 'static') drawAll();
  if (mode === 'dynamic') {
    drawDynamic();
    drawRepeatChart();
  }
  if (mode === 'large') {
    drawLarge();
    drawCity();
  }
}

function selectMode(next) {
  mode = MODES.includes(next) ? next : 'static';
  for (const part of document.querySelectorAll('[data-mode]')) {
    part.classList.toggle('off', !part.dataset.mode.split(' ').includes(mode));
  }
  for (const button of document.querySelectorAll('#modes button')) {
    const active = button.dataset.modeButton === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active);
  }
  pauseDynamic();
  if (mode === 'dynamic') document.querySelector('.tabs button[data-tab="map"]').click();
  redraw();
  if (mode === 'static') drawSweep();
  if (mode === 'large') openCity();
}

$('modes').onclick = event => {
  const button = event.target.closest('button');
  if (button) location.hash = button.dataset.modeButton; // 주소에 남아 새로고침해도 같은 화면이 열립니다.
};
window.addEventListener('hashchange', () => selectMode(location.hash.slice(1)));

setUpDynamic({ readInputs, whileLocked });
setUpLarge({ whileLocked });
setUpCity();
showExampleMap();
selectMode(location.hash.slice(1));
