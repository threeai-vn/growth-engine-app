"""Hiệu suất máy (21/12/2026): RAM, CPU, GPU, ổ cứng, phần của Growth Engine và mức đỉnh của từng tác vụ.

Máy chủ gọi watch(): 5 giây đo 1 lần (ps + vm_stat + ioreg, khoảng 0,1 giây). Mỗi phút ghi 1 điểm (lấy mức cao nhất trong phút).
Tác vụ = 1 lượt chat, 1 việc trong hàng chờ, 1 lần xuất video chạy riêng. Cộng cả cây tiến trình con, xong thì ghi mức đỉnh vào nhật ký.
data/perf/: day.json (24 giờ), log.jsonl (nhật ký tác vụ), live.json (tác vụ đang chạy, để khởi động lại không mất đỉnh), disk.json."""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import threading
import time
from pathlib import Path

import aiconnect
import caidat
import chat
import chatai
import jobs
import llm
import remotion
import webapp

ROOT = Path(__file__).resolve().parent.parent
DIR = Path(os.environ.get("RR_PERF_DIR") or ROOT / "data" / "perf")
EVERY, GB = 5, 1024 ** 3
NCPU = os.cpu_count() or 1
DISK_LOW = 15 * GB
KIND = {"auto": "Làm theo mẫu", "render": "Xuất video", "eprender": "Xuất tập Remotion", "scan": "Quét kênh", "fix": "Sửa video theo góp ý", "plan": "Lên kế hoạch",
        "plangen": "Lên kế hoạch", "extract": "Đọc video mẫu", "ideas": "Tìm ý", "remix": "Biến tấu", "raea": "Dựng raea", "dist": "Đăng bài"}
_lock = threading.Lock()
_now: dict = {}
_cpu: dict = {}       # pid → giây CPU lần đo trước
_t = 0.0
_day: list = []
_live: dict = {}
_disk: dict = {}
_chats: dict = {}     # tên file phiên → (mtime, phiên) để khỏi đọc lại vài trăm file mỗi lần đo


def _sh(*a) -> str:
    try:
        return subprocess.run(a, capture_output=True, text=True, timeout=8, errors="replace").stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def _read(f: Path, d):
    try:
        return json.loads(f.read_text())
    except Exception:  # noqa: BLE001
        return d


def _write(f: Path, d) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    t = f.with_suffix(".tmp"); t.write_text(json.dumps(d, ensure_ascii=False)); t.replace(f)


def _secs(s: str) -> float:
    d, _, s = s.rpartition("-")
    x = 0.0
    for p in s.split(":"):
        x = x * 60 + float(p)
    return x + int(d or 0) * 86400


def _procs() -> dict:
    out = {}
    for ln in _sh("/bin/ps", "axo", "pid=,ppid=,rss=,time=,command=").splitlines():
        p = ln.split(None, 4)
        if len(p) == 5 and p[0].isdigit():
            try:
                out[int(p[0])] = (int(p[1]), int(p[2]) * 1024, _secs(p[3]), p[4][:200])   # cắt ngắn: lệnh claude kèm cả lời dặn dài
            except ValueError:
                pass
    return out


def _ram() -> dict:
    v = {k.strip().strip('"'): int(n) for k, n in re.findall(r"^(.+?):\s+(\d+)\.", _sh("/usr/bin/vm_stat"), re.M)}
    pg = os.sysconf("SC_PAGE_SIZE")
    used = (v.get("Anonymous pages", 0) - v.get("Pages purgeable", 0) + v.get("Pages wired down", 0) + v.get("Pages occupied by compressor", 0)) * pg   # cách tính của Activity Monitor
    x = _sh("/usr/sbin/sysctl", "-n", "hw.memsize", "kern.memorystatus_vm_pressure_level", "vm.swapusage").split("\n")
    m = re.search(r"used = ([\d.]+)M", x[2] if len(x) > 2 else "")
    return {"used": used, "total": int(x[0] or 0), "level": int(x[1] or 1), "swap": float(m[1]) * 1024 ** 2 if m else 0}


def _tasks() -> dict:
    """{pid gốc: (mã, loại, tên, bắt đầu)} của mọi tác vụ đang chạy có sổ."""
    out = {}
    for f in chat.DIR.glob("*.json"):
        try:
            m = f.stat().st_mtime_ns
            if _chats.get(f.name, (0,))[0] != m:
                c = json.loads(f.read_text())
                _chats[f.name] = (m, {k: c.get(k) for k in ("id", "title", "busy", "run", "model")})
            c = _chats[f.name][1]
        except Exception:  # noqa: BLE001
            continue
        r = c.get("run") or {}
        if c.get("busy") and r.get("pid"):
            out[r["pid"]] = (f"chat-{c['id']}-{int(r['t0'])}", f"Chat {chatai.NAME.get(r.get('ai') or 'claude')}", c.get("title") or "", r["t0"])
    for j in jobs.all_jobs():
        if j.get("status") == "running" and j.get("pid"):
            out[j["pid"]] = ("job-" + j["id"], KIND.get(j["kind"], j["kind"]), str(j.get("key") or ""), j.get("started") or time.time())
    return out


SVC = [("web", "Giao diện (Vite)", re.compile(r"^(node|npm).*(vite|run dev)|/web/node_modules/")), ("remotion", "Remotion Studio", re.compile(r"remotion studio|/remotion/node_modules/.*--ping")),
       ("worker", "Thợ chạy việc nền", re.compile(r"/tools/worker\.py"))]
STRAY = re.compile(r"^\S*(node|npm|npx|lockf)\b.{0,120}remotion (render|still)\b")


def sample() -> dict:
    global _t
    with _lock:
        now = time.time()
        if now - _t < 2 and _now:
            return _now
        P, dt = _procs(), now - _t
        T = _tasks()
        cpu = {p: max(0.0, x[2] - (_cpu.get(p, 0.0))) / dt * 100 / NCPU if _cpu and dt < 120 else 0.0 for p, x in P.items()}
        me = os.getpid()
        root: dict = {}

        def of(p: int, deep: int = 0):
            """Tiến trình này thuộc nhóm nào: đi ngược lên cha tới khi gặp tác vụ / dịch vụ / máy chủ."""
            if p in root:
                return root[p]
            r, x = None, P.get(p)
            if x and deep < 40:
                if p in T:
                    r = ("t", p)
                elif p == me or re.search(r"radar\.py serve$", x[3]):
                    r = ("s", "server")
                else:
                    k = next((k for k, _, rx in SVC if rx.search(x[3])), None)
                    up = of(x[0], deep + 1) if x[0] > 1 else None
                    r = up if up and up[0] == "t" else ("s", k) if k else ("t", p) if STRAY.search(x[3]) and not (up and up[0] == "t") else up
                    if not r and str(ROOT) in x[3]:
                        r = ("s", "other")
            root[p] = r
            return r
        G: dict = {}
        for p, x in P.items():
            r = of(p)
            if r:
                g = G.setdefault(r, [0, 0.0]); g[0] += x[1]; g[1] += cpu[p]
        _cpu.clear(); _cpu.update({p: x[2] for p, x in P.items()})
        _t = now
        ram, tot = _ram(), min(100.0, sum(cpu.values()))
        gpu = re.search(r'"Device Utilization %"=(\d+)', _sh("/usr/sbin/ioreg", "-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"))
        seen = set()
        for (k, p), (mem, c) in G.items():
            if k != "t":
                continue
            i, kind, name, t0 = T.get(p) or (f"proc-{p}", "Xuất video", "chạy riêng, ngoài hàng chờ", now)
            seen.add(i)
            a = _live.setdefault(i, {"id": i, "kind": kind, "name": " ".join(name.split())[:90], "t0": t0, "ram": 0, "cpu": 0, "at": now})
            a["now"], a["cpunow"] = mem, round(c)
            if mem > a["ram"]:
                a["ram"], a["at"] = mem, now
            a["cpu"] = max(a["cpu"], round(c)); a["mach"] = max(a.get("mach", 0), ram["used"]); a["end"] = now
        ended = [_live.pop(i) for i in list(_live) if i not in seen]
        for a in ended:   # xong đâu đó giữa 2 lần đo
            a["end"] = (a["end"] + min(now, a["end"] + EVERY)) / 2
        NM = {"server": "Máy chủ Growth Engine", "other": "Tiến trình phụ của Studio"} | {k: n for k, n, _ in SVC}
        svc = [{"id": k, "name": NM[k], "ram": v[0], "cpu": round(v[1], 1)} for (g, k), v in G.items() if g == "s"]
        studio = sum(v[0] for v in G.values())
        apps: dict = {}
        for p, x in P.items():
            m = re.match(r"^(?:/System)?/(?:Applications|Users/[^/]+/(?:Applications|Library/Application Support))/.*?([^/]+)\.app/", x[3])
            if m and not root.get(p):
                apps[m[1]] = apps.get(m[1], 0) + x[1]
        d = shutil.disk_usage(ROOT)
        _now.update(t=now, ram=ram, cpu=round(tot), gpu=int(gpu[1]) if gpu else None, ncpu=NCPU, studio=studio, svc=sorted(svc, key=lambda s: -s["ram"]),
                    apps=sorted(([n, r] for n, r in apps.items()), key=lambda a: -a[1])[:5], disk={"free": d.free, "total": d.total},
                    tasks=sorted(({k: v for k, v in a.items() if k != "id"} for a in _live.values()), key=lambda a: -a["now"]))
        # 1 điểm mỗi phút, giữ mức cao nhất trong phút
        mt = int(now // 60 * 60)
        if not _day or _day[-1]["t"] != mt:
            _day.append({"t": mt, "ram": 0, "cpu": 0, "st": 0, "top": ""})
            del _day[:max(0, len(_day) - 1440)]
            _day[:] = [x for x in _day if x["t"] > now - 86400]
            _write(DIR / "day.json", _day)
        e = _day[-1]
        if ram["used"] > e["ram"]:
            big = max(_live.values(), key=lambda a: a["now"], default=None)
            e.update(ram=ram["used"], top=f"{big['kind']}: {big['name']}" if big else "")
        e["cpu"], e["st"] = max(e["cpu"], round(tot)), max(e["st"], studio)
        _write(DIR / "live.json", _live)
        ended = [a for a in ended if a.get("end", 0) - a["t0"] >= 5]
        if ended:
            with open(DIR / "log.jsonl", "a") as f:
                for a in ended:
                    f.write(json.dumps({"kind": a["kind"], "name": a["name"], "t0": round(a["t0"]), "secs": round(a["end"] - a["t0"]), "ram": a["ram"], "cpu": a["cpu"], "mach": a.get("mach", 0)}, ensure_ascii=False) + "\n")
        return _now


def log(n: int = 300) -> list:
    try:
        L = (DIR / "log.jsonl").read_text().splitlines()
    except OSError:
        return []
    if len(L) > 4000:
        with _lock:
            t = DIR / "log.tmp"; t.write_text("\n".join(L[-2000:]) + "\n"); t.replace(DIR / "log.jsonl")
    out = []
    for x in L[-n:]:
        try:
            out.append(json.loads(x))
        except ValueError:
            pass
    return out[::-1]


FOLD = {"data/clone": "Bản dựng video ngắn", "remotion": "Remotion: clip quay và bản xuất", "data/media": "Video đối thủ đã tải", "data/chat": "Phiên chat: video quay, tệp gửi", "data/practice": "Phòng tập nói"}


def disk(fresh: bool = False) -> dict:
    """Growth Engine chiếm bao nhiêu ổ. du mất vài giây nên đo ngầm, 6 giờ một lần."""
    global _disk
    _disk = _disk or _read(DIR / "disk.json", {})
    if time.time() - _disk.get("t", 0) > 6 * 3600 and not _disk.get("run"):
        _disk["run"] = True

        def go():
            global _disk
            try:
                sz = {k: int((_sh2("/usr/bin/du", "-sk", str(ROOT / k)) or "0").split()[0]) * 1024 for k in FOLD}
                tot = int((_sh2("/usr/bin/du", "-sk", str(ROOT)) or "0").split()[0]) * 1024
                _disk = {"t": time.time(), "total": tot, "parts": sorted(([FOLD[k], v] for k, v in sz.items()), key=lambda a: -a[1])}
                _write(DIR / "disk.json", _disk)
            except Exception:  # noqa: BLE001
                _disk.pop("run", None)
        threading.Thread(target=go, daemon=True).start()
    return {k: v for k, v in _disk.items() if k != "run"}


def _sh2(*a) -> str:
    return subprocess.run(["/usr/bin/nice", "-n", "15", *a], capture_output=True, text=True, timeout=600).stdout


def verdict(s: dict) -> dict:
    """1 câu cho anh: máy ổn hay không, vì sao, làm gì."""
    r, d = s["ram"], s["disk"]
    big = max(s["tasks"], key=lambda a: a["now"], default=None)
    if d["free"] < 5 * GB:
        return {"lv": "bad", "say": f"Ổ cứng chỉ còn {d['free'] / GB:.0f} GB, xuất video có thể hỏng giữa chừng"}
    if r["level"] >= 4:
        return {"lv": "bad", "say": "Hết RAM, máy đang rất chậm" + (f". Nặng nhất: {big['kind']}" if big else "")}
    if d["free"] < DISK_LOW:
        return {"lv": "warn", "say": f"Ổ cứng còn {d['free'] / GB:.0f} GB, nên dọn trước khi xuất video dài"}
    if r["level"] >= 2:
        return {"lv": "warn", "say": "RAM đang căng, nên chờ việc nặng xong rồi hãy chạy thêm"}
    return {"lv": "ok", "say": "Máy đang chạy ổn"}


def brief() -> dict:
    """Chân thanh bên: câu kết luận + 3 số RAM, CPU, hạn mức AI (24/12/2026). Đo lại khi số cũ quá 8 giây."""
    s = _now if _now and time.time() - _t < 8 else sample()
    r, ai = s["ram"], None
    for x in aiconnect.usage():   # Claude trước, không có số thì tới AI kế tiếp. Cửa sổ đã qua giờ làm mới thì số cũ không còn đúng, bỏ
        w = [v for v in ((x["quota"] or {}).get("w") or []) if not v.get("reset") or v["reset"] > time.time()] if x["on"] else []
        if w:
            m = max(w, key=lambda v: v["pct"])
            ai = {"name": x["name"], "pct": m["pct"], "w": w}
            break
    return {**verdict(s), "ram": round(r["used"] / r["total"] * 100), "ramlv": {2: "warn", 4: "bad"}.get(r["level"], ""), "cpu": s["cpu"], "ai": ai}


def services(s: dict) -> list:
    by = {x["id"]: x for x in s["svc"]}
    g = lambda k: {"ram": by[k]["ram"]} if k in by else {}
    try:
        w = jobs.worker_alive(int((jobs.Q / "worker.pid").read_text().split()[0]))
    except Exception:  # noqa: BLE001
        w = False
    r = remotion.up(0.6)
    L = [{"id": "server", "name": "Máy chủ Growth Engine", "for": "Mọi trang, chat, hẹn giờ đăng", "ok": True, **g("server")},
         {"id": "web", "name": "Giao diện", "for": "Trang anh đang xem", "ok": webapp.up_cached(), **g("web")},
         {"id": "worker", "name": "Thợ chạy việc nền", "for": "Xuất video, quét kênh, làm lần lượt trong hàng chờ", "ok": w, **g("worker")},
         {"id": "remotion", "name": "Remotion Studio", "for": "Xem và sửa bản dựng. Tắt thì xuất video vẫn chạy", "ok": r, "off": not remotion.wanted(), "starting": not r and bool(remotion._pids()), **g("remotion")}]
    tool = lambda n, what, exe: {"id": n, "name": n, "for": what, "ok": exe, "tool": True}
    has = lambda n: bool(shutil.which(n))
    L += [tool("FFmpeg", "Cắt, ghép, xuất video", has("ffmpeg") and has("ffprobe")), tool("Node.js", "Remotion và giao diện", has("node")), tool("yt-dlp", "Tải video đối thủ", has("yt-dlp")),
          tool("Giọng đọc tiếng Việt", "Giọng clone của anh", caidat.co("vi")), tool("Giọng đọc Anh, Trung", "Qwen3-TTS", caidat.co("en")),
          tool("OBS", "Quay màn hình, bàn live", Path("/Applications/OBS.app").exists())]
    return L


def state() -> dict:
    s = sample()
    return {**s, "verdict": verdict(s), "day": _day, "log": log(), "services": services(s), "usage": aiconnect.usage(), "studio_disk": disk()}


def watch() -> None:
    global _day
    _day[:] = [x for x in _read(DIR / "day.json", []) if x.get("t", 0) > time.time() - 86400]
    _live.update(_read(DIR / "live.json", {}))
    while True:
        try:
            sample()
        except Exception as e:  # noqa: BLE001
            print(f"⚠️  Đo máy lỗi: {type(e).__name__}: {e}", flush=True)
        time.sleep(EVERY)
