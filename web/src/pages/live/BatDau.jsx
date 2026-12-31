// Bàn live lúc chưa mở (21/12/2026): thiếu OBS thì 1 nút cài hết rồi tự mở bàn; đủ rồi thì xem mẫu buổi live và bấm Mở bàn.
// ?thu=1 = xem như máy mới, không cài gì. Cài: tools/live_mau.py qua tools/caidat.py (bộ "live").
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DAU, lau, NOI, so, Terminal, useCai } from "../../shell/caidat.jsx";
import { SCENES } from "./obs.js";
import tin from "../../assets/doi/khoa.webp";
import "../batdau.css";

const CANH = SCENES.filter(x => !x.cam2);
// Cảnh có máy quay chưa có hình thật lúc bàn đóng: vẽ mẫu đúng bố cục, nhân vật đứng chỗ của người nói
const Mat = ({ nho }) => <span className={"mau-mat" + (nho ? " nho" : "")}><img src={tin} alt="" /></span>;
const Man = () => <span className="mau-man"><i /><i /><i /><i /><i /></span>;
function Hinh({ x, song }) {
  if (x.card) return <iframe src={`/api/live_card?${song ? "" : "nho=1&"}c=${x.card}`} title="" tabIndex="-1" loading="lazy" />;
  return <span className="mau-c">{x.scr && <Man />}{x.cam && <Mat nho={!!x.scr} />}{x.phu && <span className="mau-b"><b>1/5</b>Cho xem kết quả trước</span>}</span>;
}

export function Mau({ show }) {
  const [c, setC] = useState(CANH[0].name), x = CANH.find(s => s.name === c);
  return <section className="mau" aria-label="Mẫu buổi live">
    <div className="im lon"><Hinh key={c} x={x} song /></div>
    <div className="mau-d">{CANH.map(s => <button key={s.name} type="button" aria-pressed={s.name === c} title={s.hint} onClick={() => setC(s.name)}><span className="im"><Hinh x={s} /></span><span>{s.name}</span></button>)}</div>
    <p className="mo"><b>Mẫu buổi live.</b> Chương trình có sẵn: {show.beats.map(b => b.t).join(" → ")}. Đổi được trong bàn.</p>
  </section>;
}

export default function BatDau({ s, fail, mid, busy, mo, act, liveNow, children }) {
  const [sp, setSp] = useSearchParams(), thu = sp.get("thu") === "1", { D, ban, chay: bat, dung } = useCai("live", thu, mid), doi = useRef(false);
  const L = D && D.lan, chay = !!(D && D.chay), thieu = D ? D.goi.filter(g => !g.co) : [], loi = L && !chay ? L.buoc.filter(b => b.st === "err") : [], gb = thieu.reduce((a, g) => a + g.gb, 0);
  const st = id => L && L.buoc.find(b => b.id === id), xong = !!L && !chay && L.buoc.every(b => b.st === "ok");
  const cai = !!D && !mid && !s.obs && !liveNow && (thu || chay || thieu.length > 0);
  // Cài xong ngay tại trang này thì mở bàn luôn, khỏi bấm thêm
  useEffect(() => { if (chay) doi.current = !thu; else if (doi.current && L) { doi.current = false; if (xong) mo(); } }, [chay]);   // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => bat(D.goi.map(g => g.id));
  if (!D && !mid) return <div className="pg-live"><p className="load">Đang xem máy có gì…</p></div>;
  const dau = !cai ? "Bàn live" : chay ? "Máy đang tự cài, bạn cứ để đó" : xong ? "Xong, live được rồi" : L && (L.dung || L.ngat) ? "Đang cài dở, chạy tiếp nhé" : loi.length ? `Còn ${loi.length} phần chưa cài được` : "Bấm 1 lần là có bàn live";
  return <div className="pg-live truoc bd">
    <div className="bd-h"><div><h1>{dau}</h1>
      <p className="ai-sub">{!cai ? "Phát lên YouTube và Facebook cùng lúc. Mở bàn ra là thấy đúng hình sẽ phát, chưa ai xem được cho tới khi bạn bấm Lên sóng."
        : chay ? `Xong ${L.buoc.filter(b => b.st === "ok").length}/${L.buoc.length} bước. ${thu ? "" : "Cài xong bàn tự mở."}`
        : xong ? `Hết ${lau(Math.max(1, L.xong - L.t0))}. ${thu ? "Trên máy mới, bàn sẽ tự mở ở bước này." : ""}`
        : `Cần ${so(gb)} GB, ổ cứng còn trống ${so(D.trong, 0)} GB. Tải OBS, trạm phát và nạp mẫu buổi live.`}</p>
      {cai && !L && gb + 5 > D.trong && <p className="bd-thieu">Ổ cứng sắp đầy. Bạn dọn thêm rồi hãy cài, máy luôn chừa lại 5 GB.</p>}
      {liveNow && <p className="warn">Buổi live vẫn đang phát. Trang đang mất kết nối với OBS.</p>}
      {fail && <p className="warn">{fail}</p>}
      {!cai && s.moi && <p className="warn">Lần đầu mở, OBS hiện bảng xin quyền. Bạn cho phép màn hình, máy quay, micro rồi bấm Continue, bàn tự nối tiếp.</p>}</div>
      <div className="bd-nut">{cai ? chay ? <button type="button" onClick={dung}>Dừng</button> : <button type="button" className="pri" disabled={ban} onClick={go}>{ban ? "Đang bật…" : L ? xong ? "Chạy lại" : "Chạy tiếp" : "Cài và mở bàn"}</button>
        : <button type="button" className="pri" disabled={mid || !!busy} onClick={mo}>{mid || busy ? (busy && !busy.startsWith("live_") ? busy : "Đang mở OBS…") : fail ? "Thử lại" : "Mở bàn"}</button>}
        {liveNow && <button type="button" className="stop" onClick={() => act("live_stop")}>Dừng phát</button>}</div></div>
    <div className="truoc-p">{!cai && children}{!mid && !liveNow && !s.obs && <label className="bd-thu"><input type="checkbox" checked={thu} onChange={e => setSp(e.target.checked ? { thu: "1" } : {}, { replace: true })} /> Xem như máy mới (chỉ diễn lại các bước, không cài gì)</label>}</div>
    {cai && <div className={"bd-2" + (L ? "" : " mot")}><ol className="bd-b">{[{ id: "nen", ten: "Kiểm tra máy", lam: "Chip, FFmpeg" }, ...D.goi].map(g => { const b = st(g.id), t = b ? b.st : "";
      return <li key={g.id} className={t} aria-current={t === "run" ? "step" : undefined}><i aria-hidden="true">{DAU[t] || ""}</i><div><b>{g.ten}</b><small>{g.lam}{g.cn ? ` · ${g.cn}` : ""}</small></div>
        <span>{b ? b.note || NOI[t] : g.co ? "Đã có" : g.gb ? `${so(g.gb)} GB` : g.cn ? "Có sẵn" : ""}</span></li>; })}</ol>{L && <Terminal log={D.log} chay={chay} />}</div>}
    <Mau show={s.show} />
  </div>;
}
