// 반복 실험: 시드를 바꿔 가며 Q-learning을 여러 번 학습하고 A*와 비교합니다.

import * as astar from './astar.js';
import { learn } from './q-learning.js';
import { runSearch } from './search-runner.js';

const SEED_STEP = 7919; // 실험마다 시드를 이만큼씩 바꿉니다 (소수)

const sum = values => values.reduce((a, b) => a + b, 0);

export function run(grid, settings, firstSeed, count) {
  const best = runSearch(grid, g => astar.findPath(g));
  const results = Array.from({ length: count }, (_, i) => learn(grid, settings, firstSeed + i * SEED_STEP));
  const costs = results.filter(result => result.metrics).map(result => result.metrics.cost);

  const summary = {
    count,
    firstSeed,
    lastSeed: firstSeed + (count - 1) * SEED_STEP,
    failures: count - costs.length,
    successRate: sum(results.map(result => result.successRate)) / count,
    optimalCount: best.metrics ? costs.filter(cost => Math.abs(cost - best.metrics.cost) < 1e-6).length : 0,
    stats: null,
    astar: best,
  };
  if (costs.length) {
    const mean = sum(costs) / costs.length;
    summary.stats = {
      mean,
      deviation: Math.sqrt(sum(costs.map(cost => (cost - mean) ** 2)) / costs.length),
      min: Math.min(...costs),
      max: Math.max(...costs),
    };
  }
  return summary;
}
