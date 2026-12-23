// 지도를 아는 탐색 알고리즘(BFS, 다익스트라, A*)을 같은 방법으로 실행하고 측정합니다.

// 목적지에서 이전 칸을 거슬러 올라가 출발점부터의 경로를 만듭니다.
export function rebuildPath(cameFrom, index) {
  const path = [index];
  while (cameFrom.has(index)) {
    index = cameFrom.get(index);
    path.push(index);
  }
  return path.reverse();
}

// 브라우저의 시계는 0.1~1ms 단위로만 움직입니다. 한 번에 움직이는 크기를 재서 측정 시간을 정합니다.
function clockStep() {
  let step = Infinity;
  for (let i = 0; i < 3; i++) {
    const before = performance.now();
    let after = before;
    while (after === before) after = performance.now();
    step = Math.min(step, after - before);
  }
  return step;
}

let minimumMs = null;

// search()를 여러 번 실행해 { result, ms: 한 번에 걸린 평균 시간 }을 반환합니다.
// 몇 번을 실행해도 결과가 같은 함수에만 쓸 수 있습니다. 첫 실행은 준비 운동이므로 시간에 넣지 않습니다.
export function measureTime(search) {
  minimumMs ??= Math.max(5, clockStep() * 20);
  const result = search();
  const started = performance.now();
  let count = 0;
  let elapsed;
  do {
    search();
    count++;
    elapsed = performance.now() - started;
  } while (elapsed < minimumMs);
  return { result, ms: elapsed / count };
}

// findPath(grid)를 실행하고 화면에 보낼 결과를 만듭니다. 길이 없으면 path는 비어 있고 metrics는 null입니다.
export function runSearch(grid, findPath) {
  const { result: { path, expanded }, ms } = measureTime(() => findPath(grid));
  if (!path) return { path: [], metrics: null };
  return { path: grid.pathToJson(path), metrics: { ...grid.summarizePath(path), expanded, time: ms } };
}
