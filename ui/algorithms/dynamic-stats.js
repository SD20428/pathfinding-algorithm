// 동적 상황 반복 비교의 통계: 방법마다 평균과 95% 신뢰구간을 구하고, 같은 변화를 겪은 A*와 짝지어 비교합니다.

import { holm, meanInterval, percentile, shareInterval, signTest, sortNumbers } from './stats.js';

export const BASELINE = 'a';
export const MEASURES = {
  cost: '누적 비용',
  steps: '이동 횟수',
  turns: '방향 전환 횟수',
  reversals: '되돌아가기 횟수',
  turnCost: '전환 비용',
  revisits: '지나온 칸 재방문',
  replanTime: '재계획 시간(ms)',
};
const MIN_COUNT = 4; // t분포 근사식을 쓸 수 있는 최소 표본 수
const SAME = 1e-6;   // 값이 같다고 보는 오차

const interval = values => {
  const { mean, low, high } = meanInterval(values);
  return values.length < MIN_COUNT ? { mean, low: null, high: null } : { mean, low, high };
};

// runs: 실행마다 { 방법: metrics }. 도착하지 못한 실행의 값은 끝까지 간 값이 아니므로 평균에서 뺍니다.
export function summarize(runs, measure) {
  const methods = {};
  for (const key of Object.keys(runs[0] ?? {})) {
    const values = runs.filter(run => run[key].arrived).map(run => run[key][measure]);
    methods[key] = {
      total: runs.length, count: values.length, arrived: shareInterval(values.length, runs.length),
      ...(values.length ? { ...interval(values), median: percentile(sortNumbers(values), 0.5) } : { mean: null, low: null, high: null, median: null }),
    };
  }

  // 차이 = 그 방법 - A*. 둘 다 도착한 실행만 비교합니다.
  const comparisons = Object.keys(methods).filter(key => key !== BASELINE).map(key => {
    const differences = runs.filter(run => run[key].arrived && run[BASELINE].arrived)
      .map(run => run[key][measure] - run[BASELINE][measure]);
    const larger = differences.filter(d => d > SAME).length;
    const smaller = differences.filter(d => d < -SAME).length;
    return {
      key, count: differences.length, larger, smaller, same: differences.length - larger - smaller,
      ...(differences.length ? interval(differences) : { mean: null, low: null, high: null }),
      p: signTest(larger, smaller),
    };
  });
  holm(comparisons.map(c => c.p)).forEach((p, i) => { comparisons[i].adjusted = p; });
  return { methods, comparisons };
}
