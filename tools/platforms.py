"""Sổ nền tảng đăng: MỘT nơi khai mọi nền tảng, dùng chung cho mọi dự án (25/11/2026).

Thêm nền tảng mới = thêm 1 mục ở PLATFORMS (+ 1 hàm gửi trong dist.py nếu đăng qua API). Trang Kênh đăng, bộ đăng,
gói file đăng tay và trang Kết nối đều đọc từ đây.

Dự án khai nền tảng mình đăng ở project.json → publish.channels:
  {"tt": {"on": true, "mode": "manual", "account": "", "name": ""}, "ig": {…}}
Facebook và YouTube giữ nguyên khoá cũ (fb_page_id, yt_account) vì luồng hẹn giờ schedule.py đang dùng.

Cách đăng (mode):
  manual  app gom file + chép sẵn chữ, anh đăng / hẹn giờ trên web của nền tảng. Luôn có, không cần kết nối.
  native  nền tảng giữ giờ hẹn, máy tắt vẫn đăng (chỉ Facebook, YouTube; đi qua schedule.py).
  auto    app đăng qua API đúng giờ: MÁY PHẢI BẬT lúc đó vì API của nền tảng không nhận giờ hẹn.
  inbox   app đẩy video vào hộp nháp của nền tảng, anh mở app điện thoại bấm đăng.
"""
from __future__ import annotations

import re

import project as PRJ

# caption: giới hạn ký tự (của nền tảng). tags: số hashtag app tự gắn.
# video / album: None = nền tảng không nhận dạng đó. max_s = trần thời lượng app cho phép; soft_s = dài hơn thì cảnh báo.
PLATFORMS: dict[str, dict] = {
    "fb": {"name": "Facebook", "toolkit": "facebook", "modes": {"video": ["native", "manual"], "album": ["manual"]},
           "video": {"min_s": 3, "max_s": 14400, "soft_s": 90, "soft": "dài hơn 90 giây: đăng thành video thường của Trang"},
           "album": {"max_n": 40}, "caption": 5000, "tags": 13,
           "open": "https://business.facebook.com/latest/composer", "how": "Meta Business Suite → Tạo bài viết / thước phim → kéo file, dán chữ, chọn Lên lịch."},
    "yt": {"name": "YouTube", "toolkit": "youtube", "modes": {"video": ["native", "manual"]},
           "video": {"min_s": 1, "max_s": 43200, "soft_s": 180, "soft": "dài hơn 3 phút: video thường, không phải Shorts"},
           "album": None, "caption": 5000, "tags": 3,
           "open": "https://studio.youtube.com", "how": "Dùng Phiên YouTube để có đủ tiêu đề, mô tả, tag."},
    "ig": {"name": "Instagram", "toolkit": "instagram", "modes": {"video": ["manual", "auto"], "album": ["manual", "auto"]},
           "video": {"min_s": 3, "max_s": 900, "soft_s": 90, "soft": "dài hơn 90 giây: có thể không lên tab Reels"},
           "album": {"max_n": 10}, "caption": 2200, "tags": 5,
           "open": "https://business.facebook.com/latest/composer", "how": "Meta Business Suite → chọn tài khoản Instagram → kéo file, dán chữ, chọn Lên lịch (máy tắt vẫn đăng)."},
    "tt": {"name": "TikTok", "toolkit": "tiktok", "modes": {"video": ["manual", "inbox", "auto"], "album": ["manual"]},
           "video": {"min_s": 3, "max_s": 600, "soft_s": 0, "soft": ""},
           "album": {"max_n": 35}, "caption": 2200, "tags": 5,
           "open": "https://www.tiktok.com/tiktokstudio/upload", "how": "TikTok Studio trên máy tính → kéo video, dán chữ, chọn Lên lịch. Bài nhiều ảnh thì đăng từ app điện thoại."},
    "pin": {"name": "Pinterest", "toolkit": "pinterest", "modes": {"album": ["manual"]}, "video": None,
            "album": {"max_n": 5}, "caption": 500, "tags": 0,
            "open": "https://www.pinterest.com/pin-creation-tool/", "how": "Dùng ghim 2:3 đã vẽ ở trang Bài đăng."},
}
ORDER = list(PLATFORMS)
MODES = {"manual": "Đăng tay", "native": "Nền tảng giữ giờ", "auto": "App tự đăng", "inbox": "Đẩy vào hộp nháp"}
DIST = ("ig", "tt")   # nền tảng có đường gửi API trong dist.py (fb, yt đi qua schedule.py)
# Chữ chỉ đúng trên một nền tảng: thấy trong caption nền tảng khác thì nhắc anh sửa
FOREIGN = {"fb": r"fanpage|facebook|nhắn page|nhắn trang", "yt": r"youtube|đăng ký kênh|#shorts", "ig": r"instagram", "tt": r"tiktok"}


def channels(pid: str) -> dict[str, dict]:
    """Nền tảng của dự án: {"fb": {on, mode, account, name, modes}, …}. Đọc cả khoá cũ của Facebook / YouTube."""
    pub = PRJ.load(pid).get("publish") or {}
    raw = pub.get("channels") or {}
    out = {}
    for k in ORDER:
        c = dict(raw.get(k) or {})
        if k == "fb":
            c = {"on": bool(pub.get("fb_page_id") or "fb" in (pub.get("plats") or []))} | c | {"account": pub.get("fb_page_id") or "", "name": pub.get("fb_page_name") or ""}
        elif k == "yt":
            c = {"on": bool(pub.get("yt_account") or "yt" in (pub.get("plats") or []))} | c | {"account": pub.get("yt_account") or "", "name": pub.get("yt_channel") or ""}
        modes = sorted({m for ms in PLATFORMS[k]["modes"].values() for m in ms}, key=list(MODES).index)
        mode = c.get("mode") if c.get("mode") in modes else ("native" if k in ("fb", "yt") and c.get("account") else "manual")
        out[k] = {"on": bool(c.get("on")), "mode": mode, "account": c.get("account") or "", "name": c.get("name") or "", "modes": modes, "label": PLATFORMS[k]["name"]}
    return out


def set_channel(pid: str, plat: str, d: dict) -> dict:
    """Bật / tắt, đổi cách đăng, gán tài khoản. Facebook và YouTube chỉ lưu on + mode ở đây (Trang / kênh gán ở hộp hẹn giờ)."""
    if plat not in PLATFORMS:
        raise ValueError("Không có nền tảng này")
    import post_session
    pub = dict(PRJ.load(pid).get("publish") or {})
    chs = dict(pub.get("channels") or {})
    c = dict(chs.get(plat) or {})
    if "on" in d:
        c["on"] = bool(d["on"])
    if "mode" in d:
        if d["mode"] not in channels(pid)[plat]["modes"]:
            raise ValueError("Nền tảng này không có cách đăng đó")
        c["mode"] = d["mode"]
    if plat not in ("fb", "yt"):
        for k in ("account", "name"):
            if k in d:
                c[k] = str(d[k] or "")[:120]
    chs[plat] = c
    pub["channels"] = chs
    post_session._save_pub(pid, pub)
    return channels(pid)


def fit(plat: str, item: dict) -> dict:
    """Món này đăng được lên nền tảng không: {"ok", "why", "warn"}. item: {kind: video|album, dur, w, h, n}."""
    P = PLATFORMS[plat]
    r = P.get(item["kind"])
    if not r:
        return {"ok": False, "why": f"{P['name']} không nhận {'album ảnh' if item['kind'] == 'album' else 'video'} ở đây", "warn": ""}
    warn = []
    if item["kind"] == "album":
        if plat == "pin" and not item.get("pins"):
            return {"ok": False, "why": "Chưa vẽ ghim 2:3 cho bài này", "warn": ""}
        if plat != "pin" and (item.get("n") or 0) > r["max_n"]:
            return {"ok": False, "why": f"{item['n']} ảnh, {P['name']} nhận tối đa {r['max_n']}", "warn": ""}
        return {"ok": True, "why": "", "warn": ""}
    s = item.get("dur") or 0
    if not s:
        return {"ok": False, "why": "Không đọc được thời lượng video", "warn": ""}
    if s < r["min_s"] or s > r["max_s"]:
        return {"ok": False, "why": f"Dài {round(s)} giây, {P['name']} nhận {r['min_s']}–{r['max_s']} giây", "warn": ""}
    if r["soft_s"] and s > r["soft_s"]:
        warn.append(r["soft"])
    if plat in ("ig", "tt") and item.get("w") and item["w"] > item["h"]:
        warn.append("video ngang: sẽ có dải trống trên dưới, nên cắt bản dọc")
    return {"ok": True, "why": "", "warn": " · ".join(warn)}


HASH = re.compile(r"#[^\s#]+")


def limit_tags(text: str, n: int) -> str:
    """Giữ n hashtag đầu tiên trong chữ, bỏ phần dư."""
    i = 0

    def f(m):
        nonlocal i
        i += 1
        return m.group(0) if i <= n else ""
    out = HASH.sub(f, text)
    return re.sub(r"[ \t]+\n", "\n", re.sub(r"[ \t]{2,}", " ", out)).strip()


def check(plat: str, text: str) -> list[str]:
    """Nhắc về caption trước khi đăng (không chặn)."""
    out = []
    if not text.strip():
        out.append("Chưa có chữ")
    if len(text.encode("utf-16-le")) // 2 > PLATFORMS[plat]["caption"]:
        out.append(f"Dài quá {PLATFORMS[plat]['caption']} ký tự")
    nt = len(HASH.findall(text))
    if plat in DIST and nt > PLATFORMS[plat]["tags"]:
        out.append(f"{nt} hashtag, nên để tối đa {PLATFORMS[plat]['tags']}")
    for k, rx in FOREIGN.items():
        m = re.search(rx, text, re.I) if k != plat and not (plat == "fb" and k == "yt") else None
        if m:
            out.append(f"Có chữ “{m.group(0)}” của nền tảng khác")
    if plat in ("ig", "tt") and re.search(r"https?://|discord\.gg/", text):
        out.append("Link trong caption không bấm được ở đây")
    return out
