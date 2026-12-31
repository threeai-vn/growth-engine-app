"""Bàn live /app/live (20/12/2026), web/src/pages/live.jsx.

OBS mã hoá 1 lần → trạm trung chuyển MediaMTX trên máy (127.0.0.1) → đẩy thẳng sang YouTube + Facebook, không mã hoá lại.
- Trang xem hình lấy từ trạm (WebRTC) nên thấy đúng hình sẽ phát, kể cả khi chưa lên sóng.
- Mỗi nơi phát là 1 đích riêng: bật, tắt hay rớt 1 bên không đụng bên kia.
- Trạm và OBS là tiến trình tách riêng: đóng tab hay khởi động lại máy chủ vẫn phát tiếp.
- OBS chạy với hồ sơ và bộ cảnh riêng ("Growth Engine Live"), không sửa bản anh dùng để quay.
Khoá phát nằm ở data/live/ (chỉ tài khoản này đọc được, không vào git), không bao giờ trả ra trình duyệt.
"""
from __future__ import annotations

import base64
import configparser
import ctypes
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import live_mau
import live_show

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "live"
CFG, YML, PID, LOG = D / "config.json", D / "relay.yml", D / "relay.pid", D / "relay.log"
OBS = Path(os.environ.get("RR_OBS_DIR") or Path.home() / "Library/Application Support/obs-studio")
NAME, DIRNAME = "Growth Engine Live", "Growth_Engine_Live"
API = "http://127.0.0.1:9997/v3"
# Facebook: trần OBS công bố cho 1080p30 là 6000, 720p30 là 4000. 1 luồng dùng chung nên lấy theo bên thấp hơn.
QUALITY = {"1080": (1920, 1080, 6000), "720": (1280, 720, 4000)}
DESTS = {
    "youtube": {"name": "YouTube", "url": "rtmps://a.rtmps.youtube.com:443/live2"},
    "facebook": {"name": "Facebook", "url": "rtmps://rtmp-api.facebook.com:443/rtmp"},
}
_lock = threading.RLock()
_rate: dict = {}
_dog: threading.Thread | None = None
_net: dict = {"state": ""}


# ---------- sổ ----------
def _cfg() -> dict:
    try:
        c = json.loads(CFG.read_text())
    except FileNotFoundError:
        c = {}
    c.setdefault("keys", {}); c.setdefault("on", ["youtube", "facebook"]); c.setdefault("live", []); c.setdefault("since", 0)
    c.setdefault("quality", "1080"); c.setdefault("card", {"title": "Buổi live", "at": 0}); c.setdefault("api_pass", "")
    return c


def _write(f: Path, s: str) -> None:
    """Ghi qua file tạm, quyền 0600 ngay từ đầu (trong này có khoá phát)."""
    D.mkdir(parents=True, exist_ok=True)
    t = f.with_name(f.name + ".tmp")
    t.unlink(missing_ok=True)
    with os.fdopen(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as fh:
        fh.write(s)
    t.replace(f)


def _save(c: dict) -> None:
    _write(CFG, json.dumps(c, ensure_ascii=False, indent=1))


# ---------- trạm ----------
def _call(path: str, body=None, method: str | None = None):
    c = _cfg()
    r = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), method=method or ("GET" if body is None else "PATCH"))
    r.add_header("Authorization", "Basic " + base64.b64encode(f"gs:{c['api_pass']}".encode()).decode())
    with urllib.request.urlopen(r, timeout=3) as x:
        t = x.read()
    return json.loads(t) if t.strip() else {}


def _url(c: dict, k: str) -> str:
    """"urls" trong config.json: trỏ sang máy chủ giả khi thử, bình thường không có."""
    return (c.get("urls") or {}).get(k) or DESTS[k]["url"]


def _forward(c: dict) -> list:
    return [{"dest": f"{_url(c, k)}#{c['keys'][k]}"} for k in c["live"] if c["keys"].get(k)]


def _relay_up() -> bool:
    try:
        _call("/paths/list")
        return True
    except (OSError, ValueError):
        return False


def _yml(c: dict) -> str:
    ff = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
    org = ["http://127.0.0.1:8765", "http://localhost:8765", "http://127.0.0.1:5173"]
    # JSON là YAML hợp lệ, khỏi lo thoát ký tự. Hình xem thẳng từ "live". WebRTC không nhận AAC nên tiếng nghe thử đi đường "mon" (đổi sang Opus), chỉ chạy khi có người nghe.
    return json.dumps({
        "logLevel": "info", "logDestinations": ["stdout"],
        "authInternalUsers": [
            {"user": "gs", "pass": c["api_pass"], "ips": ["127.0.0.1"], "permissions": [{"action": "api"}]},
            {"user": "any", "pass": "", "ips": ["127.0.0.1"], "permissions": [{"action": "publish"}, {"action": "read"}]}],
        "api": True, "apiAddress": "127.0.0.1:9997", "apiAllowOrigins": [],
        "rtmp": True, "rtmpAddress": "127.0.0.1:1935",
        "rtsp": True, "rtspAddress": "127.0.0.1:8554", "rtspTransports": ["tcp"],
        "webrtc": True, "webrtcAddress": "127.0.0.1:8889", "webrtcLocalUDPAddress": "127.0.0.1:8189", "webrtcAllowOrigins": org,
        "webrtcIPsFromInterfaces": False, "webrtcAdditionalHosts": ["127.0.0.1"],
        "hls": False, "srt": False, "moq": False,
        "paths": {
            "live": {"forward": _forward(c)},
            "mon": {"runOnDemandRestart": True, "runOnDemandCloseAfter": "5s",
                    "runOnDemand": f"{ff} -nostdin -loglevel error -fflags nobuffer -i rtmp://127.0.0.1:1935/live -map 0:a:0 -c:a libopus -ar 48000 -ac 2 -b:a 96k -f rtsp -rtsp_transport tcp rtsp://127.0.0.1:8554/mon"}},
    }, indent=1)


def _relay_start() -> None:
    with _lock:
        if _relay_up():
            return
        exe = live_mau.tram_exe()
        if not exe:
            raise ValueError("Máy chưa có trạm trung chuyển. Bấm Cài ở trang Bàn live.")
        c = _cfg()
        if not c["api_pass"]:
            c["api_pass"] = secrets.token_hex(16); _save(c)
        _write(YML, _yml(c))
        log = open(LOG, "w")
        p = subprocess.Popen([exe, str(YML)], cwd=str(D), stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
        PID.write_text(str(p.pid))
        for _ in range(50):
            if _relay_up():
                return
            if p.poll() is not None:
                break
            time.sleep(.1)
        raise ValueError("Trạm trung chuyển không bật được: " + LOG.read_text()[-160:])


def _relay_stop() -> None:
    """Chỉ tắt đúng tiến trình mediamtx chạy bằng file cấu hình của bàn live (số pid có thể đã cấp cho chương trình khác)."""
    try:
        pid = int(PID.read_text())
        cmd = subprocess.run(["/bin/ps", "-ww", "-p", str(pid), "-o", "command="], capture_output=True, text=True, timeout=5).stdout
        if str(YML) in cmd:
            os.kill(pid, 15)
    except (OSError, ValueError):
        pass
    PID.unlink(missing_ok=True)


def _watch() -> None:
    """Đang phát mà trạm sập thì dựng lại; OBS tự nối lại, các đích lấy từ relay.yml."""
    while _cfg()["live"]:
        try:
            _relay_start()
        except (OSError, ValueError):
            pass
        time.sleep(3)


def _guard() -> None:
    global _dog
    with _lock:
        if _cfg()["live"] and not (_dog and _dog.is_alive()):
            _dog = threading.Thread(target=_watch, daemon=True); _dog.start()


# ---------- OBS ----------
def _obs_running() -> bool:
    return subprocess.run(["/usr/bin/pgrep", "-x", "OBS"], capture_output=True).returncode == 0


def displays() -> list:
    """[[uuid, tên, [x, y, rộng, cao]]]. Hỏi macOS chứ KHÔNG hỏi OBS: obs-websocket của OBS 33.0.3 sập khi liệt kê màn hình (đã gặp 20/12/2026)."""
    try:
        cg = ctypes.CDLL("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")
        cs = ctypes.CDLL("/System/Library/Frameworks/ColorSync.framework/ColorSync")
        cf = ctypes.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
        cs.CGDisplayCreateUUIDFromDisplayID.restype = ctypes.c_void_p
        cs.CGDisplayCreateUUIDFromDisplayID.argtypes = [ctypes.c_uint32]
        cf.CFUUIDCreateString.restype = ctypes.c_void_p
        cf.CFUUIDCreateString.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        cf.CFStringGetCString.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.c_long, ctypes.c_uint32]
        cf.CFRelease.argtypes = [ctypes.c_void_p]
        for f in ("CGDisplayPixelsWide", "CGDisplayPixelsHigh"):
            getattr(cg, f).restype = ctypes.c_size_t

        class R4(ctypes.Structure):
            _fields_ = [(x, ctypes.c_double) for x in "xywh"]
        cg.CGDisplayBounds.restype = R4
        ids, n, out = (ctypes.c_uint32 * 8)(), ctypes.c_uint32(), []
        cg.CGGetActiveDisplayList(8, ids, ctypes.byref(n))
        for i in range(n.value):
            u = cs.CGDisplayCreateUUIDFromDisplayID(ids[i])
            if not u:
                continue
            t, b = cf.CFUUIDCreateString(None, u), ctypes.create_string_buffer(64)
            cf.CFStringGetCString(t, b, 64, 0x08000100); cf.CFRelease(t); cf.CFRelease(u)
            out.append([b.value.decode(), f"Màn hình {i + 1}{' (chính)' if cg.CGDisplayIsMain(ids[i]) else ''} · {cg.CGDisplayPixelsWide(ids[i])}×{cg.CGDisplayPixelsHigh(ids[i])}", [getattr(cg.CGDisplayBounds(ids[i]), k) for k in "xywh"]])
        return out
    except (OSError, AttributeError):
        return []


def _ws() -> dict:
    try:
        return json.loads((OBS / "plugin_config/obs-websocket/config.json").read_text())
    except (OSError, ValueError):
        return {}


def _mic_mono(col: Path) -> None:
    """Gộp micro thành mono để người xem nghe đủ 2 tai. Bộ thu DJI ở chế độ Stereo gửi mỗi máy phát 1 kênh: đeo 1 mic là câm hẳn 1 tai (22/12/2026).
    obs-websocket không có lệnh Mono nên bật cờ trong file cảnh lúc OBS tắt; bỏ luôn ghép kênh tạm (chỉ nghe được 1 máy phát)."""
    try:
        d = json.loads(col.read_text())
        m = next(s for s in d["sources"] if s.get("name") == "Micro")
    except (OSError, ValueError, KeyError, StopIteration):
        return
    st = m.setdefault("settings", {})
    if m.get("flags", 0) & 2 and st.get("enable_downmix", True):
        return
    m["flags"] = m.get("flags", 0) | 2   # OBS_SOURCE_FLAG_FORCE_MONO
    st["enable_downmix"] = True
    tmp = col.with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=4))
    tmp.replace(col)


def _obs_prepare(c: dict) -> None:
    """Viết hồ sơ riêng + bật cổng điều khiển. Chỉ gọi khi OBS đang tắt, vì OBS ghi đè các file này lúc thoát."""
    # RecTracks=2: file ghi lấy rãnh 2, rãnh không có nhạc nền (obs.js dungNen), để cắt clip không giật nhạc (23/12/2026)
    w, h, kb = QUALITY[c["quality"]]
    for f in (OBS / ".sentinel").glob("run_*"):   # dấu "lần trước thoát không sạch": để lại là OBS hiện hộp thoại chặn, bàn không nối được
        f.unlink(missing_ok=True)
    p = OBS / "basic/profiles" / DIRNAME
    p.mkdir(parents=True, exist_ok=True)
    (p / "basic.ini").write_text(f"""[General]
Name={NAME}

[Output]
Mode=Advanced
FilenameFormatting=%CCYY-%MM-%DD %hh-%mm-%ss
Reconnect=true
RetryDelay=1
MaxRetries=100

[AdvOut]
ApplyServiceSettings=false
Encoder=com.apple.videotoolbox.videoencoder.ave.avc
AudioEncoder=CoreAudio_AAC
TrackIndex=1
Track1Bitrate=128
RecType=Standard
RecEncoder=none
RecFilePath={PRJ.XUAT}
RecFormat2=hybrid_mov
Track2Bitrate=160
RecTracks=2

[Video]
BaseCX=1920
BaseCY=1080
OutputCX={w}
OutputCY={h}
FPSType=0
FPSCommon=30
ScaleType=lanczos
ColorFormat=NV12
ColorSpace=709
ColorRange=Partial

[Audio]
SampleRate=48000
ChannelSetup=Stereo
""")
    # không B-frame: WebRTC ở màn xem không nhận; 2 giây 1 khung chính theo yêu cầu của cả 2 nền tảng
    (p / "streamEncoder.json").write_text(json.dumps({"rate_control": "CBR", "bitrate": kb, "keyint_sec": 2, "profile": "high", "bframes": False}))
    col = OBS / "basic/scenes" / (DIRNAME + ".json")
    # Có sẵn file thì OBS mở thẳng vào đây, không chạm bộ cảnh quay. File mồi phải chứa 1 nguồn Browser (cảnh Chờ):
    # nguồn Browser đầu tiên mà tạo qua websocket thì trình duyệt trong OBS không khởi động, mọi thẻ đen.
    if not col.exists():
        col.parent.mkdir(parents=True, exist_ok=True)
        col.write_text((ROOT / "resources/live/canh-dau.json").read_text())
    else:
        _mic_mono(col)
    (p / "service.json").write_text(json.dumps({"type": "rtmp_custom", "settings": {"server": "rtmp://127.0.0.1:1935", "key": "live", "use_auth": False}}))
    if not (OBS / "user.ini").exists():   # OBS chưa mở lần nào: bỏ trình hướng dẫn cài đặt, nó che mất bàn
        (OBS / "user.ini").write_text("[General]\nFirstRun=true\n")
    f = OBS / "plugin_config/obs-websocket/config.json"
    d = _ws()
    if not d.get("server_enabled") or not d.get("server_password"):
        d.update(server_enabled=True, auth_required=True, first_load=False, alerts_enabled=False)
        d.setdefault("server_port", 4455)
        d["server_password"] = d.get("server_password") or secrets.token_urlsafe(16)
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(d, indent=4))


BASIC = ("Profile", "ProfileDir", "SceneCollection", "SceneCollectionFile")


def _obs_now() -> dict:
    """Hồ sơ + bộ cảnh OBS đang nhớ trong user.ini."""
    u = configparser.ConfigParser(strict=False, interpolation=None); u.optionxform = str
    try:
        u.read_string((OBS / "user.ini").read_text("utf-8-sig"))
        return {k: u["Basic"][k] for k in BASIC if k in u["Basic"]}
    except (OSError, KeyError, configparser.Error):
        return {}


def _obs_moi() -> bool:
    """OBS chưa hỏi quyền lần nào: lần mở này nó hiện bảng xin quyền màn hình, máy quay, micro, phải mở ra trước mặt."""
    try:
        return not re.search(r"(?m)^MacOSPermissionsDialogLastShown=[1-9]", (OBS / "global.ini").read_text("utf-8-sig"))
    except OSError:
        return True


def _obs_back(b: dict) -> None:
    """Trả OBS về hồ sơ + bộ cảnh quay của anh. Sửa user.ini SAU khi OBS tắt, không đổi qua websocket:
    nạp bộ cảnh cũ dưới khung 1080p là OBS co cả bố cục lại rồi lưu đè (đã gặp 20/12/2026, khung quay là 1440p)."""
    f = OBS / "user.ini"
    t = f.read_text("utf-8-sig")
    for k in BASIC:
        if k in b:
            t = re.sub(rf"(?m)^{k}=.*$", lambda _m, k=k: f"{k}={b[k]}", t, count=1)
    f.write_text(t)


def ws_auth(b: dict) -> dict:
    """Trình duyệt đưa câu đố của obs-websocket, máy chủ giải; mật khẩu không rời máy chủ."""
    pw = str(_ws().get("server_password") or "")
    x = base64.b64encode(hashlib.sha256((pw + str(b.get("salt") or "")).encode()).digest()).decode()
    return {"auth": base64.b64encode(hashlib.sha256((x + str(b.get("challenge") or "")).encode()).digest()).decode()}


# ---------- việc của trang ----------
def open_desk(b: dict) -> dict:
    with _lock:
        c = _cfg()
        if not live_mau.OBS.exists():
            raise ValueError("Máy chưa có OBS. Bấm Cài ở trang Bàn live.")
        run = _obs_running()
        if not run:
            if b.get("quality") in QUALITY:
                c["quality"] = b["quality"]
            now = _obs_now()
            if now.get("Profile") and NAME not in (now["Profile"], now.get("SceneCollection")):
                c["obs_before"] = now
            _obs_prepare(c)
            _save(c)
        elif not _ws().get("server_enabled"):
            raise ValueError("OBS đang mở nhưng chưa bật cổng điều khiển. Bạn tắt OBS rồi bấm Mở bàn lại, máy tự bật.")
        _relay_start()
        if live_show.live_nhac.can():   # có bài mới trong thư mục Nhạc: gộp lại đài (vài giây). Lỗi nhạc không được chặn việc mở bàn
            try:
                subprocess.run([str(ROOT / ".venv/bin/python"), str(ROOT / "tools/live_nhac.py")], capture_output=True, timeout=180)
            except (OSError, subprocess.SubprocessError):
                pass
        if not run:
            subprocess.run(["open", *([] if _obs_moi() else ["-g", "-j"]), "-a", "OBS", "--args", "--profile", NAME, "--collection", NAME, "--disable-updater", "--disable-missing-files-check"], check=True, timeout=15)
            c = _cfg(); c["obs_mine"] = True; _save(c)   # đọc lại: _relay_start vừa ghi mật khẩu trạm vào sổ
        threading.Thread(target=_phim_bat, daemon=True).start()
        return status()


def close_desk(_b: dict) -> dict:
    with _lock:
        if _cfg()["live"]:
            raise ValueError("Đang phát. Bạn dừng phát trước rồi mới đóng bàn.")
        _relay_stop()
        c = _cfg()
        if c.get("obs_mine"):   # OBS do bàn này mở thì tắt luôn (SIGINT = thoát êm, có lưu cảnh); OBS anh tự mở thì để yên
            subprocess.run(["/usr/bin/pkill", "-INT", "-x", "OBS"], timeout=5)
            for _ in range(100):
                if not _obs_running():
                    break
                time.sleep(.1)
            else:   # còn luồng đang chạy thì OBS hỏi lại chứ không tắt. Giữ dấu obs_mine để lần đóng sau vẫn trả bộ cảnh cũ
                raise ValueError("OBS chưa chịu tắt, có thể đang hỏi gì đó. Bạn mở OBS xem rồi bấm Đóng bàn lại.")
            c.pop("obs_mine")
            if c.get("obs_before"):
                _obs_back(c["obs_before"])
            _save(c)
        return {"ok": True}


def show_obs(b: dict) -> dict:
    """Hiện cửa sổ OBS để chỉnh bố cục, hoặc giấu đi (hide). Giấu bằng AppKit nên không cần xin quyền điều khiển máy."""
    if b.get("hide"):
        js = "ObjC.import('AppKit'); const a = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.obsproject.obs-studio'); for (let i = 0; i < a.count; i++) a.objectAtIndex(i).hide"
        subprocess.run(["/usr/bin/osascript", "-l", "JavaScript", "-e", js], capture_output=True, timeout=10)
        return {"ok": True}
    subprocess.run(["open", "-a", "OBS"], check=True, timeout=10)
    return {"ok": True}


def set_keys(b: dict) -> dict:
    with _lock:
        c, k = _cfg(), str(b.get("id") or "")
        if k not in DESTS:
            raise ValueError("Không có nơi phát này")
        if k in c["live"]:
            raise ValueError("Đang phát sang nơi này, dừng rồi mới đổi khoá")
        if "key" in b:
            v = str(b["key"] or "").strip()
            if v and not re.fullmatch(r"[\w?&=%.:+~-]{8,400}", v):   # chặn dán nhầm đường dẫn hay cả đoạn chữ
                raise ValueError("Khoá phát có ký tự lạ. Chỉ dán phần Stream key, không dán đường dẫn máy chủ.")
            c["keys"][k] = v
        if "on" in b:
            c["on"] = [x for x in DESTS if (x in c["on"] and x != k) or (x == k and b["on"])]
        _save(c)
        return status()


def _apply(c: dict) -> None:
    _save(c)
    _write(YML, _yml(c))   # trạm tự đọc lại file này; gọi API thêm để chắc và biết lỗi ngay
    _call("/config/paths/patch/live", {"forward": _forward(c)})


def go(b: dict) -> dict:
    """Lên sóng: ids = các nơi phát. Gọi lại lúc đang phát để thêm / bớt 1 nơi."""
    with _lock:
        c = _cfg()
        ids = [k for k in DESTS if k in (b.get("ids") or [])]
        if not ids:
            raise ValueError("Chưa chọn nơi phát nào")
        miss = [DESTS[k]["name"] for k in ids if not c["keys"].get(k)]
        if miss:
            raise ValueError("Chưa có khoá phát của " + " và ".join(miss))
        if not _path_ready():
            raise ValueError("OBS chưa gửi hình vào bàn, chưa phát được")
        moi = not c["live"]
        if moi:
            c["since"] = time.time()
        old, c["live"] = c["live"], ids
        try:
            _apply(c)
        except (OSError, ValueError):
            c["live"] = old; _save(c); _write(YML, _yml(c))
            raise ValueError("Trạm trung chuyển không nhận lệnh, chưa phát")
        if moi:
            live_show.began()
    _guard()
    return status()


def stop(_b: dict) -> dict:
    with _lock:
        c = _cfg(); cu = (c["since"], c["card"]["title"], [DESTS[k]["name"] for k in c["live"]]); c["live"], c["since"] = [], 0
        try:
            _apply(c)
        except (OSError, ValueError):
            _relay_stop()   # không ra lệnh được thì tắt hẳn trạm: đã bấm dừng là phải ngừng phát
        if cu[2]:
            live_show.ended(*cu)
    return status()


def card(b: dict) -> dict:
    with _lock:
        c = _cfg(); at = int(b.get("at") or 0)
        c["card"] = {"title": " ".join(str(b.get("title") or "").split())[:70], "at": at if 0 < at < 4e9 else 0}   # at = lúc bắt đầu (giây epoch), 0 = chưa đặt giờ
        _save(c)
        return c["card"]


def _path_ready() -> dict | None:
    try:
        p = _call("/paths/get/live")
        return p if p.get("ready") else None
    except (OSError, ValueError):
        return None


def _mbps(k: str, n: int) -> float:
    t = time.time(); t0, n0, r = _rate.get(k, (t, n, 0.0))
    if n < n0:
        t0, n0, r = t, n, 0.0
    if t - t0 >= .9:
        r = (n - n0) * 8 / (t - t0) / 1e6; t0, n0 = t, n
    _rate[k] = (t0, n0, r)
    return round(r, 2)


def status() -> dict:
    c = _cfg(); _guard()
    up, p, fw = _relay_up(), None, []
    if up:
        p = _path_ready()
        try:
            fw = _call("/paths/forward-dests/list?path=live").get("items", []) if c["live"] else []
        except (OSError, ValueError):
            pass
    ds = []
    for k, d in DESTS.items():
        key = c["keys"].get(k) or ""
        f = next((x for x in fw if x["conf"]["dest"].startswith(_url(c, k) + "#")), None)
        err = (f or {}).get("lastError") or ""
        ds.append({"id": k, "name": d["name"], "key": "…" + key[-4:] if key else "", "on": k in c["on"], "live": k in c["live"],
                   "state": (f or {}).get("state", "") if k in c["live"] else "", "error": err.replace(key, "***")[:200] if key else "",
                   "mbps": _mbps(k, f["outboundBytes"]) if f else 0})
    v = next((t["codecProps"] for t in (p or {}).get("tracks2", []) if t["codec"] == "H264"), {})
    return {"relay": up, "obs": _obs_running(), "ws_port": _ws().get("server_port") or 4455, "ready": bool(p), "w": v.get("width"), "h": v.get("height"),
            "mbps": _mbps("in", p["inboundBytes"]) if p else 0, "dests": ds, "live": bool(c["live"]), "since": c["since"], "now": time.time(),
            "moi": _obs_moi(), "mat": str(ROOT / "resources/live/mat"), "quality": c["quality"], "need": QUALITY[c["quality"]][2] / 1000 + .13, "card": c["card"], "name": NAME, "phim": _phim_chay() if _obs_running() else False,
            **live_show.status(), "net": _net, "free_gb": round(shutil.disk_usage(Path.home()).free / 1e9, 1)}


def screens(_b: dict) -> dict:
    return {"list": displays()}


def net_test(_b: dict) -> dict:
    """Đo tốc độ tải LÊN bằng networkQuality có sẵn của macOS. Không đo lúc đang phát vì giành đường truyền."""
    if _cfg()["live"]:
        raise ValueError("Đang phát thì không đo mạng, sẽ làm giật hình")
    if _net.get("state") == "run":
        return _net

    def run():
        try:
            r = subprocess.run(["/usr/bin/networkQuality", "-d", "-c", "-M", "25"], capture_output=True, text=True, timeout=60)
            up = round(json.loads(r.stdout)["ul_throughput"] / 1e6, 1)
            _net.clear(); _net.update(state="done", up=up, t=time.time())
        except (OSError, ValueError, KeyError, subprocess.SubprocessError):
            _net.clear(); _net.update(state="err")
    _net.clear(); _net.update(state="run")
    threading.Thread(target=run, daemon=True).start()
    return _net


def card_html() -> bytes:
    """Thẻ Chờ / Nghỉ / Kết cho nguồn Browser của OBS: /api/live_card?c=cho|nghi|ket|thanh"""
    qr = (ROOT / "web/src/lib/qr.js").read_text().replace("export default qrcode;", "")   # mã QR vẽ tại chỗ từ link của dự án
    mas = {f.stem: "data:image/svg+xml;base64," + base64.b64encode(f.read_bytes()).decode() for f in sorted((ROOT / "resources/live/mascot").glob("*.svg"))}
    return (ROOT / "tools/live_card.html").read_text().replace("/*@QR@*/", qr).replace('"@MASCOT@"', json.dumps(mas)).encode()


# ---------- phím tắt chạy ở mọi ứng dụng (22/12/2026) ----------
PHIM, PHIM_SRC = D / "live_phim", ROOT / "tools/live_phim.swift"


def _phim_chay() -> bool:
    return subprocess.run(["/usr/bin/pgrep", "-f", str(PHIM)], capture_output=True, timeout=5).returncode == 0


def _phim_bat() -> None:
    """Dịch (1 lần, khi mã đổi) rồi chạy tools/live_phim.swift. Máy thiếu bộ dịch Swift thì thôi, phím trong trang vẫn dùng được. OBS tắt là nó tự thoát."""
    try:
        if _phim_chay():
            return
        if not PHIM.exists() or PHIM.stat().st_mtime < PHIM_SRC.stat().st_mtime:
            if subprocess.run(["/usr/bin/xcode-select", "-p"], capture_output=True, timeout=5).returncode:   # chưa có bộ công cụ Apple: gọi swiftc là macOS bật hộp thoại cài
                return
            t = PHIM.with_suffix(".moi")
            r = subprocess.run(["/usr/bin/swiftc", "-O", "-swift-version", "5", str(PHIM_SRC), "-o", str(t)], capture_output=True, text=True, timeout=120)
            if r.returncode:
                print("live_phim:", r.stderr[-400:], flush=True); return
            t.replace(PHIM)
        with open(D / "phim.log", "w") as log:
            subprocess.Popen([str(PHIM)], cwd=str(D), stdout=log, stderr=log, stdin=subprocess.DEVNULL, start_new_session=True)
    except (OSError, subprocess.SubprocessError) as e:
        print("live_phim:", e, flush=True)


ACTIONS = {"live_open": open_desk, "live_close": close_desk, "live_key": set_keys, "live_go": go, "live_stop": stop, "live_card": card, "live_net": net_test, "live_auth": ws_auth, "live_phim": lambda _b: (_phim_bat(), {"ok": _phim_chay()})[1], "live_screens": screens, "live_obs": show_obs, **live_show.ACTIONS}
