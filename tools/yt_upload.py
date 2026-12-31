"""Tải MP4 của 1 bài lên YouTube qua Composio, luôn ở chế độ RIÊNG TƯ (chưa công khai, chưa hẹn giờ).

    .venv/bin/python tools/yt_upload.py <key> [<key> …]      # tải các bài này
    .venv/bin/python tools/yt_upload.py --list <dự án>         # xem bài nào có MP4, đã tải chưa

Tiêu đề, mô tả, tag lấy từ Bộ đăng (clone/<key>/publish.json; chưa có thì máy viết). Danh mục 27 (Education).
Kết quả lưu ở clone/<key>/youtube.json {video_id, url, privacy, title, t}. Bài đã có youtube.json thì bỏ qua (không tải trùng).
Đây là nửa đầu của luồng "Duyệt đăng": bước hẹn giờ (publishAt) chưa nằm ở đây.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import publish  # noqa: E402
import studio  # noqa: E402

COMPOSIO = shutil.which("composio") or str(Path.home() / ".local/bin/composio")
SHORT_MAX = 180  # giây: dài hơn thì YouTube không xếp vào Shorts


def duration(mp4: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp4)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def info(key: str) -> dict:
    try:
        return json.loads((studio.CLONE / key / "youtube.json").read_text())
    except Exception:
        return {}


def upload(key: str, privacy: str = "private", account: str = "") -> dict:
    d = studio.CLONE / key
    mp4 = d / f"{key}_clone.mp4"
    if not mp4.exists():
        raise RuntimeError("Bài chưa có MP4")
    if info(key).get("video_id"):
        return {**info(key), "skipped": True}
    pub = publish.get(key) or publish.make(key)
    if not pub.get("title"):
        raise RuntimeError("Bộ đăng chưa có tiêu đề")
    args = {"title": pub["title"][:100], "description": pub.get("description") or "", "tags": pub.get("yt_tags") or [],
            "categoryId": "27", "privacyStatus": privacy, "videoFilePath": str(mp4)}
    r = subprocess.run([COMPOSIO, "execute", "YOUTUBE_UPLOAD_VIDEO", "-d", json.dumps(args, ensure_ascii=False), *(["--account", account] if account else [])],
                       capture_output=True, text=True, timeout=900, stdin=subprocess.DEVNULL, cwd=str(Path.home()))
    text = (r.stdout or "") + (r.stderr or "")
    res = None
    for i, ch in enumerate(text):
        if ch == "{":
            try:
                res = json.JSONDecoder().raw_decode(text[i:])[0]
                break
            except Exception:
                continue
    if not res or not res.get("successful"):
        raise RuntimeError("YouTube từ chối: " + " ".join(str((res or {}).get("error") or text).split())[:400])
    data = res.get("data") or {}
    v = data.get("response_data") or data.get("video") or data
    vid = v.get("id") or data.get("id") or data.get("video_id")
    if not vid:
        raise RuntimeError("Tải xong nhưng không thấy mã video: " + json.dumps(data, ensure_ascii=False)[:300])
    out = {"video_id": vid, "url": f"https://youtu.be/{vid}", "studio": f"https://studio.youtube.com/video/{vid}/edit",
           "privacy": (v.get("status") or {}).get("privacyStatus") or privacy, "title": args["title"], "dur": round(duration(mp4)),
           "mp4_md5": studio._hash(mp4) if hasattr(studio, "_hash") else "", "t": int(time.time())}
    (d / "youtube.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    return out


def main() -> None:
    a = sys.argv[1:]
    if a[:1] == ["--list"]:
        pid = a[1]
        for p in sorted(studio.CLONE.glob("*")):
            k = p.name
            if (p / f"{k}_clone.mp4").exists() and studio.pid_of(k) == pid:
                y = info(k)
                print(f"{k}  {round(duration(p / f'{k}_clone.mp4'))}s  {'đã tải ' + y['url'] if y.get('video_id') else 'chưa tải'}  {'có Bộ đăng' if publish.get(k) else 'chưa có Bộ đăng'}")
        return
    for k in a:
        try:
            r = upload(k)
            print(f"{'BỎ QUA (đã tải)' if r.get('skipped') else 'XONG'} {k} → {r['url']} · {r['privacy']} · {r['title']}", flush=True)
        except Exception as e:
            print(f"LỖI {k}: {e}", flush=True)


if __name__ == "__main__":
    main()
