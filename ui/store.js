// 이 브라우저에서 실행한 복합 도심 실험 결과를 IndexedDB에 저장합니다. 시드 하나가 CSV의 한 줄입니다.

export const SAMPLES = [100]; // 예시 결과(data/city_크기.csv)를 함께 제공하는 지도 크기

// 방향 전환 비용이 없던 예전 기준의 결과('city')와 섞이지 않게 따로 저장합니다.
const STORE = 'city-turn';

const asPromise = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

let database = null;

function open() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('pathfinding', 3);
    request.onupgradeneeded = () => {
      const { result } = request;
      if (!result.objectStoreNames.contains(STORE)) result.createObjectStore(STORE); // 키: [크기, 시드]
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      database = null;
      reject(new Error('이 브라우저에 실험 결과를 저장할 수 없습니다. 시크릿 모드인지 확인하세요.'));
    };
  });
  return database;
}

const rangeOf = size => IDBKeyRange.bound([size, 0], [size, Infinity]);
const reader = async () => (await open()).transaction(STORE).objectStore(STORE);

export const countRows = async size => asPromise((await reader()).count(rangeOf(size)));
export const readRows = async size => asPromise((await reader()).getAll(rangeOf(size)));
export const readSeeds = async size => (await asPromise((await reader()).getAllKeys(rangeOf(size)))).map(key => key[1]);

async function write(change) {
  const transaction = (await open()).transaction(STORE, 'readwrite');
  change(transaction.objectStore(STORE));
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
  });
}

// rows: [시드, CSV 한 줄]의 목록
export const saveRows = (size, rows) => write(store => rows.forEach(([seed, line]) => store.put(line, [size, seed])));
export const clearRows = size => write(store => store.delete(rangeOf(size)));
