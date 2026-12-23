// 격자 지도와 이동 비용 계산. 모든 알고리즘이 함께 사용합니다.
// 칸의 위치는 (행, 열) 대신 번호 하나로 나타냅니다.  칸 번호 = 행 * 열 수 + 열

import { InputError } from './input-error.js';

export const [NORMAL, WALL, CROWD, SLOPE, PREFERRED] = [0, 1, 2, 3, 4]; // ui/state.js의 TYPES와 같습니다.

// 행동 번호 = 목록의 순서. 0~3은 상우하좌, 4~7은 대각선입니다.
const STRAIGHT_ACTIONS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const DIAGONAL_ACTIONS = [[-1, 1], [1, 1], [1, -1], [-1, -1]];

export const MIN_CELL_COST = 0.02;

export class GridMap {
  // cells: 행마다 칸 종류의 목록, start와 goal: [행, 열]
  // costs: { base, crowd, slope, preferred(0~1 감소 비율), diagonal }
  constructor(cells, start, goal, costs) {
    this.rows = cells.length;
    this.cols = cells[0].length;
    this.cells = cells.flat();
    this.costs = costs;
    this.start = this.toIndex(...start);
    this.goal = this.toIndex(...goal);
    this.actions = costs.diagonal ? [...STRAIGHT_ACTIONS, ...DIAGONAL_ACTIONS] : STRAIGHT_ACTIONS;
    // moves[칸 번호] = 그 칸에서 가능한 이동 { action, target, cost }의 목록 (미리 한 번만 계산)
    this.moves = this.cells.map((_, index) => this.#findMoves(index));
  }

  toIndex(row, col) {
    if (!(row >= 0 && row < this.rows && col >= 0 && col < this.cols)) {
      throw new InputError('출발점 또는 목적지가 지도 밖에 있습니다.');
    }
    return row * this.cols + col;
  }

  toPosition(index) {
    return [Math.floor(index / this.cols), index % this.cols];
  }

  // 해당 칸에 들어갈 때 드는 비용
  enterCost(index) {
    const kind = this.cells[index];
    let cost = this.costs.base;
    if (kind === CROWD) cost += this.costs.crowd;
    else if (kind === SLOPE) cost += this.costs.slope;
    else if (kind === PREFERRED) cost *= 1 - this.costs.preferred;
    return Math.max(MIN_CELL_COST, cost);
  }

  #findMoves(index) {
    const [row, col] = this.toPosition(index);
    const moves = [];
    this.actions.forEach(([dRow, dCol], action) => {
      const [r, c] = [row + dRow, col + dCol];
      if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return;
      const target = r * this.cols + c;
      if (this.cells[target] === WALL) return;
      const distance = dRow && dCol ? Math.SQRT2 : 1;
      moves.push({ action, target, cost: this.enterCost(target) * distance });
    });
    return moves;
  }

  moveCost(here, there) {
    return this.moves[here].find(move => move.target === there).cost;
  }

  // 지도는 같고 출발점만 다른 지도
  startingFrom(index) {
    const moved = Object.assign(Object.create(GridMap.prototype), this);
    moved.start = index;
    return moved;
  }

  // 경로의 이동 횟수, 누적 비용, 구역별 통과 칸 수
  summarizePath(path) {
    let cost = 0;
    for (let i = 1; i < path.length; i++) cost += this.moveCost(path[i - 1], path[i]);
    const count = kind => path.slice(1).filter(index => this.cells[index] === kind).length; // 출발 칸은 제외
    return { steps: path.length - 1, cost, crowd: count(CROWD), slope: count(SLOPE), preferred: count(PREFERRED) };
  }

  pathToJson(path) {
    return path.map(index => {
      const [r, c] = this.toPosition(index);
      return { r, c };
    });
  }
}
