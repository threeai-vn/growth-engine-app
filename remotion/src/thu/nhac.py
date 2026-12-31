"""Nhạc + tiếng động phim giới thiệu Growth Engine, tạo bằng code (không dùng nhạc ngoài). 120 nhịp/phút = 15 khung/nhịp.
    .venv/bin/python remotion/src/thu/nhac.py   → media/nhac.m4a   (mốc giờ phải khớp S trong index.tsx)"""
import subprocess, wave
from pathlib import Path
import numpy as np
SR, D, B = 48000, 22.5, .5
n = int(SR * D); L, R = np.zeros(n), np.zeros(n); rg = np.random.default_rng(4)
def add(x, t, g=1., p=0.):
    i = int(t * SR); x = x[:max(0, n - i)]
    if i < 0 or not len(x): return
    L[i:i+len(x)] += x * g * np.sqrt((1 - p) / 2) * 1.414; R[i:i+len(x)] += x * g * np.sqrt((1 + p) / 2) * 1.414
T = lambda d: np.arange(int(d * SR)) / SR
f = lambda m: 440 * 2 ** ((m - 69) / 12)
def kick(): t = T(.32); return np.sin(2*np.pi*(48*t + 9*(1-np.exp(-t*34)))) * np.exp(-t*11)
def clap(): t = T(.18); x = rg.standard_normal(len(t)); return (x - np.convolve(x, np.ones(24)/24, "same")) * np.exp(-t*30)
def hat(): t = T(.05); x = np.diff(rg.standard_normal(len(t)+1)); return x * np.exp(-t*90)
def pluck(m, d=.45, k=7): t = T(d); w = 2*np.pi*f(m)*t; return (np.sin(w) + .45*np.sin(2*w)*np.exp(-t*9) + .2*np.sin(3*w)*np.exp(-t*16)) * np.exp(-t*k) * np.minimum(1, t*400)
def bass(m, d=.42): t = T(d); w = 2*np.pi*f(m)*t; return np.tanh(1.6*np.sin(w) + .3*np.sin(2*w)) * np.exp(-t*3.2) * np.minimum(1, t*300) * np.minimum(1, (d-t)*60)
def pop(m): t = T(.12); return np.sin(2*np.pi*(f(m)*t + 40*t*t*8)) * np.exp(-t*38)
def whoosh(d=.5): t = T(d); x = np.cumsum(rg.standard_normal(len(t))); x -= np.convolve(x, np.ones(400)/400, "same"); x /= abs(x).max(); return x * np.sin(np.pi*t/d)**2
CH = [(57, [69, 72, 76, 79]), (53, [69, 72, 77, 81]), (60, [67, 72, 76, 79]), (55, [67, 71, 74, 79])]
for b in range(45):
    t = b * B; c = CH[(b // 4) % 4]; full = 2.5 <= t < 16.5
    if t >= 20.6: break
    if full or b % 4 == 0: add(kick(), t, .62)
    if full and b % 2: add(clap(), t, .16)
    if full:
        for k in (0, .25): add(hat(), t + k, .07 if k else .035, .3)
        add(bass(c[0] - 12), t, .26); add(bass(c[0] - 12, .2), t + .375, .16)
    for k in range(2): add(pluck(c[1][(b * 2 + k * 3) % 4] + (12 if (b + k) % 5 == 0 else 0)), t + k * .25, .105 if full else .075, -.35 if k else .35)
for i in range(16): add(pop(88 + i % 3), .35 + i * .085, .035, .1)             # gõ chữ
for i, m in enumerate((72, 79, 84)): add(pluck(m, .5), 1.95 + i * .05, .16)      # bấm gửi
for i in range(8): add(pop(74 + [0, 2, 4, 7, 9, 12, 14, 16][i]), 2.45 + i * .125, .2, (i % 4 - 1.5) / 3)   # 8 người hiện ra
for i in range(7):   # 7 bàn làm việc: mỗi bàn 1 giây
    t = 5.5 + i; add(whoosh(.3), t - .3, .1, .4 if i % 2 else -.4); add(pop(76 + [0, 3, 5, 7, 10, 12, 15][i]), t, .24)
    for k in range(5): add(pop(90 + k * 2), t + .12 + k * .07, .045, (k - 2) / 4)
for t in (2.13, 5.07, 12.07, 16.57, 19.07): add(whoosh(), t - .1, .17)
for i, t in enumerate((17.93, 18.43, 18.93)):   # 3 lần duyệt
    add(kick(), t, .7)
    for k, m in enumerate((79, 84, 88)): add(pluck(m + i * 2, .7), t + k * .05, .2)
for i, m in enumerate((57, 64, 69, 72, 76, 81)): add(pluck(m, 2.9, 1.5), 19.5 + i * .03, .2, (i - 2.5) / 5)
add(kick(), 19.5, .9)
y = np.stack([L, R], 1); d = int(.021 * SR); y[d:] += .13 * y[:-d, ::-1]
y = np.tanh(y * 1.25); y *= .8 / abs(y).max(); fade = np.minimum(1, (D - np.arange(n) / SR) / .7); y *= fade[:, None]
M = Path(__file__).parent / "media"; w = "/tmp/gs-nhac.wav"
with wave.open(w, "wb") as o: o.setnchannels(2); o.setsampwidth(2); o.setframerate(SR); o.writeframes((y * 32767).astype("<i2").tobytes())
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", w, "-af", "loudnorm=I=-16:TP=-1.5", "-ar", "48000", "-c:a", "aac", "-b:a", "160k", str(M / "nhac.m4a")], check=True)
