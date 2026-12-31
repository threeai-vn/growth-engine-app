// Thực chiến (17/12/2026): buổi quay OBS (live, demo màn hình) → máy tự chép lời, chọn đoạn, che tên, cắt nháp (tools/thucchien.py).
// Anh: "có resource là dứt, target vô cái obs folder đó". Trang chỉ để xem, bỏ bớt đoạn, thêm tên cần che, duyệt. Không đăng gì từ đây.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, usePoll } from "../lib/api.js";
import { useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import "./thucchien.css";

const mmss = s => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const ngay = id => `${id.slice(8, 10)}/${id.slice(5, 7)} · ${id.slice(11, 13)}:${id.slice(14, 16)}`;
const BUSY = ["cho", "nghe", "chon", "che", "cat"];
const ST = { moi: "Mới", thu: "Quay thử", cho: "Đang chờ", nghe: "Chép lời", chon: "Chọn đoạn", che: "Che tên", cat: "Đang cắt", xong: "Chờ duyệt", loi: "Có lỗi" };
const STEPS = [["nghe", "Chép lời"], ["chon", "Chọn đoạn"], ["che", "Che tên"], ["cat", "Cắt nháp"]];
const nhan = x => (x.duyet ? "Đã duyệt" : ST[x.status] || x.status);

export default function ThucChien() {
  useTitle("Cắt buổi live", { noProject: true });
  const [sp, setSp] = useSearchParams();
  const [D, setD] = useState(null), [bad, setBad] = useState(""), [sending, setSending] = useState(false);
  const load = () => api("/api/thucchien").then(d => { if (d.error) setBad(d.error); else { setD(d); setBad(""); } });
  usePoll(load, 5000);
  const act = async body => {
    setSending(true); const r = await api("/api/thucchien", body); setSending(false);
    if (r.error) { toast(r.error, { err: true }); return null; }
    setD(r.state || r); return r;
  };
  if (!D) return <div className="pg-thucchien"><p className="nil">{bad || "Đang mở…"}</p></div>;
  const cur = D.items.find(x => x.id === sp.get("b")) || D.items.find(x => x.status !== "thu") || D.items[0];
  return <div className="pg-thucchien">
    <header>
      <div><h1>Cắt buổi live</h1><p>Quay xong trong OBS là máy tự cắt bản nháp. Đang theo dõi <code>{D.folder.replace(/^\/Users\/[^/]+/, "~")}</code> · ổ còn {D.free} GB</p></div>
      <label className="sw"><input type="checkbox" checked={D.auto} disabled={sending} onChange={e => act({ act: "auto", on: e.target.checked })} /> Tự làm khi quay xong</label>
    </header>
    {D.quay.map(q => <div key={q.id} className="live">● OBS đang ghi · {(q.size / 1e9).toFixed(2)} GB. Dừng ghi là máy bắt đầu làm.</div>)}
    {!cur ? <p className="nil">Chưa có buổi quay nào. Mở OBS, bấm Bắt đầu ghi.</p> : <div className="body">
      <nav aria-label="Các buổi quay">{D.items.map(x => <button key={x.id} className={x.id === cur.id ? "on" : ""} onClick={() => setSp({ b: x.id }, { replace: true })}>
        <b>{x.title || "Buổi quay " + ngay(x.id)}</b><small>{ngay(x.id)} · {mmss(x.dur)}</small><i className={x.duyet ? "ok" : x.status}>{nhan(x)}</i></button>)}</nav>
      <Buoi key={cur.id} m={cur} act={act} sending={sending} />
    </div>}
  </div>;
}

function Buoi({ m, act, sending }) {
  const busy = BUSY.includes(m.status), keep = m.keep || [];
  const sig = JSON.stringify([keep.map(k => k.on !== false), m.hide || []]);
  const [on, setOn] = useState([]), [hide, setHide] = useState(""), [title, setTitle] = useState(m.title || "");
  const v = useRef(null);
  useEffect(() => { setOn(keep.map(k => k.on !== false)); setHide((m.hide || []).join("\n")); }, [sig]);   // eslint-disable-line
  useEffect(() => { setTitle(m.title || ""); }, [m.title]);
  const hs = hide.split("\n").map(x => x.trim()).filter(Boolean);
  const doi = JSON.stringify([on, hs]) !== sig;
  const tong = keep.reduce((a, k, i) => a + (on[i] ? k.b - k.a : 0), 0);
  const seek = t => { if (v.current) { v.current.currentTime = t; v.current.play().catch(() => {}); } };
  const luuTen = () => { if (title.trim() && title.trim() !== m.title) act({ act: "ten", id: m.id, title }); };
  const buoc = STEPS.findIndex(s => s[0] === m.status);

  if (busy) return <section className="main"><h2>{m.step || ST[m.status]}{m.pc > 0 ? ` · ${m.pc}%` : ""}</h2>
    <ol className="steps">{STEPS.map((s, i) => <li key={s[0]} className={i < buoc ? "done" : i === buoc ? "now" : ""}>{s[1]}</li>)}</ol>
    <p className="mute">Buổi quay {mmss(m.dur)}. Bạn rời trang được, máy vẫn làm tiếp.</p></section>;
  if (!m.url || m.status !== "xong") return <section className="main"><h2>{m.status === "loi" ? "Chưa làm xong" : "Buổi quay " + mmss(m.dur)}</h2>
    {m.err && <p className="err">{m.err}</p>}
    {m.co_goc ? <button className="btn pri" disabled={sending} onClick={() => act({ act: "chay", id: m.id })}>{m.status === "loi" ? "Làm tiếp" : "Cắt bản nháp"}</button> : <p className="err">Không thấy file gốc. Đưa file về đúng thư mục OBS rồi thử lại.</p>}</section>;

  return <section className="main two">
    <div className="l">
      <video ref={v} src={m.url} controls playsInline preload="metadata" />
      <input className="ti" aria-label="Tiêu đề" value={title} onChange={e => setTitle(e.target.value)} onBlur={luuTen} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} />
      {m.dung && <a className="btn pri" style={{ display: "inline-block", margin: "12px 0 4px", textDecoration: "none" }} href={`http://127.0.0.1:3030/${m.dung}`} target="_blank" rel="noreferrer">Mở bản dựng trong Studio</a>}
      <p className="mute">{mmss(m.dur)} → <b>{mmss(m.cut)}</b> · làm mờ {m.che || 0} chỗ{m.sot ? (m.sot.length ? ` · còn ${m.sot.length} chỗ nên xem lại: ${m.sot.slice(0, 6).map(x => mmss(x[0])).join(", ")}` : " · đã đọc lại, không còn sót") : ""}{m.chot ? ` · “${m.chot}”` : ""}</p>
      <div className="chs">{(m.chuong || []).map((c, i) => <button key={i} onClick={() => seek(c[0])}><b>{mmss(c[0])}</b> {c[1]}</button>)}</div>
      {(m.reels || []).length > 0 && <details><summary>{m.reels.length} ý làm reel được</summary>{m.reels.map((r, i) => <p key={i}><b>{r.t}</b> <span className="mute">{mmss(r.a)}–{mmss(r.b)} của bản gốc. {r.why}</span></p>)}</details>}
    </div>
    <div className="r">
      <h3>Đoạn giữ lại <small>khoảng {mmss(tong)} trước khi bỏ lặng</small></h3>
      <div className="ks">{keep.map((k, i) => <label key={i} className={on[i] ? "" : "off"}><input type="checkbox" checked={!!on[i]} onChange={() => setOn(o => o.map((x, j) => (j === i ? !x : x)))} /><span>{k.n}</span><small>{mmss(k.a)}–{mmss(k.b)}</small></label>)}</div>
      <h3>Tên cần che <small>mỗi dòng 1 tên, email và số điện thoại tự che</small></h3>
      <textarea aria-label="Tên cần che" rows={4} value={hide} onChange={e => setHide(e.target.value)} />
      <p className="mute">Máy chỉ che chữ trên hình, không tắt tiếng lúc đọc tên. Xem lại một lượt trước khi đăng.</p>
      <div className="bt">
        {doi ? <button className="btn pri" disabled={sending || !on.some(Boolean)} onClick={() => act({ act: "cat", id: m.id, on, hide: hs })}>Cắt lại</button>
          : m.duyet ? <button className="btn" onClick={() => act({ act: "mo", id: m.id })}>Mở thư mục</button>
          : <button className="btn pri" disabled={sending} onClick={async () => { const r = await act({ act: "duyet", id: m.id }); if (r) toast("Đã chép ra Video đã render"); }}>Duyệt, chép ra thư mục thành phẩm</button>}
        {doi && <button className="btn" onClick={() => { setOn(keep.map(k => k.on !== false)); setHide((m.hide || []).join("\n")); }}>Bỏ thay đổi</button>}
      </div>
    </div>
  </section>;
}
