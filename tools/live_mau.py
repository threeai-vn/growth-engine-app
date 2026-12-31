"""Cài phần Bàn live cần (21/12/2026), gọi từ tools/caidat.py (bộ "live"), trang /app/live bấm 1 nút.

    obs    tải OBS đúng bản đã thử, soát mã + chữ ký nhà làm, chép vào Applications. Có OBS rồi thì KHÔNG đè, chỉ xem đủ mới chưa
    tram   MediaMTX vào ~/.local/bin, rồi đẩy thử 2 giây hình đi qua (cổng riêng, không đụng buổi đang live)
    mau    mẫu buổi live: thẻ, linh vật, phông, gộp nhạc chờ thành đài
--thu: chỉ in lệnh, không làm gì. RR_OBS_APP / RR_BIN: đổi chỗ cài khi thử."""
from __future__ import annotations

import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OBS = Path(os.environ.get("RR_OBS_APP") or "/Applications/OBS.app")
BIN = Path(os.environ.get("RR_BIN") or Path.home() / ".local/bin")
TAI = ROOT / "data/cai-dat/tai"
MIN = (32, 0)   # ghi hình dạng Hybrid MOV (tools/live.py) cần từ bản này
O = {"ban": "33.0.3", "url": "https://cdn-fastly.obsproject.com/downloads/obs-studio-33.0.3-macos-apple.dmg",
     "sha": "92212873b6f84c54285203cac3f846590ac00dfad76b312cf266100ff5edf0c8", "doi": "2MMRE5MTB8"}
M = {"ban": "1.22.1", "url": "https://github.com/bluenviron/mediamtx/releases/download/v1.22.1/mediamtx_v1.22.1_darwin_arm64.tar.gz",
     "sha": "eb73011e3fc8ad2e709bf962e7101417cfcf700d465125d55686bbe6a50e85ce"}
THU = "--thu" in sys.argv
noi = lambda x: print(x, flush=True)


def tram_exe() -> str | None:
    return next((str(p) for p in (BIN / "mediamtx", Path("/opt/homebrew/bin/mediamtx"), Path("/usr/local/bin/mediamtx")) if os.access(p, os.X_OK)), None) or shutil.which("mediamtx")


def obs_ban() -> tuple | None:
    """Số bản OBS trên máy, None = chưa có."""
    try:
        return tuple(int(x) for x in plistlib.loads((OBS / "Contents/Info.plist").read_bytes())["CFBundleShortVersionString"].split("-")[0].split(".")[:2])
    except (OSError, ValueError, KeyError):
        return None


def live_nhac_co() -> bool:
    import live_nhac
    return bool(live_nhac.doc())


def lenh(c: list, **k) -> None:
    noi("$ " + " ".join(str(x).replace(str(ROOT) + "/", "").replace(str(Path.home()), "~") for x in c))
    if THU:
        time.sleep(.6); return
    if subprocess.run(c, stdin=subprocess.DEVNULL, **k).returncode:
        raise SystemExit("✗ Lệnh này không chạy được")


def tai(x: dict) -> Path:
    f = TAI / x["url"].rsplit("/", 1)[1]
    TAI.mkdir(parents=True, exist_ok=True)
    def dung() -> bool:
        with f.open("rb") as h:
            return hashlib.file_digest(h, "sha256").hexdigest() == x["sha"]
    if THU or not (f.exists() and dung()):   # lần trước tải đủ rồi mới lỗi thì khỏi tải lại; tải dở thì curl tải tiếp
        lenh(["curl", "-fL", "--retry", "3", "-C", "-", "--progress-bar", "-o", f, x["url"]])
        if not THU and not dung():
            f.unlink(); raise SystemExit("✗ File tải về không đúng mã, đã bỏ")
    noi("✓ Đúng mã của nhà làm")
    return f


def obs() -> None:
    b = None if THU else obs_ban()
    if not b:
        if OBS.exists() and not THU:
            raise SystemExit("✗ Có OBS trong Applications nhưng không đọc được. Bạn xoá OBS rồi chạy lại.")
        f, g = tai(O), TAI / "obs"
        g.mkdir(exist_ok=True)
        lenh(["hdiutil", "attach", "-nobrowse", "-readonly", "-quiet", "-mountpoint", g, f])
        tam = OBS.with_name(".OBS-dang-chep.app")   # chép xong mới đổi tên: đứt giữa chừng không để lại OBS hỏng
        try:
            if not THU:
                shutil.rmtree(tam, ignore_errors=True)
            lenh(["ditto", g / "OBS.app", tam])
            if not THU:
                r = subprocess.run(["codesign", "--verify", "--strict", f'-R=anchor apple generic and certificate leaf[subject.OU] = "{O["doi"]}"', str(tam)], capture_output=True, text=True)
                if r.returncode:
                    raise SystemExit("✗ Chữ ký của OBS không đúng nhà làm, không cài")
                tam.rename(OBS)
        finally:
            if not THU:
                shutil.rmtree(tam, ignore_errors=True)
                subprocess.run(["hdiutil", "detach", "-quiet", str(g)]); f.unlink(missing_ok=True)
        noi("✓ Đã vào Applications")
        b = obs_ban() or (33, 0)
    if b < MIN:
        raise SystemExit(f"✗ OBS trên máy là bản {b[0]}.{b[1]}, cần từ {MIN[0]}. Mở OBS → Kiểm tra cập nhật, rồi chạy lại.")
    noi(f"✓ OBS {b[0]}.{b[1]}")


def tram() -> None:
    e = None if THU else tram_exe()
    if not e:
        f = tai(M); BIN.mkdir(parents=True, exist_ok=True)
        lenh(["tar", "-xzf", f, "-C", BIN, "mediamtx"])
        e = str(BIN / "mediamtx")
        if not THU:
            f.unlink(missing_ok=True)
    noi("Đẩy thử 2 giây hình qua trạm…")
    if THU:
        time.sleep(.8); return noi("✓ Hình đi qua được")
    TAI.mkdir(parents=True, exist_ok=True)
    y, ra = TAI / "thu.yml", TAI / "thu.flv"; ra.unlink(missing_ok=True)
    y.write_text(json.dumps({"rtmp": True, "rtmpAddress": "127.0.0.1:19351", "rtsp": False, "webrtc": False, "hls": False, "srt": False, "moq": False, "api": False, "paths": {"thu": {}}}))
    ps = [subprocess.Popen([e, str(y)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
    try:
        time.sleep(1)
        ps.append(subprocess.Popen(["ffmpeg", "-v", "error", "-re", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30", "-t", "12", "-c:v", "h264_videotoolbox", "-g", "30", "-f", "flv", "rtmp://127.0.0.1:19351/thu"],
                                   stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        time.sleep(2)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "rtmp://127.0.0.1:19351/thu", "-t", "2", "-c", "copy", str(ra)], stdin=subprocess.DEVNULL, timeout=20)
    except subprocess.TimeoutExpired:
        pass
    finally:
        for p in ps:
            p.terminate()
        for p in ps:
            p.wait(timeout=10)
    ok = ra.exists() and ra.stat().st_size > 10000
    ra.unlink(missing_ok=True); y.unlink(missing_ok=True)
    if not ok:
        raise SystemExit("✗ Hình không đi qua được trạm")
    noi("✓ Hình đi qua được")


def mau() -> None:
    R = ROOT / "resources/live"
    for ten, f in [("Bộ cảnh OBS", R / "canh-dau.json"), ("Thẻ Chờ, Nghỉ, Kết", ROOT / "tools/live_card.html"),
                   ("Linh vật nhảy theo nhạc", R / "mascot/openclaw.svg"), ("Phông Lexend", ROOT / "web/src/assets/Lexend.woff2")]:
        if not f.is_file():
            raise SystemExit(f"✗ Thiếu {ten}: {f.relative_to(ROOT)}")
        noi("✓ " + ten)
        if THU:
            time.sleep(.25)
    if THU:
        return noi("✓ Nhạc chờ: Piano sáng, Lofi bàn làm việc, Piano đêm")
    import live_nhac
    x = live_nhac.dung() if live_nhac.can() else live_nhac.doc()
    if not x:
        raise SystemExit("✗ Không có bài nhạc nào")
    noi("✓ Nhạc chờ: " + ", ".join(t["t"] for t in x["tracks"]))


if __name__ == "__main__":
    {"obs": obs, "tram": tram, "mau": mau}[sys.argv[1]]()
