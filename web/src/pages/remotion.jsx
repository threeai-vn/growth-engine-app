// Trang Remotion Studio: nhúng Studio (cổng 3030) vào khung app. Máy chủ Growth Engine tự bật Studio và canh mỗi phút.
// Chuyển từ tools/remotion.html (22/11/2026). ?c=<composition> mở thẳng 1 composition; không có thì lấy tập mới nhất có comp của dự án.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useApp } from "../lib/app.jsx";
import CutPanel from "./chat/Cut.jsx";
import ReviewPanel from "./remotion-review.jsx";
import "./remotion.css";

export default function Remotion() {
  const { pid: appPid, flowState, setFlowState } = useApp();
  const [sp] = useSearchParams();
  // Không có ?p= là trang chung (thanh bên cũng coi vậy): không gắn dự án, giống bản cũ
  const pid = sp.get("p") ? appPid : "";
  const chat = sp.get("chat") || "";   // bản dựng từ video quay trong phiên chat
  const qc = sp.get("c") || (chat ? "ChatCut-" + chat : "");
  const [S, setS] = useState(null);
  const [src, setSrc] = useState("");
  const comp = useRef(qc || "");
  const [cc, setCc] = useState(qc || "");   // composition đang xem (bảng duyệt đổi được)
  const pick = c => { comp.current = c; setCc(c); };
  const timers = useRef([]);
  const Sref = useRef(null); Sref.current = S;

  // Trang cũ giấu thanh bước để Studio chiếm trọn chỗ (khung xoá flowState khi đổi trang nên đặt lại nếu bị xoá)
  useEffect(() => { if (!flowState || !flowState.hide) setFlowState({ hide: true }); }, [flowState, setFlowState]);
  useEffect(() => { comp.current = qc || ""; if (chat) setCc(qc); }, [qc]);
  // bản cũ giữ tiêu đề cố định (RR_OWN_TITLE)
  useEffect(() => { document.title = "Remotion · Growth Engine"; }, []);

  useEffect(() => {
    let dead = false, first = true;
    const later = (fn, ms) => timers.current.push(setTimeout(() => { if (!dead) fn(); }, ms));
    const load = async () => {
      const d = await api("/api/remotion" + (pid ? "?p=" + encodeURIComponent(pid) : ""));
      if (dead) return;
      if (d.error) return later(load, 4000);
      if (first && !qc && !pid) pick((((d.project || {}).episodes || []).filter(e => e.comp).slice(-1)[0] || {}).comp || "");
      first = false; setS(d);
      if (!d.up) later(load, 2500);
    };
    load();
    // Studio đang chạy: 30 giây hỏi một lần, tắt thì hiện màn chờ và hỏi dồn lại
    const iv = setInterval(() => { if (Sref.current && Sref.current.up) api("/api/remotion").then(d => { if (!dead && !d.error && !d.up) { setS(d); load(); } }); }, 30000);
    return () => { dead = true; clearInterval(iv); timers.current.forEach(clearTimeout); timers.current = []; };
  }, [pid, qc]);

  const want = () => (S && S.url ? S.url : "http://127.0.0.1:3030") + (comp.current ? "/" + encodeURIComponent(comp.current) : "");
  const ok = S && S.up, wait = S && !S.up && S.starting;
  // Studio đã mở thì đổi composition bằng tin nhắn (Root.tsx nghe "goto" → chuyển ngay, không tải lại); lần đầu mới đặt src
  const frRef = useRef(null);
  const goto = () => { if (comp.current && frRef.current && frRef.current.contentWindow) frRef.current.contentWindow.postMessage({ rr: "goto", id: comp.current }, S && S.url ? new URL(S.url).origin : "http://127.0.0.1:3030"); };
  useEffect(() => { if (ok && !src) setSrc(want()); else if (ok) goto(); }, [ok, cc, src]);

  // 15/12 (anh: "mỗi lần Claude sửa là file hỏng, cần loading state hoặc hot reload"): Claude đang sửa → che Studio bằng màn chờ
  // (bên dưới Studio vẫn tự nạp các bản dở); Claude xong → tải lại Studio 1 lần cho sạch lỗi, mở lại đúng composition.
  const [fix, setFix] = useState(null), was = useRef(false), [nonce, setNonce] = useState(0), [peek, setPeek] = useState(false);
  const onChat = c => { setFix(c && (c.busy || c.queued) ? c : null); if (was.current && c && !c.busy && !c.queued) { setNonce(n => n + 1); setPeek(false); } was.current = !!(c && (c.busy || c.queued)); };
  useEffect(() => { if (nonce && ok) setSrc(want() + (want().includes("?") ? "&" : "?") + "r=" + nonce); }, [nonce]);
  const [starting, setStarting] = useState(false);
  const restart = async () => {
    setStarting(true);
    const d = await api("/api/remotion_start", true);
    setStarting(false); if (d.error) return;
    setSrc(""); setS(d);
    if (!d.up) timers.current.push(setTimeout(async function again() { const x = await api("/api/remotion" + (pid ? "?p=" + encodeURIComponent(pid) : "")); if (!x.error) setS(x); if (x.error || !x.up) timers.current.push(setTimeout(again, 2500)); }, 2000));
  };

  return (
    <div className={"pg-remotion" + (pid || chat ? " has-rv" : "")}>
      <div id="box">
        <iframe id="fr" ref={frRef} onLoad={() => setTimeout(goto, 1500)} title="Remotion Studio" allow="autoplay; clipboard-read; clipboard-write; fullscreen" src={src || undefined} />
        {fix && ok && !peek && <div id="fixing" role="status">
          <div className="sp" aria-hidden="true" />
          <b>Claude đang sửa theo góp ý…</b>
          <span>Studio tạm che để bạn không thấy bản đang sửa dở. Xong là tự tải lại bản mới.</span>
          {(fix.live || []).slice(-4).map((x, i) => <em key={i}>{x}</em>)}
          {fix.queued ? <span>{fix.queued} tin đang chờ gửi tiếp</span> : null}
          <button type="button" className="btn ghost" onClick={() => setPeek(true)}>Xem Studio luôn</button>
        </div>}
        <div id="off" style={{ display: ok ? "none" : "flex" }}>
          <div style={{ fontSize: 15, color: "var(--text)" }} id="offt">{starting ? "Đang bật Remotion Studio…" : wait || !S ? "Remotion Studio đang khởi động…" : S && S.off ? "Remotion Studio đang tắt." : "Remotion Studio chưa chạy. Bấm ↻ Bật lại."}</div>
          <div>{S && S.off ? "Bạn đã tắt trong Cài đặt → Dịch vụ. Bật lại thì Studio chạy sẵn như trước." : "Máy chủ Growth Engine tự bật Studio (cổng 3030) và canh mỗi phút."}</div>
          <button className="btn" id="re" onClick={restart}>↻ Bật lại</button>
          <pre id="log" hidden={!(S && S.log)}>{(S && S.log) || ""}</pre>
        </div>
      </div>
      {chat ? <CutPanel cid={chat} comp={cc} setComp={pick} /> : pid && <ReviewPanel pid={pid} comp={cc} setComp={pick} onChat={onChat} />}
    </div>
  );
}
