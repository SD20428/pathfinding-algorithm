// 오른쪽 패널의 결과 표시: 비교표, 학습 통계, 반복 실행 결과

const REPEAT_GUIDE = '여러 시드로 반복 실행을 누르면 시드마다 학습을 다시 수행하여 평균·최솟값·최댓값과 A* 최적 경로 도달 횟수를 보여줍니다.';

const shown = { a: null, q: null }; // 표에 표시 중인 지표 (a: A*, q: Q-learning)

const setText = (id, text) => { document.getElementById(id).textContent = text; };

export function showStatus(message, type = '') {
  setText('status', message);
  document.getElementById('status').className = 'status ' + type;
}

// column은 'a' 또는 'q', metrics는 파이썬이 보낸 지표(경로가 없으면 null)입니다.
export function showMetrics(column, metrics) {
  shown[column] = metrics;
  setText(column + 'Exists', metrics ? '예' : '아니오');
  setText(column + 'Steps', metrics?.steps ?? '-');
  setText(column + 'Cost', metrics?.cost.toFixed(2) ?? '-');
  setText(column + 'Crowd', metrics?.crowd ?? '-');
  setText(column + 'Slope', metrics?.slope ?? '-');
  setText(column + 'Pref', metrics?.preferred ?? '-');
  setText(column + 'Expanded', metrics?.expanded ?? '-');
  setText(column + 'Time', metrics ? metrics.time.toFixed(1) + ' ms' : '-');
  showGap();
}

function showGap() {
  if (!shown.a || !shown.q) {
    setText('qGap', '-');
    return;
  }
  const gap = (shown.q.cost - shown.a.cost) / shown.a.cost * 100;
  const text = gap.toFixed(1);
  setText('qGap', (Number(text) > 0 ? '+' : '') + text.replace(/^-0\.0$/, '0.0') + '%');
}

export function showTrainingStats(successRate, averageCost) {
  setText('successRate', (successRate * 100).toFixed(0) + '%');
  setText('avgCost', averageCost?.toFixed(2) ?? '-');
}

export function showRepeatResult(result) {
  const box = document.getElementById('repeatBox');
  const { stats, count } = result;
  if (!stats) {
    box.innerHTML = `<b>${count}개 시드 모두 목적지 도달 실패</b>`;
    return;
  }
  const optimal = result.astar.metrics.cost;
  const excess = stats.mean - optimal;
  const color = excess < 1e-6 ? '#027a48' : '#d92d20';
  box.innerHTML = [
    `시드 ${result.firstSeed} ~ ${result.lastSeed} (${count}회) · A* 최소비용 <b>${optimal.toFixed(2)}</b>`,
    `평균 비용 <b>${stats.mean.toFixed(2)}</b> (표준편차 ${stats.deviation.toFixed(2)}) · 최소 ${stats.min.toFixed(2)} / 최대 ${stats.max.toFixed(2)}`,
    `A* 최적 경로 도달 <b>${result.optimalCount}/${count}</b> · 도달 실패 ${result.failures}회 · 평균 성공률 ${(result.successRate * 100).toFixed(0)}%`,
    `<span style="color:${color}">A* 대비 평균 초과 비용 ${Math.abs(100 * excess / optimal).toFixed(1)}%</span>`,
  ].join('<br>');
}

export function clearResults() {
  showMetrics('a', null);
  showMetrics('q', null);
  setText('repeatBox', REPEAT_GUIDE);
  setText('successRate', '-');
  setText('avgCost', '-');
}
