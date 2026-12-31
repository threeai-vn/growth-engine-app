"""Bản dựng Remotion từ video quay trong phiên chat (16/12/2026). 1 phiên = 1 bản dựng, gửi thêm video thì nối vào cuối.

Sổ: remotion/src/chatcut/cuts.json → {<mã phiên>: {name, t, clips: [{id, take, k, dur, t, raw, keep, sents: [{a, b, t, off}], x: [[a, b]], segs: [[a, b]]}]}}
Composition: ChatCut-<mã phiên> (16:9) và ChatCut-<mã phiên>-Doc (9:16), remotion/src/chatcut/ChatCut.tsx chỉ đọc `segs`.
segs = phần giữ tự động (keep, đã bỏ ừm à + chỗ im; raw = để nguyên) − câu anh tắt (off) − khoảng cắt thêm (x). Giây tính theo file gốc của clip.
File gốc không bị đụng: remotion/public/chatcut/<mã video>/ là bản nhân bản APFS (không tốn thêm ổ).

Dòng lệnh (Claude dùng), clip đếm từ 1:
    python3 tools/chatcut.py show <phiên>
    python3 tools/chatcut.py cut <phiên> <clip> <giây đầu> <giây cuối>     # bỏ thêm 1 khoảng
    python3 tools/chatcut.py uncut <phiên> <clip>                          # bỏ hết các khoảng cắt thêm
    python3 tools/chatcut.py off|on <phiên> <clip> <câu>                   # tắt / bật 1 câu (đếm từ 1)
    python3 tools/chatcut.py cam <phiên> <clip> a|b                        # đổi máy quay
    python3 tools/chatcut.py fx <phiên> <clip> <0–1>                        # khung dọc 9:16 canh vào đâu theo bề ngang (0 trái, 1 phải)
    python3 tools/chatcut.py move <phiên> <clip> <vị trí mới>
    python3 tools/chatcut.py raw <phiên> <clip> 0|1                        # 1 = không cắt tự động
    python3 tools/chatcut.py look <phiên> <mục> <giá trị>                  # style phim|khoi|r1p · cap 0|1 · music lofi|piano|piano-sang|"" · grade 0|1 · end 0|1 (màn kết có lời mời) · title "…"
    python3 tools/chatcut.py words <phiên> <clip>                          # đánh số từng chữ phụ đề
    python3 tools/chatcut.py word <phiên> <clip> <số chữ> "<chữ đúng>"     # sửa chữ phụ đề ("" = ẩn chữ đó), không đổi tiếng
    python3 tools/chatcut.py card <phiên> <clip> <giây đầu> <giây cuối> "<tên thẻ>" "<giây>|<dòng>" ["<giây>|<dòng>" …]   # thẻ minh hoạ, tối đa 4 dòng, giây = lúc anh nói tới dòng đó
    python3 tools/chatcut.py uncard <phiên> <mã thẻ>
    python3 tools/chatcut.py scene <phiên> <clip> <giây bắt đầu> '<json>'  # kiểu r1p: cảnh giải nghĩa toàn màn hình, chạy tới khi cảnh sau bắt đầu
    python3 tools/chatcut.py unscene <phiên> <mã cảnh | all>
    python3 tools/chatcut.py check <phiên>                                 # máy soát luật Reel 1 phút (r1p)
    python3 tools/chatcut_sheet.py <phiên> <thư mục tạm>                   # ảnh ghép các cảnh để soát bằng mắt
  Mọi giây `s` trong json = giây file gốc của clip, lúc anh nói tới thứ đó. Các loại cảnh (k):
    {"k":"nguon","name":"Fortune","title":"…"}                                                tin từ đâu
    {"k":"so","n":54,"unit":"%","label":"…","lines":[{"s":8.5,"t":"…"}],"src":"nguồn"}         1 con số lớn
    {"k":"trich","text":"…","name":"Tên người","sub":"chức, công ty","icon":"nguoi"}                                   câu người khác nói
    {"k":"chu","icon":"y_tuong","title":"…","lines":[{"s":1,"t":"…","x":4},{"s":5,"t":"…","k":"lime"}]}   câu lớn; x = giây gạch bỏ, k lime = câu đúng / câu chốt
    {"k":"hai","title":"…","items":[{"s":1,"t":"…","icon":"viec","ok":true},{"s":2,"t":"…","icon":"nguoi","ok":false}]}   được / không
    {"k":"cot","left":{"t":"AI giúp","icon":"bot","items":[{"s":1,"t":"…"}]},"right":{"t":"…","icon":"nguoi","items":[…]}}   2 nhóm, mỗi nhóm ≤ 3 dòng
    {"k":"buoc","title":"…","items":[{"s":1,"t":"…"}]}                                         các bước, ≤ 4
    {"k":"luoi","n":10,"lines":[{"s":1,"t":"Ghi 10 việc"},{"s":2,"t":"Gạch …","k":"gach"},{"s":3,"t":"Chọn …","k":"chon"}]}   n ô việc rồi gạch / chọn
    {"k":"noi","title":"…","items":[{"s":1,"t":"…","icon":"lap"},{"s":2,"t":"…","icon":"bot"}]}   thứ này → thứ kia, ≤ 3
    {"k":"moi"}                                                                                lời mời + mã QR của dự án (brand/brand.md), đặt đúng lúc anh đọc câu mời
  Ảnh thật (bắt buộc): chụp / tải bằng tools/anhthat.py trước, rồi trong cảnh ghi
    "img":"<mã ảnh>" (nguon = tít báo, so = đoạn báo có con số, trich = chân dung) · "mark":<giây bắt đầu tô> · "logo":"<mã logo>" (nguon, so, trich) · "logos":["claude","openai"] (trong left/right của cot, trong items của noi)
  Mã logo: "id" trong resources/ai-logos/logos.json, không tự vẽ.
  icon: bot nguoi doi bat_tay tim viet so_lieu tai_lieu bao tien vi lap danh_sach y_tuong nao viec lich gio thu dien_thoai chat tiem hang nha dia_diem tim_kiem cai_dat khien sao muc_tieu dung nhanh canh_bao
"""
from __future__ import annotations

import fcntl
import json
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import hoso  # noqa: E402
import project as PRJ  # noqa: E402
SRC = ROOT / "remotion/src/chatcut/cuts.json"
PUB = ROOT / "remotion/public/chatcut"
LOOK = {"style": ("phim", "khoi", "r1p"), "music": ("", "lofi", "piano", "piano-sang")}
SCENE = {"nguon": ("name", "title"), "so": ("n", "label"), "trich": ("text", "name"), "chu": ("lines",), "hai": ("items",), "cot": ("left", "right"), "buoc": ("items",), "luoi": ("lines",), "noi": ("items",), "anh": ("img",), "moi": ()}
FULL = ("Dựng cảnh giải nghĩa TOÀN MÀN HÌNH bằng lệnh `scene`. Đây là kiểu Reel 1 phút: mặt anh chỉ ở câu mở 3–5 giây, hết câu mở là cảnh đầu tiên bắt đầu, "
        "rồi cảnh nối cảnh tới hết lời, không chia đôi màn hình, không quay lại mặt. Đổi cảnh mỗi 3–7 giây theo ý đang nói, chọn loại cảnh đúng nghĩa và đừng lặp 1 loại liền nhau. Chữ là từ khoá, ≤ 4 thứ mỗi cảnh, không chép nguyên lời (phụ đề đã có), "
        "không thêm số liệu anh không nói. Ảnh chỉ lấy từ CHÍNH tin đó (tít báo, đoạn báo, chân dung, logo) bằng tools/anhthat.py, không B-roll, không ảnh chung chung. Cảnh cuối là `moi`, đặt lúc anh bắt đầu đọc câu mời. Xong chạy `check` tới khi hết ✗ và xem ảnh của chatcut_sheet.py.")
ASK = {   # việc giao Claude trong phiên, anh tick lúc gửi
    "lap": "Lọc câu nói lặp: đọc lời từng đoạn, chỗ anh nói lại nhiều lần thì giữ lần trôi nhất, bỏ các lần vấp và ý trùng giữa các đoạn. Chỗ lặp nằm giữa 1 câu thì dùng `cut` theo mốc từng chữ, không để lọt nửa chữ.",
    "chu": "Soát chữ phụ đề (`words` rồi `word`): sửa chữ máy nghe sai, thiếu dấu câu. Đặt tiêu đề ngắn (≤ 8 chữ) đúng ý chính của bài bằng `look … title`.",
    "the": "Thêm thẻ minh hoạ bằng lệnh `card`: chỉ ở chỗ lời có danh sách, con số hoặc so sánh (bài kể chuyện thì 1–3 thẻ là đủ), chữ là từ khoá anh đang nói, mốc giây lấy từ lời nói. Không thêm số liệu anh không nói. Anh đã đồng ý cho phủ thẻ lên cảnh quay ở bài này.",
    "bia": "Viết tiêu đề + mô tả để đăng, ghi {\"title\", \"description\" (kèm hashtag), \"tags\"} ra file json tạm rồi chạy `python3 tools/chatpub.py chu {cid} <file.json>` để lúc xuất máy tự đưa vào Chờ đăng; chép lại chữ đó vào câu trả lời dạng **Tiêu đề:** và **Mô tả:** + trích dẫn. Rồi thêm 3 ảnh bìa vào tab Ảnh bìa bằng `.venv-vi/bin/python tools/bia1p.py them {cid} \"DÒNG 1 / [CỤM NHẤN]\" <mặt>` (chạy `ds` để xem tên mặt), mỗi bìa 1 góc khác nhau, tối đa 7 chữ. Không tự chọn bìa, để anh chọn.",
}


def _read() -> dict:
    try:
        return json.loads(SRC.read_text())
    except FileNotFoundError:
        return {}


def _edit(fn):
    SRC.parent.mkdir(parents=True, exist_ok=True)
    with open(ROOT / "data/chat/cuts.lock", "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        d = _read()
        out = fn(d)
        t = SRC.with_suffix(".tmp")
        t.write_text(json.dumps(d, ensure_ascii=False, indent=1)); t.replace(SRC)
        return out


def _minus(keep: list, rm: list) -> list:
    out = [tuple(x) for x in keep]
    for a, b in rm:
        out = [p for s, e in out for p in ((s, min(e, a)), (max(s, b), e)) if p[1] - p[0] > 0.2]   # mẩu ngắn hơn 0,2 giây chỉ là nháy hình
    return [[round(a, 3), round(b, 3)] for a, b in out]


def _calc(c: dict) -> None:
    c["segs"] = _minus([[0, c["dur"]]] if c.get("raw") else c["keep"], [[s["a"], s["b"]] for s in c["sents"] if s.get("off")] + c["x"])


def _copy(take: str, cams: list[str]) -> None:
    """Bản dùng để dựng: hình giữ nguyên, tiếng đưa về −16 LUFS để các lần quay to bằng nhau."""
    import chattake
    src = chattake._d(take)
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src / f"{cams[0]}.mp4"), "-vn", "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True, timeout=300).stderr
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", r)
    g = max(-12.0, min(24.0, -16 - float(i[-1]))) if i and float(i[-1]) > -60 else 0.0
    for x in cams:
        t = PUB / take / f".{x}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src / f"{x}.mp4"), "-c:v", "copy", "-af", f"volume={g:.1f}dB,alimiter=limit=0.89:level=0", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(t)], check=True, timeout=600)
        t.replace(PUB / take / f"{x}.mp4")


def _words(W: list[dict]) -> list:
    return [[w["w"], round(w["s"], 2), round(w["e"], 2)] for w in W]


def _face(f: Path, dur: float) -> float:
    """Mặt nằm đâu theo bề ngang khung hình (0 trái – 1 phải), trung vị vài khung. Khung dọc 9:16 canh theo số này."""
    xs = []
    with tempfile.TemporaryDirectory() as td:
        for i in range(7):
            p = f"{td}/{i}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{dur * (i + .5) / 7:.2f}", "-i", str(f), "-frames:v", "1", "-vf", "scale=960:-2", p], timeout=60)
            r = subprocess.run([str(ROOT / "tools/thumb_vision"), "faceimg", p], capture_output=True, text=True, timeout=60).stdout
            fs = next((json.loads(x).get("faces") or [] for x in r.splitlines() if x.startswith("{")), [])
            if fs:
                x, _, w, _ = max((g if isinstance(g[0], (int, float)) else g[0] for g in fs), key=lambda g: g[2] * g[3])
                xs.append(x + w / 2)
    return round(sorted(xs)[len(xs) // 2], 3) if xs else 0.5


def _clip(take: str) -> dict:
    import chattake
    import practice as PR
    m = chattake.hear(take)
    W, dur, cams = m.get("words") or [], m["dur"], [c["k"] for c in m["cams"]]
    marks = PR.analyze(W, dur)[0] if W else []
    keep = PR.cuts(W, marks, dur) if W else [[0, dur]]
    if sum(b - a for a, b in keep) < dur * 0.35:   # chép lời hỏng thì đừng cắt theo nó
        keep = [[0, dur]]
    sents, k = [], 0
    for a, t in PR._sents(W) if W else []:
        n = len(t.split()); ws = W[k:k + n]; k += n
        # ranh giới giữa 2 câu = giữa khoảng lặng, để tắt 1 câu không cụt chữ câu bên cạnh
        sents.append({"a": 0.0 if not sents else sents[-1]["b"], "b": round((ws[-1]["e"] + W[k]["s"]) / 2, 2) if k < len(W) else dur, "t": t})
    d = PUB / take
    d.mkdir(parents=True, exist_ok=True)
    _copy(take, cams)
    c = {"id": uuid.uuid4().hex[:6], "take": take, "k": cams[0], "cams": cams, "camn": [c["name"] for c in m["cams"]], "dur": dur, "t": int(time.time()), "raw": False, "fx": {x: _face(d / f"{x}.mp4", dur) for x in cams}, "keep": [list(x) for x in keep], "sents": sents, "x": [], "w": _words(W)}
    _calc(c)
    return c


def view(cid: str) -> dict:
    d = _read().get(cid)
    if not d:
        raise ValueError("Phiên này chưa gửi video nào vào Remotion")
    return {"cid": cid, "comp": f"ChatCut-{cid}", "look": {}, "cards": [], "render": render_state(cid), **{k: v for k, v in d.items() if k != "clips"}, "clips": [{k: v for k, v in c.items() if k != "w"} for c in d["clips"]], "dur": round(sum(b - a for c in d["clips"] for a, b in c["segs"]) + (0 if not d["clips"] else 2.5 if (d.get("look") or {}).get("style") == "r1p" and any(s["k"] == "discord" for s in d.get("scenes") or []) else 4 if (d.get("look") or {}).get("end") else 0), 1)}


def raw(cid: str) -> dict:
    """Dữ liệu đầy đủ (có từng chữ) cho trình phát trong khung chat."""
    d = _read().get(cid)
    if not d:
        raise ValueError("Phiên này chưa gửi video nào vào Remotion")
    return {"cut": d, "render": render_state(cid)}


def where(cid: str) -> dict:
    """{mã video: {n: đoạn thứ mấy, t: gửi lúc}} để danh sách video ghi chú "đã gửi"."""
    return {c["take"]: {"n": i + 1, "t": c["t"]} for i, c in enumerate((_read().get(cid) or {}).get("clips") or [])}


def _look(x: dict, v: dict) -> None:
    L = x.setdefault("look", {})
    for k, a in v.items():
        if k in LOOK:
            if a not in LOOK[k]:
                raise ValueError(f"{k} chỉ nhận: {', '.join(repr(z) for z in LOOK[k])}")
            L[k] = a
        elif k in ("cap", "grade", "end"):
            L[k] = a in (True, 1, "1", "true")
        elif k == "title":
            L[k] = str(a).strip()[:80]
        else:
            raise ValueError(f"Không có mục {k}")


def look(cid: str, v: dict) -> dict:
    def fn(d):
        if cid not in d:
            raise ValueError("Phiên này chưa gửi video nào vào Remotion")
        _look(d[cid], v)
    _edit(fn)
    return view(cid)


def src_of(cid: str) -> str:
    """Phiên này dựng bản nào: chính phiên quay, hoặc phiên dựng riêng → trả về mã phiên quay."""
    d = _read()
    return cid if cid in d else next((k for k, x in d.items() if x.get("chat") == cid), "")


def _room(cid: str) -> str:
    """Phiên chat RIÊNG để dựng bản này (không gửi vào phiên đang chat). 1 bản dựng = 1 phiên, dùng lại các lần sau."""
    import chat
    x = _read()[cid]
    if x.get("chat") and chat.get(x["chat"]):
        return x["chat"]
    n = chat.new_empty("Dựng · " + ((x.get("look") or {}).get("title") or x["name"])[:60], (chat.get(cid) or {}).get("pid") or "")["id"]
    _edit(lambda d: d[cid].update(chat=n))
    return n


def ask(cid: str, todo: list[str], brief: dict | None = None) -> None:
    """Giao các việc anh tick cho Claude ở phiên dựng riêng; đang bận thì tin tự xếp hàng."""
    import chat
    import cutbrief
    r1p = (_read()[cid].get("look") or {}).get("style") == "r1p"
    L = [FULL if k == "the" and r1p else ASK[k] for k in ASK if k in todo or (r1p and k == "the" and brief)]
    if brief:
        L.insert(0, "Chọn câu, sắp đoạn và cắt theo đề bài trên (`cut`, `off`, `move`). Câu mở nằm giữa 1 đoạn thì chỉ đưa lên đầu khi không làm đứt mạch.")
    if not L:
        return
    r = chat.send_main(f"Dựng bản video ChatCut-{cid} trong Remotion, làm lần lượt:\n\n" + (cutbrief.to_text(brief) + "\n\n" if brief else "") + "\n".join(f"{i}. {x}" for i, x in enumerate(L, 1)).replace("{cid}", cid)
                       + "\n\nXong thì báo anh ngắn gọn đã bỏ và thêm gì, ở đoạn nào. Chưa xuất video.", _room(cid), "", "", [])
    if r.get("error"):
        raise ValueError(r["error"])


# ───────── xuất video: anh bấm ở bảng cắt → việc "chatrender" của thợ. Trạng thái để ngoài cuts.json cho Studio khỏi nạp lại.
def _rf(cid: str) -> Path:
    return ROOT / "data/chat" / f"render-{re.sub(r'[^0-9a-f]', '', cid)}.state"


def _of(cid: str) -> Path:
    if not re.fullmatch(r"[0-9a-f]{6,20}", cid or ""):
        raise ValueError("Không có phiên này")
    return ROOT / "data/chat/outs" / f"{cid}.json"


def _sig(cid: str) -> str:
    import hashlib
    d = _read().get(cid) or {}
    return hashlib.md5(json.dumps([d.get(k) for k in ("clips", "look", "cards", "scenes")] + ([d["pics"]] if d.get("pics") else []), sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


def _out_add(cid: str, f: Path, doc: bool, sig: str) -> str:
    p = _of(cid); p.parent.mkdir(parents=True, exist_ok=True)
    L = json.loads(p.read_text()) if p.exists() else []
    dur = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True).stdout.strip()
    oid = uuid.uuid4().hex[:8]
    L.insert(0, {"id": oid, "file": str(f), "doc": doc, "t": int(time.time()), "dur": round(float(dur or 0), 1), "sig": sig})
    t = p.with_suffix(".tmp"); t.write_text(json.dumps(L, ensure_ascii=False, indent=1)); t.replace(p)
    return oid


def out_bia(cid: str, oid: str) -> None:
    p = _of(cid); L = json.loads(p.read_text())
    for x in L:
        if x["id"] == oid: x["bia"] = int(time.time())
    t = p.with_suffix(".tmp"); t.write_text(json.dumps(L, ensure_ascii=False, indent=1)); t.replace(p)


def outs(cid: str) -> dict:
    """Các bản đã xuất của phiên (mới nhất trước) cho tab Đã xuất. File đã dời / xoá ở Finder thì không hiện nữa."""
    p, now = _of(cid), _sig(cid)
    L = json.loads(p.read_text()) if p.exists() else []
    return {"render": render_state(cid), "list": [{**{k: v for k, v in x.items() if k not in ("file", "sig")}, "name": Path(x["file"]).name, "dir": Path(x["file"]).parent.name, "size": Path(x["file"]).stat().st_size, "old": x["sig"] != now} for x in L if Path(x["file"]).is_file()]}


def out_path(cid: str, oid: str) -> Path:
    p = _of(cid)
    x = next((x for x in (json.loads(p.read_text()) if p.exists() else []) if x["id"] == oid), None)
    if not x or not Path(x["file"]).is_file():
        raise ValueError("File không còn ở chỗ cũ")
    return Path(x["file"])


def out_del(cid: str, oid: str) -> dict:
    f = out_path(cid, oid)
    shutil.move(str(f), str(Path.home() / ".Trash" / f"{f.stem} {time.strftime('%H%M%S')}{f.suffix}"))   # vào Thùng rác, lấy lại được
    import chatpub
    chatpub.dong_bo(cid)
    return outs(cid)


def render_state(cid: str) -> dict:
    try:
        r = json.loads(_rf(cid).read_text())
    except Exception:  # noqa: BLE001
        return {}
    if r.get("st") == "run":
        import jobs
        if not any(j.get("key") == f"chatrender:{cid}" for j in jobs.all_jobs()):
            r.update(st="err", msg="Lượt xuất bị ngắt giữa chừng, bấm xuất lại")
    return r


def _say(cid: str, **k) -> None:
    t = _rf(cid).with_suffix(".tmp")
    t.write_text(json.dumps(k, ensure_ascii=False)); t.replace(_rf(cid))


def render(cid: str, doc: bool) -> dict:
    if render_state(cid).get("st") == "run":
        raise ValueError("Đang xuất rồi")
    if not view(cid)["dur"]:
        raise ValueError("Bản dựng đang trống")
    if shutil.disk_usage(ROOT).free < 6e9:
        raise ValueError("Ổ còn dưới 6 GB, dọn bớt rồi xuất")
    import jobs
    _say(cid, st="run", msg="Đang chờ tới lượt", pct=0)
    jobs.enqueue("chatrender", f"chatrender:{cid}", cid=cid, doc=doc)
    return view(cid)


def _moi(cid: str) -> None:
    """Lời mời lấy lại lúc xuất: chủ kênh sửa brand.md sau khi gửi clip vẫn đúng."""
    import chat
    m = hoso.moi((chat.get(cid) or {}).get("pid") or "")
    if m["ten"] and (_read().get(cid) or {}).get("moi") != m:
        _edit(lambda d: d[cid].update(moi=m))


def run_render(cid: str, doc: bool) -> None:
    _moi(cid)
    v, sig = view(cid), _sig(cid)   # dấu của bản dựng lúc bắt đầu xuất: sửa giữa chừng thì bản này tính là cũ
    L = v["look"]
    import chat
    import khung
    base = khung.out_dir((chat.get(cid) or {}).get("pid") or "", doc) or PRJ.XUAT / "Video đã render"
    name = re.sub(r"[/:\\]+", " ", (L.get("title") or v["name"])).strip(" .")[:60]
    out = base / f"Chat · {name}" / f"{name} · {'doc 9x16' if doc else 'ngang 16x9'}.mp4"
    n = 2
    while out.exists():   # không đè bản đã xuất
        out = out.with_name(f"{name} · {'doc 9x16' if doc else 'ngang 16x9'} · ban {n}.mp4"); n += 1
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir="/private/tmp") as td:
        pub, P = Path(td) / "pub", ROOT / "remotion/public"   # chỉ chép file bài này cần (cả public gần 10 GB)
        for x in [*{f"chatcut/{c['take']}" for c in v["clips"]}, *([f"chatcut/_anh/{cid}"] if (P / "chatcut/_anh" / cid).exists() else [])]:
            (pub / x).parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["cp", "-cR", str(P / x), str(pub / x)], check=True)
        raw = Path(td) / "raw.mp4"
        _say(cid, st="run", msg="Đang chuẩn bị", pct=0)
        p = subprocess.Popen(["lockf", "-t", "7200", str(ROOT / "data/.queue/remotion-render.lock"), "npx", "remotion", "render", "src/index.ts", v["comp"] + ("-Doc" if doc else ""), str(raw),
                              f"--public-dir={pub}", "--codec=h264", "--crf=18", "--concurrency=4", "--hardware-acceleration=if-possible", "--offthreadvideo-cache-size-in-bytes=500000000", "--timeout=240000"],
                             cwd=ROOT / "remotion", stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, text=True)
        tail, last = [], 0.0
        for ln in p.stdout:
            tail = (tail + [ln.strip()])[-8:]
            m = re.search(r"(Rendered|Encoded) (\d+)/(\d+)", ln)
            if m and time.time() - last > 1.5:
                last = time.time(); _say(cid, st="run", msg="Đang xuất video", pct=round(95 * int(m[2]) / int(m[3])))
        if p.wait():
            raise RuntimeError(" ".join(tail)[-300:])
        _say(cid, st="run", msg="Đang cân âm lượng", pct=97)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)], check=True)
    _out_add(cid, out, doc, sig)
    if L.get("style") == "r1p" or doc:   # phiên đã chọn ảnh bìa thì dán luôn vào khung đầu
        import bia1p
        b = bia1p.doc(cid)["pick"]
        if b:
            _say(cid, st="run", msg="Đang dán ảnh bìa", pct=99)
            try:
                bia1p.chon(cid, b, "doc" if doc else "ngang")
            except Exception as e:  # noqa: BLE001
                print("dán bìa:", e)   # video vẫn dùng được; tab Đã xuất không hiện "đã có bìa"
    _say(cid, st="run", msg="Đang đưa vào Chờ đăng", pct=99)
    try:   # anh chốt 16/12: đã xuất = đã duyệt = chờ đăng
        import chatpub
        chatpub.xep(cid)
    except Exception as e:  # noqa: BLE001
        print("đưa vào Chờ đăng:", e)   # video vẫn có ở tab Đã xuất, anh bấm đưa vào bằng tay
    _say(cid, st="ok", msg=out.name, file=str(out), t=int(time.time()))


def fail(key: str, msg: str) -> None:
    _say(key.split(":")[1], st="err", msg="Xuất lỗi: " + msg[:250])


def send(cid: str, takes: list[str], lk: dict | None = None, todo: list[str] | None = None, brief: dict | None = None) -> dict:
    import chat
    import chattake
    if not re.fullmatch(r"[0-9a-f]{6,20}", cid or "") or not chat.get(cid):
        raise ValueError("Không có phiên này")
    have = where(cid)
    ms = sorted((chattake.view(t) for t in dict.fromkeys(takes) if t not in have), key=lambda m: m["t"])
    if not ms:
        raise ValueError("Các bản này đã ở trong Remotion rồi")
    if any(m["cid"] != cid for m in ms):
        raise ValueError("Video này thuộc phiên khác")
    if any(m["status"] != "xong" for m in ms):
        raise ValueError("Có video chưa xử lý xong, chờ vài giây rồi gửi lại")
    new = [_clip(m["id"]) for m in ms]

    def fn(d):
        x = d.setdefault(cid, {"name": chat.get(cid).get("title") or "Video từ chat", "t": int(time.time()), "clips": []})
        _look(x, lk or {})
        if brief:
            x["brief"] = brief
        x["moi"] = hoso.moi((chat.get(cid) or {}).get("pid") or "")
        x["clips"] += [c for c in new if c["take"] not in {y["take"] for y in x["clips"]}]
    _edit(fn)
    ask(cid, todo or [], brief)
    return {**view(cid), "sent": len(new)}


def act(cid: str, clip, do: str, *v) -> dict:
    """clip = mã clip hoặc số thứ tự từ 1."""
    def fn(d):
        cs = (d.get(cid) or {}).get("clips") or []
        i = next((j for j, c in enumerate(cs) if c["id"] == str(clip) or str(j + 1) == str(clip)), None)
        if i is None:
            raise ValueError("Không có đoạn này")
        c = cs[i]
        if do in ("off", "on"):
            j = int(v[0]) - 1
            if not 0 <= j < len(c["sents"]):
                raise ValueError("Không có câu này")
            c["sents"][j]["off"] = do == "off"
        elif do == "cut":
            a, b = float(v[0]), float(v[1])
            if not 0 <= a < b <= c["dur"] + .5:
                raise ValueError(f"Khoảng cắt phải nằm trong 0–{c['dur']} giây")
            c["x"].append([a, b])
        elif do == "uncut":
            c["x"] = []
        elif do == "cam":
            if v[0] not in c["cams"]:
                raise ValueError("Không có máy này")
            c["k"] = v[0]
        elif do == "fx":
            c.setdefault("fx", {})[c["k"]] = max(0.0, min(1.0, float(v[0])))
        elif do == "word":
            c["w"][int(v[0]) - 1][0] = str(v[1]).strip()[:60]
        elif do == "card":
            a, b = float(v[0]), float(v[1])
            its = [[float(z.split("|", 1)[0]), z.split("|", 1)[1].strip()[:60]] for z in v[3:7]]
            if not 0 <= a < b <= c["dur"] + .5 or not its or any(not a - .5 <= t <= b for t, _ in its):
                raise ValueError("Giây của thẻ sai, hoặc thẻ chưa có dòng nào")
            d[cid].setdefault("cards", []).append({"id": uuid.uuid4().hex[:4], "clip": c["id"], "a": a, "b": b, "title": str(v[2])[:60], "items": its})
        elif do == "scene":
            s, z = float(v[0]), json.loads(v[1])
            if z.get("k") not in SCENE or any(z.get(q) in (None, "", []) for q in SCENE[z["k"]]):
                raise ValueError(f"Cảnh phải có k thuộc {', '.join(SCENE)} và đủ mục {SCENE.get(z.get('k'), '')}")
            z = _pics(cid, z)
            if not 0 <= s < c["dur"]:
                raise ValueError("Giây bắt đầu nằm ngoài clip")
            L = d[cid].setdefault("scenes", [])
            L[:] = [y for y in L if not (y["clip"] == c["id"] and abs(y["s"] - s) < .05)] + [{**z, "id": uuid.uuid4().hex[:4], "clip": c["id"], "s": s}]
        elif do == "raw":
            c["raw"] = str(v[0]) in ("1", "True", "true")
        elif do == "move":
            cs.insert(max(0, min(len(cs) - 1, int(v[0]) - 1)), cs.pop(i))
        elif do == "del":   # chỉ gỡ khỏi bản dựng, video gốc vẫn ở danh sách của phiên
            cs.pop(i)
        else:
            raise ValueError("Lệnh không hợp lệ")
        _calc(c)
    _edit(fn)
    return view(cid)


def uncard(cid: str, k: str) -> dict:
    def fn(d):
        x = d[cid]
        x["cards"] = [c for c in x.get("cards") or [] if c["id"] != k]
    _edit(fn)
    return view(cid)


def _pics(cid: str, z: dict) -> dict:
    """Đổi mã ảnh / mã logo trong cảnh thành file thật trong remotion/public."""
    import anhthat
    lib = {e["id"]: e for e in json.loads((ROOT / "resources/ai-logos/logos.json").read_text())}

    def lg(k):
        if "/" in k:
            return k
        if k not in lib:
            raise ValueError(f"Chưa có logo {k} trong resources/ai-logos")
        f = ROOT / "resources/ai-logos" / Path(lib[k]["trang"]).name
        o = anhthat.A / cid / f"logo-{f.name}"
        o.parent.mkdir(parents=True, exist_ok=True); shutil.copy(f, o)
        return f"chatcut/_anh/{cid}/{o.name}"
    if isinstance(z.get("img"), str):
        B = anhthat.book(cid)
        if z["img"] not in B:
            raise ValueError(f"Chưa có ảnh {z['img']}, chụp bằng tools/anhthat.py trước")
        z["img"] = {k: B[z["img"]][k] for k in ("file", "w", "h", "marks") if k in B[z["img"]]}
    if z.get("logo"):
        z["logo"] = lg(z["logo"])
    for x in [z.get("left"), z.get("right"), *(z.get("items") or [])]:
        if x and x.get("logos"):
            x["logos"] = [lg(k) for k in x["logos"]]
    return z


def check(cid: str) -> list[str]:
    """Soát luật concept Reel 1 phút. Rỗng = đạt."""
    d, E = _read()[cid], []
    if (d.get("look") or {}).get("style") != "r1p":
        return ["Bản này không phải kiểu Reel 1 phút (look style r1p)"]
    segs, at = [], 0.0
    for c in d["clips"]:
        for a, b in c["segs"]:
            segs.append((c["id"], a, b, at)); at += b - a

    def T(c, s):
        L = [x for x in segs if x[0] == c]
        h = next((x for x in L if s < x[2]), L[-1])
        return h[3] + max(0, min(h[2] - h[1], s - h[1]))
    S = sorted([(T(x["clip"], x["s"]), x) for x in d.get("scenes") or [] if any(x["clip"] == y[0] for y in segs)], key=lambda z: z[0])
    if not S:
        return ["Chưa có cảnh giải nghĩa nào"]
    if not 2 <= S[0][0] <= 10.5:   # 18/12 anh: reel từ bài ảnh cho mặt 5–10 giây đầu
        E.append(f"Mặt ở câu mở dài {S[0][0]:.1f} giây, cần 3–10 giây (trọn 1–2 câu)")
    if S[-1][1]["k"] != "moi":
        E.append("Cảnh cuối phải là moi, bắt đầu lúc anh đọc câu mời")
    if at > 72:
        E.append(f"Lời dài {at:.0f} giây, reel 1 phút nên ≤ 65 giây")
    k0 = {x["k"] for _, x in S}
    pic = [x for _, x in S if x.get("img")]
    if k0 & {"nguon", "so", "trich"} and len(pic) < 2:
        E.append(f"Mới có {len(pic)} cảnh ảnh thật, bài có tin thì cần ít nhất 2 (tít báo, đoạn báo, chân dung)")
    for _, x in S:
        if x["k"] in ("nguon", "trich") and not x.get("img"):
            E.append(f"Cảnh {x['k']} chưa có ảnh thật ({'tít báo' if x['k'] == 'nguon' else 'chân dung người nói'})")
        if x.get("img") and not (ROOT / "remotion/public" / x["img"]["file"]).exists():
            E.append(f"Mất file ảnh {x['img']['file']}")
    said = [w.lower().strip(".,!?%") for c in d["clips"] for w, *_ in c.get("w") or []]
    for i, (t, x) in enumerate(S):
        end = S[i + 1][0] if i + 1 < len(S) else at + 2.5
        n = f"Cảnh {i + 1} ({x['k']}, giây {t:.1f})"
        if end - t > 9:
            E.append(f"{n} đứng {end - t:.1f} giây, quá 9 giây thì tách 2 cảnh")
        if end - t < 1.5:
            E.append(f"{n} chỉ {end - t:.1f} giây, chưa kịp đọc")
        if i and S[i - 1][1]["k"] == x["k"]:
            E.append(f"{n} trùng loại với cảnh ngay trước")
        its = [*(x.get("items") or []), *(x.get("lines") or []), *((x.get("left") or {}).get("items") or []), *((x.get("right") or {}).get("items") or [])]
        if len(its) > (6 if x["k"] == "cot" else 4):
            E.append(f"{n} có {len(its)} dòng, tối đa {6 if x['k'] == 'cot' else 4}")
        for z in its:
            if not t - .6 <= T(x["clip"], z["s"]) < end - .3:
                E.append(f"{n}: dòng \"{z['t']}\" hiện ngoài cảnh hoặc sát lúc chuyển cảnh")
            if len(z["t"]) > 34:
                E.append(f"{n}: dòng \"{z['t']}\" dài {len(z['t'])} ký tự, tối đa 34")
        nums = re.findall(r"\d+", " ".join([str(x.get("n") or ""), x.get("label") or "", x.get("title") or "", x.get("text") or "", *(z["t"] for z in its)]))
        for m in nums:
            if m not in said and not any(m in w for w in said):
                E.append(f"{n}: số {m} không có trong lời anh nói")
    return E


def unscene(cid: str, k: str) -> dict:
    _edit(lambda d: d[cid].update(scenes=[c for c in d[cid].get("scenes") or [] if k != "all" and c["id"] != k]))
    return view(cid)


def note(cid: str) -> str:
    cid = src_of(cid)
    if not (_read().get(cid) or {}).get("clips"):
        return ""
    return (f"\n- Phiên này có bản dựng Remotion ChatCut-{cid} (xem: http://127.0.0.1:8765/app/remotion?chat={cid}). Anh nhờ cắt, đổi máy, đổi thứ tự thì "
            f"chạy `python3 {ROOT}/tools/chatcut.py show {cid}` để xem rồi dùng các lệnh ghi ở đầu file đó, Studio tự cập nhật. Cắt theo mốc chữ, không để lọt nửa chữ. Thẻ minh hoạ chỉ thêm khi anh bảo. Không tự render, anh bấm Xuất video ở trang đó.")


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2:
        sys.exit(__doc__)
    try:
        if a[0] == "check":
            e = check(a[1])
            print("\n".join("✗ " + x for x in e) or "✓ Đúng luật Reel 1 phút")
            sys.exit(bool(e))
        if a[0] == "words":
            c = next(c for i, c in enumerate(_read()[a[1]]["clips"], 1) if a[2] in (str(i), c["id"]))
            print("\n".join(f"{i} [{s:.2f}–{e:.2f}] {w}" for i, (w, s, e) in enumerate(c.get("w") or [], 1)))
            sys.exit()
        r = view(a[1]) if a[0] == "show" else look(a[1], {a[2]: a[3]}) if a[0] == "look" else uncard(a[1], a[2]) if a[0] == "uncard" else unscene(a[1], a[2]) if a[0] == "unscene" else act(a[1], a[2], a[0], *a[3:])
    except (ValueError, IndexError, KeyError, StopIteration) as e:
        sys.exit(f"Lỗi: {e}")
    print(f"{r['name']} · {r['comp']} · {r['dur']} giây")
    print("kiểu dựng:", json.dumps(r["look"], ensure_ascii=False))
    for k in r.get("scenes") or []:
        print("cảnh", k["id"], "· clip", next((i for i, c in enumerate(r["clips"], 1) if c["id"] == k["clip"]), "(đã gỡ)"), "· từ giây", k["s"], "·", json.dumps({q: w for q, w in k.items() if q not in ("id", "clip", "s")}, ensure_ascii=False))
    for k in r["cards"]:
        print(f"thẻ {k['id']} · clip {[c['id'] for c in r['clips']].index(k['clip']) + 1 if k['clip'] in [c['id'] for c in r['clips']] else '(đã gỡ)'} · {k['a']}–{k['b']} · {k['title']}: {k['items']}")
    for i, c in enumerate(r["clips"], 1):
        print(f"\nClip {i} · máy {c['k']} (có {', '.join(c['cams'])}) · gốc {c['dur']} giây · từng chữ: data/chat/takes/{c['take']}/meta.json → words\n  giữ: {c['segs']}" + (f"\n  cắt thêm: {c['x']}" if c["x"] else ""))
        for j, s in enumerate(c["sents"], 1):
            print(f"  {'✗' if s.get('off') else ' '} {j}. [{s['a']:.2f}–{s['b']:.2f}] {s['t']}")
