// Trang Việc đang chạy (trang chung, không thuộc dự án): hàng chờ + thợ, hỏi /api/jobs 3 giây một lần (tab ẩn: 10 giây).
// Chuyển từ tools/workers.html (22/11/2026).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { toast, errText, eta, restartServer } from "../lib/toast.js";
import "./workers.css";

const KIND = { sched: "Hẹn giờ đăng", plangen: "Lên kế hoạch", scan: "Quét đối thủ", extract: "Đọc video mẫu", render: "Xuất video", plan: "Dựng từ kế hoạch", auto: "Làm theo mẫu", remix: "Biến tấu", fix: "Sửa theo góp ý", ideas: "Gợi ý ý tưởng", longdl: "Tải + phân tích video dài", postclone: "Làm bài đăng", postfix: "Sửa bài đăng" };
const STEP = { scanned: "Quét xong", rendered: "Xuất xong", cloned: "Dựng xong", extracted: "Đọc mẫu xong", error: "Lỗi", ideas_ready: "Có gợi ý" };
const cls = k => k === "render" ? "render" : k === "extract" ? "extract" : k === "scan" ? "ok" : "llm";
const dur = s => { s = Math.max(0, Math.round(s)); return s < 60 ? s + " giây" : s < 3600 ? Math.floor(s / 60) + " phút " + String(s % 60).padStart(2, "0") : Math.floor(s / 3600) + " giờ " + Math.floor(s % 3600 / 60) + " phút"; };
const hm = t => t ? new Date(t * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "";
const nameOf = j => j.title || j.key;
const subOf = j => [j.project_name, j.handle && j.handle !== "ke-hoach" ? "@" + j.handle : "", j.key.replace(/^plan_/, "bài ").replace(/^scan_/, "").replace(/^facebook_.*_/, "")].filter(Boolean).join(" · ");
// Trang chỉ có reel thì quét bài ảnh "lỗi" là chuyện thường: không tính (giống trang Dự án)
const isErr = r => r.step === "error" && !/^scan_.*_post_/.test(r.key || "");
const Tag = ({ k }) => <span className={"tag " + cls(k)}>{KIND[k] || k}</span>;
const Title = ({ j }) => <><div className="ttl" title={nameOf(j)}>{nameOf(j)}</div><div className="sub">{subOf(j)}</div></>;

function Retry({ k }) {
  const [busy, setBusy] = useState(false);
  return <button className="rt" type="button" disabled={busy} onClick={async () => {
    setBusy(true); const r = await api("/api/retry?key=" + encodeURIComponent(k), true);
    if (r.error) { setBusy(false); return toast(r.error, { err: true }); } toast("Đã chạy lại");
  }}>↻ Thử lại</button>;
}

function Log({ lines }) {
  const ref = useRef(null), atBottom = useRef(true);
  const txt = lines.join("\n") || "(trống)";
  // đang ở cuối thì giữ ở cuối khi có dòng mới (như bản cũ)
  useLayoutEffect(() => { const lg = ref.current; if (lg && atBottom.current) lg.scrollTop = lg.scrollHeight; }, [txt]);
  return <pre id="log" ref={ref} onScroll={e => { const lg = e.currentTarget; atBottom.current = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 20; }}>{txt}</pre>;
}

export default function Workers() {
  const [d, setD] = useState(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let fails = 0, t = 0, dead = false;
    const tick = async () => {
      const r = await api("/api/jobs");
      if (dead) return;
      if (r.error || !r.jobs) { if (++fails > 1) setLost(true); } else { fails = 0; setLost(false); setD(r); }
      t = setTimeout(tick, document.hidden ? 10000 : 3000);
    };
    tick();
    return () => { dead = true; clearTimeout(t); };
  }, []);
  const run = d ? d.jobs.filter(j => j.status === "running") : [];
  // tiêu đề tab có số việc đang chạy: "(2) Việc đang chạy · Growth Engine"
  useEffect(() => { document.title = (run.length ? `(${run.length}) ` : "") + "Việc đang chạy · Growth Engine"; }, [run.length]);

  const live = lost
    ? <span className="live"><i className="dot off" /><span>Mất kết nối máy chủ, đang thử lại… <button className="rt" type="button" onClick={restartServer}>Khởi động lại</button></span></span>
    : <span className="live"><i className="dot" /><span>{d ? "Cập nhật " + new Date(d.now * 1000).toLocaleTimeString("vi-VN") + " · 3 giây một lần" : "Đang tải…"}</span></span>;

  return (
    <div className="pg-workers">
      <header><h1>Growth <b>Engine</b> · Việc đang chạy</h1>{live}</header>
      {d && <Body d={d} run={run} />}
      {!d && <main><section className="tiles" /></main>}
    </div>
  );
}

function Body({ d, run }) {
  const errors = d.recent.filter(isErr).length;
  const q = d.jobs.filter(j => j.status === "queued");
  const dead = run.filter(j => j.alive === false), stuck = run.filter(j => j.seen && d.now - j.seen > 600);
  const done = d.recent.filter(r => r.step !== "error").length;
  const nR = run.filter(j => j.kind === "render").length;
  const ok = d.worker.alive || !d.jobs.length;
  const tile = (k, v, s, c) => <div className={"tile " + (c || "")} key={k}><div className="k">{k}</div><div className="v">{v}</div><div className="s">{s || "\u00a0"}</div></div>;
  // theo dự án
  const pj = {};
  for (const j of d.jobs) { const p = pj[j.project] ??= { name: j.project_name, run: 0, q: 0, kinds: {} }; j.status === "running" ? p.run++ : p.q++; p.kinds[j.kind] = (p.kinds[j.kind] || 0) + 1; }
  for (const r of d.recent) { const p = pj[r.project] ??= { name: r.project_name, run: 0, q: 0, kinds: {} }; p.done = (p.done || 0) + (r.step === "error" ? 0 : 1); p.err = (p.err || 0) + (isErr(r) ? 1 : 0); }
  const ps = Object.entries(pj);
  const qrow = j => <tr key={j.key + j.kind}><td><Tag k={j.kind} /></td><td><Title j={j} /></td><td className="n">{dur(d.now - j.t)}</td></tr>;
  const runs = [...run].sort((a, b) => (a.started || 0) - (b.started || 0));
  return (
    <main>
      <section className="tiles">
        {tile("Đang chạy", run.length, `${nR} đang xuất video (tối đa ${d.limits.render} cùng lúc) · ${run.length - nR} việc khác`, run.length ? "run" : "")}
        {tile("Chờ lượt", q.length, q.length ? "việc xếp hàng" : "hàng chờ trống")}
        {tile("Xong 1 giờ qua", d.recent_n - errors, "bài", done ? "ok" : "")}
        {tile("Lỗi 1 giờ qua", errors, errors ? "xem mục Vừa xong" : "không có", errors ? "bad" : "")}
        {tile("Máy làm việc", ok ? "Ổn" : "Đang dừng", d.worker.alive ? "sẵn sàng nhận việc" : (d.jobs.length ? "còn việc mà máy chưa chạy: bấm Khởi động lại" : "tự bật khi có việc"), ok ? "ok" : "bad")}
      </section>
      <section><h2>Theo dự án <span>việc đang chạy và chờ lượt</span></h2><div className="panel scroll">
        {ps.length ? <table><tbody><tr><th>Dự án</th><th>Loại việc</th><th className="n">Đang chạy</th><th className="n">Chờ lượt</th><th className="n">Xong 1 giờ</th><th className="n">Lỗi</th></tr>
          {ps.map(([id, p]) => <tr key={id}><td><b>{p.name}</b></td>
            <td>{Object.keys(p.kinds).length ? Object.entries(p.kinds).map(([k, n]) => <span key={k}><span className={"tag " + cls(k)}>{KIND[k] || k} {n}</span>{" "}</span>) : <span className="meta">không có việc</span>}</td>
            <td className="n">{p.run}</td><td className="n">{p.q}</td><td className="n">{p.done || 0}</td><td className={"n " + (p.err ? "warn" : "")}>{p.err || 0}</td></tr>)}
        </tbody></table> : <div className="empty">Không có việc nào.</div>}
      </div></section>
      <section><h2>Đang chạy <span id="run-n">{run.length ? run.length + " việc" : ""}{(dead.length || stuck.length) ? <> · <span className="warn">{dead.length + stuck.length} việc cần xem</span></> : null}</span></h2><div className="panel scroll">
        {run.length ? <table><tbody><tr><th>Việc</th><th>Bài</th><th>Tiến độ</th><th>Bước hiện tại</th><th className="n">Đã chạy</th><th className="n">Lần</th></tr>
          {runs.map(j => { const p = Math.round((j.pct || 0) * 100);
            return <tr key={j.key + j.kind}>
              <td><Tag k={j.kind} />{j.alive === false ? <> <span className="tag bad">bị dừng</span></> : j.seen && d.now - j.seen > 600 ? <> <span className="tag bad">không phản hồi {dur(d.now - j.seen)}</span></> : null}</td>
              <td><Title j={j} /></td>
              <td>{j.pct == null ? <span className="pct">đang chạy</span> : <><div className="bar"><i style={{ width: p + "%" }} /></div><div className="pct">{p}%</div></>}{j.eta != null && <div className="pct">{eta(j.eta)}</div>}</td>
              <td><div className="sub" title={j.msg || ""}>{j.msg || "…"}</div></td>
              <td className="n">{dur(d.now - (j.started || j.t))}</td><td className="n">{j.tries}</td></tr>; })}
        </tbody></table> : <div className="empty">Không có việc nào đang chạy.</div>}
      </div></section>
      <section className="cols">
        <div><h2>Chờ lượt <span>{q.length ? q.length + " việc" : ""}</span></h2><div className="panel scroll">
          {q.length ? <><table><tbody><tr><th>Việc</th><th>Bài</th><th className="n">Đã chờ</th></tr>{q.slice(0, 12).map(qrow)}</tbody></table>
            {q.length > 12 && <details><summary>Xem thêm {q.length - 12} việc</summary><table><tbody>{q.slice(12).map(qrow)}</tbody></table></details>}</> : <div className="empty">Hàng chờ trống.</div>}
        </div></div>
        <div><h2>Vừa xong <span>trong 1 giờ qua</span></h2><div className="panel scroll">
          {d.recent.length ? <table><tbody><tr><th>Lúc</th><th>Kết quả</th><th>Bài</th></tr>
            {d.recent.slice(0, 25).map((r, i) => <tr key={i + r.key}><td className="n">{hm(r.t)}</td><td><span className={"tag " + (r.step === "error" ? "bad" : "ok")}>{STEP[r.step] || r.step}</span></td>
              <td><div className="ttl" title={nameOf(r)}>{nameOf(r)}</div><div className="sub" title={r.msg || ""}>
                {r.step === "error" ? <>{r.project_name + " · " + errText(r.msg).say}{!/^scan_/.test(r.key) && <> <Retry k={r.key} /></>}</>
                  : r.step === "scanned" || /Soát:/.test(r.msg) ? (r.step === "scanned" ? r.project_name + " · " : "") + r.msg : subOf(r)}
              </div></td></tr>)}
          </tbody></table> : <div className="empty">Chưa có bài nào xong trong 1 giờ qua.</div>}
        </div></div>
      </section>
      <section><details className="techd"><summary>Chi tiết kỹ thuật <span>cho người cài app</span></summary>
        <div className="meta" style={{ margin: "8px 0" }}>Thợ: {d.worker.alive ? "sống" : "tắt"}{d.worker.pid ? " · pid " + d.worker.pid : ""} · Tải máy {d.load[0]} ({d.cpus} nhân, 5 phút {d.load[1]}) · Giới hạn: {d.limits.llm} việc Claude, {d.limits.render} xuất video cùng lúc</div>
        <div className="panel"><Log lines={d.log || []} /></div></details></section>
    </main>
  );
}
