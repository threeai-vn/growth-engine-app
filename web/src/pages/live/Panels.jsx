// Các khối của bàn live. Mỗi khối 1 việc, tự gọi máy chủ qua act (tools/live.py, tools/live_show.py).
import { NutNghe } from "./Nghe.jsx";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { useApp } from "../../lib/app.jsx";
import { toast } from "../../lib/toast.js";
import { fromMd } from "../practice/outline.js";
import { BACKLOG, parseBacklog } from "../scripts/Backlog.jsx";
import { CO, co, DEM, dem, GOC, goc, KIEU, kieu, matBo, VT, vt } from "./obs.js";

export const num = n => String(n).replace(".", ",");
export const hms = s => { s = Math.max(0, Math.floor(s)); const p = n => String(n).padStart(2, "0"); return (s >= 3600 ? Math.floor(s / 3600) + ":" : "") + p(Math.floor(s / 60) % 60) + ":" + p(s % 60); };
export const copy = async (t, n) => { try { await navigator.clipboard.writeText(t); toast("Đã chép " + n); } catch { toast("Trình duyệt không cho chép", { err: true }); } };

// Tên mục trong kịch bản viết cho người quay ("A. Mở bài · quay 3 bản, chọn 1", "Bước 2 · Soát"). Bỏ phần ghi chú và số thứ tự trước khi người xem thấy.
const ten = t => { const x = t.replace(/^[A-Z]\d?\s*[.·]\s*/, "").replace(/\s*·\s*(quay|chọn)\b.*$/i, "").replace(/^(Bước|Ý|Phần|Cách)\s*\d+\s*[·:.]\s*/i, "").replace(/^Chốt \+ mời.*/i, "Chốt lại").trim(); return x.charAt(0).toUpperCase() + x.slice(1) || t; };
// ---------- chương trình buổi ----------
export function ChuongTrinh({ show, live, now, act, step, soan }) {
  const [sua, setSua] = useState(false), [txt, setTxt] = useState(""), [ds, setDs] = useState(null), { projects } = useApp(), cur = useRef(null), B = show.beats;
  useEffect(() => { const e = cur.current, o = e && e.parentElement; if (o && (e.offsetTop < o.scrollTop || e.offsetTop + e.offsetHeight > o.scrollTop + o.clientHeight)) o.scrollTop = e.offsetTop - 40; }, [show.i]);
  const mo = async () => { setTxt(B.map(b => b.t).join("\n")); setSua(true);
    if (!ds) setDs((await Promise.all((projects || []).map(p => api(`/api/project_file?p=${p.id}&f=${encodeURIComponent(BACKLOG)}`).then(r => r.error || !r.text ? [] : parseBacklog(r.text).rows.filter(x => /^talking-head\//.test(x.f)).map(x => ({ v: p.id + ":" + x.f, t: x.t, p: p.name })))))).flat()); };
  const luu = async () => { const cu = Object.fromEntries(B.map(b => [b.t, b])), beats = txt.split("\n").map(x => x.trim()).filter(Boolean).map(t => cu[t] || { t }); if (await act("live_show", { beats, src: show.src })) setSua(false); };
  const nap = async v => { if (!v) return; const i = v.indexOf(":"), r = await api(`/api/project_file?p=${v.slice(0, i)}&f=${encodeURIComponent(v.slice(i + 1))}`);
    const o = !r.error && r.text ? fromMd(r.text) : null; if (!o || !o.sections.length) return toast("Kịch bản này chưa có phần nào đọc được", { err: true });
    const beats = o.sections.flatMap(s => { const u = s.alts ? [s.alts[0], ...s.subs] : s.subs; return (s.kind === "body" ? u.map(x => [x.title || s.title, [x]]) : [[s.title, u]]).map(([t, l]) => ({ t: ten(t), a: s.kind !== "body", k: l.flatMap(x => x.keys), l: l.flatMap(x => x.lines) })); });
    if (await act("live_show", { beats, src: v, reset: 1 })) { setSua(false); toast(`Đã nạp ${beats.length} phần`); } };
  if (sua) return <section className="ct"><h2>Chương trình</h2>
    <select aria-label="Nạp từ kịch bản" value="" onChange={e => nap(e.target.value)}><option value="">{ds ? "Nạp từ kịch bản có sẵn…" : "Đang lấy danh sách kịch bản…"}</option>{[...new Set((ds || []).map(x => x.p))].map(p => <optgroup key={p} label={p}>{ds.filter(x => x.p === p).map(x => <option key={x.v} value={x.v}>{x.t}</option>)}</optgroup>)}</select>
    <textarea aria-label="Các phần, mỗi dòng một phần" rows={Math.max(6, B.length + 1)} value={txt} onChange={e => setTxt(e.target.value)} /><p className="mo">Mỗi dòng một phần. Tên phần sẽ hiện trên hình và thành chương trên YouTube.</p>
    <div className="hang"><button type="button" className="pri" onClick={luu}>Lưu</button><button type="button" onClick={() => setSua(false)}>Huỷ</button></div></section>;
  return <section className="ct"><div className="dau"><h2>Chương trình</h2>{live && show.i >= 0 ? <span className="mo">phần này {hms(now - show.at)}</span> : <button type="button" className="chu" onClick={mo}>Sửa</button>}</div>
    <ol>{B.map((b, i) => <li key={i} ref={i === show.i ? cur : null} className={i === show.i ? "nay" : i < show.i ? "qua" : ""}><button type="button" aria-current={i === show.i ? "step" : undefined} onClick={() => step(i)}>{b.t}</button>
      {i === show.i && ((b.k || []).length || (b.l || []).length) ? <div className="nhac">{(b.k || []).length ? <p className="tu">{b.k.join(" · ")}</p> : null}{(b.l || []).slice(0, 4).map((x, j) => <p key={j}>{x}</p>)}</div> : null}</li>)}</ol>
    {!soan && show.i + 1 < B.length && <button type="button" className="tiep" onClick={() => step(show.i + 1)}><span>{show.i < 0 ? "Bắt đầu: " : "Tiếp: "}{B[show.i + 1].t}</span><kbd>8</kbd></button>}</section>;
}

// ---------- lúc đang live: phần đang nói + phần kế, luôn hiện trên ngăn thẻ ----------
export function PhanNay({ show, now, step, act }) {
  const B = show.beats, i = show.i, b = B[i], k = B[i + 1], gan = now - ((show.moi || {}).ngay || 0) < MOI_LAU;
  return <div className="pnay"><div><small>{b ? `Đang nói · ${i + 1}/${B.length} · ${hms(now - show.at)}` : "Chưa vào phần nào"}</small><b>{b ? b.t : B.length ? "Bấm nút dưới để bắt đầu" : "Buổi này chưa có chương trình"}</b></div>
    <div className="hang"><button type="button" className="ke" disabled={!k} title={k ? "Sang phần tiếp. Ở ứng dụng khác: Ctrl + 8" : ""} onClick={() => step(i + 1)}><span>{k ? "Tiếp: " + k.t : "Hết chương trình"}</span>{k && <kbd>8</kbd>}</button>
      <button type="button" disabled={gan} title="Hiện thẻ lời mời 14 giây. Ở ứng dụng khác: Ctrl + Alt + D" onClick={() => act("live_over", { moi: { ngay: 1 } })}>{gan ? "Đang mời…" : "Hiện lời mời"}</button>
      <button type="button" disabled={!(show.lich || {}).t || now - ((show.lich || {}).ngay || 0) < MOI_LAU} title="Hiện thẻ lịch live hằng tuần 14 giây" onClick={() => act("live_over", { lich: { ngay: 1 } })}>Lịch live</button></div></div>;
}

// Giờ bắt đầu (23/12/2026): đặt ngày + giờ thật, thẻ Chờ tự đếm tới đó
const THU = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"], hai = n => String(n).padStart(2, "0");
const ngayO = at => { const d = new Date(at * 1000); return `${d.getFullYear()}-${hai(d.getMonth() + 1)}-${hai(d.getDate())}`; }, gioO = at => { const d = new Date(at * 1000); return `${hai(d.getHours())}:${hai(d.getMinutes())}`; };
const thuNam = () => { const d = new Date(); d.setHours(20, 0, 0, 0); d.setDate(d.getDate() + (4 - d.getDay() + 7) % 7); if (d <= new Date()) d.setDate(d.getDate() + 7); return d.getTime() / 1000; };   // lịch live định kì: 8h00 tối thứ Năm
const conLai = s => { const p = Math.ceil(s / 60), g = Math.floor(p / 60), n = Math.floor(g / 24); return n ? `còn ${n} ngày${g % 24 ? ` ${g % 24} giờ` : ""}` : g ? `còn ${g} giờ${p % 60 ? ` ${p % 60} phút` : ""}` : `còn ${p} phút`; };

// ---------- thẻ buổi live: dùng ở tab Cài đặt và trang Chuẩn bị buổi ----------
export function TheBuoi({ s, act, doiHieu }) {
  const { projects } = useApp();
  const [card, setCard] = useState(s.card), show = s.show, cu = s.card.at || 0, [ngay, setNgay] = useState(cu ? ngayO(cu) : ""), [gio, setGio] = useState(cu ? gioO(cu) : "");
  const at = ngay && gio ? new Date(`${ngay}T${gio}`).getTime() / 1000 || 0 : 0, d = new Date(at * 1000), con = at - Date.now() / 1000, doi = card.title !== s.card.title || at !== cu, nam = thuNam(), dat = x => { setNgay(x ? ngayO(x) : ""); setGio(x ? gioO(x) : ""); };
  const luu = async e => { e.preventDefault(); const r = await act("live_card", { title: card.title, at }); if (r) { setCard(r); toast(r.at ? `Đã lưu, thẻ Chờ đếm tới ${gioO(r.at)} ${THU[new Date(r.at * 1000).getDay()]}` : "Đã lưu thẻ"); } };
  return <section className="khac"><h2>Thẻ buổi live</h2>
    <form onSubmit={luu}>
      <label className="tb"><b>Tên buổi</b><input maxLength="70" value={card.title} onChange={e => setCard({ ...card, title: e.target.value })} /></label>
      <div className="tb"><b>Bắt đầu</b><div className="luc"><input type="date" aria-label="Ngày bắt đầu" value={ngay} min={ngayO(Date.now() / 1000)} onChange={e => { setNgay(e.target.value); if (!gio) setGio("20:00"); }} /><input type="time" aria-label="Giờ bắt đầu" value={gio} onChange={e => { setGio(e.target.value); if (!ngay) setNgay(ngayO(Date.now() / 1000)); }} /></div></div>
      <div className="tb"><span /><div className="luc2"><p className={at && con <= 0 ? "qua" : "mo"}>{!at ? "Chưa đặt giờ, thẻ ghi “sắp bắt đầu”." : con <= 0 ? "Giờ này đã qua, thẻ ghi “sắp bắt đầu”." : `${THU[d.getDay()]}, ${d.getDate()}/${d.getMonth() + 1} lúc ${gioO(at)} · ${conLai(con)}`}</p>
        <div className="hang">{at !== nam && <button type="button" onClick={() => dat(nam)}>Thứ Năm tới, 20:00</button>}{at > 0 && <button type="button" onClick={() => dat(0)}>Bỏ giờ</button>}<button className={doi ? "pri" : ""} disabled={!doi}>{doi ? "Lưu" : "Đã lưu"}</button></div></div></div></form>
    <div className="tb"><b>Kênh trên thẻ</b><select aria-label="Kênh trên thẻ" value={show.brand} onChange={async e => { if (await act("live_show", { brand: e.target.value }) && doiHieu) doiHieu(); }}>{(projects || []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div></section>;
}

// ---------- thứ đưa lên hình ----------
export function Chen({ show, now, act }) {
  const [t, setT] = useState(""), qr = show.qr > now, gio = show.timer;
  return <section className="chen"><h2>Đưa lên hình</h2><div className="hang">
    <button type="button" aria-pressed={show.step} title="Dải chữ góc dưới: đang làm tới đâu. Mở bài, câu chốt và kết không hiện" onClick={() => act("live_over", { step: !show.step })}>Tên phần</button>
    <button type="button" aria-pressed={qr} onClick={() => act("live_over", { qr: qr ? 0 : 20 })}>{qr ? `Mã QR ${Math.ceil(show.qr - now)}s` : "Mã QR 20s"}</button>
    {gio ? <button type="button" aria-pressed="true" onClick={() => act("live_over", { timer: 0 })}>Gỡ đồng hồ {hms(gio - now)}</button> : <select aria-label="Đồng hồ thử thách" value="" onChange={e => act("live_over", { timer: +e.target.value })}><option value="">Đồng hồ…</option>{[5, 10, 20, 30, 45].map(m => <option key={m} value={m}>{m} phút</option>)}</select>}</div>
    <TheMoi m={show.moi || {}} now={now} act={act} />
    <LichLive show={show} now={now} act={act} />
    <form className="hang" onSubmit={e => { e.preventDefault(); act("live_over", { text: show.text ? "" : t }); }}>{show.text ? <span className="dang">“{show.text}”</span> : <input aria-label="Câu chữ lớn" maxLength="90" placeholder="Câu chữ lớn, ví dụ: 40 CV trong 10 phút" value={t} onChange={e => setT(e.target.value)} />}<button aria-pressed={!!show.text} disabled={!show.text && !t.trim()}>{show.text ? "Gỡ" : "Đưa lên"}</button></form></section>;
}

// Thẻ mời cạnh khung mặt: tự bật mỗi N phút, ở trên hình 14 giây (cùng số với live_show.MOI_DAU / MOI_LAU)
const MOI_DAU = 20, MOI_LAU = 14;
function TheMoi({ m, now, act }) {
  const p = (m.every || 8) * 60, t = now - (m.t0 || now) - MOI_DAU, dang = now - (m.ngay || 0) < MOI_LAU || (m.on && t >= 0 && t % p < MOI_LAU);
  const tiep = !m.on ? null : t < 0 ? -t : p - (t % p);
  return <div className="hang moid">
    <button type="button" aria-pressed={!!m.on} title="Thẻ lời mời (lấy từ hồ sơ dự án) đứng cạnh khung mặt, tự hiện lại theo chu kỳ" onClick={() => act("live_over", { moi: { on: !m.on } })}>{m.on ? "Đang tự hiện lời mời" : "Tự hiện lời mời"}</button>
    <select aria-label="Bao lâu mời một lần" value={m.every || 8} onChange={e => act("live_over", { moi: { every: +e.target.value } })}>{[3, 5, 8, 10, 15, 20].map(x => <option key={x} value={x}>mỗi {x} phút</option>)}</select>
    <button type="button" disabled={dang} onClick={() => act("live_over", { moi: { ngay: 1 } })}>{dang ? "Đang hiện…" : "Mời ngay"}</button>
    {m.on && !dang && tiep != null && <span className="mo">lần tới {hms(tiep)}</span>}</div>;
}

// Thẻ lịch live hằng tuần: chung chu kỳ với thẻ mời. Cả 2 cùng tự hiện thì xen kẽ, lệch nửa chu kỳ (cùng luật với live_show.lich_dang)
function LichLive({ show, now, act }) {
  const l = show.lich || {}, m = show.moi || {}, p = (m.every || 8) * 60, t = now - ((m.on ? m.t0 : l.t0) || now) - MOI_DAU - (m.on ? p / 2 : 0);
  const dang = now - (l.ngay || 0) < MOI_LAU || (l.on && t >= 0 && t % p < MOI_LAU), tiep = t < 0 ? -t : p - (t % p);
  const [sua, setSua] = useState(null), luu = async e => { e.preventDefault(); if (await act("live_over", { lich: sua })) setSua(null); };
  if (sua || !l.t) { const v = sua || l; return <form className="hang moid" onSubmit={luu}>
    {[["t", "Thứ Năm", 24], ["g", "20:00", 16], ["n", "Trên YouTube", 30]].map(([k, vd, max], i) => <input key={k} aria-label={["Ngày live", "Giờ live", "Ghi chú"][i]} placeholder={vd} maxLength={max} value={v[k] || ""} onChange={e => setSua({ t: l.t || "", g: l.g || "", n: l.n || "", ...sua, [k]: e.target.value })} />)}
    <button disabled={!sua || !sua.t.trim()}>Lưu lịch live</button>{l.t && <button type="button" onClick={() => setSua(null)}>Thôi</button>}</form>; }
  return <div className="hang moid">
    <button type="button" aria-pressed={!!l.on} title={`Thẻ "${l.t}, ${l.g}" tự hiện, xen kẽ với thẻ mời`} onClick={() => act("live_over", { lich: { on: !l.on } })}>{l.on ? "Đang tự hiện lịch live" : "Tự hiện lịch live"}</button>
    <button type="button" disabled={dang} onClick={() => act("live_over", { lich: { ngay: 1 } })}>{dang ? "Đang hiện…" : "Hiện ngay"}</button>
    <button type="button" onClick={() => setSua({ t: l.t, g: l.g, n: l.n })}>Sửa</button>
    {l.on && !dang && <span className="mo">lần tới {hms(tiep)}</span>}</div>;
}

// ---------- bình luận ----------
export function BinhLuan({ chat, show, now, act, yt }) {
  const [t, setT] = useState(""), [link, setLink] = useState(""), box = useRef(null), day = useRef(true), q = show.q && show.q.end > now ? show.q : null, roi = new Set(show.asked.map(x => x.id).filter(Boolean));
  useEffect(() => { const e = box.current; if (e && day.current) e.scrollTop = e.scrollHeight; }, [chat.items.length]);
  const len = x => act("live_over", { q: x }), khung = yt && chat.video && chat.state !== "ok";   // API hết hạn mức thì dùng thẳng khung chat của YouTube
  return <section className="bl"><div className="dau"><h2>Bình luận</h2>{chat.viewers != null && <span className="mo">{chat.viewers} người đang xem</span>}</div>
    {q && <div className="dangq"><span><b>{q.n || "Bạn xem hỏi"}</b> {q.t}</span><button type="button" onClick={() => len(null)}>Gỡ</button></div>}
    {khung ? <iframe className="ytchat" title="Bình luận YouTube" src={`https://www.youtube.com/live_chat?v=${chat.video}&embed_domain=${location.hostname}&dark_theme=1`} /> : <div className="ds" ref={box} onScroll={e => { const x = e.currentTarget; day.current = x.scrollHeight - x.scrollTop - x.clientHeight < 40; }}>
      {chat.items.filter(x => !x.me).map(x => <button key={x.id} type="button" className={roi.has(x.id) ? "roi" : ""} title="Bấm để đưa lên hình 25 giây" onClick={() => len({ n: x.n, t: x.t, id: x.id, p: "youtube" })}><b>{x.n}</b> {x.t}</button>)}
      {!chat.items.some(x => !x.me) && <p className="mo">{chat.err ? chat.err : !yt ? "Không phát YouTube nên không có bình luận để đọc." : chat.state === "ok" ? "Đã nối với YouTube, chưa ai bình luận." : "Đang tìm buổi live trên YouTube…"}</p>}</div>}
    {yt && !chat.video && !chat.items.length && <form className="hang" onSubmit={e => { e.preventDefault(); act("live_chatlink", { url: link }); }}><input aria-label="Link buổi live YouTube" placeholder="Live không công khai: dán link YouTube" value={link} onChange={e => setLink(e.target.value)} /><button disabled={!link.trim()}>Lấy chat</button></form>}
    <form className="hang" onSubmit={e => { e.preventDefault(); const m = /^([^:]{2,30}):\s*(.+)$/.exec(t); len(m ? { n: m[1], t: m[2] } : { t }); setT(""); }}><input aria-label="Gõ câu hỏi" placeholder="Đưa câu hỏi lên hình. Tên: câu hỏi" title="Gõ hoặc dán câu hay vào đây, hiện trên hình 25 giây" value={t} onChange={e => setT(e.target.value)} /><button disabled={!t.trim()}>Đưa lên</button></form></section>;
}

// ---------- thiết bị: mỗi thứ 1 hàng (tên, chọn, làm mới). Câu chữ chỉ hiện khi có chuyện ----------
const ST = { den: "Không có hình", dung: "Hình đứng yên" };
export function ThietBi({ gon, micro, cam, tai, children }) {
  const hang = (ten, x) => <div className="tb"><b>{ten}</b><select aria-label={ten} value={x.cur} onChange={e => x.chon(e.target.value)}>{!x.list.some(y => y[0] === x.cur) && <option value={x.cur}>{x.trong}</option>}{x.list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    <button type="button" title={x.goi} aria-label={"Làm mới " + ten.toLowerCase()} onClick={x.moi}>Làm mới</button></div>;
  return <section className="tbi"><h2>Thiết bị</h2>
    {hang("Micro", micro)}
    {!gon && <div className="tb"><span />{micro.vu}<button type="button" aria-pressed={micro.thu} title="Đo thẳng micro trong 30 giây, nói vài câu là thanh phải nhảy" onClick={micro.nghe}>{micro.thu ? "Dừng thử" : "Thử micro"}</button></div>}
    {micro.loi && <p className="loi">{micro.loi[0]}{micro.loi[1] && <button type="button" onClick={micro.loi[1][1]}>{micro.loi[1][0]}</button>}</p>}
    {hang("Máy quay", cam)}
    {ST[cam.st] && <p className="loi">{ST[cam.st]}, bấm Làm mới.</p>}
    {!gon && <div className="tb"><b>Tai nghe</b><div className="hang"><button type="button" title="Nghe được 3 nốt là tai nghe chạy" onClick={tai.phat}>Phát tiếng thử</button><NutNghe n={tai.nghe} /></div></div>}
    {children}</section>;
}

// ---------- mặt trên hình: chỗ đặt, kiểu khung, tên ----------
export function MayQuay({ cam, chinh }) {
  const [mo, setMo] = useState(false), bo = ["82", "cot"].includes(cam.bo) ? cam.bo : "goc";
  // vị trí thật (1920×1080) → % trong khung nhỏ. 8 : 2 có 3 chỗ chồng nhau trong 1 cột nên ô bấm vẽ thấp lại
  const pc = ([x, y, w, h], thap) => thap ? { left: x / 19.2 + "%", width: w / 19.2 + "%", top: (y < 200 ? 14 : y + h > 900 ? 64 : 39) + "%", height: "22%" } : { left: x / 19.2 + "%", top: y / 10.8 + "%", width: w / 19.2 + "%", height: h / 10.8 + "%" };
  const keo = (k, l, min, max, s, f) => <label className="keo">{l}<input type="range" min={min} max={max} step={s} value={cam[k] ?? min} onChange={e => chinh({ [k]: +e.target.value })} /><span>{f(cam[k] ?? min)}</span></label>;
  return <section className="mq"><h2>Mặt trên hình</h2>
    {cam.doc ? <p className="mo">{cam.ip ? "iPad đang dựng dọc: mặt bên trái, iPad bên phải." : "Đang chiếu màn hình dọc: mặt bên trái, màn hình bên phải."}</p> : <>
      <div className="seg" role="group" aria-label="Bố cục">{[["82", "8 : 2"], ["goc", "Góc nhỏ"], ["cot", "Cột lớn"]].map(([k, l]) => <button key={k} type="button" aria-pressed={bo === k} onClick={() => chinh({ bo: k, goc: goc(cam), co: co(cam), vt: vt(cam) })}>{l}</button>)}</div>
      <div className="goc4"><div className="kh" role="group" aria-label="Chỗ đặt mặt">
        {bo !== "goc" && <i style={pc(matBo(cam).scr)} />}
        {bo === "cot" ? <b style={pc(matBo(cam).hop)} /> : Object.entries(bo === "82" ? VT : GOC).map(([k, l]) => <button key={k} type="button" className={kieu(cam) === "tron" ? "tr" : ""} title={l} aria-label={l} aria-pressed={(bo === "82" ? vt(cam) : goc(cam)) === k} style={pc(matBo({ ...cam, bo, [bo === "82" ? "vt" : "goc"]: k }).hop, bo === "82")} onClick={() => chinh(bo === "82" ? { bo, vt: k } : { bo, goc: k, co: co(cam) })} />)}</div>
        <p className="mo">{bo === "82" ? "Mặt đứng riêng, không che màn hình." : bo === "goc" ? "Màn hình kín khung, mặt đè lên góc." : "Mặt to, đứng cột bên phải."}</p></div>
      {bo === "goc" && <div className="seg" role="group" aria-label="Cỡ mặt">{Object.entries(CO).map(([k, [l]]) => <button key={k} type="button" aria-pressed={co(cam) === k} onClick={() => chinh({ bo, goc: goc(cam), co: k })}>{l}</button>)}</div>}</>}
    <div className="tb"><b>Lề nền</b><div className="seg" role="group" aria-label="Lề nền quanh màn hình">{Object.entries(DEM).map(([k, l]) => <button key={k} type="button" aria-pressed={dem(cam) === k} onClick={() => chinh({ dem: k })}>{l}</button>)}</div></div>
    <div className="tb"><b>Khung</b><div className="seg" role="group" aria-label="Kiểu khung mặt">{Object.entries(KIEU).filter(([k]) => !cam.doc || k !== "tron").map(([k, l]) => <button key={k} type="button" aria-pressed={kieu(cam) === k} onClick={() => chinh({ kieu: k })}>{l}</button>)}</div></div>
    <div className="tb"><b>Tên</b><input className="tenm" key={cam.ten || ""} defaultValue={cam.ten || ""} maxLength={24} placeholder="Để trống là ẩn" aria-label="Tên trên khung mặt" onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} onBlur={e => { const v = e.currentTarget.value.trim(); if (v !== (cam.ten || "")) chinh({ ten: v }); }} /></div>
    <details open={mo} onToggle={e => setMo(e.currentTarget.open)}><summary>Phóng, lật gương, khớp tiếng</summary>
      {keo("z1", "Phóng", 1, 2, .05, v => num(v.toFixed(2)) + "x")}
      <div className="hang"><button type="button" aria-pressed={!!cam.g1} onClick={() => chinh({ g1: !cam.g1 })}>Lật gương</button></div>
      {keo("tre", "Tiếng chờ hình", 0, 500, 10, v => v + " ms")}<p className="mo">Máy quay rời (DJI, iPhone, đầu HDMI) thường đưa hình chậm hơn tiếng. Vỗ tay một cái rồi kéo tới khi tiếng khớp.</p></details></section>;
}

// ---------- màn hình được chiếu: sơ đồ đúng vị trí thật trên bàn ----------
export function ManHinh({ list, cur, ban, chon, len, ipads, ipCur, chonIp, doiIp, tieng: [tm, doiTm] }) {
  const L = list.filter(x => x[2]); if (!L.length && !ipads.length) return null;
  const x0 = Math.min(...L.map(x => x[2][0])), y0 = Math.min(...L.map(x => x[2][1])), W = Math.max(...L.map(x => x[2][0] + x[2][2])) - x0, H = Math.max(...L.map(x => x[2][1] + x[2][3])) - y0, co = ipCur || L.some(x => x[0] === cur); if (ipCur) cur = "";
  return <div className="mh"><b>Màn hình được chiếu</b>
    <div className="mhs">
    {L.length > 1 && <div className="so" role="group" aria-label="Chọn màn hình" style={{ aspectRatio: `${W}/${H}`, maxWidth: 88 * W / H }}>{L.map(([id, ten, [x, y, w, h]], i) => { const o = ban[0] >= x && ban[0] < x + w && ban[1] >= y && ban[1] < y + h;
      return <button key={id} type="button" aria-pressed={id === cur} title={ten} style={{ left: (x - x0) / W * 100 + "%", top: (y - y0) / H * 100 + "%", width: w / W * 100 + "%", height: h / H * 100 + "%" }} onClick={() => chon(id)}><span><b>{i + 1}</b>{id === cur && <em>Đang chiếu</em>}{o && <small>Bàn live</small>}</span></button>; })}</div>}
    <div className="ipd">{ipads.map(([id, ten]) => <button key={id} type="button" aria-pressed={id === ipCur} disabled={doiIp} title={id === ipCur ? "Bấm để mở lại hình iPad" : "Khách thấy đúng những gì hiện trên iPad. Xoay ngang hay dọc, bố cục tự đổi theo"} onClick={() => chonIp(id)}><b>{ten}</b>{id === ipCur && <em>Đang chiếu</em>}</button>)}</div>
    </div>
    <p className="mo">{doiIp ? "Đang mở hình iPad…" : ipCur ? (ipads.some(x => x[0] === ipCur) ? "" : "iPad đã rút dây. Cắm lại hoặc chọn màn hình khác.") : !co ? "Màn hình đang chọn đã rút ra. Chọn màn hình khác." : L.length < 2 ? (L[0] || ["", ""])[1] : len ? "Bấm là đổi ngay trên sóng." : (L.find(x => x[0] === cur) || ["", ""])[1]}</p>
    <div className="seg kemt" role="group" aria-label="Tiếng màn hình">{[[false, "Chỉ hình"], [true, "Hình + tiếng"]].map(([k, l]) => <button key={l} type="button" aria-pressed={tm === k} title={k ? "Khách nghe video, Discord và cả chuông tin nhắn đang phát trên " + (ipCur ? "iPad" : "máy Mac") : "Khách chỉ thấy, không nghe tiếng máy"} onClick={() => tm !== k && doiTm()}>{l}</button>)}</div></div>;
}

// ---------- nơi phát ----------
const LINK = { youtube: "https://www.youtube.com/live_dashboard", facebook: "https://www.facebook.com/live/producer" };
const HELP = { youtube: "Mở Phòng điều khiển live của YouTube, chép ô Khoá luồng (Stream key).", facebook: "Mở Live Producer, chọn đúng Trang, chọn Phần mềm phát trực tiếp, chép Khoá luồng. Bật khoá cố định để dùng lại cho các buổi sau." };
export function Dest({ d, live, ready, busy, act, setOn }) {
  const [edit, setEdit] = useState(false), [v, setV] = useState("");
  const save = async e => { e.preventDefault(); if (await act("live_key", { id: d.id, key: v })) { setV(""); setEdit(false); toast(`Đã lưu khoá ${d.name}`); } };
  const st = !d.live ? "" : d.state === "forwarding" ? "ok" : "bad";
  return <div className={"dest " + st}>
    <label className="sw"><input type="checkbox" checked={live ? d.live : d.on} disabled={busy || !d.key || (live && !ready)} onChange={e => setOn(d, e.target.checked)} /><i /><b>{d.name}</b></label>
    <span className="st">{st === "ok" ? `Đang nhận · ${num(d.mbps.toFixed(1))} Mbps` : st === "bad" ? "Đang nối lại…" : !d.key ? "Chưa có khoá" : d.on ? "Sẵn sàng" : "Không phát"}</span>
    {edit ? <form onSubmit={save}>
      <input type="password" autoComplete="off" spellCheck="false" aria-label={"Khoá phát " + d.name} placeholder="Dán khoá luồng" value={v} onChange={e => setV(e.target.value)} />
      <button disabled={!v.trim() || busy}>Lưu</button><button type="button" onClick={() => { setEdit(false); setV(""); }}>Huỷ</button>
      <p>{HELP[d.id]} <a href={LINK[d.id]} target="_blank" rel="noopener noreferrer">Mở trang lấy khoá</a></p>
    </form> : <div className="key">{d.key && <code>{d.key}</code>}{!d.live && <button type="button" className="chu" onClick={() => setEdit(true)}>{d.key ? "Đổi khoá" : "Thêm khoá"}</button>}<a href={LINK[d.id]} target="_blank" rel="noopener noreferrer">Mở {d.name}</a></div>}
  </div>;
}

// ---------- vừa xong ----------
export function VuaXong({ x, act }) {
  const ghi = x.kieu === "ghi";
  return <section className="xong"><div className="dau"><h2>{ghi ? "Vừa ghi xong" : "Vừa xong"} · {hms(x.dur)}</h2>{x.peak > 0 && <span className="mo">đông nhất {x.peak} người</span>}<button type="button" onClick={() => act("live_seen")}>Cất đi</button></div>
    <div className="cot3">
      <div><h3>Chương cho YouTube</h3>{x.chapters ? <><pre>{x.chapters}</pre><div className="hang"><button type="button" className="pri" onClick={() => copy(x.chapters, "chương")}>Chép chương</button>{x.video && <a href={`https://studio.youtube.com/video/${x.video}/edit`} target="_blank" rel="noopener noreferrer">Mở video để dán</a>}</div></> : <p className="mo">Chưa đủ 3 phần để làm chương. Lần sau bấm phím 8 mỗi khi sang phần mới.</p>}</div>
      <div><h3>Đoạn hay bạn đã đánh dấu</h3>{x.hay.length ? <ul>{x.hay.map(([t, l], i) => <li key={i}><b>{t}</b> {l}</li>)}</ul> : <p className="mo">Không có. Bấm phím 9 lúc đang {ghi ? "ghi" : "live"} để đánh dấu.</p>}
        <p className="mo">{ghi ? x.rec ? <>Bản ghi <code>{x.rec}</code> nằm trong thư mục thành phẩm, không có nhạc nền để dễ cắt. Máy không tự cắt bản này.</> : "Không thấy file ghi. Bạn xem lại trong thư mục thành phẩm." : x.rec ? <>Bản ghi <code>{x.rec}</code>. Từ 3 phút trở lên thì <a href="/app/thucchien">Cắt buổi live</a> tự chép lời, che tên và cắt nháp, ưu tiên các đoạn này.</> : "Buổi này không ghi vào máy nên chưa tự cắt được. Tải bản phát lại từ YouTube Studio nếu cần."}</p></div>
      {!ghi && <div><h3>Câu hỏi đã trả lời</h3>{x.hoi.length ? <ul>{x.hoi.map(([t, n, q], i) => <li key={i}><b>{t}</b> {n && n + ": "}{q}</li>)}</ul> : <p className="mo">Chưa có câu nào được đưa lên hình.</p>}</div>}
    </div></section>;
}
