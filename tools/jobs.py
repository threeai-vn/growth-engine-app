"""Hàng chờ việc lưu ra file (data/.queue/) + thợ chạy riêng (tools/worker.py).

Máy chủ chỉ GHI việc vào hàng chờ và ĐỌC trạng thái. Thợ lấy việc, mỗi việc chạy thành một tiến trình con
(tools/runjob.py) nên luôn dùng code mới nhất trên đĩa: sửa studio.py / planner.py / prompt xong KHÔNG cần khởi động lại gì.
Tắt hay khởi động lại máy chủ không làm mất việc đang chạy hay đang xếp hàng.

Mỗi việc = 1 file <id>.json: {id, kind, key, args, status: queued|running, pid, tries, t}. Xong (hoặc lỗi) thì file bị xoá;
kết quả nằm ở status.json của bài như trước.
Làn: việc cần LLM (auto, ideas, remix, fix, plan) chạy tối đa LLM_MAX cùng lúc; đọc giọng + render dùng Slots("render", 2)
(khoá file, dùng chung giữa mọi tiến trình).
"""
from __future__ import annotations

import fcntl
import json
import os
import subprocess
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
Q = ROOT / "data" / ".queue"
LLM_KINDS = {"auto", "ideas", "remix", "fix", "plan", "plangen", "postclone", "postfix", "postwrite", "postpin", "podfix"}
LLM_MAX = int(os.environ.get("RR_LLM_MAX") or 5)      # số việc Claude chạy song song (tốn quota, không tốn GPU)
AUTO_MAX = int(os.environ.get("RR_AUTO_MAX") or 2)    # clone (auto): 2 việc cùng lúc, máy 16 GB
OTHER_MAX = 3                                          # bóc nội dung (Whisper + Claude đọc truyện): 3 video cùng lúc
SCAN_MAX = int(os.environ.get("RR_SCAN_MAX") or 4)    # quét đối thủ: số kênh quét song song
SCAN_PLATFORM_MAX = {"facebook": 2, "instagram": 1}    # nền tảng dễ chặn khi quét dồn: Facebook 2 kênh, Instagram 1 kênh cùng lúc
SCAN_DIR = Q / "scan"                                  # trạng thái từng lượt quét: <key>.json (giữ lại sau khi việc xong để giao diện đọc)
_cache = {"t": 0.0, "v": {}}


def scan_get(key: str) -> dict:
    return _read(SCAN_DIR / f"{key}.json") or {}


def scan_set(key: str, **kw) -> dict:
    SCAN_DIR.mkdir(parents=True, exist_ok=True)
    st = {**scan_get(key), **kw, "key": key, "t": time.time()}
    _write(SCAN_DIR / f"{key}.json", st)
    return st


NHE = {"pubkit", "dist", "sched"}   # việc nhẹ hoặc có giờ hẹn: vẫn chạy lúc đang live


def nhuong() -> bool:
    """Bàn live đang phát (và anh để bật "nhường máy") → việc nặng đứng chờ. Quá 8 tiếng coi như quên tắt."""
    d = Path(__file__).resolve().parent.parent / "data" / "live"
    c = _read(d / "config.json") or {}
    s = _read(d / "show.json") or {}; g = float(s.get("ghi") or 0)   # ghi = đang ghi vào máy mà không live
    return bool(s.get("yen", True) and ((c.get("live") and time.time() - float(c.get("since") or 0) < 8 * 3600) or (g and time.time() - g < 4 * 3600)))


def _read(f: Path) -> dict | None:
    try:
        return json.loads(f.read_text())
    except Exception:
        return None


def _write(f: Path, j: dict) -> None:
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(j, ensure_ascii=False))
    tmp.replace(f)


def all_jobs() -> list[dict]:
    Q.mkdir(parents=True, exist_ok=True)
    out = [j for j in (_read(f) for f in Q.glob("*.json")) if j]
    return sorted(out, key=lambda j: j.get("t", 0))


def active() -> dict[str, dict]:
    """key bài → việc đang chờ / đang chạy (đọc đĩa, nhớ tạm 0,4 giây vì giao diện hỏi liên tục)."""
    now = time.time()
    if now - _cache["t"] > 0.4:
        _cache.update(t=now, v={j["key"]: j for j in all_jobs()})
    return _cache["v"]


def active_keys() -> set[str]:
    return set(active())


def enqueue(kind: str, key: str, **args) -> str:
    Q.mkdir(parents=True, exist_ok=True)
    jid = f"{int(time.time() * 1000)}-{uuid.uuid4().hex[:6]}"
    _write(Q / f"{jid}.json", {"id": jid, "kind": kind, "key": key, "args": args, "status": "queued", "tries": 0, "t": time.time()})
    _cache["t"] = 0.0
    ensure_worker()
    return jid


TIMES = Path(__file__).resolve().parent.parent / "data" / "job_times.json"   # thời gian chạy thật của từng loại việc (KHÔNG để trong data/.queue)


def record_time(kind: str, secs: float) -> None:
    """Ghi 20 lần chạy gần nhất của mỗi loại việc để ước tính "còn khoảng bao lâu"."""
    if secs < 3 or secs > 4 * 3600:
        return
    try:
        d = json.loads(TIMES.read_text())
    except Exception:
        d = {}
    d[kind] = (d.get(kind) or [])[-19:] + [round(secs)]
    try:
        TIMES.parent.mkdir(parents=True, exist_ok=True)
        tmp = TIMES.with_suffix(".tmp")
        tmp.write_text(json.dumps(d))
        tmp.replace(TIMES)
    except Exception:
        pass


def eta(job: dict, now: float | None = None) -> int | None:
    """Số giây ước còn lại của 1 việc đang chạy = trung vị các lần trước − đã chạy. None nếu chưa đủ dữ liệu."""
    if job.get("status") != "running" or not job.get("started"):
        return None
    try:
        xs = sorted(json.loads(TIMES.read_text()).get(job["kind"]) or [])
    except Exception:
        return None
    if len(xs) < 3:
        return None
    left = xs[len(xs) // 2] - ((now or time.time()) - job["started"])
    return max(int(left), 15)


def done(jid: str) -> None:
    (Q / f"{jid}.json").unlink(missing_ok=True)


def alive(pid: int) -> bool:
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, ValueError, TypeError):
        return False


def worker_alive(pid: int) -> bool:
    """Số tiến trình còn sống VÀ đúng là worker.py: sau khi máy khởi động lại, macOS cấp số cũ cho chương trình khác (20/12/2026)."""
    if not alive(pid):
        return False
    try:
        r = subprocess.run(["/bin/ps", "-ww", "-p", str(int(pid)), "-o", "command="], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return True   # không hỏi được ps thì coi như còn sống, tránh bật 2 thợ
    return "tools/worker.py" in r.stdout


def ensure_worker() -> None:
    """Bật thợ nếu chưa chạy. Thợ tách khỏi máy chủ (phiên riêng) nên sống qua các lần khởi động lại máy chủ."""
    Q.mkdir(parents=True, exist_ok=True)
    pf = Q / "worker.pid"
    try:
        if worker_alive(int(pf.read_text().split()[0])):
            return
    except Exception:
        pass
    log = open(Q / "worker.log", "a")
    p = subprocess.Popen([sys.executable, str(ROOT / "tools" / "worker.py")], cwd=str(ROOT), stdout=log, stderr=subprocess.STDOUT,
                         stdin=subprocess.DEVNULL, start_new_session=True)
    pf.write_text(str(p.pid))


LOCKS = Path.home() / "Library" / "Caches" / "growth-engine" / "locks"


class Slots:
    """Giới hạn số việc nặng chạy cùng lúc giữa NHIỀU tiến trình (khoá file). Dùng như threading.Semaphore."""

    def __init__(self, name: str, n: int):
        self.name, self.n, self.fh = name, n, None

    def acquire(self, blocking: bool = True) -> bool:
        # File khoá nằm NGOÀI thư mục dự án: ~/Desktop có thể được iCloud đồng bộ, lúc nó đang đồng bộ thì open() file khoá
        # trả "[Errno 11] Resource deadlock avoided" và làm hỏng cả lượt render (16/11/2026).
        LOCKS.mkdir(parents=True, exist_ok=True)
        while True:
            for i in range(self.n):
                try:
                    fh = open(LOCKS / f"{self.name}.{i}.lock", "a")
                except OSError:
                    continue   # không mở được file khoá: coi như ô này đang bận, thử ô khác / thử lại
                try:
                    fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    self.fh = fh
                    return True
                except OSError:
                    fh.close()
            if not blocking:
                return False
            time.sleep(0.7)

    def release(self) -> None:
        if self.fh:
            fcntl.flock(self.fh, fcntl.LOCK_UN)
            self.fh.close()
            self.fh = None
