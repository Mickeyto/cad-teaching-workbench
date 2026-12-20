"""仅在回环地址提供指定的单文件课件，避免向浏览器暴露整个工作目录。"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


class LessonHandler(BaseHTTPRequestHandler):
    """只读提供当前已生成的离线页面，不解析任意本机路径。"""

    def do_GET(self) -> None:
        """仅响应课件路径。"""
        if self.do_HEAD():
            self.wfile.write(self.server.lesson)

    def do_HEAD(self) -> bool:
        """发送单个页面长度和浏览器约束。"""
        if urlsplit(self.path).path not in ("/", "/workbench.html"):
            self.send_error(404)
            return False
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(self.server.lesson)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()
        return True


def serve(path: Path, port: int = 0) -> None:
    """在空闲端口发布一份只读快照，退出时关闭服务。"""
    if not 0 <= port <= 65535:
        raise ValueError("端口范围应在 0 到 65535 之间。")
    page = path.read_bytes()
    if b'<script id="data" type="application/json">' not in page or b"/* MODELS */" in page:
        raise ValueError("请选择生成后的 workbench.html。")
    with ThreadingHTTPServer(("127.0.0.1", port), LessonHandler) as server:
        server.lesson = page
        print(f"http://127.0.0.1:{server.server_port}/workbench.html", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
