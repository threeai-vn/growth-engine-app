#!/usr/bin/env python3
"""Compare YouTube videos at the same age. Read-only.
  youtube_review.py fetch --out data.json [--account alias] [--videos 12]
  youtube_review.py report data.json --video=ID [--ctr=ID=6.4,ID2=5.1]"""
import argparse, json, re, shutil, statistics as st, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from datetime import date, datetime, timedelta, timezone

def call(tool, body, account):
    cmd = ["composio", "execute", tool] + (["--account", account] if account else []) + ["-d", json.dumps(body)]
    try: r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    except FileNotFoundError: sys.exit("composio is not installed. Enter the numbers by hand (see SKILL.md).")
    try: d = json.loads(r.stdout[r.stdout.index("{"):])
    except ValueError: raise RuntimeError((r.stderr or r.stdout)[:300])
    if not d.get("successful"): raise RuntimeError(str(d.get("error"))[:300])
    if d.get("storedInFile") or "outputFilePath" in d: d = json.load(open(d["outputFilePath"])); d = d if "data" in d else {"data": d}
    return d["data"]

def query(account, start, end, metrics, dims="", filters="", **kw):
    b = {"ids": "channel==MINE", "startDate": str(start), "endDate": str(end), "metrics": metrics, **kw}
    if dims: b["dimensions"] = dims
    if filters: b["filters"] = filters
    return call("YOUTUBE_QUERY_ANALYTICS", b, account).get("rows") or []

def secs(iso):
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or ""); d, h, mi, s = (int(x or 0) for x in m.groups()) if m else (0,) * 4
    return d * 86400 + h * 3600 + mi * 60 + s

def items(d):
    if isinstance(d, dict):
        if isinstance(d.get("items"), list): return d["items"]
        for v in d.values():
            if (r := items(v)): return r
    return []

def public(i):
    r = subprocess.run(["yt-dlp", "-q", "--no-warnings", "--skip-download", "--ignore-no-formats-error", "--extractor-args", "youtube:player_client=web;player_skip=js,configs", "--print", "%(.{title,duration,upload_date,live_status,availability})j", "--", "https://www.youtube.com/watch?v=" + i], capture_output=True, text=True, timeout=60)
    try: d = json.loads(r.stdout); u = d["upload_date"]; n = int(d["duration"])
    except (ValueError, KeyError, TypeError): return None  # private or removed
    return {"id": i, "status": {"privacyStatus": d.get("availability") or "public"}, "snippet": {"title": d["title"], "publishedAt": f"{u[:4]}-{u[4:6]}-{u[6:]}T00:00:00Z"}, "contentDetails": {"duration": f"PT{n}S"},
            "liveStreamingDetails": d.get("live_status") in ("was_live", "is_live", "post_live", "is_upcoming")}

def fetch(a):
    today = date.today()
    # most-watched in the last 120 days, then keep the newest: the API has no "latest videos" report
    ids = [r[0] for r in query(a.account, today - timedelta(120), today, "views", "video", "creatorContentType==videoOnDemand", sort="-views", maxResults=50)]
    det = []
    try:
        for i in range(0, len(ids), 50): det += items(call("YOUTUBE_GET_VIDEO_DETAILS_BATCH", {"id": ids[i:i + 50], "parts": ["status", "snippet", "contentDetails", "liveStreamingDetails"]}, a.account))
    except RuntimeError as e:  # shared API quota runs out often: read public pages instead
        if not shutil.which("yt-dlp"): raise RuntimeError(f"{e}\nInstall yt-dlp to read video titles without the API, or try again tomorrow.")
        print("API quota is used up, reading public video pages")
        cf = Path(a.out + ".videos.json"); known = json.loads(cf.read_text()) if cf.exists() else {}
        with ThreadPoolExecutor(4) as ex:
            for i, x in zip(new := [i for i in ids if i not in known], ex.map(public, new)): known[i] = x
        cf.write_text(json.dumps(known, ensure_ascii=False)); det = [known[i] for i in ids if known[i]]
    vs = []
    for v in det:
        n = secs(v.get("contentDetails", {}).get("duration"))
        if n <= 180 or v.get("liveStreamingDetails") or v.get("status", {}).get("privacyStatus") != "public": continue
        p = datetime.fromisoformat(v["snippet"]["publishedAt"].replace("Z", "+00:00")).date()
        vs.append({"id": v["id"], "title": v["snippet"]["title"], "published": str(p), "seconds": n, "age_days": (today - p).days})
    vs = [v for v in sorted(vs, key=lambda v: v["published"], reverse=True) if v["age_days"] >= 2][:a.videos]
    def one(v):
        p = date.fromisoformat(v["published"]); v["window"] = {}
        for k in (2, 7, 28):
            if v["age_days"] < k: continue
            r = query(a.account, p, p + timedelta(k - 1), "views,subscribersGained,averageViewDuration", filters="video==" + v["id"])
            if r: v["window"][k] = dict(zip(("views", "subs", "avg"), r[0]))
        src = query(a.account, p, today, "views", "insightTrafficSourceType", "video==" + v["id"], sort="-views")
        n = sum(r[1] for r in src) or 1; v["sources"] = {r[0]: round(r[1] / n, 2) for r in src[:4]}
        v["ads"] = round(sum(r[1] for r in src if r[0] == "ADVERTISING") / n, 2)
        c = query(a.account, p, today, "audienceWatchRatio", "elapsedVideoTimeRatio", "video==" + v["id"])
        v["curve"] = [[round(x * v["seconds"]), round(y, 3)] for x, y in c]
        for t in (30, 180):
            v[f"at{t}"] = min(v["curve"], key=lambda c: abs(c[0] - t))[1] if v["curve"] and v["seconds"] > t * 1.2 else None
        return v
    with ThreadPoolExecutor(5) as ex: vs = list(ex.map(one, vs))
    json.dump(vs, open(a.out, "w"), ensure_ascii=False, indent=1)
    print(f"{len(vs)} long videos → {a.out}")
    for v in vs: print(v["id"], v["published"], f"{v['age_days']}d", v["title"][:70])

def report(a):
    vs = json.load(open(a.data)); ctr = dict(x.split("=") for x in a.ctr.split(",")) if a.ctr else {}
    me = next((v for v in vs if v["id"] == a.video), None) or sys.exit("Video not in the data. Run fetch, or check the ID.")
    ks = [int(k) for k in me.get("window", {})]; k = max(ks) if ks else None
    def row(v):
        w = v.get("window", {}).get(str(k), v if k is None else {}); n = w.get("views"); s = w.get("subs")
        return {"views": n, "subs per 1,000": s / n * 1000 if n and s is not None else None, "still here 0:30": v.get("at30"),
                "still here 3:00": v.get("at180"), "clicks %": float(ctr.get(v["id"], v.get("ctr") or 0)) or None}
    M, O = row(me), [row(v) for v in vs if v is not me and (k is None or str(k) in v.get("window", {}))]
    print(f"{me['title']}\nFirst {k} days, against {len(O)} other videos over the same number of days" if k else me["title"])
    if me.get("sources"): print("  From: " + ", ".join(f"{k.lower()} {x:.0%}" for k, x in me["sources"].items()))
    if me.get("ads", 0) >= .1: print(f"? {me['ads']:.0%} of views came from ads: do not read views or retention as organic interest")
    ratio = {}
    for f, x in M.items():
        o = [r[f] for r in O if r[f] is not None]; mid = st.median(o) if o else None
        fmt = (lambda y: "–" if y is None else f"{y:.0%}") if "here" in f else (lambda y: "–" if y is None else f"{y:,.1f}" if "sub" in f or "%" in f else f"{y:,.0f}")
        if x is not None and mid: ratio[f] = x / mid
        print(f"  {f:16} {fmt(x):>8}   middle {fmt(mid):>8}   " + (f"{ratio[f]:.2f}x  (n {len(o)})" if f in ratio else "not known"))
    if len(O) < 5: print("? Fewer than 5 videos to compare: a hint only")
    n = M["views"] or 0
    if n < 100: print("? Under 100 views: too early to judge"); return
    if n < 2000: ratio.pop("subs per 1,000", None); print("? Under 2,000 views: subscriber rate is noise, left out")
    if M["clicks %"] is None: print("? Clicks unknown: ask for click-through rate before blaming the topic")
    parts = {f: r for f, r in ratio.items() if f != "views"}
    if parts:
        f, r = min(parts.items(), key=lambda x: x[1])
        print(f"Weakest link: {f} ({r:.2f}x)" if r < .85 else "No weak link in what we can see" + ("; reach is the limit" if ratio.get("views", 1) < .85 else ""))
    c = [x for x in me.get("curve") or [] if x[0] >= 30]
    if len(c) > 5:
        d, t = max((c[i][1] - c[i + 2][1], c[i][0]) for i in range(len(c) - 2)); u = c[min(len(c) - 1, [x[0] for x in c].index(t) + 2)][0]
        print(f"Steepest drop after 0:30: from {t // 60}:{t % 60:02d} to {u // 60}:{u % 60:02d}, {d:.0%} of starters")

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); s = p.add_subparsers(dest="cmd", required=True)
    f = s.add_parser("fetch"); f.add_argument("--out", required=True); f.add_argument("--account", default=""); f.add_argument("--videos", type=int, default=12); f.set_defaults(fn=fetch)
    r = s.add_parser("report"); r.add_argument("data"); r.add_argument("--video", required=True); r.add_argument("--ctr", default=""); r.set_defaults(fn=report)
    a = p.parse_args()
    try: a.fn(a)
    except RuntimeError as e: sys.exit(f"YouTube data could not be read: {e}")
