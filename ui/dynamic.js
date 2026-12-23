// 동적 상황: algorithms/dynamic.js가 계산한 이동 과정을 시점별로 재생하고, 여러 변화로 반복해 비교합니다.

import { requestDynamic } from './api.js';
import { BASELINE, MEASURES, summarize } from './algorithms/dynamic-stats.js';
import { drawMoment } from './draw.js';
import { drawIntervals } from './stat-chart.js';
import { state } from './state.js';
import { fillTable, formatMs, mean, readInteger, round, runJobs, saveCsv } from './tools.js';

const $ = id => document.getElementById(id);

// 이름과 색은 정적 상황과 같습니다.
const AGENTS = {
  b: { name: 'BFS', letter: 'B', color: '#0e9384', slot: 0 },
  d: { name: '다익스트라', letter: 'D', color: '#b54708', slot: 1 },
  a: { name: 'A*', letter: 'A', color: '#101828', slot: 2 },
  q: { name: 'Q-learning', letter: 'Q', color: '#e31b54', slot: 3 },
};
const FRAME_MS = 450;

let simulation = null; // 계산 결과: { events, agents }
let timer = null;
let repeatRows = [];
let repeatRuns = []; // 실행마다 { 방법: metrics }

function readChanges() {
  return {
    interval: readInteger('changeInterval'),
    count: readInteger('changeCount'),
    cells: readInteger('changeCells'),
    relearn: readInteger('relearn'),
  };
}

function showStatus(id, message, type = '') {
  $(id).textContent = message;
  $(id).className = 'status ' + type;
}

// ---------- 재생 ----------

const lastStep = () => Math.max(...Object.values(simulation.agents).map(agent => agent.path.length - 1));

function momentAt(step) {
  const cells = state.cells.map(row => [...row]);
  let changed = [];
  for (const event of simulation.events) {
    if (event.step > step) break;
    for (const { r, c, kind } of event.cells) cells[r][c] = kind;
    changed = event.step === step ? event.cells : [];
  }
  const agents = Object.entries(AGENTS).filter(([key]) => $('show-' + key).checked).map(([key, style]) => {
    const { path, plans } = simulation.agents[key];
    const here = Math.min(step, path.length - 1);
    const plan = plans.findLast(p => p.step <= here);
    return { ...style, trail: path.slice(0, here + 1), plan: plan.path.slice(here - plan.step) };
  });
  return { cells, changed, agents };
}

export function drawDynamic() {
  if (!simulation) {
    drawMoment({ cells: state.cells });
    return;
  }
  const step = Number($('timeline').value);
  const moment = momentAt(step);
  drawMoment(moment);
  $('timeLabel').textContent = `${step} / ${$('timeline').max}`;
  const count = moment.changed.length;
  showStatus('dynamicStatus', count
    ? `이동 ${step}회 시점: ${count}칸의 비용이 바뀌어 모든 방법이 경로를 다시 정합니다.`
    : `이동 ${step}회 시점입니다.`, count ? 'err' : '');
}

export function pauseDynamic() {
  clearInterval(timer);
  timer = null;
  $('play').textContent = '재생';
}

function play() {
  const timeline = $('timeline');
  if (Number(timeline.value) >= Number(timeline.max)) timeline.value = 0;
  $('play').textContent = '멈춤';
  drawDynamic();
  timer = setInterval(() => {
    timeline.value = Number(timeline.value) + 1;
    drawDynamic();
    if (Number(timeline.value) >= Number(timeline.max)) pauseDynamic();
  }, FRAME_MS);
}

// ---------- 결과 ----------

function showResult() {
  const rows = [
    ['도착', m => (m.arrived ? '예' : '아니오')],
    ['이동 횟수', m => m.steps],
    ['제자리 대기', m => m.waits],
    ['방향 전환', m => m.turns],
    ['되돌아가기', m => m.reversals],
    ['지나온 칸 재방문', m => m.revisits],
    ['누적 비용', m => (m.arrived ? m.cost.toFixed(2) : `도착 못 함 (${m.cost.toFixed(2)}까지)`)],
    ['그중 전환 비용', m => m.turnCost.toFixed(2)],
    ['다시 계획한 횟수', m => m.replans],
    ['확장한 칸 수', (m, key) => (key === 'q' ? `${m.expanded.toLocaleString()}회 학습` : m.expanded)],
    ['처음 계획 시간', m => formatMs(m.firstTime) + '\u00a0ms'],
    ['재계획 시간 합', m => formatMs(m.replanTime) + '\u00a0ms'],
  ];
  fillTable($('dynamicTable'), rows.map(([label, valueOf]) => ({
    지표: label,
    ...Object.fromEntries(Object.entries(AGENTS).map(([key, { name }]) =>
      [name, valueOf(simulation.agents[key].metrics, key)])),
  })));
}

// 지도를 바꾸면 이전 결과를 지웁니다.
export function resetDynamic() {
  pauseDynamic();
  simulation = null;
  repeatRows = [];
  repeatRuns = [];
  $('repeatAnalysis').classList.add('hidden');
  $('player').classList.add('hidden');
  $('saveDynamic').classList.add('hidden');
  fillTable($('dynamicTable'), []);
  fillTable($('repeatTable'), []);
  showStatus('dynamicStatus', '지도와 변화 설정을 정한 뒤 ‘동적 상황 실행’을 누르세요.');
  showStatus('repeatStatus', '‘반복 비교 시작’을 누르면 위의 설정으로 여러 번 실행합니다.');
}

const showRange = ({ low, high }) => (low === null ? '-' : `${round(low)} ~ ${round(high)}`);

function showRepeat(results, { costs }) {
  repeatRuns = results.map(({ result }) =>
    Object.fromEntries(Object.entries(result.agents).map(([key, { metrics }]) => [key, metrics])));
  repeatRows = results.flatMap(({ job, result }) => Object.entries(AGENTS).map(([key, { name }]) => {
    const m = result.agents[key].metrics;
    return {
      '전환 가중치': costs.turn, '되돌아가기 가중치': costs.reverse, '변화 번호': job, 방법: name, 도착: m.arrived ? 'O' : 'X', '이동 횟수': m.steps, '제자리 대기': m.waits,
      '방향 전환': m.turns, 되돌아가기: m.reversals, '지나온 칸 재방문': m.revisits,
      '누적 비용': round(m.cost), '전환 비용': round(m.turnCost), '다시 계획한 횟수': m.replans, '확장한 칸 수(학습 횟수)': m.expanded,
      '처음 계획 ms': round(m.firstTime, 4), '재계획 ms': round(m.replanTime, 4),
    };
  }));
  const cost = summarize(repeatRuns, 'cost').methods;
  fillTable($('repeatTable'), Object.entries(AGENTS).map(([key, { name }]) => {
    const all = repeatRows.filter(row => row.방법 === name);
    const arrived = all.filter(row => row.도착 === 'O');
    const average = (column, digits) => (arrived.length ? round(mean(arrived.map(row => row[column])), digits) : '-');
    return {
      방법: name,
      '도착한 횟수': `${arrived.length} / ${all.length}`,
      '평균 비용': average('누적 비용'),
      '비용 95% 구간': showRange(cost[key]),
      '평균 이동 횟수': average('이동 횟수', 1),
      '평균 방향 전환': average('방향 전환', 1),
      '평균 되돌아가기': average('되돌아가기', 2),
      '평균 재방문 칸': average('지나온 칸 재방문', 1),
      '평균 재계획 횟수': average('다시 계획한 횟수', 1),
      '평균 확장한 칸 수(학습 횟수)': average('확장한 칸 수(학습 횟수)', 0),
      '평균 처음 계획(ms)': average('처음 계획 ms', 4),
      '평균 재계획 합(ms)': average('재계획 ms', 4),
    };
  }));
  $('saveDynamic').classList.remove('hidden');
  $('repeatAnalysis').classList.remove('hidden');
  showComparison();
}

function showComparison() {
  const { comparisons } = summarize(repeatRuns, $('repeatMeasure').value);
  fillTable($('repeatCompare'), comparisons.map(c => ({
    방법: AGENTS[c.key].name,
    '비교한 횟수': c.count,
    'A*와의 평균 차이': c.mean === null ? '-' : round(c.mean, 3),
    '차이 95% 구간': showRange(c),
    'A*보다 큼 / 같음 / 작음': `${c.larger} / ${c.same} / ${c.smaller}`,
    'p값(보정)': c.adjusted < 0.0001 ? '< 0.0001' : c.adjusted.toFixed(4),
  })));
  drawRepeatChart();
}

export function drawRepeatChart() {
  if (!repeatRuns.length) return;
  const measure = $('repeatMeasure').value;
  const points = summarize(repeatRuns, measure).comparisons.filter(c => c.low !== null)
    .map(c => ({ ...c, label: AGENTS[c.key].name }));
  $('repeatChart').replaceChildren();
  if (!points.length) return; // 반복이 너무 적으면 구간을 구할 수 없습니다.
  drawIntervals($('repeatChart'), {
    title: `${MEASURES[measure]}: ${AGENTS[BASELINE].name}와의 차이`, xName: '방법', points, reference: 0, unit: '회',
    format: value => String(round(value, 3)), description: '점은 평균 차이, 세로선은 95% 신뢰구간입니다.',
  });
}

// ---------- 버튼 연결 ----------

export function setUpDynamic({ readInputs, whileLocked }) {
  for (const [key, { name, color }] of Object.entries(AGENTS)) {
    const label = document.createElement('label');
    label.innerHTML = `<input type="checkbox" id="show-${key}" checked><i class="dot" style="background:${color}"></i>`;
    label.append(name);
    label.firstChild.onchange = drawDynamic;
    $('agentChecks').append(label);
  }

  $('repeatMeasure').replaceChildren(...Object.entries(MEASURES).map(([key, name]) => new Option(name, key)));
  $('repeatMeasure').onchange = showComparison;

  $('runDynamic').onclick = whileLocked(async () => {
    pauseDynamic();
    simulation = await requestDynamic({ ...readInputs(), changes: readChanges(), seed: readInteger('changeSeed') });
    $('timeline').max = lastStep();
    $('timeline').value = 0;
    $('player').classList.remove('hidden');
    showResult();
    play();
  }, (message, type) => showStatus('dynamicStatus', message, type));

  $('play').onclick = () => (timer ? pauseDynamic() : play());
  $('timeline').oninput = () => {
    pauseDynamic();
    drawDynamic();
  };

  $('runDynamicRepeat').onclick = async () => {
    pauseDynamic();
    const inputs = structuredClone(readInputs());
    const changes = readChanges();
    const first = readInteger('changeSeed');
    const jobs = Array.from({ length: readInteger('repeatCount') }, (_, i) => first + i);
    try {
      const results = await runJobs({
        jobs,
        work: seed => requestDynamic({ ...inputs, changes, seed }),
        onProgress: (seed, done) => showStatus('repeatStatus', `변화 번호 ${seed} 계산 중… (${done}/${jobs.length} 완료)`),
        stopButton: $('stopDynamicRepeat'),
      });
      if (!results.length) return;
      showRepeat(results, inputs);
      showStatus('repeatStatus', `변화 번호 ${jobs[0]}~${jobs[results.length - 1]}의 결과 ${results.length}건을 비교했습니다.`, 'ok');
    } catch (error) {
      showStatus('repeatStatus', error.message, 'err');
    }
  };
  $('saveDynamic').onclick = () => saveCsv(repeatRows, '동적상황_반복비교');
}
