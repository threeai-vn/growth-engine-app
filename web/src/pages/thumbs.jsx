// Ảnh bìa: một chỗ cho bìa của MỌI video trong dự án (23/11/2026).
// Bìa ghép từ mặt thật ở Xưởng ảnh bìa (tools/thumb_studio.py) → thumbs/Studio.jsx
// Video đang mở nằm trên URL (?e=slug) để mở lại / gửi link đúng chỗ.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, usePoll } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import Studio from "./thumbs/Studio.jsx";
import "./thumbs.css";

// bước của Xưởng (thumb_studio.step_of) → chữ ngắn trên cột trái
const RST = { pending: ["Chờ duyệt", "y"], ok: ["Đã duyệt", "g"], "": ["Xem trước", ""] };
const STEP = { concept: ["Concept", ""], faces: ["Chọn mặt", ""], make: ["Ghép", ""], pick: ["Chờ chọn", "y"], done: ["Đã chốt", "g"] };

export default function Thumbs() {
  const { pid, name, setFlowState } = useApp();
  useTitle("Ảnh bìa");
  const [q, setQ] = useSearchParams();
  const P = "p=" + encodeURIComponent(pid);
  const [xs, setXs] = useState(null);
  const [rivals, setRivals] = useState(null), [rcs, setRcs] = useState(null);

  const loadR = useCallback(() => api("/api/vcover?" + P).then(d => setRcs(d.list || [])), [P]);
  const loadX = useCallback(() => api("/api/thumbstudio?" + P).then(d => setXs(d.list || [])), [P]);
  useEffect(() => {
    let dead = false; setXs(null); setRivals(null); setRcs(null);
    loadX(); loadR();
    api("/api/thumb_rivals?" + P).then(r => { if (!dead) setRivals(r.list || []); });
    return () => { dead = true; };
  }, [pid]);
  useEffect(() => { const f = () => loadX(); addEventListener("rr-changed", f); return () => removeEventListener("rr-changed", f); }, [loadX]);
  usePoll(loadX, 2000, !!(xs && xs.some(x => x.busy)));   // có bìa đang chạy: cột trái cập nhật bước + vòng quay

  // video đang mở: e= trên URL; chưa có thì bìa Xưởng chưa chốt đầu tiên
  const e = q.get("e") || "";
  // bìa đầu của bộ bìa 1 tập (16:9 trước, rồi Reel 1…)
  const first = ep => (xs || []).filter(v => v.bo === ep).sort((a, b) => (a.piece === "long" ? -1 : b.piece === "long" ? 1 : a.piece < b.piece ? -1 : 1))[0];
  const cur = useMemo(() => {
    if (!xs || !rcs) return null;
    // 03/12/2026: bộ bìa của tập Remotion làm trong Xưởng (tools/thumb_bo.py, slug <tập>-long / <tập>-r1…); link cũ e=rc-<tập> mở bìa đầu của bộ
    if (e.startsWith("rc-")) { const x = first(e.slice(3)); if (x) return { kind: "x", slug: x.slug, it: x }; }
    if (!e) { const r = rcs.find(v => v.st === "pending"), x = r && first(r.ep); if (x) return { kind: "x", slug: x.slug, it: x }; }
    const x = xs.find(v => v.slug === e); if (x) return { kind: "x", slug: e, it: x };
    const d = xs.find(v => v.step !== "done") || xs[0];
    return d ? { kind: "x", slug: d.slug, it: d } : null;
  }, [xs, rcs, e]);
  const open = slug => setQ(p => { const n = new URLSearchParams(p); n.set("e", slug); n.delete("tab"); return n; }, { replace: true });
  useEffect(() => { if (cur && cur.slug !== e) setQ(p => { const n = new URLSearchParams(p); n.set("e", cur.slug); return n; }, { replace: true }); }, [cur && cur.slug]);
  useEffect(() => { if (cur) setFlowState(x => ({ ...(x || {}), slug: cur.slug })); }, [cur && cur.slug]);

  // 23/11/2026: bỏ cột trái 230px → dải chip ngang trên tiêu đề (đỡ tốn chỗ, đổi video 1 bấm)
  // 03/12/2026: thẻ chọn video = ảnh nhỏ + loại + tên (không cắt cụt) + trạng thái 1 dòng
  const chip = (kind, slug, title, st, sub, busy, img, tall) => <button key={kind + slug} type="button" className={"vc" + (cur && cur.kind === kind && cur.slug === slug ? " on" : "")} onClick={() => open(slug)}
      aria-current={cur && cur.slug === slug ? "true" : undefined} title={title}>
    <span className={"vi" + (tall ? " t" : "")}>{img ? <img src={"/" + img} alt="" /> : null}</span>
    <span className="vx"><small>{sub}</small><span className="vt">{title}</span></span>
    {busy ? <span className="badge run"><i className="spin" />chạy</span> : st && <span className={"badge " + st[1]}>{st[0]}</span>}
  </button>;
  const list = !xs || !rcs ? <span className="meta">Đang tải…</span> : <nav className="vcs" aria-label="Video cần bìa">
    {[...new Set(xs.filter(x => x.bo).map(x => x.bo))].map(ep => { const ls = xs.filter(x => x.bo === ep), r = rcs.find(v => v.ep === ep), on = cur && cur.it && cur.it.bo === ep, n = ls.filter(x => x.pick).length, f = first(ep);
      const nm = ep === "rc" ? "Reel đã duyệt" : r ? r.name.replace(/^Talking head #(\d+) · /, "TH$1 · ") : ep.toUpperCase();
      return chip("x", on ? cur.slug : f.slug, nm, n === ls.length ? ["Đã chốt đủ", "g"] : r && r.st === "pending" ? ["Chờ duyệt", "y"] : [`${n}/${ls.length} đã chốt`, ""], (ep === "rc" ? `Bìa reel · ${ls.length} reel` : `Bộ bìa tập · ${ls.length} bìa`), ls.some(x => x.busy), f.img); })}
    {xs.filter(x => !x.bo).map(x => chip("x", x.slug, x.video, STEP[x.step] || [x.step, ""], "Bìa YouTube", x.busy, x.img))}
  </nav>;

  let body;
  if (!cur) body = !xs ? <div className="empty">Đang tải…</div>
    : <div className="empty">Dự án này chưa có video nào cần bìa. Bìa ghép mặt thật nằm ở data/thumbs/{pid}/&lt;video&gt;/concepts.json, nhờ Claude trong chat tạo.</div>;
  else body = <Studio key={"x" + cur.slug} pid={pid} slug={cur.slug} rivals={rivals} chan={name || pid} onChanged={() => { loadX(); loadR(); }} onOpen={open} />;

  return <div className="pg-thumbs">
    <header><h1>Ảnh bìa</h1>{list}</header>
    <main id="main" className="tm">{body}</main>
  </div>;
}
