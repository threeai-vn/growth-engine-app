// Thanh bước quy trình của định dạng đang mở (chuyển từ tools/flow.js). Dữ liệu /api/project_modes (tools/formats.py).
// Trang báo số đếm từng chặng bằng setFlowState({note, next, stat}) trong useApp(). Trang tập phim báo slug tập: setFlowState({slug}).
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useApp } from "../lib/app.jsx";
import { api } from "../lib/api.js";
import { fileOf, legacyUrl } from "../lib/terms.js";
import Go from "./Go.jsx";

export default function FlowBar() {
  const { pid, slug, flows, flowState } = useApp();
  const { search } = useLocation();
  const q = new URLSearchParams(search);
  const [ep, setEp] = useState(null);
  const [pop, setPop] = useState(false);
  const page = fileOf(slug), eslug = (flowState && flowState.slug) || q.get("e") || "";
  useEffect(() => { if (!eslug) return setEp(null); api(`/api/project_modes?p=${encodeURIComponent(pid)}&e=${encodeURIComponent(eslug)}`).then(d => { if (d.flows) setEp(d); }); }, [pid, eslug]);
  useEffect(() => setPop(false), [slug]);
  const d = ep || flows;
  if (!d || !d.flows || q.get("v") === "brand" || (flowState && flowState.hide)) return null;
  const k = Object.keys(d.flows).find(k => d.flows[k].pages.includes(page));
  if (!k) return null;
  const F = d.flows[k], st = F.state || null, done = (st || {}).done || {}, live = flowState || {};
  const note = { ...((st || {}).note || {}), ...(live.note || {}) };
  const first = st ? F.steps.find(s => !done[s.id]) : live.next ? F.steps.find(s => s.id === live.next) : null;
  const multi = new Set(F.steps.map(s => s.page.split("?")[0])).size > 1;
  const curStat = q.get("stat") || live.stat || "";
  const compact = !st;
  const bar = <div id="rr-flow" className={compact ? "pop" + (pop ? " open" : "") : ""}>
    <b>{F.icon} {F.name}{st && st.title ? " · " + st.title : ""}</b>
    {F.steps.map((s, i) => { const sp = s.page.split("?"), here = multi ? sp[0] === page : sp[1] && curStat && sp[1] === "stat=" + curStat;
      const cls = [here ? "here" : "", done[s.id] ? "done" : "", first && first.id === s.id ? "next" : ""].join(" ");
      const extra = [sp[1], st && st.slug ? "e=" + encodeURIComponent(st.slug) : ""].filter(Boolean).join("&");
      return <span key={s.id} style={{ display: "contents" }}>{i > 0 && <span className="ar">›</span>}
        <Go className={cls} to={legacyUrl(sp[0] + (extra ? "?" + extra : ""), pid)} title={"Ra: " + s.out + " · Chốt: " + s.who + (note[s.id] ? " · " + note[s.id] : "")} onClick={() => setPop(false)}>
          {done[s.id] ? "✓" : i + 1} {s.name}{note[s.id] && <i>{note[s.id]}</i>}</Go></span>; })}
    <small>{first && <>Đang chờ bạn: <b style={{ color: "var(--v-warn)" }}>{first.name}</b></>}</small>
  </div>;
  if (!compact) return bar;
  return <>{bar}<button id="rr-flowb" type="button" className={pop ? "on" : ""} title={F.name} onClick={e => { e.stopPropagation(); setPop(p => !p); }}>{F.icon} Quy trình · {F.steps.length} bước</button></>;
}
