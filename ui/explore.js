// 축을 골라 분석하기: 복합 도심 결과에서 고른 x축과 y축의 관계나 분포를 보여 줍니다.
// 통계 계산은 algorithms/city-explore.js가 합니다.

import { requestCityExplore } from './api.js';
import { drawBars, drawBoxes, drawHeatmap, drawMeanLine } from './relation-chart.js';
import { drawHistogram, drawScatter } from './stat-chart.js';
import { fillTable } from './tools.js';

const $ = id => document.getElementById(id);
const COUNT = '시드 수';
const chosen = { x: '직선거리', y: '시간 배율: 다익스트라 ÷ A*' }; // 처음에 보여 줄 축

// 두 값의 관계를 볼 때 고를 수 있는 그래프
const RELATION_CHARTS = {
  scatter: {
    label: '산점도', draw: drawScatter, sampled: true,
    note: '파란 점은 시드 하나, 검은 점과 선은 x축이 비슷한 시드 묶음의 평균과 95% 신뢰구간입니다. 축에서는 양 끝 0.5%의 값을 뺐습니다. 점을 클릭하면 아래 ‘시드 하나를 지도로 보기’에 번호가 들어갑니다.',
  },
  bar: {
    label: '막대그래프 (구간별 평균)', draw: drawBars,
    note: '막대는 x축이 비슷한 시드 묶음의 평균, 검은 세로선은 95% 신뢰구간입니다. 세로축은 0에서 시작합니다.',
  },
  line: {
    label: '꺾은선그래프 (구간별 평균)', draw: drawMeanLine,
    note: '점은 x축이 비슷한 시드 묶음의 평균, 옅은 띠는 95% 신뢰구간입니다. 세로축이 0에서 시작하지 않아 변화가 크게 보일 수 있습니다.',
  },
  box: {
    label: '상자그림 (구간별 분포)', draw: drawBoxes,
    note: '상자는 시드 묶음의 가운데 50%, 상자 안의 검은 선은 중앙값, 세로선은 가운데 90%(5~95%)입니다.',
  },
  heatmap: {
    label: '히트맵 (시드가 몰린 곳)', draw: drawHeatmap,
    note: '색이 진할수록 시드가 많이 몰린 칸입니다. 축에서는 양 끝 0.5%의 값을 뺐습니다.',
  },
};
// y축이 ‘시드 수’일 때 고를 수 있는 그래프
const DISTRIBUTION_CHARTS = {
  bar: { label: '막대그래프 (히스토그램)', shape: 'bar', name: '분포', note: '세로축은 시드 수입니다.' },
  line: { label: '꺾은선그래프', shape: 'line', name: '분포', note: '세로축은 구간마다 센 시드 수입니다.' },
  cumulative: { label: '누적 비율 그래프', shape: 'cumulative', name: '누적 비율', note: '세로축은 x축 값이 그보다 작은 시드의 비율입니다.' },
};
const chosenChart = { relation: 'scatter', distribution: 'bar' };

let result = null;
let requestNumber = 0;

const number = (value, digits) => value.toLocaleString(undefined, { maximumFractionDigits: digits });
const byMagnitude = value => number(value, Math.abs(value) >= 1000 ? 0 : Math.abs(value) >= 100 ? 1 : 2);
const FORMATS = {
  integer: byMagnitude,
  number: byMagnitude,
  share: value => number(value * 100, 2) + '%',
  ratio: value => value.toFixed(2) + '배',
};
const formatOf = name => FORMATS[result.variables.find(variable => variable.name === name).kind];

function fillAxis(select, value, withCount) {
  const groups = new Map();
  for (const { name, group } of result.variables) groups.set(group, [...(groups.get(group) ?? []), name]);
  const options = [...groups].map(([group, names]) => {
    const part = document.createElement('optgroup');
    part.label = group;
    part.append(...names.map(name => new Option(name, name)));
    return part;
  });
  if (withCount) options.unshift(new Option(`${COUNT} (x축 값의 분포)`, COUNT));
  select.replaceChildren(...options);
  select.value = value;
}

// 축에 따라 고를 수 있는 그래프가 다르고, 고른 종류는 따로 기억합니다.
function fillChartTypes() {
  const mode = result.distribution ? 'distribution' : 'relation';
  const charts = result.distribution ? DISTRIBUTION_CHARTS : RELATION_CHARTS;
  $('cityChartType').replaceChildren(...Object.entries(charts).map(([key, { label }]) => new Option(label, key)));
  $('cityChartType').value = chosenChart[mode];
}

// ---------- 결과 해석 ----------

function describeCorrelation(correlation) {
  if (!correlation) return '값이 모두 같거나 시드가 너무 적어 상관계수를 계산할 수 없습니다.';
  const { r, low, high } = correlation;
  const text = `상관계수 r = ${r.toFixed(3)} (95% 구간 ${low.toFixed(3)} ~ ${high.toFixed(3)})`;
  if (low <= 0 && high >= 0) return `${text}: 직선 관계가 확인되지 않았습니다.`;
  const size = Math.abs(r);
  if (size < 0.1) return `${text}: 직선 관계가 거의 없습니다.`;
  const strength = size < 0.3 ? '약한' : size < 0.5 ? '중간 정도의' : '강한';
  return `${text}: x축 값이 클수록 y축 값이 ${r > 0 ? '커지는' : '작아지는'} ${strength} 경향이 있습니다.`;
}

function relationFindings({ correlation, groups, shared }) {
  const [formatX, formatY] = [formatOf(result.x), formatOf(result.y)];
  const [first, last] = [groups[0], groups.at(-1)];
  const range = group => `${formatX(group.from)}~${formatX(group.to)}`;
  const findings = [describeCorrelation(correlation)];
  if (groups.length > 1) {
    findings.push(`y축 평균은 x축이 가장 작은 묶음(${range(first)})에서 ${formatY(first.mean)}, 가장 큰 묶음(${range(last)})에서 ${formatY(last.mean)}입니다.`);
  }
  if (result.x === result.y) findings.push('x축과 y축이 같은 항목입니다. 다른 항목을 골라 보세요.');
  if (shared) findings.push('두 축이 같은 측정값으로 계산되어 관계가 실제보다 강해 보일 수 있습니다.');
  findings.push('상관계수는 직선 관계만 나타내므로 구간별 평균의 모양도 함께 보세요. 상관관계가 있다고 해서 원인이라는 뜻은 아닙니다.');
  return findings;
}

function distributionFindings({ mean, low, high, median, p5, p95 }) {
  const format = formatOf(result.x);
  return [
    `평균 ${format(mean)} (95% 구간 ${format(low)} ~ ${format(high)}), 중앙값 ${format(median)}입니다.`,
    `가운데 90%의 시드는 ${format(p5)} ~ ${format(p95)} 사이에 있습니다.`,
  ];
}

// ---------- 표시 ----------

export function drawExplore() {
  if (!result?.relation && !result?.distribution) return;
  const box = $('cityExploreChart');
  const { x, y, relation, distribution, count } = result;
  if (distribution) {
    const format = formatOf(x);
    const { shape, name, note } = DISTRIBUTION_CHARTS[chosenChart.distribution];
    drawHistogram(box, {
      title: `${x}의 ${name}`, xName: x, histogram: distribution.histogram, format, shape,
      marker: { value: distribution.median, label: `중앙값 ${format(distribution.median)}` },
      description: `${note} 모두 ${count.toLocaleString()}개이며, 양 끝 구간에는 범위를 벗어난 값도 들어 있습니다.`,
    });
    return;
  }
  const { draw, note, sampled } = RELATION_CHARTS[chosenChart.relation];
  const sampleNote = sampled && relation.points.length < count ? ` 점은 ${relation.points.length.toLocaleString()}개만 골라 그렸고 평균과 상관계수는 모든 시드로 계산했습니다.` : '';
  draw(box, {
    title: `${x}에 따른 ${y}`, xName: x, yName: y, formatX: formatOf(x), formatY: formatOf(y),
    ...relation, boxes: result.boxes, heatmap: result.heatmap,
    description: note + sampleNote,
    onPick: seed => {
      $('citySeed').value = seed;
      showStatus(`시드 ${seed}번을 골랐습니다. 아래의 ‘탐색 범위 보기’를 누르면 지도를 볼 수 있습니다.`, 'ok');
    },
  });
}

function showStatus(message, type = '') {
  $('cityExploreStatus').textContent = message;
  $('cityExploreStatus').className = message ? 'status ' + type : 'status hidden';
}

function show() {
  fillAxis($('cityX'), result.x, false);
  fillAxis($('cityY'), result.y, true);
  const { relation, distribution } = result;
  if (!relation && !distribution) return;
  fillChartTypes();
  drawExplore();
  $('cityExploreFindings').replaceChildren(...(relation ? relationFindings(relation) : distributionFindings(distribution)).map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  fillTable($('cityExploreTable'), !relation ? [] : relation.groups.map(group => {
    const [formatX, formatY] = [formatOf(result.x), formatOf(result.y)];
    return {
      [`x축: ${result.x}`]: `${formatX(group.from)} ~ ${formatX(group.to)}`,
      '시드 수': group.count,
      [`y축 평균: ${result.y}`]: formatY(group.mean),
      '95% 신뢰구간': `${formatY(group.low)} ~ ${formatY(group.high)}`,
    };
  }));
}

export async function loadExplore(size) {
  const current = ++requestNumber;
  try {
    const next = await requestCityExplore({ size, ...chosen });
    if (current !== requestNumber) return; // 기다리는 사이에 축이나 크기를 바꾼 경우
    result = next;
    showStatus('');
    $('cityExplore').classList.remove('hidden');
    show();
  } catch (error) {
    if (current !== requestNumber) return;
    $('cityExplore').classList.add('hidden');
    showStatus(error.message, 'err');
  }
}

export function setUpExplore(getSize) {
  for (const [id, axis] of [['cityX', 'x'], ['cityY', 'y']]) {
    $(id).onchange = () => {
      chosen[axis] = $(id).value;
      loadExplore(getSize());
    };
  }
  $('cityChartType').onchange = () => {
    chosenChart[result.distribution ? 'distribution' : 'relation'] = $('cityChartType').value;
    drawExplore();
  };
}
