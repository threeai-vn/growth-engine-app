"""Remotion Studio đi kèm Growth Engine.

Code Remotion nằm ở <repo>/remotion.
Máy chủ Growth Engine gọi ensure() lúc khởi động và canh mỗi 60 giây: Studio chưa chạy thì tự bật
(tiến trình tách riêng, sống qua các lần khởi động lại máy chủ). Cổng 3030, nhật ký data/.queue/remotion.log.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "remotion"
PORT = int(os.environ.get("RR_REMOTION_PORT", "3030"))
URL = f"http://127.0.0.1:{PORT}"
LOG = ROOT / "data" / ".queue" / "remotion.log"
OFF = ROOT / "data" / ".queue" / "remotion.off"
_lock = threading.Lock()
_last_start = 0.0


def up(timeout: float = 1.5) -> bool:
    try:
        with urllib.request.urlopen(URL + "/", timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def _pids() -> list[int]:
    r = subprocess.run(["pgrep", "-f", f"remotion studio .*--port {PORT}"], capture_output=True, text=True)
    return [int(x) for x in r.stdout.split()]


def _npx() -> str:
    return shutil.which("npx") or "/usr/local/bin/npx"


def start() -> str:
    """Bật Studio nếu chưa chạy. Trả 'up' | 'starting' | lỗi."""
    global _last_start
    with _lock:
        if up():
            return "up"
        if _pids() and time.time() - _last_start < 90:   # đang khởi động (rspack build lần đầu mất ~10–30 giây)
            return "starting"
        if not (DIR / "package.json").exists():
            return "Không thấy thư mục remotion/"
        if not (DIR / "node_modules" / ".bin" / "remotion").exists():
            subprocess.run([_npx().replace("npx", "npm"), "install", "--loglevel=error"], cwd=DIR, capture_output=True)
        for p in _pids():   # tiến trình treo không trả lời cổng
            try:
                os.kill(p, 15)
            except OSError:
                pass
        LOG.parent.mkdir(parents=True, exist_ok=True)
        env = os.environ | {"BROWSER": "none", "PATH": f"{Path(_npx()).parent}:" + os.environ.get("PATH", "/usr/bin:/bin")}
        with LOG.open("a") as fh:
            fh.write(f"\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} bật Remotion Studio cổng {PORT}\n")
            fh.flush()
            subprocess.Popen([_npx(), "remotion", "studio", "src/index.ts", "--port", str(PORT), "--no-open"],
                             cwd=DIR, env=env, stdout=fh, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
        _last_start = time.time()
        return "starting"


def ensure() -> str:
    try:
        return start()
    except Exception as e:  # noqa: BLE001
        return f"lỗi: {e}"


def wanted() -> bool:
    """Anh có để Studio chạy sẵn không (Cài đặt → Dịch vụ, 21/12/2026)."""
    return not OFF.exists()


def stop() -> None:
    """Tắt hẳn Studio, không tự bật lại tới khi anh bật."""
    OFF.parent.mkdir(parents=True, exist_ok=True)
    OFF.touch()
    for p in _pids():
        try:
            if os.getpgid(p) == p:   # npm là đầu nhóm: tắt cả node con
                os.killpg(p, 15)
            else:
                os.kill(p, 15)
        except OSError:
            pass


def watch() -> None:
    """Luồng canh: Studio tắt / treo thì bật lại."""
    time.sleep(3)
    while True:
        if wanted():
            ensure()
        time.sleep(60)


def compositions() -> list[dict]:
    """Đọc id, kích thước, fps các <Composition> trong src/Root.tsx (không cần chạy node)."""
    f = DIR / "src" / "Root.tsx"
    if not f.exists():
        return []
    out = []
    for m in re.finditer(r"<Composition\b(.*?)/>", f.read_text(), re.S):
        a = m[1]
        g = lambda k: (re.search(rf'{k}=\{{?"?([^"}}\s]+)', a) or [None, ""])[1]
        if g("id"):
            out.append({"id": g("id"), "w": g("width"), "h": g("height"), "fps": g("fps"), "url": f"{URL}/{g('id')}"})
    return out


def state() -> dict:
    ok = up()
    log = ""
    if LOG.exists():
        log = "\n".join(LOG.read_text(errors="replace").splitlines()[-8:])
    return {"off": not wanted(), "up": ok, "starting": (not ok) and bool(_pids()), "url": URL, "port": PORT, "dir": str(DIR),
            "compositions": compositions(), "log": log if not ok else ""}


if __name__ == "__main__":
    print(ensure())
    print(json.dumps(state(), ensure_ascii=False, indent=1))
