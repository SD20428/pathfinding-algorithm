# 경로 탐색 시뮬레이터

BFS, 다익스트라, A*, Q-learning을 같은 지도에서 비교합니다. 화면은 HTML, 계산은 Python이 담당합니다.

## 실행

1. [Python](https://www.python.org/downloads/) 3.9 이상을 설치합니다. 추가 라이브러리는 필요 없습니다.
2. `start.bat`을 더블클릭하면 브라우저가 열립니다. (직접 실행: `py server.py`)

사용하는 동안 검은 창(서버)을 닫지 마세요. 서버가 켜져 있으면 `ui/index.html`을 직접 열어도 됩니다.

## 세 가지 상황

| 화면 | 할 수 있는 것 | 지도 크기 |
|---|---|---|
| 정적 상황 | 변하지 않는 지도에서 네 방법 비교, Q-learning 학습 조건별 그래프 | 6~20칸 |
| 동적 상황 | 이동 중에 칸의 비용이 바뀔 때의 이동 재생, 여러 변화로 반복 비교 | 6~20칸 |
| 통계 자료 | 저장된 실험 1~3(CSV)의 신뢰구간·검정·그래프 | - |
| 대형 그리드 | BFS·다익스트라·A*의 탐색 범위 재생, 크기별 시간 그래프, 복합 도심 통계 분석 | 20~200칸 |

동적 상황에서는 혼잡·경사 구역이 네 방법이 앞으로 갈 길 위에, 선호 구역이 그 길 옆에 생깁니다. 장애물은 그대로입니다. BFS, 다익스트라, A*는 지도가 바뀔 때마다 현재 칸에서 다시 탐색하고, Q-learning은 기존 Q표에 이어서 추가로 학습합니다. 대형 그리드에는 학습이 너무 오래 걸리는 Q-learning을 넣지 않았습니다.

## 복합 도심 통계 분석

비교용 지도 ‘복합 도심’을 확장한 도시에서 시드를 1만 개 이상 바꿔 가며 BFS, 다익스트라, A*를 비교합니다. 대형 그리드 화면에서 실행하거나 아래처럼 직접 실행합니다.

```
py -m algorithms.city_experiment 10000 100
```

- 모든 시드의 결과를 `experiments/results/city_크기.csv`에 한 줄씩 저장합니다. 중지해도 이어서 실행합니다.
- 시드가 같으면 같은 지도이므로, 화면에서 시드 번호를 넣어 그 지도의 탐색 과정을 다시 볼 수 있습니다.
- 지도마다 세 방법을 모두 실행해 짝지어 비교합니다. 배율은 기하평균과 95% 신뢰구간, 이긴 비율은 윌슨 신뢰구간과 부호검정으로 나타냅니다.
- 시드가 많으면 작은 차이도 p값이 아주 작아지므로, p값보다 배율의 크기와 신뢰구간을 먼저 보세요.

## 저장된 실험의 통계 자료

`experiments/results`에 있는 실험 1~3의 CSV를 ‘통계 자료’ 화면에서 그래프와 표로 보여 줍니다. 아래 명령은 통계표를 같은 폴더에 `exp*_stats.csv`, `exp2_compare.csv`로 저장합니다.

```
py -m algorithms.saved_results
```

| 실험 | 내용 | 통계 방법 |
|---|---|---|
| 1 | 지도 종류·크기별 다익스트라와 A* 비교 | 배율의 기하평균과 95% 신뢰구간, 부호검정 |
| 2 | Q-learning 학습 조건별 최소비용 도달률 | 윌슨 신뢰구간, 같은 시드끼리 짝지은 부호검정(맥니마 검정) |
| 3 | 방향 전환 비용의 효과 | 평균과 95% 신뢰구간, 부호검정 |

실험마다 여러 번 검정하므로 p값은 Holm 방법으로 보정합니다. 비교용 지도와 이론상 비용은 항상 같은 값이 나오므로 검정하지 않습니다.

## 구조

| 화면의 기능 | 주소 | Python 파일 |
|---|---|---|
| BFS 경로 계산 | `/api/bfs` | `algorithms/bfs.py` |
| 다익스트라 경로 계산 | `/api/dijkstra` | `algorithms/dijkstra.py` |
| A* 경로 계산 | `/api/astar` | `algorithms/astar.py` |
| Q-learning 학습 | `/api/q-learning` | `algorithms/q_learning.py` |
| 여러 시드로 반복 실행, 조건 변화 그래프 | `/api/repeat` | `algorithms/repeat_experiment.py` |
| 동적 상황 | `/api/dynamic` | `algorithms/dynamic.py` |
| 대형 그리드 | `/api/large` | `algorithms/large_grid.py` |
| 통계 자료 | `/api/saved-results` | `algorithms/saved_results.py` |
| 복합 도심 통계 분석 | `/api/city/…` | `algorithms/city_experiment.py` |

- `algorithms/grid_map.py`: 지도, 이동 가능 칸, 비용 계산 (공통)
- `algorithms/search_runner.py`: BFS, 다익스트라, A*의 실행 시간과 결과 정리 (공통)
- `algorithms/city_map.py`: 시드로 만드는 대형 복합 도심 지도
- `algorithms/stats.py`: 신뢰구간, 검정 등 통계 계산 (공통)
- `algorithms/random_generator.py`: 시드로 재현되는 난수
- `server.py`: 화면의 요청을 받아 위 알고리즘을 실행
- `ui/index.html`, `ui/style.css`: 화면 구성과 모양
- `ui/app.js`(상황 선택·버튼·편집), `dynamic.js`(동적 상황), `large.js`(대형 그리드), `sweep.js`(조건 변화 그래프), `city.js`(복합 도심 통계), `saved.js`(통계 자료)
- `ui/state.js`(지도), `maps.js`(비교용 지도), `draw.js`(그리기), `line-chart.js`(꺾은선 그래프), `stat-chart.js`(분포·신뢰구간 그래프), `results.js`(결과 표), `tools.js`(표·CSV·반복 실행), `api.js`(Python 호출)

## 비교용 지도

| 지도 | 비교하기 좋은 점 |
|---|---|
| 넓은 평지 | A*와 다익스트라의 확장한 칸 수 |
| 비용 함정 | 비용을 보지 않는 BFS의 한계 |
| 막다른 길 | 추정이 빗나갈 때 줄어드는 A*의 이점 |
| 미로 | 경로가 하나뿐일 때의 탐색량과 학습 과정 |
| 복합 도심 | Q-learning이 최소비용 경로에 도달하는지 여부 |

`ui/maps.js`의 목록에 글자로 그린 지도를 넣으면 버튼이 자동으로 추가됩니다.

## 알고리즘 추가

1. `algorithms/`에 `run(grid)` 함수가 있는 파일을 만듭니다.
2. `server.py`의 `ROUTES`에 주소를 등록합니다.
3. `ui/api.js`에 호출 함수를, `ui/index.html`과 `ui/app.js`에 버튼을 추가합니다.

## 테스트

A*와 Q-learning은 기존 HTML 버전과 계산 결과가 같은지, BFS와 다익스트라는 A*와 비교해 이론대로 동작하는지, 비교용 지도는 의도한 차이를 보여 주는지, 동적 상황과 대형 그리드는 비용과 규칙이 맞는지 확인합니다.

```
py -m unittest discover tests
```
