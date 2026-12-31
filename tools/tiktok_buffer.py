"""Hẹn video TikTok qua Buffer (26/11/2026).

API Buffer không nhận tải file: video được đưa lên Cloudinary (link công khai, bền) rồi Buffer lấy video đúng giờ đăng.
Khoá nằm trong Keychain macOS (tài khoản "growth-engine"): buffer_api_key, cloudinary_cloud_name, cloudinary_api_key,
cloudinary_api_secret. Không ghi khoá vào file nào trong repo.

Gói miễn phí Buffer: tối đa `limits.scheduledPosts` bài đang chờ (cả tài khoản) → mỗi lần bấm chỉ châm vào chỗ trống.
Đánh dấu đã hẹn: data/clone/<key>/tiktok_buffer.json.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT))
import hoso  # noqa: E402
import project as PRJ  # noqa: E402
import schedule  # noqa: E402
import studio  # noqa: E402
import yt_session as Y  # noqa: E402

CLONE = ROOT / "data" / "clone"
TZ = schedule.TZ
API = "https://api.buffer.com"
MARK = "tiktok_buffer.json"


def _kc(name: str) -> str:
    r = subprocess.run(["security", "find-generic-password", "-a", "growth-engine", "-s", name, "-w"], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f"Thiếu khoá {name} trong Keychain")
    return r.stdout.strip()


def _gql(query: str, variables: dict | None = None) -> dict:
    req = urllib.request.Request(API, json.dumps({"query": query, "variables": variables or {}}).encode(),
                                 {"Authorization": "Bearer " + _kc("buffer_api_key"), "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        d = json.load(r)
    if d.get("errors"):
        raise RuntimeError("Buffer: " + "; ".join(e.get("message", "") for e in d["errors"])[:300])
    return d["data"]


def _org() -> tuple[str, int, dict]:
    a = _gql("query{account{organizations{id limits{scheduledPosts}}}}")["account"]["organizations"][0]
    ch = _gql("query($o:OrganizationId!){channels(input:{organizationId:$o}){id name service}}", {"o": a["id"]})["channels"]
    return a["id"], a["limits"]["scheduledPosts"], {c["service"]: c for c in ch}


def _scheduled(org: str) -> list[dict]:
    q = """query($o:OrganizationId!){posts(first:100,input:{organizationId:$o,filter:{status:[scheduled]}}){edges{node{id channelId dueAt}}}}"""
    return [e["node"] for e in _gql(q, {"o": org})["posts"]["edges"]]


def caption(key: str, pid: str) -> str:
    """Tiêu đề · câu đầu mô tả · lời mời trong brand.md · 5 tag đầu của dự án."""
    m = Y.meta(key)
    cta = hoso._brand(PRJ.load(pid)["dir"]).get("Call to action") or ""
    tags = " ".join(dict.fromkeys("#" + re.sub(r"\W", "", t) for t in m["tags"].split(",")[:5] if re.sub(r"\W", "", t)))
    first = re.split(r"(?<=[.!?])\s", m["description"].strip())[0] if m["description"].strip() else ""
    if first.startswith("#"):
        first = ""
    return "\n\n".join(x for x in (m["title"], first, cta, tags) if x)


def candidates(pid: str, songs: bool = False) -> list[dict]:
    """Video của dự án có MP4, đã đăng / đã hẹn trên Facebook, chưa hẹn TikTok qua Buffer. Bài hát bỏ qua (bản quyền) trừ khi songs=True."""
    out = []
    for d in CLONE.iterdir():
        pt = d / "project.txt"
        if not pt.exists() or pt.read_text().strip() != pid or (d / MARK).exists():
            continue
        mp4 = next(iter(d.glob("*_clone.mp4")), None)
        if not mp4:
            continue
        st = studio.state(d.name)
        if not ((st.get("sched") or {}).get("state") == "scheduled" or st.get("used") or st.get("posted")):
            continue
        if schedule.dur(d.name) > 600:   # TikTok qua API: tối đa 10 phút
            continue
        song = d.name.startswith("lyric_") or bool(re.search(r"\bsong\b|lyrics|sing.?along", Y.meta(d.name)["title"], re.I))
        if song and not songs:
            continue
        out.append({"key": d.name, "title": Y.meta(d.name)["title"], "fb_at": Y._posted_at(d.name, st), "mp4": str(mp4),
                    "mb": round(mp4.stat().st_size / 1e6, 1), "song": song})
    out.sort(key=lambda x: x["fb_at"] or 0)
    return out


def _upload(key: str, mp4: str) -> str:
    cn, ak, sec = _kc("cloudinary_cloud_name"), _kc("cloudinary_api_key"), _kc("cloudinary_api_secret")
    pid_ = "ge_" + re.sub(r"[^A-Za-z0-9_-]", "_", key)[:80]
    ts = str(int(time.time()))
    sig = hashlib.sha1(f"folder=growth-engine&public_id={pid_}&timestamp={ts}{sec}".encode()).hexdigest()
    r = subprocess.run(["curl", "-s", "-m", "600", f"https://api.cloudinary.com/v1_1/{cn}/video/upload", "-F", f"file=@{mp4}",
                        "--form-string", f"api_key={ak}", "--form-string", f"timestamp={ts}", "--form-string", f"public_id={pid_}",
                        "--form-string", "folder=growth-engine", "--form-string", f"signature={sig}"], capture_output=True, text=True)
    d = json.loads(r.stdout or "{}")
    if not d.get("secure_url"):
        raise RuntimeError("Cloudinary: " + str((d.get("error") or {}).get("message") or r.stderr)[:200])
    return d["secure_url"]


def plan(pid: str, hour: int = 20, gap: int = 2, dry: bool = True, songs: bool = False) -> dict:
    org, limit, ch = _org()
    tk = ch.get("tiktok")
    if not tk:
        return {"error": "Buffer chưa kết nối kênh TikTok"}
    sch = _scheduled(org)
    mine = [p for p in sch if p["channelId"] == tk["id"]]
    free = max(0, limit - len(mine))   # gói Free: 10 bài chờ MỖI KÊNH (trang giá Buffer), kênh khác không chiếm chỗ của TikTok
    now = dt.datetime.now(dt.timezone.utc)
    last = max([dt.datetime.fromisoformat(p["dueAt"].replace("Z", "+00:00")) for p in sch if p["channelId"] == tk["id"] and p.get("dueAt")] or [now])
    slot = last.astimezone(TZ).replace(hour=hour, minute=0, second=0, microsecond=0) + dt.timedelta(days=gap if last > now else 0)
    while slot <= now.astimezone(TZ) + dt.timedelta(hours=1):
        slot += dt.timedelta(days=1)
    C = candidates(pid, songs)
    rows = []
    for c in C[:free]:
        rows.append({**c, "caption": caption(c["key"], pid), "at": slot.isoformat(), "at_txt": slot.strftime("%d/%m %H:%M")})
        slot += dt.timedelta(days=gap)
    res = {"channel": tk["name"], "limit": limit, "queued": len(mine), "free": free, "left": max(0, len(C) - free),
           "last": last.astimezone(TZ).strftime("%d/%m %H:%M") if last > now else "", "plan": [{k: v for k, v in r.items() if k != "mp4"} for r in rows],
           "done": 0, "errors": []}
    if dry:
        return res
    q = "mutation($i:CreatePostInput!){createPost(input:$i){... on PostActionSuccess{post{id dueAt}} ... on MutationError{message}}}"
    for r in rows:
        try:
            url = _upload(r["key"], r["mp4"])
            due = dt.datetime.fromisoformat(r["at"]).astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
            out = _gql(q, {"i": {"text": r["caption"], "channelId": tk["id"], "schedulingType": "automatic", "mode": "customScheduled",
                                 "dueAt": due, "assets": [{"video": {"url": url, "metadata": {"thumbnailOffset": 1500}}}]}})["createPost"]
            if not out.get("post"):
                raise RuntimeError(out.get("message") or "Buffer không nhận bài")
            (CLONE / r["key"] / MARK).write_text(json.dumps({"post": out["post"]["id"], "due": out["post"]["dueAt"], "url": url, "t": int(time.time())}))
            res["done"] += 1
        except Exception as e:  # noqa: BLE001
            res["errors"].append(f'{r["title"][:40]}: {str(e)[:200]}')
            if "limit" in str(e).lower():
                break
    res["queued"] += res["done"]   # dòng "Buffer đang chờ" sau khi hẹn
    return res


def mark(key: str, info: dict) -> None:
    (CLONE / key / MARK).write_text(json.dumps({**info, "t": int(time.time())}))
