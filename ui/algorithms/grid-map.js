// 격자 지도와 이동 비용 계산. 모든 알고리즘이 함께 사용합니다.
// 칸의 위치는 (행, 열) 대신 번호 하나로 나타냅니다.  칸 번호 = 행 * 열 수 + 열

import { InputError } from './input-error.js';

export const [NORMAL, WALL, CROWD, SLOPE, PREFERRED] = [0, 1, 2, 3, 4]; // ui/state.js의 TYPES와 같습니다.

// 행동 번호 = 목록의 순서. 0~3은 상우하좌, 4~7은 대각선입니다.
const STRAIGHT_ACTIONS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const DIAGONAL_ACTIONS = [[-1, 1], [1, 1], [1, -1], [-1, -1]];

export const MIN_CELL_COST = 0.02;

// 대형 그리드와 후속 탐구 실험의 비용. ui/index.html의 초깃값과 같습니다.
// 90도 전환은 기본 이동 한 칸, 180도 되돌아가기는 90도 전환 두 번과 같은 부담으로 정했습니다.
export const DEFAULT_COSTS = { base: 1, crowd: 5, slope: 3, preferred: 0.4, diagonal: false, turn: 1, reverse: 2 };

// 두 행동의 방향 차이를 45도 단위로 나타냅니다. (0: 직진, 2: 90도, 4: 180도)
function turnSteps([rowA, colA], [rowB, colB]) {
  return Math.round(Math.abs(Math.atan2(rowA * colB - colA * rowB, rowA * rowB + colA * colB)) / (Math.PI / 4));
}

export const REVERSE_STEPS = 4;

export class GridMap {
  // cells: 행마다 칸 종류의 목록, start와 goal: [행, 열]
  // costs: { base, crowd, slope, preferred(0~1 감소 비율), diagonal,
  //          turn 90도 방향 전환 비용(45도는 절반, 135도는 1.5배), reverse 180도 되돌아가기 비용 }
  // turn과 reverse는 생략하면 0입니다.
  constructor(cells, start, goal, costs) {
    this.rows = cells.length;
    this.cols = cells[0].length;
    this.cells = cells.flat();
    this.costs = costs;
    this.start = this.toIndex(...start);
    this.goal = this.toIndex(...goal);
    this.actions = costs.diagonal ? [...STRAIGHT_ACTIONS, ...DIAGONAL_ACTIONS] : STRAIGHT_ACTIONS;
    this.turnSteps = this.actions.map(before => this.actions.map(after => turnSteps(before, after)));
    this.#prepareTurns(costs.turn ?? 0, costs.reverse ?? 0);
    // moves[칸 번호] = 그 칸에서 가능한 이동 { action, target, cost }의 목록 (미리 한 번만 계산)
    this.moves = this.cells.map((_, index) => this.#findMoves(index));
  }

  // 방향은 마지막 행동의 번호이고, 아직 움직이지 않았으면 noHeading입니다. 첫 이동에는 전환 비용이 없습니다.
  #prepareTurns(turn, reverse) {
    this.noHeading = this.actions.length;
    this.heading = this.noHeading; // 출발할 때의 방향
    // turnCosts[지금 방향][다음 행동]
    this.turnCosts = [
      ...this.turnSteps.map(row => row.map(steps => (steps === REVERSE_STEPS ? reverse : turn * steps / 2))),
      this.actions.map(() => 0),
    ];
    // 전환 비용이 있으면 같은 칸이라도 들어온 방향에 따라 남은 비용이 달라지므로 (칸, 방향)을 하나의 상태로 봅니다.
    // 전환 비용이 없으면 방향을 구별할 필요가 없어 상태 번호가 칸 번호와 같습니다.
    this.headings = turn || reverse ? this.actions.length + 1 : 1;
    this.stateCount = this.cells.length * this.headings;
  }

  toState(index, heading) {
    return this.headings === 1 ? index : index * this.headings + heading;
  }

  cellOf(state) {
    return this.headings === 1 ? state : Math.floor(state / this.headings);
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

  // heading 방향을 보던 상태에서 옆 칸 there로 이동할 때의 { action, cost 전환 비용을 포함한 비용, turnCost, turned, reversed }
  step(here, there, heading) {
    const { action, cost } = this.moves[here].find(move => move.target === there);
    const turnCost = this.turnCosts[heading][action];
    const steps = this.turnSteps[heading]?.[action] ?? 0;
    return {
      action, cost: cost + turnCost, turnCost,
      turned: steps > 0 && steps < REVERSE_STEPS, reversed: steps === REVERSE_STEPS,
    };
  }

  // 지도는 같고 출발점과 출발 방향만 다른 지도
  startingFrom(index, heading = this.noHeading) {
    const moved = Object.assign(Object.create(GridMap.prototype), this);
    moved.start = index;
    moved.heading = heading;
    return moved;
  }

  // 경로의 이동 횟수, 누적 비용(전환 비용 포함), 방향 전환과 되돌아가기 횟수, 구역별 통과 칸 수
  summarizePath(path) {
    let [cost, turnCost, turns, reversals, heading] = [0, 0, 0, 0, this.heading];
    for (let i = 1; i < path.length; i++) {
      const step = this.step(path[i - 1], path[i], heading);
      cost += step.cost;
      turnCost += step.turnCost;
      turns += step.turned;
      reversals += step.reversed;
      heading = step.action;
    }
    const count = kind => path.slice(1).filter(index => this.cells[index] === kind).length; // 출발 칸은 제외
    return {
      steps: path.length - 1, cost, turnCost, turns, reversals,
      crowd: count(CROWD), slope: count(SLOPE), preferred: count(PREFERRED),
    };
  }

  pathToJson(path) {
    return path.map(index => {
      const [r, c] = this.toPosition(index);
      return { r, c };
    });
  }
}
