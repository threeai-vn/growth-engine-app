"""Chạy việc nặng (máy đọc, máy nghe) mà không làm đơ máy anh (25/12/2026).
khoa(): cả máy chỉ 1 việc giọng nói chạy một lúc, việc sau chờ. nhuong(): anh đang gõ/di chuột thì nghỉ xen kẽ, anh rời máy thì chạy hết sức."""
import fcntl
import os
import re
import subprocess
import time
from pathlib import Path

KHOA = Path(__file__).resolve().parent.parent / "data" / "tmp" / "may-nang.lock"
ROI = 90   # không đụng chuột/phím chừng này giây = anh rời máy
_giu = None


def khoa(cho: float = 0) -> bool:
    """Giữ khoá tới khi tiến trình thoát. cho > 0: chờ tối đa chừng đó giây rồi cứ chạy. Tiến trình con thừa hưởng khoá (RR_NANG) nên không tự chờ mình."""
    global _giu
    if os.environ.get("RR_NANG") or _giu:
        return True
    try:
        os.nice(10)
    except OSError:
        pass
    KHOA.parent.mkdir(parents=True, exist_ok=True)
    f, t0, bao = open(KHOA, "w"), time.time(), False
    while True:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            _giu = f
            os.environ["RR_NANG"] = "1"
            return True
        except BlockingIOError:
            if not bao:
                print("PROGRESS chờ việc giọng nói khác xong để máy không lag", flush=True)
                bao = True
            if cho and time.time() - t0 > cho:
                return False
            time.sleep(1)


def dang_dung() -> bool:
    if os.environ.get("RR_DANG_DUNG"):   # ép để thử: 1 = đang dùng, 0 = rời máy
        return os.environ["RR_DANG_DUNG"] == "1"
    try:
        r = subprocess.run(["/usr/sbin/ioreg", "-c", "IOHIDSystem", "-d", "4"], capture_output=True, text=True, timeout=3).stdout
        return int(re.search(r'"HIDIdleTime" = (\d+)', r)[1]) / 1e9 < ROI
    except Exception:  # noqa: BLE001
        return True   # không biết thì coi như anh đang dùng


def nhuong(vua_chay: float) -> None:
    """Gọi sau mỗi đợt GPU kéo dài vua_chay giây: anh đang dùng máy thì nghỉ bằng nửa thời gian vừa chạy."""
    if vua_chay > 0.2 and dang_dung():
        time.sleep(min(vua_chay * 0.5, 4))
