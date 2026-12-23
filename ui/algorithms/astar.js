// A* 알고리즘: 지도와 비용을 모두 알고 최소비용 경로를 찾습니다.
//
//   f(칸) = g(칸) + h(칸)
//   g: 출발점에서 그 칸까지 실제로 든 비용
//   h: 그 칸에서 목적지까지 남은 비용의 추정치 (휴리스틱)
//
// f가 가장 작은 칸부터 확인하며, h가 실제 비용보다 크지 않으므로 결과는 최적입니다.

import { MIN_CELL_COST } from './grid-map.js';
import { rebuildPath } from './search-runner.js';

// 남은 길이 모두 가장 싼 칸(선호 구역)이라고 가정한 낙관적 추정 비용
export function heuristic(grid, index) {
  const { cols, goal, costs } = grid;
  const dRow = Math.abs(Math.floor(index / cols) - Math.floor(goal / cols));
  const dCol = Math.abs(index % cols - goal % cols);
  const cheapest = Math.max(MIN_CELL_COST, costs.base * (1 - costs.preferred));
  const distance = costs.diagonal
    ? Math.max(dRow, dCol) + (Math.SQRT2 - 1) * Math.min(dRow, dCol)
    : dRow + dCol;
  return distance * cheapest;
}

// f가 가장 작은 항목을 먼저 꺼내는 대기열(이진 힙). f가 같으면 먼저 넣은 항목을 먼저 꺼냅니다.
const isBefore = (a, b) => a.priority < b.priority || (a.priority === b.priority && a.order < b.order);

function push(heap, item) {
  let place = heap.length;
  while (place > 0) {
    const parent = (place - 1) >> 1;
    if (!isBefore(item, heap[parent])) break;
    heap[place] = heap[parent];
    place = parent;
  }
  heap[place] = item;
}

function pop(heap) {
  const top = heap[0];
  const last = heap.pop();
  if (!heap.length) return top;
  let place = 0;
  for (;;) {
    let child = place * 2 + 1;
    if (child >= heap.length) break;
    if (child + 1 < heap.length && isBefore(heap[child + 1], heap[child])) child++;
    if (!isBefore(heap[child], last)) break;
    heap[place] = heap[child];
    place = child;
  }
  heap[place] = last;
  return top;
}

// { path, expanded: 확장한 칸 수 }를 반환합니다. 길이 없으면 path는 null입니다.
// estimate: 남은 비용을 추정하는 함수. 다익스트라는 여기에 항상 0인 함수를 넣습니다.
// trace: 빈 배열을 넣으면 칸을 확인한 순서를 담아 줍니다. (대형 그리드의 탐색 과정 표시용)
export function findPath(grid, trace = null, estimate = heuristic) {
  const bestCost = new Map([[grid.start, 0]]); // 지금까지 찾은 g
  const cameFrom = new Map();                  // 바로 이전 칸
  const closed = new Set();                    // 확인을 마친 칸
  let order = 0;
  const heap = [{ priority: estimate(grid, grid.start), order, cost: 0, cell: grid.start }];

  while (heap.length) {
    const { cost, cell: current } = pop(heap);
    if (closed.has(current)) continue;
    closed.add(current);
    trace?.push(current);
    if (current === grid.goal) return { path: rebuildPath(cameFrom, current), expanded: closed.size };

    for (const move of grid.moves[current]) {
      const newCost = cost + move.cost;
      if (newCost < (bestCost.get(move.target) ?? Infinity)) {
        bestCost.set(move.target, newCost);
        cameFrom.set(move.target, current);
        push(heap, { priority: newCost + estimate(grid, move.target), order: ++order, cost: newCost, cell: move.target });
      }
    }
  }
  return { path: null, expanded: closed.size };
}
