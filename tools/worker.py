"""Thợ của Growth Engine: lấy việc từ data/.queue/ và chạy từng việc thành tiến trình con (tools/runjob.py).

Được jobs.ensure_worker() tự bật; không cần chạy tay. Tự thoát khi rảnh mà worker.py / jobs.py đã đổi trên đĩa
(lần ghi việc kế tiếp sẽ bật lại bằng code mới). Xem tiến trình: data/.queue/worker.log
"""
from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))
import jobs  # noqa: E402

SELF = [Path(__file__), ROOT / "tools" / "jobs.py"]


def fail(job: dict, msg: str) -> None:
    try:
        if job.get("kind") == "scan":  # lượt quét đối thủ: trạng thái nằm ở data/.queue/scan/, không phải thư mục bài
            jobs.scan_set(job["key"], running=False, ok=False, lines=(jobs.scan_get(job["key"]).get("lines") or [])[-7:] + [msg])
        elif job.get("kind") == "postclone":  # clone bài ảnh: trạng thái nằm trong post.json của bài
            import posts
            a = job.get("args") or {}
            posts._post_set(a["pid"], posts.clone_id(a["src"]), status="lỗi", error=msg)
        elif job.get("kind") == "postpin":
            import posts
            for i in (job.get("args") or {}).get("ids") or []:
                posts._post_set(job["args"]["pid"], i, pin_status="lỗi", pin_error=msg)
        elif job.get("kind") == "postwrite":
            import posts
            a = job.get("args") or {}
            posts._post_set(a["pid"], posts.write_id(a["iid"]), status="lỗi", error=msg)
        elif job.get("kind") == "postfix":  # sửa bài ảnh theo góp ý: trả bài về trạng thái cũ, ghi lý do
            import json as _json
            import posts
            a = job.get("args") or {}
            cur = _json.loads((posts.POSTS / a["pid"] / a["id"] / "post.json").read_text())
            if cur.get("status") == "đang sửa":
                posts._post_set(a["pid"], a["id"], status=cur.get("prev_status") or "clone", fixing="", error="Sửa theo góp ý lỗi: " + msg)
        elif job.get("kind") == "sched":   # hẹn giờ đăng: ghi lỗi vào schedule.json của video
            import schedule
            schedule.fail(job["key"], msg)
        elif job.get("kind") == "pubkit":
            import studio
            (studio.CLONE / job["key"].split(":", 1)[1] / "publish.err").write_text(msg[:200])
        elif job.get("kind") == "dist":   # Kênh đăng: lỗi ghi vào data/dist/<pid>.json
            import dist
            dist.fail(job["key"], msg)
        elif job.get("kind") == "raea":   # dựng raea: trạng thái ở raea/<thư mục>/out/<tên>.studio.json
            import raea_proj
            raea_proj.fail(job["key"], msg)
        elif job.get("kind") == "eprender":   # render tập Remotion: lỗi ghi vào data/review/<pid>/<ep>.json
            import vreview
            vreview.fail(job["key"], msg)
        elif job.get("kind") == "chatrender":
            import chatcut
            chatcut.fail(job["key"], msg)
        elif job.get("kind") == "plangen":   # lên plan: trạng thái ở data/plan_jobs/<pid>.json
            import planner
            planner.JOB[(job.get("args") or {}).get("pid")] = {"running": False, "ok": False, "msg": "Lên plan lỗi: " + msg, "t": int(time.time())}
        else:
            import studio
            studio.set_status(job["key"], "error", 1.0, msg)
    except Exception as e:
        print("không ghi được trạng thái lỗi:", e, flush=True)
    jobs.done(job["id"])


def main() -> None:
    (jobs.Q / "worker.pid").write_text(str(os.getpid()))
    born = max(f.stat().st_mtime for f in SELF)
    kids: dict[str, subprocess.Popen] = {}
    print(f"[{time.strftime('%H:%M:%S')}] thợ bật, pid {os.getpid()}", flush=True)
    # việc đang chạy dở khi thợ cũ chết: tiến trình con còn sống thì kệ nó; đã chết thì xếp lại 1 lần
    for j in jobs.all_jobs():
        if j["status"] == "running" and not jobs.alive(j.get("pid")):
            if j.get("tries", 0) < 2:
                j.update(status="queued", pid=None)
                jobs._write(jobs.Q / f"{j['id']}.json", j)
            else:
                fail(j, "Việc bị ngắt giữa chừng 2 lần, bấm Thử lại")
    while True:
        for jid, p in list(kids.items()):
            if p.poll() is not None:
                kids.pop(jid)
                f = jobs.Q / f"{jid}.json"
                if f.exists():  # tiến trình con chết mà chưa tự dọn (bị kill, lỗi nạp code…)
                    j = jobs._read(f) or {"id": jid, "key": ""}
                    if j.get("key"):
                        fail(j, f"Việc dừng bất thường giữa chừng (mã {p.returncode})")
                    else:
                        jobs.done(jid)
        all_ = jobs.all_jobs()
        run = [j for j in all_ if j["status"] == "running" and (j["id"] in kids or jobs.alive(j.get("pid")))]
        n_llm = sum(j["kind"] in jobs.LLM_KINDS for j in run)
        n_ren = sum(j["kind"] == "render" for j in run)
        n_scan = sum(j["kind"] == "scan" for j in run)
        n_plat: dict[str, int] = {}
        for j in run:
            if j["kind"] == "scan":
                pf = (j.get("args") or {}).get("platform") or ""
                n_plat[pf] = n_plat.get(pf, 0) + 1
        n_kit = sum(j["kind"] in ("pubkit", "dist", "thumbab", "sched") for j in run)   # làn đăng: Bộ đăng + gửi bài đúng giờ, không xếp sau lô dựng
        n_ep = sum(j["kind"] in ("eprender", "chatrender") for j in run)   # 03/12: render tập anh vừa duyệt = làn riêng 1 việc, không xếp sau lô nghe lời / clone (đã phải chờ 25 phút)
        n_oth = len(run) - n_llm - n_ren - n_scan - n_kit - n_ep
        n_pv = sum(1 for x in run if x.get("kind") in ("podvoice", "podfix", "podrender"))   # 07/12: máy đọc + dựng podcast Qwen3-TTS nạp model riêng mỗi tiến trình → 1 tập một lúc (3 cùng lúc đầy swap máy 16 GB)
        n_lyr = sum(1 for x in run if x.get("kind") == "lyricclip")   # 03/12: xuất clip karaoke = mã hoá video nặng → 1 clip một lúc (3 clip cùng lúc làm đơ máy)
        n_auto = sum(1 for x in run if x.get("kind") == "auto")   # 06/12: clone tối đa AUTO_MAX cùng lúc (5 việc song song làm đầy ổ + đơ máy 16 GB)
        busy = {j["key"] for j in run}
        stale = max(f.stat().st_mtime for f in SELF) > born   # code thợ đã đổi: không nhận việc mới, chờ việc đang chạy xong rồi nạp bản mới
        yen = jobs.nhuong()   # 20/12/2026: đang live thì máy để dành cho OBS
        for j in all_:
            if yen and j["kind"] not in jobs.NHE:
                continue
            if stale or j["status"] != "queued" or j["key"] in busy:
                continue
            if j["kind"] == "scan":  # làn quét đối thủ: tối đa SCAN_MAX kênh, mỗi nền tảng có trần riêng để không bị chặn
                pf = (j.get("args") or {}).get("platform") or ""
                if n_scan >= jobs.SCAN_MAX or n_plat.get(pf, 0) >= jobs.SCAN_PLATFORM_MAX.get(pf, jobs.SCAN_MAX):
                    continue
                n_scan += 1
                n_plat[pf] = n_plat.get(pf, 0) + 1
                f = jobs.Q / f"{j['id']}.json"
                p = subprocess.Popen([sys.executable, str(ROOT / "tools" / "runjob.py"), str(f)], cwd=str(ROOT), stdin=subprocess.DEVNULL)
                j.update(status="running", pid=p.pid, tries=j.get("tries", 0) + 1, started=time.time())
                jobs._write(f, j)
                kids[j["id"]] = p
                busy.add(j["key"])
                print(f"[{time.strftime('%H:%M:%S')}] chạy scan {j['key']} (pid {p.pid})", flush=True)
                continue
            llm, ren, kit = j["kind"] in jobs.LLM_KINDS, j["kind"] == "render", j["kind"] in ("pubkit", "dist", "thumbab", "sched")   # 03/12: hẹn giờ đăng đi làn đăng, không xếp sau lô nghe lời / bóc nội dung
            if kit and n_kit >= 3:
                continue
            if j["kind"] == "lyricclip" and n_lyr >= 1:
                continue
            if j["kind"] in ("podvoice", "podfix", "podrender"):
                if n_pv >= 1:
                    continue
                n_pv += 1
            if j["kind"] == "auto" and n_auto >= jobs.AUTO_MAX:
                continue
            if j["kind"] in ("eprender", "chatrender"):
                if n_ep >= 1:
                    continue
                n_ep += 1; kit = True; n_kit -= 1   # chạy ngay, không tính vào làn nào khác
            # 3 làn riêng: Claude · render (mở sẵn 3 tiến trình, render thật chỉ 1) · việc nhẹ như bóc nội dung (không phải chờ sau lô render)
            if (llm and n_llm >= jobs.LLM_MAX) or (ren and n_ren >= 3) or (not llm and not ren and not kit and n_oth >= jobs.OTHER_MAX):
                continue
            f = jobs.Q / f"{j['id']}.json"
            p = subprocess.Popen([sys.executable, str(ROOT / "tools" / "runjob.py"), str(f)], cwd=str(ROOT), stdin=subprocess.DEVNULL)
            j.update(status="running", pid=p.pid, tries=j.get("tries", 0) + 1, started=time.time())
            jobs._write(f, j)
            kids[j["id"]] = p
            busy.add(j["key"])
            n_llm, n_ren, n_kit, n_oth = n_llm + llm, n_ren + ren, n_kit + kit, n_oth + (not llm and not ren and not kit)
            n_lyr += j["kind"] == "lyricclip"
            n_auto += j["kind"] == "auto"
            print(f"[{time.strftime('%H:%M:%S')}] chạy {j['kind']} {j['key']} (pid {p.pid})", flush=True)
        if stale and not kids:   # tự nạp lại ngay (giữ nguyên pid), kể cả khi hàng chờ còn việc: việc mới cần luật mới
            print(f"[{time.strftime('%H:%M:%S')}] code thợ đã đổi, nạp lại bản mới", flush=True)
            sys.stdout.flush()
            os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve())])
        time.sleep(1.0)


if __name__ == "__main__":
    main()
