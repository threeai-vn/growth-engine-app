"""Kế hoạch nội dung (chế độ 2: đề xuất theo định hướng → dựng nhanh, không cần reel đối thủ). Dùng chung mọi dự án.

Dữ liệu: projects/<pid>/gtm.md (định hướng: định vị, khách hàng, phễu, tuyến nội dung) và projects/<pid>/plan.json:
  {"keywords": [...], "tuyen": [{"id","ten","muc_tieu","pheu","keywords"}],
   "items": [{"id","tuyen","pheu","cau_hoi","hook","kieu_hook","cau_truc","chu_de","keywords","mang_ve","dan_y","dur","status","key"}]}
kieu_hook / cau_truc / chu_de / keywords dùng ĐÚNG tên và cách ghi của Pattern Viral (story.json của reel đối thủ),
nên bài tự lên plan và bài clone nằm chung một bảng thống kê.

Luồng: generate() LLM viết tuyến + N dòng plan (nhẹ) → expand() LLM mở 1 dòng thành ý tưởng đầy đủ (đúng khuôn prompts/ideas.md)
→ studio.remix() dựng film.html + soát hình → render. Mỗi bài plan là 1 "reel" có key plan_<pid>_<id> trong data/clone/.
"""
from __future__ import annotations

import json
from pathlib import Path
import re
import time

import llm as LLM
import posts
import project as PRJ
import radar
import studio

STAGES = {"biet": "Biết (chưa biết mình cần)", "hieu": "Hiểu (hiểu đúng khái niệm)", "tin": "Tin (thấy làm được việc thật)", "thu": "Thử (sẵn sàng dùng thử)"}
class _JobStore:
    """Tiến độ "lên plan" của từng dự án, ghi ra đĩa (data/plan_jobs/<pid>.json) vì việc này chạy trong hàng chờ, ở tiến trình khác máy chủ:
    khởi động lại máy chủ không mất. KHÔNG để trong data/.queue (mọi .json ở đó bị đọc như 1 việc)."""
    D = Path(__file__).resolve().parent.parent / "data" / "plan_jobs"

    def get(self, pid: str, default=None):
        try:
            v = json.loads((self.D / f"{pid}.json").read_text())
        except Exception:
            return default
        if v.get("running") and time.time() - (v.get("t") or 0) > 1800:   # quá 30 phút mà chưa xong: coi như đã dừng giữa chừng
            v.update(running=False, ok=False, msg="Lên plan bị dừng giữa chừng, bấm lại")
        return v

    def __setitem__(self, pid: str, v: dict) -> None:
        self.D.mkdir(parents=True, exist_ok=True)
        (self.D / f"{pid}.json").write_text(json.dumps(v, ensure_ascii=False))


JOB = _JobStore()


def _dir(pid: str):
    return PRJ.load(pid)["dir"]


def formats(pid: str) -> list[dict]:
    """ĐỊNH DẠNG BÀI (cấu trúc kể, nhịp cảnh) dự án dùng được: khai ở project.json → formats; dự án mượn concept thì dùng luôn định dạng của dự án gốc.
    Định dạng là lớp CẤU TRÚC, tách khỏi lớp NHẬN DIỆN (màu, phông, nhân vật) của dự án."""
    cfg = PRJ.load(pid)
    out = []
    for src in [pid] + ([cfg["concept_from"]] if cfg.get("concept_from") in PRJ.ids() else []):
        c = PRJ.load(src)
        for f in c.get("formats") or []:
            if f.get("id") and not any(x["id"] == f["id"] for x in out):
                sk = c["dir"] / f["skill"] if f.get("skill") else None
                out.append({"id": f["id"], "name": f.get("name") or f["id"], "skill": str(sk) if sk and sk.exists() else "", "from": "" if src == pid else c.get("name") or src})
    return out


def brand(pid: str) -> dict:
    """Lớp nhận diện của dự án, tóm tắt cho trang Kế hoạch: bộ nhận diện đã rút + bộ vẽ + màu đang lấy theo cái nào."""
    cfg = PRJ.load(pid)
    lib = (cfg.get("film") or {}).get("lib") or "lib.js"
    f = cfg["dir"] / "brand" / "identity.json"
    try:
        I = json.loads(f.read_text())
    except Exception:
        I = None
    own = lib != "lib.js"
    return {"lib": lib, "own_lib": own, "concept_from": cfg.get("concept_from") or "", "mode": cfg.get("brand_mode") or ("lib" if own else "identity"),
            "identity": {"name": I.get("name"), "tagline": I.get("tagline"), "palette": [x for x in I.get("palette") or [] if x.get("measured")],
                         "fonts": [x.get("name") for x in I.get("fonts") or [] if x.get("name")]} if I else None}


def set_brand_mode(pid: str, mode: str) -> None:
    if mode not in ("lib", "identity"):
        raise ValueError("mode phải là lib hoặc identity")
    f = PRJ.PROJECTS / pid / "project.json"
    cfg = json.loads(f.read_text()); cfg["brand_mode"] = mode
    f.write_text(json.dumps(cfg, ensure_ascii=False, indent=2))


def series(pid: str) -> list[dict]:
    """CHUYÊN MỤC bài viết của dự án (projects/<pid>/series.json): khuôn vui dùng lại, mỗi bài viết thuộc một chuyên mục."""
    try:
        return json.loads((_dir(pid) / "series.json").read_text()).get("series") or []
    except Exception:
        return []


def _post_rows(pid: str) -> list[dict]:
    """Bài viết (data/posts/<pid>/*/post.json) gọn cho trang Kế hoạch. "plan" = mã bài trong plan mà nó thuộc về, "series" = chuyên mục."""
    out = []
    for q in posts.listing(pid)["posts"] if (posts.POSTS / pid).is_dir() else []:
        if q.get("status") == "mẫu":
            continue
        out.append({"id": q["id"], "title": posts.post_title(q) or q["id"], "image": q["image"], "n": len(q["images"]), "plan": q.get("plan"), "series": q.get("series") or "", "status": q.get("status") or "", "pins": len(q.get("pins") or []), "error": q.get("error") or "",
                    "stage": "posted" if q.get("posted") or q.get("fb_sched_at") or q.get("manual_at") else "ok" if q.get("approved_at") else "rev" if q["images"] else "todo"})
    return out


def load(pid: str) -> dict:
    f = _dir(pid) / "plan.json"
    try:
        p = json.loads(f.read_text())
    except Exception:
        p = {}
    p.setdefault("keywords", []); p.setdefault("tuyen", []); p.setdefault("items", [])
    g = _dir(pid) / "gtm.md"
    p["direction"] = g.read_text() if g.exists() else ""
    for it in p["items"]:
        if it.get("loai") != "post":
            it["topic_check"] = topic_check(it)
    for it in p["items"]:  # trạng thái thật lấy từ thư mục reel
        if not it.get("key"):   # bài đã dựng mà plan.json mất liên kết (ghi đè lúc nhiều việc chạy cùng lúc): nối lại nếu thư mục reel đúng là của câu hỏi này
            k0 = key_of(pid, it["id"]); md = studio.CLONE / k0 / "content.md"
            if md.exists() and (it.get("cau_hoi") or "\0") in md.read_text(errors="ignore"):
                it["key"] = k0; it["relinked"] = True
        k = it.get("key")
        if k and (studio.CLONE / k).exists():
            st = studio.state(k)
            it["state"] = {"step": st.get("step"), "msg": st.get("msg"), "pct": st.get("pct"), "cloned": st.get("cloned"),
                           "rendered": st.get("rendered"), "used": bool(st.get("used"))}
            sc = script_of(k)
            from_voice = False
            if sc and not any("loi" in c for c in sc.get("canh") or [] if isinstance(c, dict)):
                from_voice = _fill_from_voice(sc, studio.CLONE / k / "voice.json")   # bài dựng trước 26/11: lời thật nằm ở voice.json
            if sc:
                sig = script_sig(sc)
                it["script"] = {"ten": sc.get("ten"), "cau_chot": sc.get("cau_chot"), "mang_ve": sc.get("mang_ve"), "dur": sc.get("dur"),
                                "canh": [{x: str(c.get(x) or "") for x in ("t", "nhip", "cum", "chu", "loi", "hinh")} for c in sc.get("canh") or [] if isinstance(c, dict)],
                                "sig": sig, "ok": it.get("script_ok") == sig, "check": script_check(sc),
                                "t": int((studio.CLONE / k / "ideas.json").stat().st_mtime), "from_voice": from_voice}
    # TÀI SẢN: 1 bài trong plan = 1 chủ đề; chủ đề có thể có reel, bài viết, hoặc cả hai (24/11/2026)
    rows = _post_rows(pid)
    by: dict = {}
    for r in rows:
        by.setdefault(str(r["plan"]), []).append(r)
    for it in p["items"]:
        it["posts"] = by.get(str(it["id"]), [])
        if it.get("loai") == "post" and it["posts"]:
            st = {r["stage"] for r in it["posts"]}
            it["state"] = {"cloned": True, "rendered": st != {"todo"}, "used": "posted" in st}
    reel = [i for i in p["items"] if i.get("loai") != "post"]
    has_reel = [i for i in reel if (i.get("state") or {}).get("rendered")]
    ids = {str(i["id"]) for i in p["items"]}
    p["series"] = series(pid)
    p["can_write"] = posts.can_write(pid)
    p["assets"] = {"reel": len(has_reel), "post": sum(r["stage"] != "todo" for r in rows), "pin": sum(r["pins"] for r in rows), "both": sum(any(r["stage"] != "todo" for r in i["posts"]) for i in has_reel), "reel_only": [i["id"] for i in has_reel if not any(r["stage"] != "todo" for r in i["posts"])],
                   "idea": sum(1 for i in p["items"] if i.get("loai") == "post" and not any(r["stage"] != "todo" for r in i["posts"])), "loose": sum(str(r["plan"]) not in ids for r in rows),
                   "by_series": {s["id"]: {"post": sum(r["series"] == s["id"] and r["stage"] != "todo" for r in rows),
                                           "idea": sum(1 for i in p["items"] if i.get("series") == s["id"] and i.get("loai") == "post" and not any(r["stage"] != "todo" for r in i["posts"]))} for s in p["series"]}}
    p["job"] = JOB.get(pid) or {}
    c = _fcfg(pid)
    p["stages"] = MODELS[c["model"]]["stages"]
    p["funnel"] = c["target"]
    p["cvr"] = c["cvr"]
    p["product"] = c["product"]
    p["funnel_model"] = {"id": c["model"], "name": MODELS[c["model"]]["name"], "all": {k: v["name"] for k, v in MODELS.items()}}
    p["formats"] = formats(pid); p["brand"] = brand(pid)
    return p


# Khung phễu theo dự án (mã tầng giữ biet/hieu/tin/thu cho mọi dự án; chỉ đổi tên + nghĩa).
# AIDA (Lewis ~1898) hoặc Biết–Hiểu–Tin–Thử (gần DAGMAR 1961), chọn theo dự án.
MODELS = {
    "bhtt": {"name": "Biết · Hiểu · Tin · Thử", "stages": STAGES},
    "aida": {"name": "AIDA", "stages": {
        "biet": "Chú ý (Attention: dừng lướt vì thấy đúng chuyện của mình, hiện tượng lạ, nỗi đau)",
        "hieu": "Quan tâm (Interest: muốn hiểu thêm, giải nghĩa khái niệm, cách nó chạy)",
        "tin": "Mong muốn (Desire: thấy kết quả thật, ví dụ làm việc thật, muốn có được như vậy)",
        "thu": "Hành động (Action: biết bước tiếp theo, làm thử, dùng thử)"}},
}
# tỉ lệ mục tiêu theo tầng phễu (%), mỗi dự án đặt riêng ở funnel.json; mặc định cho kênh mới: kéo người lạ trước
FUNNEL_DEFAULT = {"biet": 40, "hieu": 30, "tin": 20, "thu": 10}
# Ngược phễu theo tỉ lệ chuyển đổi TỐI THIỂU (%), tra 21/11/2026:
#  visit_trial 8.5 = khách ghé trang → đăng ký dùng thử không cần thẻ, kênh tự nhiên (First Page Sage, 86 SaaS, 2022–2025)
#  trial_paid 8.9 = dùng thử không cần thẻ → trả tiền, mức thấp của ChartMogul (200 sản phẩm); First Page Sage ghi 18.2
#  view_visit 0.5 = lượt xem reel → ghé trang: KHÔNG có số chuẩn ngành, là giả định, phải tự đo
#  engage 2.2 = tỉ lệ tương tác video trên reach (Emplifi 2025) — chỉ tiêu tầng Chú ý
#  Đăng ký là trả tiền luôn (không dùng thử):
#  visit_checkout 4 + checkout_paid 30 → ghé → trả ≈ 1,2% = First Page Sage, dùng thử bắt nhập thẻ: 2,5% ghé → thử × 48,8% thử → trả
#  checkout_paid 30 = Baymard: ~70% người vào trang thanh toán bỏ ngang (số TMĐT, mượn tạm)
CVR_DEFAULT = {"engage": 2.2, "view_visit": 0.5, "visit_trial": 8.5, "trial_paid": 8.9, "visit_checkout": 4.0, "checkout_paid": 30.0, "goal": 10}
PRODUCT_DEFAULT = {"name": "", "price": 0, "pay": "trial"}   # pay: "paid" = đăng ký là trả tiền luôn, "trial" = có dùng thử


def _fcfg(pid: str) -> dict:
    try:
        d = json.loads((_dir(pid) / "funnel.json").read_text())
    except Exception:
        d = {}
    if "target" not in d and any(k in d for k in STAGES):   # dạng cũ {biet: 40, ...}
        d = {"target": {k: d.get(k, 0) for k in STAGES}}
    cvr = dict(CVR_DEFAULT); cvr.update({k: float(v) for k, v in (d.get("cvr") or {}).items() if k in CVR_DEFAULT})
    pr = dict(PRODUCT_DEFAULT); pr.update({k: v for k, v in (d.get("product") or {}).items() if k in PRODUCT_DEFAULT})
    return {"model": d.get("model") if d.get("model") in MODELS else "bhtt", "target": {k: int((d.get("target") or FUNNEL_DEFAULT).get(k, 0)) for k in STAGES}, "cvr": cvr, "product": pr}


def stages(pid: str) -> dict:
    return MODELS[_fcfg(pid)["model"]]["stages"]


def funnel(pid: str) -> dict:
    return _fcfg(pid)["target"]


def set_funnel(pid: str, d: dict) -> None:
    c = _fcfg(pid)
    if any(k in d for k in STAGES):
        v = {k: max(0, min(100, int(float(d.get(k) or 0)))) for k in STAGES}
        if sum(v.values()) != 100:
            raise ValueError(f"Tổng tỉ lệ phải là 100% (đang {sum(v.values())}%)")
        c["target"] = v
    if isinstance(d.get("cvr"), dict):
        for k, v in d["cvr"].items():
            if k in CVR_DEFAULT:
                x = float(v)
                if not (0 < x <= (100000 if k == "goal" else 100)):
                    raise ValueError(f"Giá trị không hợp lệ: {k} = {v}")
                c["cvr"][k] = x
    if isinstance(d.get("product"), dict):
        x = d["product"]
        if "name" in x: c["product"]["name"] = str(x["name"]).strip()[:80]
        if "price" in x:
            v = int(float(x["price"] or 0))
            if v < 0: raise ValueError("Giá không được âm")
            c["product"]["price"] = v
        if "pay" in x:
            if x["pay"] not in ("paid", "trial"): raise ValueError("Kiểu đăng ký không hợp lệ")
            c["product"]["pay"] = x["pay"]
    if d.get("model"):
        if d["model"] not in MODELS:
            raise ValueError("Khung phễu không có: " + str(d["model"]))
        c["model"] = d["model"]
    (_dir(pid) / "funnel.json").write_text(json.dumps(c, ensure_ascii=False, indent=1))


def _save(pid: str, p: dict) -> None:
    out = {k: p[k] for k in ("keywords", "tuyen", "items")}
    for it in out["items"]:
        it.pop("state", None); it.pop("relinked", None); it.pop("posts", None); it.pop("running", None)
    (_dir(pid) / "plan.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))


def save_direction(pid: str, direction: str | None, keywords: list[str] | None) -> None:
    if direction is not None:
        (_dir(pid) / "gtm.md").write_text(direction.strip() + "\n")
    if keywords is not None:
        p = load(pid)
        p["keywords"] = [k.strip() for k in keywords if k.strip()][:60]
        _save(pid, p)


def _json(txt: str) -> dict:
    m = re.search(r"\{.*\}", txt, re.S)
    if not m:
        raise RuntimeError(f"Máy không trả JSON: {txt[:200]}")
    return json.loads(m.group(0))


def _pattern_note(pid: str) -> str:
    """Hook / khung kể đang thắng ở reel đối thủ của dự án (nếu đã quét) để plan dùng lại đúng tên gọi."""
    import server  # noqa: WPS433 (đã nạp sẵn khi chạy ./radar serve)
    try:
        pt = server.patterns(pid)
    except Exception:
        return "(chưa có dữ liệu)"
    if not pt.get("videos"):
        return "(dự án chưa quét đối thủ: tự chọn theo spec, đặt tên kiểu hook và khung kể ngắn gọn, nhất quán giữa các bài)"
    row = lambda rs: "; ".join(f"{r['kw']} ({r['n']} reel, TB {r['avg_views']} view)" for r in rs[:8])
    return f"Kiểu hook: {row(pt.get('hooks') or [])}\nKhung kể: {row(pt.get('structures') or [])}\nChủ đề: {row(pt.get('topics') or [])}"


def generate(pid: str, n: int = 12, focus: str = "", fmt: str = "") -> None:
    """LLM lên tuyến nội dung + n bài mới. Chạy nền; tiến độ ở JOB[pid]."""
    JOB[pid] = {"running": True, "msg": f"Máy đang lên {n} bài theo định hướng…", "t": int(time.time())}
    try:
        p = load(pid)
        have = "\n".join(f"- [{i.get('tuyen')}] {i.get('cau_hoi')}" for i in p["items"]) or "(chưa có bài nào)"
        tuyen = json.dumps(p["tuyen"], ensure_ascii=False) if p["tuyen"] else "(chưa có: hãy đề xuất 4–6 tuyến)"
        fm = formats(pid)
        if fm:   # định dạng bài: máy gắn mỗi bài một định dạng (hoặc tất cả theo định dạng anh chọn)
            one = next((x for x in fm if x["id"] == fmt), None)
            focus = (focus + " · " if focus else "") + "ĐỊNH DẠNG BÀI của dự án (cấu trúc kể dùng lại được): " + "; ".join(f"{x['id']} = {x['name']}" for x in fm) + ". " + \
                (f"Lần này MỌI bài dùng định dạng \"{one['id']}\"." if one else "Chọn cho mỗi bài định dạng hợp nhất, chia tương đối đều.") + " Mỗi bài trong JSON thêm khoá \"dinh_dang\" = mã định dạng."
        prompt = PRJ.prompt("plan", pid, direction=p["direction"] or "(chưa viết định hướng: dựa vào concept và spec của dự án)",
                            keywords=", ".join(p["keywords"]) or "(chưa có)", have=have, tuyen=tuyen, n=n,
                            focus=focus or "(không có: chia đều các tuyến và các tầng phễu)", patterns=_pattern_note(pid),
                            stages="; ".join(f"{k} = {v}" for k, v in stages(pid).items()))
        d = _dir(pid)
        r = LLM.ask(PRJ.llm_cli(pid), prompt, d, [d], timeout=600)
        js = _json(r.stdout or r.stderr)
        p = load(pid)   # đọc lại: trong lúc máy nghĩ (vài phút) anh có thể đã bấm dựng, không được ghi đè các key vừa gắn
        ids = {t["id"] for t in p["tuyen"]}
        for t in js.get("tuyen") or []:
            if t.get("id") and t["id"] not in ids:
                p["tuyen"].append({k: t.get(k) for k in ("id", "ten", "muc_tieu", "pheu", "keywords", "tru")}); ids.add(t["id"])
        nxt = max([int(i["id"]) for i in p["items"]] or [0]) + 1
        seen = {(i.get("cau_hoi") or "").strip().lower() for i in p["items"]}
        add = 0
        for it in js.get("items") or []:
            q = (it.get("cau_hoi") or "").strip()
            if not q or q.lower() in seen:
                continue
            p["items"].append({"id": nxt, "tuyen": it.get("tuyen"), "pheu": it.get("pheu") if it.get("pheu") in STAGES else "hieu", "cau_hoi": q,
                               "hook": it.get("hook", ""), "kieu_hook": it.get("kieu_hook", ""), "cau_truc": it.get("cau_truc", ""),
                               "chu_de": it.get("chu_de", ""), "keywords": it.get("keywords") or [], "mang_ve": it.get("mang_ve", ""), "dan_y": it.get("dan_y", ""),
                               "dur": it.get("dur") or 36, "status": "plan", "t": int(time.time()),
                               "dinh_dang": it.get("dinh_dang") if any(x["id"] == it.get("dinh_dang") for x in fm) else (fmt if any(x["id"] == fmt for x in fm) else "")})
            seen.add(q.lower()); nxt += 1; add += 1
        _save(pid, p)
        JOB[pid] = {"running": False, "msg": f"Đã thêm {add} bài vào plan", "ok": True, "t": int(time.time())}
    except Exception as e:
        JOB[pid] = {"running": False, "msg": f"Lỗi lên plan: {type(e).__name__}: {str(e)[:300]}", "ok": False, "t": int(time.time())}


def update_item(pid: str, iid: int, data: dict) -> None:
    p = load(pid)
    for it in p["items"]:
        if it["id"] == iid:
            for k in ("cau_hoi", "hook", "kieu_hook", "cau_truc", "chu_de", "mang_ve", "dan_y", "tuyen", "pheu", "dinh_dang"):
                if k in data:
                    it[k] = str(data[k]).strip()
            if "keywords" in data:
                it["keywords"] = [x.strip() for x in data["keywords"] if str(x).strip()]
    _save(pid, p)


def delete_item(pid: str, iid: int) -> None:
    p = load(pid)
    p["items"] = [i for i in p["items"] if i["id"] != iid or i.get("key")]  # bài đã dựng thì giữ (xoá reel ở trang video)
    _save(pid, p)


# ------------------------------------------------------------------ KỊCH BẢN (26/11/2026): xem + duyệt trước khi làm hình
SCRIPT_RULE = ("\n\nKỊCH BẢN SẼ ĐƯỢC ANH ĐỌC VÀ DUYỆT TRƯỚC KHI DỰNG HÌNH: mỗi cảnh trong \"canh\" BẮT BUỘC có thêm khoá \"loi\" = lời đọc nguyên văn "
               "của cảnh đó (câu nói trọn, đúng ngôn ngữ đọc của dự án; cảnh im lặng ghi \"\"). Bước dựng sẽ đọc đúng nguyên văn các câu này. "
               "Tiêu đề trên hình (\"chu\") lấy từ khoá của chính câu \"loi\" cùng cảnh. Cảnh chốt lại trước lời mời phải có \"loi\" nói lại câu chốt. "
               "Mỗi cảnh có thêm khoá \"nhip\" = một trong: HỎI, TÌNH HUỐNG, ĐỐI CHIẾU, CÂU CHỐT, VÍ DỤ, CHỐT LẠI, MỜI (đúng thứ tự, đủ cả 7; VÍ DỤ được 2–3 cảnh liền nhau). "
               "\"cau_chot\" = câu chốt 1 câu ≤ 15 chữ, trả lời đúng câu hỏi của bài.\n")
NHIP = ["HỎI", "TÌNH HUỐNG", "ĐỐI CHIẾU", "CÂU CHỐT", "VÍ DỤ", "CHỐT LẠI", "MỜI"]
_STOP = set("là và của cho thì mà có không được một các những này đó với để rồi nó bạn mình the a an to of and is in it you your".split())


def script_of(key: str) -> dict | None:
    f = studio.CLONE / key / "ideas.json"
    try:
        x = (json.loads(f.read_text()).get("ideas") or [None])[0]
        return x if isinstance(x, dict) and x.get("canh") else None
    except Exception:
        return None


def _fill_from_voice(sc: dict, vf) -> bool:
    """Gắn câu trong voice.json vào cảnh theo mốc giây (cảnh "t": "4–11"). Chỉ để XEM; không ghi lại ideas.json."""
    try:
        vs = json.loads(vf.read_text()).get("voice") or []
    except Exception:
        return False
    # 26/11/2026: KHÔNG ghép vào cảnh của kịch bản gốc nữa. Video thường đã sửa nhiều vòng sau kịch bản gốc (vd #104 đổi cả ví dụ),
    # ghép vào mốc cảnh cũ ra một bản không giống video lẫn kịch bản. Hiện đúng từng câu đã đọc, đúng giây trong video.
    if not vs:
        return False
    f = lambda x: f"{float(x):g}".replace(".", ",")
    sc["canh"] = [{"t": f"{f(v.get('start') or 0)}–{f(v.get('end') or 0)}", "chu": "", "loi": str(v.get("text") or "")} for v in vs]
    sc["cau_chot"] = ""   # câu chốt của kịch bản gốc có thể không còn đúng với video
    return True


def script_sig(sc: dict) -> str:
    import hashlib
    keep = {k: sc.get(k) for k in ("canh", "cau_chot", "mang_ve", "dur")}
    return hashlib.md5(json.dumps(keep, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:12]


def _words(t: str) -> list[str]:
    return [w for w in re.sub(r"[^\w\s]", " ", str(t or "").lower()).split() if w]


def script_check(sc: dict) -> list[dict]:
    """Cổng 1 · phần code (luật chung 4 thông tin, resources/luat-chung/4-thong-tin.md). Không gọi AI.
    muc: sai = phải sửa trước khi duyệt · xem = anh xem lại."""
    out, canh = [], [c for c in sc.get("canh") or [] if isinstance(c, dict)]
    if not canh:
        return [{"muc": "sai", "canh": None, "msg": "Kịch bản không có cảnh nào"}]
    if not any("loi" in c for c in canh):
        out.append({"muc": "sai", "canh": None, "msg": "Kịch bản chưa ghi lời đọc từng cảnh (khoá loi): bấm Viết lại để máy viết theo khuôn mới"})
    else:
        for i, c in enumerate(canh):
            if not str(c.get("loi") or "").strip():
                out.append({"muc": "sai" if i < len(canh) - 1 else "xem", "canh": i, "msg": f"Cảnh {i + 1} không có lời đọc"})
    for i, c in enumerate(canh):
        title = str(c.get("chu") or "").split("|")[0]
        tw, lw = [w for w in _words(title) if w not in _STOP], set(_words(c.get("loi")))
        if len(_words(title)) > 8:
            out.append({"muc": "xem", "canh": i, "msg": f"Cảnh {i + 1}: tiêu đề {len(_words(title))} chữ, dài quá 8 chữ"})
        if tw and lw and not any(w in lw for w in tw):
            out.append({"muc": "sai", "canh": i, "msg": f"Cảnh {i + 1}: tiêu đề \"{title.replace('*', '').strip()}\" không có từ nào trong lời đọc"})
    ns = [str(c.get("nhip") or "").strip().upper() for c in canh]
    if not any(ns):
        out.append({"muc": "sai", "canh": None, "msg": "Kịch bản chưa ghi nhịp từng cảnh (khung 7 nhịp như #104): bấm Viết lại"})
    else:
        seq = [n for i, n in enumerate(ns) if n and (i == 0 or n != ns[i - 1])]
        thieu = [n for n in NHIP if n not in ns]
        if thieu:
            out.append({"muc": "sai", "canh": None, "msg": "Thiếu nhịp: " + ", ".join(thieu)})
        if [n for n in seq if n in NHIP] != [n for n in NHIP if n in seq] or len(seq) != len(set(seq)):
            out.append({"muc": "sai", "canh": None, "msg": "Sai thứ tự nhịp: " + " → ".join(seq) + " (đúng: " + " → ".join(NHIP) + ")"})
        for i, n in enumerate(ns):
            if n and n not in NHIP:
                out.append({"muc": "xem", "canh": i, "msg": f"Cảnh {i + 1}: nhịp \"{n}\" không thuộc 7 nhịp"})
    cc = _words(sc.get("cau_chot"))
    if len(cc) > 15:
        out.append({"muc": "xem", "canh": None, "msg": f"Câu chốt {len(cc)} chữ, nên ≤ 15"})
    dur, said = float(sc.get("dur") or 0), sum(len(_words(c.get("loi"))) for c in canh)
    if dur and said / dur > 3.2:
        out.append({"muc": "xem", "canh": None, "msg": f"Lời dày: {said} chữ trong {dur:g} giây ({said / dur:.1f} chữ/giây, bài giảng nên ≤ 3)"})
    return out


def topic_check(it: dict) -> list[dict]:
    """Soát CHỦ ĐỀ trước khi viết kịch bản (26/11/2026, bài học #129: câu hỏi "vì sao" + mang về là checklist 3 bước = 2 ý)."""
    out, mv, q = [], str(it.get("mang_ve") or ""), str(it.get("cau_hoi") or "")
    if not mv.strip():
        out.append({"muc": "sai", "msg": "Chưa có câu chốt (mang về)"})
    elif len(_words(mv)) > 15:
        out.append({"muc": "xem", "msg": f"Câu chốt {len(_words(mv))} chữ, nên ≤ 15"})
    if re.match(r"\s*(cách|các bước|checklist|khung|mẫu|bộ|danh sách|\d+\s+(bước|câu|mẹo|cách|việc|dấu hiệu))\b", mv.lower()) or len(re.findall(r"[·;]|\d\.", mv)) >= 2:
        out.append({"muc": "sai", "msg": "Mang về đang là danh sách / cách làm, chưa phải 1 câu chốt"})
    if re.search(r"vì sao|tại sao", q.lower()) and not re.search(r"\bvì\b|\bdo\b|\bnên\b|\bbởi\b", mv.lower()):
        out.append({"muc": "xem", "msg": "Câu hỏi hỏi \"vì sao\": xem câu chốt có trả lời đúng lý do không"})   # so chữ "vì/do" dễ báo nhầm (#105) nên chỉ nhắc
    return out


def script_ok(pid: str, iid: int, ok: bool) -> None:
    p = load(pid)
    for it in p["items"]:
        if it["id"] == iid:
            sc = script_of(it.get("key") or "")
            if ok and not sc:
                raise ValueError("Bài này chưa có kịch bản")
            if ok and any(x["muc"] == "sai" for x in script_check(sc)):
                raise ValueError("Kịch bản còn lỗi máy soát đánh dấu đỏ: sửa hoặc viết lại trước khi duyệt")
            if ok:
                it["script_ok"] = script_sig(sc)
            else:
                it.pop("script_ok", None)
    _save(pid, p)


def script_edit(pid: str, iid: int, data: dict) -> None:
    """Anh sửa tay 1 ô trong kịch bản (lời đọc / tiêu đề của 1 cảnh, câu chốt). Sửa xong phải duyệt lại."""
    key = key_of(pid, iid)
    f = studio.CLONE / key / "ideas.json"
    d = json.loads(f.read_text())
    sc = d["ideas"][0]
    if "i" in data and data.get("i") is not None:
        c = sc["canh"][int(data["i"])]
        for k in ("loi", "chu"):
            if k in data:
                c[k] = str(data[k]).strip()
    if "cau_chot" in data:
        sc["cau_chot"] = str(data["cau_chot"]).strip()
    f.write_text(json.dumps(d, ensure_ascii=False, indent=1))


def key_of(pid: str, iid: int) -> str:
    return f"plan_{pid}_{iid}"


def prepare(pid: str, iid: int) -> str:
    """Tạo 'reel' cho 1 bài plan: thư mục clone, project.txt, content.json tối thiểu (để vào Pattern), bản ghi trong db."""
    p = load(pid)
    it = next(i for i in p["items"] if i["id"] == iid)
    if it.get("loai") == "post":
        raise ValueError("Mục này là bài viết, không dựng video")
    key = key_of(pid, iid)
    d = studio.cdir(key)
    (d / "project.txt").write_text(pid)
    story = {"chu_de": it.get("chu_de"), "kieu_hook": it.get("kieu_hook"), "cau_truc": it.get("cau_truc"), "tu_khoa": it.get("keywords") or [],
             "tom_tat": it.get("dan_y"), "mo_ta": it.get("hook")}
    if not (d / "content.json").exists():
        (d / "content.json").write_text(json.dumps({"planned": True, "duration": it.get("dur") or 36, "scenes": [], "texts": [], "speech": [],
                                                    "audio": {"kind": "none"}, "pace": {"scene_median": None, "text_every": None}, "rhythm": {}, "story": story}, ensure_ascii=False, indent=1))
        (d / "story.json").write_text(json.dumps(story, ensure_ascii=False, indent=1))
        (d / "content.md").write_text(f"# Bài tự lên plan (không có reel gốc)\n\nCâu hỏi: {it.get('cau_hoi')}\nHook: {it.get('hook')}\nDàn ý: {it.get('dan_y')}\n")
    db = {"accounts": {}, "videos": {}}
    acc = f"plan:{pid}"
    db["accounts"].setdefault(acc, {"platform": "plan", "handle": pid, "url": "", "followers": 0, "name": "Kế hoạch nội dung", "metric_name": "views",
                                    "scanned": 0, "updated": int(time.time())})
    db["videos"].setdefault(key, {"id": str(iid), "url": f"plan.html?p={pid}", "caption": it.get("cau_hoi"), "ts": int(time.time()), "views": 0, "likes": None,
                                  "comments": None, "shares": None, "duration": it.get("dur") or 36, "thumb": "", "pinned": False, "metric": 0, "outlier": 0,
                                  "metric_name": "views", "key": key, "platform": "plan", "account": acc, "handle": "ke-hoach", "top": True,
                                  "first_seen": int(time.time()), "updated": int(time.time())})
    _a, _v = db["accounts"][acc], db["videos"][key]
    db = radar.update_db(lambda d: (d["accounts"].setdefault(acc, _a), d["videos"].setdefault(key, _v)))  # đọc-sửa-ghi trong khoá
    it["key"] = key; it["status"] = "building"
    _save(pid, p)
    return key


def expand(pid: str, iid: int, note: str = "") -> dict:
    """LLM mở 1 dòng plan thành ý tưởng đầy đủ đúng khuôn của dự án (prompts/ideas.md) → ideas.json của reel.
    note: góp ý của anh cho bản kịch bản trước (trang Kế hoạch → Viết lại theo góp ý)."""
    p = load(pid)
    it = next(i for i in p["items"] if i["id"] == iid)
    key = it["key"]
    d = studio.cdir(key)
    studio.set_status(key, "ideas", 0.05, "Máy đang viết kịch bản cho bài plan")
    row = {k: it.get(k) for k in ("cau_hoi", "hook", "kieu_hook", "cau_truc", "chu_de", "keywords", "mang_ve", "dan_y", "dur", "pheu")}
    tuyen = next((t for t in p["tuyen"] if t.get("id") == it.get("tuyen")), {})
    prompt = PRJ.prompt("plan_idea", pid, row=json.dumps(row, ensure_ascii=False, indent=1), tuyen=json.dumps(tuyen, ensure_ascii=False),
                        direction=p["direction"][:6000] or "(chưa có)")
    prev = script_of(key)
    if note and prev:   # viết lại theo góp ý: giữ chỗ tốt của bản trước, sửa đúng chỗ anh nói
        prompt += ("\n\nBẢN KỊCH BẢN TRƯỚC:\n" + json.dumps(prev, ensure_ascii=False, indent=1)[:9000] +
                   "\n\nGÓP Ý CỦA ANH CHO BẢN TRƯỚC (bắt buộc làm theo, chỗ không bị góp ý thì giữ):\n" + note.strip()[:2000] + "\n")
    prompt += SCRIPT_RULE
    if it.get("hook_mat"):   # 14/12/2026 (Xưởng Sản Xuất): video mở bằng 5–15 s anh quay mặt nói câu hook, máy ghép vào đầu lúc dựng
        prompt += ("\n\nMỞ BẰNG MẶT ANH: video bắt đầu bằng clip chủ kênh quay mặt nói đúng câu: \"" + it["hook_mat"] + "\" (5–15 giây, máy ghép sẵn). "
                   "Kịch bản minh hoạ của bạn bắt đầu NGAY SAU câu đó: KHÔNG lặp lại câu hook, KHÔNG cảnh mở/câu hỏi mở đầu nữa, cảnh 1 đi thẳng vào tình huống. "
                   "Tổng thời lượng phần minh hoạ = dur trừ 10 giây. Vẫn kết bằng câu mời cuối cố định của dự án.\n")
    pd = _dir(pid); dirs = [pd]
    F = next((x for x in formats(pid) if x["id"] == it.get("dinh_dang")), None)
    if F:   # giữ CẤU TRÚC của định dạng, thay VỎ theo nhận diện của dự án này
        prompt += f"\n\nĐỊNH DẠNG BÀI: \"{F['name']}\"." + (f" Đọc {F['skill']} và giữ đúng CẤU TRÚC của định dạng này (thứ tự cảnh, nhịp, loại thẻ chữ)." if F["skill"] else "") + \
            (f" File đó thuộc dự án \"{F['from']}\": chỉ lấy cấu trúc; màu, nhân vật, tên kênh, ngôn ngữ dạy và ví dụ phải theo dự án NÀY, không theo dự án đó." if F["from"] else "") + "\n"
        if F["skill"] and F["from"]:
            dirs.append(Path(F["skill"]).parent)
    r = LLM.ask(PRJ.llm_cli(pid), prompt, pd, dirs, timeout=420)
    idea = _json(r.stdout or r.stderr)
    idea = idea.get("idea") or idea
    if not idea.get("canh"):
        raise RuntimeError("Kịch bản thiếu danh sách cảnh")
    idea.setdefault("dur", it.get("dur") or 36)
    end = ((PRJ.load(pid).get("voice") or {}).get("end_line") or "").strip()   # 15/12/2026: câu mời cuối do code gắn, máy viết không quên được
    last = idea["canh"][-1]
    if end and isinstance(last, dict) and str(last.get("nhip") or "").strip().upper() == "MỜI":
        last["loi"] = end
    (d / "ideas.json").write_text(json.dumps({"t": int(time.time()), "goc": {"thong_diep": it.get("cau_hoi")}, "ideas": [idea]}, ensure_ascii=False, indent=1))
    return idea


def write_script(pid: str, iid: int, note: str = "") -> None:
    """Chặng 1 (26/11/2026): chỉ viết kịch bản (ideas.json), dừng lại chờ anh đọc ở trang Kế hoạch. Không dựng hình."""
    key = key_of(pid, iid)
    expand(pid, iid, note)
    p = load(pid)
    it = next(i for i in p["items"] if i["id"] == iid)
    bad = [x for x in (it.get("script") or {}).get("check", []) if x["muc"] == "sai"]
    studio.set_status(key, "script", 1.0, "Kịch bản xong" + (f" · máy soát: {len(bad)} lỗi cần sửa" if bad else " · máy soát: đạt") + ". Chờ anh duyệt rồi mới dựng hình")


def _hook_mat(pid: str, iid: int, mp4: Path) -> None:
    """14/12/2026 (Xưởng Sản Xuất): có clip anh quay mặt ở projects/<pid>/hook-mat/<iid>.* thì ghép vào ĐẦU video giải nghĩa.
    Clip mặt cắt khung 9:16 1080×1920 30 fps (không phóng thêm), âm chuẩn loudnorm; bản chưa ghép giữ ở *_nohook.mp4."""
    src = next(iter(sorted((_dir(pid) / "hook-mat").glob(f"{iid}.*"))), None) if (_dir(pid) / "hook-mat").exists() else None
    if not src or not mp4.exists():
        return
    base = mp4.with_name(mp4.stem + "_nohook.mp4")
    mp4.replace(base)   # chỉ gọi ngay sau render, nên mp4 luôn là bản mới chưa ghép
    fc = ("[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1,format=yuv420p[v0];"
          "[0:a]aresample=48000,loudnorm=I=-14:TP=-1.5,aformat=channel_layouts=stereo[a0];"
          "[1:v]scale=1080:1920,fps=30,setsar=1,format=yuv420p[v1];[1:a]aresample=48000,aformat=channel_layouts=stereo[a1];"
          "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]")
    studio.sh(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-i", str(base), "-filter_complex", fc, "-map", "[v]", "-map", "[a]",
               "-c:v", "h264_videotoolbox", "-b:v", "12M", "-c:a", "aac", "-b:a", "192k", str(mp4)])


def build(pid: str, iid: int) -> None:
    """Chặng 2: kịch bản ĐÃ DUYỆT → dựng film.html + soát hình → render MP4. Gọi trong luồng nền (server.plan_job).
    26/11/2026: không còn tự viết kịch bản rồi chạy thẳng tới MP4; chưa duyệt thì dừng."""
    key = key_of(pid, iid)
    it = next(i for i in load(pid)["items"] if i["id"] == iid)
    if not (it.get("script") or {}).get("ok"):
        raise ValueError("Kịch bản chưa được duyệt (hoặc đã sửa sau khi duyệt): đọc và duyệt ở trang Kế hoạch trước")
    if studio.remix(key, 0):
        # bài plan luôn render theo "Âm thanh mặc định" của dự án (màn Quản lý), không theo lựa chọn cũ của reel
        studio.mark_built(key)
        studio.render(key, (PRJ.load(pid).get("render") or {}).get("music_default") or None)
        p = load(pid)
        for it in p["items"]:
            if it["id"] == iid:
                it["status"] = "built"
        _save(pid, p)
        cv, mp4 = studio.CLONE / key / "cover.jpg", studio.CLONE / key / f"{key}_clone.mp4"
        _hook_mat(pid, iid, mp4)
        if mp4.exists():
            studio.sh(["ffmpeg", "-v", "error", "-y", "-ss", "2", "-i", str(mp4), "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", str(cv)])
            if cv.exists():
                radar.update_db(lambda d: key in d["videos"] and d["videos"][key].__setitem__("thumb", f"clone/{key}/cover.jpg"))
