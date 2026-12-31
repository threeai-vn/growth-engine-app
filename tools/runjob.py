"""Chạy đúng 1 việc trong hàng chờ rồi thoát (được tools/worker.py gọi). Mỗi lần chạy nạp code mới nhất trên đĩa."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tools"))


def main(f: Path) -> None:
    j = json.loads(f.read_text())
    a = j.get("args") or {}
    try:
        import server  # nạp job() / plan_job(); không mở cổng
        if j["kind"] == "scan":
            server.scan_one(j)
        elif j["kind"] == "postclone":
            import posts
            posts.clone(a["pid"], a["src"])
        elif j["kind"] == "postfix":
            import posts
            posts.fix(a["pid"], a["id"], a["fb"])
        elif j["kind"] == "postwrite":   # viết + vẽ bài ảnh từ một mục của kế hoạch
            import posts
            posts.write(a["pid"], int(a["iid"]))
        elif j["kind"] == "postpin":   # ghim Pinterest 2:3 từ bài đã vẽ
            import posts
            posts.pin(a["pid"], a["ids"])
        elif j["kind"] == "brandkit":   # rút bộ nhận diện từ nguồn anh đưa (link, file, chữ dán)
            import brandkit
            try:
                brandkit.extract(a["pid"])
            except SystemExit:
                pass   # lỗi đã ghi vào brand/.extract.json để trang hiện ra
            except Exception as e:
                brandkit._status(a["pid"], error=f"{type(e).__name__}: {str(e)[:200]}")
        elif j["kind"] == "lyricclip":   # clip karaoke 9:16 từ video dài: cắt → Whisper → Claude soát + dịch → vẽ → ghép
            import lyricclip
            lyricclip.run(a["pid"], a["id"])
        elif j["kind"] == "lyricsong":   # nghe lời cả bài 1 lần cho bàn cắt karaoke (làn lời + điệp khúc)
            import lyricclip
            lyricclip.song_run(a["pid"], a["yt"], a.get("handle") or "")
        elif j["kind"] == "longadd":   # 03/12: thêm video dài theo link từng video
            import longform
            longform.add_links(a["pid"], a["ids"])
        elif j["kind"] == "longdl":  # tải MP4 của 1 video dài YouTube
            import longform
            pid_ = a["pid"]
            ok = longform.download(a["handle"], a["id"], longform.cfg(pid_)["height"])
            if ok and a.get("td"):   # bấm "Tải về + phân tích": mổ xẻ, rồi tâm lý + bản nháp đúng nội dung video gốc
                import teardown
                err = ""
                try:
                    longform.set_field(a["handle"], a["id"], td_error=None, td_step="Đang mổ xẻ (lời thoại, nhịp dựng, Claude viết)…")
                    teardown.run(pid_, a["handle"], a["id"], True)
                    longform.set_field(a["handle"], a["id"], td_step="Đang viết phần tâm lý + bản nháp kịch bản…")
                    teardown.extras(pid_, a["handle"], a["id"], "same")
                except BaseException as e:   # teardown dùng SystemExit để báo lỗi
                    err = f"{type(e).__name__}: {str(e)[:200]}"
                longform.set_field(a["handle"], a["id"], td_error=err or None, td_step=None)
        elif j["kind"] == "plangen":   # lên tuyến + n bài mới cho kế hoạch nội dung
            import planner
            planner.generate(a["pid"], int(a.get("n") or 12), a.get("focus") or "", a.get("fmt") or "")
        elif j["kind"] == "sched":   # hẹn giờ đăng 1 video lên Facebook / YouTube (tools/schedule.py)
            import schedule
            schedule.run(j["key"], int(a["at"]), list(a.get("plats") or []), a.get("pid") or "", bool(a.get("now")))
        elif j["kind"] == "pubkit":   # viết Bộ đăng ngầm ngay sau khi duyệt (tools/publish.py)
            import publish
            k = j["key"].split(":", 1)[1]
            try:
                if publish.need(k):
                    publish.make(k)
            except Exception as e:   # noqa: BLE001   lỗi hiện ở Bộ đăng, bấm viết lại được
                (publish.studio.CLONE / k / "publish.err").write_text(f"{type(e).__name__}: {str(e)[:200]}")
        elif j["kind"] == "dist":   # Kênh đăng: gửi 1 món lên Instagram / TikTok lúc tới giờ (tools/dist.py)
            import dist
            dist.run(a["pid"], a["plat"], a["id"])
        elif j["kind"] == "eduwrite":   # Bài giảng 3 phút: máy viết script 1 bài
            import educate
            educate.write(a["pid"], int(a["iid"]), a.get("note") or "", a.get("mode") or "write")
        elif j["kind"] == "thumbfaces":   # Xưởng ảnh bìa: chọn khung mặt đẹp nhất trong video (Apple Vision)
            import thumb_studio
            thumb_studio.faces(a["pid"], a["slug"])
        elif j["kind"] == "thumbmake":   # Xưởng ảnh bìa: ghép bằng raea + cổng kiểm + tự sửa bố cục
            import thumb_studio
            thumb_studio.make(a["pid"], a["slug"], a.get("ids") or None)
        elif j["kind"] == "thumbab":   # Xưởng ảnh bìa: chụp 1 bộ A/B (3 ảnh 4K) + chép ra thư mục thành phẩm
            import thumb_studio
            thumb_studio.bo_chup(a["pid"], a["slug"], a["sid"])
        elif j["kind"] == "raea":   # dựng 1 composition raea: render → bản đăng -14 LUFS → raea check (tools/raea_proj.py)
            import raea_proj
            try:
                raea_proj.run(a["slug"], a.get("file"))
            except Exception as e:   # lỗi đã ghi vào out/<tên>.studio.json để trang hiện ra
                print("raea lỗi:", e, flush=True)
        elif j["kind"] in ("podvoice", "podscene", "podrender", "podfix"):   # Podcast Studio (tools/podcast.py)
            import podcast
            podcast.run(j["kind"], a["pid"], a["ep"])
        elif j["kind"] == "eprender":   # Duyệt bản dựng → render tập Remotion (tools/vreview.py)
            import vreview
            vreview.run(a["pid"], a["ep"])
        elif j["kind"] == "chatrender":   # bản dựng từ phiên chat (tools/chatcut.py)
            import chatcut
            chatcut.run_render(a["cid"], bool(a.get("doc")))
        elif j["kind"] == "thucchien":   # buổi quay OBS → chép lời, chọn đoạn, che tên, cắt nháp (tools/thucchien.py)
            import thucchien
            thucchien.run(a["id"])
        elif j["kind"] == "plan":
            server.plan_job(a["pid"], int(a["iid"]), a.get("stage") or "build", a.get("note") or "")
        else:
            server.job(j["kind"], j["key"], a.get("fb", ""), int(a.get("base") or 0))
    finally:
        f.unlink(missing_ok=True)
        try:   # ghi thời gian chạy thật để giao diện ước "còn khoảng bao lâu"
            import time
            import jobs
            if j.get("started"):
                jobs.record_time(j["kind"], time.time() - j["started"])
        except Exception:
            pass


if __name__ == "__main__":
    main(Path(sys.argv[1]))
