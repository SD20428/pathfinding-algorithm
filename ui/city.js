// 복합 도심 통계 분석: 수많은 시드로 실험하고, 저장된 결과를 분석해 보여 줍니다.
// 실험과 통계 계산은 algorithms/city-experiment.js가 합니다.

import { COLUMNS } from './algorithms/city-experiment.js';
import { getCityStatus, requestCityItems, requestCitySummary, startCity, stopCity } from './api.js';
import { drawExplore, loadExplore, pickSeed, setUpExplore } from './explore.js';
import { drawItems } from './item-chart.js';
import { showCity } from './large.js';
import { clearRows, readRows } from './store.js';
import { downloadCsv, fillTable, readInteger, round } from './tools.js';

const $ = id => document.getElementById(id);
const POLL_MS = 1500;
const NAMES = { b: 'BFS', d: '다익스트라', a: 'A*' };

let summary = null;
let polling = false;
let first = null; // 남은 시간을 계산하기 위한 시작 시점: { saved, time }

// 결과의 출처
const SOURCES = {
  sample: '미리 실행해 둔 예시 결과이며, 시간은 다른 컴퓨터의 Node.js로 잰 값입니다.',
  mine: '이 브라우저에 저장된 결과이며, 시간은 이 기기의 브라우저에서 잰 값입니다.',
};

const times = value => value.toFixed(2) + '배';
const percent = (value, digits = 1) => (value * 100).toFixed(digits) + '%';
const interval = ({ low, high }, format) => `95% 구간 ${format(low)} ~ ${format(high)}`;
const chosenSize = () => Number($('citySize').value);

function showStatus(message, type = '') {
  $('cityStatus').textContent = message;
  $('cityStatus').className = 'status ' + type;
}

// ---------- 결과 표시 ----------

function makeTile(name, value, note) {
  const box = document.createElement('div');
  for (const [tag, text] of [['span', name], ['b', value], ['small', note]]) {
    const part = document.createElement(tag);
    part.textContent = text;
    box.append(part);
  }
  return box;
}

// 신뢰구간이 1배를 포함하면 어느 쪽이 빠르다고 말하지 않습니다.
function describeSpeed({ mean, low, high, wins, p }) {
  const chance = p < 0.0001 ? 'p < 0.0001' : `p = ${p.toFixed(4)}`;
  if (low <= 1 && high >= 1) return `A*와 다익스트라의 평균 속도 차이는 확인되지 않았습니다(부호검정 ${chance}).`;
  const text = mean > 1
    ? `A*가 다익스트라보다 평균 ${times(mean)} 빠릅니다.`
    : `A*가 다익스트라보다 평균 ${times(1 / mean)} 느립니다.`;
  const agrees = p < 0.05 && (wins.share > 0.5) === (mean > 1);
  return `${text} ${agrees
    ? `우연으로 보기 어려운 차이입니다(부호검정 ${chance}).`
    : `다만 이긴 지도의 수로는 같은 결론이 나오지 않아 조심해서 해석해야 합니다(부호검정 ${chance}).`}`;
}

function makeFindings() {
  const { speed, expanded, bfsCost, costMismatch, count } = summary;
  return [
    describeSpeed(speed),
    `전체 지도 중 ${percent(speed.wins.share)}에서 A*가 더 빨랐습니다. 다익스트라가 확장한 칸 수는 A*의 평균 ${times(expanded.mean)}입니다.`,
    `비용을 보지 않는 BFS의 경로는 최소비용보다 평균 ${percent(bfsCost.mean - 1)} 비쌉니다. BFS가 최소비용을 찾은 지도는 ${percent(bfsCost.optimal.share, 2)}입니다.`,
    costMismatch === 0
      ? `A*와 다익스트라의 비용은 ${count.toLocaleString()}개 지도에서 모두 같았습니다. 둘 다 최소비용을 보장하므로 이론과 일치합니다.`
      : `A*와 다익스트라의 비용이 ${costMismatch}개 지도에서 달랐습니다. 이론과 다르므로 계산을 확인해야 합니다.`,
  ];
}

// 기본 그래프: 시드를 하나씩 그립니다. sorted는 y축 값이 작은 시드부터 순서대로 놓는 그래프입니다.
const SPEED = '시간 배율: 다익스트라 ÷ A*';
const EXPANDED = '확장한 칸 수 배율: 다익스트라 ÷ A*';
const BFS_COST = '비용 배율: BFS ÷ 다익스트라';
const SAME = { value: 1, label: '점선: 1배, 차이 없음' };
const FIXED_CHARTS = [
  { title: '시드별 A* 속도 배율', y: SPEED, sorted: true, note: '점선보다 높은 막대는 A*가 더 빠른 지도입니다.' },
  { title: '시드별 확장한 칸 수 배율', y: EXPANDED, sorted: true, note: '막대가 높을수록 A*가 칸을 적게 확인한 지도입니다.' },
  { title: '시드별 BFS 경로 비용', y: BFS_COST, sorted: true, note: '막대가 높을수록 BFS가 비싼 길을 고른 지도입니다.' },
  { title: '이동 거리와 A* 속도 배율', x: '직선거리', y: SPEED, note: '점선보다 위에 있는 점은 A*가 더 빠른 지도입니다.' },
  { title: '이동 거리와 확장한 칸 수 배율', x: '직선거리', y: EXPANDED, note: '위에 있을수록 A*가 칸을 적게 확인한 지도입니다.' },
  { title: '시드 번호와 A* 속도 배율', x: '시드 번호', y: SPEED, note: '시드 번호에 따라 값이 치우치지 않는지 볼 수 있습니다.' },
];
let fixed = null; // 기본 그래프에 그릴 값: { summary, items }

async function drawFixed() {
  if (!$('cityFixed').open) return; // 접혀 있으면 너비를 알 수 없습니다. 펼칠 때 그립니다.
  const current = summary;
  if (fixed?.summary !== current) {
    const items = await requestCityItems({ size: current.size, pairs: FIXED_CHARTS.map(({ x, y }) => [x ?? y, y]) });
    if (summary !== current) return; // 기다리는 사이에 크기를 바꾼 경우
    fixed = { summary: current, items };
  }
  while ($('cityCharts').children.length < FIXED_CHARTS.length) $('cityCharts').append(document.createElement('div'));
  FIXED_CHARTS.forEach(({ title, x, y, sorted, note }, i) => {
    const items = fixed.items[i];
    const formatX = value => value.toLocaleString(undefined, { maximumFractionDigits: 1 });
    drawItems($('cityCharts').children[i], {
      type: sorted ? 'bar' : 'scatter', place: sorted ? 'rank' : 'value', title, items, reference: SAME, yName: y,
      xName: sorted ? '배율이 작은 시드부터 순서대로' : x, formatX, formatY: times,
      labelOf: sorted ? index => `${(index + 1).toLocaleString()}번째` : undefined,
      description: `${sorted ? '막대' : '점'} 하나가 시드 하나입니다. ${note}`,
      describe: index => `시드 ${items.seed[index]}\n${sorted ? '' : `${x}: ${formatX(items.x[index])}\n`}${y}: ${times(items.y[index])}`,
      onPick: index => pickSeed(items.seed[index]),
    });
  });
}

export function drawCity() {
  if (!summary?.methods || $('cityResult').classList.contains('hidden')) return;
  drawExplore();
  drawFixed().catch(error => showStatus(error.message, 'err'));
}

function showSummary() {
  const ready = Boolean(summary.methods);
  $('cityResult').classList.toggle('hidden', !ready);
  if (!ready) return;
  const { count, speed, expanded, bfsCost, methods } = summary;
  $('cityTiles').replaceChildren(
    makeTile('분석한 시드', count.toLocaleString() + '개', `${summary.size}×${summary.size} 복합 도심`),
    makeTile('A* 속도 배율', times(speed.mean), interval(speed, times)),
    makeTile('A*가 더 빠른 지도', percent(speed.wins.share), interval(speed.wins, percent)),
    makeTile('BFS 추가 비용', '+' + percent(bfsCost.mean - 1), interval(bfsCost, value => percent(value - 1))),
  );
  $('cityFindings').replaceChildren(...makeFindings().map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  const cell = ({ median, p5, p95 }, digits) => `${round(median, digits).toLocaleString()} (${round(p5, digits).toLocaleString()}~${round(p95, digits).toLocaleString()})`;
  fillTable($('cityTable'), Object.entries(NAMES).map(([key, name]) => ({
    방법: name,
    '비용: 중앙값 (5~95%)': cell(methods[key].비용, 1),
    '확장한 칸 수: 중앙값 (5~95%)': cell(methods[key].확장, 0),
    '시간(ms): 중앙값 (5~95%)': cell(methods[key].ms, 3),
  })));
  $('cityNote').textContent = `${SOURCES[summary.source]} 배율의 평균은 기하평균이며, 결론은 이 방식으로 만든 도심 지도에 한정됩니다.`;
  $('citySeed').max = count;
  drawCity();
}

async function loadSummary() {
  const size = chosenSize();
  const result = await requestCitySummary({ size });
  if (size !== chosenSize()) return; // 불러오는 사이에 크기를 바꾼 경우
  summary = result;
  showSummary();
  if (summary.methods) await loadExplore(size);
}

// ---------- 실험 진행 ----------

function showProgress({ running, failed, runningSize, target, saved, sample }) {
  $('startCity').disabled = running;
  $('stopCity').disabled = !running;
  $('cityProgress').classList.toggle('hidden', !running);
  if (running) {
    first ??= { saved, time: Date.now() };
    const speed = (saved - first.saved) / (Date.now() - first.time);
    const minutes = speed > 0 ? Math.ceil((target - saved) / speed / 60000) : null;
    $('cityProgress').value = Math.min(1, saved / target);
    showStatus(`${runningSize}×${runningSize} 실험 중… 시드 ${saved.toLocaleString()} / ${target.toLocaleString()}개 저장${minutes === null ? '' : ` · 약 ${minutes}분 남음`}. 이 탭을 닫으면 멈추고, 나중에 이어서 할 수 있습니다.`);
  } else {
    first = null;
    if (failed) showStatus('실험이 오류로 멈췄습니다. 저장 공간이 남아 있는지 확인하고 이어하기를 누르세요.', 'err');
    else if (sample) showStatus('미리 실행해 둔 예시 결과입니다. ‘실험 시작’을 누르면 이 기기에서 잰 결과를 따로 모읍니다.', 'ok');
    else if (saved) showStatus(`저장된 시드 ${saved.toLocaleString()}개를 분석했습니다. 시드 개수를 늘리고 이어하기를 누르면 추가로 실행합니다.`, 'ok');
    else showStatus('저장된 결과가 없습니다. ‘실험 시작’을 누르세요.');
  }
}

// 실험이 끝날 때까지 진행 상황을 확인하고, 끝나면 결과를 다시 분석합니다.
async function follow() {
  if (polling) return;
  polling = true;
  try {
    let status = await getCityStatus(chosenSize());
    showProgress(status);
    while (status.running) {
      await new Promise(resolve => setTimeout(resolve, POLL_MS));
      status = await getCityStatus(chosenSize());
      showProgress(status);
    }
    await loadSummary();
  } catch (error) {
    showStatus(error.message, 'err');
  } finally {
    polling = false;
  }
}

export async function openCity() {
  try {
    await loadSummary();
  } catch (error) {
    showStatus(error.message, 'err');
  }
  follow();
}

// 버튼의 작업을 실행하고, 오류가 나면 상태 칸에 표시합니다.
const reportErrors = run => async () => {
  try {
    await run();
  } catch (error) {
    showStatus(error.message, 'err');
  }
};

async function saveMine() {
  const size = chosenSize();
  const rows = await readRows(size);
  if (rows.length) downloadCsv([COLUMNS.join(','), ...rows], `city_${size}`);
  else showStatus(`${size}×${size} 크기로 직접 실행한 결과가 아직 없습니다.`, 'err');
}

async function clearMine() {
  const size = chosenSize();
  if ((await getCityStatus(size)).running) {
    showStatus('실험을 중지한 뒤에 지울 수 있습니다.', 'err');
  } else if (confirm(`이 브라우저에 저장된 ${size}×${size} 실험 결과를 모두 지울까요? 되돌릴 수 없습니다.`)) {
    await clearRows(size);
    await openCity();
  }
}

export function setUpCity() {
  $('saveCity').onclick = reportErrors(saveMine);
  $('clearCity').onclick = reportErrors(clearMine);
  setUpExplore(chosenSize);
  $('cityFixed').ontoggle = drawCity;
  $('citySize').onchange = openCity;
  $('startCity').onclick = reportErrors(async () => {
    showProgress(await startCity(chosenSize(), readInteger('cityCount')));
    follow();
  });
  $('stopCity').onclick = reportErrors(async () => {
    await stopCity(chosenSize());
    follow();
  });
  $('showCitySeed').onclick = () => showCity(chosenSize(), readInteger('citySeed'));
}
