// 화면에서 받은 값을 확인하고 알고리즘을 실행합니다. 이름 하나가 알고리즘 하나에 대응합니다.

import * as astar from './astar.js';
import * as bfs from './bfs.js';
import * as dijkstra from './dijkstra.js';
import * as dynamic from './dynamic.js';
import { GridMap } from './grid-map.js';
import { InputError } from './input-error.js';
import * as largeGrid from './large-grid.js';
import * as qLearning from './q-learning.js';
import * as repeatExperiment from './repeat-experiment.js';
import { runSearch } from './search-runner.js';

function integer(value, low = -Infinity, high = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new InputError('입력값이 올바르지 않습니다. 빈칸이 없는지 확인하세요.');
  return Math.max(low, Math.min(high, Math.trunc(value)));
}

const readGrid = ({ map: { cells, start, goal }, costs }) =>
  new GridMap(cells, [start.r, start.c], [goal.r, goal.c], costs);

const readSettings = ({ settings }) => {
  integer(settings.goalReward); // 숫자인지만 확인합니다. 소수도 그대로 씁니다.
  return { ...settings, episodes: integer(settings.episodes), maxSteps: integer(settings.maxSteps) };
};

export const HANDLERS = {
  bfs: data => runSearch(readGrid(data), bfs.findPath),
  dijkstra: data => runSearch(readGrid(data), dijkstra.findPath),
  astar: data => runSearch(readGrid(data), grid => astar.findPath(grid)),
  qLearning: data => qLearning.run(readGrid(data), readSettings(data), integer(data.seed)),
  repeat: data => repeatExperiment.run(readGrid(data), readSettings(data), integer(data.seed), integer(data.repeats, 1, 20)),
  dynamic: data => dynamic.run(readGrid(data), readSettings(data), {
    interval: integer(data.changes.interval, 1, 50),
    count: integer(data.changes.count, 1, 20),
    cells: integer(data.changes.cells, 1, 50),
    relearn: integer(data.changes.relearn, 0, 10000),
  }, integer(data.seed)),
  large: data => largeGrid.run(data.kind, integer(data.size), integer(data.seed), Boolean(data.detail)),
};
