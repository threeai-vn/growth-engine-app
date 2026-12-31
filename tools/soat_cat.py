#!/usr/bin/env python3
"""Cổng soát bản cắt video nói : mặt, tay, quãng lặng, chữ dính, câu mất vế.
Luật đầy đủ: resources/luat-chung/soat-ban-cat.md. Mọi skill dựng video nói phải chạy lệnh này TRƯỚC khi đưa anh xem và SAU khi render.

  python3 tools/soat_cat.py remotion/src/<tập>/data.json            # bản dài (ghép lời + mặt thẳng từ clip gốc theo data.json)
  python3 tools/soat_cat.py remotion/src/<tập>/data.json --reel 2   # 1 reel
  python3 tools/soat_cat.py <video.mp4> [--noi 12.4,30.1]          # file bất kỳ (bản đã render / clip đã cắt)

Ra: danh sách ✗ (phải sửa) và ? (phải tự nhìn / nghe) theo phút:giây, lời nghe lại từng mối nối, ảnh moi-noi.png + toan-bai.png.
Mã thoát 1 khi còn ✗. Máy KHÔNG đo được: câu mất vế, hình sai nghĩa, thẻ trống → mở ảnh và đọc lời để soát tay.
"""
import argparse, glob, json, os, re, shutil, statistics, subprocess, sys, tempfile, unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "remotion" / "public"
FPS = 6
CHE, CHE_S = 4, 0.3            # ≥ 4 khớp tay trong nửa dưới mặt, kéo dài ≥ 0,3 s
CUI, XOAY, NGHIENG_S = 0.22, 0.2, 0.3   # lệch so với tư thế thường của chính clip (radian)
NHAM_S = 0.5
LANG = 0.9                     # khoảng lặng giữa bài ≥ 0,9 s = khựng; 0,7–0,9 s = xem lại
LAY = {"càng", "dần", "từ", "luôn", "rất", "ngày", "mãi", "hằng", "đều", "đi", "thường", "nho", "xa"}   # từ láy / nhấn, không phải nói lặp
ms = lambda t: f"{int(t // 60)}:{t % 60:05.2f}"


def ff(*a, **k):
    return subprocess.run(["ffmpeg", "-v", "error", "-y", *map(str, a)], check=True, **k)


def doan(d, reel):
    """data.json → [(file, giây gốc, dài)] theo đúng thứ tự phát."""
    edl = d["main"]["edl"]
    if not reel:
        return [(c["file"], c["src"], c["dur"]) for c in edl]
    s = next(x for x in d["shorts"] if x["id"] == reel)
    out = []
    for a, b, *_ in s["segs"]:
        for c in edl:
            x, y = max(a, c["start"]), min(b, c["start"] + c["dur"])
            if y - x > 0.01:
                out.append((c["file"], c["src"] + x - c["start"], y - x))
    return out


def ghep(ds, out, tmp):
    inp, fc = [], []
    for i, (f, s, n) in enumerate(ds):
        inp += ["-ss", f"{s:.3f}", "-t", f"{n:.3f}", "-i", PUB / f]
        fc.append(f"[{i}:v]fps=30,scale=960:-2,setsar=1,setpts=PTS-STARTPTS[v{i}];[{i}:a]aresample=48000,asetpts=PTS-STARTPTS[a{i}]")
    fc.append("".join(f"[v{i}][a{i}]" for i in range(len(ds))) + f"concat=n={len(ds)}:v=1:a=1[v][a]")
    ff(*inp, "-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]", "-c:v", "h264_videotoolbox", "-b:v", "2500k", "-c:a", "aac", out)
    t, j = 0.0, []
    for _, _, n in ds[:-1]:
        t += n; j.append(round(t, 2))
    return j


def dai(v):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(v)], capture_output=True, text=True).stdout)


def khoang(ts, ok, toi_thieu):
    """gộp các khung liền nhau thoả điều kiện → [(đầu, cuối)]"""
    out, a, b = [], None, None
    for t, k in zip(ts, ok):
        if k:
            a = t if a is None else a; b = t
        elif a is not None:
            out.append((a, b + 1 / FPS)); a = None
    if a is not None: out.append((a, b + 1 / FPS))
    return [(x, y) for x, y in out if y - x >= toi_thieu - 1e-6]


def mat(v, tmp, noi, nghi):
    gan = lambda a, b: any(a - .6 <= x <= b + .6 for x in noi)
    ngung = lambda a, b: any(min(b, y) - max(a, x) > 0.15 for x, y, _ in nghi)
    exe = ROOT / "tools" / "soat_mat"; src = ROOT / "tools" / "soat_mat.swift"
    if not exe.exists() or exe.stat().st_mtime < src.stat().st_mtime:
        subprocess.run(["swiftc", "-O", str(src), "-o", str(exe)], check=True)
    d = tmp / "k"; d.mkdir()
    ff("-i", v, "-vf", f"fps={FPS},scale=960:-2", "-q:v", 4, d / "%06d.jpg")
    fs = sorted(d.glob("*.jpg"))
    r = subprocess.run([str(exe)], input="\n".join(map(str, fs)), text=True, capture_output=True).stdout.splitlines()
    M = [json.loads(x) for x in r]; ts = [(int(Path(m["f"]).stem) - 1) / FPS for m in M]
    co = [m for m in M if m.get("w", 0) > 0.06]
    if len(co) < 0.2 * len(M): return [], [(0, "ít khung thấy mặt, không soát được mặt: chạy lệnh này trên data.json hoặc clip đã cắt, không phải bản đã phủ hình")]
    p0, y0 = statistics.median(m.get("pitch", 0) for m in co), statistics.median(m.get("yaw", 0) for m in co)
    loi, ghi = [], []
    them = lambda nang, a, m: (loi if nang else ghi).append((a, m))
    for a, b in khoang(ts, [m.get("tay", 0) >= CHE for m in M], CHE_S): them(gan(a, b) or ngung(a, b), a, f"tay che miệng {b - a:.1f} s")
    for a, b in khoang(ts, [m.get("w", 0) > .06 and m.get("pitch", 0) - p0 > CUI for m in M], NGHIENG_S): them(b - a >= .5 or ngung(a, b), a, f"cụp mặt / cúi đầu {b - a:.1f} s")
    for a, b in khoang(ts, [m.get("w", 0) > .06 and abs(m.get("yaw", 0) - y0) > XOAY for m in M], NGHIENG_S): them(b - a >= .8 or ngung(a, b), a, f"quay / liếc đi {b - a:.1f} s")
    for a, b in khoang(ts, [m.get("w", 0) > .06 and 0 <= m.get("eye", 1) < .14 for m in M], NHAM_S): them(b - a >= .8 or ngung(a, b), a, f"nhắm mắt {b - a:.1f} s")
    return loi, ghi


NGHE = r"""
import json,sys,numpy as np,mlx_whisper
A=np.fromfile(sys.argv[1],dtype=np.float32); viec=json.loads(sys.argv[2])
def T(x,w=False):
    return mlx_whisper.transcribe(np.concatenate([np.zeros(8000,np.float32),x,np.zeros(8000,np.float32)]),path_or_hf_repo='mlx-community/whisper-large-v3-turbo',language='vi',condition_on_previous_text=False,temperature=0,word_timestamps=w)
def cat(a,b): return A[max(0,int(a*16000)):int(b*16000)]
if viec['kieu']=='doan':
    for t,n in viec['cua']: print(json.dumps([t,T(cat(t,t+n))['text'].strip()],ensure_ascii=False),flush=True)
else:   # vấp bị giấu: Whisper gộp 2 lần nói thành 1 và KÉO DÀI 1 chữ → tìm chữ dài có quãng lặng bên trong, nghe riêng 2 phía
    e=np.array([20*np.log10(np.sqrt((A[i:i+320]**2).mean())+1e-9) for i in range(0,len(A)-320,320)]); ng=np.percentile(e[e>-70],75)-16
    def tieng(a,b):
        o=[];s=None;on=list(e[max(0,int(a*50)):int(b*50)]>ng)+[False]
        for i,k in enumerate(on):
            if k and s is None: s=i
            if not k and s is not None:
                if i-s>=4: o.append([a+s/50,a+i/50])
                s=None
        m=[]
        for x in o:
            if m and x[0]-m[-1][1]<.1: m[-1][1]=x[1]
            else: m.append(x)
        return m
    L=len(A)/16000
    for g in range(0,int(L)+1,20):
        for sg in T(cat(g,g+24),True)['segments']:
            for x in sg['words']:
                a,b=g+x['start']-.5,g+x['end']-.5
                if not (g<=a<g+20) or b-a<.5: continue
                m=tieng(a-.02,b)
                if len(m)<2: continue
                k=max(range(len(m)-1),key=lambda i:m[i+1][0]-m[i][1])
                if m[k+1][0]-m[k][1]<.14: continue
                print(json.dumps([float(a),float(b-a),x['word'].strip(),T(cat(a-1.6,m[k][1]+.05))['text'].strip(),T(cat(m[k+1][0]-.04,b+1.5))['text'].strip(),float(m[k][1]),float(m[k+1][0])],ensure_ascii=False),flush=True)
"""


def may_nghe(raw, viec):
    py = open(shutil.which("mlx_whisper")).readline()[2:].strip()
    r = subprocess.run([py, "-c", NGHE, str(raw), json.dumps(viec)], capture_output=True, text=True)
    if r.returncode: sys.exit("Whisper hỏng, CHƯA soát được lời: " + r.stderr[-300:])
    return [json.loads(x) for x in r.stdout.splitlines() if x.startswith("[")]


def chu(s):
    return [x for x in (re.sub(r"\W", "", unicodedata.normalize("NFC", w).lower()) for w in s.split()) if x]


def trung(tr, sau):
    """lần 2 mở lại bằng chữ vừa nói ở cuối lần 1 → chữ lặp"""
    a, b = chu(tr)[-5:], chu(sau)[:5]
    if b and b[0] in ("và", "thì", "là"): b = b[1:]
    for n in (3, 2, 1):
        for i in range(len(a) - n + 1):
            for j in range(0, 2):
                if len(b) >= j + n and a[i:i + n] == b[j:j + n] and (n > 1 or (i == len(a) - 1 and len(a[i]) > 2)): return " ".join(a[i:i + n])
    return ""


def lang(raw, tong, it=.5):
    """quãng không nói ≥ 0,7 s; tiếng lạ ngắn < 0,28 s nằm giữa (ậm ừ, chép miệng) không tính là nói"""
    import array
    A = array.array("f"); A.frombytes(open(raw, "rb").read()); B = 320
    e = []
    for i in range(0, len(A) - B, B):
        q = sum(x * x for x in A[i:i + B:4]) / (B / 4); e.append(10 * __import__("math").log10(q + 1e-12))
    to = sorted(x for x in e if x > -70); ng = to[int(len(to) * .75)] - 16
    noi, s = [], None
    for i, k in enumerate([x > ng for x in e] + [False]):
        if k and s is None: s = i
        if not k and s is not None: noi.append([s / 50, i / 50]); s = None
    g = []
    for x in noi:
        if g and x[0] - g[-1][1] < .12: g[-1][1] = x[1]
        else: g.append(x)
    to_ = [x for x in g if x[1] - x[0] >= .28]
    # (đầu, cuối, lặng liền dài nhất): có tiếng ngắn ở giữa thì có thể là chữ nói nhanh, không kết luận ngay là khựng
    return [(a[1], b[0], max(y[0] - x[1] for x, y in zip(g[g.index(a):], g[g.index(a) + 1:g.index(b) + 1]))) for a, b in zip(to_, to_[1:]) if b[0] - a[1] >= it and a[1] < tong - .3]


def lap(s):
    """chữ hoặc cụm 2–3 chữ nói liền 2 lần"""
    w = [re.sub(r"\W", "", unicodedata.normalize("NFC", x).lower()) for x in s.split()]; w = [x for x in w if x]
    for n in (3, 2, 1):
        for i in range(len(w) - 2 * n + 1):
            g = w[i:i + n]
            if g == w[i + n:i + 2 * n] and g[0] not in LAY and not g[0].isdigit() and g != ["ai"]: return " ".join(g)
    return ""


def net_mat(v, tmp, nho):
    """lúc KHÔNG nói mà cười / nhắm mắt. Quãng lặng ngắn nên quét 30 khung/giây riêng trong đó."""
    exe = ROOT / "tools" / "soat_mat"; loi, ghi = [], []
    d = tmp / "n"; d.mkdir(exist_ok=True); ds = []
    for i, (a, b, _) in enumerate(nho):
        ff("-ss", f"{max(0, a - .05):.3f}", "-i", v, "-t", f"{min(b - a, 2) + .1:.3f}", "-vf", "fps=30,scale=960:-2", "-q:v", 4, d / f"{i:04d}_%03d.jpg")
    r = subprocess.run([str(exe)], input="\n".join(map(str, sorted(d.glob("*.jpg")))), text=True, capture_output=True).stdout.splitlines()
    M = [json.loads(x) for x in r]; R = sorted(m["mieng"] for m in M if "mieng" in m)
    if not R: return loi, ghi
    ref = R[len(R) // 2]
    for i, (a, b, _) in enumerate(nho):
        K = [m for m in M if Path(m["f"]).stem.startswith(f"{i:04d}_") and m.get("w", 0) > .06]
        cuoi = sum(m.get("mieng", 0) > ref * 1.15 for m in K) / 30; nham = sum(0 <= m.get("eye", 1) < .23 for m in K) / 30
        if cuoi >= .2 and nham >= .13: loi.append((a, f"cười nhắm mắt lúc không nói {max(cuoi, nham):.1f} s → bỏ, vào ngay trước chữ kế"))
        elif cuoi >= .2: ghi.append((a, f"cười lúc không nói {cuoi:.1f} s, xem có hợp câu không"))
        elif nham >= .3: ghi.append((a, f"nhắm mắt lúc không nói {nham:.1f} s"))
    return loi, ghi


def anh(v, moc, out, cot, w=190):
    tmp = Path(tempfile.mkdtemp())
    for i, t in enumerate(moc): subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{max(0, t):.3f}", "-i", str(v), "-frames:v", "1", "-vf", f"scale={w}:-2", str(tmp / f"{i:04d}.png")])
    n = len(moc); ff("-framerate", 1, "-i", tmp / "%04d.png", "-vf", f"tile={cot}x{-(-n // cot)}", "-frames:v", 1, out); shutil.rmtree(tmp)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("nguon"); ap.add_argument("--reel", type=int, default=0)
    ap.add_argument("--noi", default=""); ap.add_argument("--ra", default=""); ap.add_argument("--khong-nghe", action="store_true")
    o = ap.parse_args(); tmp = Path(tempfile.mkdtemp(prefix="soat_")); src = Path(o.nguon)
    ra = Path(o.ra or ROOT / "data" / "tmp" / "soat" / (f"{src.parent.name}-{'r%d' % o.reel if o.reel else 'dai'}" if src.suffix == ".json" else src.stem)); ra.mkdir(parents=True, exist_ok=True)
    try:
        loi, xem = [], []
        if src.suffix == ".json":
            v = tmp / "v.mp4"; noi = ghep(doan(json.load(open(src)), o.reel), v, tmp)
        else:
            v = src; noi = [float(x) for x in o.noi.split(",") if x]
        m = subprocess.run([str(ROOT / ".venv/bin/python"), str(ROOT / "tools/mic.py"), "kiem", str(v)], capture_output=True, text=True)   # lỗi 9 (24/12): giọng 1 tai
        if m.returncode: loi.append((0, m.stdout.strip().split(" · ")[0].lstrip("✗ ") or f"chưa đo được 2 tai: {m.stderr.strip()[-160:]}"))
        T = dai(v); raw = tmp / "a.f32"; ff("-i", v, "-vn", "-ac", 1, "-ar", 16000, "-f", "f32le", raw)
        nghi = lang(raw, T); l, g = mat(v, tmp, noi, nghi); loi += l; xem += g
        l2, g2 = net_mat(v, tmp, lang(raw, T, .2)); loi += l2; xem += g2
        for a, b, l1 in nghi:
            mat_hong = any(a - .2 <= t <= b + .2 for t, m in l if m.startswith(("quay", "cụp", "tay", "nhắm")))
            if l1 >= LANG or (b - a >= LANG and mat_hong): loi.append((a, f"khựng, ngưng {b - a:.1f} s"))
            elif l1 >= .7: xem.append((a, f"ngưng {l1:.1f} s, nghe xem có khựng giữa câu"))
            elif b - a >= 1: xem.append((a, f"{b - a:.1f} s chỉ có tiếng ngắn, nghe xem là chữ hay ậm ừ"))
        if not o.khong_nghe:
            for a, n, w, tr, sau, x, y in may_nghe(raw, {"kieu": "giau"}):
                k = trung(tr, sau)
                if k: loi.append((a, f"nói lặp “{k}”: “…{tr[-40:]}” rồi “{sau[:40]}…” → bỏ lần 1, cắt tới {ms(y - .06)}"))
                elif n >= .9: (loi if n >= 1.3 else xem).append((a, f"chữ “{w}” dài {n:.1f} s, có thể giấu tiếng vấp: “…{tr[-40:]}” | “{sau[:40]}…”"))
            cua = [(x * 3.0, 4.0) for x in range(int(T // 3) + 1) if x * 3.0 < T - 1.5]; co = set()
            for t, s in may_nghe(raw, {"kieu": "doan", "cua": cua}):
                k = lap(s)
                if k and (k, int(t // 6)) not in co: co.add((k, int(t // 6))); xem.append((t, f"nghe như lặp “{k}” trong: {s}"))
            print("LỜI QUANH TỪNG MỐI NỐI (đọc liền mạch không? mẩu chữ thừa? câu mất vế?)")
            M = [(0.0, 3.0, 0.0)] + [(max(0, x - 2.2), 4.6, x) for x in noi] + [(max(0, T - 3), 3.0, T)]
            for (t, n, x), (_, s) in zip(M, may_nghe(raw, {"kieu": "doan", "cua": [(a, b) for a, b, _ in M]})): print(f"  {ms(x)}  {s}")
        if noi: anh(v, [x + d for x in noi for d in (-.3, -.1, .05, .2, .35, .55)], ra / "moi-noi.png", 12)
        anh(v, [x * max(2.0, T / 112) for x in range(int(T / max(2.0, T / 112)))], ra / "toan-bai.png", 8, 300)
        print(f"\n{src.name}{' reel %d' % o.reel if o.reel else ''} · {ms(T)} · {len(noi)} mối nối")
        for t, m in sorted(loi): print(f"  ✗ {ms(t)}  {m}")
        for t, m in sorted(xem): print(f"  ? {ms(t)}  {m}")
        if not loi: print("  ✓ máy không thấy che miệng, cụp mặt, liếc đi, khựng, nói lặp, giọng 1 tai (vẫn phải nhìn ảnh + đọc lời ở trên)")
        print(f"Mở xem: {ra}/moi-noi.png (6 khung mỗi mối nối, 2 mối mỗi hàng) · {ra}/toan-bai.png")
        return 1 if loi else 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
