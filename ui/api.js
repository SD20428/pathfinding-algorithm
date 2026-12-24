// 계산을 작업자(worker.js)에 요청합니다. 이름 하나가 algorithms/handlers.js의 함수 하나에 대응합니다.

import { SAMPLES, countRows } from './store.js';

const createWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

const waiting = new Map(); // 요청 번호 → { resolve, reject }
let calculator = null;
let nextId = 0;

function startCalculator() {
  calculator = createWorker();
  calculator.onmessage = ({ data: { id, body, error } }) => {
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error));
    else resolve(body);
  };
  calculator.onerror = () => {
    for (const { reject } of waiting.values()) reject(new Error('계산을 시작하지 못했습니다. 새로고침한 뒤 다시 시도하세요.'));
    waiting.clear();
    calculator = null; // 다음 요청 때 새로 시작합니다.
  };
}

function calculate(name, data) {
  if (!calculator) startCalculator();
  return new Promise((resolve, reject) => {
    waiting.set(++nextId, { resolve, reject });
    calculator.postMessage({ id: nextId, name, data });
  });
}

export const requestBfs = data => calculate('bfs', data);
export const requestDijkstra = data => calculate('dijkstra', data);
export const requestAstar = data => calculate('astar', data);
export const requestQLearning = data => calculate('qLearning', data);
export const requestRepeat = data => calculate('repeat', data);
export const requestDynamic = data => calculate('dynamic', data);
export const requestLarge = data => calculate('large', data);
export const requestCitySummary = data => calculate('citySummary', data);
export const requestCityExplore = data => calculate('cityExplore', data);
export const requestCityItems = data => calculate('cityItems', data);

// ---------- 복합 도심 실험: 다른 계산과 따로 실행하고, 화면은 진행 상황만 물어봅니다. ----------

let job = null; // { worker, size, target, running, failed }

function endJob(ended, failed) {
  ended.worker.terminate();
  ended.running = false;
  ended.failed = failed;
}

export async function getCityStatus(size) {
  const running = Boolean(job?.running);
  const saved = await countRows(running ? job.size : size);
  return {
    running,
    failed: Boolean(job?.failed),
    runningSize: job?.size,
    target: job?.target,
    saved,
    sample: !running && saved === 0 && SAMPLES.includes(size),
  };
}

export function startCity(size, count) {
  if (!job?.running) {
    navigator.storage?.persist?.(); // 저장 공간이 부족해도 결과가 지워지지 않게 요청합니다.
    const started = { worker: createWorker(), size, target: count, running: true, failed: false };
    job = started;
    started.worker.onmessage = ({ data }) => endJob(started, Boolean(data.failed));
    started.worker.onerror = () => endJob(started, true);
    started.worker.postMessage({ experiment: { size, count } });
  }
  return getCityStatus(size);
}

export function stopCity(size) {
  if (job?.running) endJob(job, false);
  return getCityStatus(size);
}
