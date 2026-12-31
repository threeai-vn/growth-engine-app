"""Rút bộ nhận diện của một dự án từ NGUỒN anh đưa: đường link, file tải lên (ảnh, PDF, Word, Markdown, văn bản, SVG…), chữ dán vào.

    .venv/bin/python tools/brandkit.py <pid>      # rút lại từ nguồn đang có

Nguồn:   projects/<pid>/brand/sources/            file anh tải lên + sources.json {urls, note} + notes.md (chữ dán)
Trung gian: …/sources/_web/<n>.{html,txt,png,json}  trang đã tải, chữ của trang, ảnh chụp trang, số đo (màu, phông trong CSS)
            …/sources/_evidence.json               màu ĐO được từ ảnh và CSS, phông tìm thấy
Ra:      projects/<pid>/brand/identity.json        tên, khẩu hiệu, bảng màu, phông, logo, giọng điệu, kiểu hình, điều tránh, chỗ chưa chắc
         projects/<pid>/skills/concept.md          bản chữ (chỉ ghi khi chưa có hoặc do chính máy này viết)
Mã màu chỉ lấy từ số ĐO (CSS của trang, điểm ảnh của file ảnh); model chỉ chọn và đặt tên, không tự nghĩ mã màu.
"""
from __future__ import annotations

import html
import json
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

import llm
import project as PRJ

MARK = "<!-- brandkit: file do máy rút bộ nhận diện viết; sửa tay thì xoá dòng này để máy không ghi đè -->"
IMG = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp")
MAXF = 40 * 1024 * 1024
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"


def bdir(pid: str) -> Path:
    return PRJ.PROJECTS / pid / "brand"


def sdir(pid: str) -> Path:
    d = bdir(pid) / "sources"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _safe(name: str) -> str:
    name = Path(name or "file").name
    stem, ext = Path(name).stem, Path(name).suffix.lower()
    stem = re.sub(r"[^\w\-. ]+", "_", stem, flags=re.UNICODE).strip(" ._")[:80] or "file"
    return stem + re.sub(r"[^a-z0-9.]", "", ext)[:8]


def add_file(pid: str, name: str, data: bytes) -> str:
    if len(data) > MAXF:
        raise ValueError("File lớn hơn 40 MB")
    if not data:
        raise ValueError("File rỗng")
    f = sdir(pid) / _safe(name)
    if f.name.startswith("_") or f.name in ("sources.json", "notes.md"):
        f = f.with_name("f" + f.name)
    f.write_bytes(data)
    return f.name


def set_meta(pid: str, urls: list[str] | None, note: str | None) -> dict:
    f = sdir(pid) / "sources.json"
    m = json.loads(f.read_text()) if f.exists() else {"urls": []}
    if urls is not None:
        ok = []
        for u in urls:
            u = (u or "").strip()
            if not u:
                continue
            if not re.match(r"https?://", u):
                u = "https://" + u
            if urllib.parse.urlparse(u).netloc and u not in ok:
                ok.append(u)
        m["urls"] = ok[:8]
    f.write_text(json.dumps(m, ensure_ascii=False, indent=1))
    if note is not None:
        (sdir(pid) / "notes.md").write_text(note.strip() + "\n") if note.strip() else (sdir(pid) / "notes.md").unlink(missing_ok=True)
    return m


def _status(pid: str, **kw) -> None:
    (bdir(pid) / ".extract.json").write_text(json.dumps({"t": time.time(), **kw}, ensure_ascii=False))


def state(pid: str) -> dict:
    d, b = sdir(pid), bdir(pid)
    m = json.loads((d / "sources.json").read_text()) if (d / "sources.json").exists() else {"urls": []}
    files = [{"name": f.name, "size": f.stat().st_size} for f in sorted(d.iterdir()) if f.is_file() and not f.name.startswith(("_", ".")) and f.name not in ("sources.json", "notes.md")]
    note = (d / "notes.md").read_text() if (d / "notes.md").exists() else ""
    try:
        st = json.loads((b / ".extract.json").read_text())
        if st.get("step") and not st.get("done") and not st.get("error") and time.time() - st["t"] > 900:
            st = {"error": "Việc rút dừng giữa chừng, bấm rút lại"}
    except Exception:
        st = {}
    ident = json.loads((b / "identity.json").read_text()) if (b / "identity.json").exists() else None
    return {"urls": m.get("urls") or [], "files": files, "note": note, "status": st, "identity": ident}


# ---------------------------------------------------------------- đo
def _hexes(css: str) -> Counter:
    c = Counter()
    for h in re.findall(r"#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b", css):
        h = h.lower()
        c["#" + (h if len(h) == 6 else "".join(x * 2 for x in h))] += 1
    for r, g, b in re.findall(r"rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})", css):
        if max(int(r), int(g), int(b)) <= 255:
            c["#%02x%02x%02x" % (int(r), int(g), int(b))] += 1
    return c


def _fonts(css: str) -> Counter:
    c = Counter()
    for decl in re.findall(r"font-family\s*:\s*([^;}{]+)", css):
        first = decl.split(",")[0].strip().strip("'\" ")
        if first and not first.startswith(("var(", "inherit", "-apple", "system-ui", "BlinkMac")) and len(first) < 40:
            c[first] += 1
    for fam in re.findall(r"fonts\.googleapis\.com/css2?\?family=([^&\"')]+)", css):
        for one in urllib.parse.unquote(fam).split("|"):
            c[one.split(":")[0].replace("+", " ")] += 3
    return c


def _get(url: str, cap: int) -> bytes:
    if urllib.parse.urlparse(url).scheme not in ("http", "https"):
        raise ValueError("chỉ nhận link http/https")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "vi,en;q=0.8"}), timeout=25) as r:
        return r.read(cap)


def image_colors(f: Path, n: int = 12) -> list[str]:
    """Màu chiếm nhiều nhất trong một ảnh, đo bằng ffmpeg (không cần thư viện ảnh)."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vf", f"scale=96:96:force_original_aspect_ratio=decrease,palettegen=max_colors={n}:reserve_transparent=0:stats_mode=full",
                        "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, timeout=60)
    out, px = [], r.stdout
    for i in range(0, min(len(px), n * 3), 3):
        h = "#%02x%02x%02x" % (px[i], px[i + 1], px[i + 2])
        if h not in out:
            out.append(h)
    return out


def _web(pid: str, i: int, url: str) -> dict:
    w = sdir(pid) / "_web"
    w.mkdir(exist_ok=True)
    rec = {"url": url}
    try:
        raw = _get(url, 3_000_000).decode("utf-8", "replace")
    except Exception as e:
        rec["error"] = f"không tải được trang: {str(e)[:120]}"
        return rec
    (w / f"{i}.html").write_text(raw)
    meta = lambda k: next((html.unescape(m) for m in re.findall(rf'<meta[^>]+(?:name|property)=["\']{k}["\'][^>]+content=["\']([^"\']*)', raw, re.I)), "") or \
        next((html.unescape(m) for m in re.findall(rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:name|property)=["\']{k}["\']', raw, re.I)), "")
    t = re.search(r"<title[^>]*>(.*?)</title>", raw, re.I | re.S)
    rec.update(title=html.unescape(t.group(1).strip())[:200] if t else "", description=meta("description") or meta("og:description"), site=meta("og:site_name"), theme_color=meta("theme-color"))
    css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", raw, re.I | re.S)) + "\n" + "\n".join(re.findall(r'style=["\']([^"\']+)', raw)) + "\n" + raw   # link phông Google nằm trong thẻ <link>
    for href in re.findall(r'<link[^>]+rel=["\']?stylesheet["\']?[^>]*href=["\']([^"\']+)', raw, re.I)[:5] + re.findall(r'<link[^>]+href=["\']([^"\']+)["\'][^>]*rel=["\']?stylesheet', raw, re.I)[:5]:
        try:
            css += "\n" + _get(urllib.parse.urljoin(url, html.unescape(href)), 1_500_000).decode("utf-8", "replace")
        except Exception:
            pass
    rec["css_colors"] = [[h, n] for h, n in _hexes(css).most_common(14)]
    rec["fonts"] = [[f, n] for f, n in _fonts(css).most_common(8)]
    text = re.sub(r"<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw, flags=re.I | re.S)
    text = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", text))).strip()
    (w / f"{i}.txt").write_text(text[:8000])
    imgs = [meta("og:image")] + re.findall(r'<link[^>]+rel=["\'](?:apple-touch-icon|icon|shortcut icon)["\'][^>]*href=["\']([^"\']+)', raw, re.I)[:2]
    rec["images"] = []
    for k, src in enumerate(x for x in imgs if x):
        try:
            data = _get(urllib.parse.urljoin(url, html.unescape(src)), 6_000_000)
            ext = Path(urllib.parse.urlparse(src).path).suffix.lower()
            f = w / f"{i}_img{k}{ext if ext in IMG + ('.svg', '.ico') else '.png'}"
            f.write_bytes(data)
            rec["images"].append(f.name)
        except Exception:
            pass
    try:   # ảnh chụp trang để model NHÌN bố cục và kiểu hình (thiếu cũng không sao)
        shot = w / f"{i}.png"
        subprocess.run(["node", str(Path(__file__).with_name("brand_shot.cjs")), url, str(shot)], capture_output=True, timeout=90)
        if shot.exists():
            rec["shot"] = shot.name
    except Exception:
        pass
    (w / f"{i}.json").write_text(json.dumps(rec, ensure_ascii=False, indent=1))
    return rec


def extract(pid: str) -> dict:
    cfg, d = PRJ.load(pid), sdir(pid)
    st = state(pid)
    if not (st["urls"] or st["files"] or st["note"].strip()):
        _status(pid, error="Chưa có nguồn nào (link, file hoặc chữ dán)")
        raise SystemExit("Chưa có nguồn")
    ev = {"web": [], "images": {}, "docs": []}
    for i, u in enumerate(st["urls"]):
        _status(pid, step=f"Đang đọc trang {i + 1}/{len(st['urls'])}: {u[:60]}")
        ev["web"].append(_web(pid, i, u))
    _status(pid, step="Đang đo màu trong ảnh và chuyển file văn bản")
    reads = []
    for f in sorted(d.iterdir()):
        if not f.is_file() or f.name.startswith(("_", ".")) or f.name == "sources.json":
            continue
        ext = f.suffix.lower()
        if ext in IMG:
            try:
                ev["images"][f.name] = image_colors(f)
            except Exception:
                pass
            reads.append(f.name)
        elif ext in (".docx", ".doc", ".rtf", ".odt", ".pages", ".html", ".htm"):   # macOS có sẵn textutil
            out = d / "_web" / (f.name + ".txt")
            out.parent.mkdir(exist_ok=True)
            subprocess.run(["textutil", "-convert", "txt", str(f), "-output", str(out)], capture_output=True, timeout=60)
            if out.exists():
                reads.append(f"_web/{out.name}"); ev["docs"].append(f.name)
            else:
                ev["docs"].append(f.name + " (không chuyển được sang chữ)")
        elif ext == ".svg" or ext in (".css", ".json", ".md", ".txt", ".csv", ".yaml", ".yml", ".pdf"):
            if ext in (".svg", ".css", ".json"):
                txt = f.read_text(errors="replace")
                cs, fs = _hexes(txt), _fonts(txt)
                if cs:
                    ev["images"][f.name] = [h for h, _ in cs.most_common(10)]
                if fs:
                    ev.setdefault("file_fonts", {})[f.name] = [x for x, _ in fs.most_common(6)]
            reads.append(f.name); ev["docs"].append(f.name)
        else:
            ev["docs"].append(f.name + " (định dạng chưa đọc được, bỏ qua)")
    for w in ev["web"]:
        for im in (w.get("images") or []) + ([w["shot"]] if w.get("shot") else []):
            p = d / "_web" / im
            if p.suffix.lower() in IMG:
                try:
                    ev["images"]["_web/" + im] = image_colors(p)
                except Exception:
                    pass
                reads.append("_web/" + im)
        if not w.get("error"):
            reads.append(f"_web/{ev['web'].index(w)}.txt")
    (d / "_evidence.json").write_text(json.dumps(ev, ensure_ascii=False, indent=1))
    _status(pid, step="Model đang đọc nguồn và viết bộ nhận diện (1–4 phút)")
    prompt = f"""Bạn rút BỘ NHẬN DIỆN thương hiệu cho dự án nội dung "{cfg.get('name')}" từ các nguồn chủ dự án đưa. Thư mục nguồn: {d}

Đọc bằng công cụ Read (ảnh và PDF cũng đọc được): {json.dumps(reads[:40], ensure_ascii=False)}
Số ĐO sẵn (màu trong CSS của trang, màu chiếm nhiều trong từng ảnh, phông tìm thấy): {d / '_evidence.json'}

Luật:
- Mã màu trong "palette" CHỈ được lấy từ các mã có trong _evidence.json. Không tự nghĩ mã màu từ việc nhìn ảnh. Bỏ màu nền trình duyệt mặc định và màu của ảnh chụp không thuộc thương hiệu. 4–8 màu, mỗi màu ghi nó dùng cho việc gì và lấy từ nguồn nào.
- Phông: chỉ ghi tên phông thấy trong nguồn (CSS, tài liệu). Nếu chỉ nhìn thấy trên ảnh thì ghi mô tả kiểu chữ và để "name" rỗng.
- Không bịa. Mục nào nguồn không cho thấy thì để rỗng và ghi vào "unsure".
- Viết tiếng Việt, ngắn, cụ thể. Tên riêng, khẩu hiệu giữ nguyên văn.

Trả về DUY NHẤT một khối JSON, không chữ nào khác:
{{"name": "", "tagline": "", "summary": "2–3 câu: thương hiệu này là gì, cho ai",
 "palette": [{{"name": "", "hex": "#rrggbb", "use": "", "from": "tên nguồn"}}],
 "fonts": [{{"role": "tiêu đề | thân bài | nhấn", "name": "", "look": "mô tả kiểu chữ", "from": ""}}],
 "logo": {{"desc": "", "file": "tên file nguồn chứa logo, nếu có"}},
 "tone": ["3–5 gạch đầu dòng về giọng điệu, cách xưng hô"],
 "imagery": ["3–5 gạch đầu dòng về kiểu hình: minh hoạ hay ảnh thật, nét, bố cục, nhân vật"],
 "dont": ["điều thương hiệu tránh, nếu nguồn có nói"],
 "concept": "một đoạn 4–6 câu dùng làm concept hình cho video và bài đăng của dự án",
 "unsure": ["điều chưa chắc hoặc nguồn mâu thuẫn nhau"]}}"""
    r = llm.ask(PRJ.llm_cli(pid), prompt, d, [d], timeout=600)
    m = re.search(r"\{.*\}", r.stdout or "", re.S)
    if not m:
        _status(pid, error="Model không trả về JSON: " + ((r.stderr or r.stdout or "")[-200:]))
        raise SystemExit("Model không trả về JSON")
    try:
        ident = json.loads(m.group(0))
    except Exception as e:
        _status(pid, error=f"JSON hỏng: {e}")
        raise SystemExit("JSON hỏng")
    measured = {h for hs in ev["images"].values() for h in hs} | {h for w in ev["web"] for h, _ in w.get("css_colors") or []} | {(w.get("theme_color") or "").lower() for w in ev["web"]}
    for c in ident.get("palette") or []:   # kiểm lại: mã nào không nằm trong số đo thì đánh dấu, không lặng lẽ tin
        c["hex"] = (c.get("hex") or "").lower()
        c["measured"] = c["hex"] in measured
    ident["extracted_at"] = int(time.time())
    ident["sources"] = {"urls": st["urls"], "files": [f["name"] for f in st["files"]], "note": bool(st["note"].strip()), "skipped": [x for x in ev["docs"] if "(" in x], "web_errors": [w["url"] for w in ev["web"] if w.get("error")]}
    (bdir(pid) / "identity.json").write_text(json.dumps(ident, ensure_ascii=False, indent=1))
    wrote = _write_concept(pid, ident)
    _status(pid, done=True, concept=wrote)
    return ident


def _write_concept(pid: str, I: dict) -> str:
    """Ghi skills/concept.md và project.json → concept, nhưng chỉ khi chỗ đó còn trống / TODO / do máy này viết lần trước."""
    d = PRJ.PROJECTS / pid
    f = d / "skills" / "concept.md"
    out = []
    if not f.exists() or MARK in f.read_text():
        L = [f"# Concept · {I.get('name') or pid}", MARK, "", I.get("summary") or "", "", f"**Khẩu hiệu:** {I.get('tagline')}" if I.get("tagline") else "", "", "## Concept hình", I.get("concept") or "", "", "## Bảng màu"]
        L += [f"- `{c.get('hex')}` {c.get('name')}: {c.get('use')}" + ("" if c.get("measured") else " (mã CHƯA khớp số đo, cần kiểm)") for c in I.get("palette") or []]
        L += ["", "## Chữ"] + [f"- {x.get('role')}: {x.get('name') or '(chưa rõ tên phông)'}" + (f", {x.get('look')}" if x.get("look") else "") for x in I.get("fonts") or []]
        for h, k in (("Giọng điệu", "tone"), ("Kiểu hình", "imagery"), ("Tránh", "dont"), ("Chưa chắc", "unsure")):
            if I.get(k):
                L += ["", f"## {h}"] + [f"- {x}" for x in I[k]]
        L += ["", "Bản đủ: `brand/identity.json`. Nguồn: `brand/sources/`."]
        f.parent.mkdir(exist_ok=True)
        f.write_text("\n".join(x for x in L if x is not None) + "\n")
        out.append("skills/concept.md")
    pj = d / "project.json"
    cfg = json.loads(pj.read_text())
    ch = False
    if (cfg.get("concept") or "").startswith("TODO") and I.get("concept"):
        cfg["concept"] = I["concept"]; ch = True; out.append("project.json concept")
    if "skills/concept.md" not in (cfg.get("skills") or []) and f.exists():
        cfg.setdefault("skills", []).append("skills/concept.md"); ch = True
    if ch:
        pj.write_text(json.dumps(cfg, ensure_ascii=False, indent=2))
    return ", ".join(out) or "không ghi đè (concept đã có, do anh viết)"


if __name__ == "__main__":
    print(json.dumps(extract(sys.argv[1]), ensure_ascii=False, indent=1)[:3000])
