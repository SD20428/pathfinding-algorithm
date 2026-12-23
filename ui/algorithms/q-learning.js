// Q-learning 알고리즘: 지도를 모른 채 시행착오로 경로를 학습합니다.
//
//   Q(s, a) += α * (보상 + γ * max Q(s', a') - Q(s, a))
//
// 보상은 이동 비용의 음수이며, 목적지에 도착하면 목표 도달 보상을 더합니다.
// 방향 전환 비용이 있으면 상태 s는 칸이 아니라 (칸, 방향)입니다. 상태가 늘어나므로 학습이 더 오래 걸립니다.
// settings: { alpha 학습률, gamma 할인율, epsilon 초기 탐험률, decay 에피소드마다 탐험률에 곱하는 값,
//             episodes 학습 에피소드 수, maxSteps 에피소드당 최대 이동 횟수, goalReward 목표 도달 보상 }

import { InputError } from './input-error.js';
import { createRandom } from './random-generator.js';

const MIN_EPSILON = 0.01;
const TIE_TOLERANCE = 1e-12;
const RECENT_EPISODES = 100;

const emptyTable = grid => Array.from({ length: grid.stateCount }, () => Array(grid.actions.length).fill(0));

// 학습을 수행하고 { q: Q표, episodeCosts: 에피소드별 비용 }을 반환합니다.
// 목적지에 도착하지 못한 에피소드의 비용은 null입니다.
// q에 이미 학습한 Q표를 넣으면 이어서 학습합니다. (동적 상황용)
export function train(grid, settings, seed, q = emptyTable(grid)) {
  const random = createRandom(seed);
  let { epsilon } = settings;
  const episodeCosts = [];
  for (let i = 0; i < settings.episodes; i++) {
    episodeCosts.push(runEpisode(grid, settings, q, epsilon, random));
    epsilon = Math.max(MIN_EPSILON, epsilon * settings.decay);
  }
  return { q, episodeCosts };
}

// 출발점에서 한 번 이동해 보며 Q표를 갱신합니다.
function runEpisode(grid, settings, q, epsilon, random) {
  let cell = grid.start;
  let { heading } = grid;
  let state = grid.toState(cell, heading);
  let totalCost = 0;

  for (let step = 0; step < settings.maxSteps; step++) {
    const moves = grid.moves[cell];
    if (!moves.length) {
      throw new InputError('출발점 주위가 장애물로 완전히 막혀 있어 학습을 진행할 수 없습니다.');
    }

    // 1) 행동 선택: ε 확률로 탐험, 아니면 Q값이 가장 큰 행동
    const choices = random() < epsilon ? moves : bestMoves(q[state], moves);
    const move = choices[Math.floor(random() * choices.length)];

    // 2) 보상과 다음 칸의 가치 계산
    const arrived = move.target === grid.goal;
    const cost = move.cost + grid.turnCosts[heading][move.action];
    const reward = arrived ? settings.goalReward - cost : -cost;
    const next = grid.toState(move.target, move.action);
    const nextMoves = grid.moves[move.target];
    const nextValue = arrived || !nextMoves.length ? 0 : highestValue(q[next], nextMoves);

    // 3) Q값 갱신
    const old = q[state][move.action];
    q[state][move.action] = old + settings.alpha * (reward + settings.gamma * nextValue - old);

    totalCost += cost;
    cell = move.target;
    heading = move.action;
    state = next;
    if (arrived) return totalCost;
  }
  return null;
}

function highestValue(values, moves) {
  let highest = -Infinity;
  for (const { action } of moves) if (values[action] > highest) highest = values[action];
  return highest;
}

// 가능한 이동 중 Q값이 가장 큰 것들 (동점이면 여러 개)
function bestMoves(values, moves) {
  const highest = highestValue(values, moves);
  return moves.filter(({ action }) => Math.abs(values[action] - highest) < TIE_TOLERANCE);
}

// 학습된 Q값만 따라간 경로. 목적지에 도착하지 못하면 null입니다.
export function extractPath(grid, q, maxSteps) {
  let cell = grid.start;
  let state = grid.toState(cell, grid.heading);
  const path = [cell];
  const visits = new Map();
  for (let step = 0; step < maxSteps; step++) {
    if (cell === grid.goal) return path;
    const moves = grid.moves[cell];
    if (!moves.length) return null;
    const move = bestMoves(q[state], moves)[0];
    cell = move.target;
    state = grid.toState(cell, move.action);
    path.push(cell);
    visits.set(state, (visits.get(state) ?? 0) + 1);
    if (visits.get(state) > 3) return null; // 같은 곳을 맴도는 경우
  }
  return cell === grid.goal ? path : null;
}

// 학습과 경로 추출을 한 번 수행한 결과. 반복 실행에서도 사용합니다.
export function learn(grid, settings, seed) {
  const started = performance.now();
  const { q, episodeCosts } = train(grid, settings, seed);
  const path = extractPath(grid, q, settings.maxSteps);
  const time = performance.now() - started;

  const recent = episodeCosts.slice(-RECENT_EPISODES);
  const succeeded = recent.filter(cost => cost !== null);
  return {
    q,
    path,
    metrics: path && { ...grid.summarizePath(path), expanded: settings.episodes, time },
    episodeCosts,
    successRate: recent.length ? succeeded.length / recent.length : 0,
    averageCost: succeeded.length ? succeeded.reduce((a, b) => a + b, 0) / succeeded.length : null,
  };
}

// Q-learning을 실행하고 화면에 보낼 결과를 만듭니다.
export function run(grid, settings, seed) {
  const { q, path, ...result } = learn(grid, settings, seed);
  // 칸마다 하나만 보여 주므로, 방향별 상태가 있으면 그중 가치가 가장 큰 상태를 고릅니다.
  const best = grid.cells.map((_, cell) => q.slice(cell * grid.headings, (cell + 1) * grid.headings)
    .reduce((a, b) => (Math.max(...b) > Math.max(...a) ? b : a)));
  const stateValues = best.map(values => Math.max(...values));
  return {
    ...result,
    path: grid.pathToJson(path ?? []),
    // 'Q값 방향' 탭용: 칸마다 최대 Q값과 그 행동 번호
    stateValues,
    bestActions: best.map((values, i) => values.findIndex(value => Math.abs(value - stateValues[i]) < TIE_TOLERANCE)),
  };
}
