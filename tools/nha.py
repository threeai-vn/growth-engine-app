"""Tổng quan trên Trang chủ (21/12/2026): mỗi dự án 1 dòng số, chỉ đọc file máy đã kéo sẵn, không gọi mạng.

GET /api/nha → {"du_an": {mã: {"xem", "truoc", "ngay", "fb", "fb7", "fb7t", "yt"}}}
  xem / truoc = lượt xem Trang Facebook 7 ngày gần nhất / 7 ngày trước đó · ngay = ngày cuối có số · fb / fb7 = người theo dõi, tăng trong 7 ngày · fb7t = tăng trong 7 ngày trước đó · yt = người đăng ký YouTube
Trang không có số thì để null, giao diện hiện dấu gạch chứ không hiện 0.
"""
from __future__ import annotations

import json
from pathlib import Path

import project as PRJ

DATA = Path(__file__).resolve().parent.parent / "data"


def _fb(pid: str) -> dict:
    out = {"xem": None, "truoc": None, "ngay": None, "fb": None, "fb7": None, "fb7t": None}
    try:
        ch = json.loads((DATA / "mine" / f"{pid}.json").read_text()).get("channels") or {}
    except (OSError, ValueError):
        return out
    c = next((x for k, x in ch.items() if k.startswith("fbp_")), None)   # chỉ Trang của mình có Insights, bỏ kênh tham khảo
    if not c:
        return out
    d = c.get("daily") or {}
    L = sorted(d)
    s = lambda ds, k: sum((d[x] or {}).get(k) or 0 for x in ds)
    net = lambda ds: s(ds, "page_daily_follows_unique") - s(ds, "page_daily_unfollows_unique")
    out["fb"] = c.get("followers")
    if L:
        out |= {"ngay": L[-1], "xem": s(L[-7:], "page_media_view"), "truoc": s(L[-14:-7], "page_media_view"),
                "fb7": net(L[-7:]), "fb7t": net(L[-14:-7])}
    return out


def state() -> dict:
    R = {p: {**_fb(p), "yt": None} for p in PRJ.ids()}
    return {"du_an": R}


if __name__ == "__main__":
    for p, x in state()["du_an"].items():
        print(p, x)
