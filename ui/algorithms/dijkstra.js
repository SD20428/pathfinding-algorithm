// 다익스트라 알고리즘: 출발점에서 비용이 적게 드는 칸부터 확인합니다.
// A*에서 남은 비용의 추정치 h를 항상 0으로 둔 것과 같습니다.
// 결과는 A*와 똑같이 최적이지만, 목적지 방향을 모르므로 보통 더 많은 칸을 확인합니다.

import * as astar from './astar.js';

const noEstimate = () => 0;

export const findPath = (grid, trace = null) => astar.findPath(grid, trace, noEstimate);
