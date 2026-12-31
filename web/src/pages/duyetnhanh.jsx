// Duyệt nhanh bài đăng.
// 21/12/2026, học khung duyệt của Xưởng Sản Xuất: trên = 1 dòng lọc trang · trái = dải ảnh các bài · giữa = ảnh to hết chiều cao · phải = caption + góp ý + nút duyệt ghim đáy, không đổi chỗ giữa các bài.
// 3 cách xem (V): Ảnh to + dải trang · Cả album cùng lúc · Như trên Facebook. Bài của MỌI phiên chat (tools/chatkit.py tat_ca).
// 21/12/2026 (chiều): phần giữa là dòng lướt dọc như Reels. ↑ ↓, lăn chuột hay vuốt = 1 bài; video tới đâu tự phát tới đó, lặp lại; "Tự sang bài" (P) thì hết video / hết album tự qua bài kế.
// 21/12/2026 (tối), sổ duyệt (tools/soduyet.py): bài xếp theo rủi ro Xem hết → Lướt được, chỉ đúng giây có từ khó để bấm nghe, bài đang sửa hiện đang chờ / đang sửa / kẹt, bảng Chất lượng.
// Góp ý gửi thẳng vào đúng phiên đã làm bài đó, Claude sửa xong bài tự quay lại đầu hàng chờ.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem, usePoll } from "../lib/api.js";
import { useApp, useKeys, useTitle } from "../lib/app.jsx";
import { thuocBai } from "../shell/focus.js";
import { toast } from "../lib/toast.js";
import Av from "../shell/Av.jsx";
import "./duyetnhanh.css";

const NHANH = ["Chữ nhiều quá, bớt lại", "Câu mở chưa cuốn, viết lại", "Đơn giản hình hơn", "Chữ to hơn", "Nghe như AI viết, nói tự nhiên hơn", "Đề này chưa hữu ích, đổi đề khác"];
const THU = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"], key = b => b.c + "/" + b.id;
const dm = d => d.slice(8) + "/" + d.slice(5, 7), thu = d => THU[new Date(d + "T12:00:00").getDay()];

export default function DuyetNhanh() {
  useTitle("Duyệt nhanh bài đăng", { noProject: true });
  const [sp, setSp] = useSearchParams(), pj = sp.get("pj") || "", tr = pj ? "" : sp.get("t") || "", phien = sp.get("c") || "", tab = sp.get("x") === "sua" ? "sua" : "cho";
  const { projects } = useApp(), tenPj = pj && (((projects || []).find(p => p.id === pj) || {}).name || "Dự án này");   // pj: kênh chưa nối Trang Facebook, duyệt xong anh tự đăng
  const [D, setD] = useState(null), [cur, setCur] = useState(""), [ks, setKs] = useState({}), [gy, setGy] = useState(""), [sua, setSua0] = useState(null), [busy, setBusy] = useState(false), [het, setHet] = useState(false);
  const [xem, setXem] = useState(() => mem("rr-dn-xem") || "anh"), [bang, setBang] = useState(""), [toc, setToc] = useState(() => +mem("rr-dn-toc") || 1), vd = useRef(null), feed = useRef(null);
  const [tieng, setTieng] = useState(() => mem("rr-dn-tieng") !== "0"), [chan, setChan] = useState(false), [tu, setTu] = useState(() => mem("rr-dn-tu") === "1");   // chan: trình duyệt chưa cho phát có tiếng, chờ anh bấm phím / chuột lần đầu
  const ta = useRef(null), lui = useRef([]), an = useRef(new Set()), nhap = useRef({}), nhapCap = useRef({}), gan = useRef(null), daXem = useRef({});   // lui: bài vừa duyệt để hoàn tác · an: vừa xử lý xong, chờ máy chủ cập nhật · nhap: góp ý gõ dở từng bài
  const load = useCallback(async () => { const r = await api("/api/chat_kit?c=*"); if (r.bai) setD(r); else if (r.error) setD(d => d || { loi: r.error }); }, []);
  useEffect(() => { load(); }, []); usePoll(load, 8000);
  const set = o => { const n = new URLSearchParams(sp); for (const [a, b] of Object.entries(o)) b ? n.set(a, b) : n.delete(a); setSp(n, { replace: true }); };

  const loc = useMemo(() => ((D && D.bai) || []).filter(b => !an.current.has(key(b) + b.ma) && !b.qua && (!phien || b.c === phien)), [D, phien, cur, het]);
  const cho = loc.filter(b => b.st !== "sua"), dang = loc.filter(b => b.st === "sua"), goc = tab === "sua" ? dang : cho;
  // bài kẹt / vừa sửa xong lên đầu, rồi bài cần xem hết, cuối cùng là bài lướt được
  const L = useMemo(() => goc.filter(b => thuocBai(b, tr, pj)).sort((a, b) => hang(a) - hang(b)), [goc, tr, pj]);
  const i = Math.max(0, L.findIndex(b => key(b) === cur)), b = L[i];
  const id = b ? key(b) : "", k = ks[id] || 0, setK = n => setKs(o => ({ ...o, [id]: n }));   // nhớ trang đang xem của từng album
  const setSua = v => { if (v === null || !b || v === b.cap) delete nhapCap.current[id]; else nhapCap.current[id] = v; setSua0(v); };   // caption sửa dở giữ lại khi lỡ lướt đi
  const di = d => { const n = L[i + d]; if (n) setCur(key(n)); };
  useEffect(() => { setSua0(nhapCap.current[id] ?? null); setHet(false); setGy(nhap.current[id] ?? (b && b.st === "sua" ? b.gopy || "" : "")); if (b && cur !== id) setCur(id);
    const n = gan.current, p = n && n.parentElement; if (p) { p.scrollTop += Math.min(0, n.offsetTop - p.scrollTop - 12) || Math.max(0, n.offsetTop + n.offsetHeight - p.scrollTop - p.clientHeight + 12); p.scrollLeft += Math.min(0, n.offsetLeft - p.scrollLeft - 6) || Math.max(0, n.offsetLeft + n.offsetWidth - p.scrollLeft - p.clientWidth + 6); } }, [id]);
  // dòng lướt: đổi bài bằng phím / dải bên trái thì cuộn tới; tay cuộn thì dừng ở đâu là bài đó
  const vi = useRef({}); vi.current = { i, L };
  useLayoutEffect(() => { const f = feed.current; if (!f) return; const y = i * f.clientHeight, xa = Math.abs(f.scrollTop - y);
    if (xa > 2) f.scrollTo({ top: y, behavior: xa > f.clientHeight * 1.6 || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); }, [id, i]);
  useEffect(() => { const f = feed.current; if (!f) return; let t, h = f.clientHeight;
    const dung = () => { const { i, L } = vi.current, x = L[Math.round(f.scrollTop / f.clientHeight)]; if (x && x !== L[i]) setCur(key(x)); };
    const cuon = () => { clearTimeout(t); t = setTimeout(dung, 90); };
    const ro = new ResizeObserver(() => { if (f.clientHeight !== h) { h = f.clientHeight; f.scrollTo({ top: vi.current.i * h, behavior: "instant" }); } });
    f.addEventListener("scroll", cuon, { passive: true }); ro.observe(f); return () => { clearTimeout(t); ro.disconnect(); f.removeEventListener("scroll", cuon); }; }, [!b, !D]);
  useEffect(() => { for (const x of [L[i + 1], L[i + 2], L[i - 1]]) if (x && x.loai !== "video") for (const u of x.media) new Image().src = u; }, [id]);   // nạp sẵn ảnh 2 bài sau: bấm là hiện liền

  const doiXem = v => { setXem(v); mem("rr-dn-xem", v); }, doiToc = () => setToc(t => { const n = t === 1 ? 1.5 : t === 1.5 ? 2 : 1; mem("rr-dn-toc", String(n)); return n; });
  const laNhieu = x => !!x && x.loai !== "video" && x.media.length > 1, kieuCua = x => laNhieu(x) || xem === "fb" ? xem : "anh", nhieu = laNhieu(b), kieu = kieuCua(b);
  const doiTieng = () => { const n = chan || !tieng; setChan(false); setTieng(n); mem("rr-dn-tieng", n ? "1" : "0"); }, doiTu = () => setTu(x => { mem("rr-dn-tu", x ? "0" : "1"); return !x; });
  const ban = !!gy.trim() || sua !== null || bang;   // đang góp ý / sửa caption thì không tự sang bài
  useEffect(() => { if (!chan) return; const f = e => { if (e.key !== "m" && !(e.target.closest && e.target.closest("[data-tieng]"))) setChan(false); }; addEventListener("pointerdown", f, true); addEventListener("keydown", f, true); return () => { removeEventListener("pointerdown", f, true); removeEventListener("keydown", f, true); }; }, [chan]);
  useEffect(() => { if (!tu || !b || b.loai === "video" || ban) return; const t = setTimeout(() => { if (document.activeElement !== ta.current) lat(1); }, 5000); return () => clearTimeout(t); }, [tu, id, k, ban, kieu, L.length]);
  // → lật hết trang trong album rồi sang bài kế; ← ngược lại
  const lat = d => { if (nhieu && kieu !== "ca" && k + d >= 0 && k + d < b.media.length) setK(k + d); else di(d); };
  const goi = async d => { setBusy(true); const r = await api("/api/chat_kit", d); setBusy(false); if (r.error) { toast(r.error, { err: true }); load(); return null; } dispatchEvent(new Event("rr-bai")); return r; };
  const xong = x => { document.activeElement && document.activeElement.blur(); delete nhapCap.current[key(x)]; const n = L[i + 1] || L[i - 1]; an.current.add(key(x) + x.ma); delete nhap.current[key(x)]; setCur(n ? key(n) : ""); setHet(h => !h); setTimeout(load, 300); };
  const hoan = async x => { x = x || lui.current.pop(); if (!x) return toast("Chưa có bài nào để hoàn tác"); lui.current = lui.current.filter(y => y !== x);
    if (await goi({ c: x.c, id: x.id, ...(x.bo ? { lay: true } : { duyet: false }) })) { an.current.delete(key(x) + x.ma); setD(d => d.bai.some(y => key(y) === key(x)) ? { ...d } : { ...d, bai: [{ ...x, st: x.bo ? x.st : "cho" }, ...d.bai] }); set({ x: "", t: tr && tr !== x.trang ? "" : tr }); setCur(key(x)); load(); toast(x.bo ? "Đã lấy lại bài" : "Đã trả về chưa duyệt"); } };
  const duyet = async () => { if (!b || busy || !b.media.length || !(b.trang || pj)) return; const x = b;
    if (sua !== null && sua.trim() !== x.cap && !await goi({ c: x.c, id: x.id, cap: sua })) return;
    const r = await goi(x.st === "cap" ? { c: x.c, id: x.id, capok: true } : { c: x.c, id: x.id, duyet: true, ma: x.ma, ...(x.loai === "video" ? { xem: tyLe(daXem.current[id]) } : {}) }); if (!r) return;
    if (x.st !== "cap") lui.current.push(x); const y = (r.bai || []).find(z => z.id === x.id), g = y && y.gio ? new Date((y.gio + 25200) * 1000).toISOString() : "";
    xong(x); toast(`Đã duyệt${!x.trang ? ", bài nằm trong khay của phiên để bạn tự đăng" : g ? `, dự kiến lên ${g.slice(11, 16)} ${dm(g.slice(0, 10))}` : ""}`, x.st === "cap" ? {} : { action: ["Hoàn tác", () => hoan(x)], ms: 10000 }); };
  const gop = async () => { const t = gy.trim(); if (!b || busy || !t) return; const x = b;
    const g = await goi({ c: x.c, id: x.id, gopy: t }); if (!g) return;
    const r = await api("/api/chat_send", { id: x.c, text: `Sửa bài ${x.id} "${x.t}"${x.media.length > 1 ? `, đang xem ảnh ${k + 1}` : ""}: ${t}${g.lan || ""}` });
    if (r.error) toast("Góp ý đã lưu nhưng chưa gửi được cho Claude: " + r.error, { err: true }); else toast(r.queued ? "Đã gửi. Claude đang bận, làm xong việc này sẽ sửa" : "Đã gửi, Claude đang sửa" + (g.lan ? ". Bài khác có cùng từ cũng được soát" : "")); xong(x); };
  const guiLai = async () => { const x = b, g = await goi({ c: x.c, id: x.id, gopy: x.gopy, lai: 1 }); if (!g) return; const r = await api("/api/chat_send", { id: x.c, text: `Sửa bài ${x.id} "${x.t}": ${x.gopy}\n(Gửi lại vì bài chưa có bản mới trong khay. Đã sửa rồi thì đưa bản mới vào khay.)` });
    if (r.error) toast(r.error, { err: true }); else toast(r.queued ? "Đã xếp vào hàng chờ" : "Đã gửi lại, Claude đang sửa"); load(); };
  const luuCap = async () => { if (sua === null || sua.trim() === b.cap) return setSua(null); if (await goi({ c: b.c, id: b.id, cap: sua })) { await load(); setSua(null); toast("Đã lưu caption"); } };
  // bỏ = đề này viết xàm: ghi sổ, Claude không viết lại đề đó
  const boBai = async () => { if (!b || busy) return; const x = { ...b, bo: 1 }; if (await goi({ c: x.c, id: x.id, bo: true })) { lui.current.push(x); xong(x); toast("Đã bỏ. Claude sẽ không viết lại đề này", { action: ["Hoàn tác", () => hoan(x)], ms: 10000 }); } };

  useKeys("Duyệt nhanh bài đăng", [["↓ / ↑", "Bài sau, bài trước (hoặc lăn chuột)"], ["→ / ←", "Ảnh: lật trang. Video: tua 5 giây"], ["Space", "Dừng / phát tiếp"], ["M", "Bật / tắt tiếng"], ["S", "Tốc độ video 1x, 1,5x, 2x"], ["P", "Tự sang bài khi hết"], ["V", "Đổi cách xem: ảnh, cả album, Facebook"], ["A", "Duyệt, sang bài kế"], ["F", "Viết góp ý"], ["⌘ Enter", "Gửi góp ý"], ["1–6", "Chèn góp ý mẫu"], ["E", "Sửa caption"], ["X", "Đề xàm: bỏ bài, không viết lại đề này"], ["Z", "Hoàn tác duyệt hoặc bỏ"]]);
  const R = useRef({}); R.current = { di, lat, duyet, gop, hoan, luuCap, b, sua, setSua, nhieu, kieu, doiTieng, doiTu, doiToc, boBai };
  const tua = g => { const v = vd.current; if (v && v.duration) v.currentTime = Math.min(v.duration - .1, Math.max(0, v.currentTime + g)); };
  const mau = n => { setGy(g => { const t = g.trim() ? (g.includes(NHANH[n]) ? g : g.trim() + ". " + NHANH[n]) : NHANH[n]; nhap.current[id] = t; return t; }); setTimeout(() => ta.current && ta.current.focus()); };
  useEffect(() => {
    const h = e => { const r = R.current, go = e.target.closest && e.target.closest("input,textarea,[contenteditable]"), c = e.key.toLowerCase();
      if (go) { if (e.key === "Escape") { e.target.blur(); if (r.sua !== null && e.target.dataset.cap) r.setSua(null); }
        if ((c === "arrowdown" || c === "arrowup") && !e.target.value) { e.preventDefault(); e.target.blur(); r.di(c === "arrowdown" ? 1 : -1); return; }   // ô góp ý còn trống: ↑ ↓ vẫn lướt bài
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.target.dataset.cap ? r.luuCap() : r.gop(); } return; }
      if (c === " " && e.target.closest && e.target.closest("button,a,summary")) return;   // Space trên nút / video: để trình duyệt tự xử lý
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || document.querySelector("dialog[open]")) return;
      const f = { j: () => r.di(1), arrowdown: () => r.di(1), k: () => r.di(-1), arrowup: () => r.di(-1), arrowright: () => phimOn(r) ? tua(5) : r.lat(1), arrowleft: () => phimOn(r) ? tua(-5) : r.lat(-1), m: () => r.doiTieng(), p: () => r.doiTu(), z: () => r.hoan(), a: () => { if (!e.repeat) r.duyet(); }, x: () => { if (!e.repeat) r.boBai(); }, f: () => ta.current && ta.current.focus(), e: () => r.b && r.setSua(r.b.cap),
        v: () => doiXem(r.nhieu ? { anh: "ca", ca: "fb", fb: "anh" }[r.kieu] : r.kieu === "fb" ? "anh" : "fb"), s: () => phimOn(r) && r.doiToc(), " ": () => phimOn(r) && vd.current && (vd.current.paused ? vd.current.play() : vd.current.pause()) }[c];
      if (f) { e.preventDefault(); f(); } else if (/^[1-6]$/.test(c) && r.b) { e.preventDefault(); mau(+c - 1); } };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h); }, [id]);

  if (!D) return <div className="pg-dn"><p className="dn-e">Đang tải…</p></div>;
  if (D.loi) return <div className="pg-dn"><p className="dn-e">Chưa mở được danh sách: {D.loi}</p></div>;
  const ket = dang.filter(x => x.dg && x.dg.k === "ket").length, cl = D.cl, rr = b && b.rr;
  const ngay = Object.keys(Object.values(D.ngay)[0] || {}), dem = t => goc.filter(x => x.trang === t).length;
  const thieu = Object.keys(D.trang).reduce((a, t) => a + ngay.filter(d => D.ngay[t][d] < D.can[t]).length, 0), ten = t => (D.trang[t] || "Chưa chọn trang");
  const hetPhim = () => { if (tu && !ban && document.activeElement !== ta.current && L[i + 1]) di(1); else if (vd.current) { vd.current.currentTime = 0; vd.current.play().catch(() => 0); } };
  // 1 bài = 1 khung cao bằng màn; chỉ dựng bài đang xem và 2 bài kề bên cho nhẹ
  const khung = (x, j) => { const on = x === b, n = laNhieu(x), v = kieuCua(x), kx = Math.min(ks[key(x)] || 0, x.media.length - 1);
    if (!x.media.length) return <p className="dn-e">Mất file ảnh</p>;
    const phim = x.loai === "video" ? <Phim xem={daXem.current[key(x)] ||= new Set()} moc={x.rr && x.rr.tu} key={x.media[0]} src={x.media[0]} on={on} vd={vd} toc={toc} cam={!tieng || chan} chan={() => setChan(true)} het={hetPhim} /> : null;
    if (v === "fb") return <div className="dn-fb"><article className="fb">
      <header><Av id={x.trang} name={D.trang[x.trang]} /><div><b>{D.trang[x.trang] || "Chưa chọn trang"}</b><small>Xem trước trên Facebook</small></div></header>
      <Cap s={x.cap} mo={() => setSua(x.cap)} />
      {phim || (n ? <Luoi b={x} k={-1} setK={y => { setK(y); doiXem("anh"); }} /> : <img className="don" src={x.media[0]} alt={x.t} />)}</article></div>;
    if (v === "ca") return <div className="dn-ca" style={{ "--c": cot(x.media.length), "--h": Math.ceil(x.media.length / cot(x.media.length)) }}>{x.media.map((u, y) => <button key={u} type="button" aria-label={"Mở ảnh " + (y + 1)} onClick={() => { setK(y); doiXem("anh"); }}><img src={u} alt={`${x.t}, ảnh ${y + 1}`} /></button>)}</div>;
    return <div className="dn-to">{phim || <img className="to" src={x.media[kx]} alt={`${x.t}, ảnh ${kx + 1}`} onClick={() => n && lat(1)} />}
      {n && <div className="dn-dai" role="group" aria-label="Trang trong album">{x.media.map((u, y) => <button key={u} type="button" aria-pressed={y === kx} aria-label={"Xem ảnh " + (y + 1)} onClick={() => setK(y)}><img src={u} alt="" /><i>{y + 1}</i></button>)}</div>}</div>; };
  return <div className="pg-dn" onClick={e => { const n = document.activeElement; if (e.detail && n && n.tagName === "BUTTON") n.blur(); }}>
    <header className="dn-t">
      <div className="dn-seg" role="group" aria-label="Nhóm bài">{[["cho", "Chờ duyệt", cho.length], ["sua", "Đang sửa", dang.length]].map(([v, l, n]) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => set({ x: v === "sua" ? v : "" })}>{l} <i>{n}</i>{v === "sua" && ket > 0 && <em>{ket} kẹt</em>}</button>)}</div>
      <div className="dn-loc" role="group" aria-label="Lọc theo trang"><button type="button" aria-pressed={!tr && !pj} onClick={() => set({ t: "", pj: "" })}>Mọi trang</button>{pj && <button type="button" aria-pressed="true" onClick={() => set({ pj: "" })}>{tenPj} <i>{L.length}</i></button>}
        {Object.keys(D.trang).filter(t => dem(t) || tr === t).map(t => <button key={t} type="button" aria-pressed={tr === t} onClick={() => set({ t: tr === t ? "" : t, pj: "" })}>{ten(t)} <i>{dem(t)}</i></button>)}</div>
      {phien && <button type="button" className="dn-ph" title="Đang chỉ xem bài của 1 phiên" onClick={() => set({ c: "" })}>1 phiên ×</button>}
      {cl && cl.duyet > 0 && <button type="button" className="dn-bn" aria-expanded={bang === "cl"} title="Bài qua ngay lần đầu, 7 ngày gần nhất" onClick={() => setBang(x => x === "cl" ? "" : "cl")}>Qua lần đầu {Math.round(cl.dau / cl.duyet * 100)}%</button>}
      <button type="button" className={"dn-bn" + (thieu ? " it" : "")} aria-expanded={bang === "lich"} onClick={() => setBang(x => x === "lich" ? "" : "lich")}>{thieu ? `Lịch thiếu ${thieu} chỗ` : "Lịch đủ bài"}</button>
      {bang === "cl" && <><div className="dn-x" onClick={() => setBang("")} /><ChatLuong cl={cl} /></>}
      {bang === "lich" && <><div className="dn-x" onClick={() => setBang("")} /><div className="dn-bang"><table className="dn-n"><caption>Số bài mỗi ngày, đỏ là còn thiếu</caption><thead><tr><th scope="col">Trang</th>{ngay.map(d => <th key={d} scope="col" title={dm(d)}>{thu(d)}<small>{d.slice(8)}</small></th>)}</tr></thead>
        <tbody>{Object.keys(D.trang).map(t => <tr key={t}><th scope="row">{ten(t)}</th>
          {ngay.map(d => { const n = D.ngay[t][d], c = D.can[t]; return <td key={d} className={n >= c ? "du" : n ? "it" : "khong"} title={`${ten(t)}, ${dm(d)}: ${n}/${c} bài`}>{n}</td>; })}</tr>)}</tbody></table></div></>}
    </header>
    {!b ? <main className="dn-e"><h1>{tab === "sua" ? "Không có bài nào đang sửa" : tr || pj ? `${tenPj || D.trang[tr]} hết bài chờ duyệt` : "Hết bài chờ duyệt"}</h1><p>{(tr || pj) && goc.length ? <button type="button" onClick={() => set({ t: "", pj: "" })}>Xem {goc.length} bài của trang khác</button> : "Bài mới Claude làm xong sẽ tự hiện ở đây."}</p></main> : <>
      <nav className="dn-l" aria-label="Hàng chờ">{L.map(x => <button key={key(x)} type="button" ref={x === b ? gan : null} aria-current={x === b} aria-label={x.t} title={`${x.t} · ${ten(x.trang)}${x.gopy0 ? " · vừa sửa theo góp ý" : ""}`} onClick={() => setCur(key(x))}>
        {x.media[0] ? x.loai === "video" ? <video src={x.media[0] + "#t=0.3"} muted playsInline preload="metadata" /> : <img src={x.media[0]} alt="" loading="lazy" /> : null}
        {(x.gopy0 || x.st === "cap") && <span className="moi" />}{x.loai === "video" ? <i>▶</i> : x.media.length > 1 ? <i>{x.media.length}</i> : null}</button>)}</nav>
      <main className="dn-m" aria-label={b.t}>
        <div className="dn-mt"><div className="dn-seg" role="group" aria-label="Cách xem">{[["anh", b.loai === "video" ? "Video" : "Ảnh"], ...(nhieu ? [["ca", `Cả ${b.media.length} ảnh`]] : []), ["fb", "Facebook"]].map(([v, l]) => <button key={v} type="button" aria-pressed={kieu === v} onClick={() => doiXem(v)}>{l}</button>)}</div>
          {b.loai === "video" && <button type="button" className="dn-toc" title="Tốc độ phát (S)" onClick={doiToc}>{String(toc).replace(".", ",")}x</button>}
          {b.loai === "video" && <button type="button" className="dn-toc" title="Bật / tắt tiếng (M)" aria-pressed={tieng && !chan} onClick={doiTieng} data-tieng="1">{tieng && !chan ? "Có tiếng" : "Bật tiếng"}</button>}
          <button type="button" className="dn-toc" title="Hết video hoặc hết album thì tự qua bài kế (P)" aria-pressed={tu} onClick={doiTu}>Tự sang bài</button>
          <span className="dn-k">{nhieu && kieu === "anh" ? `Ảnh ${k + 1}/${b.media.length}` : ""}</span>
          <div className="dn-nav"><button type="button" aria-label="Bài trước" title="Bài trước (↑)" disabled={!i} onClick={() => di(-1)}>↑</button><span>{i + 1}/{L.length}</span><button type="button" aria-label="Bài sau" title="Bài sau (↓)" disabled={i >= L.length - 1} onClick={() => di(1)}>↓</button></div></div>
        <div className="dn-f" ref={feed}>{L.map((x, j) => <section key={key(x)} aria-label={x.t} inert={x !== b}>{Math.abs(j - i) < 2 && khung(x, j)}</section>)}</div>
      </main>
      <aside className="dn-r">
        <div className="dn-doc">
          <div className="dn-ai"><Av id={b.trang} name={ten(b.trang)} /><span>{ten(b.trang)}</span></div>
          <h1>{b.t}</h1>
          {tab === "sua" && b.dg && <div className={"dn-dg " + b.dg.k}><span>{b.dg.s}</span>{b.dg.k === "ket" && <button type="button" disabled={busy} onClick={guiLai}>Gửi lại</button>}{b.dg.k === "anh" && <a href={"/app/chat?c=" + b.c}>Mở để thu</a>}</div>}
          {tab !== "sua" && rr && <div className={"dn-rr " + rr.muc}><b title={rr.cc}>{rr.muc === "ky" ? b.loai === "video" ? "Nghe hết" : "Xem kỹ" : "Lướt được"}</b><span>{rr.ly.filter(x => x !== "Có từ khó đọc").join(" · ") || "Concept đã ổn, không có chỗ nghi"}</span></div>}
          {rr && rr.tu.length > 0 && <div className="dn-tk" role="group" aria-label="Từ khó, bấm để nghe">{rr.tu.map(t => <button key={t.chu} type="button" className={t.sai ? "sai" : ""} title={t.sai ? `Máy nghe ra «${t.sai}»` : "Từ này từng bị đọc sai, bấm để nghe. Bấm nữa: chỗ kế tiếp"} onClick={() => { const v = vd.current; if (!v) return; const s = t.s.find(z => z > v.currentTime + .3) ?? t.s[0]; v.currentTime = s; v.play().catch(() => 0); }}>{t.sai ? "Nghi sai: " : ""}{t.chu} <i>{phut(t.s[0])}{t.s.length > 1 ? ` +${t.s.length - 1}` : ""}</i></button>)}</div>}
          {b.gopy0 && <p className="dn-g0"><b>Bạn đã góp ý:</b> {b.gopy0}</p>}
          {b.cua && <p className="dn-lu">Phải lên trong {b.cua}.</p>}
          {b.luuy && <p className="dn-lu">{b.luuy}</p>}
          {b.kho && b.kho.length > 0 && <details className="dn-kho" key={id}><summary>Caption có {b.kho.length} chỗ khó đọc</summary>{b.kho.map(x => <p key={x}>{x}</p>)}<button type="button" onClick={() => { const t = "Viết lại caption cho gần gũi, dễ hiểu: " + b.kho.join("; "); setGy(t); nhap.current[id] = t; ta.current && ta.current.focus(); }}>Chép vào góp ý</button></details>}
          {!b.trang && !pj && !Object.keys(D.trang).length && <div className="dn-tr"><p>Chưa nối Trang nào. <a href="/app/connect" style={{ color: "var(--acc)" }}>Nối Trang</a>, hoặc duyệt bài này trong <a href={"/app/chat?c=" + b.c} style={{ color: "var(--acc)" }}>phiên chat</a>.</p></div>}
          {!b.trang && (pj || Object.keys(D.trang).length > 0) && <div className="dn-tr"><p>{pj ? "Kênh này bạn tự đăng. Muốn lên Trang khác thì chọn:" : "Đăng ở trang nào?"}</p>{Object.entries(D.trang).map(([t, l]) => <button key={t} type="button" disabled={busy} onClick={async () => { if (await goi({ c: b.c, id: b.id, trang: t })) load(); }}>{l}</button>)}</div>}
          {sua === null ? <button type="button" className="dn-cap" title="Bấm để sửa caption (E)" onClick={() => setSua(b.cap)}>{b.cap || "Chưa có caption, viết ngay"}</button>
            : <div className="dn-sc"><textarea data-cap="1" autoFocus value={sua} rows={14} aria-label="Caption" onChange={e => setSua(e.target.value)} /><div><button type="button" className="pri" disabled={busy} onClick={luuCap}>Lưu caption</button><button type="button" onClick={() => setSua(null)}>Thôi</button></div></div>}
        </div>
        <div className="dn-day">
          <div className="dn-mau">{NHANH.map((t, n) => <button key={t} type="button" title={`${t} (phím ${n + 1})`} onClick={() => mau(n)}>{NGAN[n]}</button>)}</div>
          <textarea id="dn-gy" ref={ta} rows={2} value={gy} aria-label="Góp ý" placeholder={nhieu && kieu === "anh" ? `Góp ý ảnh ${k + 1} (F)` : "Góp ý (F)"} onChange={e => { setGy(e.target.value); nhap.current[id] = e.target.value; }} />
          <div className="dn-2"><button type="button" className="dn-gui" title="⌘ Enter" disabled={busy || !gy.trim() || (tab === "sua" && gy.trim() === b.gopy)} onClick={gop}>Gửi góp ý</button>
            {tab !== "sua" && <button type="button" className="dn-ok" disabled={busy || !(b.trang || pj) || !b.media.length} onClick={duyet}>{b.st === "cap" ? "Dùng caption này" : "Duyệt"} <kbd>A</kbd></button>}</div>
          <div className="dn-it"><button type="button" onClick={() => hoan()}>Hoàn tác <kbd>Z</kbd></button><a href={"/app/chat?c=" + b.c} title={b.phien}>Mở phiên chat</a><button type="button" disabled={busy} title="Đề này viết xàm: bỏ bài và không viết lại" onClick={boBai}>Đề xàm, bỏ <kbd>X</kbd></button></div>
          {D.on[b.trang] && tab !== "sua" && <p className="dn-lu">Tự động đăng đang bật: duyệt xong 10 phút là máy có thể hẹn lên Facebook.</p>}
        </div>
      </aside></>}
  </div>;
}

const hang = x => x.dg && x.dg.k === "ket" ? 0 : x.gopy0 ? 1 : !x.rr || x.rr.muc === "ky" ? 2 : 3;
const tyLe = s => s && s.dai ? Math.min(100, Math.round(s.size / Math.max(1, Math.floor(s.dai)) * 100)) : 0;   // % số giây đã phát qua
const phimOn = r => !!r.b && r.b.loai === "video";
const NGAN = ["Bớt chữ", "Câu mở", "Đơn giản hình", "Chữ to hơn", "Bớt giọng AI", "Đổi đề"];   // nhãn ngắn của NHANH
const cot = n => n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : n <= 8 ? 4 : 5;   // số cột khi xem cả album
/* caption gập như Facebook: thấy đúng phần người đọc thấy trước khi bấm Xem thêm */
function Cap({ s, mo }) {
  const [m, setM] = useState(false), d = (s || "").split("\n"), dai = s && (s.length > 220 || d.length > 5);
  const ng = dai && !m ? d.slice(0, 4).join("\n").slice(0, 200).replace(/[\s.,]+$/, "") : s;
  if (!s) return <p className="cap"><button type="button" onClick={mo}>Chưa có caption, viết ngay</button></p>;
  return <div className="cap">{ng.split(/(#[\p{L}\d_]+|https?:\/\/\S+)/u).map((x, i) => i % 2 ? <span key={i}>{x}</span> : x)}{dai && !m && <>… <button type="button" onClick={() => setM(true)}>Xem thêm</button></>}</div>;
}
/* lưới album đúng kiểu Facebook cắt: 3 ảnh theo hướng ảnh đầu, từ 5 ảnh là 2 to + 3 nhỏ */
function Luoi({ b, k, setK }) {
  const [doc, setDoc] = useState(true), n = b.media.length;
  return <div className={"lu " + (n >= 5 ? "n5" : n === 2 ? "n2" : doc ? "doc" : "ngang")}>{b.media.slice(0, 5).map((u, i) => <button key={u} type="button" aria-pressed={i === k} aria-label={"Xem ảnh " + (i + 1)} onClick={() => setK(i)}>
    <img src={u} alt="" onLoad={i ? undefined : e => setDoc(e.target.naturalWidth < e.target.naturalHeight)} />{i === 4 && n > 5 && <i>+{n - 5}</i>}</button>)}</div>;
}
/* video trong dòng lướt: tới lượt là phát từ đầu, qua bài khác là dừng. Bấm vào hình = dừng / phát, kéo vạch dưới = tua */
function Phim({ src, on, vd, toc, cam, chan, het, xem, moc }) {
  const r = useRef(null), bar = useRef(null), gio = useRef(null), [nghi, setNghi] = useState(false), [dai, setDai] = useState(0);
  useEffect(() => { const v = r.current; if (!on) { v.pause(); return; } vd.current = v; if (v.currentTime > .2) v.currentTime = 0;
    v.play().catch(e => { if (e.name === "NotAllowedError") { v.muted = true; chan(); v.play().catch(() => 0); } });
    return () => { v.pause(); if (vd.current === v) vd.current = null; }; }, [on]);
  useEffect(() => { r.current.muted = cam; }, [cam]); useEffect(() => { r.current.playbackRate = toc; }, [toc, on]);
  useEffect(() => { if (!on) return; let f; const ve = () => { const v = r.current; if (v && v.duration) { bar.current.style.setProperty("--p", v.currentTime / v.duration); gio.current.textContent = phut(v.currentTime) + " / " + phut(v.duration); } f = requestAnimationFrame(ve); }; ve(); return () => cancelAnimationFrame(f); }, [on]);
  const keo = e => { const v = r.current, q = bar.current.getBoundingClientRect(); if (v.duration) v.currentTime = Math.min(v.duration - .1, Math.max(0, (e.clientX - q.left) / q.width) * v.duration); };
  return <div className="dn-ph2"><video ref={r} src={src} playsInline preload="auto" onLoadedMetadata={e => { e.target.playbackRate = toc; }} onPlay={() => setNghi(false)} onPause={e => setNghi(!e.target.ended)} onEnded={het} onTimeUpdate={e => { const v = e.target; if (!v.paused && v.duration) { xem.dai = v.duration; xem.add(Math.floor(v.currentTime)); if (v.duration !== dai) setDai(v.duration); } }} onClick={e => e.target.paused ? e.target.play() : e.target.pause()} />
    {on && nghi && <span className="nghi" aria-hidden="true">▶</span>}<span className="gio" ref={gio} />
    <div className="vach" ref={bar} title="Kéo để tua" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); keo(e); }} onPointerMove={e => e.buttons && keo(e)}><i />{dai > 0 && (moc || []).flatMap(t => t.s.map(s => <u key={t.chu + s} className={t.sai ? "sai" : ""} style={{ left: (s + .8) / dai * 100 + "%" }} />))}</div></div>;
}
const phut = t => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
/* Chất lượng 7 ngày: hai số quyết định có nên tăng bài chưa, rồi concept nào đã lướt được, từ nào còn phải nghe */
function ChatLuong({ cl }) {
  const L = cl.cc.filter(c => c.duyet > 2), co = L.some(c => c.v !== null), chua = L.filter(c => c.sach < cl.chin), roi = L.filter(c => c.sach >= cl.chin), v = c => c.v === null ? "chờ" : c.v.toLocaleString("vi-VN");
  const hang = c => <tr key={c.t}><th scope="row">{c.t}</th><td>{c.dau}/{c.duyet}</td><td className={c.sach >= cl.chin ? "du" : ""}>{c.sach >= cl.chin ? "Lướt được" : `${c.sach}/${cl.chin}`}</td>{co && <td title={c.nv ? `Trung vị ${c.nv} bài đã lên đủ 7 ngày` : "Chưa có bài nào lên đủ 7 ngày"}>{v(c)}</td>}</tr>;
  return <div className="dn-bang cl"><div className="so"><p><b>{Math.round(cl.dau / cl.duyet * 100)}%</b>qua ngay lần đầu<small>{cl.dau}/{cl.duyet} bài, 7 ngày</small></p><p><b className={cl.lap ? "it" : ""}>{cl.lap}</b>lần nhắc lại từ cũ<small>đích là 0</small></p><p><b>{cl.xem === null ? "–" : cl.xem + "%"}</b>video nghe trước khi duyệt<small>{cl.xem === null ? "bắt đầu đo từ hôm nay" : "trung vị"}</small></p></div>
    <h2>Từ khó đọc</h2><p className="tk">{cl.tu.map(t => <span key={t.chu} className={t.sach >= cl.sachtu ? "du" : ""} title={`Bị chê ${t.lan} lần, ổn ${t.sach}/${cl.sachtu} bài gần đây`}>{t.chu} <i>{t.sach}/{cl.sachtu}</i></span>)}</p>
    <table><thead><tr><th scope="col">Concept</th><th scope="col">Qua lần đầu</th><th scope="col">Sạch liền</th>{co && <th scope="col">Lượt xem</th>}</tr></thead><tbody>{chua.map(hang)}{roi.map(hang)}</tbody></table>
    {!co && <small>Lượt xem theo concept sẽ hiện khi có bài lên đủ 7 ngày.</small>}</div>;
}
