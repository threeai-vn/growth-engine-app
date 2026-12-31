// Soát góc máy + ánh sáng (07/12/2026): chụp 1 khung từ webcam → máy chủ (Apple Vision tìm mặt + đo sáng, tools/practice.py check_frame)
// → khung mặt + đường 1/3 vẽ đè lên hình, danh sách nhận xét có số đo và cách sửa.
import { useState } from "react";
import { toast } from "../../lib/toast.js";

// el = <video> (cả khung gốc) hoặc <canvas> (khung PROGRAM đã cắt góc)
export function snap(el) {
  if (el instanceof HTMLCanvasElement) return new Promise(r => el.toBlob(r, "image/jpeg", 0.9));
  const c = document.createElement("canvas");
  c.width = el.videoWidth; c.height = el.videoHeight;
  c.getContext("2d").drawImage(el, 0, 0);
  return new Promise(r => c.toBlob(r, "image/jpeg", 0.9));
}

export async function checkFrame(el, angle = "B") {
  const blob = await snap(el);
  return fetch("/api/practice_check?angle=" + angle, { method: "POST", body: blob }).then(x => x.json()).catch(e => ({ error: e.message }));
}

// getEl() trả về hình cần soát; angle = góc máy đang lên (cỡ mặt chuẩn khác nhau theo góc)
export function useFraming(getEl) {
  const [res, setRes] = useState(null), [busy, setBusy] = useState(false);
  const run = async (angle = "B") => {
    const v = getEl(); if (!v || (v.videoWidth === 0)) return toast("Camera chưa lên hình", { err: 1 });
    setBusy(true);
    const r = await checkFrame(v, angle);
    setBusy(false);
    if (r.error) return toast("Không soát được: " + r.error, { err: 1 });
    setRes({ ...r, at: Date.now() });
  };
  return { res, busy, run, clear: () => setRes(null) };
}

// Vẽ đè lên hình camera (đã lật gương: toạ độ x cũng lật theo)
export function FrameOverlay({ res, mirror }) {
  if (!res || !res.face) return null;
  const [x, y, w, h] = res.face;
  const left = mirror ? 1 - x - w : x;
  const bad = res.items.filter(o => o.lvl !== "good").map(o => o.k);
  return <div className="fo" aria-hidden="true">
    <i className={"fo-face" + (bad.some(k => ["eye", "size", "head", "center"].includes(k)) ? " warn" : "")} style={{ left: left * 100 + "%", top: y * 100 + "%", width: w * 100 + "%", height: h * 100 + "%" }} />
    <i className="fo-eye" style={{ top: res.eye * 100 + "%" }} />
    <i className="fo-band" />
  </div>;
}

export function FramingPanel({ f, onClose }) {
  const r = f.res;
  return <div className="fp">
    <div className="fp-h"><b>Góc máy & ánh sáng</b>{r && <span className={"sc " + (r.score >= 85 ? "ok" : r.score >= 60 ? "mid" : "bad")}>{r.score}/100</span>}<span className="sp" />
      <button type="button" onClick={() => f.run(f.angle)} disabled={f.busy}>{f.busy ? "Đang soát…" : r ? "↻ Soát lại" : "Soát ngay"}</button>
      {onClose && <button type="button" className="x" onClick={onClose} aria-label="Đóng">×</button>}</div>
    {!r ? <p className="mute">Ngồi đúng tư thế quay rồi bấm Soát ngay: máy tìm mặt, đo tầm mắt, cỡ mặt, khoảng trên đầu, độ sáng, màu da, độ nét.</p>
      : <ul>{r.items.map(o => <li key={o.k} className={o.lvl}><span className="d" /><div><b>{o.label}</b> <span className="v">{o.val}</span>{o.tip && <p>{o.tip}</p>}</div></li>)}</ul>}
    <p className="mute sm">Máy không chấm được nền: nhìn lại xem sau lưng có đồ bừa (giường, quần áo, kệ lộn xộn) không. Nền gọn + một mảng sáng nhẹ phía sau là đủ studio.</p>
  </div>;
}
