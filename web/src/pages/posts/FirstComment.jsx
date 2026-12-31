// Bình luận đầu tự động (08/12/2026, tools/fbcomment.py): câu mời của dự án (kèm ảnh nếu có), gửi bằng tên Trang ngay khi bài lên.
// Bật cho bài: chưa gọi Composio. Bài đã lên: 1 lượt bình luận. Bài hẹn lịch: máy canh giờ, lên là bình luận.
import { useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";

const pq = pid => "p=" + encodeURIComponent(pid);
const hm = t => new Date(t * 1000).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

export default function FirstComment({ p, pid, cfg, onChange }) {
  const [busy, setBusy] = useState(""), [dry, setDry] = useState(null);
  if (!cfg || !cfg.on) return null;
  const fc = p.fc || {}, st = fc.state || "";
  const call = async (op, label) => {
    setBusy(op);
    const r = await api(`/api/post_fc?${pq(pid)}&op=${op}&id=${encodeURIComponent(p.id)}`, true);
    setBusy("");
    if (op === "dry") return r.error ? toast(r.error, { err: true }) : setDry(r);
    if (r.error) toast(r.error, { err: true }); else if (label) toast(label);
    onChange && onChange();
  };
  const line = st === "xong" ? <b style={{ color: "var(--ok)" }}>✓ Đã bình luận {fc.done ? hm(fc.done) : ""}</b>
    : st === "lỗi" ? <b style={{ color: "var(--v-bad)" }}>✗ Lỗi: {fc.err}</b>
    : st === "đang gửi" ? <b>⏳ Đang gửi…</b>
    : st === "đã khớp" ? <span>Đã thấy bài trên Trang · {fc.live ? "đã lên, máy gửi trong vài phút" : fc.at ? `hẹn ${hm(fc.at)}, lên là máy tự bình luận` : ""}{fc.err ? <i className="sm"> · lần trước: {fc.err}</i> : null}</span>
    : st === "chờ" ? <span>Đang chờ bài lên Trang (máy dò 30 phút 1 lần)</span>
    : <span>Chưa bật · bài lên Trang là máy tự bình luận lời mời</span>;
  // gọn: 1 dòng trạng thái + 1 nút chính; chữ/ảnh bình luận và nút phụ nằm trong "Xem bình luận"
  const main = !st || st === "lỗi" ? ["queue", "Bật", "Đã bật · bài lên Trang là máy tự bình luận"]
    : st !== "xong" && (p.posted || fc.live) ? ["now", "Bình luận ngay", "Đã bình luận"] : null;
  return <div className="fbx fc-box">
    <div className="fc-row"><b>💬 Bình luận đầu</b>
      {main && <button className={"btn " + (main[0] === "now" ? "okb" : "")} disabled={!!busy} onClick={() => call(main[0], main[2])}>{busy === main[0] ? "…" : main[1]}</button>}</div>
    <div className="sm">{line}</div>
    <details><summary className="sm">Xem bình luận</summary>
      <div className="fc-prev">{cfg.image && <img src={"/" + cfg.image} alt="" />}<div className="fc-txt">{cfg.text}</div></div>
      {dry && <div className="sm fc-dry">Kiểm tra (không đăng): {dry.plan}{dry.photo_cached ? " · ảnh đã có sẵn trên Facebook (ẩn)" : ""}</div>}
      <div className="row">
        {st !== "xong" && <button className="btn ghost" style={{ flex: "0 0 auto" }} disabled={!!busy} title="Tìm bài trên Trang, báo máy sẽ làm gì. Không đăng gì." onClick={() => call("dry")}>{busy === "dry" ? "Đang kiểm…" : "Kiểm tra"}</button>}
        {st && st !== "xong" ? <button className="btn ghost" style={{ flex: "0 0 auto" }} disabled={!!busy} onClick={() => call("cancel", "Đã tắt bình luận đầu cho bài này")}>Tắt</button> : null}
        {fc.url && <a className="sm" href={fc.url} target="_blank" rel="noopener">Mở bài trên Facebook</a>}
      </div>
    </details>
  </div>;
}
