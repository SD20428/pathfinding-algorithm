// 인터넷이 없어도 앱이 열리게 합니다. 연결되어 있으면 항상 새 파일을 쓰고, 끊기면 저장해 둔 파일을 씁니다.

const CACHE = 'pathfinding';
// ui 폴더에 파일을 추가하면 여기에도 추가하세요. (tests/app.test.mjs가 빠진 파일을 알려 줍니다)
const FILES = [
  './',
  'algorithms/astar.js',
  'algorithms/bfs.js',
  'algorithms/city-experiment.js',
  'algorithms/city-explore.js',
  'algorithms/city-map.js',
  'algorithms/dijkstra.js',
  'algorithms/dynamic-stats.js',
  'algorithms/dynamic.js',
  'algorithms/grid-map.js',
  'algorithms/handlers.js',
  'algorithms/input-error.js',
  'algorithms/large-grid.js',
  'algorithms/map-random.js',
  'algorithms/q-learning.js',
  'algorithms/random-generator.js',
  'algorithms/repeat-experiment.js',
  'algorithms/search-runner.js',
  'algorithms/stats.js',
  'api.js',
  'app.js',
  'city.js',
  'data/city_100.csv',
  'draw.js',
  'dynamic.js',
  'explore.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'index.html',
  'install.js',
  'large.js',
  'line-chart.js',
  'manifest.webmanifest',
  'maps.js',
  'relation-chart.js',
  'results.js',
  'stat-chart.js',
  'state.js',
  'store.js',
  'style.css',
  'sweep.js',
  'tools.js',
  'worker.js',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response;
    } catch (error) {
      const saved = await cache.match(request, { ignoreSearch: true });
      if (saved) return saved;
      throw error;
    }
  })());
});
