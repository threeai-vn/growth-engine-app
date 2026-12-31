// Trang Quy trình: vẽ quy trình dựng của dự án từ projects/<pid>/quy-trinh.json (GET /api/flow?p=).
// Bản React đầu tiên của Growth Engine (22/11/2026), thay tools/quy-trinh.html.
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { legacyUrl } from "../lib/terms.js";
import Go from "../shell/Go.jsx";
import s from "./quy-trinh.module.css";

const Chips = ({ items }) => (
  <div className={s.chips}>{(items || []).map(x => <span key={x} className={s.chip}>{x}</span>)}</div>
);
const List = ({ items }) => <ul className={s.ul}>{items.map(x => <li key={x}>{x}</li>)}</ul>;

function Step({ st, pid, active, refFn }) {
  const me = st.ai === "anh";
  return (
    <div className={`${s.step} ${me ? s.anh : ""}`}>
      <div className={s.spine}><div className={s.num}>{st.so}</div><div className={s.bar} /></div>
      <section ref={refFn} className={`${s.card} ${active ? s.hl : ""}`} aria-label={`Bước ${st.so}: ${st.ten}`}>
        <div className={s.head}>
          <h3>{st.ten}</h3>
          <span className={s.who}>{me ? "Anh" : "Máy"}</span>
          {st.trang && <Go className={s.go} to={legacyUrl(st.trang, pid)}>Mở trang →</Go>}
        </div>
        <p className={s.lam}>{st.lam}</p>
        <div className={s.grid}>
          {st.vao?.length > 0 && <div className={`${s.blk} ${st.vao.length > 3 ? s.full : ""}`}><b>Đọc luật / đầu vào</b><Chips items={st.vao} /></div>}
          {st.luat && <div className={`${s.blk} ${s.full}`}><b>Luật chính</b><List items={st.luat} /></div>}
          {st.cach_doc && (
            <div className={`${s.blk} ${s.full}`}><b>Bảng cách đọc</b>
              <table className={s.table}><thead><tr><th>Viết trong lời</th><th>Máy đọc thành</th><th>Duyệt</th></tr></thead>
                <tbody>{st.cach_doc.map(r => <tr key={r[0]}><td>{r[0]}</td><td className={s.say}>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody></table>
            </div>
          )}
          {st.kiem && <div className={`${s.blk} ${s.full}`}><b>Kiểm tra</b><List items={st.kiem} /></div>}
          {st.ra && <div className={s.blk}><b>Ra</b><span className={s.out}>{st.ra}</span></div>}
        </div>
        {st.moi?.length > 0 && <div className={s.news}>{st.moi.map(x => <span key={x}>{x}</span>)}</div>}
      </section>
    </div>
  );
}

export default function QuyTrinh() {
  const { pid } = useApp();
  useTitle("Quy trình");
  const [F, setF] = useState(null);
  const [active, setActive] = useState("");
  const cards = useRef({});
  useEffect(() => { api("/api/flow?p=" + encodeURIComponent(pid)).then(setF); }, [pid]);

  if (!F) return <main className={s.main}><p className={s.meta}>Đang tải quy trình…</p></main>;
  if (F.error || !F.buoc) return (
    <main className={s.main}><h1 className={s.h1}>Quy trình</h1>
      <div className={s.empty}>Dự án này chưa có file quy trình. Tạo <span className={s.chip}>projects/{pid || "<dự án>"}/quy-trinh.json</span> rồi tải lại trang.</div>
    </main>
  );

  const S = F.buoc, byId = id => S.find(x => x.id === id) || { ten: id, so: "?" };
  const go = id => {
    const c = cards.current[id]; if (!c) return;
    c.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    setActive(id);
  };
  return (
    <main className={s.main}>
      <h1 className={s.h1}>{F.ten}</h1>
      <div className={s.meta}>{F.tom_tat}{F.cap_nhat && ` · cập nhật ${F.cap_nhat}`}</div>
      <div className={s.legend}><span><i style={{ background: "var(--you)" }} />Bạn làm</span><span><i style={{ background: "var(--me)" }} />Máy làm</span><span><i style={{ background: "var(--new)" }} />Mới thêm</span></div>

      <nav className={s.rail} aria-label="Các bước">
        {S.map(st => (
          <button key={st.id} type="button" className={st.ai === "anh" ? s.anh : ""} onClick={() => go(st.id)}>
            <span className={s.dot}>{st.so}</span>{st.moi?.length > 0 && <span className={s.nb} title="Có thay đổi mới" />}<span className={s.lbl}>{st.ten}</span>
          </button>
        ))}
      </nav>

      <h2 className={s.h2}>Từng bước</h2>
      <div>{S.map(st => <Step key={st.id} st={st} pid={pid} active={active === st.id} refFn={el => (cards.current[st.id] = el)} />)}</div>

      {F.vong?.length > 0 && <>
        <h2 className={s.h2}>Vòng sửa khi chưa đạt</h2>
        <div className={s.loops}>{F.vong.map((v, i) => (
          <div key={i} className={s.loop}>
            <div className={s.arrow}>{byId(v.tu).so} {byId(v.tu).ten} <em>↩</em> {byId(v.ve).so} {byId(v.ve).ten}</div>
            <p><b>Khi:</b> {v.khi}</p><p><b>Làm:</b> {v.cach}</p>
          </div>
        ))}</div>
      </>}

      {F.luat_theo_viec?.length > 0 && <>
        <h2 className={s.h2}>Luật nằm ở đâu</h2>
        <div className={s.card}><table className={s.table}><thead><tr><th>Việc</th><th>File</th></tr></thead>
          <tbody>{F.luat_theo_viec.map(r => <tr key={r[0]}><td>{r[0]}</td><td><Chips items={String(r[1]).split(" · ")} /></td></tr>)}</tbody></table></div>
      </>}
      <p className={s.meta} style={{ marginTop: 28 }}>Nguồn: <span className={s.chip}>projects/{pid}/quy-trinh.json</span>. Sửa file là trang đổi theo.</p>
    </main>
  );
}
