"""Xưởng ảnh bìa · bước ④ Nguyên liệu: chọn khung mặt đẹp nhất trong video (23/11/2026).

Chỉ quét các đoạn THẬT SỰ có trong bản dựng (edl), nên mặt chọn ra luôn khớp video (cùng áo, cùng phòng, cùng ánh sáng).
Chấm điểm bằng Apple Vision (tools/thumb_vision): độ nét/chất lượng mặt, mắt mở, miệng mở (biểu cảm), mặt nhìn thẳng, mặt đủ to.
Lấy 8 khung cách nhau ≥ 4 giây, xuất PNG đầy đủ + bản tách nền (PNG trong suốt) + JSON.

    python3 tools/thumb_faces.py <edl.json> <thư mục media> <thư mục ra> [số khung=8]
edl.json: [{file, src, dur, start}] (đúng dạng main.edl của Remotion/raea); file tìm theo tên trong thư mục media.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
VISION = TOOLS / "thumb_vision"


def _run(*a: str) -> list[dict]:
    r = subprocess.run([str(VISION), *a], capture_output=True, text=True, timeout=1800)
    return [json.loads(x) for x in r.stdout.splitlines() if x.startswith("{")]


def score(f: dict) -> float:
    """0–1. Chất lượng mặt là chính; cộng biểu cảm (miệng, mắt); trừ khi quay nghiêng hoặc mặt quá nhỏ."""
    q, mouth, eye, w = f["q"], f["mouth"], f["eye"], f["box"][2]
    s = 0.55 * q + 0.25 * min(mouth / 0.6, 1) + 0.2 * min(eye / 0.4, 1)
    if abs(f.get("yaw") or 0) > 0.3:
        s *= 0.6
    if eye < 0.12:   # đang chớp mắt
        s *= 0.3
    if w < 0.12:
        s *= 0.7
    return round(s, 3)


def pick(edl: list[dict], media: Path, out: Path, n: int = 8, step: float = 0.5, gap: float = 4.0) -> list[dict]:
    out.mkdir(parents=True, exist_ok=True)
    cands = []
    for f in sorted({c["file"].split("/")[-1] for c in edl}):
        cuts = [c for c in edl if c["file"].split("/")[-1] == f]
        for x in _run("faces", str(media / f), str(step)):
            c = next((c for c in cuts if c["src"] <= x["t"] <= c["src"] + c["dur"]), None)
            if c:   # khung nằm trong đoạn được dùng → có mốc trên dòng thời gian video
                cands.append({**x, "file": f, "at": round(c["start"] + x["t"] - c["src"], 2), "score": score(x)})
    cands.sort(key=lambda x: -x["score"])
    chosen: list[dict] = []
    for x in cands:
        if all(abs(x["at"] - y["at"]) >= gap for y in chosen):
            chosen.append(x)
        if len(chosen) >= n:
            break
    for i, x in enumerate(chosen, 1):
        full, cut = out / f"face{i}.png", out / f"face{i}_cut.png"
        _run("frame", str(media / x["file"]), str(x["t"]), str(full))
        r = _run("cutout", str(full), str(cut))
        x.update(id=f"face{i}", img=full.name, cut=cut.name if cut.exists() else None, body=(r[0]["box"] if r else None))
    (out / "faces.json").write_text(json.dumps({"n": len(cands), "faces": chosen}, ensure_ascii=False, indent=1))
    return chosen


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 3:
        sys.exit(__doc__)
    edl = json.loads(Path(a[0]).read_text())
    edl = edl.get("main", {}).get("edl", edl) if isinstance(edl, dict) else edl
    for x in pick(edl, Path(a[1]), Path(a[2]), int(a[3]) if len(a) > 3 else 8):
        print(x["id"], x["at"], x["score"], "q", x["q"], "mouth", x["mouth"], "eye", x["eye"])
