// BFS(너비 우선 탐색): 이동 횟수가 가장 적은 경로를 찾습니다.
// 출발점에서 가까운 칸부터 차례로 확인합니다. 칸의 비용과 방향 전환 비용은 보지 않으므로
// 이동 횟수는 최소지만 누적 비용은 최소가 아닐 수 있습니다.

import { rebuildPath } from './search-runner.js';

// { path, expanded: 확장한 칸 수 }를 반환합니다. 길이 없으면 path는 null입니다.
export function findPath(grid, trace = null) {
  const cameFrom = new Map();          // 바로 이전 칸
  const found = new Set([grid.start]); // 대기열에 넣은 적이 있는 칸
  const queue = [grid.start];
  let expanded = 0;

  while (expanded < queue.length) {
    const current = queue[expanded++]; // 앞에서부터 하나씩 꺼냅니다.
    trace?.push(current);
    if (current === grid.goal) return { path: rebuildPath(cameFrom, current), expanded };

    for (const { target } of grid.moves[current]) {
      if (found.has(target)) continue;
      found.add(target);
      cameFrom.set(target, current);
      queue.push(target);
    }
  }
  return { path: null, expanded };
}
