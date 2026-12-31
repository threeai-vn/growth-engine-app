// Bìa YouTube của phiên, xem ngay trong tab Ảnh bìa (28/12/2026): đặt bìa vào Trang chủ, Tìm kiếm, Xem video, Điện thoại, Cỡ nhỏ.
// Dữ liệu là bộ bìa ở trang Thử ảnh bìa (concepts.json có "chat" = mã phiên, đưa vào bằng tools/thumb_anh.py), giả lập dùng chung thumbs/Feed.jsx.
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, mem } from "../../lib/api.js";
import { useApp } from "../../lib/app.jsx";
import { toast } from "../../lib/toast.js";
import { pageUrl } from "../../lib/terms.js";
import Go from "../../shell/Go.jsx";
import Feed from "../thumbs/Feed.jsx";
import "../thumbs.css";
import "../thumbs/Studio.css";

const VIEWS = [["home", "Trang chủ"], ["search", "Tìm kiếm"], ["watch", "Xem video"], ["phone", "Điện thoại"], ["size", "Cỡ nhỏ"]];
const CO = [[360, "Trang chủ máy tính"], [246, "Điện thoại, danh sách"], [168, "Cột gợi ý"], [120, "Nhỏ nhất"]];
const Anh = ({ c }) => <img src={c.src} alt={"Bìa " + c.ten} />;

export default function BiaYt({ pid, bo }) {
  const { projects } = useApp(), P = "p=" + encodeURIComponent(pid), chan = ((projects || []).find(p => p.id === pid) || {}).name || pid;
  const [slug, setSlug] = useState(bo[0].slug), [D, setD] = useState(null), [sel, setSel] = useState(""), [vw, setVw] = useState(() => mem("bia.yt") || "home"), [theme, setTheme] = useState("dark");
  const [ba, setBa] = useState(false), [show, setShow] = useState(false), [order, setOrder] = useState(0), [pos, setPos] = useState({ home: 1, row: 1, side: 1 });
  const [riv, setRiv] = useState(null), [q, setQ] = useState(""), [kq, setKq] = useState(null), [tim, setTim] = useState(false), [busy, setBusy] = useState(false);
  const find = useCallback(async t => {
    t = t.trim(); if (!t) return; setTim(true);
    let r = await api(`/api/thumb_search?${P}&q=${encodeURIComponent(t)}&cached=1`);
    if (!(r.list || []).length) r = await api(`/api/thumb_search?${P}&q=${encodeURIComponent(t)}`);
    setTim(false);
    if (r.error || !(r.list || []).length) return toast("Chưa lấy được kết quả YouTube cho từ khoá này", { err: true });
    setKq({ q: t, list: r.list });
  }, [P]);
  useEffect(() => { let on = true; setD(null); setKq(null); api(`/api/thumbstudio?${P}&e=${encodeURIComponent(slug)}`).then(r => { if (!on || r.error) return; setD(r); setSel(r.concepts.pick || r.concepts.concepts[0].id); const t = r.concepts.tim || ""; setQ(t); find(t); }); return () => { on = false; }; }, [slug, P]);
  useEffect(() => { api("/api/thumb_rivals?" + P).then(r => setRiv(r.list || [])); }, [P]);
  const L = useMemo(() => !D ? [] : D.concepts.concepts.map((c, i) => ({ ...c, chu: String.fromCharCode(65 + i), ten: c.kieu || String.fromCharCode(65 + i), src: "/" + D.base + (c.anh || `out/${c.id}.png?v=${D.v}`), g: D.gate[c.id] })), [D]);
  const i = Math.max(0, L.findIndex(c => c.id === sel)), x = L[i];
  const mine = useMemo(() => !x ? [] : ba ? [0, 1, 2].map(k => L[(i + k) % L.length]).filter((c, k, a) => a.indexOf(c) === k) : [x], [L, i, ba]);
  const onPut = useMemo(() => Object.fromEntries(["home", "row", "side"].map(k => [k, n => setPos(p => ({ ...p, [k]: n }))])), []);
  const go = k => { setVw(k); mem("bia.yt", k); };
  const pick = async () => { setBusy(true); const r = await api("/api/thumbstudio_pick?" + P, { slug, id: x.id }); setBusy(false); if (r.error) return toast(r.error, { err: true }); setD(r); toast(`Đã chọn bìa ${x.chu}`); };
  if (!x || !riv) return <p className="none">Đang mở…</p>;
  const loi = x.g ? x.g.gate.filter(y => y[0] === false) : null, sot = x.g ? x.g.gate.filter(y => y[0] === null && /sót/.test(y[2])) : [];
  return <div className="byt">
    {bo.length > 1 && <select value={slug} onChange={e => setSlug(e.target.value)} aria-label="Bộ bìa">{bo.map(b => <option key={b.slug} value={b.slug}>{b.video}</option>)}</select>}
    <div className="byl" role="group" aria-label="Các bìa">{L.map(c => <button key={c.id} type="button" aria-pressed={c === x} title={c.ten} onClick={() => setSel(c.id)}><img src={c.anhNho ? "/" + D.base + c.anhNho : c.src} alt={`Bìa ${c.chu}: ${c.ten}`} /><b>{D.concepts.pick === c.id ? "✓ " : ""}{c.chu}</b></button>)}</div>
    <div className="byh"><div className="bk" role="group" aria-label="Chỗ xem thử">{VIEWS.map(([k, n]) => <button key={k} type="button" aria-pressed={vw === k} onClick={() => go(k)}>{n}</button>)}</div>
      {vw !== "size" && <div className="byo">
        <button type="button" aria-pressed={ba} title="Đặt bìa đang chọn và 2 bìa kế tiếp vào cùng lúc" onClick={() => setBa(!ba)}>So 3 bìa</button>
        <button type="button" aria-pressed={show} onClick={() => setShow(!show)}>Khoanh bìa mình</button>
        <button type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "Nền sáng" : "Nền tối"}</button>
        <button type="button" title="Đổi video xung quanh và chỗ đứng của bìa" onClick={() => { setOrder(o => o + 1); setPos({ home: Math.floor(Math.random() * 6), row: Math.floor(Math.random() * 4), side: Math.floor(Math.random() * 5) }); }}>Trộn lại</button></div>}</div>
    {(vw === "search" || vw === "phone") && <form className="byq" role="search" onSubmit={e => { e.preventDefault(); find(q); }}><input type="search" value={q} onChange={e => setQ(e.target.value)} aria-label="Từ khoá tìm trên YouTube" placeholder="Từ khoá người xem gõ" /><button type="submit" disabled={tim || !q.trim()}>{tim ? "Đang tìm…" : "Tìm"}</button></form>}
    <div className="pg-thumbs"><div className="xs-tb">{vw === "size" ? <div className="sizes">{CO.map(([w, n]) => <div key={w} className="sz"><img src={x.src} alt="" style={{ width: w, borderRadius: 8, display: "block" }} /><p>{w} px · {n}</p></div>)}</div>
      : !riv.length && !kq ? <p className="none">Chưa có video nào để đặt cạnh. Gõ một từ khoá ở mục Tìm kiếm.</p>
      : <Feed view={vw} mine={mine} faces={[]} base="" chan={chan} rivals={riv.length ? riv : kq.list} found={kq && kq.list} q={(kq && kq.q) || q || x.title} title={x.title} order={order} pos={pos} onPut={onPut} Live={Anh} theme={theme} squint={false} show={show} />}</div></div>
    <p className="byn"><b>{x.chu} · {x.ten}.</b> {!loi || x.g.gate.some(y => /không trả kết quả/.test(y[2])) ? "Máy chưa đọc được chữ để kiểm, bạn xem bằng mắt ở mục Cỡ nhỏ." : loi.length ? loi.map(y => `${y[1]}: ${y[2]}`).join(" · ") : sot.length ? "Đọc được ở 168 px, nhưng ở 120 px máy đọc sót chữ." : "Đọc được cả ở cỡ nhỏ nhất."}</p>
    <div className="pva"><Go to={pageUrl("thumbs", pid, "e=" + slug)}>Mở trang lớn</Go><a href={x.src} download={`Bìa ${x.chu} · ${x.ten}.png`}>Tải ảnh</a><button type="button" className="pri" disabled={busy || D.concepts.pick === x.id || !x.g || !x.g.pass} onClick={pick}>{D.concepts.pick === x.id ? "✓ Đang dùng bìa này" : "Dùng bìa này"}</button></div>
  </div>;
}
