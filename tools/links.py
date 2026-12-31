"""Link UTM + rút gọn (27/11/2026). Trang /app/links. Dữ liệu: data/links.json.

Quy ước UTM (theo cách GA4 xếp kênh mặc định, Default Channel Group):
- Chữ thường, gạch nối, không dấu, không khoảng trắng. Tiếng Việt tự bỏ dấu ("Ra mắt tháng 12" → "ra-mat-thang-12").
- utm_source  = nền tảng: facebook, instagram, tiktok, youtube, linkedin, threads, x, discord, zalo, newsletter, qr.
- utm_medium  = loại kênh: social (organic) · paid_social (quảng cáo, GA4 bắt ^paid) · email · referral · offline.
- utm_campaign = chương trình: ra-mat, live-thu-nam… (đặt 1 lần, dùng lại, không đổi tên giữa chừng).
- utm_content = vị trí + bài: {vị trí}-{bài} (bio-…, caption-…, comment-…, story-…, qr-…) để tách click cùng 1 bài.
- utm_term    = chỉ cho quảng cáo (từ khoá / tệp người).
- Không gắn UTM cho link nội bộ trong chính website (làm GA4 đếm lại phiên).
Rút gọn: Bitly qua Composio. Gói miễn phí ~5 link/tháng → TỰ rút gọn chỉ ở vị trí
người xem thấy cả đường link (caption, bình luận, mô tả video, QR, tin nhắn); bio / bài ghim / Discord giữ link thật.
Đo bằng: link dài có UTM → GA4 (website) · lời mời Discord riêng cho từng kênh → Discord đếm số người VÀO theo lời mời.
"""
from __future__ import annotations

import json
import re
import subprocess
import time
import unicodedata
import urllib.parse
from pathlib import Path

import hoso
import project as PRJ

ROOT = Path(__file__).resolve().parent.parent
F = ROOT / "data" / "links.json"
UTM = ("utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id")


def slug(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "").replace("đ", "d").replace("Đ", "D"))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    return re.sub(r"-{2,}", "-", re.sub(r"[^a-z0-9_]+", "-", s)).strip("-")[:80]


def _load() -> dict:
    return json.loads(F.read_text()) if F.exists() else {"links": []}


def _save(d: dict) -> None:
    F.parent.mkdir(parents=True, exist_ok=True)
    if F.exists():
        F.with_suffix(".prev.json").write_text(F.read_text())
    F.write_text(json.dumps(d, ensure_ascii=False, indent=1))


def is_discord(u: str) -> bool:
    return bool(re.match(r"^(https?://)?(www\.)?(discord\.gg/|discord\.com/invite/)", u.strip(), re.I))


def build(dest: str, utm: dict) -> str:
    """Ghép UTM vào link đích: giữ tham số sẵn có (trừ utm_* cũ), giữ #fragment."""
    p = urllib.parse.urlsplit(dest.strip())
    if is_discord(dest):   # Discord bỏ UTM khi mở lời mời: giữ link sạch, đo bằng lời mời riêng từng kênh
        if p.scheme not in ("http", "https"):
            raise ValueError("Link đích phải bắt đầu bằng http:// hoặc https://")
        return dest.strip()
    if p.scheme not in ("http", "https") or not p.netloc:
        raise ValueError("Link đích phải bắt đầu bằng http:// hoặc https://")
    q = [(k, v) for k, v in urllib.parse.parse_qsl(p.query, keep_blank_values=True) if not k.startswith("utm_")]
    q += [(k, slug(utm[k]) if k != "utm_id" else str(utm[k]).strip()) for k in UTM if str(utm.get(k) or "").strip()]
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, urllib.parse.urlencode(q), p.fragment))


def listing() -> dict:
    d = _load()
    d["links"].sort(key=lambda x: -x.get("t", 0))
    d["dests"] = [[m["link"], m["ten"]] for m in map(hoso.moi, PRJ.ids()) if m["link"].startswith("http")]   # link mời của từng dự án
    d["quota"] = {"used": used_this_month(d), "max": QUOTA}
    return d


def create(body: dict) -> dict:
    utm = {k: body.get(k) for k in UTM}
    for k in ("utm_source", "utm_medium", "utm_campaign"):
        if not slug(utm.get(k)):
            return {"error": f"Thiếu {k}"}
    try:
        long = build(str(body.get("dest") or ""), utm)
    except ValueError as e:
        return {"error": str(e)}
    d = _load()
    same = next((x for x in d["links"] if x["long"] == long), None)
    if same:   # cùng link + cùng UTM: dùng lại, không tạo trùng
        return {"ok": True, "link": same, "dup": True}
    it = {"id": "l" + hex(int(time.time() * 1000))[2:], "t": int(time.time()), "dest": body["dest"].strip(), "long": long,
          **{k: (slug(utm[k]) if k != "utm_id" else str(utm[k]).strip()) for k in UTM if str(utm.get(k) or "").strip()},
          "label": str(body.get("label") or "")[:120]}
    d["links"].append(it)
    _save(d)
    if body.get("auto", True) and is_auto(it):
        r = shorten(it["id"])
        return {"ok": True, "link": r.get("link", it), "short_error": r.get("error")}
    return {"ok": True, "link": it}


def is_auto(it: dict) -> bool:
    """Tự rút gọn khi link hiện nguyên văn cho người xem; bio / ghim / Discord (đã ngắn) thì không."""
    return not is_discord(it["long"]) and str(it.get("utm_content", "")).split("-")[0] in AUTO_PLACES


def update(body: dict) -> dict:
    d = _load()
    if isinstance(body.get("invites"), dict):   # lời mời Discord riêng từng nguồn: {"facebook": "https://discord.gg/…"}
        d["invites"] = {slug(k): str(v).strip()[:200] for k, v in body["invites"].items() if str(v).strip() and is_discord(str(v))}
        _save(d)
        return {"ok": True}
    it = next((x for x in d["links"] if x["id"] == body.get("id")), None)
    if not it:
        return {"error": "Không thấy link"}
    if body.get("delete"):
        d["links"] = [x for x in d["links"] if x is not it]
    else:
        for k in ("label",):
            if k in body:
                it[k] = str(body[k] or "")[:300]
    _save(d)
    return {"ok": True}


AUTO_PLACES = ("caption", "comment", "desc", "qr", "dm", "story")   # vị trí tự rút gọn
QUOTA = 5   # Bitly Free: link mới / tháng (ghi theo trang giá 2026, kiểm lại nếu Bitly đổi)


def _composio(slug_: str, data: dict) -> dict:
    r = subprocess.run(["composio", "execute", slug_, "-d", json.dumps(data, ensure_ascii=False)], capture_output=True, text=True, timeout=90)
    m = re.search(r"\{.*\}", r.stdout or "", re.S)
    d = json.loads(m.group(0)) if m else {}
    if not d.get("successful"):
        err = str(d.get("error") or (d.get("data") or {}).get("message") or r.stderr or "Bitly không trả lời")
        if "No active connection" in err:
            err = "Chưa kết nối Bitly. Chạy trong Terminal: composio link bitly"
        raise RuntimeError(err[:300])
    return d.get("data") or {}


def used_this_month(d: dict) -> int:
    m = time.strftime("%Y-%m")
    return sum(1 for x in d["links"] if x.get("short") and time.strftime("%Y-%m", time.localtime(x.get("short_t", 0))) == m)


def shorten(lid: str) -> dict:
    d = _load()
    it = next((x for x in d["links"] if x["id"] == lid), None)
    if not it:
        return {"error": "Không thấy link"}
    if it.get("short"):
        return {"ok": True, "link": it}
    if used_this_month(d) >= QUOTA:
        return {"error": f"Đã dùng hết {QUOTA} link Bitly miễn phí tháng này", "link": it}
    try:
        if not d.get("bitly_group"):
            ctx = _composio("BITLY_GET_ACCOUNT_CONTEXT", {})
            g = re.search(r'"(?:default_group_guid|group_guid|guid)"\s*:\s*"([^"]+)"', json.dumps(ctx))
            if not g:
                raise RuntimeError("Không lấy được nhóm Bitly")
            d["bitly_group"] = g.group(1)
        r = _composio("BITLY_SHORTEN_LINK", {"long_url": it["long"], "group_guid": d["bitly_group"]})
        short = r.get("link") or re.search(r'"link"\s*:\s*"([^"]+)"', json.dumps(r)).group(1)
    except Exception as e:  # noqa: BLE001
        _save(d)
        return {"error": str(e)[:300], "link": it}
    it.update({"short": short, "short_t": int(time.time())})
    _save(d)
    return {"ok": True, "link": it}
