"""Chấm THANH ĐIỆU tiếng Trung của giọng máy đọc bằng đường cao độ (Praat qua parselmouth). Chạy trong .venv-tts.

    .venv-tts/bin/python tools/zh_tone.py <file.wav> 妈        # chấm tay 1 file: in đường cao độ + thanh nghe được

Vì sao: Whisper chỉ so CHỮ (妈/麻/马/骂 đều là "ma"), không biết máy đọc sai thanh. Ở đây đo F0 từng âm tiết rồi so với
thanh đúng của chữ (pypinyin).

Chấm được gì:
- Đoạn 1 âm tiết (dạy từ đơn, dạy thanh điệu): chấm CHẮC → sai thì voice_tts tạo lại.
- Đoạn 2 âm tiết: cắt đôi theo chỗ trũng năng lượng, chấm ở mức NGHI (thanh biến theo ngữ cảnh) → chỉ gắn cờ cho người nghe duyệt.
- Dài hơn: không chấm (biến thanh, ngữ điệu câu làm đường cao độ không còn giống thanh đơn).
"""
from __future__ import annotations

import re
import sys

import numpy as np

HAN = re.compile(r"[一-鿿]")
# đường mẫu trên thang 5 bậc của Triệu Nguyên Nhậm (55, 35, 214, 51), lấy 5 điểm đều theo thời gian
TEMPLATE = {1: [4.6, 4.6, 4.6, 4.6, 4.6], 2: [2.6, 2.7, 3.2, 4.0, 4.8], 3: [2.4, 1.6, 1.2, 1.6, 2.8], 4: [4.8, 4.5, 3.6, 2.5, 1.4]}
NAME = {1: "thanh 1 (cao, ngang)", 2: "thanh 2 (đi lên)", 3: "thanh 3 (thấp, trũng)", 4: "thanh 4 (đi xuống)", 5: "thanh nhẹ"}
RANGE = {"serena": (13.5, 25.5)}   # (thấp, cao) theo nửa cung so với 100 Hz, đo trên giọng thật; giọng khác thì tự đo theo bài


def expect(text: str) -> list[int]:
    """Thanh đúng của từng chữ Hán trong đoạn (5 = thanh nhẹ), đã tính biến thanh 3-3 và 一/不."""
    from pypinyin import Style, pinyin
    han = "".join(HAN.findall(text))
    if not han:
        return []
    try:
        out = pinyin(han, style=Style.TONE3, neutral_tone_with_five=True, tone_sandhi=True)
    except TypeError:  # pypinyin cũ chưa có tone_sandhi
        out = pinyin(han, style=Style.TONE3, neutral_tone_with_five=True)
    return [int(x[0][-1]) if x[0][-1].isdigit() else 5 for x in out]


_MARK = {1: "āēīōūǖ", 2: "áéíóúǘ", 3: "ǎěǐǒǔǚ", 4: "àèìòùǜ"}


def from_pinyin(py: str, n: int) -> list[int] | None:
    """Thanh ghi trong pinyin của BÀI (zǎo shang → [3, 5]): đúng hơn máy đoán vì bài đã ghi rõ chỗ nào thanh nhẹ. None nếu số âm tiết không khớp số chữ."""
    syl = [x for x in re.split(r"[\s'’]+", (py or "").strip().lower()) if re.search(r"[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]", x)]
    if len(syl) != n:
        return None
    out = [next((k for k, m in _MARK.items() if any(c in m for c in x)), 5) for x in syl]
    for i in range(len(out) - 1):  # biến thanh 3 + 3 → 2 + 3
        if out[i] == 3 and out[i + 1] == 3:
            out[i] = 2
    return out


def f0_track(wav: str):
    """→ (thời điểm, nửa cung so với 100 Hz; 0 = không có giọng, năng lượng dB từng khung)."""
    import parselmouth
    s = parselmouth.Sound(wav)
    p = s.to_pitch_ac(time_step=0.01, pitch_floor=90, pitch_ceiling=520)
    f = p.selected_array["frequency"]
    st = np.where(f > 0, 12 * np.log2(np.maximum(f, 1) / 100), 0.0)
    it = s.to_intensity(time_step=0.01, minimum_pitch=90)
    en = np.interp(p.xs(), it.xs(), it.values[0]) if it.values.size else np.zeros(len(f))
    return p.xs(), st, en


def _clean(st: np.ndarray) -> np.ndarray:
    """Bỏ khung nhảy quãng 8 (lỗi dò cao độ) và 2 khung đầu/cuối (chỗ bật hơi, tắt tiếng)."""
    v = st[st > 0]
    if len(v) < 6:
        return v
    med = np.median(v)
    v = v[np.abs(v - med) < 9]
    return v[2:-2] if len(v) > 10 else v


def contour(st: np.ndarray, lo: float, hi: float) -> list[float] | None:
    """Đường cao độ 5 điểm trên thang 1–5 của chính giọng đó. None = gần như không có giọng (rè hoặc thì thào)."""
    v = _clean(st)
    if len(v) < 8:
        return None
    return [round(float(1 + 4 * (np.mean(q) - lo) / max(hi - lo, 1)), 2) for q in np.array_split(v, 5)]


def classify(c: list[float] | None, voiced_ratio: float = 1.0) -> tuple[int, dict[int, float]]:
    """→ (thanh nghe được, khoảng cách tới từng đường mẫu). Không có giọng mà âm dài = rè giọng thấp → thanh 3."""
    if c is None:
        return 3, {3: 0.0}
    a = np.array(c)
    dist = {}
    for k, t in TEMPLATE.items():
        t = np.array(t)
        # 60% theo hình dáng (đã trừ trung bình), 40% theo độ cao tuyệt đối: thanh 1 và thanh 3 khác nhau chủ yếu ở độ cao
        dist[k] = round(float(0.6 * np.sqrt(np.mean(((a - a.mean()) - (t - t.mean())) ** 2)) + 0.4 * abs(a.mean() - t.mean())), 3)
    return min(dist, key=dist.get), dist


def judge(c: list[float] | None, want: int, in_word: bool = False) -> tuple[str, int]:
    """→ ('ok' | 'nghi' | 'sai', thanh nghe được) cho 1 âm tiết. Thanh nhẹ không chấm.
    in_word: âm tiết nằm trong từ 2 chữ, đầu âm bị kéo theo âm trước → thanh 1 chỉ cần cuối âm cao và gần ngang."""
    if want == 5:
        return "ok", 5
    got, dist = classify(c)
    if c is None:
        return ("ok" if want == 3 else "nghi"), got
    a = np.array(c)
    move = a[-1] - a[0]
    # luật cứng theo hướng đi, bắt các ca đường mẫu chấm lầm
    if want == 1 and abs(move) <= 0.9 and a.mean() >= 3.0:
        return "ok", 1
    if want == 1 and in_word and a[-2:].min() >= 2.7 and abs(a[-1] - a[-2]) <= 0.45:
        return "ok", 1
    if want == 2 and move >= 1.0 and a[-1] >= a.max() - 0.3:
        return "ok", 2
    if want == 4 and move <= -1.2 and a[:2].max() >= 3.0:
        return "ok", 4
    if want == 3 and a.mean() <= 2.7 and a.min() <= 2.2 and a[0] <= 3.3:
        return "ok", 3
    if got == want:
        return "ok", got
    return ("nghi" if dist[want] - dist[got] < 0.25 else "sai"), got


def split2(xs: np.ndarray, st: np.ndarray, en: np.ndarray) -> int | None:
    """Chỗ cắt giữa 2 âm tiết: khung trũng năng lượng nhất (hoặc mất giọng) trong 30–70% phần có tiếng."""
    idx = np.where(st > 0)[0]
    if len(idx) < 20:
        return None
    a, b = idx[0], idx[-1]
    i0, i1 = int(a + (b - a) * 0.3), int(a + (b - a) * 0.7)
    if i1 - i0 < 3:
        return None
    seg = en[i0:i1] - 6 * (st[i0:i1] > 0)   # khung mất giọng được ưu tiên làm chỗ cắt
    return i0 + int(np.argmin(seg))


def speaker_range(tracks: list[np.ndarray], who: str = "") -> tuple[float, float]:
    """Quãng giọng (thấp, cao) để quy về thang 1–5: ưu tiên số đã đo sẵn của giọng, không thì đo trên cả bài."""
    if who in RANGE:
        return RANGE[who]
    v = np.concatenate([_clean(t) for t in tracks if (t > 0).sum() > 8] or [np.array([14.0, 25.0])])
    lo, hi = np.percentile(v, 4), np.percentile(v, 97)
    return (float(lo), float(hi)) if hi - lo >= 6 else (float(lo), float(lo) + 9)


def check(wav: str, text: str, rng: tuple[float, float], py: str = "") -> dict | None:
    """Chấm 1 đoạn đọc. None = không chấm (không phải 1–2 chữ Hán thuần). → {"muc": ok|nghi|sai, "want": [...], "got": [...], "duong": [[5 điểm]…]}"""
    han = HAN.findall(text)
    if not han or len(han) > 2 or re.search(r"[A-Za-z]", text):
        return None
    want = from_pinyin(py, len(han)) or expect(text)
    xs, st, en = f0_track(wav)
    if len(han) == 1:
        c = contour(st, *rng)
        m, got = judge(c, want[0])
        return {"muc": m, "want": want, "got": [got], "duong": [c]}
    k = split2(xs, st, en)
    if k is None:
        return {"muc": "nghi", "want": want, "got": [], "duong": []}
    res = [(contour(part, *rng),) for part in (st[:k], st[k:])]
    js = [judge(r[0], w, in_word=True) for r, w in zip(res, want)]
    # 2 âm tiết: thanh bị kéo theo ngữ cảnh (nửa thanh 3, thanh 4 ngắn) → chỉ báo ở mức NGHI, không tự kết luận sai
    muc = "ok" if all(j[0] == "ok" for j in js) else "nghi"
    return {"muc": muc, "want": want, "got": [j[1] for j in js], "duong": [r[0] for r in res]}


if __name__ == "__main__":
    xs_, st_, _ = f0_track(sys.argv[1])
    rng_ = speaker_range([st_], sys.argv[3] if len(sys.argv) > 3 else "serena")
    print("đường 1–5:", contour(st_, *rng_), "| quãng giọng", rng_)
    if len(sys.argv) > 2:
        print(check(sys.argv[1], sys.argv[2], rng_))
