"""Khung chat chạy bằng AI nào (21/12/2026): Claude (Claude Code), GPT (Codex CLI), Gemini (Gemini CLI).

Chọn bằng ô model của phiên: claude-… (tên đầy đủ, xem CLAUDE) → Claude · gpt[:model] → GPT · gemini[:model] → Gemini.
Mỗi AI giữ phiên riêng của nó (c["sid"] cho Claude, c["sids"][ai] cho AI khác). Đổi AI giữa chừng thì AI mới
được đưa phần nó chưa đọc (c["seen"][ai] = số tin nó đã biết), nên câu chuyện không đứt.
Quyền: Claude như cũ (full). GPT sửa được trong Growth Engine + thư mục thành phẩm, chạy lệnh trong hộp cát của Codex.
Gemini đọc và sửa file, không chạy lệnh (chạy không có người bấm duyệt thì CLI từ chối)."""
from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path

import aiconnect
import chatskill
import llm

import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
HOME = Path.home()
NAME = {k: v["name"] for k, v in aiconnect.ALL.items()}   # đủ cả AI đang ẩn: tin cũ, nhật ký cũ vẫn hiện đúng tên
# [mã, tên, ghi chú]. Dòng đầu dùng cho phiên chưa chọn. Có model mới: thêm vào đây rồi khởi động lại máy chủ
CLAUDE = [["claude-opus-5-6", "Opus 5.6"], ["claude-fable-5-2", "Fable 5.2"], ["claude-sonnet-5-6", "Sonnet 5.6"], ["claude-haiku-5-5", "Haiku 5.5"], ["claude-opus-5-5", "Opus 5.5", "Bản trước"]]
GEMINI = [["gemini", "Mặc định"], ["gemini:pro", "Pro"], ["gemini:flash", "Flash"]]
DOI = ", hoặc đổi AI ở ô chọn dưới khung chat" if len(aiconnect.AI) > 1 else ""
CARRY = 40000   # số chữ tối đa của phần trước khi chuyển sang AI khác


def models() -> dict:
    """Danh sách model từng AI. GPT đọc từ danh sách Codex tự cập nhật theo tài khoản."""
    try:
        L = json.loads((HOME / ".codex/models_cache.json").read_text()).get("models") or []
        gpt = [["gpt:" + m["slug"], m.get("display_name") or m["slug"]] for m in L if m.get("visibility") == "list"]
    except Exception:  # noqa: BLE001
        gpt = []
    L = {"claude": CLAUDE, "gpt": [["gpt", "Mặc định"], *gpt], "gemini": GEMINI}
    return {k: L[k] for k in aiconnect.AI}


def ai_of(model: str) -> str:
    a = (model or "").split(":")[0]
    return a if a in ("gpt", "gemini") else "claude"


def full(model: str) -> str:
    """Phiên cũ lưu "" hoặc tên tắt (opus, sonnet, haiku) → mã đầy đủ trong CLAUDE."""
    if ai_of(model) != "claude" or any(model == x[0] for x in CLAUDE):
        return model
    return next((x[0] for x in CLAUDE if model and f"-{model}-" in x[0]), CLAUDE[0][0])


def valid(model: str) -> bool:
    return any(model == x[0] for L in models().values() for x in L)


def pick(model: str) -> str:
    """Model cho phiên mới: đúng model anh chọn; AI đó chưa nối thì lấy AI đầu tiên đang nối."""
    model = full(model)
    if valid(model) and aiconnect.on(ai_of(model)):
        return model
    return next(({"claude": CLAUDE[0][0]}.get(i, i) for i in aiconnect.AI if aiconnect.on(i)), CLAUDE[0][0])


def system(ai: str, sysmsg: str) -> str:
    if ai == "claude":
        return sysmsg
    s = sysmsg.replace(" (một giao diện đặt trên phiên Claude Code này)", "")
    quyen = ("Bạn chạy lệnh và sửa file được trong Growth Engine và thư mục thành phẩm. Lệnh bị chặn vì quyền thì nói rõ lệnh nào, để anh chuyển sang Claude làm bước đó."
             if ai == "gpt" else "Bạn đọc và sửa được file, KHÔNG chạy được lệnh. Việc cần chạy lệnh thì nói anh chuyển sang Claude hoặc GPT.")
    return (s + f"\n- Bạn là {NAME[ai]}. {quyen}\n- Hồ sơ từng dự án: {ROOT}/projects/<mã>/brand/brand.md, mở đúng file khi việc cần. "
            f"Quy trình làm từng loại nội dung: {ROOT}/growth-engine/skills/<tên>/SKILL.md, việc khớp thì đọc và làm theo.")


def carry(c: dict, ai: str, has: bool) -> str:
    """Phần của phiên mà AI này chưa đọc. Phiên cũ (trước 21/12) chưa có sổ seen: Claude đã đọc hết."""
    ms = c["msgs"][:-1]
    frm = (c.get("seen") or {}).get(ai, len(ms) if ai == "claude" and has else 0) if has else 0
    L = [f"{'Anh' if m['role'] == 'user' else NAME.get(m.get('ai') or 'claude')}: {(m.get('text') or '').strip()}" for m in ms[frm:] if m["role"] in ("user", "assistant") and (m.get("text") or "").strip()]
    if not L:
        return ""
    t = "\n\n".join(L)
    return ("[Phần trước của phiên này anh làm cùng AI khác. Đọc để nắm việc, đừng trả lời lại.]\n" + ("…" if len(t) > CARRY else "") + t[-CARRY:]
            + "\n[Hết phần trước. Tin mới của anh:]\n\n")


def build(c: dict, ai: str, sysmsg: str, text: str) -> tuple[list, str, dict, Path]:
    """GPT, Gemini: (lệnh, chữ gửi qua stdin, biến môi trường, thư mục chạy)."""
    sid = (c.get("sids") or {}).get(ai) or ""
    s = system(ai, sysmsg)
    h = hashlib.md5(s.encode()).hexdigest()
    text = chatskill.ghep(carry(c, ai, bool(sid)), text, ai)
    if not sid or (c.get("sysh") or {}).get(ai) != h:   # hai CLI này không nhận lời dặn riêng từng lượt: gửi lúc đầu và khi nội dung đổi
        text = f"<huong_dan>\n{s}\n</huong_dan>\n\n{text}"
        c.setdefault("sysh", {})[ai] = h
    m = c.get("model", "").partition(":")[2]
    env = dict(os.environ)
    if ai == "gpt":
        return ([llm._exe("codex"), "exec", "--json", "--skip-git-repo-check", "--sandbox", "workspace-write", "-c", "sandbox_workspace_write.network_access=true",
                 "-C", str(ROOT), "--add-dir", str(PRJ.XUAT), *(["-m", m] if m else []), *(["resume", sid] if sid else []), "-"], text, env, ROOT)
    env["GEMINI_API_KEY"] = aiconnect.gemini_key()
    return ([llm._exe("gemini"), "--output-format", "stream-json", "--approval-mode", "auto_edit", "--include-directories", str(PRJ.XUAT),
             *(["-m", m] if m else []), *(["--resume", sid] if sid else [])], text, env, ROOT)


def why(ai: str, err: str) -> str:
    """Lỗi hay gặp của CLI → câu anh hiểu được và biết làm gì."""
    if re.search(r"sign in again|log out and sign in|not logged in|401 Unauthorized|API.?key not valid|API_KEY_INVALID|Please run /login|authentication_error", err, re.I):
        aiconnect.expired(ai)
        return f"{NAME[ai]} chưa đăng nhập được: {'khoá API không còn dùng được' if ai == 'gemini' else 'lần đăng nhập trên máy đã hết hạn'}. Anh mở Cài đặt → Tài khoản AI để nối lại{DOI}."
    if re.search(r"usage limit|rate.?limit|quota|RESOURCE_EXHAUSTED", err, re.I):
        return f"{NAME[ai]} đang hết lượt dùng{DOI or ", anh chờ tới giờ làm mới rồi nhắn tiếp"}. ({err[:160]})"
    return err


def _add(rd, kind: str, s: str) -> None:
    s = s.strip()
    if not s:
        return
    if kind == "tool":
        rd.steps.append(s)
    rd.blocks.append({"k": kind, "s": s})


def _short(s) -> str:
    return " ".join(str(s or "").split())[:110]


def take_gpt(rd, d: dict) -> None:
    t, it = d.get("type"), d.get("item") or {}
    k = it.get("type")
    if t == "thread.started":
        rd.sid = d.get("thread_id") or ""
    elif t == "item.started" and k == "command_execution":
        cmd = re.sub(r"^\S*/?(?:ba|z)?sh -l?c ", "", str(it.get("command") or "")).strip("'\"")
        _add(rd, "tool", "▸ " + _short(cmd))
    elif t == "item.completed":
        if k == "agent_message":
            _add(rd, "text", it.get("text") or "")
        elif k == "file_change":
            _add(rd, "tool", "✎ Sửa " + ", ".join(Path(x.get("path") or "").name for x in it.get("changes") or [])[:110])
        elif k == "web_search":
            _add(rd, "tool", "🌐 " + _short(it.get("query")))
        elif k == "mcp_tool_call":
            _add(rd, "tool", "• " + _short(it.get("tool")))
    elif t == "turn.completed":
        u = d.get("usage") or {}
        rd.use = {"in": u.get("input_tokens") or 0, "out": u.get("output_tokens") or 0}
        rd.res = {"result": next((b["s"] for b in reversed(rd.blocks) if b["k"] == "text"), ""), "is_error": False}
    elif t == "turn.failed":
        rd.res = {"result": (d.get("error") or {}).get("message") or "", "is_error": True}


def take_gemini(rd, d: dict) -> None:
    t = d.get("type")

    def flush():
        _add(rd, "text", rd.partial)
        rd.partial = ""
    if t == "init":
        rd.sid = d.get("session_id") or ""
    elif t == "message" and d.get("role") == "assistant":
        rd.partial += d.get("content") or ""
    elif t == "tool_use":
        flush()
        p = d.get("parameters") or {}
        _add(rd, "tool", "• " + _short(f"{d.get('tool_name')} {p.get('file_path') or p.get('path') or p.get('query') or p.get('pattern') or ''}"))
    elif t == "result":
        flush()
        u = d.get("stats") or {}
        rd.use = {"in": u.get("input_tokens") or 0, "out": u.get("output_tokens") or 0}
        bad = d.get("status") != "success"
        rd.res = {"result": (d.get("error") or {}).get("message") or "Gemini báo lỗi" if bad else next((b["s"] for b in reversed(rd.blocks) if b["k"] == "text"), ""), "is_error": bad}
