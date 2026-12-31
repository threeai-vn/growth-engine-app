// Nối kênh (21/12/2026): bước 3 của trang Bắt đầu. Dùng lại /api/connect, /api/connect_link của trang Kết nối tài khoản; ở đây chỉ nối, không ngắt.
// NoiCong = đăng nhập Composio bằng 1 nút (bộ "kenh" của tools/caidat.py), dùng cả ở trang /connect. thu = diễn như máy mới, không gọi máy chủ.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, usePoll } from "../lib/api.js";
import { useCai } from "./caidat.jsx";
import fb from "../assets/kenh/facebook.svg";
import yt from "../assets/kenh/youtube.svg";
import ig from "../assets/kenh/instagram.svg";
import composio from "../assets/kenh/composio.png";
import metricool from "../assets/kenh/metricool.png";
import buffer from "../assets/kenh/buffer.png";
import "./kenh.css";

// 3 cổng để chọn. Composio chạy đủ mọi nút trong app; 2 cổng kia là MCP chính thức, giao việc qua chat. Số gói miễn phí: trang giá của họ, đọc 21/12/2026.
const CONG = [["composio", "Composio", "Hẹn giờ, Lịch đăng, đọc số chạy ngay trong app", composio],
  ["metricool", "Metricool", "Mạnh về báo cáo số liệu, theo dõi đối thủ", metricool, "Gói miễn phí: 1 thương hiệu, 20 bài mỗi tháng, xem lại 30 ngày số liệu. Chưa có LinkedIn và X.", "https://metricool.com/pricing/"],
  ["buffer", "Buffer", "Gọn nhẹ, hẹn bài nhiều kênh, có TikTok", buffer, "Gói miễn phí: 3 kênh, mỗi kênh 10 bài đang hẹn, xem lại 30 ngày số liệu.", "https://buffer.com/pricing"]];

const KENH = [["facebook", "Facebook", "Hẹn giờ bài và reel lên Trang, đọc lượt xem", fb], ["youtube", "YouTube", "Đăng Shorts, video dài, đọc số kênh", yt], ["instagram", "Instagram", "Đăng reel lên tài khoản Business", ig]];
const gon = (L, dv) => L.slice(0, 3).join(", ") + (L.length > 3 ? ` và ${L.length - 3} ${dv} nữa` : "");

export function useKenh(thu, mo) {
  const [D, setD] = useState(null), [ten, setTen] = useState({}), [msg, setMsg] = useState({}), [dien, setDien] = useState([]), [cg, setCg] = useState("composio"), [M, setM] = useState({});
  const cho = msg => Object.values(msg).some(m => m.cho), docTen = useRef(false), moiNoi = useRef(false);
  const layM = async moi => { const r = await api("/api/cong" + (moi ? "?fresh=1" : "")); if (!r.error) setM(r); };
  usePoll(layM, 60000, mo && !thu);
  const lay = async moi => {
    const r = await api("/api/connect" + (moi ? "?fresh=1" : ""));
    if (r.error) return setD(d => d || { mat: true });
    setD(r);
    const co = s => (r.apps || []).some(a => a.slug === s && a.accounts.some(x => x.status === "ACTIVE"));
    if (Object.entries(msg).some(([s, x]) => x.cho && co(s))) { docTen.current = false; moiNoi.current = true; }   // vừa nối xong: đọc lại tên Trang
    setMsg(m => Object.fromEntries(Object.entries(m).filter(([s, x]) => !(x.cho && co(s)))));
    if ((co("facebook") || co("youtube")) && !docTen.current) {
      docTen.current = true;
      const t = await api("/api/sched_targets" + (moiNoi.current ? "?fresh=1" : "")); moiNoi.current = false;
      if (!t.error) setTen({ facebook: gon((t.fb || []).map(x => x.name.trim()), "Trang"), youtube: gon((t.yt || []).map(x => x.name.trim()), "kênh") });
    }
  };
  useEffect(() => { setMsg({}); setDien([]); setCg("composio"); }, [thu]);
  usePoll(() => lay(cho(msg)), cho(msg) ? 4000 : 20000, mo && !thu);
  const xong = s => thu ? dien.includes(s) : !!D && (D.apps || []).some(a => a.slug === s && a.accounts.some(x => x.status === "ACTIVE"));
  const mcp = i => thu ? dien.includes(i) : !!M[i];
  const noi = async s => {
    const dat = v => setMsg(m => ({ ...m, [s]: v }));
    if (thu) { dat({ cho: true, chu: "Diễn thử: trang cấp quyền tự mở ở đây" }); return setTimeout(() => { setDien(d => [...d, s]); dat({}); }, 1600); }
    const tab = window.open("about:blank", "_blank");   // mở ngay trong cú bấm, không thì trình duyệt chặn
    dat({ cho: true, chu: "Đang mở trang cấp quyền…" });
    const r = await api("/api/connect_link?toolkit=" + s, true);
    if (r.error) { if (tab) tab.close(); return dat({ loi: r.error }); }
    if (tab) tab.location = r.url;
    dat({ cho: true, chu: "Cấp quyền ở tab vừa mở", url: r.url });
  };
  return { D: thu ? { installed: true, logged_in: true } : D, xong, co: KENH.some(k => xong(k[0])) || mcp("metricool") || mcp("buffer"), mcp, cg, setCg, layM, noi, msg, ten, lay };
}

// 1 nút: thiếu thì tự cài, rồi mở trang đăng nhập và chờ. buoc = bước "noi" của lượt cài chính đang chạy, có thì theo dõi nó, không bật thêm lượt nữa.
export function useCong(xong, buoc, nghi, bo = "kenh") {
  const { D, ban, chay } = useCai(bo, false, nghi), b = buoc && buoc.st === "run" ? buoc : D && D.lan && D.lan.buoc[0], dang = !!b && b.st === "run", truoc = useRef(false);
  useEffect(() => { if (truoc.current && !dang) xong(); truoc.current = dang; }, [dang]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { b, dang, ban, bat: () => chay([bo === "kenh" ? "noi" : bo]) };
}
export const LinkCong = ({ b }) => b && b.st === "run" && b.url ? <>Đăng nhập ở tab vừa mở, xong là tự chạy tiếp. Không thấy tab thì <a href={b.url} target="_blank" rel="noreferrer">mở trang đăng nhập</a>.</> : b && b.st === "run" ? <>{b.note || "Đang chạy"}…</> : b && ["err", "skip"].includes(b.st) ? <>{b.note}</> : null;

export function NoiCong({ cong }) {
  return <div className="kn-cong"><div><b>Đăng nhập cổng kết nối 1 lần</b>
    <p role="status">{cong.b && cong.b.st !== "ok" ? <LinkCong b={cong.b} /> : "Growth Engine nối các kênh qua Composio. Máy tự cài phần còn thiếu rồi mở trang đăng nhập."}</p></div>
    <button type="button" className="ai-b" disabled={cong.dang || cong.ban} onClick={cong.bat}>{cong.dang ? "Đang chờ…" : "Đăng nhập"}</button></div>;
}

// Metricool / Buffer: đăng nhập 1 nút, xong thì chỉ luôn cách giao việc
function CongMcp({ K, thu, cong }) {
  const [id, ten, , , goi, gia] = CONG.find(c => c[0] === K.cg), ok = K.mcp(id), b = thu ? K.msg[id] : cong.b;
  return <div className="kn-cong"><div><b>{ok ? `✓ Đã nối ${ten}` : `Đăng nhập ${ten}`}</b>
    <p role="status">{ok ? `Vào chat, nói "hẹn bài này lên ${ten} 8 giờ sáng mai".` : thu ? (b && b.chu) || goi : b && b.st !== "ok" ? <LinkCong b={b} /> : goi}{!ok && <> <a href={gia} target="_blank" rel="noreferrer">Xem các gói</a></>}</p>
    <p>Dùng qua chat. Lịch đăng và nút Hẹn giờ trong app vẫn cần Composio.</p></div>
    {!ok && <button type="button" className="ai-b" disabled={thu ? !!(b && b.cho) : cong.dang || cong.ban} onClick={() => thu ? K.noi(id) : cong.bat()}>{(thu ? b && b.cho : cong.dang) ? "Đang chờ…" : "Đăng nhập"}</button>}</div>;
}

export default function Kenh({ K, cong, congM, thu }) {
  const D = K.D;
  return <section className="kn" aria-labelledby="kn-h"><header><h2 id="kn-h">Nối kênh của bạn</h2><Link to="/connect">Tất cả app kết nối</Link></header>
    <div className="kn-3" role="radiogroup" aria-label="Nối qua dịch vụ nào">{CONG.map(([i, ten, lam, logo]) => <label key={i} className={K.cg === i ? "chon" : ""}>
      <input type="radio" name="kn-cong" checked={K.cg === i} onChange={() => K.setCg(i)} /><img src={logo} alt="" /><span><b>{ten}{i === "composio" && <em>Khuyên dùng</em>}{i !== "composio" && K.mcp(i) && <em>Đã nối</em>}</b><small>{lam}</small></span></label>)}</div>
    {K.cg !== "composio" ? <CongMcp key={K.cg} K={K} thu={thu} cong={congM} /> : !D ? <p className="kn-c" role="status">Đang xem kênh nào đã nối…</p> : D.mat ? <p className="kn-c" role="status">Chưa đọc được kênh, máy đang tự thử lại.</p>
      : <>{!D.logged_in && <NoiCong cong={cong} />}
        <ul>{KENH.map(([s, ten, lam, logo]) => { const ok = K.xong(s), m = K.msg[s] || {};
          return <li key={s} className={ok ? "ok" : ""}><img src={logo} alt="" /><div><b>{ten}</b>
            <small className={m.loi ? "loi" : ""} role="status">{m.loi || m.chu || (ok ? K.ten[s] || "Đã kết nối" : lam)}{m.url && <> · <a href={m.url} target="_blank" rel="noreferrer">mở lại</a></>}</small></div>
            {ok ? <em>✓ Đã nối</em> : <button type="button" className="ai-b g" disabled={!D.logged_in || (m.cho && !m.url)} aria-label={"Kết nối " + ten} onClick={() => K.noi(s)}>{m.cho ? "Đang chờ" : "Kết nối"}</button>}</li>; })}</ul></>}
  </section>;
}
