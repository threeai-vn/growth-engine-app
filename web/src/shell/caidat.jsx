// Khối dùng chung cho mọi nút "cài 1 lần" (21/12/2026): trang Bắt đầu và Bàn live. Dữ liệu: /api/cai (tools/caidat.py), bo = "live" là phần riêng của Bàn live.
import { useEffect, useRef, useState } from "react";
import { api, usePoll } from "../lib/api.js";
import { toast } from "../lib/toast.js";

export const so = (x, d = 1) => x.toLocaleString("vi-VN", { maximumFractionDigits: d });
export const lau = s => s < 60 ? `${s} giây` : `${Math.floor(s / 60)} phút${s % 60 && s < 600 ? ` ${s % 60} giây` : ""}`;
export const DAU = { wait: "", run: "", ok: "✓", err: "!", skip: "–" }, NOI = { wait: "Chờ tới lượt", run: "Đang chạy", ok: "Xong", err: "Lỗi", skip: "Bỏ qua" };

// D = trạng thái máy; chay(goi) bật cài, dung() dừng. nghi = trang không cần hỏi máy nữa (bàn đã mở).
export function useCai(bo, thu, nghi = false) {
  const [D, setD] = useState(null), [ban, setBan] = useState(false), k = bo + thu, dang = useRef(k), da = useRef(false); dang.current = k;
  const lay = async () => { const r = await api(`/api/cai?bo=${bo}` + (thu ? "&thu=1" : "")); if (r.goi && dang.current === k) nhan(r); };
  // Xem như máy mới thì lần nào vào cũng đứng ở màn bắt đầu, không lôi lần diễn cũ ra
  const nhan = r => { if (r.chay) da.current = true; setD(thu && !da.current ? { ...r, lan: null, log: "" } : r); };
  useEffect(() => { da.current = false; setD(null); if (!nghi) lay(); }, [k]);   // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(lay, D && D.chay ? 1000 : 5000, !nghi);
  const chay = async goi => { setBan(true); const r = await api("/api/cai_chay", { bo, thu, goi }); setBan(false); if (r.error) { toast(r.error, { err: true }); return false; } da.current = true; setD(r); return true; };
  const dung = async () => setD(await api("/api/cai_dung", { bo, thu }));
  return { D, ban, setBan, chay, dung };
}

export function Terminal({ log, chay }) {
  const t = useRef(null), day = useRef(true);
  useEffect(() => { if (t.current && day.current) t.current.scrollTop = t.current.scrollHeight; }, [log]);
  return <section className="bd-t" aria-label="Terminal"><header>Terminal{chay && <em>đang chạy</em>}</header>
    <pre ref={t} tabIndex={0} onScroll={e => { const x = e.currentTarget; day.current = x.scrollHeight - x.scrollTop - x.clientHeight < 40; }}>{log || "Lệnh chạy tới đâu hiện ở đây tới đó."}</pre></section>;
}
