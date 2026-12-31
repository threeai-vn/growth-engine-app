// Bắt đầu (21/12/2026): bấm 1 nút là máy tự kiểm, tự mở đăng nhập Claude, tự cài và chạy thử từng công nghệ. Dữ liệu: /api/cai (tools/caidat.py).
// Trang khoá (shell/Locked.jsx) dùng lại đúng khối này. ?thu=1 = xem như máy mới, không cài gì.
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, usePoll } from "../lib/api.js";
import { useAi } from "../lib/ai.jsx";
import { toast } from "../lib/toast.js";
import { pageUrl } from "../lib/terms.js";
import { DAU, lau, NOI, so, Terminal, useCai } from "../shell/caidat.jsx";
import Kenh, { LinkCong, useCong, useKenh } from "../shell/kenh.jsx";
import phim from "../assets/gioi-thieu.mp4";
import bia from "../assets/gioi-thieu.webp";
import threeai from "../assets/threeai.svg";
import "../shell/ai.css";
import "./batdau.css";

const lay1 = m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k.split("/").pop().split(".")[0], v]));
// Mẫu chẵn là ảnh bìa 16:9, mẫu lẻ là bài ảnh dọc.
const MAT = lay1(import.meta.glob("../assets/doi/*.webp", { eager: true, import: "default" })), MAU = Object.values(import.meta.glob("../assets/mau/*.webp", { eager: true, import: "default" }));
const BIA = MAU.filter((_, i) => i % 2 === 0);
// Đội AI: chức danh theo việc trong app; cần = bước nào phải xong thì người đó vào ca. Tên, hình, màu nền: Brand Guideline 26-11. Phim (remotion/src/thu) dùng cùng danh sách này.
const DOI = [["thu", "Thu", "Growth Engineer", "Tìm ý đang viral", "claude", "#FFE2D4"], ["linh", "Linh", "Content Strategist", "Lên kế hoạch nội dung", "claude", "#EDE2FF"],
  ["lan", "Lan", "Copywriter", "Viết kịch bản, caption", "claude", "#DCE4FF"], ["khoa", "Khoa", "Voice Engineer", "Lồng tiếng, nhân bản giọng", "vi", "#D6F3E3"],
  ["minh", "Minh", "Motion Engineer", "Dựng video, chữ chuyển động", "remotion", "#FFF0C7"], ["mai", "Mai", "Thumbnail Designer", "Ảnh bìa, ảnh bài đăng", "anh", "#FFD9E8"],
  ["vy", "Vy", "Publishing Manager", "Xếp lịch, hẹn giờ đăng", "kenh", "#E6F5C8"], ["huy", "Huy", "Data Analyst", "Đọc số, chỉ bài kéo khách", "kenh", "#D4F1FF"]];

function Doi({ st, L }) {
  return <ul className="bd-doi" aria-label="Đội AI">{DOI.map(([id, ten, nghe, lam, can, nen]) => {
    const b = st(can), s = !L ? "" : b ? b.st : "";
    return <li key={id} className={s}><span className="mat" style={{ background: nen }}><img src={MAT[id]} alt="" /></span><b>{ten}</b><em>{nghe}</em><small>{s === "ok" ? "Đã vào ca" : s === "run" ? "Đang chuẩn bị" : s && can === "kenh" ? "Chờ nối kênh" : lam}</small></li>;
  })}</ul>;
}

// Lúc đăng nhập Claude: tab trình duyệt tự mở. Không thấy tab, hoặc trang đưa mã, thì làm tiếp ở đây.
function Login() {
  const { ai, act, load } = useAi(), x = ai.list.find(a => a.id === "claude"), [ma, setMa] = useState("");
  usePoll(() => load(), 1500);
  if (!x || x.on || x.step !== "login") return null;
  return <div className="bd-login"><p>Đăng nhập ở tab vừa mở, xong là máy tự chạy tiếp.{x.url && <> Không thấy tab thì <a href={x.url} target="_blank" rel="noreferrer">mở trang đăng nhập</a>.</>}</p>
    <form onSubmit={async e => { e.preventDefault(); if (!ma.trim()) return; const r = await act("code", { id: "claude", code: ma }); if (r.error) toast(r.error, { err: true }); else setMa(""); }}>
      <input autoComplete="off" aria-label="Mã đăng nhập Claude" placeholder="Dán mã, nếu trang Claude đưa" value={ma} onChange={e => setMa(e.target.value)} /><button className="ai-b g" disabled={!ma.trim()}>Gửi</button></form></div>;
}

export function Cai({ khoa }) {
  const nav = useNavigate(), [sp, setSp] = useSearchParams(), thu = !khoa && sp.get("thu") === "1";
  const { D, ban, setBan, chay: bat, dung } = useCai("chinh", thu), [bo, setBo] = useState([]);
  useEffect(() => { setBo([]); }, [thu]);
  const b0 = i => D && D.lan && D.lan.buoc.find(b => b.id === i), moKenh = !khoa && (b0("claude") || {}).st === "ok";
  const K = useKenh(thu, moKenh), congM = useCong(() => K.layM(true), null, thu || !moKenh || K.cg === "composio", K.cg === "composio" ? "metricool" : K.cg), cong = useCong(() => K.lay(true), b0("noi"), thu || !moKenh || !K.D || K.D.logged_in !== false);
  if (!D) return <main className="ai-home bd"><p className="ai-sub" role="status">Đang xem máy có gì…</p></main>;

  const L = D.lan, chay = D.chay, xong = !!L && !chay, loi = xong ? L.buoc.filter(b => b.st === "err") : [];
  const chon = D.goi.filter(g => !bo.includes(g.id)), thieu = chon.filter(g => !g.co), gb = thieu.reduce((a, g) => a + g.gb, 0);
  const go = async () => { if (await bat(chon.map(g => g.id)) && khoa) nav("/batdau"); };   // nối Claude xong app mở khoá: vẫn đứng ở đúng trang này
  const nho = async () => {
    setBan(true);
    const r = await api("/api/chat_send", { id: "", pid: "", model: "", files: [], takes: [], adopt: [],
      text: `Trang Bắt đầu cài bị lỗi ở: ${loi.map(b => `${b.ten} (${b.note})`).join("; ")}. Đọc nhật ký data/cai-dat/that.log, tìm nguyên nhân, sửa rồi chạy lại đúng phần lỗi bằng tools/caidat.py cho tới khi chạy thử ra kết quả. Trước khi xoá gì thì hỏi.` });
    setBan(false);
    if (r.id) nav(pageUrl("chat", "", "pj=&c=" + r.id).slice(4)); else toast(r.error || "Chưa gửi được", { err: true });
  };
  const st = id => L && L.buoc.find(b => b.id === id);
  const hang = [{ id: "nen", ten: "Kiểm tra máy", lam: "Công cụ nền, chip, ổ cứng" }, { id: "claude", ten: "Kết nối Claude", lam: "Thiếu thì tự cài, rồi tự mở trang đăng nhập" }, ...D.goi];
  const vid = D.goi.find(g => g.id === "remotion"), maydung = vid && vid.mau && (st("remotion") || {}).st === "ok" ? vid.mau : 0;
  const n = L ? L.buoc.filter(b => b.st === "ok").length : 0, dangLam = chay && L.buoc.filter(b => b.st === "run").pop(), do2 = xong && (L.dung || L.ngat), ok = xong && !do2 && !loi.length;
  const tieude = chay ? "Máy đang tự làm, bạn cứ để đó" : !L ? "Bấm 1 lần, máy tự cài hết" : do2 ? "Đang cài dở, chạy tiếp nhé" : loi.length ? `Còn ${loi.length} phần chưa chạy được` : !K.co ? "Máy chạy được rồi, giờ nối kênh" : "Xong, giao việc được rồi";
  // 4 chặng để biết mình đang đứng đâu, và luôn có đúng 1 nút chính cho việc kế tiếp
  const noi = (st("claude") || {}).st === "ok", o3 = ok ? (K.co ? 3 : 2) : noi ? 1 : 0, CHANG = ["Nối Claude", "Cài công nghệ", "Nối kênh", "Giao việc đầu tiên"];
  const nut = (chu, f, g) => <button type="button" className={"ai-b" + (g ? " g" : " to")} disabled={ban || !f || (f === go && !chon.length)} onClick={f}>{ban && !g ? "Đang bật…" : chu}</button>;
  const vao = () => nav("/home?viec=" + encodeURIComponent("Làm cho mình 1 bài ảnh về cách giữ khách quen"));
  return <main className="ai-home bd">
    <div className="bd-dau"><div className="bd-trai">
      <ol className="bd-ch" aria-label="Các chặng">{CHANG.map((c, i) => <li key={c} className={i < o3 ? "qua" : i === o3 ? "nay" : ""} aria-current={i === o3 ? "step" : undefined}><i>{i < o3 ? "✓" : i + 1}</i>{c}</li>)}</ol>
      <h1>{tieude}</h1>
      <p className="ai-sub">{chay ? `${dangLam ? `${dangLam.ten}: ${(dangLam.note || "đang chạy").toLowerCase()}. ` : ""}Đóng trang này máy vẫn chạy tiếp.`
        : do2 ? `Đã xong ${n}/${L.buoc.length} phần. Phần xong rồi không phải tải lại.`
        : loi.length ? `${loi.map(b => b.ten).join(", ")}. Phần tải dở sẽ được tải tiếp.`
        : ok && !K.co ? "Nối 1 kênh là Vy hẹn giờ đăng được, Huy đọc được số. Chưa muốn nối thì cứ giao việc trước."
        : ok ? `Cả ${n} phần đã chạy thử được, hết ${lau(Math.max(1, L.xong - L.t0))}. Cả đội đang chờ việc.`
        : thieu.length ? `Tải khoảng ${so(gb)} GB, ổ cứng còn trống ${so(D.trong, 0)} GB. Bạn chỉ cần đăng nhập Claude và cổng kết nối khi 2 trang đó hiện ra.` : "Máy đã có đủ. Bấm để chạy thử từng phần."}</p>
      {!L && gb + 5 > D.trong && thieu.length > 0 && <p className="bd-thieu">Ổ cứng không đủ cho tất cả. Phần nào không vừa thì máy tự bỏ qua, hoặc bạn bỏ tick bớt ở danh sách bên dưới.</p>}
      {L && !ok && <div className="bd-tien" role="progressbar" aria-label="Tiến độ cài" aria-valuemin={0} aria-valuemax={L.buoc.length} aria-valuenow={n}><i style={{ width: `${(n + (dangLam ? .5 : 0)) / L.buoc.length * 100}%` }} /><span>{n}/{L.buoc.length}</span></div>}
      <div className="bd-nut">
        {chay ? nut("Dừng", dung, 1) : !L ? nut("Bắt đầu", go) : ok && !K.co ? <>{K.cg !== "composio" ? nut(congM.dang ? "Đang chờ đăng nhập…" : `Đăng nhập ${K.cg === "buffer" ? "Buffer" : "Metricool"}`, congM.dang ? null : thu ? () => K.noi(K.cg) : congM.bat) : !K.D ? nut("Đang xem kênh…", null) : K.D.logged_in ? nut("Kết nối Facebook", () => K.noi("facebook")) : nut(cong.dang ? "Đang chờ đăng nhập…" : "Đăng nhập cổng kết nối", cong.bat)}{nut("Để sau, giao việc luôn", vao, 1)}</>
          : ok ? <>{nut("Giao việc đầu tiên", vao)}{nut("Chạy thử lại", go, 1)}</>
          : <>{nut(do2 ? "Chạy tiếp" : "Chạy lại phần lỗi", go)}{loi.length > 0 && !thu && !khoa && noi && nut("Nhờ Claude sửa", nho, 1)}{noi && !thu && nut("Vào làm luôn", vao, 1)}</>}
      </div>
      {!khoa && <label className="bd-thu"><input type="checkbox" checked={thu} onChange={e => setSp(e.target.checked ? { thu: "1" } : {}, { replace: true })} /> Xem như máy mới (chỉ diễn lại, không cài gì)</label>}
    </div>
      <video key={maydung} src={maydung ? `/api/cai_mau?f=video.mp4&t=${maydung}` : phim} poster={bia} controls muted loop autoPlay playsInline aria-label="Phim giới thiệu Growth Engine" /></div>
    <Doi st={i => i === "kenh" ? { st: K.co ? "ok" : "wait" } : st(i)} L={L} />
    {moKenh && <Kenh K={K} cong={cong} congM={congM} thu={thu} />}
    <div className={"bd-2" + (L ? "" : " mot")}>
      <ol className="bd-b">{hang.map(g => {
        const b = st(g.id) || (g.id === "noi" && L && !thu && K.D && K.D.logged_in ? { st: "ok", note: "Đã đăng nhập" } : undefined), s = b ? b.st : "", bat = !bo.includes(g.id);
        return <li key={g.id} className={s} aria-current={s === "run" ? "step" : undefined}>
          {!L && g.gb ? <input type="checkbox" checked={bat} aria-label={"Cài " + g.ten} onChange={() => setBo(o => bat ? [...o, g.id] : o.filter(x => x !== g.id))} /> : <i aria-hidden="true">{DAU[s] || ""}</i>}
          <div><b>{g.ten}</b><small>{g.lam}{g.cn ? ` · ${g.cn}` : ""}</small>
            {s === "run" && g.id === "claude" && !thu && <Login />}
            {s === "run" && g.id === "noi" && !thu && b.url && <div className="bd-login"><p><LinkCong b={b} /></p></div>}
            {g.id === "anh" && <><div className="bd-mau">{BIA.map(m => <img key={m} src={m} alt="" loading="lazy" />)}</div><p className="bd-khoe">Ảnh bìa thật, làm bằng Growth Engine.</p></>}
            {g.id === "remotion" && maydung > 0 && <p className="bd-khoe">Phim giới thiệu ở đầu trang do chính máy này vừa dựng.</p>}
            {g.mau > 0 && s === "ok" && (["vi", "en"].includes(g.id) && <audio controls preload="none" src={`/api/cai_mau?f=${g.id}.wav&t=${g.mau}`} aria-label={"Nghe thử " + g.ten} />)}</div>
          <span>{b ? (b.note || NOI[s]) : g.gb ? (g.co ? "Đã có" : `${so(g.gb)} GB`) : ""}</span></li>;
      })}</ol>
      {L && <Terminal log={D.log} chay={chay} />}
    </div>
    <footer className="bd-by">Built by <img src={threeai} alt="ThreeAI" /></footer>
  </main>;
}

export default function BatDau() {
  useEffect(() => { document.title = "Bắt đầu · Growth Engine"; }, []);
  return <Cai />;
}
