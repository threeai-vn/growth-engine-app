"""Nhạc nền tạo bằng code (numpy, 0 credit) cho reel người que: tối, không lời, đúng BPM.

Am – F – C – G (mỗi hợp âm 2 ô nhịp): pad dày + bass trầm, kick vào từ ô nhịp 3 (để hook 2 giây đầu thở),
hi-hat nửa phách từ ô nhịp 5, 2 phách cuối tắt dần. Dùng: build(96, 38.0, out.wav)
"""
from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

SR = 48000
# nốt gốc (Hz) của Am, F, C, G ở quãng 3
CHORDS = [(220.0, 261.63, 329.63), (174.61, 220.0, 261.63), (130.81, 164.81, 196.0), (196.0, 246.94, 293.66)]


def _lp(x: np.ndarray, cut: float) -> np.ndarray:
    a = np.exp(-2 * np.pi * cut / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(0, len(x), 4096):  # one-pole lowpass theo khối cho nhanh
        seg = x[i:i + 4096]
        out = np.empty_like(seg)
        for j, v in enumerate(seg):
            acc = (1 - a) * v + a * acc
            out[j] = acc
        y[i:i + 4096] = out
    return y


def build(bpm: float, dur: float, out: Path, seed: int = 7) -> Path:
    rng = np.random.default_rng(seed)
    bp = 60.0 / bpm
    n = int(dur * SR)
    t = np.arange(n) / SR
    L = np.zeros(n)
    R = np.zeros(n)
    bar = 4 * bp
    # pad + bass
    for k in range(int(dur / (2 * bar)) + 1):
        a, b = k * 2 * bar, min((k + 1) * 2 * bar, dur)
        if a >= dur:
            break
        i0, i1 = int(a * SR), int(b * SR)
        tt = t[i0:i1] - a
        env = np.minimum(1, tt / 0.6) * np.minimum(1, (b - a - tt) / 0.4 + 0.05)
        ch = CHORDS[k % 4]
        pad = sum(np.sin(2 * np.pi * f * tt * d) for f in ch for d in (0.997, 1.0, 1.004)) / 9
        pad += 0.3 * sum(np.sin(2 * np.pi * 2 * f * tt) for f in ch) / 3
        L[i0:i1] += 0.32 * pad * env * (1 + 0.08 * np.sin(2 * np.pi * 0.21 * tt))
        R[i0:i1] += 0.32 * pad * env * (1 + 0.08 * np.cos(2 * np.pi * 0.17 * tt))
        root = ch[0] / 2
        for beat in (0, 2, 4, 6):
            s = a + beat * bp
            if s >= b:
                continue
            j0, j1 = int(s * SR), min(int((s + 1.6 * bp) * SR), n)
            u = t[j0:j1] - s
            bass = np.sin(2 * np.pi * root * u) * np.exp(-1.6 * u) * np.minimum(1, u / 0.01)
            L[j0:j1] += 0.38 * bass
            R[j0:j1] += 0.38 * bass
    # kick (từ ô nhịp 3) + hi-hat nửa phách (từ ô nhịp 5)
    nb = int(dur / bp)
    for i in range(nb):
        s = i * bp
        if s >= dur - 2 * bp:
            break
        if i >= 8:
            j0, j1 = int(s * SR), min(int((s + 0.35) * SR), n)
            u = t[j0:j1] - s
            f = 45 + 75 * np.exp(-28 * u)
            kick = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-9 * u)
            L[j0:j1] += 0.55 * kick
            R[j0:j1] += 0.55 * kick
        if i >= 16:
            h = s + bp / 2
            j0, j1 = int(h * SR), min(int((h + 0.06) * SR), n)
            u = t[j0:j1] - h
            nz = rng.standard_normal(len(u))
            nz = nz - _lp(nz, 6000)
            hat = nz * np.exp(-60 * u) * 0.10
            L[j0:j1] += hat * 0.8
            R[j0:j1] += hat
    L, R = _lp(L, 5200), _lp(R, 5200)
    fade = np.clip((dur - t) / max(2 * bp, 0.8), 0, 1) * np.clip(t / 0.3, 0, 1)
    L *= fade
    R *= fade
    st = np.stack([L, R], 1)
    st /= max(1e-9, np.abs(st).max()) / 0.85
    pcm = (st * 32767).astype("<i2")
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    return out


if __name__ == "__main__":
    import sys
    build(float(sys.argv[1]), float(sys.argv[2]), Path(sys.argv[3]))
