"""Khung chat với Claude ngay trong Growth Engine (thanh bên → 💬 Chat với Claude).

Mỗi cuộc trò chuyện = 1 phiên Claude CLI (claude -p … --session-id / --resume), nên Claude nhớ các câu trước.
Từ 22/11/2026: FULL QUYỀN như phiên Claude Code ngoài terminal (sửa file, chạy lệnh Bash, tìm web…), --permission-mode bypassPermissions.
Claude chạy thành tiến trình TÁCH RIÊNG (phiên riêng, start_new_session) và ghi stream-json ra data/chat/<id>.out,
nên máy chủ khởi động lại (kể cả do chính Claude kickstart) thì lượt đang chạy vẫn sống, máy chủ mới đọc tiếp.
Lưu ở data/chat/<id>.json: {id, pid, sid, title, busy, run: {pid, out, t0}, live: [bước đang làm], msgs: [{role, text, t, secs?, steps?}]}
"""
from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import radar  # noqa: E402
import project as PRJ  # noqa: E402
import hoso
import khung  # noqa: E402
import llm as LLM  # noqa: E402
import aiconnect  # noqa: E402
import chatai  # noqa: E402
import chatskill  # noqa: E402

DIR = radar.DATA / "chat"
TIMEOUT = 45 * 60
_lock = threading.Lock()
PAGES = {"index.html": "Reels (reel đối thủ, bóc nội dung, clone, render)", "long.html": "Long form (video dài YouTube của đối thủ, mổ xẻ, bản nháp kịch bản)",
         "posts.html": "Bài đăng Facebook (bài ảnh của mình và của đối thủ)", "mine.html": "Kênh của mình (tăng trưởng Trang Facebook theo Insights: mục tiêu, follow/ngày, nội dung kéo follow, bình luận, lịch đăng)", "plan.html": "Kế hoạch nội dung", "educate.html": "Bài giảng 3 phút (1 bài = 1 khái niệm, script chia đoạn MẶT / MINH HOẠ, dữ liệu projects/<mã dự án>/educate.json, luật projects/<mã dự án>/skills/educate-pure.md)", "patterns.html": "Pattern Viral", "hashtag.html": "Hashtag"}

SYSTEM = """Bạn đang trả lời trong khung chat của Growth Engine, công cụ chạy trên máy của người dùng (thư mục {root}). {nguoi}
CÁCH TRẢ LỜI (ngắn gọn, trọng tâm; khung chat hẹp ~450px):
- Dòng đầu = kết luận / câu trả lời luôn, in đậm ý chính. Không chào, không nhắc lại câu hỏi, không "Dạ", không rào đón.
- Sau đó tối đa 5 gạch đầu dòng, mỗi dòng 1 ý, có con số cụ thể nếu có. Mặc định dưới 120 từ; chỉ dài hơn khi anh xin chi tiết / kế hoạch đầy đủ.
- Không bảng trừ khi so ≥3 mục; bảng tối đa 3 cột. Không tiêu đề lớn (#). Không lặp lại số anh đã thấy trên trang trừ khi cần để lập luận.
- Đã sửa/chạy gì: 1 dòng "Đã làm: <file> — <đổi gì>", 1 dòng "Đã kiểm: <cách>". Không kể từng bước (giao diện đã hiện các bước).
- Cần anh quyết thì hỏi 1 câu cuối, đưa sẵn lựa chọn em khuyên. Có việc tiếp theo rõ ràng thì kết bằng 1 dòng "→ Tiếp: …".
Dự án đang mở: "{name}" (mã {pid}). Trang anh đang xem: {page}.
Nơi tìm thông tin (dùng Read / Glob / Grep, đừng đoán):
- Kênh của chính anh (định vị, người xem, trụ cột nội dung, mục tiêu): mục "mine" trong projects/{pid}/project.json; số liệu theo dõi kênh theo ngày: data/mine/{pid}.json
- Kho nội dung dùng chung (ngách, xu hướng, công thức kể chuyện, thị trường, nguồn tư liệu, luật kiếm tiền): library/*.md; mục anh đã gán cho dự án: data/library_picks.json; bộ thư viện motion: resources/*.md
- Mô tả và luật của dự án: projects/{pid}/project.json, spec.md, README.md, skills/*.md, competitors.txt
- Reel đã lấy và bản clone: data/db.json, data/clone/<mã reel>/
- Video dài: data/long/<kênh>.json; bản mổ xẻ, chấm điểm, bản nháp kịch bản: data/long/teardown/<id video>/*.md
- Bài đăng ảnh: data/posts/{pid}/
- Mã nguồn của tool: tools/*.py, tools/*.html, giao diện: web/src, radar.py
Bạn có FULL QUYỀN như phiên Claude Code ngoài terminal: đọc/sửa file, chạy lệnh Bash, tìm web. Anh nhờ gì thì LÀM LUÔN, xong báo ngắn đã đổi gì ở file nào, đã kiểm thế nào.
Luật an toàn (bắt buộc):
- Trước khi ghi đè file dữ liệu/cấu hình (projects/*, data/*.json, plan.json, gtm.md…) chép bản cũ sang data/tmp/<tên>.before_<việc>.
- HỎI anh trước (không tự làm): xoá file/thư mục, git commit/push, đăng bài/gửi tin ra ngoài, tiêu credit ElevenLabs hay dịch vụ trả phí, phủ hình lên cảnh quay.
- File plan.json, db.json có thể đang được máy chủ ghi: đọc lại ngay trước khi ghi, ghi một lần, JSON indent 1, ensure_ascii=False.
- Sửa giao diện: web/src (tự nạp lại); sửa tools/*.py của máy chủ thì CUỐI CÙNG mới chạy `launchctl kickstart -k gui/$(id -u)/com.growthengine.serve` (lượt chat này vẫn sống qua lần khởi động lại).
- Lệnh chạy lâu (render, tải video) thì chạy nền, ghi log, báo anh chỗ xem tiến độ.
Ngoài ra bạn vẫn đưa được thẻ "Làm luôn" để anh bấm. Chỉ có 4 loại thẻ, mỗi thẻ 1 dòng riêng, đúng cú pháp (mã reel lấy từ bối cảnh hoặc data/db.json, không bịa):
[[LÀM: fix | <mã reel> | <góp ý cụ thể 1 dòng, có mốc [m:ss] nếu biết>]]   → Claude sửa video theo góp ý rồi xuất lại
[[LÀM: render | <mã reel>]]   → xuất lại video
[[LÀM: approve | <mã reel>]]   → duyệt video (sang Chờ đăng)
[[LÀM: scan]]   → quét lại toàn bộ đối thủ của dự án
Chỉ đưa thẻ khi việc đó cần anh duyệt rồi mới chạy (vd xuất lại video); tối đa 3 thẻ mỗi câu trả lời. Không có thẻ xoá.
Không bịa số liệu: con số nào cũng phải đọc từ file. Không tìm thấy thì nói là không tìm thấy."""


# Trang chat lớn /app/chat (16/12/2026): như phiên terminal, không ép ngắn 120 từ, dùng chung bộ nhớ của anh (cwd = thư mục nhà)
SYSTEM_MAIN = """Người dùng đang nói chuyện với bạn qua trang Chat trong Growth Engine (một giao diện đặt trên phiên Claude Code này), không nhìn thấy terminal. {nguoi}
- Growth Engine nằm ở {root}. Dữ liệu từng dự án: {root}/projects/<mã>/ (project.json, spec.md, skills/*.md).
- {proj}
- BẢN ĐỒ mọi dự án (thư mục, kịch bản, tập video + trạng thái, file thành phẩm, phiên chat khác): {root}/data/chat/ban-do.md, máy vừa cập nhật. Việc dính tới dự án thì đọc bản đồ trước rồi mở đúng file, đừng đoán. Anh cho phép đọc toàn bộ dữ liệu các dự án.
- Anh nhờ làm / sắp lại CẤU TRÚC DỰ ÁN: đọc project.json, README, spec, kịch bản, thư mục thành phẩm thật → nói ngắn đang có gì, trùng hay thiếu gì → đề xuất cây thư mục + việc chuyển file cụ thể → chờ anh đồng ý mới chuyển hay đổi tên. File đang được project.json hoặc mã nguồn trỏ tới thì sửa luôn đường dẫn ở đó. Tạo thư mục/file mới thì làm được luôn.
- Trang hiện được markdown: đoạn, danh sách, bảng, khối mã, link. Anh đọc được cả chữ bạn viết giữa các bước.
- Cần anh quyết thì hỏi bằng chữ ở cuối câu trả lời rồi dừng lượt; trang này không có hộp chọn. Anh nhắn tiếp thì phiên chạy tiếp.
- Tệp anh đính kèm được ghi đường dẫn ở cuối tin nhắn, dùng Read để xem (cả ảnh).
- HỎI anh trước: xoá file/thư mục, git commit/push, gửi tin ra ngoài, đăng bài (riêng hẹn giờ Facebook: tin của anh đã bảo hẹn thì làm luôn, xem XƯỞNG SẢN XUẤT bên dưới), tiêu credit dịch vụ trả phí, phủ hình lên cảnh quay. Trước khi ghi đè file dữ liệu (projects/*, data/*.json) thì chép bản cũ sang {root}/data/tmp/.
- Hết lượt là tiến trình này thoát: lệnh cần chạy lâu hơn lượt trả lời thì tách hẳn (nohup … &, ghi log) và báo anh chỗ xem.
- Sửa tools/*.py của máy chủ thì cuối cùng mới chạy `launchctl kickstart -k gui/$(id -u)/com.growthengine.serve`; lượt này vẫn sống qua lần khởi động lại."""
MAIN_TIMEOUT = 3 * 3600
LIVE: dict = {}   # lượt đang chạy: {cid: {blocks, partial}}, chỉ để trong RAM (mất thì đọc lại từ file .out)


def cwd_of(c: dict) -> Path:
    return Path(c.get("cwd") or ROOT)


def _file(cid: str) -> Path:
    return DIR / f"{re.sub(r'[^A-Za-z0-9-]', '', cid)}.json"


def get(cid: str) -> dict:
    try:
        return json.loads(_file(cid).read_text())
    except Exception:
        return {}


def _save(c: dict) -> None:
    DIR.mkdir(parents=True, exist_ok=True)
    tmp = _file(c["id"]).with_suffix(".tmp")
    tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1))
    tmp.replace(_file(c["id"]))


def listing(pid: str) -> list[dict]:
    import chatten
    out = []
    for f in DIR.glob("*.json") if DIR.is_dir() else []:
        try:
            c = json.loads(f.read_text())
        except Exception:
            continue
        if c.get("pid") == pid and c.get("msgs"):
            out.append({"id": c["id"], "title": chatten.ten(c), "t": c["msgs"][-1]["t"], "n": len(c["msgs"])})
    return sorted(out, key=lambda c: -c["t"])[:30]


def context(pid: str, ctx: dict | None) -> str:
    """Bối cảnh trang gửi kèm câu hỏi: video đang mở trong khung điện thoại + tab + điểm máy soát, để Claude trả lời đúng video."""
    key = str((ctx or {}).get("key") or "")
    mine = (ctx or {}).get("mine")
    if isinstance(mine, dict) and not key:   # trang Kênh của mình: số anh đang nhìn thấy
        L = [f"Anh đang xem trang Kênh của mình · {mine.get('channel', '')}, kỳ {mine.get('period', '')}",
             f"follow hiện có {mine.get('followers')}, mục tiêu {mine.get('goal')} trước {mine.get('goal_date')}, cần {mine.get('need_per_day')}/ngày, đang đạt {mine.get('pace7')}/ngày (TB 7 ngày)"]
        if mine.get("todo"):
            L.append("việc trang đang gợi ý: " + " | ".join(str(x) for x in mine["todo"][:7]))
        return "[Bối cảnh, anh không gõ dòng này] " + "; ".join(L) + "\n\n"
    scr = (ctx or {}).get("script")
    if isinstance(scr, dict) and scr.get("file") and not key:   # trang Kịch bản quay (05/12): anh đang đọc / đang quay
        f = str(scr["file"]).replace("..", "")
        return (f"[Bối cảnh, anh không gõ dòng này] Anh đang {'QUAY (Chế độ quay, đang đọc trước camera)' if scr.get('rec') else 'xem'} kịch bản "
                f"projects/{pid}/{f}" + (f", đang ở cụm \"### {scr.get('cum')}\"" if scr.get("cum") else "") + ". "
                "Sửa thẳng file đó, trang tự cập nhật sau 2 giây. Giữ định dạng: \"## đoạn\", \"### nhãn cụm\", lời nói mỗi hơi một dòng \"> \", **đậm** chỗ nhấn, \"[...]\" ghi chú hình, ⏸ cuối cụm. "
                "Anh nhờ thêm KEY thì ghi 1 dòng \"🔑 key 1 · key 2\" ngay dưới nhãn cụm (trước các dòng \"> \"), key ngắn 1–5 chữ, giữ đúng chữ anh nói. "
                "Dòng \"💬 «đoạn» — góp ý\" là góp ý anh tô trên trang: sửa đúng đoạn đó theo góp ý rồi XOÁ dòng 💬 ấy. "
                "Đang quay thì trả lời thật ngắn (1–2 câu), sửa ngay không hỏi lại, theo luật 4 thông tin và luật viết của dự án.\n\n")
    edu = (ctx or {}).get("edu")
    if isinstance(edu, dict) and not key:   # trang Bài giảng 3 phút: bài đang mở
        return (f"[Bối cảnh, anh không gõ dòng này] Anh đang mở bài giảng #{edu.get('id')} \"{edu.get('concept')}\" ({edu.get('status')}), "
                f"script ≈ {edu.get('secs')} giây, {edu.get('jargon')} từ khó, {edu.get('long')} câu dài; bài nằm trong projects/{pid}/educate.json (items id={edu.get('id')}, segs: t face|illus, say, show, clip); "
                f"luật viết projects/{pid}/skills/educate-pure.md. Sửa script thì ghi thẳng vào educate.json.\n\n")
    if not key:
        return ""
    try:
        import studio
        v = radar.load_db()["videos"].get(key) or {}
        s = studio.state(key)
    except Exception:
        return ""
    tabs = {"act": "Làm bài", "rev": "Duyệt & sửa", "pub": "Đăng", "ana": "Phân tích", "ver": "Phiên bản", "files": "Tệp"}
    L = [f"Anh đang mở video mã {key} (@{v.get('account', '')}: {' '.join(str(v.get('caption') or v.get('title') or '').split())[:120]})",
         f"tab {tabs.get(str(ctx.get('tab')), ctx.get('tab') or '?')}",
         f"thư mục bản của mình: data/clone/{key}/ (film.html, voice_report.json, gate.json, feedback.json, versions/)"]
    st = "đã đăng" if s.get("used") else "đã duyệt" if s.get("approved") else "chờ duyệt" if s.get("rendered") else "đã dựng, chưa xuất" if s.get("cloned") else "chưa dựng"
    L.append(f"trạng thái: {st}")
    g = s.get("gate") or {}
    if g.get("issues"):
        L.append("máy soát báo: " + " | ".join(x["text"] for x in g["issues"][:6]))
    return "[Bối cảnh, anh không gõ dòng này] " + "; ".join(L) + "\n\n"


def _step(b: dict) -> str:
    """1 dòng tóm tắt việc Claude đang làm (hiện trong khung chat lúc chờ)."""
    n, x = b.get("name") or "?", b.get("input") or {}
    rel = lambda f: str(f).replace(str(ROOT) + "/", "")
    if n == "Bash":
        return "⌘ " + " ".join(str(x.get("description") or x.get("command") or "").split())[:140]
    if n in ("Edit", "Write", "NotebookEdit"):
        return "✎ " + rel(x.get("file_path") or x.get("notebook_path") or "")
    if n == "Read":
        return "📄 " + rel(x.get("file_path") or "")
    if n in ("Grep", "Glob"):
        return "🔎 " + str(x.get("pattern") or "")[:80]
    if n in ("WebSearch", "WebFetch"):
        return "🌐 " + str(x.get("query") or x.get("url") or "")[:100]
    return "• " + n


class _Reader:
    """Đọc dần file stream-json của 1 lượt: steps = các bước (kiểu cũ), blocks = chữ và bước theo đúng thứ tự, partial = chữ đang gõ dở."""

    def __init__(self, out: Path, ai: str = "claude"):
        self.out, self.pos, self.buf = out, 0, b""
        self.ai, self.sid, self.use, self.quota = ai, "", {}, None   # sid: phiên phía GPT / Gemini; use: token; quota: hạn mức Claude báo kèm
        self.steps, self.blocks, self.partial, self.res = [], [], "", None

    def read(self) -> None:
        try:
            with open(self.out, "rb") as f:
                f.seek(self.pos)
                new = f.read()
        except OSError:
            return
        self.pos += len(new)
        lines = (self.buf + new).split(b"\n")
        self.buf = lines.pop()   # dòng cuối chưa viết xong thì để dành
        for ln in lines:
            try:
                d = json.loads(ln)
            except Exception:
                continue
            if isinstance(d, dict):
                {"gpt": chatai.take_gpt, "gemini": chatai.take_gemini}.get(self.ai, _Reader._take)(self, d)

    def _take(self, d: dict) -> None:
        sub = d.get("parent_tool_use_id")   # việc của trợ lý phụ: chỉ lấy bước, không lấy lời
        if d.get("type") == "stream_event" and not sub:
            x = (d.get("event") or {})
            if x.get("type") == "content_block_delta" and (x.get("delta") or {}).get("type") == "text_delta":
                self.partial += x["delta"].get("text") or ""
            elif x.get("type") == "message_start":
                self.partial = ""
        elif d.get("type") == "assistant":
            for b in (d.get("message") or {}).get("content") or []:
                if b.get("type") == "tool_use":
                    st = _step(b)
                    self.steps.append(st)
                    self.blocks.append({"k": "tool", "s": st})
                elif b.get("type") == "text" and not sub and (b.get("text") or "").strip():
                    self.blocks.append({"k": "text", "s": b["text"].strip()})
                    self.partial = ""
        elif d.get("type") == "rate_limit_event":
            self.quota = d.get("rate_limit_info")
        elif d.get("type") == "result":
            if not d.get("is_error") and not d.get("num_turns") and not (d.get("result") or "").strip():
                return   # 26/12/2026: mở lại phiên còn việc nền dở, Claude in 1 kết quả rỗng (0 bước) rồi mới làm thật; coi là xong thì trang báo "dừng" oan
            self.res = d
            u = d.get("usage") or {}
            self.use = {"in": sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")), "out": u.get("output_tokens") or 0}


def _alive(p: int | None) -> bool:
    if not p:
        return False
    try:
        os.kill(p, 0)
    except OSError:
        return False
    try:   # tiến trình đã chết nhưng chưa được dọn (zombie) thì coi như chết
        return os.waitpid(p, os.WNOHANG) == (0, 0)
    except ChildProcessError:
        return True


def _watch(cid: str) -> None:
    """25/12/2026: ổ đầy làm hỏng 1 lần ghi thì chờ rồi theo dõi tiếp, không để phiên kẹt mãi ở "đang làm"."""
    while True:
        try:
            return _watch1(cid)
        except OSError as e:
            print("watch", cid, type(e).__name__, str(e)[:200], flush=True)
            time.sleep(5)


def _watch1(cid: str) -> None:
    """Theo dõi 1 lượt đang chạy: cập nhật các bước, xong thì ghi câu trả lời. Chạy được cả sau khi máy chủ khởi động lại."""
    rd = None
    while True:
        c = get(cid)
        run = c.get("run") or {}
        if not c.get("busy") or not run:
            return
        out = DIR / run["out"]
        if rd is None or rd.out != out:
            ai = run.get("ai") or "claude"
            rd = _Reader(out, ai)
        alive = _alive(run.get("pid"))   # hỏi trước khi đọc: tiến trình vừa thoát thì lần đọc này chắc chắn đủ
        rd.read()
        steps, res = list(rd.steps), rd.res
        LIVE[cid] = {"blocks": rd.blocks[-400:], "partial": rd.partial}
        lim = c.get("timeout") or TIMEOUT   # 15/12: lượt "Claude sửa video" ở Duyệt tất cả được lâu hơn (có render)
        over = time.time() - run.get("t0", time.time()) > lim
        if res is None and alive and not over:
            if steps != c.get("live"):
                with _lock:
                    c = get(cid); c["live"] = steps; _save(c)
            time.sleep(0.5)
            continue
        if over and alive:
            stop(cid, f"Quá {lim // 60} phút, em đã dừng lượt này.")
            return
        text, err = "", ""
        if res is not None:
            text = (res.get("result") or "").strip()
            if res.get("is_error"):
                err, text = text or f"{chatai.NAME[ai]} báo lỗi", ""
        if not text and not err:
            err = (c.get("stopmsg") or "") or " ".join(((DIR / (run["out"] + ".err")).read_text(errors="replace") if (DIR / (run["out"] + ".err")).exists() else "").split())[-400:] or f"{chatai.NAME[ai]} dừng mà không trả lời"
        if err and err != c.get("stopmsg"):
            err = chatai.why(ai, err)
        aiconnect.used(ai, rd.use, rd.quota)
        if c.get("main") or co_khay(c["msgs"][-1].get("page") or ""):   # tệp làm xong mà quên đưa vào khay thì máy tự đưa, anh không phải đi tìm file. 21/12: cả Chat nhanh
            try:
                import chatkit
                chatkit.vot(cid, out, run.get("t0") or time.time(), text)
            except Exception as e:
                print("vot", cid, type(e).__name__, str(e)[:200], flush=True)
        with _lock:
            c = get(cid)
            if not c.get("busy"):
                return
            c.update(busy=False, live=[], run={}, started=c.get("started") or bool(text))
            c.pop("stopmsg", None)
            m = {"role": "assistant" if text else "error", "text": text or err, "t": int(time.time()),
                 "secs": round(time.time() - run.get("t0", time.time())), "steps": steps[-60:], "ai": ai}
            if True:   # giữ cả lời giữa chừng, kể cả lượt bị dừng. 22/12: cả khung chat nhanh (cùng cách hiện với trang chat lớn)
                bl = rd.blocks[-400:] + ([{"k": "text", "s": rd.partial.strip()}] if rd.partial.strip() else [])
                if text and not any(b["k"] == "text" and b["s"] == text for b in bl):
                    bl.append({"k": "text", "s": text})
                m["blocks"] = bl
            c["msgs"].append(m)
            if rd.sid:
                c.setdefault("sids", {})[ai] = rd.sid
            if rd.sid or (ai == "claude" and _has_session(c["sid"])):   # AI này đã đọc tới đây
                c.setdefault("seen", {})[ai] = len(c["msgs"])
            _save(c)
        LIVE.pop(cid, None)
        _pump(cid)
        import chatten   # đặt tên phiên theo việc + dòng "đang tới đâu" (24/12/2026)
        chatten.ngam(cid)
        return


def _has_session(sid: str) -> bool:
    """Phiên đã có trên máy chưa. Lượt đầu bị dừng giữa chừng vẫn để lại phiên, gọi lại bằng --session-id là Claude báo trùng."""
    return any((Path.home() / ".claude/projects").glob(f"*/{sid}.jsonl"))


def _pump(cid: str) -> None:
    """Lượt vừa xong: có tin anh nhắn thêm lúc chờ thì gộp lại gửi luôn."""
    with _lock:
        c = get(cid)
        q = c.get("queue") or []
        if not q or c.get("busy"):
            return
        k = next((i for i, x in enumerate(q) if i and chatskill.tach(x["text"])[0]), len(q))   # lệnh /skill phải đứng đầu tin: mỗi lệnh 1 lượt riêng
        q, c["queue"] = q[:k], q[k:]
        pg = "chat" if c.get("main") else next((m.get("page") or "" for m in reversed(c["msgs"]) if m.get("role") == "user"), "")   # khung nhanh: giữ trang để còn khay
        text = _push(c, "\n\n".join(x["text"] for x in q if x["text"]), [f for x in q for f in x.get("files") or []], pg)
    threading.Thread(target=_run, args=(cid, text, pg), daemon=True).start()


def _push(c: dict, text: str, files: list, page: str = "chat") -> str:
    """Ghi tin của anh vào phiên, đặt trạng thái bận, trả về nguyên văn gửi Claude (kèm đường dẫn tệp). Gọi khi đang giữ _lock."""
    m = {"role": "user", "text": text, "t": int(time.time()), "page": page}
    if files:
        m["files"] = files
    c["busy"] = True
    c["msgs"].append(m)
    _save(c)
    if not files:
        return text
    return (text or "Anh gửi tệp này, em xem giúp anh.") + "\n\nTệp anh đính kèm:\n" + "\n".join(_fline(f) for f in files)


def new_empty(title: str, pid: str = "") -> dict:
    """Phiên chưa có tin nào (quay video rồi gửi sang Remotion luôn)."""
    with _lock:
        c = {"id": uuid.uuid4().hex[:12], "pid": pid, "sid": str(uuid.uuid4()), "title": title, "msgs": [], "started": False, "t": int(time.time()),
             "main": True, "cwd": str(Path.home()), "model": "", "timeout": MAIN_TIMEOUT}
        _save(c)
        return c


def _fline(f: dict) -> str:
    if f.get("take"):   # video quay ngay trong phiên
        import chattake
        return chattake.prompt(f["take"])
    return f"- {f['path']}"


def send_main(text: str, cid: str, pid: str, model: str, files: list) -> dict:
    """Gửi từ trang /app/chat. Claude đang bận thì xếp hàng, xong lượt tự gửi."""
    text = text.strip()[:100000]
    if not text and not files:
        return {"error": "Chưa có nội dung"}
    with _lock:
        c = get(cid) if cid else {}
        if cid and not c:
            return {"error": "Không có phiên này"}
        if not c:
            title = " ".join(text.split())[:60] or files[0]["name"][:60]
            c = {"id": uuid.uuid4().hex[:12], "pid": pid if pid in PRJ.ids() else "", "sid": str(uuid.uuid4()), "title": title, "msgs": [], "started": False,
                 "main": True, "cwd": str(Path.home()), "model": chatai.pick(model), "timeout": MAIN_TIMEOUT}
        if chatai.ai_of(c.get("model") or "") not in aiconnect.AI:   # phiên cũ chọn AI đang ẩn: chuyển sang AI đang nối
            c["model"] = chatai.pick("")
        if (a_ := chatai.ai_of(c.get("model") or "")) and not aiconnect.on(a_):
            return {"error": f"{chatai.NAME[a_]} chưa kết nối. Bạn nối ở Cài đặt → Tài khoản AI{chatai.DOI}."}
        if c.get("busy"):
            c.setdefault("queue", []).append({"id": uuid.uuid4().hex[:8], "text": text, "files": files})
            _save(c)
            return {"id": c["id"], "queued": True}
        c.pop("arch", None)   # nhắn tiếp vào phiên đã lưu trữ thì đưa ra lại
        full = _push(c, text, files)
    threading.Thread(target=_run, args=(c["id"], full, "chat"), daemon=True).start()
    return {"id": c["id"]}


def co_khay(page: str) -> bool:
    """Chat nhanh nào có khay. Duyệt tất cả và Duyệt bản dựng có chỗ xem video riêng nên không đưa vào khay"""
    return page not in ("kho", "vreview")


def _run(cid: str, text: str, page: str) -> None:
    c = get(cid)
    main = bool(c.get("main"))
    tk = [f["take"] for f in (c["msgs"][-1].get("files") or []) if f.get("take")] if main else []
    if tk:   # video vừa quay còn đang chép lời: chờ xong mới gọi Claude
        import chattake
        n = len(c["msgs"])
        on = lambda: (lambda x: bool(x.get("busy")) and len(x.get("msgs") or []) == n)(get(cid))
        LIVE[cid] = {"blocks": [{"k": "tool", "s": "Đang chép lời và lấy khung hình video anh quay"}], "partial": ""}
        chattake.wait(tk, on)
        LIVE.pop(cid, None)
        if not on():   # anh bấm Dừng lúc chờ
            return
    if not main:
        text = chatskill.ghep("", text)
    first = not _has_session(c["sid"]) if main else not c.get("started")
    pn = (PRJ.load(c["pid"]).get("name") or c["pid"]) if c.get("pid") else ""
    sysmsg = SYSTEM_MAIN.format(root=ROOT, nguoi=hoso.dan_nguoi(), proj=f'Anh chọn dự án "{pn}" (mã {c["pid"]}) cho phiên này.' + khung.note(c["pid"]) + hoso.note(c["pid"]) if pn else "Anh chưa chọn dự án cho phiên này.") if main else SYSTEM.format(root=ROOT, nguoi=hoso.dan_nguoi(), name=PRJ.load(c["pid"]).get("name") or c["pid"], pid=c["pid"], page=PAGES.get(page, page or "không rõ")) + hoso.note(c["pid"])
    if main:   # chạy ở thư mục nhà nên Claude không tự nạp CLAUDE.md của app
        sysmsg += hoso.so_tay()
        import chattake
        import chatcut
        import chatkit
        import chatvo
        sysmsg += chattake.note(chatcut.src_of(cid) or cid) + chatcut.note(cid) + chatkit.note(cid) + chatvo.note(cid)
    elif co_khay(page):
        import chatkit
        sysmsg += "\n" + chatkit.quy_dinh(cid)
    # --plugin-dir: skill Growth Engine đi kèm app, máy mới không phải cài gói (29/12/2026)
    cmd = [LLM._exe("claude"), "-p", *([] if main else [text]), "--output-format", "stream-json", "--verbose", "--append-system-prompt", sysmsg,
           "--permission-mode", "bypassPermissions",
           "--include-partial-messages", "--plugin-dir", str(chatskill.GE), *(["--add-dir", str(ROOT)] if main else []), *(["--model", chatai.full(c.get("model") or "")] if main or c.get("model") else []),
           *(["--session-id", c["sid"]] if first else ["--resume", c["sid"]])]
    if main:
        try:
            import project_map
            project_map.refresh()
        except Exception:  # noqa: BLE001  — thiếu bản đồ thì Claude vẫn tự tìm được
            pass
    ai, env, cwd = chatai.ai_of(c.get("model") or "") if main else "claude", None, cwd_of(c)
    if ai != "claude":
        cmd, text, env, cwd = chatai.build(c, ai, sysmsg, text)
    elif main:
        text = chatskill.ghep(chatai.carry(c, ai, not first), text)
    name = f"{c['id']}.{int(time.time())}.out"
    DIR.mkdir(parents=True, exist_ok=True)
    try:
        if main:   # gửi qua stdin: tin dài hay mở đầu bằng "-" đều được
            (DIR / (name + ".in")).write_text(text)
        with open(DIR / name, "w") as fo, open(DIR / (name + ".err"), "w") as fe, open(DIR / (name + ".in") if main else os.devnull) as fi:
            p = subprocess.Popen(cmd, cwd=str(cwd), env=env, stdout=fo, stderr=fe, stdin=fi, start_new_session=True)
    except Exception as e:
        with _lock:
            c = get(cid); c.update(busy=False, live=[])
            c["msgs"].append({"role": "error", "text": f"Không bật được {chatai.NAME[ai]}: {type(e).__name__}: {str(e)[:300]}", "t": int(time.time())})
            _save(c)
        return
    with _lock:
        sysh = c.get("sysh"); c = get(cid); c["run"] = {"pid": p.pid, "out": name, "t0": time.time(), "ai": ai}; c.update({"sysh": sysh} if sysh else {}); c["live"] = []; _save(c)
    _watch(cid)


def stop(cid: str, msg: str = "Anh đã dừng lượt này.") -> dict:
    c = get(cid)
    run = c.get("run") or {}
    if not c.get("busy"):
        return {"error": "Không có lượt nào đang chạy"}
    with _lock:
        c = get(cid); c["stopmsg"] = msg; _save(c)
    try:
        os.killpg(run["pid"], signal.SIGTERM)   # cả nhóm: Claude và mọi lệnh nó đang chạy
    except Exception:
        pass
    if not run:
        with _lock:
            c = get(cid); c.update(busy=False, live=[]); c["msgs"].append({"role": "error", "text": msg, "t": int(time.time())}); _save(c)
    return {"ok": True}


def send(pid: str, page: str, text: str, cid: str = "", ctx: dict | None = None, timeout: int = 0, files: list | None = None, queue: bool = False) -> dict:
    """Khung chat nhanh + các trang tự mở phiên. 22/12/2026: gắn tệp được, Claude đang bận thì xếp hàng như trang chat lớn."""
    text, files = (text or "").strip()[:20000], files or []
    if not text and not files:
        return {"error": "Chưa có nội dung"}
    with _lock:
        c = get(cid) if cid else {}
        if c and c.get("busy") and not queue:   # Duyệt bản dựng, Kho: tự hỏi lại sau
            return {"error": "Claude đang trả lời câu trước, chờ một chút"}
        if c and c.get("busy"):
            c.setdefault("queue", []).append({"id": uuid.uuid4().hex[:8], "text": text, "files": files})
            _save(c)
            return {**c, "queued": True}
        if not c:
            c = {"id": uuid.uuid4().hex[:12], "pid": pid, "sid": str(uuid.uuid4()), "title": " ".join(text.split())[:60] or files[0]["name"][:60], "msgs": [], "started": False}
        if timeout:
            c["timeout"] = timeout
        c.pop("arch", None)
        full = _push(c, text, files, page)
    threading.Thread(target=_run, args=(c["id"], chatskill.ghep(context(c["pid"], ctx), full), page), daemon=True).start()
    return c


def recover() -> None:
    """Máy chủ vừa khởi động lại: lượt nào Claude còn chạy (tiến trình tách riêng) thì theo dõi tiếp; đã xong thì ghi câu trả lời."""
    for f in DIR.glob("*.json") if DIR.is_dir() else []:
        try:
            c = json.loads(f.read_text())
        except Exception:
            continue
        if not c.get("busy"):
            if c.get("queue"):
                _pump(c["id"])
            continue
        if c.get("run"):
            threading.Thread(target=_watch, args=(c["id"],), daemon=True).start()
        else:   # lượt kiểu cũ (chạy trong máy chủ) đã mất theo máy chủ
            c["busy"] = False
            c["msgs"].append({"role": "error", "text": "Máy chủ khởi động lại giữa chừng nên lượt này bị mất. Bạn gửi lại câu hỏi nhé.", "t": int(time.time())})
            _save(c)
