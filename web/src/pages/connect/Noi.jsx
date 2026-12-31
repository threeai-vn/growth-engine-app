// Mỗi dự án đăng vào đâu (25/12/2026, thay trang Kênh đăng): chọn Trang Facebook + kênh YouTube cho từng dự án.
// Lưu vào projects/<mã>/project.json → publish (POST /api/sched_cfg). Lịch, Hẹn giờ ở Video ngắn và Số liệu kênh đều đọc chỗ này.
import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";

export default function Noi({ projects, TG, onSaved }) {
  const L = projects || [], ids = L.map(p => p.id).join(",");
  const [C, setC] = useState({}), [busy, setBusy] = useState("");
  useEffect(() => { let dead = false;
    if (ids) Promise.all(ids.split(",").map(async p => [p, (await api("/api/sched_cfg?p=" + encodeURIComponent(p))).cfg || {}])).then(x => { if (!dead) setC(Object.fromEntries(x)); });
    return () => { dead = true; }; }, [ids]);
  const save = async (p, d, what) => {
    setBusy(p.id);
    const r = await api("/api/sched_cfg?p=" + encodeURIComponent(p.id), d);
    setBusy("");
    if (r.error) return toast(r.error, { err: true });
    setC(c => ({ ...c, [p.id]: r.cfg })); toast(what ? `${p.name} đăng vào ${what}` : `${p.name}: đã bỏ chọn`); onSaved();
  };
  // Trang đang chọn mà lần đọc này không thấy (Facebook lỗi, hết hạn) thì vẫn hiện tên cũ, không để ô thành trống
  const chon = (p, cur, ten, ds, nhan, luu) => <select aria-label={`${nhan} của ${p.name}`} value={cur || ""} disabled={!TG || !C[p.id] || busy === p.id} onChange={e => { const x = ds.find(y => y[0] === e.target.value); luu(e.target.value, x ? x[1] : ""); }}>
    <option value="">{TG ? "Chưa chọn" : "Đang đọc…"}</option>
    {cur && !ds.some(x => x[0] === cur) && <option value={cur}>{ten || cur}</option>}
    {ds.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  const fb = ((TG || {}).fb || []).map(x => [x.id, x.name]), yt = ((TG || {}).yt || []).map(x => [x.account, x.name.replace(" (chưa đọc được tên kênh)", "")]);
  return <section id="noi">
    <h2>Dự án đăng vào đâu <span>Lịch và hẹn giờ dùng Trang chọn ở đây</span></h2>
    <div className="noi"><div className="nh"><span>Dự án</span><span>Trang Facebook</span><span>Kênh YouTube</span></div>
      {L.map(p => { const c = C[p.id] || {}; return <div className="nr" key={p.id}><b>{p.name}</b>
        {chon(p, c.fb_page_id, c.fb_page_name, fb, "Trang Facebook", (v, l) => save(p, { fb_page_id: v, fb_page_name: l }, l))}
        {chon(p, c.yt_account, c.yt_channel, yt, "Kênh YouTube", (v, l) => save(p, { yt_account: v, yt_channel: l }, l))}</div>; })}</div>
  </section>;
}
