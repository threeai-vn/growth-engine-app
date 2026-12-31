"""Kết nối AI (21/12/2026): cổng vào của Growth Engine. Chưa bật AI nào thì app khoá, chỉ mở trang chủ /app/home.

Mỗi AI là 1 mục trong AI: Claude (Claude Code CLI), GPT (Codex CLI), Gemini (khoá API, chạy bằng Gemini CLI).
"Bật" = app được phép dùng tài khoản đang đăng nhập trên máy (data/ai.json). Tắt chỉ gỡ khỏi app,
KHÔNG đăng xuất CLI: phiên Claude Code ngoài terminal và phiên chat đang chạy dùng chung đăng nhập đó.
Khoá Gemini nằm trong Keychain của máy, không ghi ra file, không trả về trình duyệt."""
from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

import llm

ROOT = Path(__file__).resolve().parent.parent
STATE = Path(os.environ.get("RR_AI_STATE") or ROOT / "data" / "ai.json")
KEYCHAIN = os.environ.get("RR_AI_KEYCHAIN") or "growth-engine-gemini"
USE = Path(os.environ.get("RR_AI_USE") or ROOT / "data" / "ai-usage.json")
LOGIN_MAX = 10 * 60
ALL = {
    "claude": {"name": "Claude", "by": "Anthropic", "how": "login"},
    "gpt": {"name": "GPT", "by": "OpenAI", "how": "login"},
    "gemini": {"name": "Gemini", "by": "Google", "how": "key"},
}
SHOW = ("claude",)   # 21/12/2026 anh cho ẩn GPT, Gemini. Bật lại: thêm "gpt", "gemini" vào đây rồi khởi động lại máy chủ
AI = {k: ALL[k] for k in SHOW}
_lock = threading.RLock()
_st: dict = {}      # kết quả kiểm đăng nhập gần nhất: {id: {login, account, plan, t}}
_job: dict = {}     # đang cài / đăng nhập: {id: {step, url, err, p}}


def _on() -> dict:
    try:
        return json.loads(STATE.read_text()).get("on") or {}
    except Exception:
        return {}


def _set(i: str, v: bool) -> None:
    with _lock:
        on = _on()
        on.pop(i, None)
        if v:
            on[i] = int(time.time())
        STATE.parent.mkdir(parents=True, exist_ok=True)
        tmp = STATE.with_suffix(".tmp")
        tmp.write_text(json.dumps({"on": on}, indent=1))
        tmp.replace(STATE)


def _mask(mail: str) -> str:
    """Anh hay quay màn hình: chỉ hiện 3 chữ đầu của email."""
    a, _, b = (mail or "").partition("@")
    return f"{a[:3]}…@{b}" if b else ""


def _run(cmd: list, timeout: int = 20, **k) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, **({"stdin": subprocess.DEVNULL} if "input" not in k else {}), **k)


def gemini_key() -> str:
    r = _run(["/usr/bin/security", "find-generic-password", "-s", KEYCHAIN, "-w"])
    return r.stdout.strip() if r.returncode == 0 else ""


def _probe(i: str) -> dict:
    if i == "claude":
        if not Path(llm._exe("claude")).is_file():
            return {"login": False, "missing": True}
        d = json.loads(_run([llm._exe("claude"), "auth", "status"]).stdout)
        return {"login": bool(d.get("loggedIn")), "account": _mask(d.get("email") or ""), "plan": f"gói {d['subscriptionType'].capitalize()}" if d.get("subscriptionType") else ""}
    if i == "gpt":
        if not Path(llm._exe("codex")).is_file():   # chưa có Codex vẫn biết máy đã từng đăng nhập hay chưa
            return {"login": False, "missing": True}
        return _codex()
    return {"login": bool(gemini_key()), "plan": "khoá API"}


def _codex() -> dict:
    """Hỏi thẳng máy chủ của Codex (không tốn lượt). `codex login status` chỉ xem có tệp đăng nhập, đã hết hạn vẫn báo có."""
    p = subprocess.Popen([llm._exe("codex"), "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1, start_new_session=True)
    t = threading.Timer(20, _kill, (p,)); t.daemon = True; t.start()
    got: dict = {}
    try:
        for m in ({"id": 0, "method": "initialize", "params": {"clientInfo": {"name": "growth_studio", "title": "Growth Engine", "version": "1"}}}, {"method": "initialized"},
                  {"id": 1, "method": "account/read", "params": {"refreshToken": True}}, {"id": 2, "method": "account/rateLimits/read"}):
            p.stdin.write(json.dumps(m) + "\n"); p.stdin.flush()
        for ln in p.stdout:
            d = json.loads(ln)
            if d.get("id") in (1, 2) and ("result" in d or "error" in d):
                got[d["id"]] = d
            if len(got) == 2:
                break
    finally:
        t.cancel(); _kill(p)
    acc = (got[1].get("result") or {}).get("account")
    err = json.dumps(got[2].get("error") or "")
    if re.search("401|unauthorized|authentication", err, re.I):
        return {"login": False, "old": True}
    if not acc:
        if err and "authentication" not in err and "auth" not in err.lower():
            raise RuntimeError(err[:200])   # mất mạng: không kết luận là đã đăng xuất
        return {"login": False}
    if acc.get("type") == "apiKey":
        return {"login": True, "plan": "khoá API"}
    _quota("gpt", [_win(w.get("windowDurationMins"), w.get("usedPercent"), w.get("resetsAt")) for w in
                   (((got[2].get("result") or {}).get("rateLimits") or {}).get(k) for k in ("primary", "secondary")) if w])
    return {"login": True, "account": _mask(acc.get("email") or ""), "plan": f"gói {str(acc.get('planType') or 'ChatGPT').capitalize()}"}


def _win(mins, pct, reset) -> dict:
    n = {300: "5 giờ", 10080: "tuần", 1440: "ngày"}.get(mins) or (f"{round(mins / 60)} giờ" if mins else "")
    return {"k": n, "pct": round(float(pct or 0)), "reset": reset}


# ── mức dùng: hạn mức từng AI + số lượt, số token mỗi ngày của khung chat
def _use() -> dict:
    try:
        return json.loads(USE.read_text())
    except Exception:  # noqa: BLE001
        return {}


def _use_put(fn) -> None:
    with _lock:
        d = _use(); fn(d)
        USE.parent.mkdir(parents=True, exist_ok=True)
        tmp = USE.with_suffix(".tmp"); tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1)); tmp.replace(USE)


def _quota(i: str, wins: list) -> None:
    if wins:
        _use_put(lambda d: d.setdefault("quota", {}).__setitem__(i, {"t": int(time.time()), "w": wins}))


def used(i: str, use: dict, info: dict | None = None) -> None:
    """Gọi khi 1 lượt chat xong. info = rate_limit_info Claude báo kèm (utilization từ 0 tới 1)."""
    W = (info or {}).get("unifiedWindows") or {}
    _quota(i, [_win({"five_hour": 300, "seven_day": 10080}.get(k), (v.get("utilization") or 0) * 100, v.get("resetsAt")) for k, v in W.items() if k in ("five_hour", "seven_day")])

    def f(d):
        days = d.setdefault("days", {})
        x = days.setdefault(time.strftime("%Y-%m-%d"), {}).setdefault(i, {"n": 0, "in": 0, "out": 0})
        x["n"] += 1; x["in"] += (use or {}).get("in", 0); x["out"] += (use or {}).get("out", 0)
        for k in sorted(days)[:-60]:
            del days[k]
    _use_put(f)


def usage() -> list[dict]:
    d = _use(); td = (d.get("days") or {}).get(time.strftime("%Y-%m-%d")) or {}
    return [{"id": i, "name": m["name"], "on": on(i), "quota": (d.get("quota") or {}).get(i), "today": td.get(i) or {"n": 0, "in": 0, "out": 0}} for i, m in AI.items()]


def expired(i: str) -> None:
    """Một lượt chat vừa bị từ chối vì đăng nhập / khoá."""
    _st[i] = {"login": False, "old": True, "t": time.time()}


_doing: set = set()


def peek(i: str) -> dict | None:
    """Kết quả gần nhất, trả ngay; quá cũ thì kiểm lại ngầm để trang không phải chờ."""
    s = _st.get(i)
    if (not s or time.time() - s["t"] > (600 if i == "gpt" else 60)) and i not in _doing:
        _doing.add(i)

        def go():
            try:
                check(i, True)
            finally:
                _doing.discard(i)
        threading.Thread(target=go, daemon=True).start()
    return s


def check(i: str, fresh: bool = False) -> dict:
    old = _st.get(i)
    if old and not fresh and time.time() - old["t"] < 60:
        return old
    try:
        r = _probe(i)
    except Exception:  # noqa: BLE001 — kiểm lỗi (máy bận, quá giờ) thì giữ kết quả cũ, không khoá app oan
        r = {k: v for k, v in (old or {"login": i in _on()}).items() if k != "t"}
    _st[i] = {**r, "t": time.time()}
    return _st[i]


def on(i: str) -> bool:
    """App đang dùng được AI này. Rẻ: không gọi CLI, chỉ xem lần kiểm gần nhất."""
    return i in AI and i in _on() and (_st.get(i) or {}).get("login", True)


def is_open() -> bool:
    return any(on(i) for i in AI)


def state(fresh: bool = False) -> dict:
    if fresh:
        ts = [threading.Thread(target=check, args=(i, True)) for i in AI]
        [t.start() for t in ts]
        [t.join() for t in ts]
    import chatai
    md, out = chatai.models(), []
    for i, m in AI.items():
        s, j = peek(i) or {"login": i in _on(), "wait": True}, _job.get(i) or {}
        out.append({"id": i, **m, "on": on(i), "login": s["login"], "missing": bool(s.get("missing")), "account": s.get("account") or "",
                    "plan": s.get("plan") or "", "old": bool(s.get("old")), "models": md[i], "step": j.get("step") or ("check" if s.get("wait") and not on(i) else ""), "url": j.get("url") or "", "err": j.get("err") or ""})
    return {"open": is_open(), "list": out}


def connect(i: str) -> dict:
    """Đã đăng nhập sẵn trên máy → bật luôn. Chưa → cài công cụ nếu thiếu rồi mở trang đăng nhập."""
    if i not in AI:
        return {"error": "Không có AI này"}
    with _lock:
        if (_job.get(i) or {}).get("step"):
            return state()
        _job[i] = {"step": "check"}
    s = check(i, True)
    if s["login"]:
        _job.pop(i, None)
        _set(i, True)
    elif AI[i]["how"] == "key":
        _job.pop(i, None)
        return {"error": "Dán khoá API Gemini trước"}
    else:
        threading.Thread(target=_login, args=(i, _job[i]), daemon=True).start()
    return state()


def _login(i: str, j: dict) -> None:
    try:
        exe = "claude" if i == "claude" else "codex"
        if not Path(llm._exe(exe)).is_file():
            j["step"] = "install"
            if i == "claude":   # bộ cài chính thức của Anthropic, vào ~/.local/bin, không cần mật khẩu máy
                r = _run(["/bin/bash", "-c", "set -o pipefail; curl -fsSL https://claude.ai/install.sh | bash"], timeout=900)
                if r.returncode or not Path(llm._exe(exe)).is_file():
                    raise RuntimeError("Không cài được Claude Code: " + (r.stderr or r.stdout).strip()[-200:])
        if i == "gpt" and not Path(llm._exe(exe)).is_file():
            llm.CLI_DIR.mkdir(parents=True, exist_ok=True)
            r = _run(["npm", "install", "--prefix", str(llm.CLI_DIR), "--no-audit", "--no-fund", "@openai/codex"], timeout=600)
            if r.returncode or not Path(llm._exe(exe)).is_file():
                raise RuntimeError("Không cài được Codex: " + (r.stderr or r.stdout).strip()[-200:])
            if _job.get(i) is not j:   # anh đã bấm Huỷ lúc đang cài
                return
            if check(i, True)["login"]:
                _set(i, True); _job.pop(i, None)
                return
        cmd = [llm._exe(exe), "auth", "login", "--claudeai"] if i == "claude" else [llm._exe(exe), "login"]
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1, start_new_session=True)
        with _lock:
            if _job.get(i) is not j:
                _kill(p)
                return
            j.update(step="login", p=p)
        t = threading.Timer(LOGIN_MAX, _kill, (p,)); t.daemon = True; t.start()
        for ln in p.stdout:
            m = re.search(r"https://[^\s\x1b]+", ln)
            if m and not j.get("url"):
                j["url"] = m[0]
        p.wait(); t.cancel()
        if _job.get(i) is not j:
            return
        if not check(i, True)["login"]:
            raise RuntimeError("Chưa đăng nhập xong. Bạn bấm Kết nối để thử lại.")
        _set(i, True); _job.pop(i, None)
    except Exception as e:  # noqa: BLE001
        if _job.get(i) is j:
            _job[i] = {"err": str(e)[:300]}


def _kill(p) -> None:
    try:
        os.killpg(p.pid, signal.SIGTERM)
    except Exception:  # noqa: BLE001
        pass


def code(i: str, tx: str) -> dict:
    """Trình duyệt không tự báo về được thì trang đăng nhập Claude cho 1 mã, dán vào đây."""
    p = (_job.get(i) or {}).get("p")
    tx = "".join(tx.split())
    if not p or p.poll() is not None or not tx:
        return {"error": "Lượt đăng nhập này đã hết, bạn bấm Kết nối lại"}
    p.stdin.write(tx + "\n"); p.stdin.flush()
    return state()


def cancel(i: str) -> dict:
    j = _job.pop(i, None) or {}
    if j.get("p"):
        _kill(j["p"])
    return state()


def off(i: str) -> dict:
    if i not in AI:
        return {"error": "Không có AI này"}
    cancel(i)
    _set(i, False)
    return state()


def key(i: str, k: str) -> dict:
    """Khoá API Gemini: hỏi thử danh sách model (không tốn tiền), đúng mới cất vào Keychain."""
    k = k.strip()
    if i not in AI:
        return {"error": "Không có AI này"}
    if i != "gemini":
        return {"error": "AI này đăng nhập bằng tài khoản, không dùng khoá"}
    if not re.fullmatch(r"[A-Za-z0-9_.\-]{20,200}", k):
        return {"error": "Khoá không đúng dạng, bạn chép lại cả dòng khoá"}
    try:
        urllib.request.urlopen(urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", headers={"x-goog-api-key": k}), timeout=15).read()
    except urllib.error.HTTPError as e:
        return {"error": "Google không nhận khoá này" if e.code in (400, 401, 403) else f"Google đang lỗi {e.code}, bạn thử lại sau"}
    except Exception:  # noqa: BLE001
        return {"error": "Không gọi được Google, bạn kiểm tra mạng"}
    # đưa lệnh qua stdin để khoá không hiện trong danh sách tiến trình
    _run(["/usr/bin/security", "-i"], input=f'add-generic-password -U -a growth-engine -s {KEYCHAIN} -w "{k}"\n')
    if gemini_key() != k:
        return {"error": "Không cất được khoá vào Keychain của máy"}
    check(i, True); _set(i, True)
    return state()
