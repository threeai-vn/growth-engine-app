"""BẢN MỔ XẺ một video dài YouTube làm tham chiếu: lời thoại theo mốc giờ, nhịp cắt cảnh, bảng khung hình, thumbnail của kênh,
rồi Claude viết bản phân tích (cấu trúc, hook, dựng, styling, thumbnail + tiêu đề, cách áp dụng).

    .venv/bin/python tools/teardown.py <dự-án> <kênh> <id video> [--keep]

Kết quả: data/long/teardown/<id>/index.html (+ teardown.md, transcript.json, cuts.json, sheet_*.jpg, thumbs.jpg, meta.json).
MP4 chỉ cần trong lúc phân tích: chưa có thì tải, phân tích xong xoá bản vừa tải (trừ khi --keep hoặc file đã có sẵn từ trước).
"""
from __future__ import annotations

import html
import json
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import radar  # noqa: E402
import longform  # noqa: E402
import project as PRJ  # noqa: E402

OUT = longform.LONG / "teardown"
STEP, COLS, ROWS = 15, 5, 4   # 1 khung hình mỗi 15 giây, mỗi bảng 5×4 = 20 khung = 5 phút


def log(s: str) -> None:
    print(s, flush=True)


def mmss(t: float) -> str:
    t = int(t)
    return f"{t // 60}:{t % 60:02d}"


def transcript(vid: str, d: Path, mp4: Path) -> tuple[list[dict], str]:
    """Phụ đề YouTube (không cần file); không có thì cho Whisper nghe MP4. Trả [{t, text}] + nguồn."""
    import yt_dlp
    try:
        with yt_dlp.YoutubeDL({"skip_download": True, "writesubtitles": True, "writeautomaticsub": True, "subtitleslangs": ["en", "en-orig", "vi"],
                               "subtitlesformat": "json3", "outtmpl": str(d / "sub"), "quiet": True, "no_warnings": True, **radar.yt_auth()}) as ydl:
            ydl.download([f"https://www.youtube.com/watch?v={vid}"])
    except Exception as e:
        log(f"  ⚠️  Không lấy được phụ đề YouTube ({type(e).__name__})")
    for f in sorted(d.glob("sub.*.json3"), key=lambda f: ("orig" not in f.name, f.name)):
        segs = []
        for ev in json.loads(f.read_text()).get("events", []):
            txt = "".join(s.get("utf8", "") for s in ev.get("segs") or []).replace("\n", " ").strip()
            if txt:
                segs.append({"t": ev.get("tStartMs", 0) / 1000, "text": txt})
        if segs:
            return segs, "phụ đề YouTube"
    exe = Path.home() / ".local/bin/mlx_whisper"
    subprocess.run([str(exe), str(mp4), "--model", "mlx-community/whisper-large-v3-turbo", "--output-format", "json", "--output-dir", str(d), "--output-name", "whisper"],
                   capture_output=True, text=True)
    w = d / "whisper.json"
    if w.exists():
        return [{"t": s["start"], "text": s["text"].strip()} for s in json.loads(w.read_text()).get("segments", [])], "Whisper nghe lại"
    return [], "không có"


def blocks(segs: list[dict], span: int = 20) -> list[dict]:
    """Gộp lời thành khối ~20 giây cho dễ đọc."""
    out: list[dict] = []
    for s in segs:
        if out and s["t"] - out[-1]["t"] < span:
            out[-1]["text"] += " " + s["text"]
        else:
            out.append({"t": s["t"], "text": s["text"]})
    for b in out:
        b["text"] = re.sub(r"\s+", " ", b["text"]).strip()
    return out


def cuts(mp4: Path) -> list[float]:
    """Mốc đổi cảnh (ffmpeg scene > 0.3 trên bản thu nhỏ)."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(mp4), "-vf", "scale=320:-2,select='gt(scene,0.30)',showinfo", "-an", "-f", "null", "-"],
                       capture_output=True, text=True)
    return [round(float(x), 2) for x in re.findall(r"pts_time:([0-9.]+)", r.stderr)]


def sheets(mp4: Path, d: Path, dur: float) -> list[dict]:
    per = STEP * COLS * ROWS
    out = []
    for n, start in enumerate(range(0, int(dur), per)):
        f = d / f"sheet_{n + 1:02d}.jpg"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", str(start), "-t", str(per), "-i", str(mp4),
                        "-vf", f"fps=1/{STEP},scale=384:216:force_original_aspect_ratio=decrease,pad=384:216:(ow-iw)/2:(oh-ih)/2,tile={COLS}x{ROWS}:padding=4:margin=4",
                        "-frames:v", "1", "-q:v", "4", str(f)], capture_output=True)
        if f.exists():
            out.append({"file": f.name, "from": start, "to": min(start + per, int(dur))})
    return out


def thumbs_sheet(handle: str, d: Path) -> list[dict]:
    vs = sorted((v for v in longform.chan(handle).get("videos", []) if v.get("top") and v.get("thumb")), key=lambda v: v["rank"])[:10]
    if not vs:
        return []
    cmd = ["ffmpeg", "-loglevel", "error", "-y"]
    for v in vs:
        cmd += ["-i", str(radar.DATA / v["thumb"])]
    n = len(vs)
    fc = "".join(f"[{i}]scale=384:216[s{i}];" for i in range(n)) + "".join(f"[s{i}]" for i in range(n)) + f"xstack=inputs={n}:layout=" + "|".join(
        f"{(i % 5) * 388}_{(i // 5) * 220}" for i in range(n)) + ":fill=black"
    subprocess.run(cmd + ["-filter_complex", fc, "-frames:v", "1", "-q:v", "4", str(d / "thumbs.jpg")], capture_output=True)
    return [{"rank": v["rank"], "title": v["title"], "views": v["views"], "outlier": v.get("outlier")} for v in vs]


PROMPT = """Bạn là biên tập viên YouTube giàu kinh nghiệm. Hãy MỔ XẺ một video dài để chủ kênh ({kenh}) dùng làm THAM CHIẾU về kịch bản, cách dựng, styling và thumbnail. Chỉ rút cấu trúc và kỹ thuật, không chép lời hay hình.

VIDEO: "{title}" · kênh {channel} ({followers} người đăng ký) · {views} lượt xem = {outlier}x trung vị của kênh ({median} lượt xem) · dài {dur} · {likes} thích · {comments} bình luận.
Mô tả video: {desc}

DỮ LIỆU ĐÃ ĐO:
1) Lời thoại theo mốc giờ ({src}):
{script}

2) Nhịp đổi cảnh (máy đo, mỗi phút có bao nhiêu lần đổi cảnh; tổng {ncut} lần, trung bình {cpm} lần/phút):
{cutline}

3) Bảng khung hình, mỗi {step} giây 1 khung, xếp {cols} cột × {rows} hàng, đọc từ trái sang phải rồi xuống dòng (ĐỌC bằng công cụ Read):
{sheetlist}

4) Thumbnail của chính video này: {thumb}
5) Thumbnail 10 video nhiều lượt xem nhất của kênh, xếp 5 cột × 2 hàng theo thứ hạng (Read): {thumbs}
{toplist}

HÃY VIẾT bản mổ xẻ bằng TIẾNG VIỆT, định dạng Markdown, CHỈ dùng tiêu đề "## ", gạch đầu dòng "- " và **chữ đậm** (không bảng, không code, không mở đầu, không kết luận xã giao).
Mỗi nhận định phải kèm bằng chứng: mốc giờ (m:ss), câu trích ngắn bằng tiếng Anh nguyên gốc, hoặc số đo. Thứ gì chỉ suy đoán thì ghi rõ "(suy đoán)". Đúng 8 mục, theo thứ tự:

## Vì sao video này thắng
3–4 gạch đầu dòng: ý tưởng, lời hứa, đối tượng, yếu tố khiến nó vượt trội so với các video khác của kênh.
## Tiêu đề và thumbnail
Công thức tiêu đề (mẫu câu có thể điền lại), bố cục thumbnail của video này, và điểm chung của 10 thumbnail top của kênh (mặt, số chữ, màu, vật thể, cảm xúc).
## Hook 30 giây đầu
Chia theo từng câu / từng nhịp với mốc giờ: mỗi câu làm nhiệm vụ gì (gây tò mò, lời hứa, bằng chứng, mở vòng lặp…), trên hình đang có gì.
## Cấu trúc toàn bài
Danh sách các phần với mốc giờ bắt đầu–kết thúc, mục đích từng phần, câu chuyển đoạn, chỗ cài giữ chân (mở vòng lặp, hứa trước phần sau), vị trí và cách CTA.
## Nhịp dựng
Dùng số đo nhịp đổi cảnh: phần nào dồn, phần nào chậm, vì sao. Ước tỉ lệ các loại hình (mặt người nói, quay màn hình, đồ hoạ / chữ, B-roll) dựa trên bảng khung hình.
## Styling
Bối cảnh quay, ánh sáng, khung hình, màu chủ đạo, kiểu chữ đè (font, màu, vị trí, khi nào xuất hiện), đồ hoạ lặp lại, kiểu B-roll. Mô tả đủ cụ thể để một editor làm lại được.
## Công thức rút ra
5–7 nguyên tắc ngắn có thể áp dụng cho video khác.
## Áp dụng cho video của bạn
Checklist cụ thể cho một video 10–15 phút: dàn bài theo đúng nhịp của video này (ghi mốc giờ gợi ý), số cảnh / đồ hoạ cần chuẩn bị, 3 hướng tiêu đề + ý tưởng thumbnail theo công thức trên (chủ đề để trống dạng [chủ đề]).
"""


def md_html(md: str) -> str:
    out, ul = [], False
    for ln in md.splitlines():
        t = html.escape(ln.strip())
        t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
        t = re.sub(r"\[(ĐIỀN|KIỂM)(:[^\]]*)?\]", lambda x: f'<mark class="{"fill" if x.group(1) == "ĐIỀN" else "chk"}">{x.group(0)}</mark>', t)
        if ln.startswith("# "):
            continue
        if ln.startswith("### "):
            out.append(("</ul>" if ul else "") + f"<h3>{t[4:].strip()}</h3>")
            ul = False
        elif ln.strip().startswith("[HÌNH"):
            out.append(("</ul>" if ul else "") + f'<p class="cue">{t}</p>')
            ul = False
        elif ln.startswith("## "):
            out.append(("</ul>" if ul else "") + f"<h2>{t[3:].strip()}</h2>")
            ul = False
        elif re.match(r"\s*([-*]|\d+\.) ", ln):
            lvl = "sub" if ln.startswith(("  ", "\t")) else ""
            out.append(("" if ul else "<ul>") + f'<li class="{lvl}">{re.sub(r"^[-*] ", "", t)}</li>')
            ul = True
        elif t:
            out.append(("</ul>" if ul else "") + f"<p>{t}</p>")
            ul = False
    return "\n".join(out) + ("</ul>" if ul else "")


WPS = 3.0   # chữ / giây khi nói tiếng Việt tự nhiên (bản nháp 1.900 chữ ≈ 10,5 phút)


def _spoken(lines: list[str]) -> int:
    t = " ".join(ln for ln in lines if ln.strip() and not ln.strip().startswith(("[HÌNH", "- ", "* ")))
    return len(re.sub(r"\[[^\]]*\]", " ", t).split())


def draft_parts(md: str) -> list[dict]:
    """Tách bản nháp thành khối "## "; khối Kịch bản tách tiếp thành từng phần "### " kèm dòng mô tả (- **Tên:** …)."""
    out, cur = [], None
    for ln in md.splitlines():
        if ln.startswith("## "):
            cur = {"title": ln[3:].strip(), "lines": []}
            out.append(cur)
        elif cur:
            cur["lines"].append(ln)
    for b in out:
        if not b["title"].lower().startswith("kịch bản"):
            continue
        secs, sc = [], None
        for ln in b["lines"]:
            if ln.startswith("### "):
                h = ln[4:].strip()
                tm, _, name = h.partition("·")
                sc = {"time": tm.strip() if name else "", "name": (name or h).strip(), "meta": {}, "lines": []}
                secs.append(sc)
            elif sc is not None:
                mm = re.match(r"- \*\*(.+?):\*\*\s*(.*)", ln)
                if mm and not _spoken(sc["lines"]):
                    sc["meta"][mm.group(1).strip()] = mm.group(2).strip()
                else:
                    sc["lines"].append(ln)
        b["secs"] = secs
    return out


def draft_html(md: str, ver: str) -> str:
    """Bản nháp dạng thẻ: mỗi phần có mốc giờ, tóm tắt 1 dòng, số chữ, ô cần điền / kiểm, chỗ để bàn và ô góp ý."""
    esc = html.escape
    h, total = [], 0
    for b in draft_parts(md):
        if "secs" not in b:
            op = ""
            h.append(f'<details class="blk"{op}><summary>{esc(b["title"])}</summary>{md_html(chr(10).join(b["lines"]))}</details>')
            continue
        h.append(f'<h2>{esc(b["title"])}</h2><div class="secs">')
        for n, sc in enumerate(b["secs"], 1):
            body = "\n".join(sc["lines"])
            w = _spoken(sc["lines"])
            total += w
            summ = next((v for k, v in sc["meta"].items() if k.lower().startswith("tóm tắt")), "")
            if not summ:
                summ = next((ln.strip() for ln in sc["lines"] if ln.strip() and not ln.strip().startswith(("[", "-"))), "")[:150]
            ban = next((v for k, v in sc["meta"].items() if k.lower().startswith("để bàn")), "")
            rest = "".join(f"<li><b>{esc(k)}:</b> {esc(v)}</li>" for k, v in sc["meta"].items() if not k.lower().startswith(("tóm tắt", "để bàn")))
            nf, nk = len(re.findall(r"\[ĐIỀN", body)), len(re.findall(r"\[KIỂM", body))
            h.append(f'<section class="sec" data-k="{ver}-{n}" data-h="{esc(sc["time"])} · {esc(sc["name"])}"><div class="sh"><span class="no">{n}</span><span class="tm">{esc(sc["time"])}</span>'
                     f'<b>{esc(sc["name"])}</b><span class="st">{w} chữ · ~{round(w / WPS)} giây</span>'
                     + (f'<span class="bd fill">{nf} điền</span>' if nf else "") + (f'<span class="bd chk">{nk} kiểm</span>' if nk else "")
                     + f'<span class="bd nc" hidden>💬 có góp ý</span></div><div class="sum">{md_html(summ)}</div>'
                     f'<div class="sb">' + (f'<ul class="mt">{rest}</ul>' if rest else "") + (f'<div class="ban">💡 <b>Để bàn:</b> {esc(ban)}</div>' if ban else "")
                     + f'{md_html(body)}</div><div class="nt"><textarea rows="2" placeholder="Góp ý cho phần này (tự lưu)…"></textarea></div></section>')
        h.append("</div>")
    mins = total / WPS / 60
    head = (f'<div class="dsum">Tổng lời nói: <b>{total} chữ</b>, khoảng <b>{int(mins)} phút {round(mins % 1 * 60):02d} giây</b> ở nhịp {WPS:g} chữ/giây.</div>'
            f'<div class="nt all" data-k="{ver}-all"><textarea rows="2" placeholder="Góp ý chung cho cả bản nháp (tự lưu)…"></textarea></div>')
    return f'<div class="dv" data-ver="{ver}">{head}{"".join(h)}</div>'


DR_CSS = """
.dbar{position:sticky;top:52px;z-index:4;background:var(--bg);display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
.dbar button{background:transparent;border:1px solid var(--line);color:var(--text);border-radius:8px;padding:5px 11px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.dbar button.on{background:#7c5cff;border-color:#7c5cff;color:#fff}.dbar .sp{flex:1}.dbar .lb{color:var(--muted);font-size:12px}
.dv{display:none}body[data-ver=v2] .dv[data-ver=v2],body[data-ver=v1] .dv[data-ver=v1]{display:block}
.dsum{color:var(--muted);font-size:13px;margin:12px 0 6px}
.blk{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:10px 14px;margin:10px 0}.blk summary{color:var(--acc);font-size:15px}
.blk h3{color:#c9b8ff}
.sec{background:var(--panel);border:1px solid var(--line);border-radius:10px;margin:8px 0;padding:10px 14px}
.sh{display:flex;gap:8px;align-items:center;flex-wrap:wrap;cursor:pointer}.sh b{font-size:15px}
.no{background:#262931;border-radius:50%;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:800}
.tm{color:var(--acc);font-variant-numeric:tabular-nums;font-size:13px;font-weight:700}.st{color:var(--muted);font-size:12px;margin-left:auto}
.bd{font-size:11px;font-weight:800;border-radius:5px;padding:1px 6px;color:#111}.bd.fill{background:#ffd666}.bd.chk{background:#ff9d8a}.bd.nc{background:#7c5cff;color:#fff}
.sum{color:#c3c7d0;font-size:13.5px;margin-top:4px}.sum p{margin:0}
.mt{font-size:13px;color:#aab0bd;margin:10px 0 4px}.ban{background:#221c38;border-left:3px solid #7c5cff;border-radius:0 6px 6px 0;padding:6px 10px;font-size:13.5px;margin:8px 0}
.sb{border-top:1px dashed var(--line);margin-top:8px;padding-top:2px}
.nt textarea{width:100%;background:#101216;border:1px solid var(--line);border-radius:8px;color:var(--text);font:inherit;font-size:13.5px;padding:7px 10px;margin-top:8px;resize:vertical}
.nt textarea:focus{outline:none;border-color:#7c5cff}.nt.all{margin-bottom:6px}
body[data-dm=quick] .sec:not(.open) .sb{display:none}body[data-dm=quick] .sec:not(.open):not(.has) .nt{display:none}
body[data-dm=talk] .cue,body[data-dm=talk] .mt,body[data-dm=talk] .ban,body[data-dm=talk] .sum,body[data-dm=talk] .nt,body[data-dm=talk] .blk{display:none}
body[data-dm=talk] .sb{border-top:0;margin-top:0}body[data-dm=talk] .sb p{font-size:16.5px;line-height:1.75}
#toast{position:fixed;bottom:18px;left:50%;transform:translateX(-50%);background:#7c5cff;color:#fff;padding:8px 14px;border-radius:9px;font-size:13px;font-weight:700;opacity:0;transition:opacity .2s;pointer-events:none}#toast.on{opacity:1}
"""

DR_JS = """
(() => {
  const VID = document.body.dataset.vid, B = document.body, $$ = (q, r) => [...(r || document).querySelectorAll(q)];
  const toast = s => { const t = document.getElementById("toast"); t.textContent = s; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 1800); };
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  const mode = m => { B.dataset.dm = m; $$(".dbar [data-m]").forEach(b => b.classList.toggle("on", b.dataset.m === m)); ls("rr-td-mode", m); };
  const ver = v => { B.dataset.ver = v; $$(".dbar [data-v]").forEach(b => b.classList.toggle("on", b.dataset.v === v)); };
  $$(".dbar [data-m]").forEach(b => b.onclick = () => mode(b.dataset.m));
  $$(".dbar [data-v]").forEach(b => b.onclick = () => ver(b.dataset.v));
  mode(ls("rr-td-mode") || "quick"); ver(document.querySelector('.dv[data-ver="v2"]') ? "v2" : "v1");
  $$(".sec .sh").forEach(h => h.onclick = () => h.parentNode.classList.toggle("open"));
  const all = on => $$(".sec").forEach(s => s.classList.toggle("open", on));
  document.getElementById("d-open").onclick = () => { const on = !document.querySelector(".dv[data-ver=" + B.dataset.ver + "] .sec.open"); all(on); };
  // góp ý: lưu về máy chủ (notes.json cạnh bản nháp), hỏng mạng thì giữ tạm trong trình duyệt
  let NOTES = {};
  const mark = box => { const s = box.closest(".sec"); if (s) { const has = !!box.querySelector("textarea").value.trim(); s.classList.toggle("has", has); s.querySelector(".nc").hidden = !has; } };
  const key = box => box.dataset.k || box.closest(".sec").dataset.k;
  const fill = () => $$(".nt").forEach(box => { box.querySelector("textarea").value = NOTES[key(box)] || ""; mark(box); });
  fetch("/api/long_note?id=" + VID).then(r => r.json()).then(d => { NOTES = d.notes || {}; fill(); }).catch(() => { try { NOTES = JSON.parse(ls("rr-td-notes-" + VID) || "{}"); } catch (e) {} fill(); });
  $$(".nt textarea").forEach(ta => ta.oninput = () => {
    const box = ta.parentNode, k = key(box); NOTES[k] = ta.value; mark(box); ls("rr-td-notes-" + VID, JSON.stringify(NOTES));
    clearTimeout(ta._t); ta._t = setTimeout(() => fetch("/api/long_note?id=" + VID, {method: "POST", body: JSON.stringify({k, text: ta.value})}).then(r => { if (!r.ok) throw 0; toast("Đã lưu góp ý"); }).catch(() => toast("Chưa lưu được về máy chủ, đang giữ tạm trong trình duyệt")), 700);
  });
  document.getElementById("d-copy").onclick = () => {
    const v = B.dataset.ver, out = [];
    const g = NOTES[v + "-all"]; if (g && g.trim()) out.push("[Góp ý chung] " + g.trim());
    $$('.dv[data-ver="' + v + '"] .sec').forEach(s => { const t = (NOTES[s.dataset.k] || "").trim(); if (t) out.push("[" + s.dataset.h + "] " + t); });
    if (!out.length) return toast("Chưa có góp ý nào ở bản này");
    navigator.clipboard.writeText(out.join("\\n")).then(() => toast("Đã chép " + out.length + " góp ý"), () => toast("Trình duyệt không cho chép"));
  };
})();
"""


def page(d: Path, m: dict, md: str, bl: list[dict], per_min: list[int], sh: list[dict]) -> None:
    psy = (d / "psych.md").read_text() if (d / "psych.md").exists() else ""
    dr = (d / "draft.md").read_text() if (d / "draft.md").exists() else ""
    dr2 = (d / "draft2.md").read_text() if (d / "draft2.md").exists() else ""
    rv = (d / "review.md").read_text() if (d / "review.md").exists() else ""
    pb = playbook(m["pid"])
    tabs = '<div class="tabs"><button data-t="td" class="on">🔪 Mổ xẻ</button>' + ('<button data-t="psy">🧠 Tâm lý &amp; kinh tế học hành vi</button>' if psy else "") + (
        '<button data-t="rv">📏 Chấm kịch bản gốc</button>' if rv else "") + (
        '<button data-t="dr">✍️ Bản nháp kịch bản</button><button data-t="split">⇆ Song song: mổ xẻ | bản nháp</button>' if dr or dr2 else "") + (
        '<button data-t="pb">📚 Cẩm nang</button>' if pb else "") + "</div>"
    dbar = ('<div class="dbar"><span class="lb">Cách xem</span><button data-m="quick">⚡ Xem nhanh</button><button data-m="full">📄 Đầy đủ</button><button data-m="talk">🎙 Chỉ lời nói</button>'
            '<button id="d-open">Mở / thu tất cả</button><span class="sp"></span>'
            + ('<span class="lb">Phiên bản</span><button data-v="v2">Bản 2 (mới)</button><button data-v="v1">Bản 1</button>' if dr and dr2 else "")
            + '<button id="d-copy">📋 Chép toàn bộ góp ý</button></div>')
    drh = dbar + (draft_html(dr2, "v2") if dr2 else "") + (draft_html(dr, "v1") if dr else "")
    mx = max(per_min or [1]) or 1
    bars = "".join(f'<div class="b" title="phút {i}: {n} lần đổi cảnh"><i style="height:{max(3, round(n / mx * 100))}%"></i><span>{i}</span></div>' for i, n in enumerate(per_min))
    tr = "".join(f'<div class="tl"><a href="https://www.youtube.com/watch?v={m["id"]}&t={int(b["t"])}s" target="_blank" rel="noopener">{mmss(b["t"])}</a><span>{html.escape(b["text"])}</span></div>' for b in bl)
    shs = "".join(f'<figure><img loading="lazy" src="{s["file"]}"><figcaption>{mmss(s["from"])} → {mmss(s["to"])} · mỗi {STEP} giây 1 khung</figcaption></figure>' for s in sh)
    tm = m["timing"]
    (d / "index.html").write_text(f"""<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mổ xẻ · {html.escape(m['title'])}</title><style>
:root{{--bg:#0e0f12;--panel:#17191e;--line:#262931;--text:#eceef2;--muted:#8b909c;--acc:#ffd43b}}*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 -apple-system,BlinkMacSystemFont,"Be Vietnam Pro","Segoe UI",sans-serif}}
.wrap{{max-width:980px;margin:0 auto;padding:26px 20px 80px}}a{{color:var(--acc)}}
.back{{color:var(--muted);text-decoration:none;font-size:13px}}
{DR_CSS}
h3{{font-size:15.5px;margin:20px 0 6px}}mark{{border-radius:4px;padding:1px 4px;color:#111}}mark.fill{{background:#ffd666}}mark.chk{{background:#ff9d8a}}.cue{{color:#9ad0ff;font-size:13.5px;background:#141c28;border-left:3px solid #2f6fdb;padding:5px 10px;border-radius:0 6px 6px 0}}
.tabs{{position:sticky;top:0;z-index:5;background:var(--bg);display:flex;gap:6px;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--line)}}
.tabs button{{background:transparent;border:1px solid var(--line);color:var(--muted);border-radius:999px;padding:6px 13px;font:inherit;font-size:13px;font-weight:700;cursor:pointer}}.tabs button.on{{background:var(--acc);color:#111;border-color:var(--acc)}}
.pane{{display:none}}body[data-t=td] #p-td,body[data-t=psy] #p-psy,body[data-t=dr] #p-dr,body[data-t=rv] #p-rv,body[data-t=pb] #p-pb{{display:block}}
body[data-t=split] .wrap{{max-width:1500px}}body[data-t=split] #panes{{display:grid;grid-template-columns:1fr 1fr;gap:22px}}
body[data-t=split] #p-td,body[data-t=split] #p-dr{{display:block;height:calc(100vh - 70px);overflow:auto;padding-right:10px;position:sticky;top:60px}}body[data-t=split] .data,body[data-t=split] .hero{{display:none}}
.ptitle{{display:none;color:var(--muted);font-size:12px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;margin-top:12px}}body[data-t=split] .ptitle{{display:block}}
.hero{{display:grid;grid-template-columns:320px 1fr;gap:20px;margin:14px 0 20px;align-items:start}}.hero img{{width:100%;border-radius:12px;border:1px solid var(--line)}}
h1{{font-size:23px;line-height:1.3;margin:0 0 8px}}.meta{{color:var(--muted);font-size:13px}}
.stats{{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:12px}}.stat{{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:8px 11px}}.stat b{{display:block;font-size:17px}}.stat span{{color:var(--muted);font-size:11.5px}}
h2{{font-size:18px;margin:30px 0 8px;padding-top:16px;border-top:1px solid var(--line);color:var(--acc)}}
ul{{margin:6px 0;padding-left:20px}}li{{margin:5px 0}}li.sub{{margin-left:18px;color:#c3c7d0}}p{{margin:8px 0}}
.box{{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin-top:10px}}
.bars{{display:flex;align-items:flex-end;gap:5px;height:130px;padding-top:6px}}.b{{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px}}
.b i{{display:block;width:100%;background:var(--acc);border-radius:4px 4px 0 0}}.b span{{font-size:10.5px;color:var(--muted)}}
figure{{margin:12px 0}}figure img{{width:100%;border-radius:10px;border:1px solid var(--line);display:block}}figcaption{{color:var(--muted);font-size:12px;margin-top:4px}}
details{{margin-top:10px}}summary{{cursor:pointer;font-weight:700}}.tl{{display:grid;grid-template-columns:52px 1fr;gap:10px;padding:5px 0;border-bottom:1px solid var(--line);font-size:13.5px}}.tl a{{text-decoration:none;font-variant-numeric:tabular-nums}}
@media (max-width:720px){{.hero{{grid-template-columns:1fr}}.stats{{grid-template-columns:repeat(2,1fr)}}}}
</style></head><body data-t="td" data-vid="{m['id']}"><div class="wrap">
<a class="back" href="../../../long.html?p={m['pid']}">← Long form</a>
<div class="hero"><img src="../../../{m['thumb']}" alt=""><div><h1>{html.escape(m['title'])}</h1>
<div class="meta">{html.escape(m['channel'])} · {m['date']} · <a href="{m['url']}" target="_blank" rel="noopener">mở trên YouTube ↗</a></div>
<div class="stats"><div class="stat"><b>{m['views_s']}</b><span>lượt xem</span></div><div class="stat"><b>{m['outlier']}x</b><span>so với trung vị kênh</span></div>
<div class="stat"><b>{m['dur']}</b><span>thời lượng</span></div><div class="stat"><b>{m['cpm']}</b><span>lần đổi cảnh / phút</span></div></div>
<div class="meta" style="margin-top:10px">Bản mổ xẻ do máy viết từ lời thoại ({m['src']}), {m['ncut']} mốc đổi cảnh máy đo và {m['frames']} khung hình. Máy chạy {round(sum(v for k, v in tm.items() if k not in ("psych", "draft")))} giây
(lời thoại {round(tm.get('transcript', 0))}s · đo cảnh {round(tm.get('cuts', 0))}s · khung hình {round(tm.get('sheets', 0))}s · Claude viết {round(tm.get('llm', 0))}s).</div></div></div>
{tabs}<div id="panes"><div class="pane" id="p-td"><div class="ptitle">Mổ xẻ video tham chiếu</div>{md_html(md)}
<div class="data"><h2>Số đo: nhịp đổi cảnh theo từng phút</h2><div class="box"><div class="bars">{bars}</div><div class="meta" style="margin-top:8px">Mỗi cột là một phút của video; cột cao = dựng dồn. Máy đếm khi hình thay đổi mạnh, nên zoom nhẹ hay chữ hiện lên có thể không được tính.</div></div>
<h2>Bảng khung hình</h2>{shs}
<h2>Lời thoại theo mốc giờ</h2><details><summary>Mở toàn bộ lời thoại ({len(bl)} đoạn)</summary><div class="box">{tr}</div></details></div></div>
<div class="pane" id="p-psy">{md_html(psy)}</div><div class="pane" id="p-rv">{md_html(rv)}</div><div class="pane" id="p-pb">{md_html(pb)}</div>
<div class="pane" id="p-dr"><div class="ptitle">Bản nháp kịch bản của bạn</div>{drh}</div></div>
</div><div id="toast"></div><script>{DR_JS if dr or dr2 else ""}</script><script>
const set = t => {{ document.body.dataset.t = t; document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.t === t)); try {{ history.replaceState(null, "", "#" + t); }} catch (e) {{}} }};
document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {{ set(b.dataset.t); scrollTo(0, 0); }});
const h = location.hash.slice(1); if (h && document.querySelector(`.tabs [data-t="${{h}}"]`)) set(h);
</script></body></html>""")


PSYCH = """Bạn là chuyên gia kinh tế học hành vi và tâm lý học người nghe (Kahneman, Cialdini, Thaler, Loewenstein, lý thuyết tải nhận thức).
Hãy ĐÁNH GIÁ và PHÂN TÍCH CẤU TRÚC THÔNG TIN của một video YouTube: thông tin được sắp theo thứ tự nào, mỗi đoạn tác động vào cơ chế tâm lý nào của người nghe, và vì sao người ta xem tiếp.
Người đọc là chủ kênh người Việt muốn dùng video này làm tham chiếu cho video của mình.

VIDEO: "{title}" · {channel} · {views} lượt xem = {outlier}x trung vị kênh · dài {dur}.
Lời thoại theo mốc giờ:
{script}

Bản mổ xẻ cấu trúc đã có (để khỏi lặp lại phần mô tả, hãy đi sâu vào CƠ CHẾ):
{teardown}

VIẾT bằng TIẾNG VIỆT, Markdown, chỉ dùng "## ", "### ", gạch đầu dòng "- " và **chữ đậm** (không bảng, không code, không mở đầu xã giao).
Mỗi nhận định phải có mốc giờ (m:ss) và câu trích tiếng Anh nguyên gốc. Tên hiệu ứng ghi tiếng Việt kèm tên tiếng Anh trong ngoặc ở lần đầu. Đừng gán hiệu ứng cho có: chỉ nêu khi lời thoại thật sự cho thấy. Chỗ nào là suy đoán ghi "(suy đoán)". Đúng 6 mục:

## Đánh giá tổng quan
Chấm điểm /10 cho từng tiêu chí, mỗi tiêu chí 1 gạch đầu dòng kèm một câu lý do: thu hút chú ý ban đầu · giữ tò mò (vòng lặp mở) · độ tin cậy · độ dễ hiểu (tải nhận thức) · động lực hành động · tính trung thực của lời hứa. Kết bằng 2 câu nhận xét chung.
## Bản đồ tâm lý theo dòng thời gian
Đi từ đầu đến cuối video theo từng đoạn (mốc giờ bắt đầu–kết thúc). Mỗi đoạn: thông tin gì được đưa ra → cơ chế tâm lý nào được kích hoạt → trạng thái của người nghe sau đoạn đó (tò mò, lo bỏ lỡ, yên tâm, muốn hành động…).
## Các đòn bẩy kinh tế học hành vi
Mỗi đòn bẩy một mục "### ": ví dụ sợ mất mát (loss aversion), khan hiếm / cửa sổ cơ hội (scarcity), bằng chứng xã hội (social proof), thẩm quyền (authority), mỏ neo (anchoring), thiên kiến hiện tại (present bias), hiệu ứng khung (framing), cam kết nhỏ (commitment), có đi có lại (reciprocity), bản sắc (identity)… Chỉ liệt kê cái có thật trong video. Mỗi mục: nó xuất hiện ở đâu, hoạt động thế nào, mạnh hay yếu.
## Tâm lý người nghe: tải nhận thức và nhịp thông tin
Mật độ thông tin từng phần, quy tắc số 3, lặp lại và tóm tắt, ví dụ cụ thể so với khái niệm, khoảng nghỉ, đỉnh cảm xúc và cái kết (peak-end), ngôn ngữ ngôi thứ hai, câu ngắn dễ xử lý (processing fluency).
## Điểm yếu và rủi ro
Chỗ lời hứa vượt bằng chứng, chỗ có thể làm người nghe mất tin, chỗ thao túng quá tay mà một kênh xây uy tín dài hạn không nên chép.
## Nên mượn gì, nên tránh gì
5–7 gạch đầu dòng "Mượn:" và 3–4 gạch đầu dòng "Tránh:", viết thành hành động cụ thể cho người làm video.
"""

DRAFT = """Bạn là biên kịch YouTube viết tiếng Việt tự nhiên, giọng người thật. Hãy viết BẢN NHÁP KỊCH BẢN cho video của chủ kênh, dùng video tham chiếu dưới đây làm KHUÔN về cấu trúc, nhịp và các đòn bẩy tâm lý, nhưng nội dung là của chủ kênh.

CHỦ KÊNH: {kenh}
CHỦ ĐỀ BẢN NHÁP: {topic}

VIDEO THAM CHIẾU: "{title}" · {channel} · {views} lượt xem · dài {dur}.
Bản mổ xẻ cấu trúc của video tham chiếu:
{teardown}

Lời thoại gốc theo mốc giờ (chỉ để nắm nhịp, KHÔNG dịch, KHÔNG chép câu):
{script}

LUẬT:
- Giữ đúng trình tự các phần và tỉ lệ thời lượng của video tham chiếu (hook + lộ trình, bằng chứng hiện tượng, giải thích vì sao, 3 ý chính cùng khuôn, phần lật ngược niềm tin, CTA mềm giữa bài, gỡ nỗi sợ, thử thách + CTA cuối). Tổng 10–11 phút, khoảng 1.700–2.000 chữ lời nói.
- KHÔNG bịa số liệu, tin tức, kết quả hay câu chuyện cá nhân của chủ kênh. Chỗ nào cần bằng chứng thật thì để ô [ĐIỀN: mô tả chính xác cần điền gì], ví dụ [ĐIỀN: tên bản cập nhật / nguồn chính thức], [ĐIỀN: số liệu thật của kênh mình].
- Không hứa quá: không "ai cũng giàu", không con số thu nhập không có thật. Lời hứa phải là thứ video thực sự giao được.
- Câu ngắn, nói được thành tiếng; không văn viết, không từ sáo ("trong thời đại ngày nay", "hãy cùng khám phá"). Thuật ngữ AI giữ tiếng Anh khi người Việt vẫn dùng (AI Agent, prompt, tool).
- Markdown, chỉ dùng "## ", "### ", "- ", **đậm** và dòng chỉ dẫn hình bắt đầu bằng "[HÌNH: …]" (một dòng riêng). Không bảng, không code.

ĐỊNH DẠNG, đúng thứ tự:
## Tiêu đề và thumbnail
3 phương án tiêu đề theo công thức của video tham chiếu; 1 ý tưởng thumbnail (chữ 2–4 từ, mặt, vật thể, màu) theo nguyên tắc tiêu đề và thumbnail không lặp nhau.
## Lời hứa của video
2 câu: người xem nhận được gì, vì sao phải xem ngay.
## Kịch bản
Mỗi phần một mục "### m:ss–m:ss · Tên phần" (mốc giờ gợi ý), ngay dưới là 1 gạch đầu dòng "- **Khuôn tham chiếu:** phần này tương ứng đoạn nào của video gốc (mốc giờ) và dùng đòn bẩy tâm lý nào", rồi các dòng [HÌNH: …] xen với lời nói viết đầy đủ từng câu.
## Danh sách cần chuẩn bị
Các ô [ĐIỀN] gom lại thành checklist; số cảnh quay màn hình, đồ hoạ, B-roll cần có.
"""

SAME = """CHẾ ĐỘ CÙNG NỘI DUNG: chủ kênh muốn làm video về ĐÚNG nội dung của video tham chiếu (cùng chủ đề, cùng luận điểm, cùng các ý chính và ví dụ minh hoạ), kể lại bằng tiếng Việt cho người xem Việt Nam. Vì vậy thay cho luật "nội dung là của chủ kênh" ở trên:
- Giữ đủ mọi luận điểm, thông tin, bước làm và thứ tự của video gốc; không thêm ý chính mới, không bỏ ý chính nào.
- Viết lại bằng lời của chủ kênh, câu tiếng Việt tự nhiên; KHÔNG dịch từng câu. Ví dụ, phép so sánh nào chỉ hợp người Mỹ thì đổi sang thứ người Việt quen.
- Thông tin, số liệu, tên tính năng lấy từ video gốc: giữ lại và gắn [KIỂM: cần xác minh gì, ở nguồn nào] ngay sau, vì video gốc đăng đã lâu và có thể hết đúng. Không thêm số liệu mới.
- Trải nghiệm, kết quả, thu nhập, khách hàng của CHỦ KÊNH GỐC không được kể như của chủ kênh mình. Chọn một trong hai: dẫn nguồn ("một YouTuber Mỹ kể rằng…") hoặc để ô [ĐIỀN: trải nghiệm thật tương ứng của mình].
- Không dùng tên kênh gốc làm thương hiệu, không chép câu cửa miệng, lời kêu gọi đăng ký hay sản phẩm họ bán; CTA là của kênh chủ kênh ([ĐIỀN] nếu chưa biết).
- Cuối "Danh sách cần chuẩn bị" thêm mục "Cần xác minh trước khi quay" gom mọi ô [KIỂM].
"""


def _kenh(pid: str) -> str:
    """Một dòng giới thiệu chủ kênh cho máy viết, lấy từ hồ sơ dự án; dòng chưa điền thì bỏ qua."""
    import hoso
    c = PRJ.load(pid)
    b = hoso._brand(c["dir"])
    x = [c.get("channel") or c.get("name") or pid] + [f"{ten}: {b[k]}" for k, ten in (("Promise", "kênh hứa"), ("Audience", "người xem"), ("Speaker calls self / viewer", "xưng hô"), ("Voice", "giọng")) if b.get(k)]
    return " · ".join(x)


def extras(pid: str, handle: str, vid: str, topic: str, only: str = "") -> Path:
    """Thêm 2 phần chạy song song: phân tích tâm lý / kinh tế học hành vi + bản nháp kịch bản theo khuôn video này."""
    import concurrent.futures as cf
    import llm as LLM
    d = OUT / vid
    m = json.loads((d / "meta.json").read_text())
    bl = json.loads((d / "transcript.json").read_text())
    td = (d / "teardown.md").read_text()
    base = dict(kenh=_kenh(pid), title=m["title"], channel=m["channel"], views=m["views_s"], outlier=m["outlier"], dur=m["dur"],
                script="\n".join(f"[{mmss(b['t'])}] {b['text']}" for b in bl), teardown=td)

    def one(name: str, prompt: str) -> float:
        t0 = time.time()
        r = LLM.ask(PRJ.llm_cli(pid), prompt, ROOT, [d], timeout=1500)
        out = (r.stdout or "").strip()
        if "## " not in out:
            raise RuntimeError(f"{name}: Claude không trả kết quả: " + " ".join((out or r.stderr or "").split())[:300])
        (d / f"{name}.md").write_text(out[out.index("## "):] + "\n")
        return round(time.time() - t0, 1)

    log("🧠 Claude viết 2 phần song song: tâm lý học hành vi + bản nháp kịch bản…")
    with cf.ThreadPoolExecutor(2) as ex:
        same = topic.strip().lower() in ("same", "=", "cùng nội dung")
        dp = DRAFT.format(topic=f'đúng nội dung video tham chiếu ("{m["title"]}")' if same else topic, **base) + (SAME if same else "")
        fs = {n: ex.submit(one, n, p) for n, p in (("psych", PSYCH.format(**base)), ("draft", dp)) if not only or only == n}
        m["timing"] |= {n: x.result() for n, x in fs.items()}
    m["topic"] = topic
    (d / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))
    cs = json.loads((d / "cuts.json").read_text())
    per = STEP * COLS * ROWS
    sh = [{"file": f.name, "from": i * per, "to": (i + 1) * per} for i, f in enumerate(sorted(d.glob("sheet_*.jpg")))]
    page(d, m, td, bl, cs["per_min"], sh)
    log(f"✅ Xong: tâm lý {m['timing'].get('psych')}s · bản nháp {m['timing'].get('draft')}s → {d / 'index.html'}")
    return d / "index.html"


def playbook(pid: str) -> str:
    """Cẩm nang kịch bản của dự án (projects/<dự-án>/skills/killer-script.md); không có thì dùng bản của dự án mặc định."""
    for p in (pid, PRJ.DEFAULT):
        fp = PRJ.PROJECTS / p / "skills" / "killer-script.md"
        if fp.is_file():
            return fp.read_text()
    return ""


REVIEW = """Bạn là biên tập viên kịch bản YouTube khó tính. Hãy CHẤM kịch bản của một video tham chiếu theo đúng cẩm nang và bảng chấm 12 tiêu chí dưới đây. Người đọc là chủ kênh người Việt sắp làm lại nội dung này cho kênh mình, muốn giọng kể chuyện gần gũi, không đao to búa lớn.

CẨM NANG:
{playbook}

VIDEO: "{title}" · {channel} · {views} lượt xem = {outlier}x trung vị kênh · dài {dur}.
Lời thoại theo mốc giờ:
{script}

VIẾT bằng TIẾNG VIỆT, Markdown, chỉ dùng "## ", "### ", gạch đầu dòng "- " và **chữ đậm** (không bảng, không code, không mở đầu xã giao). Mỗi nhận định kèm mốc giờ (m:ss) và câu trích tiếng Anh nguyên gốc. Chấm thẳng tay: video nhiều lượt xem không có nghĩa là kịch bản điểm cao ở mọi tiêu chí. Đúng 5 mục:

## Điểm tổng
Một dòng "**n/100**", rồi 3 câu: kịch bản này mạnh nhất ở đâu, yếu nhất ở đâu, và lượt xem cao đến từ kịch bản hay từ thứ khác (tiêu đề, thời điểm, chủ đề).
## Bảng chấm 12 tiêu chí
Mỗi tiêu chí một gạch đầu dòng dạng "- **1. Tên tiêu chí: n/10.** lý do, kèm mốc giờ và câu trích". Giữ đúng thứ tự và tên trong cẩm nang.
## Vòng mở, căng, trả theo từng phần
Đi từng phần của video (mốc giờ): mở cái gì, căng bằng gì, trả ở đâu. Phần nào thiếu nhịp nào thì nói rõ.
## Chỗ đao to búa lớn
Liệt kê từng câu hứa quá, doạ, ra lệnh hoặc dùng số tiền gây choáng (mốc giờ + trích), và viết một câu tiếng Việt gần gũi hơn nói cùng ý đó.
## Giữ gì, sửa gì khi làm lại
5 gạch đầu dòng "Giữ:" và 5 gạch đầu dòng "Sửa:", mỗi cái là một hành động cụ thể cho người viết bản tiếng Việt.
"""

DRAFT2 = """Bạn là biên kịch YouTube viết tiếng Việt, giọng kể chuyện gần gũi. Chủ kênh đã có BẢN NHÁP 1 nhưng chưa ưng: muốn một bản TỐT HƠN, kể chuyện, gần gũi như nói với một người bạn, KHÔNG đao to búa lớn. Việc của bạn: tự chấm bản 1 theo cẩm nang, rồi viết BẢN 2.

CHỦ KÊNH: {kenh}

CẨM NANG (luật viết và bảng chấm):
{playbook}

VIDEO THAM CHIẾU: "{title}" · {channel} · {views} lượt xem · dài {dur}.
Lời thoại gốc theo mốc giờ (để nắm nội dung và nhịp, KHÔNG dịch từng câu):
{script}

BẢN NHÁP 1:
{draft1}
{notes}
LUẬT CHO BẢN 2:
- Áp đủ cẩm nang, nặng nhất ở mục 4 (kể chuyện) và mục 5 (giọng gần gũi). Bỏ mọi câu doạ, ra lệnh, hứa lớn. Không dùng số tiền để gây choáng: con số của người khác chỉ nhắc một lần, có nguồn, nói bằng giọng bình thường.
- Kể chuyện: người xem là nhân vật chính. Mở bằng một cảnh nhỏ, đời thường. Mỗi ý chính có một cảnh. Có một câu neo lặp lại 2–3 lần và một chi tiết ở đầu bài quay lại ở cuối bài.
- KHÔNG bịa trải nghiệm, số liệu, kết quả của chủ kênh. Chỗ cần chuyện thật của chủ kênh thì để ô [ĐIỀN: cần cảnh gì, kể trong mấy câu], tối đa 12 ô, đặt đúng chỗ câu chuyện cần nó. Thông tin lấy từ video gốc giữ ô [KIỂM: cần xác minh gì, ở đâu].
- Mỗi phần phải đủ vòng mở → căng → trả, và câu cuối của phần kéo sang phần sau.
- Tổng 9–11 phút, khoảng 1.600–1.900 chữ lời nói. Câu ngắn, đọc thành tiếng được.
- Markdown, chỉ dùng "## ", "### ", "- ", **đậm** và dòng chỉ dẫn hình "[HÌNH: …]" (một dòng riêng). Không bảng, không code.

ĐỊNH DẠNG, đúng thứ tự và đúng tên mục:
## Đánh giá bản nháp 1
Một dòng "**n/100**". 12 gạch đầu dòng "- **1. Tên tiêu chí: n/10.** lý do, trích một câu của bản 1". Rồi "### Ba lỗi nặng nhất" với 3 gạch đầu dòng.
## Bản 2 đổi gì
5–7 gạch đầu dòng, mỗi dòng: đổi gì, vì sao, ở phần nào. Dòng cuối: "**Tự chấm bản 2: n/100**" và chỗ còn yếu.
## Tiêu đề và thumbnail
3 phương án tiêu đề, giọng bình thường, không hứa quá; 1 ý tưởng thumbnail.
## Lời hứa của video
2 câu.
## Kịch bản
Mỗi phần một mục "### m:ss–m:ss · Tên phần". Ngay dưới là ĐÚNG 4 gạch đầu dòng, đúng nhãn:
- **Tóm tắt:** một câu, người đọc lướt hiểu ngay phần này nói gì.
- **Việc của phần này:** mở gì, căng gì, trả gì.
- **Khuôn tham chiếu:** tương ứng đoạn nào của video gốc (mốc giờ).
- **Để bàn:** một câu hỏi hoặc một phương án khác để chủ kênh cân nhắc (ví dụ đổi ví dụ, đổi thứ tự, cắt bớt).
Rồi các dòng [HÌNH: …] xen với lời nói viết đầy đủ từng câu.
## Ý tưởng để chọn
"### Hook khác": 3 cách mở khác, mỗi cách viết đủ 2–3 câu đầu. "### Câu neo": 3 phương án câu lặp lại. "### Cảnh mở đầu": 3 cảnh đời thường khác có thể dùng. "### Có thể cắt": phần nào cắt được nếu cần ngắn hơn.
## Danh sách cần chuẩn bị
Checklist các ô [ĐIỀN]; mục "Cần xác minh trước khi quay" gom các ô [KIỂM]; số cảnh quay và đồ hoạ.
"""


def _rebuild(d: Path, m: dict) -> None:
    bl = json.loads((d / "transcript.json").read_text())
    cs = json.loads((d / "cuts.json").read_text())
    per = STEP * COLS * ROWS
    sh = [{"file": x.name, "from": i * per, "to": (i + 1) * per} for i, x in enumerate(sorted(d.glob("sheet_*.jpg")))]
    page(d, m, (d / "teardown.md").read_text(), bl, cs["per_min"], sh)


def v2(pid: str, handle: str, vid: str, only: str = "") -> Path:
    """Chấm kịch bản gốc theo cẩm nang (review.md) + tự chấm bản nháp 1 và viết bản 2 (draft2.md). Có notes.json thì bản 2 viết theo góp ý."""
    import concurrent.futures as cf
    import llm as LLM
    d = OUT / vid
    m = json.loads((d / "meta.json").read_text())
    bl = json.loads((d / "transcript.json").read_text())
    pb = playbook(pid)
    if not pb:
        raise RuntimeError("Chưa có cẩm nang projects/<dự-án>/skills/killer-script.md")
    base = dict(kenh=_kenh(pid), title=m["title"], channel=m["channel"], views=m["views_s"], outlier=m["outlier"], dur=m["dur"], playbook=pb,
                script="\n".join(f"[{mmss(b['t'])}] {b['text']}" for b in bl))
    cur = (d / "draft2.md") if (d / "draft2.md").exists() else (d / "draft.md")
    notes = ""
    try:
        nt = {k: v.strip() for k, v in json.loads((d / "notes.json").read_text()).items() if v.strip()}
    except Exception:
        nt = {}
    if nt:
        heads = {}
        for ver, fp in (("v1", d / "draft.md"), ("v2", d / "draft2.md")):
            if fp.exists():
                for b in draft_parts(fp.read_text()):
                    for n, sc in enumerate(b.get("secs", []), 1):
                        heads[f"{ver}-{n}"] = f"{sc['time']} · {sc['name']}"
        notes = "\nGÓP Ý CỦA CHỦ KÊNH (ưu tiên cao nhất, phải xử lý hết và ghi trong mục \"Bản 2 đổi gì\"):\n" + "\n".join(
            f"- [{heads.get(k, 'Góp ý chung')}] {v}" for k, v in nt.items()) + "\n"
    same = (m.get("topic") or "").strip().lower() in ("same", "=", "cùng nội dung")
    jobs_ = {"review": REVIEW.format(**base), "draft2": DRAFT2.format(draft1=cur.read_text(), notes=notes, **base) + (SAME if same else "")}

    def one(name: str) -> float:
        t0 = time.time()
        r = LLM.ask(PRJ.llm_cli(pid), jobs_[name], ROOT, [d], timeout=1800)
        out = (r.stdout or "").strip()
        if "## " not in out:
            raise RuntimeError(f"{name}: Claude không trả kết quả: " + " ".join((out or r.stderr or "").split())[:300])
        fp = d / f"{name}.md"
        if fp.exists():
            fp.replace(d / f"{name}.{int(fp.stat().st_mtime)}.bak.md")   # giữ bản trước
        fp.write_text(out[out.index("## "):] + "\n")
        return round(time.time() - t0, 1)

    log("🧠 Claude chấm kịch bản gốc + viết bản nháp 2…")
    with cf.ThreadPoolExecutor(2) as ex:
        fs = {n: ex.submit(one, n) for n in jobs_ if not only or only == n}
        m["timing"] |= {n: x.result() for n, x in fs.items()}
    (d / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))
    _rebuild(d, m)
    log(f"✅ Xong: {m['timing']} → {d / 'index.html'}")
    return d / "index.html"


def run(pid: str, handle: str, vid: str, keep: bool = False) -> Path:
    d = OUT / vid
    d.mkdir(parents=True, exist_ok=True)
    v = next((x for x in longform.chan(handle).get("videos", []) if x["id"] == vid), None)
    if not v:
        raise SystemExit("Không có video này trong dữ liệu Long form")
    ch = longform.chan(handle)
    tm: dict[str, float] = {}
    mp4 = longform.MEDIA / f"long_{vid}.mp4"
    had = mp4.exists()
    t0 = time.time()
    if not had:
        log("⬇️  Tải video (720p) để phân tích…")
        longform.download(handle, vid, 720)
        tm["download"] = time.time() - t0
    if not mp4.exists():
        raise SystemExit("Không tải được video")
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp4)], capture_output=True, text=True).stdout.strip() or 0)
    t0 = time.time(); log("📝 Lấy lời thoại…")
    segs, src = transcript(vid, d, mp4)
    bl = blocks(segs)
    (d / "transcript.json").write_text(json.dumps(bl, ensure_ascii=False, indent=1))
    tm["transcript"] = time.time() - t0
    t0 = time.time(); log(f"   {len(bl)} đoạn ({src}) · ✂️  đo nhịp đổi cảnh…")
    cs = cuts(mp4)
    per_min = [sum(1 for c in cs if i * 60 <= c < (i + 1) * 60) for i in range(int(dur // 60) + 1)]
    (d / "cuts.json").write_text(json.dumps({"cuts": cs, "per_min": per_min}))
    tm["cuts"] = time.time() - t0
    t0 = time.time(); log(f"   {len(cs)} lần đổi cảnh · 🖼  chụp bảng khung hình…")
    sh = sheets(mp4, d, dur)
    tops = thumbs_sheet(handle, d)
    tm["sheets"] = time.time() - t0
    num = lambda n: f"{int(n or 0):,}".replace(",", ".")  # noqa: E731
    cpm = round(len(cs) / max(dur / 60, 1), 1)
    prompt = PROMPT.format(
        kenh=_kenh(pid), title=v["title"], channel=ch.get("name") or handle, followers=num(ch.get("followers")), views=num(v.get("views")), outlier=v.get("outlier"),
        median=num(ch.get("median")), dur=mmss(dur), likes=num(v.get("likes")), comments=num(v.get("comments")), desc=(v.get("desc") or "")[:600],
        src=src, script="\n".join(f"[{mmss(b['t'])}] {b['text']}" for b in bl) or "(không lấy được lời thoại)",
        ncut=len(cs), cpm=cpm, cutline=" · ".join(f"phút {i}: {n}" for i, n in enumerate(per_min)), step=STEP, cols=COLS, rows=ROWS,
        sheetlist="\n".join(f"- {d / s['file']}  (từ {mmss(s['from'])} đến {mmss(s['to'])})" for s in sh),
        thumb=radar.DATA / v["thumb"] if v.get("thumb") else "(không có)", thumbs=(d / "thumbs.jpg") if tops else "(không có)",
        toplist="\n".join(f"   #{t['rank']} {t['title']} · {num(t['views'])} lượt xem" for t in tops))
    t0 = time.time(); log("🧠 Claude đọc và viết bản mổ xẻ…")
    import llm as LLM
    r = LLM.ask(PRJ.llm_cli(pid), prompt, ROOT, [d, radar.MEDIA], timeout=1200)
    md = (r.stdout or "").strip()
    if "## " not in md:
        raise SystemExit("Claude không trả bản mổ xẻ: " + " ".join((md or r.stderr or "").split())[:300])
    md = md[md.index("## "):]
    (d / "teardown.md").write_text(md + "\n")
    tm["llm"] = time.time() - t0
    m = {"id": vid, "pid": pid, "handle": handle, "title": v["title"], "url": v["url"], "thumb": v.get("thumb") or "", "channel": ch.get("name") or handle,
         "date": time.strftime("%d/%m/%Y", time.localtime(v["ts"])) if v.get("ts") else "", "views_s": num(v.get("views")), "outlier": v.get("outlier"),
         "dur": mmss(dur), "cpm": cpm, "ncut": len(cs), "frames": int(dur // STEP), "src": src, "timing": {k: round(x, 1) for k, x in tm.items()}, "t": int(time.time())}
    (d / "meta.json").write_text(json.dumps(m, ensure_ascii=False, indent=1))
    page(d, m, md, bl, per_min, sh)
    if not had and not keep:  # file chỉ tải để phân tích: dọn đi cho nhẹ máy (dời vào thùng rác của Growth Engine)
        trash = radar.DATA / ".trash" / "long"
        trash.mkdir(parents=True, exist_ok=True)
        mp4.replace(trash / mp4.name)
    log(f"✅ Xong sau {round(sum(tm.values()))} giây: {d / 'index.html'}")
    return d / "index.html"


if __name__ == "__main__":
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    if a[:1] == ["extra"] and len(a) == 5:   # teardown.py extra <dự-án> <kênh> <id> "<chủ đề bản nháp>"
        extras(a[1], a[2], a[3], a[4], "draft" if "--draft-only" in sys.argv else "")   # chủ đề "same" = làm đúng nội dung video gốc
        sys.exit(0)
    if a[:1] == ["v2"] and len(a) == 4:      # teardown.py v2 <dự-án> <kênh> <id> [--draft-only|--review-only]: chấm theo cẩm nang + viết bản nháp 2 (đọc góp ý trong notes.json)
        v2(a[1], a[2], a[3], "draft2" if "--draft-only" in sys.argv else "review" if "--review-only" in sys.argv else "")
        sys.exit(0)
    if a[:1] == ["page"] and len(a) == 2:    # teardown.py page <id>: dựng lại trang từ các file .md (sau khi sửa tay)
        _rebuild(OUT / a[1], json.loads((OUT / a[1] / "meta.json").read_text()))
        sys.exit(0)
    if len(a) != 3:
        sys.exit(__doc__)
    run(a[0], a[1], a[2], "--keep" in sys.argv)
