// 화면이 멈추지 않도록 계산을 별도의 작업자에서 실행합니다.
// api.js가 같은 파일을 계산용과 복합 도심 실험용으로 하나씩 따로 띄웁니다.

import { analyze, parseRows, runSeed } from './algorithms/city-experiment.js';
import { explore, listItems } from './algorithms/city-explore.js';
import { HANDLERS } from './algorithms/handlers.js';
import { InputError } from './algorithms/input-error.js';
import { SAMPLES, countRows, readRows, readSeeds, saveRows } from './store.js';

const SAVE_MS = 1000;

// ---------- 복합 도심 결과 읽기 ----------

const loaded = new Map(); // 크기 → { source, count, rows }: 축을 바꿀 때마다 다시 읽지 않도록 기억합니다.

// 예시 결과는 다른 컴퓨터에서 잰 시간이므로 이 기기에서 잰 결과와 섞지 않습니다.
async function loadCity(size) {
  const count = await countRows(size);
  const source = count ? 'mine' : 'sample';
  const before = loaded.get(size);
  if (before?.source === source && before.count === count) return before;

  let lines = [];
  if (count) {
    lines = await readRows(size);
  } else if (SAMPLES.includes(size)) {
    const response = await fetch(new URL(`./data/city_${size}.csv`, import.meta.url));
    if (!response.ok) throw new InputError('예시 결과를 불러오지 못했습니다. 인터넷 연결을 확인하세요.');
    lines = (await response.text()).trim().split('\n').slice(1);
  }
  const now = { source, count, rows: parseRows(lines) };
  loaded.set(size, now);
  return now;
}

const CITY = {
  async citySummary({ size }) {
    const { source, rows } = await loadCity(size);
    return { ...analyze(rows, size), source };
  },
  async cityExplore({ size, x, y }) {
    const { rows } = await loadCity(size);
    return { ...explore(rows, size, x, y), items: listItems(rows, x, y) };
  },
  // pairs: [[x축, y축]]
  async cityItems({ size, pairs }) {
    const { rows } = await loadCity(size);
    return pairs.map(([x, y]) => listItems(rows, x, y));
  },
};

async function answer({ id, name, data }) {
  try {
    postMessage({ id, body: await (HANDLERS[name] ?? CITY[name])(data) });
  } catch (error) {
    if (!(error instanceof InputError)) console.error(error);
    postMessage({ id, error: error instanceof InputError ? error.message : `계산 중 오류가 발생했습니다: ${error.message}` });
  }
}

// ---------- 복합 도심 실험 ----------

// 시드 1~count 중 저장되지 않은 것만 실행합니다. 중지하면 작업자를 바로 끝내므로 1초마다 저장합니다.
async function runExperiment({ size, count }) {
  try {
    const saved = new Set(await readSeeds(size));
    for (let seed = 1; seed <= 3; seed++) runSeed(size, seed); // 준비 운동: 처음 몇 번은 느려서 버립니다.
    let rows = [];
    let savedAt = Date.now();
    for (let seed = 1; seed <= count; seed++) {
      if (saved.has(seed)) continue;
      rows.push([seed, runSeed(size, seed)]);
      if (Date.now() - savedAt >= SAVE_MS) {
        await saveRows(size, rows);
        rows = [];
        savedAt = Date.now();
      }
    }
    await saveRows(size, rows);
    postMessage({ finished: true });
  } catch (error) {
    console.error(error);
    postMessage({ failed: true });
  }
}

onmessage = ({ data }) => (data.experiment ? runExperiment(data.experiment) : answer(data));
