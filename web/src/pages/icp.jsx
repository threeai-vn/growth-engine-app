// Thị trường & ICP: nghiên cứu thị trường + chân dung người xem/đọc của từng dự án.
// Dữ liệu: projects/<pid>/icp.json (GET /api/icp). Mỗi số liệu có nguồn, kỳ, link, độ tin. Không có số tự ước lượng.
// 09/12/2026 bố cục lại: đầu trang gọn + thanh tab (Tổng quan / Chân dung / Cách viết / Số liệu / Người làm nội dung / Chỗ thiếu),
// mỗi lúc chỉ 1 phần. Chữ tiêu đề lấy từ icp.json (eye, title, title_mark, persona_title, impl_title, rules_title, creators_title).
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, usePid } from "../lib/api.js";
import { useTitle } from "../lib/app.jsx";
import "./icp.css";

const REL = { official: ["Chính thức", "ok"], press: ["Báo dẫn nguồn chính thức", "ok2"], survey: ["Khảo sát", "sv"], estimate: ["Ước tính tư nhân", "es"] };
const isLong = v => String(v || "").length > 12;

function Stat({ s }) {
  const r = REL[s.rel] || [s.rel || "", ""];
  const long = isLong(s.value);
  return <li className={"st" + (long ? " wide" : "")}>
    {!long && <div className="st-v">{s.value}{s.unit && <small>{s.unit}</small>}</div>}
    <div className="st-b">
      <b>{s.label}</b>
      {long && <div className="st-t">{s.value}{s.unit && <small> {s.unit}</small>}</div>}
      {s.note && <p>{s.note}</p>}
      <div className="st-m">
        {s.period && <span>{s.period}</span>}
        {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.src || "Nguồn"} ↗</a> : <span>{s.src}</span>}
        {r[0] && <em className={r[1]}>{r[0]}</em>}
      </div>
    </div>
  </li>;
}

function Persona({ p }) {
  return <article className="p">
    <b className="p-n">{p.name}</b>
    {p.share && <p className="p-s">{p.share}</p>}
    <p className="p-w">{p.who}</p>
    {p.why && <div className="p-y"><span>Vì sao đọc</span>{p.why}</div>}
    {p.hook && <div className="p-k"><span>Câu mở mẫu</span>“{p.hook}”</div>}
    <details className="p-more"><summary>Chi tiết</summary>
      {p.day && <p className="p-d">{p.day}</p>}
      <dl>
        {p.pains && <><dt>Đang kẹt</dt><dd>{p.pains.join(" · ")}</dd></>}
        {p.apps && <><dt>Dùng</dt><dd>{p.apps.join(" · ")}</dd></>}
        {p.words && <><dt>Hay nói</dt><dd className="q">{p.words.map(w => "“" + w + "”").join("  ")}</dd></>}
        {p.fear && <><dt>Sợ / hiểu sai</dt><dd>{p.fear.join(" · ")}</dd></>}
      </dl>
      {p.basis && <p className="p-b">Dựa trên: {p.basis}</p>}
    </details>
  </article>;
}

const List = ({ items }) => <ol className="imp">{items.map((x, i) => <li key={i}><b>{x.t}</b><span>{x.d}{x.src && <em className="rsrc"> · {x.src}</em>}</span></li>)}</ol>;

export default function Icp() {
  useTitle("Thị trường & ICP");
  const pid = usePid();
  const [D, setD] = useState(null), [err, setErr] = useState("");
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState("");
  useEffect(() => { setD(null); setErr(""); api(`/api/icp?p=${encodeURIComponent(pid)}`).then(r => r.error ? setErr(r.error) : setD(r)); }, [pid]);
  const secs = D ? D.sections || [] : [];
  const sec = sp.get("t") || "all";
  const s = q.trim().toLowerCase();
  const shown = useMemo(() => secs.filter(x => sec === "all" || x.id === sec).map(x => ({ ...x, stats: (x.stats || []).filter(t => !s || JSON.stringify(t).toLowerCase().includes(s)) })).filter(x => x.stats.length), [secs, sec, s]);

  if (err) return <div className="pg-icp"><p className="emp">{err}</p></div>;
  if (!D) return <div className="pg-icp"><p className="emp">Đang tải…</p></div>;
  if (D.empty) return <div className="pg-icp"><header className="hd"><span className="eye">{D.name} · Thị trường & ICP</span><h1>Chưa có nghiên cứu thị trường</h1>
    <p className="lead">Trang này sẽ trả lời: thị trường của dự án lớn cỡ nào, người xem là ai, vì sao họ xem, và áp vào nội dung thế nào. Mọi số đều có nguồn.</p>
    <p className="sub">Nhờ Claude: "research thị trường cho dự án {D.name}". Kết quả ghi vào projects/{pid}/icp.json.</p></header></div>;

  const all = secs.flatMap(x => x.stats || []);
  const srcN = new Set(all.map(x => x.url || x.src)).size;
  const key = all.filter(x => x.key);
  const P = D.personas || [], IMP = D.implications || [], RU = D.rules || [], CR = D.creators || [], GA = D.gaps || [];
  const TABS = [["tq", "Tổng quan", null], P.length && ["ps", "Chân dung", P.length], (IMP.length || RU.length) && ["viet", "Cách viết", IMP.length + RU.length],
    ["so", "Số liệu", all.length], CR.length && ["cr", "Người làm nội dung", CR.length], GA.length && ["gap", "Chỗ thiếu", GA.length]].filter(Boolean);
  const v = TABS.some(t => t[0] === sp.get("v")) ? sp.get("v") : "tq";
  const go = (nv, t) => setSp(Object.fromEntries([["v", nv], ...(t ? [["t", t]] : [])]), { replace: true });

  return <div className="pg-icp">
    <header className="hd">
      <span className="eye">{D.eye || D.name + " · ICP"} · cập nhật {D.updated} · {all.length} số liệu · {srcN} nguồn</span>
      <h1>{D.title || "Chân dung tệp"}{D.title_mark && <> <mark>{D.title_mark}</mark></>}</h1>
      <p className="lead">{D.one_line}</p>
    </header>

    <nav className="vt">{TABS.map(([k, l, n]) => <button type="button" key={k} className={v === k ? "on" : ""} onClick={() => go(k)}>{l}{n != null && <i>{n}</i>}</button>)}</nav>

    {v === "tq" && <>
      {key.length > 0 && <section>
        <h2>Con số cần nhớ</h2>
        <div className="kpi">{key.map((k, i) => { const val = k.kv ? k.kv[0] : k.value, un = k.kv ? k.kv[1] : k.unit;
          return <a key={i} className="k" href={k.url} target="_blank" rel="noopener noreferrer" title={k.label + " · " + k.src}>
            <div className={"k-v" + (String(val).length > 8 ? " sm" : "")}>{val}{un && <small>{un}</small>}</div>
            <div className="k-l">{k.key === true ? k.label : k.key}</div><div className="k-p">{k.period} · {k.src}</div></a>; })}</div>
      </section>}
      {(D.answers || []).length > 0 && <section>
        <h2>Trả lời nhanh</h2>
        <div className="ans">{D.answers.map((x, i) => <div key={i} className="an"><b>{x.q}</b><p>{x.a}</p></div>)}</div>
      </section>}
    </>}

    {v === "ps" && <section>
      <h2>{D.persona_title || "Người xem là ai"}</h2>
      {D.persona_note && <p className="sub">{D.persona_note}</p>}
      <div className="ps">{P.map((p, i) => <Persona key={i} p={p} />)}</div>
    </section>}

    {v === "viet" && <div className="two">
      {IMP.length > 0 && <section><h2>{D.impl_title || "Áp vào nội dung educate"}</h2><List items={IMP} /></section>}
      {RU.length > 0 && <section><h2>{D.rules_title || "Luật viết và đăng"}</h2><List items={RU} /></section>}
    </div>}

    {v === "so" && <section>
      <div className="bar">
        <div className="tabs">
          <button type="button" className={sec === "all" ? "on" : ""} onClick={() => go("so")}>Tất cả <i>{all.length}</i></button>
          {secs.map(x => <button type="button" key={x.id} className={sec === x.id ? "on" : ""} onClick={() => go("so", x.id)}>{x.title} <i>{(x.stats || []).length}</i></button>)}
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm số liệu, nguồn…" />
      </div>
      {shown.map(x => <div className="sec" key={x.id}>
        <h3>{x.title}</h3>
        {x.lead && <p className="sub">{x.lead}</p>}
        <ul className="sts">{x.stats.map((t, i) => <Stat key={i} s={t} />)}</ul>
      </div>)}
      {!shown.length && <p className="emp">Không có số liệu khớp.</p>}
    </section>}

    {v === "cr" && <section>
      <h2>{D.creators_title || "Người làm nội dung cùng mảng"}</h2>
      <div className="crw"><table className="cr"><thead><tr><th>Tên</th><th>Theo dõi</th><th>Chủ đề</th><th>Nhịp đăng</th><th>Ngôn ngữ</th></tr></thead>
        <tbody>{CR.map((c, i) => <tr key={i}><td>{c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.name} ↗</a> : c.name}</td><td className="num">{c.followers}</td><td>{c.topic}</td><td>{c.cadence}</td><td>{c.lang}</td></tr>)}</tbody></table></div>
    </section>}

    {v === "gap" && <section>
      <h2>Chỗ còn thiếu, số lệch nhau</h2>
      <ul className="gaps">{GA.map((g, i) => <li key={i}>{g}</li>)}</ul>
    </section>}

    <p className="foot">Dữ liệu ở projects/{pid}/icp.json. Mọi số có nguồn và kỳ; số chỉ có ở báo thì ghi rõ. Không có số tự ước lượng.</p>
  </div>;
}
