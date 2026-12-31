// Công nghệ của dự án: thiết lập đang chạy (đọc thẳng project.json), công cụ riêng (projects/<pid>/cong-nghe.md), sổ chung (resources/cong-nghe.md).
// Chuyển từ tools/tech.html sang React (22/11/2026). Dữ liệu: GET /api/tech?p=.
import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import "./tech.css";

// Dòng ghi chú: "- x" / "1. x" là mục danh sách, dòng khác là đoạn văn (giống hàm li() của bản cũ)
function Lines({ text }) {
  const out = []; let ul = [];
  const flush = () => { if (ul.length) out.push(<ul key={out.length}>{ul}</ul>); ul = []; };
  text.forEach((x, i) => {
    if (x.startsWith("- ")) ul.push(<li key={i}>{x.slice(2)}</li>);
    else if (/^\d+\.\s/.test(x)) ul.push(<li key={i}>{x.replace(/^\d+\.\s/, "")}</li>);
    else { flush(); out.push(<p key={out.length}>{x}</p>); }
  });
  flush();
  return out;
}

export default function Tech() {
  const { pid } = useApp();
  useTitle("Công nghệ");
  const [D, setD] = useState(null), [Q, setQ] = useState("");
  useEffect(() => { setD(null); api("/api/tech?p=" + encodeURIComponent(pid)).then(setD); }, [pid]);
  const hit = (...a) => !Q || a.join(" ").toLowerCase().includes(Q);
  const filt = gs => gs.map(g => ({ ...g, items: g.items.filter(i => hit(i.name, i.use, g.name)) })).filter(g => g.items.length);
  const cards = gs => filt(gs).map(g => (
    <div className="tg" key={g.name}><h3>{g.name} · {g.items.length}</h3><div className="tgrid">{g.items.map(i => (
      <a key={i.name + i.url} className="tc" href={i.url} target="_blank" rel="noopener"><b>{i.name}</b><span>{i.use}</span><small>{i.url.replace(/^https?:\/\//, "")} ↗</small></a>))}</div></div>));
  const notes = ns => Q ? null : ns.map(n => <div className="tnote" key={n.name}><h4>{n.name}</h4><Lines text={n.text} /></div>);

  let body;
  if (!D) body = <div className="meta" style={{ marginTop: 24 }}>Đang tải…</div>;
  else if (D.error) body = <div className="empty">Không đọc được công nghệ của dự án: {D.error}</div>;
  else {
    const auto = filt(D.auto).map(g => (
      <div className="tg" key={g.name}><h3>{g.name}</h3><table className="cfg"><tbody>{g.items.map(i => <tr key={i.name + i.src}><td>{i.name}</td><td>{i.use}</td><td><code>{i.src}</code></td></tr>)}</tbody></table></div>));
    body = <>
      <section id="dang-chay"><h2>Đang chạy ở dự án này</h2><p className="meta">Đọc thẳng từ {D.config} mỗi lần mở trang, nên luôn đúng với thiết lập hiện tại. Cột phải là tên khoá trong file đó.</p>
        {auto.length ? auto : <div className="empty">Không có thiết lập nào khớp “{Q}”.</div>}</section>
      <section id="rieng"><h2>Riêng của dự án</h2><p className="meta">Thư viện, dữ liệu, quy trình chỉ dự án này dùng.</p>
        {D.own ? <>{D.own.intro.map((x, i) => <p key={i} className="meta">{x}</p>)}{cards(D.own.groups)}{notes(D.own.notes)}<p className="meta" style={{ marginTop: 12 }}>File gốc: {D.own.file} · sửa file này là trang đổi theo.</p></>
          : <div className="empty">Dự án này chưa có ghi chú công nghệ riêng. Tạo file <code>{D.own_path}</code> (dòng "# Tên", mỗi "## Nhóm" một bảng Tên | Dùng để | Link; "## …" không có bảng thành ghi chú) là hiện ở đây.</div>}</section>
      <section id="chung"><h2>Dùng chung mọi dự án</h2><p className="meta">Nền tảng Growth Engine mà dự án này chạy trên.</p>
        {D.common ? <>{cards(D.common.groups)}{notes(D.common.notes)}<p className="meta" style={{ marginTop: 12 }}>File gốc: {D.common.file} · dùng chung cho mọi dự án; nhóm không liên quan tới dự án này đã được ẩn.</p></>
          : <div className="empty">Chưa có sổ công nghệ chung (resources/cong-nghe.md).</div>}</section>
    </>;
  }
  // nhảy tới mục trong trang (không đổi URL để không lẫn với định tuyến)
  const jump = id => e => { e.preventDefault(); const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); };
  return (
    <div className="pg-tech">
      <header>
        <h1><span>{D && !D.error ? D.name : "…"}</span> · <b>Công nghệ</b></h1>
        <div className="meta">{D && !D.error ? D.desc : ""}</div>
        <div className="tnav"><a href="#dang-chay" onClick={jump("dang-chay")}>Đang chạy</a><a href="#rieng" onClick={jump("rieng")}>Riêng của dự án</a><a href="#chung" onClick={jump("chung")}>Dùng chung</a>
          <input value={Q} onChange={e => setQ(e.target.value.trim().toLowerCase())} placeholder="Tìm công cụ, thư viện, thiết lập…" /></div>
      </header>
      <main id="body">{body}</main>
    </div>
  );
}
