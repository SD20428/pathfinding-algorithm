// 통계 자료: 저장된 실험 1~3의 CSV를 파이썬(algorithms/saved_results.py)이 분석한 결과를 보여 줍니다.

import { requestSavedResults } from './api.js';
import { drawIntervals, intervalDomain } from './stat-chart.js';
import { fillTable, saveCsv } from './tools.js';

const COLORS = ['#101828', '#315efb'];
const FORMATS = {
  ratio: value => value.toFixed(2) + '배',
  percent: value => Math.round(value * 100) + '%',
  number: value => value.toLocaleString(undefined, { maximumFractionDigits: 2 }),
};

let experiments = null;
const chosen = {}; // 실험마다 고른 그래프

function make(tag, className = '', text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

const colorOf = (series, i) => (series.length === 1 ? COLORS[1] : COLORS[i]);

function drawCharts(experiment) {
  const metric = experiment.metrics[chosen[experiment.id]];
  const panel = document.getElementById(experiment.id);
  const { series } = metric.charts[0];
  // 방법이 하나뿐이면 제목으로 충분하므로 범례를 넣지 않습니다.
  panel.querySelector('.legend').replaceChildren(...(series.length < 2 ? [] : series.map(({ name }, i) => {
    const item = make('span');
    const dot = make('i', 'dot');
    dot.style.background = colorOf(series, i);
    item.append(dot, name);
    return item;
  })));
  // 그래프끼리 비교할 수 있게 세로축 범위를 맞춥니다.
  const domain = metric.domain ?? intervalDomain(metric.charts, metric.domainFromZero);
  const boxes = metric.charts.map(() => make('div'));
  panel.querySelector('.charts').replaceChildren(...boxes); // 화면에 넣은 뒤라야 너비를 알 수 있습니다.
  metric.charts.forEach((chart, i) => drawIntervals(boxes[i], {
    ...chart,
    series: chart.series.map((s, k) => ({ ...s, color: colorOf(chart.series, k) })),
    domain,
    format: FORMATS[metric.format],
    description: `점은 ${metric.format === 'percent' ? '비율' : '평균'}, 세로선은 95% 신뢰구간입니다.`,
  }));
}

function makePanel(experiment) {
  const panel = make('section', 'panel');
  panel.id = experiment.id;
  const findings = make('ul', 'city-findings');
  findings.append(...experiment.findings.map(text => make('li', '', text)));

  const controls = make('div', 'sweep-controls');
  const label = make('label', '', '그래프');
  const select = make('select');
  select.append(...experiment.metrics.map(({ name }, i) => new Option(name, i)));
  select.onchange = () => {
    chosen[experiment.id] = Number(select.value);
    drawCharts(experiment);
  };
  label.append(select);
  controls.append(label);

  panel.append(
    make('h2', '', experiment.title), make('p', 'small', experiment.description), findings,
    controls, make('div', 'legend'), make('div', 'charts'),
  );
  for (const { name, title, rows } of experiment.tables) {
    const details = make('details');
    const scroll = make('div', 'table-scroll');
    const table = make('table', 'compare');
    fillTable(table, rows);
    scroll.append(table);
    const save = make('button', 'secondary', '표 저장 (CSV)');
    save.onclick = () => saveCsv(rows, name);
    details.append(make('summary', 'small', `${title} 보기`), scroll, save);
    panel.append(details);
  }
  panel.append(make('p', 'small', `원본: experiments/results의 ${experiment.source}`));
  return panel;
}

export function drawSaved() {
  experiments?.forEach(drawCharts);
}

export async function openSaved() {
  if (experiments) return;
  const status = document.getElementById('savedStatus');
  try {
    const result = await requestSavedResults();
    for (const { id } of result.experiments) chosen[id] = 0;
    document.getElementById('savedResults').replaceChildren(...result.experiments.map(makePanel));
    experiments = result.experiments;
    status.classList.add('hidden');
    drawSaved();
  } catch (error) {
    status.textContent = error.message;
    status.className = 'status err';
  }
}
