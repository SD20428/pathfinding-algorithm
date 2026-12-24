// 축을 골라 분석하기: 복합 도심 결과에서 고른 x축과 y축의 관계나 분포를 보여 줍니다.
// 통계 계산은 algorithms/city-explore.js가 합니다.

import { requestCityExplore } from './api.js';
import { drawItems } from './item-chart.js';

const $ = id => document.getElementById(id);
const COUNT = '시드 수';
const chosen = { x: '직선거리', y: '시간 배율: 다익스트라 ÷ A*' }; // 처음에 보여 줄 축

// 두 값의 관계를 볼 때 고를 수 있는 그래프. 모두 시드 하나를 하나씩 그립니다.
const RELATION_CHARTS = {
  scatter: { label: '산점도', type: 'scatter', place: 'value', note: '점 하나가 시드 하나입니다.' },
  bar: { label: '막대그래프', type: 'bar', place: 'rank', note: '막대 하나가 시드 하나입니다. x축 값이 작은 시드부터 순서대로 놓았습니다.' },
  line: { label: '꺾은선그래프', type: 'line', place: 'rank', note: '꼭짓점 하나가 시드 하나입니다. x축 값이 작은 시드부터 순서대로 이었습니다.' },
  area: { label: '영역그래프', type: 'area', place: 'rank', note: '꼭짓점 하나가 시드 하나입니다. x축 값이 작은 시드부터 순서대로 이었습니다.' },
  heatmap: { label: '히트맵', type: 'heatmap', place: 'rank', note: '칸 하나가 시드 하나이고, y축 값이 클수록 진합니다.' },
};
// y축이 ‘시드 수’일 때 고를 수 있는 그래프. x축에 나온 값을 하나씩 그립니다.
const COUNT_CHARTS = {
  bar: { label: '막대그래프', type: 'bar', place: 'value', note: '막대 하나가 x축 값 하나이고, 높이는 그 값이 나온 시드의 수입니다.' },
  line: { label: '꺾은선그래프', type: 'line', place: 'value', note: '꼭짓점 하나가 x축 값 하나이고, 높이는 그 값이 나온 시드의 수입니다.' },
  area: { label: '영역그래프', type: 'area', place: 'value', note: '꼭짓점 하나가 x축 값 하나이고, 높이는 그 값이 나온 시드의 수입니다.' },
  cumulative: { label: '누적 비율 그래프', type: 'area', place: 'value', note: '높이는 x축 값이 그 값 이하인 시드의 비율입니다.' },
};
const chosenChart = { relation: 'scatter', distribution: 'bar' };
const SIZE_NOTE = '‘크기’를 옮기면 커지고, 화면을 넘는 부분은 스크롤해서 봅니다.';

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
  const charts = result.distribution ? COUNT_CHARTS : RELATION_CHARTS;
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

function relationFindings({ correlation, shared }) {
  const findings = [describeCorrelation(correlation)];
  if (result.x === result.y) findings.push('x축과 y축이 같은 항목입니다. 다른 항목을 골라 보세요.');
  if (shared) findings.push('두 축이 같은 측정값으로 계산되어 관계가 실제보다 강해 보일 수 있습니다.');
  findings.push('상관계수는 직선 관계만 나타내므로 그래프의 모양도 함께 보세요. 상관관계가 있다고 해서 원인이라는 뜻은 아닙니다.');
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
  const { x, y, items, distribution, count } = result;
  const formatX = formatOf(x);
  if (distribution) {
    const { type, place, note } = COUNT_CHARTS[chosenChart.distribution];
    const cumulative = chosenChart.distribution === 'cumulative';
    let sum = 0;
    const shares = items.y.map(value => (sum += value) / count);
    drawItems(box, {
      type, place, xName: x, yName: cumulative ? '누적 비율' : COUNT,
      title: `${x}의 ${cumulative ? '누적 비율' : '분포'}`, description: `${note} ${SIZE_NOTE}`,
      items: cumulative ? { x: items.x, y: shares } : items,
      formatX, formatY: cumulative ? FORMATS.share : byMagnitude,
      describe: i => `${x}: ${formatX(items.x[i])}\n시드 ${items.y[i].toLocaleString()}개\n이 값까지 누적 ${FORMATS.share(shares[i])}`,
    });
    return;
  }
  const { type, place, note } = RELATION_CHARTS[chosenChart.relation];
  const formatY = formatOf(y);
  drawItems(box, {
    type, place, xName: x, yName: y, title: `${x}에 따른 ${y}`, items, formatX, formatY,
    description: `${note} 시드 ${count.toLocaleString()}개를 모두 그렸습니다. ${SIZE_NOTE} 클릭하면 아래 ‘시드 하나를 지도로 보기’에 번호가 들어갑니다.`,
    describe: i => `시드 ${items.seed[i]}\n${x}: ${formatX(items.x[i])}\n${y}: ${formatY(items.y[i])}`,
    onPick: i => pickSeed(items.seed[i]),
  });
}

export function pickSeed(seed) {
  $('citySeed').value = seed;
  showStatus(`시드 ${seed}번을 골랐습니다. 아래의 ‘탐색 범위 보기’를 누르면 지도를 볼 수 있습니다.`, 'ok');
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
