"""Cài Growth Engine bằng 1 nút (21/12/2026). Trang /app/batdau bấm 1 lần là chạy hết: kiểm nền tảng → Claude Code + tự mở
đăng nhập → từng gói công nghệ (cài, tải model, CHẠY THỬ THẬT). Có rồi thì không cài lại, chỉ chạy thử.

Bộ chạy là tiến trình tách riêng (khởi động lại máy chủ không đứt), ghi data/cai-dat/<chế độ>.json + .log cho trang vẽ terminal.
    .venv/bin/python tools/caidat.py chay [--thu] [--goi vi,whisper] [--cong 8765]
--bo live: phần riêng của Bàn live (OBS, trạm, mẫu buổi live), cài ở /app/live khi cần, không nằm trong Bắt đầu.
--bo kenh: chỉ cổng kết nối kênh (Composio), cho nút Đăng nhập ở trang Bắt đầu và /connect. Trong bộ chinh nó chạy song song
với các gói khác: chờ người dùng đăng nhập mà máy vẫn tải model.
--thu: xem như máy mới, chỉ in lệnh sẽ chạy, không cài gì.
Thêm công nghệ mới = thêm 1 mục vào GOI. "Xong" chỉ ghi khi lệnh thử ra được file thật."""
from __future__ import annotations

import argparse
import json
import os
import pty
import re
import select
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import live_mau

ROOT = Path(__file__).resolve().parent.parent
D = ROOT / "data" / "cai-dat"
THU = D / "thu"
HUB = Path(os.environ.get("HF_HUB_CACHE") or Path(os.environ.get("HF_HOME") or Path.home() / ".cache/huggingface") / "hub")
BIN = Path.home() / ".local/bin"
GB = 1024 ** 3
CHUA = 5   # GB luôn chừa lại trên ổ
os.environ["PATH"] = ":".join(dict.fromkeys([str(BIN), "/opt/homebrew/bin", "/usr/local/bin", *os.environ.get("PATH", "/usr/bin:/bin").split(":")]))

NEN = [("uv", "uv"), ("Node.js", "node"), ("npm", "npm"), ("FFmpeg", "ffmpeg"), ("ffprobe", "ffprobe")]
# khoá đúng bản model máy anh đang chạy tốt: bản mới của họ có thể đổi giọng. Đổi bản thì nghe thử lại rồi mới sửa ở đây
BAN = {"mlx-community/whisper-large-v3-turbo": "a4aaeec0636e6fef84abdcbe3544cb2bf7e9f6fb", "k2-fsa/OmniVoice": "c5fdb5ccb189668d56333f77ba2629f4cd7535f4",
       "eustlb/higgs-audio-v2-tokenizer": "0e3a9177c2991016b8e5e17d23aa474ee665bef2", "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit": "41d3337e8b7f2843a75841595fc14e4b9a7a4b96",
       "mflux-community/z-image-turbo-mflux-q4": "f427e257d8e6ffa03edd4d9ac554a05809da456c"}
hf = lambda repo: ["uvx", "--from", "huggingface_hub", "hf", "download", repo, "--revision", BAN[repo]]
venv = lambda d, f: [["uv", "venv", "--allow-existing", "--python", "3.12", d], ["uv", "pip", "install", "--python", f"{d}/bin/python", "-r", f"resources/goi/{f}.txt"]]

# Cổng nối Facebook, YouTube…: có rồi thì chỉ hỏi "đã đăng nhập chưa", không đăng nhập lại. Bản cài khoá đúng bản máy anh đang chạy.
NOI = {"id": "noi", "ten": "Cổng kết nối kênh", "lam": "Để đăng bài và đọc số từ Facebook, YouTube, Instagram", "cn": "Composio", "gb": 0.1, "co": BIN / "composio", "model": [], "cai": [], "thu": [], "ra": ""}
CAI_NOI = "curl -fsSL https://composio.dev/install | COMPOSIO_INSTALL_SHELL=none sh -s -- --no-plugins 0.6.1"

# gb = tổng tải về + bung ra; model = kho Hugging Face phải có đủ; cai = lệnh cài; thu = lệnh thử, ra = file lệnh thử phải tạo được
GOI = [
    NOI,
    {"id": "whisper", "ten": "Nghe và chép lời", "lam": "Phụ đề, cắt lời thừa trong video nói", "cn": "Whisper large-v3-turbo", "gb": 2.6,
     "co": BIN / "mlx_whisper", "model": ["mlx-community/whisper-large-v3-turbo"],
     "cai": [["uv", "tool", "install", "mlx-whisper==0.4.3"]],
     "thu": [["/usr/bin/say", "-v", "Samantha", "-o", "{T}/noi.aiff", "Growth Engine is ready to work"],
             ["mlx_whisper", "{T}/noi.aiff", "--model", "mlx-community/whisper-large-v3-turbo", "--language", "en", "--output-format", "txt", "--output-dir", "{T}"]], "ra": "noi.txt"},
    {"id": "vi", "ten": "Giọng đọc tiếng Việt", "lam": "Lồng tiếng reel, nhân bản giọng của bạn", "cn": "OmniVoice", "gb": 4.3,
     "co": ROOT / ".venv-vi/bin/python", "model": ["k2-fsa/OmniVoice", "eustlb/higgs-audio-v2-tokenizer"],
     "cai": venv(".venv-vi", "vi"),
     "thu": [[".venv-vi/bin/python", "tools/vi_tts.py", "{T}/vi.json", "--voice", "female, young adult", "--lang", "vi"]], "ra": "vi.wav"},
    {"id": "en", "ten": "Giọng đọc tiếng Anh, tiếng Trung", "lam": "Video dạy ngoại ngữ, kênh quốc tế", "cn": "Qwen3-TTS", "gb": 3.3,
     "co": ROOT / ".venv-tts/bin/python", "model": ["mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit"],
     "cai": venv(".venv-tts", "tts"),
     "thu": [[".venv-tts/bin/python", "tools/voice_tts.py", ".", "--say", "Your studio is ready. Let's make something today.", "--lang", "english", "--out", "{T}/en.wav"]], "ra": "en.wav"},
    {"id": "remotion", "ten": "Dựng video bằng code", "lam": "Chữ chuyển động, minh hoạ, xuất MP4", "cn": "Remotion", "gb": 1.0,
     "co": ROOT / "remotion/node_modules/.bin/remotion", "model": [],
     "cai": [["npm", "ci", "--prefix", "remotion", "--no-audit", "--no-fund"]],
     "o": "remotion",
     "thu": [["node_modules/.bin/remotion", "render", "src/thu/index.tsx", "Thu", "{T}/video.mp4", "--public-dir", "{T}/trong", "--log", "info"]], "ra": "video.mp4"},
    {"id": "anh", "ten": "Vẽ ảnh nền bằng AI", "lam": "Cảnh nền cho podcast", "cn": "Z-Image Turbo", "gb": 6.6, "ram": 16,
     "co": BIN / "mflux-generate-z-image-turbo", "model": ["mflux-community/z-image-turbo-mflux-q4"],
     "cai": [["uv", "tool", "install", "mflux==0.24.0"]],
     "thu": [["mflux-generate-z-image-turbo", "--model", "mflux-community/z-image-turbo-mflux-q4", "--prompt",
              "A cozy small Vietnamese coffee shop at sunrise, warm light, bold clean illustration, no text", "--width", "768", "--height", "432", "--steps", "6", "--seed", "7", "--output", "{T}/anh.png"]], "ra": "anh.png"},
]

_mau = lambda v: [[".venv/bin/python", "tools/live_mau.py", v]]
LIVE = [   # việc tải nằm trong tools/live_mau.py: có rồi thì chỉ chạy thử
    {"id": "obs", "ten": "OBS Studio", "lam": "Lấy hình máy quay, micro, màn hình", "cn": "OBS 33", "gb": 0.7, "co": live_mau.obs_ban, "model": [], "cai": [], "thu": _mau("obs"), "ra": ""},
    {"id": "tram", "ten": "Trạm phát", "lam": "Phát YouTube và Facebook cùng lúc", "cn": "MediaMTX", "gb": 0.1, "co": live_mau.tram_exe, "model": [], "cai": [], "thu": _mau("tram"), "ra": ""},
    {"id": "mau", "ten": "Mẫu buổi live", "lam": "6 cảnh, thẻ chờ, nhạc", "cn": "đi kèm app", "gb": 0, "co": lambda: live_mau.live_nhac_co(), "model": [], "cai": [], "thu": _mau("mau"), "ra": ""},
]
# 2 cổng khác để người dùng chọn: MCP chính thức, đăng nhập bằng Claude Code (claude mcp login), rồi giao việc qua chat
MCP = {"metricool": ("Metricool", "https://ai.metricool.com/mcp"), "buffer": ("Buffer", "https://mcp.buffer.com/mcp")}
BO = {"chinh": GOI, "live": LIVE, "kenh": [NOI], **{i: [{**NOI, "id": i, "ten": t, "cn": "MCP", "gb": 0, "mcp": u}] for i, (t, u) in MCP.items()}}
_MCP: dict = {}


def _claude() -> str:
    return shutil.which("claude") or str(BIN / "claude")


def mcp_co(i: str) -> bool:
    """Claude Code đã đăng nhập cổng này chưa."""
    r = subprocess.run([_claude(), "mcp", "get", i], capture_output=True, text=True, timeout=40, stdin=subprocess.DEVNULL, cwd=ROOT)
    return MCP[i][1] in r.stdout and bool(re.search(r"Status:.*(?<!Not )\bConnected", r.stdout))


def cong(fresh: bool = False) -> dict:
    """{metricool: đã nối, buffer: đã nối}. Chỉ hỏi mạng khi cổng đó đã khai trong Claude Code; nhớ 60 giây."""
    try:
        co = json.loads((Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home()) / ".claude.json").read_text()).get("mcpServers") or {}
    except (OSError, ValueError):
        co = {}
    for i in MCP:
        if i not in co:
            _MCP[i] = (0, False)
        elif fresh or time.time() - _MCP.get(i, (0,))[0] > 60:
            try:
                _MCP[i] = (time.time(), mcp_co(i))
            except (OSError, subprocess.SubprocessError):
                _MCP.setdefault(i, (0, False))
    return {i: _MCP[i][1] for i in MCP}


def co_model(repo: str) -> bool:
    """Có file nặng thật (theo lối tắt tới nơi) và không còn file tải dở."""
    m = HUB / ("models--" + repo.replace("/", "--"))
    if any(m.glob("blobs/*.incomplete")):
        return False
    return any(f.is_file() and f.stat().st_size > 50e6 for f in m.glob("snapshots/*/**/*.safetensors"))


def da_co(g: dict) -> bool:
    return bool(g["co"]() if callable(g["co"]) else Path(g["co"]).exists()) and all(co_model(r) for r in g["model"])


def co(i: str) -> bool:
    return next(da_co(g) for g in GOI if g["id"] == i)


def _f(thu: bool, ext: str, bo: str = "chinh") -> Path:
    return D / (("" if bo == "chinh" else bo + "-") + ("xem-thu" if thu else "that") + ext)


def _doc(thu: bool, bo: str = "chinh") -> dict:
    try:
        return json.loads(_f(thu, ".json", bo).read_text())
    except Exception:  # noqa: BLE001
        return {}


def _song(s: dict) -> bool:
    try:
        os.kill(int(s["pid"]), 0)
        r = subprocess.run(["ps", "-o", "command=", "-p", str(s["pid"])], capture_output=True, text=True)
        return "caidat.py" in r.stdout
    except Exception:  # noqa: BLE001
        return False


def _log(thu: bool, bo: str = "chinh", n: int = 160) -> str:
    try:
        with open(_f(thu, ".log", bo), "rb") as f:
            f.seek(0, 2); f.seek(max(0, f.tell() - 60000)); t = f.read().decode(errors="replace")
    except OSError:
        return ""
    t = re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", t)
    L = []
    for x in t.split("\n"):   # thanh tiến độ và "Rendered 12/465" chỉ giữ dòng mới nhất
        x = x.rstrip("\r").rsplit("\r", 1)[-1][:300]
        k = re.match(r"(Rendered|Encoded|Bundling) \d", x)
        if k and L and L[-1].startswith(k[1]):
            L.pop()
        L.append(x)
    return "\n".join(L[-n:])


def state(thu: bool = False, bo: str = "chinh") -> dict:
    s = _doc(thu, bo)
    chay = bool(s) and not s.get("xong") and _song(s)
    if s and not s.get("xong") and not chay:   # máy tắt hoặc bị ngắt giữa chừng
        for b in s["buoc"]:
            if b["st"] == "run":
                b.update(st="err", note="Bị ngắt giữa chừng")
        s["ngat"] = True
    st = shutil.disk_usage(ROOT)
    return {"chay": chay, "lan": s or None, "log": _log(thu, bo) if s else "", "trong": round(st.free / GB, 1), "may": os.uname().machine,
            "goi": [{**{k: g[k] for k in ("id", "ten", "lam", "cn", "gb")}, "co": not thu and da_co(g),
                     "mau": int((THU / g["ra"]).stat().st_mtime) if g["ra"] and not thu and (THU / g["ra"]).is_file() else 0} for g in BO[bo]]}


def chay(thu: bool = False, goi: list | None = None, cong: int = 8765, bo: str = "chinh") -> dict:
    if state(thu, bo)["chay"]:
        return state(thu, bo)
    ids = [g["id"] for g in BO[bo] if not goi or g["id"] in goi]
    D.mkdir(parents=True, exist_ok=True)
    _f(thu, ".json", bo).unlink(missing_ok=True)
    with open(_f(thu, ".log", bo), "w") as fo:
        p = subprocess.Popen([sys.executable, "-u", str(Path(__file__)), "chay", "--goi", ",".join(ids), "--cong", str(cong), "--bo", bo, *(["--thu"] if thu else [])],
                             cwd=str(ROOT), stdin=subprocess.DEVNULL, stdout=fo, stderr=subprocess.STDOUT, start_new_session=True)
    for _ in range(40):   # chờ bộ chạy ghi trạng thái đầu tiên
        if _doc(thu, bo) or p.poll() is not None:
            break
        time.sleep(0.05)
    return state(thu, bo)


def dung(thu: bool = False, bo: str = "chinh") -> dict:
    s = _doc(thu, bo)
    if s and not s.get("xong") and _song(s):
        try:
            os.killpg(int(s["pid"]), signal.SIGTERM)
        except OSError:
            pass
        s.update(xong=int(time.time()), dung=True)
        for b in s["buoc"]:
            if b["st"] in ("run", "wait"):
                b.update(st="skip", note="Đã dừng")
        _ghi(thu, s, bo)
    return state(thu, bo)


def mau(ten: str) -> Path | None:
    f = THU / ten
    return f if ten in [g["ra"] for g in GOI if g["ra"]] and f.is_file() else None


def _ghi(thu: bool, s: dict, bo: str = "chinh") -> None:
    f = _f(thu, ".json", bo); t = f.with_suffix(".tmp"); t.write_text(json.dumps(s, ensure_ascii=False)); t.replace(f)


# ── bộ chạy
class Loi(Exception):
    pass


class Chay:
    def __init__(self, a):
        self.thu, self.cong, self.bo, ids = a.thu, a.cong, a.bo, a.goi.split(",")
        self.goi = [g for g in BO[a.bo] if g["id"] in ids]
        self.s = {"pid": os.getpid(), "t0": int(time.time()), "buoc": [*([{"id": "nen", "ten": "Kiểm tra máy", "st": "wait"}] if a.bo in ("chinh", "live") else []), *([{"id": "claude", "ten": "Kết nối Claude", "st": "wait"}] if a.bo == "chinh" else []),
                                                                         *[{"id": g["id"], "ten": g["ten"], "st": "wait"} for g in self.goi]]}
        self.khoa, self.cho = threading.Lock(), None
        self.ghi()

    def ghi(self):
        _ghi(self.thu, self.s, self.bo)

    def dat(self, i, st, note="", url=""):
        with self.khoa:   # bước noi chạy ở luồng riêng
            b = next(x for x in self.s["buoc"] if x["id"] == i)
            b.update(st=st, note=note, url=url, **({"t0": int(time.time())} if st == "run" and "t0" not in b else {"t1": int(time.time())} if st in ("ok", "err", "skip") else {}))
            self.ghi()

    def noi(self):
        """Cài Composio nếu thiếu, mở trang đăng nhập, chờ tối đa 10 phút. Không đăng nhập thì bỏ qua, nối sau vẫn được."""
        cp, moi = str(BIN / "composio") if (BIN / "composio").exists() else shutil.which("composio") or str(BIN / "composio"), {"cwd": Path.home(), "stdin": subprocess.DEVNULL}
        try:
            if self.thu:
                print("$ " + CAI_NOI + "\n$ composio login", flush=True); self.dat("noi", "run", "Chờ đăng nhập"); time.sleep(4)
                print("(máy mới: trang đăng nhập Composio tự mở ở đây, các phần khác vẫn cài tiếp)", flush=True)
                return self.dat("noi", "ok", "Đã đăng nhập")
            if not Path(cp).exists():
                self.dat("noi", "run", "Đang cài")
                print("$ " + CAI_NOI, flush=True)
                if subprocess.run(["bash", "-o", "pipefail", "-c", CAI_NOI], **moi).returncode or not Path(cp).exists():
                    raise Loi("Chưa tải được Composio, kiểm tra mạng rồi chạy lại")
            def vao():   # whoami có in email: không đưa vào nhật ký. Mất mạng thì báo lỗi, đừng bắt đăng nhập lại
                r = subprocess.run([cp, "whoami"], capture_output=True, text=True, timeout=40, **moi)
                if r.returncode and "not logged in" not in r.stdout + r.stderr:
                    raise Loi("Composio không trả lời, kiểm tra mạng rồi chạy lại")
                return not r.returncode
            if not vao():
                t = subprocess.run([cp, "login", "--no-wait", "--no-skill-install"], capture_output=True, text=True, timeout=60, **moi).stdout
                url = re.search(r"https://dashboard\.composio\.dev/\S+", t)
                if not url:
                    raise Loi("Composio không đưa trang đăng nhập, thử chạy lại")
                print("$ composio login\nTrang đăng nhập Composio vừa mở trong trình duyệt. Các phần khác vẫn cài tiếp.", flush=True)
                self.dat("noi", "run", "Chờ đăng nhập", url[0])
                subprocess.run(["open", url[0]], capture_output=True)
                try:
                    subprocess.run([cp, "login", "--poll", "--yes", "--no-skill-install"], capture_output=True, timeout=600, **moi)
                except subprocess.TimeoutExpired:
                    pass
                if not vao():
                    print("– Chưa đăng nhập Composio, nối kênh sau vẫn được", flush=True)
                    return self.dat("noi", "skip", "Chưa đăng nhập, nối sau được")
            print("✓ Cổng kết nối kênh đã đăng nhập", flush=True)
            self.dat("noi", "ok", "Đã đăng nhập")
        except Exception as e:  # noqa: BLE001
            m = str(e) if isinstance(e, Loi) else "Composio không trả lời"
            print("✗ " + m, flush=True); self.dat("noi", "err", m)

    def lenh(self, cmd, o=""):
        cmd = [str(x).replace("{T}", str(THU)) for x in cmd]
        if "tools/live_mau.py" in cmd:   # tự in từng lệnh thật của nó, kể cả khi xem như máy mới
            if subprocess.run([sys.executable, "-u", *cmd[1:], *(["--thu"] if self.thu else [])], cwd=ROOT, stdin=subprocess.DEVNULL).returncode:
                raise Loi("Chưa cài được, xem dòng cuối trong Terminal")
            return
        print("$ " + shlex.join(x.replace(str(ROOT) + "/", "").replace(str(Path.home()), "~") for x in cmd), flush=True)
        if self.thu:
            time.sleep(0.7); return
        r = subprocess.run(cmd, cwd=ROOT / o, stdin=subprocess.DEVNULL)
        if r.returncode:
            raise Loi(f"Lệnh dừng với mã {r.returncode}")

    def mcp(self, g):
        """Khai cổng cho Claude Code rồi đăng nhập. Lệnh đăng nhập đòi terminal thật nên chạy trong pty; nó tự mở trình duyệt."""
        i, c = g["id"], _claude()
        if not Path(c).exists():
            raise Loi("Chưa có Claude Code, nối Claude trước đã")
        if mcp_co(i):
            return "ok", "Đã đăng nhập"
        co = subprocess.run([c, "mcp", "get", i], capture_output=True, text=True, timeout=40, stdin=subprocess.DEVNULL, cwd=ROOT)
        if co.returncode:
            self.lenh([c, "mcp", "add", "-s", "user", "-t", "http", i, g["mcp"]])
        elif g["mcp"] not in co.stdout:
            raise Loi(f"Claude Code đang có sẵn 1 cổng khác cũng tên {i}, máy không ghi đè")
        print(f"$ claude mcp login {i}", flush=True)
        self.dat(i, "run", "Chờ đăng nhập")
        m, s = pty.openpty()
        p = subprocess.Popen([c, "mcp", "login", i], stdin=s, stdout=s, stderr=s, cwd=ROOT); os.close(s)
        ra, t0, url = b"", time.time(), ""
        while p.poll() is None and time.time() - t0 < 600:
            if select.select([m], [], [], 1)[0]:
                try:
                    ra += os.read(m, 4096)
                except OSError:
                    break
            u = re.search(rb"https://[^\s\x07\x1b]+(?=[\x07\x1b])", ra)
            if u and not url:
                url = u[0].decode(); self.dat(i, "run", "Chờ đăng nhập", url)
                print(f"Trang đăng nhập {g['ten']} vừa mở trong trình duyệt, đang chờ…", flush=True)
        try:
            p.wait(5)
        except subprocess.TimeoutExpired:
            p.kill()
        os.close(m)
        return ("ok", "Đã đăng nhập") if mcp_co(i) else ("skip", "Chưa đăng nhập xong, bấm lại để thử tiếp")

    def nen(self):
        nen = NEN if self.bo == "chinh" else [x for x in NEN if x[0] in ("FFmpeg", "ffprobe")]
        thieu = [n for n, x in nen if not shutil.which(x)]
        if os.uname().machine != "arm64":
            raise Loi("Máy này không phải Mac chip Apple (M1 trở lên), các model không chạy được")
        for n, x in nen:
            print(("✓ " if n not in thieu else "✗ ") + n + "  " + (shutil.which(x) or "chưa có"), flush=True)
        if thieu:
            if not shutil.which("brew"):
                raise Loi("Thiếu " + ", ".join(thieu) + ". Bấm đúp file “Cài Growth Engine.command” trong thư mục Growth Engine")
            self.lenh(["brew", "install", *dict.fromkeys({"uv": "uv", "Node.js": "node", "npm": "node"}.get(n, "ffmpeg") for n in thieu)])
        return "Đủ công cụ nền"

    def api(self, p, body=None):
        r = urllib.request.Request(f"http://127.0.0.1:{self.cong}{p}", data=json.dumps(body).encode() if body is not None else None)
        try:
            return json.loads(urllib.request.urlopen(r, timeout=30).read())
        except urllib.error.HTTPError as e:
            return json.loads(e.read() or b"{}")

    def claude(self):
        if self.thu:
            print("$ curl -fsSL https://claude.ai/install.sh | bash", flush=True); time.sleep(1)
            print("$ claude auth login --claudeai", flush=True); time.sleep(1.5)
            print("(máy mới: trang đăng nhập Claude tự mở ở đây, đăng nhập xong thì chạy tiếp)", flush=True); time.sleep(1.5)
            return "Đã đăng nhập"
        c = lambda d: next((x for x in d.get("list") or [] if x["id"] == "claude"), {})
        x = c(self.api("/api/ai_on", {"id": "claude"}))
        cu, t0 = "", time.time()
        while time.time() - t0 < 25 * 60:   # gồm cả lúc tải Claude Code; riêng đăng nhập aiconnect tự hết giờ sau 10 phút
            if x.get("on"):
                print("✓ Claude đã kết nối " + (x.get("plan") or ""), flush=True)
                return "Đã kết nối"
            if x.get("err"):
                raise Loi(x["err"])
            if x.get("step") and x["step"] != cu:
                cu = x["step"]
                print({"check": "Đang kiểm tra tài khoản Claude…", "install": "$ curl -fsSL https://claude.ai/install.sh | bash", "login": "$ claude auth login --claudeai\nTrang đăng nhập Claude vừa mở trong trình duyệt, đang chờ…"}.get(cu, cu), flush=True)
            time.sleep(1.5)
            try:
                x = c(self.api("/api/ai")) or x
            except OSError:   # máy chủ đang khởi động lại
                pass
        raise Loi("Chưa đăng nhập xong Claude")

    def mot(self, g):
        if g.get("mcp"):
            return self.mcp(g)
        co = not self.thu and da_co(g)
        if not co:
            ram = int(subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True).stdout or 0) / GB
            if ram < g.get("ram", 0) and not self.thu:
                return "skip", f"Cần RAM {g['ram']} GB, máy có {ram:.0f} GB"
            tr = shutil.disk_usage(ROOT).free / GB
            if tr < g["gb"] + CHUA and not self.thu:
                return "skip", f"Cần {g['gb']} GB, ổ còn {tr:.0f} GB (chừa {CHUA} GB)"
            self.dat(g["id"], "run", "Đang cài")
            if self.bo == "live":   # tải và chạy thử là 1 lệnh
                for c in g["thu"]:
                    self.lenh(c)
                return "ok", "Đã cài, chạy thử được" if g["gb"] else "Đã nạp"
            for c in g["cai"]:
                self.lenh(c)
            for r in g["model"]:
                self.dat(g["id"], "run", "Đang tải model")
                self.lenh(hf(r))
                if not self.thu:   # tải theo số phiên bản thì kho không ghi "main", mà các công cụ đều hỏi "main"
                    m = HUB / ("models--" + r.replace("/", "--")) / "refs/main"
                    m.parent.mkdir(parents=True, exist_ok=True); m.write_text(BAN[r])
        else:
            print("✓ Đã có trên máy, chạy thử luôn", flush=True)
        self.dat(g["id"], "run", "Đang chạy thử")
        THU.mkdir(parents=True, exist_ok=True)
        if g["ra"] and not self.thu:
            (THU / g["ra"]).unlink(missing_ok=True)
        if g["id"] == "vi" and not self.thu:
            (THU / "vi.json").write_text(json.dumps([{"text": "Chào bạn, máy của bạn đã đọc được tiếng Việt. Hôm nay mình làm gì nào?", "out": str(THU / "vi.wav")}], ensure_ascii=False))
        (THU / "trong").mkdir(exist_ok=True)   # public rỗng: đừng để Remotion chép 9 GB clip
        for c in g["thu"]:
            self.lenh(c, g.get("o", ""))
        if g["ra"] and not self.thu and not ((THU / g["ra"]).is_file() and (THU / g["ra"]).stat().st_size > 5):
            raise Loi("Chạy thử xong nhưng không ra kết quả")
        return "ok", "Đã chạy thử"

    def go(self):
        for i, f in (("nen", self.nen), ("claude", self.claude))[:{"chinh": 2, "live": 1}.get(self.bo, 0)]:   # thiếu 1 trong 2 là không đi tiếp được
            print(f"\n── {next(b['ten'] for b in self.s['buoc'] if b['id'] == i)}", flush=True)
            self.dat(i, "run")
            try:
                self.dat(i, "ok", f())
            except Exception as e:  # noqa: BLE001
                print("✗ " + str(e), flush=True); self.dat(i, "err", str(e)[:200]); return self.het()
        for g in self.goi:
            print(f"\n── {g['ten']} ({g['cn']})", flush=True)
            self.dat(g["id"], "run")
            if g["id"] == "noi":
                self.cho = threading.Thread(target=self.noi, daemon=True); self.cho.start(); continue
            for lan in (2,) if g.get("mcp") else (1, 2):   # mạng chập chờn là lỗi hay gặp nhất: tự thử lại 1 lần, tải tiếp phần dở
                try:
                    st, note = self.mot(g)
                    print(("✓ " if st == "ok" else "– ") + note, flush=True); self.dat(g["id"], st, note)
                    break
                except Exception as e:  # noqa: BLE001 — 1 gói lỗi thì vẫn cài gói sau
                    print(f"✗ {e}" + (", tự thử lại" if lan == 1 else ""), flush=True)
                    if lan == 2:
                        self.dat(g["id"], "err", str(e)[:200])
        self.het()

    def het(self):
        if self.cho:
            self.cho.join()
        self.s["xong"] = int(time.time()); self.ghi()
        print("\nXong.", flush=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("viec", choices=["chay"]); ap.add_argument("--thu", action="store_true")
    ap.add_argument("--bo", choices=list(BO), default="chinh")
    ap.add_argument("--goi", default=",".join(g["id"] for b in BO.values() for g in b)); ap.add_argument("--cong", type=int, default=8765)
    Chay(ap.parse_args()).go()
