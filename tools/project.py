"""Dự án (topic) của Growth Engine: mỗi dự án là 1 thư mục projects/<id>/ gồm project.json, spec.md, prompts/*.md, skills/*.md.
Cấu trúc clone giống nhau giữa các dự án; nội dung (concept, luật, prompt, LLM) riêng từng dự án."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / "projects"
DEFAULT = "kenh-cua-toi"   # dự án mẫu đi kèm app, cũng là khuôn cho dự án mới
XUAT = Path(os.environ.get("GE_XUAT") or Path.home() / "Movies" / "Growth Engine")   # thành phẩm không thuộc riêng dự án nào


def ids() -> list[str]:
    return sorted(p.parent.name for p in PROJECTS.glob("*/project.json"))


def load(pid: str | None = None) -> dict:
    pid = pid or os.environ.get("RR_PROJECT") or DEFAULT
    d = PROJECTS / pid
    cfg = json.loads((d / "project.json").read_text())
    cfg["dir"] = d
    x = PROJECTS.parent / "data/chatpub/_tap" / f"{pid}.json"   # video xuất từ phiên chat (tools/chatpub.py), không ghi vào project.json
    if x.exists():
        cfg.setdefault("vlog", {}).setdefault("episodes", []).extend(json.loads(x.read_text()))
    return cfg


def _gd_items(i: str) -> list[dict]:
    try:
        import giaidoan
        return giaidoan.items(i)
    except Exception:
        return []


def registry() -> list[dict]:
    out = []
    for i in ids():
        c = load(i)
        import formats   # nạp muộn: formats cũng nạp module này
        out.append({k: c.get(k) for k in ("id", "name", "desc", "channel", "home")} | {"llm": (c.get("llm") or {}).get("cli", "claude"), "links": c.get("links") or [], "modes": formats.modes(i), "phases": _gd_items(i)})
    return out


def fill(text: str, **v) -> str:
    """Điền {{tên}}; chỗ thiếu biến giữ nguyên để dễ thấy."""
    return re.sub(r"\{\{(\w+)\}\}", lambda m: str(v[m.group(1)]) if m.group(1) in v else m.group(0), text)


BUILD_PROMPTS = {"clone", "clone_auto", "remix", "fix", "qa"}
BRAND_PROMPTS = BUILD_PROMPTS | {"ideas", "plan", "plan_idea", "story"}


def brand_note(c: dict, name: str) -> str:
    """Bộ nhận diện đã rút (brand/identity.json, do tools/brandkit.py viết) → luật cho máy viết ý tưởng và máy dựng.
    Dự án có bộ vẽ riêng (film.lib khác lib.js) thì màu và nhân vật đã nằm trong bộ vẽ: chỉ nhắc giọng điệu, không ép màu."""
    f = c["dir"] / "brand" / "identity.json"
    if name not in BRAND_PROMPTS or not f.exists():
        return ""
    try:
        I = json.loads(f.read_text())
    except Exception:
        return ""
    lib = (c.get("film") or {}).get("lib") or "lib.js"
    force = lib != "lib.js" and c.get("brand_mode") == "identity"   # anh chọn ở trang Kế hoạch: dự án có bộ vẽ riêng nhưng màu phải theo bộ nhận diện
    own = lib != "lib.js" and not force
    L = ["", "", f"BỘ NHẬN DIỆN CỦA KÊNH (rút từ nguồn chủ kênh đưa, file {f}):"]
    if I.get("concept"):
        L.append("- Concept hình: " + I["concept"])
    if I.get("tone"):
        L.append("- Giọng điệu: " + "; ".join(I["tone"]))
    if I.get("dont"):
        L.append("- Tránh: " + "; ".join(I["dont"]))
    if name in BUILD_PROMPTS or name in ("ideas", "plan_idea"):
        if I.get("imagery"):
            L.append("- Kiểu hình: " + "; ".join(I["imagery"]))
        pal = [x for x in I.get("palette") or [] if x.get("measured") and x.get("hex")]
        if pal and force:
            L.append(f"- BẢNG MÀU BẮT BUỘC, GHI ĐÈ MÀU CỦA BỘ VẼ {lib}: giữ cấu trúc và các hàm của bộ vẽ, nhưng nền, chữ, thẻ và điểm nhấn phải dùng đúng các mã dưới đây. Hàm nào nhận tham số màu thì truyền màu trong bảng; nền thì tự tô bằng màu nền trong bảng ngay sau clear(), không dùng nền mặc định của bộ vẽ. Không dùng màu thương hiệu của dự án mà bộ vẽ được mượn từ đó: "
                     + "; ".join(f"{x['hex']} {x.get('name', '')} ({x.get('use', '')})" for x in pal))
        elif pal and not own:
            L.append("- BẢNG MÀU BẮT BUỘC (dùng đúng các mã này cho nền, chữ, hình và điểm nhấn; không tự thêm màu khác ngoài đen/trắng trung tính; màu mặc định của lib.js chỉ dùng khi bảng không có màu phù hợp): "
                     + "; ".join(f"{x['hex']} {x.get('name', '')} ({x.get('use', '')})" for x in pal))
        elif pal:
            L.append("- Bảng màu thương hiệu (bộ vẽ riêng của dự án đã định màu; chỉ dùng bảng này cho thứ bộ vẽ chưa có): " + "; ".join(f"{x['hex']} {x.get('name', '')}" for x in pal))
        fs = [x for x in I.get("fonts") or [] if x.get("name")]
        if fs:
            L.append("- Phông thương hiệu: " + "; ".join(f"{x.get('role', '')}: {x['name']}" for x in fs) + ". Chỉ dùng khi file phông có trong thư mục fonts/ của Growth Engine; không có thì giữ phông theo luật khung hình và KHÔNG nạp phông từ mạng.")
    return "\n".join(L) + "\n"


def prompt(name: str, pid: str | None = None, **v) -> str:
    c = load(pid)
    f = c["dir"] / "prompts" / f"{name}.md"
    base = {"project": c["dir"], "channel": c.get("channel", ""), "concept": c.get("concept", ""), "market": c.get("market", ""),
            "bpm": (c.get("render") or {}).get("bpm", 96)}
    film = c.get("film") or {}
    base |= {"film_rules": film.get("rules", ""), "sfx_kinds": film.get("sfx_kinds", "")}
    if "spec" in c and (c["dir"] / c["spec"]).exists():
        base["spec"] = (c["dir"] / c["spec"]).read_text()
    base |= v
    base["lib_doc"] = fill(film.get("lib_doc", ""), **base)
    out = fill(f.read_text(), **base)
    if name in BUILD_PROMPTS:  # skills bắt buộc cho bước dựng (project.json → skills_build): trước đây không tới được máy viết
        sk = [str(c["dir"] / x) for x in (c.get("skills_build") or []) if (c["dir"] / x).exists()]
        if sk:
            out += "\n\nĐỌC TRƯỚC KHI LÀM (luật bắt buộc của dự án): " + ", ".join(sk) + "\n"
    out += brand_note(c, name)
    import luat_chung as _lc   # 26/11/2026: luật chung mọi dự án theo chặng (resources/luat-chung/, vd 4 thông tin · mạch lạc)
    out += _lc.note(name)
    import giaidoan as _gd   # 26/11/2026: file .md giai đoạn anh tải ở thanh bên → nạp vào lời nhắc lên plan / viết kịch bản
    out += _gd.note(c["dir"].name, name)
    if name in BUILD_PROMPTS:   # góp ý anh tick "Áp dụng cho mọi video sau" (tools/learned.py)
        import learned as _learned
        out += _learned.note(c["dir"].name)
    if name in BUILD_PROMPTS:   # hình dùng chung đã đăng ký ở trang Art assets
        import assets as _assets
        out += _assets.note(pid)
    return out


def llm_cli(pid: str | None = None) -> str:
    return os.environ.get("RR_LLM") or (load(pid).get("llm") or {}).get("cli", "claude")


# ------------------------------------------------------------------ quản lý dự án (trang Dự án)
EDITABLE = ("README.md", "spec.md", "prompts/*.md", "skills/*.md")
FIELDS = ("name", "desc", "channel", "concept", "market")


def competitors_file(pid: str) -> Path:
    return ROOT / load(pid).get("competitors", f"projects/{pid}/competitors.txt")


def account_map() -> dict[str, str]:
    """'platform:handle' → id dự án, theo danh sách đối thủ của từng dự án (dự án mặc định xét sau cùng)."""
    import radar  # noqa: WPS433
    out: dict[str, str] = {}
    for pid in sorted(ids(), key=lambda x: x == DEFAULT):
        f = competitors_file(pid)
        for ln in (f.read_text().splitlines() if f.exists() else []):
            t = radar.parse_target(ln) if ln.strip() and not ln.strip().startswith("#") else None
            if t:
                out.setdefault(f"{t[0]}:{t[1]}", pid)
    return out


def files(pid: str) -> list[str]:
    d = load(pid)["dir"]
    return [str(f.relative_to(d)) for pat in EDITABLE for f in sorted(d.glob(pat))]


def _safe(pid: str, rel: str) -> Path:
    d = load(pid)["dir"].resolve()
    f = (d / rel).resolve()
    if d not in f.parents or f.suffix != ".md":
        raise ValueError("Chỉ sửa được file .md trong thư mục dự án")
    return f


def read_file(pid: str, rel: str) -> str:
    f = _safe(pid, rel)
    return f.read_text() if f.exists() else ""


def write_file(pid: str, rel: str, text: str) -> None:
    f = _safe(pid, rel)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(text)


def save(pid: str, data: dict) -> dict:
    c = load(pid)
    f = c["dir"] / "project.json"
    raw = json.loads(f.read_text())
    for k in FIELDS:
        if k in data:
            raw[k] = str(data[k]).strip()
    if data.get("llm"):
        raw.setdefault("llm", {})["cli"] = data["llm"]
    if data.get("bpm"):
        raw.setdefault("render", {})["bpm"] = float(data["bpm"])
    if str(data.get("scan_n") or "").strip():  # quét đối thủ: số reel mới nhất xem mỗi kênh, số reel tốt nhất giữ lại (tải video)
        raw.setdefault("scan", {})["n"] = max(10, min(300, int(float(data["scan_n"]))))
    if str(data.get("scan_top") or "").strip():
        raw.setdefault("scan", {})["top"] = max(3, min(60, int(float(data["scan_top"]))))
    if str(data.get("safe") if data.get("safe") is not None else "").strip():  # lề an toàn khi render, tính theo %: 100 hoặc 0 = tắt
        pc = float(data["safe"])
        raw.setdefault("render", {})["safe"] = 0 if pc <= 0 or pc >= 100 else round(max(60.0, pc) / 100, 2)
    if data.get("music_default") in ("code", "orig", "none", "voice"):
        raw.setdefault("render", {})["music_default"] = data["music_default"]
    if isinstance(data.get("voice"), dict):  # giọng đọc local (Qwen3-TTS)
        v = raw.setdefault("voice", {})
        if data["voice"].get("engine") in ("qwen", "elevenlabs", "omnivoice"):
            v["engine"] = data["voice"]["engine"]
        if data["voice"].get("script") in ("keep", "vi", "en", "en+zh", "en+vi"):
            v["script"] = data["voice"]["script"]
        for k in ("speaker", "lang", "instruct", "el_voice", "el_model", "ov_voice"):
            if k in data["voice"]:
                v[k] = str(data["voice"][k]).strip()
        if str(data["voice"].get("music", "")).strip():
            v["music"] = max(0.0, min(0.5, float(data["voice"]["music"])))
    f.write_text(json.dumps(raw, ensure_ascii=False, indent=2))
    return raw


CAT = ROOT / "data" / "du-an-cat.json"   # 21/12/2026: dự án anh "Cất" khỏi thanh bên. Thư mục, bài đã hẹn, link đều giữ nguyên chỗ


def hidden() -> list[str]:
    try:
        have = set(ids())
        return [p for p in json.loads(CAT.read_text()) if p in have]
    except (OSError, ValueError):
        return []


def hide(pid: str, on: bool = True) -> None:
    if on and pid == DEFAULT:
        raise ValueError("Không cất được dự án mặc định")
    if pid not in ids():
        raise ValueError("Không có dự án này")
    cur = [p for p in hidden() if p != pid] + ([pid] if on else [])
    CAT.parent.mkdir(parents=True, exist_ok=True)
    CAT.write_text(json.dumps(cur, ensure_ascii=False))


def _trash_id(name: str) -> str:
    return re.sub(r"-\d{9,}$", "", name)


def trash_list() -> list[dict]:
    out = []
    for d in (PROJECTS / ".trash").glob("*/project.json"):
        n = d.parent.name
        try:
            name = json.loads(d.read_text()).get("name") or _trash_id(n)
        except ValueError:
            name = _trash_id(n)
        m = re.search(r"-(\d{9,})$", n)
        out.append({"f": n, "id": _trash_id(n), "name": name, "t": int(m[1]) if m else 0})
    return sorted(out, key=lambda x: -x["t"])


def restore(f: str) -> str:
    """Đưa dự án đã xoá từ projects/.trash về lại projects/<mã>."""
    if f not in {x["f"] for x in trash_list()}:
        raise ValueError("Không thấy dự án này trong thùng rác")
    pid = _trash_id(f)
    if (PROJECTS / pid).exists():
        raise ValueError(f"Đang có dự án khác dùng mã {pid}, chưa khôi phục được")
    (PROJECTS / ".trash" / f).rename(PROJECTS / pid)
    return pid


def delete(pid: str) -> None:
    import shutil
    import time
    if pid == DEFAULT:
        raise ValueError("Không xoá dự án mặc định")
    if pid not in ids():
        raise ValueError("Không có dự án này")
    trash = PROJECTS / ".trash"
    trash.mkdir(exist_ok=True)
    shutil.move(str(PROJECTS / pid), str(trash / f"{pid}-{int(time.time())}"))
