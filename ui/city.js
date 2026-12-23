// 복합 도심 통계 분석: 수많은 시드로 실험하고, 저장된 결과를 분석해 보여 줍니다.
// 실험과 통계 계산은 algorithms/city-experiment.js가 합니다.

import { COLUMNS } from './algorithms/city-experiment.js';
import { getCityStatus, requestCitySummary, startCity, stopCity } from './api.js';
import { drawExplore, loadExplore, setUpExplore } from './explore.js';
import { showCity } from './large.js';
import { drawHistogram, drawIntervals } from './stat-chart.js';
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
  sample: '미리 실행해 둔 예시 결과이며, 시간은 다른 컴퓨터의 파이썬 프로그램으로 잰 값입니다.',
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

// 전체 평균과 결론이 반대인 거리 구간이 있으면 알려 줍니다.
function describeDistance({ speed, byDistance }) {
  const faster = speed.mean > 1;
  const opposite = byDistance.filter(group => (faster ? group.speed.high < 1 : group.speed.low > 1));
  if (!opposite.length) return [];
  const labels = opposite.map(group => `${group.label}칸(${times(group.speed.mean)})`).join(', ');
  return [`이동 거리에 따라 결론이 달라집니다. 직선거리 ${labels} 구간에서는 A*가 오히려 ${faster ? '느렸습니다' : '빨랐습니다'}.`];
}

function makeFindings() {
  const { speed, expanded, bfsCost, costMismatch, count } = summary;
  return [
    describeSpeed(speed),
    `전체 지도 중 ${percent(speed.wins.share)}에서 A*가 더 빨랐습니다. 다익스트라가 확장한 칸 수는 A*의 평균 ${times(expanded.mean)}입니다.`,
    ...describeDistance(summary),
    `비용을 보지 않는 BFS의 경로는 최소비용보다 평균 ${percent(bfsCost.mean - 1)} 비쌉니다. BFS가 최소비용을 찾은 지도는 ${percent(bfsCost.optimal.share, 2)}입니다.`,
    costMismatch === 0
      ? `A*와 다익스트라의 비용은 ${count.toLocaleString()}개 지도에서 모두 같았습니다. 둘 다 최소비용을 보장하므로 이론과 일치합니다.`
      : `A*와 다익스트라의 비용이 ${costMismatch}개 지도에서 달랐습니다. 이론과 다르므로 계산을 확인해야 합니다.`,
  ];
}

function makeCharts() {
  const { speed, expanded, bfsCost, byDistance, convergence } = summary;
  const same = { value: 1, label: '1배: 차이 없음' };
  const withLabel = key => byDistance.map(group => ({ label: group.label, count: group.count, ...group[key] }));
  return [
    [drawHistogram, {
      title: 'A* 속도 배율의 분포', xName: '다익스트라 시간 ÷ A* 시간', histogram: speed.histogram, marker: same, format: times,
      description: '점선 오른쪽은 A*가 더 빠른 지도입니다. 세로축은 시드 수입니다.',
    }],
    [drawHistogram, {
      title: '확장한 칸 수 배율의 분포', xName: '다익스트라 확장 ÷ A* 확장', histogram: expanded.histogram, marker: same, format: times,
      description: '오른쪽일수록 A*가 칸을 적게 확인한 지도입니다. 세로축은 시드 수입니다.',
    }],
    [drawIntervals, {
      title: '이동 거리별 A* 속도 배율', xName: '직선거리(칸)', points: withLabel('speed'), reference: 1, format: times,
      description: '점은 평균, 세로선은 95% 신뢰구간입니다.',
    }],
    [drawIntervals, {
      title: '이동 거리별 확장한 칸 수 배율', xName: '직선거리(칸)', points: withLabel('expanded'), reference: 1, format: times,
      description: '점은 평균, 세로선은 95% 신뢰구간입니다.',
    }],
    [drawIntervals, {
      title: '시드 수에 따른 A* 속도 배율', xName: '사용한 시드 수', reference: 1, format: times,
      points: convergence.map(point => ({ label: point.count.toLocaleString(), ...point })),
      description: '시드가 많을수록 95% 신뢰구간이 좁아집니다. 시드를 많이 쓰는 이유입니다.',
    }],
    [drawHistogram, {
      title: 'BFS 경로 비용의 분포', xName: 'BFS 비용 ÷ 최소비용', histogram: bfsCost.histogram, marker: { value: 1, label: '1배: 최소비용' }, format: times,
      description: '점선에서 멀수록 BFS가 비싼 길을 고른 지도입니다. 세로축은 시드 수입니다.',
    }],
  ];
}

export function drawCity() {
  if (!summary?.methods || $('cityResult').classList.contains('hidden')) return;
  drawExplore();
  if (!$('cityFixed').open) return; // 접혀 있으면 너비를 알 수 없습니다. 펼칠 때 그립니다.
  const charts = makeCharts();
  const boxes = charts.map(() => document.createElement('div'));
  $('cityCharts').replaceChildren(...boxes); // 화면에 넣은 뒤라야 너비를 알 수 있습니다.
  charts.forEach(([draw, options], i) => draw(boxes[i], options));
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
