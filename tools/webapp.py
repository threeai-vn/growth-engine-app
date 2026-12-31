"""Giao diện React của Growth Engine (web/, Vite + React, 22/11/2026).

Máy chủ Python (cổng 8765) chuyển mọi đường dẫn /app/... sang Vite dev server (cổng 5173) để có HMR:
sửa web/src là trang đổi ngay, không tải lại. Vite tắt / chưa bật thì phát bản build ở web/dist.
Máy chủ gọi watch() lúc khởi động: Vite chưa chạy thì tự bật (tiến trình tách riêng), canh mỗi 60 giây.
Nhật ký: data/.queue/web.log. Thêm trang React: web/src/main.jsx (Route) + WEB_PAGES trong tools/server.py.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "web"
DIST = DIR / "dist"
PORT = 5173
URL = f"http://127.0.0.1:{PORT}"
LOG = ROOT / "data" / ".queue" / "web.log"
_lock = threading.Lock()
_last = 0.0


def up(timeout: float = 1.0) -> bool:
    try:
        with urllib.request.urlopen(URL + "/app/", timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def _pids() -> list[int]:
    r = subprocess.run(["pgrep", "-f", f"vite.*--port {PORT}"], capture_output=True, text=True)
    return [int(x) for x in r.stdout.split()]


def _npm() -> str:
    return shutil.which("npm") or "/usr/local/bin/npm"


def start() -> str:
    global _last
    with _lock:
        if up():
            return "up"
        if _pids() and time.time() - _last < 60:
            return "starting"
        if not (DIR / "package.json").exists():
            return "Không thấy thư mục web/"
        if not (DIR / "node_modules" / ".bin" / "vite").exists():
            subprocess.run([_npm(), "install", "--loglevel=error"], cwd=DIR, capture_output=True)
        for p in _pids():
            try:
                os.kill(p, 15)
            except OSError:
                pass
        LOG.parent.mkdir(parents=True, exist_ok=True)
        env = os.environ | {"BROWSER": "none", "PATH": f"{Path(_npm()).parent}:" + os.environ.get("PATH", "/usr/bin:/bin")}
        with LOG.open("a") as fh:
            fh.write(f"\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} bật Vite cổng {PORT}\n")
            fh.flush()
            subprocess.Popen([_npm(), "run", "dev"], cwd=DIR, env=env, stdout=fh, stderr=subprocess.STDOUT,
                             stdin=subprocess.DEVNULL, start_new_session=True)
        _last = time.time()
        return "starting"


def watch() -> None:
    time.sleep(2)
    while True:
        try:
            start()
        except Exception:  # noqa: BLE001
            pass
        time.sleep(60)


_UP = {"t": 0.0, "v": False}


def up_cached() -> bool:
    """Hỏi Vite còn sống không, nhớ 3 giây (mỗi trang tải vài chục file /app/...)."""
    if time.time() - _UP["t"] > 3:
        _UP.update(t=time.time(), v=up(0.5))
    return _UP["v"]


def fetch(path: str, headers: dict) -> tuple[int, dict, bytes]:
    """Chuyển tiếp 1 yêu cầu GET sang Vite. Trả (mã, header, nội dung)."""
    keep = {k: v for k, v in headers.items() if k.lower() in ("accept", "accept-language", "user-agent")}
    req = urllib.request.Request(URL + path, headers=keep)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def dist_file(path: str) -> Path | None:
    """Bản build: /app/assets/x.js → web/dist/assets/x.js; đường dẫn trang (/app/quy-trinh) → web/dist/index.html."""
    rel = path.split("?", 1)[0][len("/app/"):] if path.startswith("/app/") else ""
    f = (DIST / rel).resolve()
    if rel and f.is_file() and DIST.resolve() in f.parents:
        return f
    idx = DIST / "index.html"
    return idx if idx.exists() else None
