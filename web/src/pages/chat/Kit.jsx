// Tab Bài đăng (17/12/2026): 2 chặng. "Chưa duyệt" chỉ có ảnh / video + góp ý. "Đã duyệt" mới có trang, giờ, caption: hàng chờ theo nhịp đăng của từng trang.
// 21/12/2026 (chiều): 3 quyết định, mỗi cái 1 phím, không hỏi lại, bấm nhầm thì Z. A = Duyệt · F = Góp ý (gửi thẳng cho Claude) · X = Đề xàm: bỏ bài, ghi sổ để không ai viết lại đề đó (tools/soduyet.py).
// 23/12/2026: chặng Đã duyệt xếp theo việc: cần anh xem → chờ tới lượt → đã hẹn → đã đăng. 1 bộ lọc chung mọi trang, cài đặt gập còn 1 dòng, mở 1 bài thì thanh trên và thanh đáy giống chặng Chưa duyệt.
// 24/12/2026: tài nguyên để đăng mới cần duyệt, tài nguyên xem trước / kiểm tra thì không. Mục có kt = Xem thử: tab riêng, gom theo việc, không đếm, không duyệt, đổi loại được 2 chiều.
// Trang nào anh bật "Tự động đăng" thì máy chủ tự gửi lịch lên Facebook (tools/chatkit.py, watch + chay). Tắt thì không gửi gì.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, esc, mem, usePoll } from "../../lib/api.js";
import { useKeys } from "../../lib/app.jsx";
import Trong from "./Trong.jsx";
import { ask, toast } from "../../lib/toast.js";
import Tep, { BiaTep, Phong, anhCua } from "./Tep.jsx";

const ST = { cho: "Chờ duyệt", sua: "Đang sửa theo góp ý" }, THU = ["CN", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const p2 = n => String(n).padStart(2, "0"), VN = 7 * 3600;   // luôn là giờ Việt Nam, dù máy ở múi giờ nào
const vn = at => new Date((at + VN) * 1000);
const gio = at => { const d = vn(at); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())} ${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}`; };
const ngay = at => { const d = vn(at); return `${THU[d.getUTCDay()]}, ${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}`; };
const tt = b => b.loai === "tep" ? "Đã duyệt" : b.len ? "Đã đăng" : b.st === "ok" ? (b.gio * 1000 < Date.now() ? "Tới giờ, máy đang kiểm bài đã lên chưa" : "Đã hẹn trên Facebook") : b.st === "dang" ? "Đang gửi lên Facebook" : b.thieu || "Chờ đăng";
const Lk = ({ b, ngan }) => b.len ? <a className="klk" href={b.len} target="_blank" rel="noreferrer">{ngan ? "Xem bài ↗" : "Xem bài trên Facebook ↗"}</a>
  : b.mbs ? <a className="klk" href={b.mbs} target="_blank" rel="noreferrer">{ngan ? "Lịch hẹn ↗" : "Xem lịch hẹn trong Meta Business Suite ↗"}</a> : null;
const iso = at => at ? vn(at).toISOString().slice(0, 16) : "", unix = s => s ? Date.parse(s + ":00Z") / 1000 - VN : 0;
// Nhãn loại bài (18/12, anh cần phân biệt nhanh): VIDEO tím, POST lime.
const Loai = ({ b }) => b.loai === "tep" ? <span className="klo tp">{b.xem ? b.xem.duoi : "TỆP"}</span> : b.loai === "video" ? <span className={"klo " + (b.kt ? "tp" : "vd")}>VIDEO</span> : b.kt ? <span className="klo tp">ẢNH</span> : <span className="klo">POST</span>;
const Nho = ({ b }) => !b.media.length ? <span className="kx">Mất file</span> : b.loai === "tep" ? <BiaTep b={b} /> : b.loai === "video" ? <video src={b.media[0] + "#t=0.01"} muted playsInline preload="metadata" /> : <img src={b.media[0]} alt="" loading="lazy" />;

export default function Kit({ cid, kit, busy, onSent, onAsk }) {
  const [D, setD] = useState(null), [id, setId] = useState(""), [tab, setTab] = useState(""), [loc, setLoc] = useState(""), [tr, setTr] = useState("");   // loc, tr: lọc việc và trang ở Đã duyệt, giữ khi mở 1 bài rồi quay lại
  const lan = useRef(0), dangTai = useRef(false);   // lan: mỗi lần anh bấm thì tăng, câu trả lời cũ về muộn bị bỏ · dangTai: lượt hỏi trước chưa xong thì không hỏi chồng
  const load = useCallback(async () => { if (dangTai.current) return; dangTai.current = true; const n = lan.current; try { const r = await api("/api/chat_kit?c=" + cid); if (r.bai && n === lan.current) setD(r); } finally { dangTai.current = false; } }, [cid]);
  useEffect(() => { load(); }, [kit && kit.n, kit && kit.cho, busy]);
  usePoll(load, 3000);
  const [tin, setTin] = useState(null), tg = useRef(0), bao = (s, i) => { clearTimeout(tg.current); setTin({ s, i }); tg.current = setTimeout(() => setTin(null), 8000); };   // 1 dòng báo trong khay, không dùng thông báo góc: nó che đúng 3 nút
  useEffect(() => () => clearTimeout(tg.current), []);
  const lui = useRef([]), hop = useRef(null), ph = useRef({}), nhap = useRef({});   // lui: việc vừa làm để hoàn tác · ph: phím của bài đang mở · nhap: góp ý gõ dở từng bài
  useKeys("Khay bài đăng", [["Enter", "Mở bài đầu tiên của danh sách"], ["A", "Duyệt, qua bài kế"], ["F", "Viết góp ý"], ["⌘ Enter", "Gửi góp ý cho Claude, qua bài kế"], ["X", "Đề xàm: bỏ bài, không viết lại đề này"], ["Z", "Hoàn tác duyệt hoặc bỏ"], ["↓ / ↑", "Bài sau, bài trước"], ["→ / ←", "Lật ảnh trong album"], ["C", "Hiện / ẩn caption"], ["Esc", "Rời ô gõ, về danh sách"]]);
  useEffect(() => { const e = document.activeElement; if (id && hop.current && !(e && /^(INPUT|TEXTAREA)$/.test(e.tagName) && e.value.trim())) hop.current.focus({ preventScroll: true }); }, [id]);   // mở bài là phím ăn liền; đang gõ dở tin nhắn thì không giật con trỏ
  useEffect(() => { const h = e => { const g = e.target.closest && e.target.closest("input,textarea,select,[contenteditable]"), c = e.key.toLowerCase(), p = ph.current;
    if (g && !(hop.current && hop.current.contains(g))) return;   // đang gõ tin nhắn cho Claude
    if (e.isComposing || document.querySelector("dialog[open]")) return;
    if (g) { if (c === "escape") { e.preventDefault(); hop.current.focus({ preventScroll: true }); } else if (c === "enter" && (e.metaKey || e.ctrlKey) && g.dataset.gop && p.gop) { e.preventDefault(); p.gop(); } return; }
    if (e.metaKey || e.ctrlKey || e.altKey || (c === "enter" && e.target.closest && e.target.closest("button,a,summary,tr"))) return;
    const f = { a: p.duyet, f: p.viet, x: p.bo, c: p.cap, z: p.hoan, enter: p.mo, escape: p.ve, arrowdown: p.sau, j: p.sau, arrowup: p.truoc, k: p.truoc, arrowright: p.phai, arrowleft: p.trai }[c];
    if (f) { e.preventDefault(); if (!e.repeat || c.startsWith("arrow")) f(); } };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h); }, []);
  ph.current = {};
  if (!D) return <section className="rec kit"><p className="none">Đang mở khay…</p></section>;
  if (!D.bai.length && !(D.bo || []).length) return <section className="rec kit"><Trong k="bai" h="Chưa có bài nào" p="Ảnh, video, PDF, Word, Excel, slide, âm thanh làm xong sẽ vào đây để bạn xem và duyệt." nut={[["Nhờ làm bài ảnh", () => onAsk("Làm cho mình 1 bài ảnh về: ")]]} /></section>;
  const xt = xepXem(D.bai.filter(x => x.kt)), chua = D.bai.filter(x => !x.kt && (x.st === "cho" || x.st === "sua")), roi = D.bai.filter(x => !x.kt && !chua.includes(x)), t = tab || (chua.length ? "chua" : xt.length && !roi.length ? "xem" : "roi"), b = D.bai.find(x => x.id === id);
  const goi = async d => { const n = ++lan.current, r = await api("/api/chat_kit", { c: cid, ...d }); if (r.error || !r.bai) { toast(r.error || "Chưa lưu được", { err: true }); lan.current++; load(); return null; } if (n === lan.current) setD(r); return r; };
  const gui = (x, d) => goi({ id: x.id, ma: x.ma, ...d });
  const sang = r => { const i = r.bai.findIndex(x => x.id === id), k = [...r.bai.slice(i + 1), ...r.bai.slice(0, Math.max(i, 0))].find(x => x.st === "cho"); setId(k ? k.id : ""); if (!k) setTab(""); };
  const ve = () => setId("");
  const duyetNgay = async x => {   // qua bài kế ngay, lưu ở phía sau; lỗi thì mở lại đúng bài đó
    const r = { ...D, bai: D.bai.map(y => y.id === x.id ? { ...y, st: "duyet" } : y) }; setD(r); sang(r);
    lui.current.push({ x, k: "duyet" }); bao("Đã duyệt", x);
    if (!await gui(x, { duyet: true })) { bot(x.id); setTab("chua"); setId(x.id); } };
  const bot = i => { lui.current = lui.current.filter(y => y.x.id !== i); };
  const boNgay = async x => {   // đề xàm: qua bài kế liền, không hỏi lại
    const o = D.bai.findIndex(y => y.id === x.id), r = { ...D, bai: D.bai.map(y => y.id === x.id ? { ...y, st: "bo" } : y) }; if (x.kt) { const v = xt.indexOf(x), k = xt[v + 1] || xt[v - 1]; setId(k ? k.id : ""); } else sang(r); setD({ ...r, bai: r.bai.filter((_, j) => j !== o), bo: [{ ...x }, ...(D.bo || [])] });
    lui.current.push({ x, k: "bo" }); bao(x.kt ? "Đã bỏ khỏi khay" : "Đã bỏ, Claude sẽ không viết lại đề", x);
    if (!await gui(x, { bo: true })) { bot(x.id); setTab("chua"); setId(x.id); } };
  const hoan = async i => { const y = i ? lui.current.find(z => z.x.id === i) : lui.current[lui.current.length - 1]; if (!y) return bao("Chưa có gì để hoàn tác"); bot(y.x.id);
    if (await gui(y.x, y.k === "bo" ? { lay: true } : { duyet: false })) { setTab(""); setId(y.x.id); bao(y.k === "bo" ? "Đã lấy lại bài" : "Đã trả về chưa duyệt"); } };
  const gopNgay = async (x, t, k) => { const g = await gui(x, { gopy: t }); if (!g) return false; delete nhap.current[x.id]; if (!x.kt) sang(g);
    const r = await api("/api/chat_send", { id: cid, text: `Sửa bài ${x.id} "${x.t}"${anhCua(x).length > 1 ? `, đang xem ${x.loai === "tep" ? (x.xem.nhan ? "bản " + x.xem.nhan[k] : `trang ${k + 1}`) : `ảnh ${k + 1}`}` : ""}: ${t}${g.lan || ""}` });
    if (r.error) toast("Góp ý đã lưu nhưng chưa gửi được cho Claude: " + r.error, { err: true }); else bao(r.queued ? "Đã gửi góp ý, Claude làm xong việc đang chạy sẽ sửa" : "Đã gửi góp ý, Claude đang sửa"); onSent && onSent(); return true; };
  const doiLoai = async (x, kt) => { if (!await gui(x, { kt })) return; bot(x.id); setTab(kt ? "xem" : "chua"); bao(kt ? "Đã chuyển sang Xem thử, không cần duyệt" : "Đã chuyển sang bài để đăng, chờ bạn duyệt"); };
  const coTr = [...new Set(roi.map(khoaTr))], tr1 = coTr.includes(tr) ? tr : "", trongTr = roi.filter(x => !tr1 || khoaTr(x) === tr1), hang = xepHang(trongTr.filter(x => !loc || nhomOf(x) === loc));
  const day = b && b.kt ? xt : b && chua.includes(b) ? chua : b && !hang.includes(b) ? xepHang(roi) : hang, vt = b ? day.indexOf(b) : -1, di = d => { const n = day[vt + d]; if (n) setId(n.id); };
  ph.current = b ? { ve, sau: () => di(1), truoc: () => di(-1), hoan: () => hoan() } : { hoan: () => hoan(), mo: () => { const x = t === "chua" ? chua.find(y => y.st === "cho") || chua[0] : t === "xem" ? xt[0] : t === "roi" ? hang[0] : null; if (x) setId(x.id); } };
  const xuLy = async (x, d, s) => { const con = xepHang(roi).filter(y => nhomOf(y) === "xem" && y.id !== x.id), r = await gui(x, d); if (!r) return; bao(s); if (id) { const y = r.bai.find(z => z.id === x.id); if (y && nhomOf(y) !== "xem") setId(con[0] ? con[0].id : ""); } };   // xử lý xong 1 việc thì qua việc kế
  const dong = tin && <p className="ktin" role="status"><span>{tin.s}{tin.i && <>: <b>{tin.i.t.split(" · ").pop()}</b></>}</span>{tin.i && <button type="button" className="tx" onClick={() => hoan(tin.i.id)}>Hoàn tác <kbd>Z</kbd></button>}</p>;
  const bo = D.bo || [], cho = chua.filter(x => x.st === "cho").length;
  if (b) return <section className="rec kit" ref={hop} tabIndex={-1} aria-label="Bài đăng của phiên">{b.kt || chua.includes(b) ? <Xem key={b.id} doiLoai={doiLoai} dong={dong} cid={cid} b={b} ph={ph} nhap={nhap} vt={vt} n={day.length} di={di} duyetNgay={duyetNgay} boNgay={boNgay} gopNgay={gopNgay} ve={ve} gui={gui} /> : <Len key={b.id} dong={dong} b={b} trang={D.trang} nhip={D.nhip} gui={gui} ve={ve} ph={ph} boNgay={boNgay} xuLy={xuLy} vt={vt} n={day.length} di={di} />}</section>;
  return <section className="rec kit" ref={hop} tabIndex={-1} aria-label="Bài đăng của phiên">{dong}
    <div className="k2" role="group" aria-label="Chặng của bài">{[["chua", "Chưa duyệt", chua.length], ["roi", "Đã duyệt", roi.length], ["xem", "Xem thử", xt.length], ...(bo.length ? [["bo", "Đã bỏ", bo.length]] : [])].map(([v, l, n]) => <button key={v} type="button" aria-pressed={t === v} onClick={() => setTab(v)}>{l} <i>{n}</i></button>)}</div>
    {t === "chua" && cho > 0 && <button type="button" className="pri kbd1" onClick={() => ph.current.mo()}>Duyệt {cho} bài <kbd>Enter</kbd></button>}
    {t === "xem" && xt.length > 0 && <p className="none">Ảnh mẫu, bản nháp, tài liệu để bạn xem và góp ý. Không cần duyệt, không lên lịch đăng.</p>}
    {t === "chua" && chua.length > 0 && <p className="none"><a href={"/app/duyetnhanh?c=" + cid}>Mở Duyệt nhanh</a>: xem từng bài như trên Facebook, duyệt bằng phím.</p>}
    {t === "chua" ? (chua.length ? <div className="kl">{chua.map(x => <button key={x.id} type="button" onClick={() => setId(x.id)}>
      <span className="kp"><Nho b={x} />{x.media.length > 1 && <i>{x.media.length} ảnh</i>}</span><b><Loai b={x} />{x.t}</b>{x.st === "sua" && <em className="sua">{ST.sua}</em>}</button>)}</div>
      : <Trong k="bai" h="Không còn bài chờ duyệt" p={roi.length ? "" : "Bài mới làm xong sẽ vào đây."} nut={roi.length ? [[`Xem ${roi.length} bài đã duyệt`, () => setTab("roi")]] : []} />)
      : t === "xem" ? (xt.length ? <XemThu L={xt} mo={setId} /> : <Trong k="bai" h="Chưa có gì để xem thử" p="Ảnh mẫu, bản nháp và tài liệu sẽ vào đây, tách khỏi bài cần duyệt." nut={[]} />)
      : t === "bo" ? <><p className="none">Bài để đăng bạn bỏ là đề viết xàm, Claude không viết lại đề đó. Mục xem thử bỏ thì chỉ cất khỏi khay.</p>
        <div className="kl kbo">{bo.map(x => <div key={x.id}><span className="kp"><Nho b={x} /></span><b>{x.t}</b><button type="button" className="tx" onClick={async () => { bot(x.id); if (await gui(x, { lay: true })) bao("Đã lấy lại bài"); }}>Lấy lại</button></div>)}</div></>
      : roi.length ? <Roi D={D} hang={hang} trongTr={trongTr} coTr={coTr} loc={loc} setLoc={setLoc} tr={tr1} setTr={setTr} mo={setId} xuLy={xuLy} goi={goi} />
        : <Trong k="bai" h="Chưa duyệt bài nào" p="Bài bạn duyệt sẽ qua đây và tự nhận giờ đăng." nut={chua.length ? [[`Xem ${chua.length} bài chưa duyệt`, () => setTab("chua")]] : []} />}
  </section>;
}

/* Xem thử: gom theo việc, việc mới nhất lên đầu và mở sẵn, việc cũ gập lại */
const xepXem = L => { const m = {}; for (const x of L) m[x.nhom] = Math.max(m[x.nhom] || 0, +x.id.slice(1)); return [...L].sort((a, b) => a.nhom === b.nhom ? +b.id.slice(1) - +a.id.slice(1) : m[b.nhom] - m[a.nhom]); };
function XemThu({ L, mo }) {
  const N = [...new Set(L.map(x => x.nhom))];
  return N.map((n, i) => { const M = L.filter(x => x.nhom === n); return <details key={n} className="kxt" open={i === 0 || L.length <= 12 || undefined}><summary><b>{n}</b><i>{M.length}</i></summary>
    <div className="kl">{M.map(x => <button key={x.id} type="button" onClick={() => mo(x.id)}><span className="kp"><Nho b={x} />{x.media.length > 1 && <i>{x.media.length} ảnh</i>}{x.loai === "tep" && !x.xem?.nhan && anhCua(x).length > 1 && <i>{anhCua(x).length} trang</i>}</span><b><Loai b={x} />{x.t}</b>{x.st === "sua" && <em className="sua">{ST.sua}</em>}</button>)}</div></details>; });
}

/* chặng 1: xem, rồi 1 trong 3 quyết định ghim ở đáy, không đổi chỗ giữa các bài */
function Xem({ doiLoai, dong, cid, b, ph, nhap, vt, n: tong, di, duyetNgay, boNgay, gopNgay, ve, gui }) {
  const o = useRef(null);
  const [gy, setGy0] = useState(nhap.current[b.id] ?? (b.gopy || "")), [k, setK] = useState(0), [cho, setCho] = useState(false), [cap, setCap] = useState(() => mem("rr-kit-cap") !== "0");
  const setGy = v => setGy0(g => { const x = typeof v === "function" ? v(g) : v; nhap.current[b.id] = x; return x; });
  useEffect(() => { if (nhap.current[b.id] === undefined) setGy0(b.gopy || ""); }, [b.gopy]);
  const n = b.loai === "tep" ? anhCua(b).length : b.media.length, co = !!gy.trim() && gy.trim() !== (b.gopy || ""), duyetDuoc = !cho && b.media.length > 0;
  const viet = () => { o.current.focus(); o.current.scrollIntoView({ block: "nearest" }); };
  const gop = async () => { if (cho || !co) return viet(); setCho(true); if (!await gopNgay(b, gy.trim(), k)) setCho(false); };
  const lat = d => setK(x => Math.min(n - 1, Math.max(0, x + d))), doiCap = () => setCap(x => { mem("rr-kit-cap", x ? "0" : "1"); return !x; });
  ph.current = { ...ph.current, duyet: () => b.kt ? toast("Mục xem thử không cần duyệt") : duyetDuoc ? duyetNgay(b) : toast("Bài này chưa duyệt được"), viet, gop, bo: () => !cho && boNgay(b), cap: doiCap, ...(b.loai !== "video" && n > 1 ? { phai: () => lat(1), trai: () => lat(-1) } : {}) };
  return <div className="kb kxem">
    <div className="kt"><button type="button" onClick={ve}>← {b.kt ? "Xem thử" : "Tất cả bài"}</button><em className={b.st}>{ST[b.st] || "Không cần duyệt"}</em>
      <span className="kdi"><button type="button" aria-label="Bài trước" title="Bài trước (↑)" disabled={vt < 1} onClick={() => di(-1)}>↑</button>{vt + 1}/{tong}<button type="button" aria-label="Bài sau" title="Bài sau (↓)" disabled={vt >= tong - 1} onClick={() => di(1)}>↓</button></span></div>
    <h3><Loai b={b} />{b.t}</h3>
    <Anh b={b} k={k} setK={setK} gui={() => gui(b, { mo: true })} />
    {b.luuy && <p className="old">{b.luuy}</p>}
    {b.loai !== "tep" && <button type="button" className="tx" onClick={() => doiLoai(b, !b.kt)}>{b.kt ? "Đây là bài để đăng, chuyển sang Chưa duyệt" : "Chỉ để xem, chuyển sang Xem thử"}</button>}
    {b.cap && <div className="kcap"><button type="button" className="tx" aria-expanded={cap} onClick={doiCap}>{cap ? "Ẩn caption" : "Xem caption"} <kbd>C</kbd></button>{cap && <p>{b.cap}</p>}</div>}
    <div className="kqd">{dong}
      <textarea ref={o} data-gop="1" rows={gy.includes("\n") || gy.length > 60 ? 3 : 1} value={gy} aria-label="Góp ý để Claude sửa" placeholder={b.kt ? "Góp ý: chỗ nào cần sửa, sửa thế nào" : "Góp ý: câu mở nghe như quảng cáo, viết lại"} onChange={e => setGy(e.target.value)} />
      <div className={b.kt ? "hai" : ""}>{!b.kt && <button type="button" className="pri" disabled={!duyetDuoc} title="Duyệt, qua bài kế" onClick={() => duyetNgay(b)}>Duyệt <kbd>A</kbd></button>}
        <button type="button" disabled={cho} title="Đề ổn, Claude sửa lại bài" onClick={gop}>{co ? <>Gửi góp ý <kbd>⌘↵</kbd></> : <>Góp ý <kbd>F</kbd></>}</button>
        <button type="button" className="xam" disabled={cho} title={b.kt ? "Bỏ khỏi khay, tệp trên máy vẫn còn" : "Đề này viết xàm: bỏ bài và không viết lại"} onClick={() => boNgay(b)}>{b.kt ? "Bỏ khỏi khay" : "Đề xàm, bỏ"} <kbd>X</kbd></button></div>
    </div>
  </div>;
}

/* chặng 2, 1 bài: việc cần xử lý, giờ + nơi đăng, caption. Thanh trên và thanh đáy cùng chỗ với chặng 1 */
function Len({ dong, b, trang, nhip, gui, ve, ph, boNgay, xuLy, vt, n: tong, di }) {
  const [cap, setCap] = useState(b.cap || ""), [k, setK] = useState(0), [cho, setCho] = useState(false);
  useEffect(() => setCap(b.cap || ""), [b.cap]);
  const tep = b.loai === "tep", khoa = b.st === "ok" || b.st === "dang", doi = !tep && cap.trim() !== (b.cap || ""), g = nhomOf(b), n = b.media.length;
  const lam = async f => { setCho(true); try { return await f(); } finally { setCho(false); } }, lat = d => setK(x => Math.min(n - 1, Math.max(0, x + d)));
  ph.current = { ...ph.current, ...(khoa ? {} : { bo: () => !cho && boNgay(b) }), ...(b.loai === "anh" && n > 1 ? { phai: () => lat(1), trai: () => lat(-1) } : {}) };
  return <div className="kb klen">
    <div className="kt"><button type="button" onClick={ve}>← Đã duyệt</button><em className={"kpl " + g}>{tep ? "Tài liệu" : NHAN[g]}</em>
      <span className="kdi"><button type="button" aria-label="Bài trước" title="Bài trước (↑)" disabled={vt < 1} onClick={() => di(-1)}>↑</button>{vt + 1}/{tong}<button type="button" aria-label="Bài sau" title="Bài sau (↓)" disabled={vt >= tong - 1} onClick={() => di(1)}>↓</button></span></div>
    <h3><Loai b={b} />{b.t}</h3>
    {viecOf(b).map(v => <Viec key={v.k} v={v} b={b} xuLy={xuLy} tat={doi} />)}
    <Anh b={b} k={k} setK={setK} nho={!tep} gui={() => gui(b, { mo: true })} />
    {!tep && <>
      <dl className="kno">
        <div><dt>Trang</dt><dd>{khoa ? <b>{trang[b.trang]}</b> : <select aria-label="Trang" value={b.trang || ""} disabled={cho} onChange={e => { const v = e.target.value; lam(() => gui(b, { trang: v })); }}>{!b.trang && <option value="">Chọn trang</option>}{Object.entries(trang).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</dd></div>
        <div><dt>Giờ lên</dt><dd>{khoa ? <b>{gio(b.gio)}</b> : <input key={b.at || b.gio} type="datetime-local" aria-label="Giờ lên" defaultValue={iso(b.at || b.gio)} disabled={cho} onBlur={e => { const at = unix(e.target.value); if (at !== (b.at || b.gio || 0)) lam(() => gui(b, { at })); }} />}
          {!khoa && (b.at ? <button type="button" className="tx" disabled={cho} onClick={() => lam(() => gui(b, { at: 0 }))}>Trả về theo nhịp của trang</button> : b.gio ? <small>Máy xếp theo nhịp của trang</small> : null)}</dd></div>
        <div><dt>Facebook</dt><dd><span>{g === "cho" && b.trang && nhip[b.trang] && !nhip[b.trang].on ? "Chưa tự lên, trang đang tắt Tự động đăng" : tt(b)}</span><Lk b={b} ngan /></dd></div>
        {(b.nt || []).map(x => <div key={x.k}><dt>{x.p}</dt><dd><span className={x.on && (x.st === "loi" || x.st === "het") ? "vang" : ""}>{x.on && x.noi && x.st === "het" ? "Không lên được, lý do ở đầu bài" : x.on ? ntChu(b, x).replace(x.p + ": ", "").replace(/^./, c => c.toUpperCase()) : "Bài này không lên"}</span>
          <button type="button" className="kgt" role="switch" aria-label={`Đăng lên ${x.p}`} aria-checked={!!x.on} disabled={cho} onClick={() => lam(() => gui(b, { nen: { [x.k]: !x.on } }))}><i /></button></dd></div>)}
      </dl>
      <label>Caption<textarea rows={Math.min(14, Math.max(6, cap.split("\n").length + 2))} value={cap} readOnly={khoa} onChange={e => setCap(e.target.value)} /></label>
      <BinhLuan b={b} gui={gui} lam={lam} cho={cho} />
      {khoa && !b.len && <p className="none">Muốn đổi hoặc gỡ bài đã hẹn thì nhắn Claude, hoặc làm trong Meta Business Suite.</p>}</>}
    {khoa ? dong && <div className="kqd">{dong}</div> : <div className="kqd">{dong}<div className={doi ? "" : "hai"}>
      {doi && <button type="button" className="pri" disabled={cho} onClick={() => lam(async () => { await xuLy(b, { cap }, "Đã lưu caption"); })}>Lưu caption</button>}
      <button type="button" disabled={cho} onClick={() => lam(async () => { if (await gui(b, { duyet: false })) ve(); })}>Trả về chưa duyệt</button>
      <button type="button" className="xam" disabled={cho} title={tep ? "Bỏ khỏi khay, tệp trên máy vẫn còn" : "Đề này viết xàm: bỏ bài và không viết lại"} onClick={() => boNgay(b)}>{tep ? "Bỏ khỏi khay" : "Đề xàm, bỏ"} <kbd>X</kbd></button></div></div>}
  </div>;
}

/* YouTube + TikTok cùng giờ Facebook (21/12, tools/nentang.py) */
const ntChu = (b, x) => !x.noi ? `${x.p}: chưa nối kênh của trang này.` : x.st === "xong" ? `${x.p}: đã hẹn ${x.at ? gio(x.at) : "cùng giờ Facebook"}.` : x.st === "het" ? `${x.p}: không hẹn được sau ${x.n || 0} lần thử${x.err ? ": " + x.err : ""}.`
  : x.st === "loi" ? `${x.p} lỗi, máy thử lại sau 10 phút${x.err ? ": " + x.err : ""}.` : b.st === "ok" || b.st === "duyet" ? `${x.p}: máy đang hẹn cùng giờ Facebook.` : `${x.p}: duyệt xong thì máy hẹn cùng giờ Facebook.`;

/* bình luận dưới bài, 3 phút sau khi bài lên (tools/chatkit.py binhluan). Câu theo từng trang, từng bài */
const moiGi = s => /discord/i.test(s || "") ? "mời Discord" : /follow|theo dõi/i.test(s || "") ? "mời follow" : "dưới bài";
function BinhLuan({ b, gui, lam, cho }) {
  const k = b.blk || {}, xong = k.st === "xong", [chu, setChu] = useState(b.blchu || ""), moi = moiGi(b.blchu), qr = /discord\.gg/.test(b.blchu || "") ? " kèm ảnh QR" : "";
  useEffect(() => setChu(b.blchu || ""), [b.blchu]);
  const ghi = xong ? `Đã bình luận ${moi}.` : k.st === "het" ? `Bình luận không được sau ${k.n || 0} lần thử${k.err ? ": " + k.err : ""}.` : k.st === "loi" ? `Bình luận lỗi, máy thử lại sau 10 phút${k.err ? ": " + k.err : ""}.` : b.bl ? (b.len ? `Bài đã lên, máy sắp bình luận ${moi}${qr}.` : `Bài lên được 3 phút thì máy bình luận ${moi}${qr}.`) : "Không bình luận dưới bài này.";
  return <><div className="kq kbl"><span className={k.st === "het" || k.st === "loi" ? "rbad" : "none"}>{ghi}{b.blurl && <> <a href={b.blurl} target="_blank" rel="noreferrer">Xem bình luận</a></>}</span>
    {b.dapan && <span className={b.dak && (b.dak.st === "loi" || b.dak.st === "het") ? "rbad" : "none"}>{b.dak && b.dak.st === "xong" ? "Đã bình luận đáp án." : b.dak && b.dak.err ? `Đáp án chưa đăng được: ${b.dak.err}` : "Bài lên được 2 tiếng thì máy bình luận đáp án."}</span>}
    {!xong && <button type="button" role="switch" aria-checked={!!b.bl} disabled={cho} onClick={() => lam(() => gui(b, { bl: !b.bl }))}><span>Bình luận {moi}</span><i /></button>}</div>
    {b.bl && !xong && <details className="kmb"><summary>Sửa câu bình luận</summary><label>Câu bình luận<textarea rows={3} value={chu} onChange={e => setChu(e.target.value)} /></label></details>}
    {b.bl && !xong && (chu.trim() !== (b.blchu || "") || b.blrieng) && <div className="ka">{chu.trim() !== (b.blchu || "") && <button type="button" className="pri" disabled={cho} onClick={() => lam(async () => (await gui(b, { blchu: chu })) && toast("Đã lưu câu bình luận"))}>Lưu câu bình luận</button>}
      {b.blrieng && <button type="button" className="tx" disabled={cho} onClick={() => lam(() => gui(b, { blchu: "" }))}>Trả về câu máy chọn</button>}</div>}</>;
}

/* chặng 2, danh sách: lọc theo việc → lọc theo trang → cài đặt 1 dòng → bài. "Tất cả" vẫn đưa việc cần anh xem lên đầu */
function Roi({ D, hang, trongTr, coTr, loc, setLoc, tr, setTr, mo, xuLy, goi }) {
  const [toi, setToi] = useState(MOI), [cd, setCd] = useState(false), dem = k => trongTr.filter(b => !k || nhomOf(b) === k).length, tenTr = k => k === "tep" ? "Tài liệu" : D.trang[k] || "Chưa chọn trang";
  useEffect(() => setToi(MOI), [loc, tr]);
  const M = hang.slice(0, toi), nhom = [], trs = coTr.filter(k => D.nhip[k] && (!tr || tr === k)), tat = trs.filter(k => !D.nhip[k].on);
  for (const b of M) { const g = nhomOf(b), h = g === "xem" ? "Cần bạn xem" : g === "len" ? "Đã đăng" : b.loai === "tep" ? "Tài liệu" : b.gio ? ngayGan(b.gio) : "Chưa có giờ"; if (!nhom.length || nhom[nhom.length - 1].h !== h) nhom.push({ h, g, L: [] }); nhom[nhom.length - 1].L.push(b); }
  return <>
    <div className="kvi" role="group" aria-label="Lọc theo việc">{[["", "Tất cả"], ...Object.entries(NHAN)].map(([k, l]) => { const n = dem(k); return <button key={k} type="button" className={k === "xem" && n ? "xem" : ""} aria-pressed={loc === k} onClick={() => setLoc(k)}><b>{n}</b>{l}</button>; })}</div>
    {coTr.length > 1 && <div className="kc kpt" role="group" aria-label="Lọc theo trang">{["", ...coTr].map(k => <button key={k || "all"} type="button" aria-pressed={tr === k} onClick={() => setTr(k)}>{k ? tenTr(k) : "Mọi trang"}</button>)}</div>}
    {trs.length > 1 && <button type="button" className="kgc" aria-expanded={cd} onClick={() => setCd(!cd)}><span>Tự động đăng: {tat.length ? <b className="vang">đang tắt ở {tat.map(k => D.trang[k]).join(", ")}</b> : `đang bật cả ${trs.length} trang`}</span><em>{cd ? "Đóng cài đặt" : "Cài đặt"}</em></button>}
    {(trs.length === 1 || cd) && trs.length > 0 && <div className="kcd">{trs.map(k => <Trang key={k} k={k} ten={D.trang[k]} n={D.nhip[k]} L={trongTr.filter(x => x.trang === k)} goi={goi} />)}</div>}
    {nhom.map((x, i) => <section key={x.h + i} className={"kds " + x.g}><h4>{x.h}</h4>{x.L.map(b => <Dong key={b.id} b={b} mo={mo} xuLy={xuLy} tr={coTr.length > 1 && !tr && b.loai !== "tep" ? tenTr(khoaTr(b)) : ""} tat={!!D.nhip[b.trang] && !D.nhip[b.trang].on} />)}</section>)}
    {!hang.length && <p className="none">{loc === "xem" ? "Không còn việc nào cần bạn xem." : "Không có bài nào ở mục này."}</p>}
    {hang.length > toi && <button type="button" className="kthem" onClick={() => setToi(toi + MOI)}>Xem thêm {Math.min(MOI, hang.length - toi)} bài</button>}
  </>;
}

/* cài đặt 1 trang: 1 dòng tóm tắt + công tắc Tự động đăng, bấm mới mở nhịp, nền tảng, câu bình luận */
function Trang({ k, ten, n, L, goi }) {
  const [mo, setMo] = useState(false), cho = L.filter(x => x.st === "duyet" && x.gio).sort((a, b) => a.gio - b.gio);
  const luu = d => goi({ nhip: { trang: k, ...d } });
  const bat = async () => {
    if (n.on) { if (await luu({ on: false })) toast("Đã tắt. Bài đã hẹn trên Facebook vẫn lên đúng giờ."); return; }
    const x = cho[0], T = esc(ten);
    if (await ask({ title: `Bật tự động đăng cho ${ten}?`, yes: "Bật tự động đăng", html: `<p>${cho.length ? `${cho.length} bài đã duyệt ở phiên này sẽ tự lên Facebook${x ? `, bài đầu lúc ${gio(x.gio)}` : ""}.` : "Hiện chưa có bài nào chờ."}${n.khac ? ` ${n.khac} bài đã duyệt ở phiên khác cũng lên theo.` : ""}</p><p>Từ giờ bài nào duyệt cho ${T} cũng tự lên theo nhịp, kèm caption đang có.</p>` }) && await luu({ on: true })) toast("Đã bật tự động đăng cho " + ten);
  };
  const hut = n.bai - n.khung.length, kh = n.khung;
  return <div className="kct">
    <div className="kq"><button type="button" className="kmo" aria-expanded={mo} onClick={() => setMo(!mo)}><b>{ten}</b><small>{n.bai} bài {n.ngay > 1 ? `mỗi ${n.ngay} ngày` : "mỗi ngày"}{kh.length ? `, ${kh.length > 1 ? `${kh[0]}–${kh[kh.length - 1]}` : `lúc ${kh[0]}`}` : ""}</small><span>{mo ? "Đóng cài đặt" : "Cài đặt"}</span></button>
      <button type="button" role="switch" aria-checked={n.on} aria-label={"Tự động đăng " + ten} onClick={bat}><span>Tự động đăng</span><i /></button></div>
    {n.loi && <p className="rbad">{n.loi}</p>}
    {mo && <div className="kcm">
      <p className="kz">Cứ <O v={n.ngay} w={2} ten="Số ngày" luu={v => luu({ ngay: v })} /> ngày đăng <O v={n.bai} w={2} ten="Số bài" luu={v => luu({ bai: v })} /> bài, lúc <O v={n.gio} w={Math.max(5, n.gio.length)} ten="Giờ đăng" luu={v => luu({ gio: v })} />{n.bai > 1 && <>, cách nhau <O v={String(n.cach).replace(".", ",")} w={3} ten="Khoảng cách, tiếng" luu={v => luu({ cach: v })} /> tiếng</>}, từ ngày <input key={n.tu} type="date" aria-label="Từ ngày" defaultValue={n.tu} onBlur={e => e.target.value && e.target.value !== n.tu && luu({ tu: e.target.value })} /></p>
      {n.bai > 1 && <p className="none">Giờ lên: {kh.join(", ")}{hut > 0 ? `. Còn ${hut} bài không đủ chỗ trước nửa đêm, bạn cho bắt đầu sớm hơn hoặc gần nhau hơn` : ""}.</p>}
      <Nen ten={ten} n={n} luu={luu} />
      <div className="kq"><span className="none">Bài lên được 3 phút thì máy bình luận</span><button type="button" role="switch" aria-checked={!!n.bl} onClick={async () => await luu({ bl: !n.bl }) && toast(n.bl ? "Đã tắt bình luận dưới bài" : `Bài mới lên sẽ có bình luận ${moiGi(n.blchu)}`)}><span>Bình luận {moiGi(n.blchu)}</span><i /></button></div>
      {n.bl && <MauBL key={n.blchu} chu={n.blchu} luu={luu} />}
      {n.khac > 0 && <p className="none">Hàng chờ của trang còn {n.khac} bài từ phiên khác.</p>}</div>}
  </div>;
}
/* chiến lược nền tảng của trang (21/12, tools/nentang.py): Facebook luôn đăng; YouTube, TikTok đi Buffer, cùng giờ Facebook. Chỉ video dọc ≤ 3 phút */
function Nen({ ten, n, luu }) {
  const N = n.nen || {};
  const doi = async (p, x) => {
    if (x.on && !await ask({ title: `Tắt ${x.ten} cho ${ten}?`, yes: `Tắt ${x.ten}`, html: `<p>Video đã duyệt sẽ chỉ lên Facebook. Lịch ${esc(x.ten)} chưa lên của trang này sẽ được gỡ khỏi Buffer.</p>` })) return;
    if (await luu({ [p + "_on"]: !x.on })) toast(x.on ? `Đã tắt ${x.ten}` : `Video đã duyệt sẽ lên thêm ${x.ten}, cùng giờ Facebook`);
  };
  return <div className="kq knen"><span className="none">Đăng lên: <b>Facebook</b></span>
    {["yt", "tt"].map(p => { const x = N[p]; if (!x) return null;
      return x.noi ? <button key={p} type="button" role="switch" aria-checked={!!x.on} title={x.kenh ? `Kênh ${x.kenh} trên Buffer` : ""} onClick={() => doi(p, x)}><span>{x.ten}{x.kenh ? ` · ${x.kenh}` : ""}</span><i /></button>
        : <span key={p} className="none" title="Nối kênh trong Buffer rồi nhắn Claude điền vào">{x.ten}: chưa nối kênh</span>; })}</div>;
}

/* câu bình luận mẫu của trang: mỗi đoạn 1 câu, máy xoay vòng và điền từ của từng video */
function MauBL({ chu, luu }) {
  const [x, setX] = useState(chu);
  return <details className="kmb"><summary>Sửa câu bình luận mẫu ({chu.split(/\n\s*\n/).length} câu)</summary>
    <textarea rows={9} value={x} aria-label="Câu bình luận mẫu" onChange={e => setX(e.target.value)} />
    <p className="none">Cách nhau 1 dòng trống là 1 câu, máy xoay vòng. Ô tự điền: {"{bai}"} tên bài hát, {"{tu}"} từ trong video, {"{pinyin}"}, {"{nghia}"}. Xoá hết rồi lưu là về câu gốc.</p>
    {x !== chu && <div className="ka"><button type="button" className="pri" onClick={async () => await luu({ blchu: x }) && toast("Đã lưu câu mẫu")}>Lưu câu mẫu</button></div>}</details>;
}
/* ô gõ: lưu khi rời ô hoặc Enter; máy không nhận thì trả về số cũ */
function O({ v, w, ten, luu }) {
  const [x, setX] = useState(String(v)), s = async () => { if (x.trim() && x !== String(v)) { if (!await luu(x)) setX(String(v)); } else setX(String(v)); };
  useEffect(() => setX(String(v)), [v]);
  return <input value={x} aria-label={ten} style={{ width: `calc(${Math.max(w, x.length)}ch + 22px)` }} onFocus={e => e.target.select()} onChange={e => setX(e.target.value)} onBlur={s} onKeyDown={e => { if (e.key === "Enter") e.target.blur(); if (e.key === "Escape") setX(String(v)); }} />;
}
/* 1 bài thuộc đúng 1 nhóm việc. YouTube, TikTok, bình luận hỏng hẳn cũng là việc cần anh xem: trước 23/12 các lỗi này bị che sau chữ "Đã hẹn" */
const NHAN = { xem: "Cần xem", cho: "Chờ tới lượt", hen: "Đã hẹn", len: "Đã đăng" }, MOI = 20;
const khoaTr = b => b.loai === "tep" ? "tep" : b.trang || "?";
function viecOf(b) {
  if (b.loai === "tep") return [];
  const V = [];
  if (b.hen && b.hen.st === "loi") V.push({ k: "loi", s: b.hen.err || "Facebook không nhận bài ở lần gửi trước", nut: "Xếp lại hàng chờ", d: { thulai: true }, xong: "Đã xếp lại vào hàng chờ" });
  else if (b.thieu) V.push(/^Caption vừa/.test(b.thieu) ? { k: "cap", s: b.thieu, nut: "Dùng caption này", d: { capok: true }, xong: "Đã nhận caption này" } : { k: "thieu", s: b.thieu });
  for (const x of b.nt || []) if (x.on && x.noi && x.st === "het") V.push({ k: x.k, s: `Không lên được ${x.p}${x.err ? ": " + x.err : ""}`, nut: `Bỏ ${x.p} ở bài này`, d: { nen: { [x.k]: false } }, xong: `Bài này không lên ${x.p} nữa` });
  if (b.bl && b.blk && b.blk.st === "het" && Date.now() / 1000 < (b.gio || 0) + 3 * 86400 - 600) V.push({ k: "bl", s: `Không bình luận được dưới bài${b.blk.err ? ": " + b.blk.err : ""}`, nut: "Thử lại", d: { bl: true }, xong: "Máy sẽ thử bình luận lại" });   // máy chỉ bình luận trong 3 ngày đầu (_bl_toi), quá hạn thì không còn việc để làm
  return V;
}
const nhomOf = b => viecOf(b).length ? "xem" : b.len ? "len" : b.st === "ok" || b.st === "dang" ? "hen" : "cho";
/* cần xem (bài kẹt chưa lên được → YouTube, TikTok → bình luận) → sắp lên theo giờ (chờ và đã hẹn xen nhau) → đã đăng, mới nhất trước */
const xepHang = L => { const h = b => { const v = viecOf(b)[0]; return v ? ({ loi: -3, thieu: -3, cap: -3, bl: -1 }[v.k] ?? -2) : b.len ? 2 : 1; }; return [...L].sort((a, b) => h(a) - h(b) || (h(a) === 2 ? (b.gio || 0) - (a.gio || 0) : (a.gio || 9e12) - (b.gio || 9e12))); };
const ngayGan = at => { const d = Math.floor((at + VN) / 86400) - Math.floor((Date.now() / 1000 + VN) / 86400); return d === 0 ? "Hôm nay, " + ngay(at).split(", ")[1] : d === 1 ? "Ngày mai, " + ngay(at).split(", ")[1] : ngay(at); };
function Viec({ v, b, xuLy, tat }) {
  const [cho, setCho] = useState(false);
  return <div className="kvc"><p title={v.s}>{v.s}</p>{v.nut && <button type="button" disabled={cho || tat} onClick={async e => { e.stopPropagation(); setCho(true); await xuLy(b, v.d, v.xong); setCho(false); }}>{v.nut}</button>}</div>;
}
function Dong({ b, mo, xuLy, tr, tat }) {
  const g = nhomOf(b), V = viecOf(b), noi = ["Facebook", ...(b.nt || []).filter(x => x.on && x.noi && x.st !== "het").map(x => x.p)].join(", ");
  const phu = b.loai === "tep" ? "" : g === "len" ? (b.blk && b.blk.st === "xong" ? `Đã ${moiGi(b.blchu).replace("dưới bài", "bình luận")}` : "") : b.st === "ok" || b.st === "dang" ? (b.gio * 1000 < Date.now() || b.st === "dang" ? tt(b) : `Đã hẹn ${noi}`) : g === "xem" ? "" : tat ? "Chưa tự lên, trang đang tắt Tự động đăng" : `Chờ tới lượt, sẽ lên ${noi}`;
  return <div className="krow"><button type="button" className="kr1" onClick={() => mo(b.id)}>
      <time>{b.gio ? <><b>{gio(b.gio).slice(0, 5)}</b>{(g === "xem" || g === "len") && gio(b.gio).slice(6)}</> : b.loai === "tep" ? "" : "Chưa có giờ"}</time><span className="kp"><Nho b={b} /></span>
      <span className="kr2"><b><Loai b={b} />{b.t}</b>{(tr || phu) && <small>{[tr, phu].filter(Boolean).join(" · ")}</small>}</span></button>
    <span className="kdl"><Lk b={b} ngan />{b.blurl && <a className="klk" href={b.blurl} target="_blank" rel="noreferrer">Bình luận ↗</a>}</span>
    {V.map(v => <Viec key={v.k} v={v} b={b} xuLy={xuLy} />)}</div>;
}
function Anh({ b, k, setK, nho, gui }) {
  const [to, setTo] = useState(false);
  if (b.loai === "tep") return <Tep b={b} k={k} setK={setK} mo={gui} />;
  const n = b.media.length;
  return <><div className={"km" + (nho ? " nh" : "") + (b.loai === "video" ? " vd" : "")}>{!n ? <p>File ảnh hoặc video của bài này không còn trên máy.</p> : b.loai === "video" ? <video src={b.media[0] + "#t=0.01"} controls playsInline preload="metadata" /> : <img src={b.media[Math.min(k, n - 1)]} alt={`${b.t}, ảnh ${k + 1}`} className="kto" title="Bấm để phóng to" onClick={() => setTo(true)} />}</div>{to && <Phong L={b.media} k={k} setK={setK} ten={b.t} dong={() => setTo(false)} />}
    {b.loai !== "video" && n > 1 && <div className="kn">{b.media.map((u, i) => <button key={u} type="button" aria-pressed={i === k} aria-label={"Xem ảnh " + (i + 1)} onClick={() => setK(i)}><img src={u} alt="" /></button>)}</div>}</>;
}
