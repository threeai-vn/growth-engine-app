"""Cổng soát tự động sau khi render: đo MP4 và giọng đọc, ghi data/clone/<key>/gate.json. Không gọi LLM.

    .venv/bin/python tools/gate.py <key> [<key>…]      # soát tay, in kết quả

Soát gì:
- VÙNG AN TOÀN (trên chính MP4, 12 khung trải đều): có nét vẽ trong cột nút phải (x > 885, y 1050–1650),
  dưới vạch caption (y > 1650) hay trên thanh trên (y < 225) không. Đo bằng mật độ cạnh nét trong phần khung đã thu.
- NHỊP ĐỌC (voice_report.json): tốc độ nói, câu bị ép nhanh, câu trễ, khoảng nghỉ quá ngắn, lời đọc kín bài.
- LỜI ĐỌC (Whisper đã chấm): điểm khớp thấp, câu đọc tràn.
- CHỮ NHIỄU (film.html): rung/lắc, chuyển cảnh, phụ đề nếu luật dự án cấm.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
N_FRAMES, EDGE, DENS = 12, 26, 0.012   # ngưỡng cạnh (0–255) và tỉ lệ điểm ảnh có cạnh để coi là "có nội dung"


def _frames(mp4: Path, dur: float) -> list[tuple[float, np.ndarray]]:
    out = []
    for i in range(N_FRAMES):
        t = dur * (i + 0.5) / N_FRAMES
        r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.2f}", "-i", str(mp4), "-frames:v", "1", "-vf", "scale=540:960,format=gray",
                            "-f", "rawvideo", "-"], capture_output=True)
        if len(r.stdout) == 540 * 960:
            out.append((t, np.frombuffer(r.stdout, dtype=np.uint8).reshape(960, 540).astype(np.int16)))
    return out


def _dens(g: np.ndarray, x0: int, y0: int, x1: int, y1: int) -> float:
    """Tỉ lệ điểm có cạnh nét trong vùng (toạ độ MP4 1080×1920; ảnh đo là 540×960)."""
    a = g[max(y0 // 2, 0):y1 // 2, max(x0 // 2, 0):x1 // 2]
    if a.shape[0] < 4 or a.shape[1] < 4:
        return 0.0
    e = (np.abs(np.diff(a, axis=1))[:-1, :] + np.abs(np.diff(a, axis=0))[:, :-1]) > EDGE
    return float(e.mean())


def check(key: str) -> dict:
    import studio
    d = studio.cdir(key)
    pid = studio.pid_of(key)
    cfg = studio.PRJ.load(pid)
    issues: list[str] = []
    m: dict = {}
    mp4 = d / f"{key}_clone.mp4"
    if mp4.exists():
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp4)],
                                   capture_output=True, text=True).stdout.strip() or 0)
        safe = float((cfg.get("render") or {}).get("safe", 0.88) or 0)
        if 0.5 <= safe < 1 and dur:
            w, h = int(1080 * safe) // 2 * 2, int(1920 * safe) // 2 * 2
            ox, oy = (1080 - w) // 2, min(1920 - h - 48, max((1920 - h) // 2, 235 - int(60 * safe)))
            zones = {"cột nút phải": (885 + 6, max(1050, oy), ox + w - 6, min(1650, oy + h)),
                     "dưới vạch caption": (ox + 6, 1650 + 6, ox + w - 6, oy + h - 6),
                     "thanh trên": (ox + 6, oy + 6, ox + w - 6, 225 - 6)}
            hit: dict[str, list[float]] = {}
            for t, g in _frames(mp4, dur):
                for name, z in zones.items():
                    if _dens(g, *z) > DENS:
                        hit.setdefault(name, []).append(round(t, 1))
            m["safe_hits"] = hit
            for name, ts in hit.items():
                issues.append(f"Vùng an toàn: có nội dung ở {name} tại giây {', '.join(str(x) for x in ts[:6])}{'…' if len(ts) > 6 else ''}")
        elif (cfg.get("render") or {}).get("captions") and dur:  # vùng an toàn vẽ sẵn (không thu khung): soát thẳng trên khung 1080×1920
            zones = {"cột nút phải": (885 + 6, 1050, 1020 - 6, 1650), "dưới vạch caption": (66, 1650 + 6, 1014, 1900), "thanh trên": (66, 6, 1014, 225 - 6)}
            hit = {}
            for t, g in _frames(mp4, dur):
                for name, z in zones.items():
                    if _dens(g, *z) > DENS:
                        hit.setdefault(name, []).append(round(t, 1))
            m["safe_hits"] = hit
            for name, ts in hit.items():
                issues.append(f"Vùng an toàn: có nội dung ở {name} tại giây {', '.join(str(x) for x in ts[:6])}{'…' if len(ts) > 6 else ''}")
    vr = d / "voice_report.json"
    if vr.exists() and (studio.music_info(key).get("music") == "voice"):
        r = json.loads(vr.read_text())
        segs = r.get("segments") or []
        if segs:
            syl = sum(len(re.findall(r"[\wÀ-ỹ]+", s["text"])) for s in segs)
            sp = sum(s["len"] for s in segs) or 1
            gaps = [segs[i + 1]["at"] - (segs[i]["at"] + segs[i]["len"]) for i in range(len(segs) - 1)]
            fast = [s["i"] for s in segs if s.get("speed", 1) > 1.05]
            late = [s["i"] for s in segs if s.get("late", 0) > 0.3]
            m.update(rate=round(syl / sp, 1), sentences=len(segs), squeezed=fast, late=late, min_gap=round(min(gaps), 1) if gaps else None)
            if fast:
                issues.append(f"Nhịp đọc: câu {', '.join(map(str, fast))} bị ép nhanh cho vừa chỗ (lời quá dày, cần bớt chữ)")
            if late:
                issues.append(f"Nhịp đọc: câu {', '.join(map(str, late))} vào trễ hơn hình")
            miss = [s["i"] for s in segs if s.get("tries", 1) >= 9]
            if miss:
                issues.append(f"Cách đọc: câu {', '.join(map(str, miss))} đọc 3 lần vẫn trượt chữ trong bảng cách đọc (vd Agent), nghe lại")
            end = ((cfg.get("voice") or {}).get("end_line") or "").strip()  # câu cuối cố định của dự án
            if end:
                nz = lambda x: re.sub(r"[^\wÀ-ỹ]+", " ", x.lower()).strip()
                cu = [nz(x) for x in (cfg.get("voice") or {}).get("end_line_cu") or []]   # 15/12/2026: video đã dựng trước khi đổi câu cuối vẫn hợp lệ
                if nz(segs[-1]["text"]) not in [nz(end), *cu]:
                    issues.append(f"Câu cuối: lời đọc phải kết bằng “{end}” (đang là “{segs[-1]['text'][:60]}”)")
            if syl / sp > 4.2:
                issues.append(f"Nhịp đọc: nói {syl / sp:.1f} tiếng/giây, nhanh cho nội dung giáo dục")
        tn = r.get("tone") or {}
        if tn.get("cham"):  # thanh điệu chấm bằng đường cao độ (tools/zh_tone.py): đoạn 1–2 chữ Hán
            m["tone"] = {"cham": tn["cham"], "sai": tn.get("sai") or [], "nghi": tn.get("nghi") or []}
            txt = {s["i"]: s["text"] for s in segs}
            lst = lambda ids: ", ".join(f"{i} ({txt.get(i, '')})" for i in ids[:8]) + ("…" if len(ids) > 8 else "")
            if tn.get("sai"):
                issues.append(f"Thanh điệu: đoạn {lst(tn['sai'])} máy đọc SAI thanh hoặc sai âm sau nhiều lần thử, nghe lại và bấm đọc lại giọng")
            if tn.get("nghi"):
                issues.append(f"Thanh điệu: đoạn {lst(tn['nghi'])} chưa chắc đúng thanh, nghe lại")
        slow_fast = [s["i"] for s in segs if s.get("speed", 1) > 1.001] if (studio.format_of(key) == "read-along") else []
        if slow_fast:
            issues.append(f"Nhịp đọc: bài dạy phát âm không được ép nhanh, đoạn {', '.join(map(str, slow_fast))} đang bị ép")
        chk = r.get("check") or {}
        zmiss = [x for x in (chk.get("miss") or []) if x.get("zh")] if isinstance(chk, dict) else []
        if zmiss:
            issues.append("Lời đọc: Whisper nghe khác chữ ở " + ", ".join(f"\"{x.get('sai', '')}\" (đoạn {'/'.join(map(str, x.get('cau') or []))})" for x in zmiss[:6]))
        en = chk.get("en") if isinstance(chk, dict) else None
        if en is not None:
            m["whisper"] = en
            if en < 0.93:
                issues.append(f"Lời đọc: Whisper chỉ khớp {en * 100:.0f}%, nghe lại các chữ bị gắn cờ")
    if "zh" in ((cfg.get("voice") or {}).get("script") or ""):  # bài dạy tiếng Trung: pinyin, nghĩa, trợ từ đọc lẻ (tools/zh_check.py)
        try:
            import zh_check
            zc = zh_check.check(d)
            m["zh_check"] = len(zc["issues"])
            for x in zc["issues"][:8]:
                issues.append(("Chữ: " if x["muc"] == "sai" else "Chữ (xem lại): ") + x["msg"])
        except Exception as e:  # noqa: BLE001
            print("zh_check lỗi:", e, flush=True)
    film = d / "film.html"
    rules = (cfg.get("film") or {}).get("rules", "")
    if film.exists():
        src = film.read_text()
        body = src.split("</script>", 2)[-1] if src.count("</script>") > 1 else src
        if "KHÔNG CHUYỂN CẢNH" in rules:
            n1, n2 = len(re.findall(r"\bstripes\(", body)), len(re.findall(r"(?<![\w.])sub\(", body))
            if n1 or n2:
                m["dead_calls"] = {"stripes": n1, "sub": n2}  # bộ vẽ đã tắt 2 hàm này nên không lộ ra hình; chỉ ghi nhận
        if "CHỮ ĐỨNG YÊN" in rules:
            n = len(re.findall(r"\bshake\b|Math\.sin\(\s*\(?\s*t\b[^)]{0,30}\)\s*\*\s*\d{2}", body))
            if n:
                m["shake"] = n
                issues.append(f"Chữ nhiễu: film còn {n} chỗ rung/lắc tự viết (shake / Math.sin theo t)")
    out = {"ok": not issues, "issues": issues, "metrics": m, "t": int(time.time())}
    (d / "gate.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    return out


if __name__ == "__main__":
    for k in sys.argv[1:]:
        g = check(k)
        print(("ĐẠT   " if g["ok"] else "CẦN XEM") + " " + k[-28:], g["metrics"].get("rate"), g["metrics"].get("whisper"))
        for i in g["issues"]:
            print("     -", i)
