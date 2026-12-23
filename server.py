"""내 컴퓨터에서 웹앱(ui 폴더)을 여는 서버. 계산은 모두 브라우저가 합니다.

실행: py server.py  (또는 start.bat 더블클릭)
추가로 설치할 라이브러리는 없습니다.
"""

import sys
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HOST = "127.0.0.1"  # 이 컴퓨터에서만 접속 가능
PORT = 8765
UI_FOLDER = Path(__file__).resolve().parent / "ui"


class RequestHandler(SimpleHTTPRequestHandler):
    # Windows 설정에 따라 .js 형식이 잘못 전달되는 문제를 막습니다.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".webmanifest": "application/manifest+json",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(UI_FOLDER), **kwargs)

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


if __name__ == "__main__":
    main()
