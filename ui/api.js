// 파이썬 서버에 계산을 요청합니다. 주소 하나가 알고리즘 하나에 대응합니다.

async function callPython(path, data) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  } catch {
    throw new Error('파이썬 서버에 연결할 수 없습니다. start.bat이 실행 중인지 확인하세요.');
  }
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

export const requestBfs = data => callPython('/api/bfs', data);               // algorithms/bfs.py
export const requestDijkstra = data => callPython('/api/dijkstra', data);     // algorithms/dijkstra.py
export const requestAstar = data => callPython('/api/astar', data);           // algorithms/astar.py
export const requestQLearning = data => callPython('/api/q-learning', data);  // algorithms/q_learning.py
export const requestRepeat = data => callPython('/api/repeat', data);         // algorithms/repeat_experiment.py
export const requestDynamic = data => callPython('/api/dynamic', data);       // algorithms/dynamic.py
export const requestLarge = data => callPython('/api/large', data);           // algorithms/large_grid.py
export const requestCity = (action, data) => callPython('/api/city/' + action, data); // algorithms/city_experiment.py
export const requestSavedResults = () => callPython('/api/saved-results', {}); // algorithms/saved_results.py
