"""Nhạc nền đi kèm app, tạo hoàn toàn bằng code nên không vướng bản quyền: nhạc của bản dựng (remotion/src/chatcut/media) và nhạc chờ của bàn live.

    .venv/bin/python tools/nhac_mau.py          # tạo lại mọi bài + tiếng chuyển cảnh

Mỗi bài là một vòng kín (đuôi ngân gập về đầu) nên phát lặp không hụt.
"""
from __future__ import annotations

import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CUT, LIVE = ROOT / "remotion/src/chatcut/media", ROOT / "resources/live/nhac"
SR = 48000


def hz(m: float) -> float:
    return 440 * 2 ** ((m - 69) / 12)


def piano(m: int, dur: float, luc: float, sang: float) -> np.ndarray:
    """1 nốt piano mềm: vài hoạ âm hơi lệch, nốt cao tắt nhanh hơn. sang = độ sáng của hoạ âm."""
    t = np.arange(int(dur * SR)) / SR; f = hz(m); tat = 1.1 + (m - 40) * .035
    y = sum(sang ** (k - 1) / k * np.sin(2 * np.pi * f * k * np.sqrt(1 + 4e-4 * k * k) * t) * np.exp(-t * tat * (1 + .45 * (k - 1))) for k in range(1, 9) if f * k < 9000)
    return luc * y * np.minimum(1, t / .006) * np.minimum(1, (dur - t) / .08)


def loc(x: np.ndarray, cat: float) -> np.ndarray:
    """lọc trầm trên cả vòng (FFT nên vẫn kín)"""
    F = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(F * (1 / np.sqrt(1 + (f / cat) ** 4))[:, None], len(x), axis=0)


def vang(x: np.ndarray, giay: float, muc: float, rng) -> np.ndarray:
    """tiếng vang phòng: nhân chập vòng tròn với nhiễu tắt dần"""
    n = len(x); m = min(n, int(giay * SR)); ir = np.zeros((n, 2))
    ir[:m] = rng.standard_normal((m, 2)) * np.exp(-np.arange(m) / SR * 5 / giay)[:, None]
    ir = loc(ir, 3800); ir /= np.sqrt((ir ** 2).sum(0))
    return x + muc * np.fft.irfft(np.fft.rfft(x, axis=0) * np.fft.rfft(ir, axis=0), n, axis=0)


# hợp âm: nốt trầm + 4 nốt trên
SANG = [(48, (64, 67, 71, 74)), (45, (60, 64, 67, 71)), (41, (60, 65, 69, 72)), (43, (62, 67, 69, 74))]
DEM = [(45, (57, 60, 64, 67)), (41, (57, 60, 65, 69)), (48, (55, 60, 64, 67)), (40, (55, 59, 62, 67))]
LOFI = [(50, (60, 65, 69, 72)), (43, (59, 65, 69, 74)), (48, (59, 64, 67, 74)), (45, (61, 64, 67, 70))]


def bai(bpm: float, vong: list, lap: int, kieu: str, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed); nhip = 60 / bpm; tong = lap * len(vong) * 4 * nhip; n = int(tong * SR); y = np.zeros((n, 2))

    def dat(x: np.ndarray, t: float, lech: float = 0.) -> None:
        i = (int(t * SR) + np.arange(len(x))) % n
        y[i, 0] += x * np.sqrt((1 - lech) / 2) * 1.414; y[i, 1] += x * np.sqrt((1 + lech) / 2) * 1.414
    sang = {"sang": .62, "dem": .36, "lofi": .3}[kieu]
    for o in range(lap * len(vong)):
        goc, not_ = vong[o % len(vong)]; t0 = o * 4 * nhip; dai = 4 * nhip
        dat(piano(goc, dai * 1.2, .34, sang), t0, -.15); dat(piano(goc + 7, dai, .13, sang), t0 + 2 * nhip, -.1)
        if kieu == "lofi":
            for p in (0, 2.5):
                for k, m in enumerate(not_):
                    dat(piano(m, nhip * 2.4, .13, sang), t0 + p * nhip + k * .012 + rng.uniform(0, .01), (k - 1.5) / 5)
            for k in range(8):   # trống: đá, gõ, lắc
                s = t0 + k * nhip / 2 + (.055 * nhip if k % 2 else 0)
                u = np.arange(int(.05 * SR)) / SR; dat(np.diff(rng.standard_normal(len(u) + 1)) * np.exp(-u * 90) * .035, s, .3)
            for p in (0, 1.75 if o % 2 else 2):
                u = np.arange(int(.3 * SR)) / SR; dat(.42 * np.sin(2 * np.pi * (46 * u + 7 * (1 - np.exp(-u * 32)))) * np.exp(-u * 11), t0 + p * nhip)
            for p in (1, 3):
                u = np.arange(int(.16 * SR)) / SR; dat(.09 * rng.standard_normal(len(u)) * np.exp(-u * 32), t0 + p * nhip, -.1)
        buoc = .5 if kieu == "sang" else 1
        for k in range(int(4 / buoc)):   # giai điệu rải, thỉnh thoảng nghỉ
            if rng.random() < (.12 if kieu == "sang" else .4):
                continue
            m = not_[(k * 3 + o) % 4] + (12 if rng.random() < (.55 if kieu == "sang" else .35) else 0)
            dat(piano(m, nhip * 3, rng.uniform(.13, .2), sang), t0 + k * buoc * nhip + rng.uniform(0, .012), rng.uniform(-.4, .4))
    y = vang(y, 2.6 if kieu == "dem" else 1.7, .32 if kieu == "dem" else .2, rng)
    y = loc(y, {"sang": 7000, "dem": 3600, "lofi": 3000}[kieu])
    if kieu == "lofi":   # hơi rè như băng cũ
        y += loc(rng.standard_normal((n, 2)), 5000) * .0016
    y = np.tanh(1.2 * y / abs(y).max()); return y * .7 / abs(y).max()


def whoosh() -> np.ndarray:
    rng = np.random.default_rng(3); t = np.arange(int(.62 * SR)) / SR
    x = np.stack([rng.standard_normal(len(t)) for _ in range(2)], 1); x = loc(x, 1900) - loc(x, 260)
    return x * (np.sin(np.pi * np.minimum(1, t / .62)) ** 2.4)[:, None] * .7 / abs(x).max()


def ghi(y: np.ndarray, f: Path) -> None:
    f.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(f)], input=y.astype("<f4").tobytes(), check=True)
    print(f.relative_to(ROOT), f"{len(y) / SR:.1f}s")


if __name__ == "__main__":
    ghi(bai(84, SANG, 4, "sang", 11), CUT / "piano-sang.m4a")
    ghi(bai(66, DEM, 4, "dem", 12), CUT / "piano.m4a")
    ghi(bai(76, LOFI, 5, "lofi", 13), CUT / "lofi.m4a")
    ghi(whoosh(), CUT / "whoosh.m4a")
    ghi(bai(80, SANG, 7, "sang", 21), LIVE / "1 · Piano sáng.m4a")
    ghi(bai(74, LOFI, 9, "lofi", 22), LIVE / "2 · Lofi bàn làm việc.m4a")
    ghi(bai(62, DEM, 6, "dem", 23), LIVE / "3 · Piano đêm.m4a")
