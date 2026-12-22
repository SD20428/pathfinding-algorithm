// 화면이 기억하는 지도와 결과, 그리고 지도를 만드는 함수들입니다.

// 칸 종류 번호는 algorithms/grid_map.py와 같아야 합니다.
export const TYPES = { NORMAL: 0, WALL: 1, CROWD: 2, SLOPE: 3, PREFERRED: 4 };

export const state = {
  rows: 12,
  cols: 16,
  cells: [],
  start: { r: 1, c: 1 },
  goal: { r: 10, c: 14 },
  bPath: [], // BFS
  dPath: [], // 다익스트라
  aPath: [], // A*
  qPath: [], // Q-learning
  qMap: null, // Q-learning 학습 후: { values, actions }
};

export const samePosition = (a, b) => a.r === b.r && a.c === b.c;

export const isInside = (r, c) => r >= 0 && c >= 0 && r < state.rows && c < state.cols;

export function clearPaths() {
  state.bPath = [];
  state.dPath = [];
  state.aPath = [];
  state.qPath = [];
  state.qMap = null;
}

export function loadEmptyMap(rows, cols) {
  state.rows = rows;
  state.cols = cols;
  state.cells = Array.from({ length: rows }, () => Array(cols).fill(TYPES.NORMAL));
  state.start = { r: 1, c: 1 };
  state.goal = { r: rows - 2, c: cols - 2 };
  clearPaths();
}

function put(r, c, type) {
  if (isInside(r, c)) state.cells[r][c] = type;
}

// 예시 지도: 현재 격자 크기를 그대로 사용합니다.
export function loadExampleMap() {
  loadEmptyMap(state.rows, state.cols);
  for (let r = 0; r < state.rows; r++) {
    if (r !== 3 && r !== 9) put(r, 6, TYPES.WALL);
  }
  for (let c = 3; c < 13; c++) put(5, c, TYPES.CROWD);
  for (let c = 7; c < 15; c++) put(8, c, TYPES.SLOPE);
  for (let c = 1; c < 6; c++) put(10, c, TYPES.PREFERRED);
  put(state.start.r, state.start.c, TYPES.NORMAL);
  put(state.goal.r, state.goal.c, TYPES.NORMAL);
}

// 비교용 지도(maps.js): 글자로 그린 지도를 칸 번호로 바꿉니다.
const MARKS = {
  '.': TYPES.NORMAL, S: TYPES.NORMAL, G: TYPES.NORMAL,
  '#': TYPES.WALL, C: TYPES.CROWD, L: TYPES.SLOPE, P: TYPES.PREFERRED,
};

export function loadDrawnMap(text) {
  const rows = text.trim().split(/\s+/);
  loadEmptyMap(rows.length, rows[0].length);
  rows.forEach((row, r) => [...row].forEach((mark, c) => {
    state.cells[r][c] = MARKS[mark];
    if (mark === 'S') state.start = { r, c };
    if (mark === 'G') state.goal = { r, c };
  }));
}

// 실험 지도: 윗길(2행), 가운뎃길(6행), 아랫길(9행)만 뚫려 있습니다.
export function loadExperimentMap() {
  loadEmptyMap(12, 16);
  state.cells.forEach(row => row.fill(TYPES.WALL));
  for (let c = 1; c <= 14; c++) {
    for (const r of [2, 6, 9]) put(r, c, TYPES.NORMAL);
  }
  for (let r = 2; r <= 9; r++) {
    put(r, 1, TYPES.NORMAL);
    put(r, 14, TYPES.NORMAL);
  }
  for (let c = 6; c <= 10; c++) {
    put(2, c, TYPES.CROWD);
    put(6, c, TYPES.SLOPE);
    put(9, c, TYPES.PREFERRED);
  }
  state.start = { r: 2, c: 1 };
  state.goal = { r: 2, c: 14 };
}
