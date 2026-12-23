"""화면(ui 폴더)과 파이썬 알고리즘(algorithms 폴더)을 연결하는 로컬 서버.

실행: py server.py  (또는 start.bat 더블클릭)
추가로 설치할 라이브러리는 없습니다.
"""

import json
import subprocess
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from algorithms import astar, bfs, city_experiment, dijkstra, dynamic, large_grid, q_learning, repeat_experiment, saved_results
from algorithms.grid_map import Costs, GridMap

HOST = "127.0.0.1"  # 이 컴퓨터에서만 접속 가능
PORT = 8765         # 바꿀 때는 ui/index.html의 주소도 함께 바꾸세요
UI_FOLDER = Path(__file__).resolve().parent / "ui"


# ---------- 화면에서 받은 JSON을 알고리즘 입력으로 변환 ----------

def read_grid(data):
    grid_map, costs = data["map"], data["costs"]
    return GridMap(
        cells=grid_map["cells"],
        start=(grid_map["start"]["r"], grid_map["start"]["c"]),
        goal=(grid_map["goal"]["r"], grid_map["goal"]["c"]),
        costs=Costs(**costs),
    )


def read_settings(data):
    s = data["settings"]
    return q_learning.Settings(
        alpha=s["alpha"],
        gamma=s["gamma"],
        epsilon=s["epsilon"],
        decay=s["decay"],
        episodes=int(s["episodes"]),
        max_steps=int(s["maxSteps"]),
        goal_reward=s["goalReward"],
    )


# ---------- 주소마다 알고리즘 하나를 실행 ----------

def handle_bfs(data):
    return bfs.run(read_grid(data))


def handle_dijkstra(data):
    return dijkstra.run(read_grid(data))


def handle_astar(data):
    return astar.run(read_grid(data))


def handle_q_learning(data):
    return q_learning.run(read_grid(data), read_settings(data), int(data["seed"]))


def handle_repeat(data):
    count = max(1, min(20, int(data["repeats"])))
    return repeat_experiment.run(
        read_grid(data), read_settings(data), int(data["seed"]), count
    )


def handle_dynamic(data):
    c = data["changes"]
    changes = dynamic.Changes(
        interval=max(1, min(50, int(c["interval"]))),
        count=max(1, min(20, int(c["count"]))),
        cells=max(1, min(50, int(c["cells"]))),
        relearn=max(0, min(10000, int(c["relearn"]))),
    )
    return dynamic.run(read_grid(data), read_settings(data), changes, int(data["seed"]))


def handle_large(data):
    return large_grid.run(data["kind"], int(data["size"]), int(data["seed"]), bool(data["detail"]))


# 1만 시드 실험은 오래 걸리므로 별도의 프로세스에서 실행하고, 화면은 진행 상황만 물어봅니다.
city_job = {"process": None, "size": None, "target": None}
city_lock = threading.Lock()


def city_status(size):
    process = city_job["process"]
    running = process is not None and process.poll() is None
    failed = process is not None and process.poll() not in (None, 0) and not city_job.get("stopped")
    return {
        "running": running,
        "failed": failed,
        "runningSize": city_job["size"],
        "target": city_job["target"],
        "saved": len(city_experiment.load(city_job["size"] if running else size)),
    }


def handle_city_start(data):
    size, count = int(data["size"]), int(data["count"])
    city_experiment.csv_path(size)  # 크기가 올바른지 확인
    count = max(1, min(city_experiment.MAX_COUNT, count))
    with city_lock:
        process = city_job["process"]
        if process is None or process.poll() is not None:
            city_job.update(size=size, target=count, stopped=False, process=subprocess.Popen(
                [sys.executable, "-m", "algorithms.city_experiment", str(count), str(size)],
                cwd=Path(__file__).resolve().parent, stdout=subprocess.DEVNULL,
            ))
    return city_status(size)


def handle_city_stop(data):
    with city_lock:
        process = city_job["process"]
        if process is not None and process.poll() is None:
            city_job["stopped"] = True
            process.terminate()
            process.wait()
    return city_status(int(data["size"]))


def handle_city_status(data):
    return city_status(int(data["size"]))


def handle_city_summary(data):
    return city_experiment.analyze(int(data["size"]))


def handle_saved_results(data):
    return saved_results.analyze()


ROUTES = {
    "/api/bfs": handle_bfs,
    "/api/dijkstra": handle_dijkstra,
    "/api/astar": handle_astar,
    "/api/q-learning": handle_q_learning,
    "/api/repeat": handle_repeat,
    "/api/dynamic": handle_dynamic,
    "/api/large": handle_large,
    "/api/city/start": handle_city_start,
    "/api/city/stop": handle_city_stop,
    "/api/city/status": handle_city_status,
    "/api/city/summary": handle_city_summary,
    "/api/saved-results": handle_saved_results,
}


class RequestHandler(SimpleHTTPRequestHandler):
    # Windows 설정에 따라 .js 형식이 잘못 전달되는 문제를 막습니다.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(UI_FOLDER), **kwargs)

    def do_POST(self):
        algorithm = ROUTES.get(self.path)
        if algorithm is None:
            self.send_json(404, {"error": f"없는 주소입니다: {self.path}"})
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            data = json.loads(self.rfile.read(length))
            self.send_json(200, algorithm(data))
        except q_learning.StartBlockedError:
            self.send_json(422, {"error": "출발점 주위가 장애물로 완전히 막혀 있어 학습을 진행할 수 없습니다."})
        except dynamic.NoPathError:
            self.send_json(422, {"error": "목적지까지 갈 수 있는 경로가 없어 비교할 수 없습니다."})
        except FileNotFoundError as error:
            self.send_json(404, {"error": f"결과 파일이 없습니다: {Path(error.filename).name}"})
        except (KeyError, IndexError, TypeError, ValueError) as error:
            self.send_json(400, {"error": f"입력값이 올바르지 않습니다: {error}"})

    def send_json(self, status, body):
        content = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # 코드를 고치면 바로 반영
        super().end_headers()


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False  # 서버가 두 번 켜지는 것을 막습니다.
    daemon_threads = True


def main():
    url = f"http://{HOST}:{PORT}"
    try:
        server = LocalServer((HOST, PORT), RequestHandler)
    except OSError:
        sys.exit(f"포트 {PORT}을(를) 이미 사용 중입니다. 서버가 켜져 있다면 {url} 을 여세요.")

    print(f"서버 실행 중: {url}  (종료: Ctrl+C)")
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("서버를 종료합니다.")
    finally:
        if city_job["process"] is not None and city_job["process"].poll() is None:
            city_job["process"].terminate()  # 저장된 시드는 남아 있어 다음에 이어서 실행됩니다.


if __name__ == "__main__":
    main()
