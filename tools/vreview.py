"""Duyệt bản dựng Remotion (02/12/2026): góp ý theo giây → Claude sửa → anh xác nhận → Duyệt & render → Kênh đăng.

Mỗi tập (project.json → vlog.episodes[]) có 1 sổ duyệt: data/review/<pid>/<ep>.json
  {"notes": [{id, comp, t, text, st, reply, at, fixed_at}], "state": "review|approved|rendering|done|error", "render": {msg, t, log}}
  st của góp ý: open (anh vừa ghi) · fixed (Claude đã sửa, chờ anh xem lại) · ok (anh xác nhận xong)
Nút "Duyệt & render" chỉ bật khi không còn góp ý open/fixed; xếp việc "eprender" cho thợ → chạy episode.render (vd render.sh),
xong thì thư mục episode.final có MP4 + ảnh bìa và Kênh đăng tự thấy.

Claude đọc / trả lời từ dòng lệnh:
    python3 tools/vreview.py notes <pid> <ep>            # góp ý còn mở
    python3 tools/vreview.py fixed <pid> <ep> <id> "<đã sửa gì>"
"""
from __future__ import annotations

import fcntl
import json
import subprocess
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import project as PRJ  # noqa: E402

DIR = ROOT / "data" / "review"


def episode(pid: str, ep: str) -> dict:
    e = next((x for x in (PRJ.load(pid).get("vlog") or {}).get("episodes") or [] if x.get("id") == ep), None)
    if not e:
        raise ValueError("Không có tập này trong dự án")
    return e


def _path(pid: str, ep: str) -> Path:
    if "/" in pid or "/" in ep or ".." in pid + ep:
        raise ValueError("Mã không hợp lệ")
    return DIR / pid / f"{ep}.json"


def _read(pid: str, ep: str) -> dict:
    try:
        return json.loads(_path(pid, ep).read_text())
    except Exception:
        return {"notes": [], "state": "review"}


def _edit(pid: str, ep: str, fn):
    f = _path(pid, ep)
    f.parent.mkdir(parents=True, exist_ok=True)
    with open(f.with_suffix(".lock"), "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        d = _read(pid, ep)
        out = fn(d)
        tmp = f.with_suffix(".tmp")
        tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1))
        tmp.replace(f)
        return out


PHONE = [("ig", "Instagram", "PhoneIG"), ("tt", "TikTok", "PhoneTikTok"), ("fb", "Facebook", "PhoneFB"), ("yt", "YouTube", "PhoneYT")]


def comps(e: dict) -> list[dict]:
    """Các composition cần duyệt của tập, theo thứ tự xem. Reel có thêm bản xem như trên điện thoại (<comp>Phone<nền tảng>),
    góp ý ghi trên bản điện thoại vẫn tính cho reel gốc (base)."""
    out = []
    if e.get("comp"):
        out.append({"id": e["comp"], "l": "Bản dài", "kind": "long", "base": e["comp"], "view": ""})
    for i, c in enumerate(e.get("shorts") or []):
        out.append({"id": c, "l": f"Reel {i + 1}", "kind": "reel", "n": i + 1, "base": c, "view": ""})
        if e.get("phone", True):
            out += [{"id": c + suf, "l": f"Reel {i + 1} · {name}", "kind": "reel", "n": i + 1, "base": c, "view": k} for k, name, suf in PHONE]
    return out   # ảnh bìa KHÔNG duyệt ở đây (03/12): tự render cùng "Duyệt & render", duyệt sau ở covers()


def covers(e: dict) -> list[dict]:
    """Ảnh bìa của tập + ảnh đã xuất trong thư mục thành phẩm ("00 …png", "01 …png"), chép vào data/thumbs/_covers để trang xem được."""
    import shutil
    cv, fin, out = e.get("covers") or [], Path(e.get("final") or "/khong-co"), []
    for i, c in enumerate(cv):
        num, img = f"{i:02d}", ""
        pic = next((x for x in sorted(fin.iterdir()) if x.suffix.lower() in (".png", ".jpg") and x.name.startswith(num + " ")), None) if fin.is_dir() else None
        if pic:
            dst = ROOT / "data" / "thumbs" / "_covers" / f"final-{e.get('id')}-{num}{pic.suffix.lower()}"
            if not dst.exists() or dst.stat().st_mtime < pic.stat().st_mtime:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(pic, dst)
            img = f"thumbs/_covers/{dst.name}?v={int(pic.stat().st_mtime)}"
        out.append({"id": c, "l": "Bìa 16:9" if i == 0 else f"Bìa reel {i}", "num": num, "img": img})
    return out


def get(pid: str, ep: str) -> dict:
    e = episode(pid, ep)
    d = _read(pid, ep)
    fin = Path(e.get("final") or "/khong-co")
    n_mp4 = len(list(fin.glob("*.mp4"))) if fin.is_dir() else 0
    st = d.get("state") or "review"
    if st == "rendering" and not _running(pid, ep):   # thợ chết giữa chừng
        st = "error"
    cst = d.get("covers") or ("pending" if st == "done" else "")
    try:
        cs = _chat_state(pid, ep, d)
    except Exception as x:
        cs = {"busy": False, "live": [], "msgs": [], "queued": 0, "err": f"{type(x).__name__}: {x}"[:200]}
    return {"ep": ep, "name": e.get("name") or ep, "comps": comps(e), "covers": covers(e), "covers_state": cst, "notes": d.get("notes") or [], "state": st,
            "render": d.get("render") or {}, "final": str(fin), "n_mp4": n_mp4, "can_render": bool(e.get("render")), "chat": cs}


def listing(pid: str) -> list[dict]:
    out = []
    for e in (PRJ.load(pid).get("vlog") or {}).get("episodes") or []:
        if not e.get("comp"):
            continue
        d = _read(pid, e["id"])
        src = [ROOT / e[k] for k in ("edl", "render") if e.get(k)] + [_path(pid, e["id"])]
        out.append({"t": max([f.stat().st_mtime for f in src if f.exists()] or [0]), "ep": e["id"], "name": e.get("name") or e["id"], "state": d.get("state") or "review",
                    "open": sum(1 for n in d.get("notes") or [] if n.get("st") == "open"),
                    "fixed": sum(1 for n in d.get("notes") or [] if n.get("st") == "fixed")})
    return sorted(out, key=lambda x: x["t"])   # tập đụng tới gần nhất ở cuối


def add(pid: str, ep: str, comp: str, t, text: str) -> dict:
    episode(pid, ep)
    text = (text or "").strip()[:2000]
    if not text:
        raise ValueError("Góp ý trống")
    n = {"id": uuid.uuid4().hex[:8], "comp": str(comp or "")[:80], "t": t if isinstance(t, (int, float)) else None,
         "text": text, "st": "open", "reply": "", "at": int(time.time())}

    def fn(d):
        d.setdefault("notes", []).append(n)
        if d.get("state") in ("done", "error", "approved"):
            d["state"] = "review"   # có góp ý mới thì quay lại vòng duyệt
    _edit(pid, ep, fn)
    return get(pid, ep)


def set_note(pid: str, ep: str, nid: str, st: str, reply: str | None = None) -> dict:
    if st not in ("open", "fixed", "ok", "del"):
        raise ValueError("Trạng thái không hợp lệ")

    def fn(d):
        ns = d.get("notes") or []
        n = next((x for x in ns if x["id"] == nid), None)
        if not n:
            raise ValueError("Không thấy góp ý này")
        if st == "del":
            ns.remove(n)
            return
        n["st"] = st
        if reply is not None:
            n["reply"] = str(reply)[:2000]
        if st == "fixed":
            n["fixed_at"] = int(time.time())
    _edit(pid, ep, fn)
    return get(pid, ep)


def _running(pid: str, ep: str) -> bool:
    import jobs
    return any(j.get("kind") == "eprender" and j.get("key") == f"eprender:{pid}:{ep}" for j in jobs.all_jobs())


def approve(pid: str, ep: str) -> dict:
    e = episode(pid, ep)
    if not e.get("render"):
        raise ValueError("Tập này chưa có lệnh render (project.json → render)")
    d = _read(pid, ep)
    left = [n for n in d.get("notes") or [] if n.get("st") in ("open", "fixed")]
    if left:
        raise ValueError(f"Còn {len(left)} góp ý chưa xong, xác nhận hết rồi mới render")
    if _running(pid, ep):
        raise ValueError("Đang render rồi")
    import jobs
    jobs.enqueue("eprender", f"eprender:{pid}:{ep}", pid=pid, ep=ep)

    def fn(d):
        d["state"] = "rendering"
        d["render"] = {"msg": "Đang chờ thợ…", "t": int(time.time())}
    _edit(pid, ep, fn)
    return get(pid, ep)


def run(pid: str, ep: str) -> None:
    """Thợ gọi: chạy lệnh render của tập, ghi tiến độ (các dòng '== …' của script) vào sổ."""
    e = episode(pid, ep)
    cmd = ROOT / e["render"]
    log = DIR / pid / f"{ep}.render.log"
    log.parent.mkdir(parents=True, exist_ok=True)

    def say(msg, state=None):
        def fn(d):
            d["render"] = {**(d.get("render") or {}), "msg": msg, "t": int(time.time())}
            if state:
                d["state"] = state
        _edit(pid, ep, fn)
    say("Đang render…", "rendering")
    with open(log, "w") as lf:
        p = subprocess.Popen(["/bin/zsh", str(cmd)], cwd=str(ROOT), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, stdin=subprocess.DEVNULL)
        for ln in p.stdout:
            lf.write(ln); lf.flush()
            if ln.startswith("=="):
                say("Xong: " + ln.strip("= \n"))
        rc = p.wait()
    if rc:
        say(f"Render lỗi (mã {rc}), xem {log.name}", "error")
        raise RuntimeError(f"render lỗi {rc}")
    try:   # 03/12: reel 9:16 → Video ngắn · Chờ đăng (tools/ep_shorts.py); bản dài vẫn ở Kênh đăng
        import ep_shorts
        nr = len(ep_shorts.publish(pid, ep))
    except Exception as x:
        print("ep_shorts:", x); nr = 0
    say(f"Đã render xong: {nr} reel vào Video ngắn · Chờ đăng, bản dài sang Đăng video dài (duyệt → bìa → tiêu đề)" if nr else "Đã render xong, bản dài ở Đăng video dài", "done")

    def fn(d):
        d["covers"] = "pending"   # thanh bên báo "Ảnh bìa chờ duyệt"
    _edit(pid, ep, fn)


def covers_ok(pid: str, ep: str, ok: bool = True) -> dict:
    episode(pid, ep)

    def fn(d):
        d["covers"] = "ok" if ok else "pending"
    _edit(pid, ep, fn)
    return get(pid, ep)


def pending_covers(pid: str) -> int:
    """Số tập đã render xong mà ảnh bìa chưa duyệt (badge thanh bên)."""
    n = 0
    for e in (PRJ.load(pid).get("vlog") or {}).get("episodes") or []:
        if e.get("covers"):
            d = _read(pid, e["id"])
            n += d.get("state") == "done" and d.get("covers", "pending") == "pending"
    return n


def fail(key: str, msg: str) -> None:
    _, pid, ep = key.split(":", 2)

    def fn(d):
        d["state"] = "error"
        d["render"] = {**(d.get("render") or {}), "msg": "Render lỗi: " + msg[:200], "t": int(time.time())}
    _edit(pid, ep, fn)


# ───────── 15/12 (anh: "cần cơ chế chat liên tục, panel duyệt bản dựng là nơi gửi chat, auto gửi vào session để cắt liên tục")
# Mỗi tập 1 phiên Claude Code full quyền (tools/chat.py, --resume nên nhớ các lần trước). Anh gõ góp ý ở panel → ghi thành góp ý
# (giữ sổ cũ) + gửi ngay vào phiên. Claude đang làm thì tin XẾP HÀNG; lượt trước xong là tự gửi gộp các tin chờ (thread canh + get() khi panel hỏi).
CHAT_MIN = 60
_waiting: set = set()


def _mm(t) -> str:
    return f"{int(t // 60)}:{int(t % 60):02d}" if isinstance(t, (int, float)) else ""


def _prompt(pid: str, ep: str, e: dict, ns: list, first: bool) -> str:
    gy = "\n".join(f"- [{n['id']}] {n.get('comp') or ''}{' ở ' + _mm(n.get('t')) if n.get('t') is not None else ''}: {n['text']}" for n in ns)
    if not first:
        return f"[Duyệt bản dựng · {e.get('name') or ep}] Anh góp ý tiếp (mốc = giờ trong composition anh đang xem ở Studio, bản MỚI NHẤT):\n{gy}\n\nSửa như các lần trước, xong đánh dấu từng góp ý bằng `python3 tools/vreview.py fixed {pid} {ep} <id> \"<đã sửa gì>\"`. Không render."
    return f"""[Duyệt bản dựng · chat liên tục] Anh đang duyệt tập "{e.get('name') or ep}" (dự án {pid}, mã tập {ep}) trong Remotion Studio (http://127.0.0.1:3030, composition gốc {e.get('comp')}) và gửi góp ý qua ô chat của bảng Duyệt bản dựng. Phiên này dành riêng cho tập này, anh sẽ gửi liên tục, mỗi tin là 1 lượt sửa.

Thông tin tập (project.json → vlog.episodes): {json.dumps({k: e.get(k) for k in ('comp', 'shorts', 'edl', 'render', 'final', 'script') if e.get(k)}, ensure_ascii=False)}

Góp ý (mốc = giờ trong composition anh đang xem, bản MỚI NHẤT):
{gy}

Cách làm mỗi lượt (làm thẳng, không hỏi lại trừ khi góp ý mơ hồ thật):
1. Đọc luật dựng trước: resources/luat-chung/*.md và projects/{pid}/skills/*.md, làm đúng luật trong đó (cắt theo mốc chữ + RMS, không lọt nửa chữ / tiếng lạ, zoom theo khối, thẻ mạch lạc…).
2. Tìm nguồn: edl.py của tập (projects/{pid}/talking-head/…), remotion/src/<thư mục tập>/ (data.json, *.tsx). Có thể phiên khác vừa sửa cùng file: luôn ĐỌC LẠI file ngay trước khi sửa, sao lưu bản cũ vào data/tmp/<tên>.before_<việc>.
3. Mốc góp ý là giờ trên bản đang hiện trong Studio: quy về lời nói / mốc nguồn trước khi cắt. Cắt rồi thì tính lại mốc thẻ, phụ đề, chương, reel theo lời (không cộng trừ tay); chép lời lại bằng Whisper đoạn đã ghép để chắc không lặp, không mất chữ.
4. Studio tự nạp lại khi file đổi. KHÔNG render, KHÔNG bấm duyệt: anh tự bấm "Duyệt & render" khi hết góp ý. Không chạy lệnh nặng song song (Remotion still/render luôn qua lockf -t 7200 {ROOT}/data/.queue/remotion-render.lock, --concurrency=1); giết chrome-headless-shell mồ côi sau khi xong.
5. Tự kiểm: xuất still quanh mốc đã sửa (npx remotion still) và tự xem bằng mắt; chạy tsc nếu sửa .tsx.
6. Đánh dấu từng góp ý: `python3 tools/vreview.py fixed {pid} {ep} <id> "<1 câu đã sửa gì, mốc mới>"`.
Trả lời cuối thật ngắn (khung chat hẹp): 1 dòng đã sửa gì + mốc giây mới để anh xem lại, 1 dòng đã kiểm thế nào, độ dài mới nếu đổi."""


def _pump(pid: str, ep: str) -> None:
    """Gửi các tin đang chờ vào phiên Claude của tập nếu phiên rảnh; đang bận thì bật 1 thread canh tới lúc rảnh."""
    import chat
    d = _read(pid, ep)
    cl = d.get("claude") or {}
    q = d.get("queue") or []
    if not q:
        return
    if cl.get("cid") and chat.get(cl["cid"]).get("busy"):
        k = (pid, ep)
        if k not in _waiting:
            _waiting.add(k)
            import threading

            def wait():
                try:
                    while chat.get(cl["cid"]).get("busy"):
                        time.sleep(3)
                finally:
                    _waiting.discard(k)
                _pump(pid, ep)
            threading.Thread(target=wait, daemon=True).start()
        return
    e = episode(pid, ep)
    ns = [n for n in d.get("notes") or [] if n.get("id") in q and n.get("st") == "open"]
    if not ns:
        _edit(pid, ep, lambda d: d.update(queue=[]))
        return
    first = not cl.get("cid") or not chat.get(cl["cid"])
    c = chat.send(pid, "vreview", _prompt(pid, ep, e, ns, first), "" if first else cl["cid"], None, timeout=CHAT_MIN * 60)
    if c.get("error"):
        return   # vừa có lượt khác chen vào: lần hỏi sau sẽ gửi

    def fn(d):
        d["claude"] = {"cid": c["id"], "t": int(time.time())}
        d["queue"] = [x for x in d.get("queue") or [] if x not in {n["id"] for n in ns}]
    _edit(pid, ep, fn)


def chat_send(pid: str, ep: str, comp: str, t, text: str) -> dict:
    r = add(pid, ep, comp, t, text)
    nid = r["notes"][-1]["id"]
    _edit(pid, ep, lambda d: d.setdefault("queue", []).append(nid))
    _pump(pid, ep)
    return get(pid, ep)


def chat_stop(pid: str, ep: str) -> dict:
    import chat
    cid = (_read(pid, ep).get("claude") or {}).get("cid")
    if cid:
        chat.stop(cid)
    return get(pid, ep)


def _chat_state(pid: str, ep: str, d: dict) -> dict:
    import chat
    cl = d.get("claude") or {}
    c = chat.get(cl["cid"]) if cl.get("cid") else {}
    q = d.get("queue") or []
    if q and not c.get("busy"):
        try:
            _pump(pid, ep); d = _read(pid, ep); cl = d.get("claude") or {}; c = chat.get(cl["cid"]) if cl.get("cid") else {}; q = d.get("queue") or []
        except Exception:
            pass
    msgs = [{"role": m.get("role"), "text": (m.get("text") or "")[:4000], "t": m.get("t"), "secs": m.get("secs")} for m in (c.get("msgs") or [])[-40:]]
    return {"busy": bool(c.get("busy")), "live": (c.get("live") or [])[-6:], "msgs": msgs, "queued": len(q), "cid": cl.get("cid") or ""}


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["notes"]:
        r = get(a[1], a[2])
        for n in r["notes"]:
            if n["st"] != "ok":
                t = "" if n["t"] is None else f"{int(n['t'] // 60)}:{int(n['t'] % 60):02d}"
                print(f"[{n['id']}] {n['st']:5s} {n['comp']} {t} · {n['text']}" + (f"\n         ↳ {n['reply']}" if n.get("reply") else ""))
        print("trạng thái:", r["state"])
    elif a[:1] == ["fixed"]:
        set_note(a[1], a[2], a[3], "fixed", a[4] if len(a) > 4 else "")
        print("ok")
    else:
        print(__doc__)
