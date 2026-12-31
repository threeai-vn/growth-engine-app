// Xem bản dựng Remotion ngay cạnh khung chat (16/12/2026). Cùng mã vẽ với Remotion Studio và lúc xuất (remotion/src/chatcut), dữ liệu đọc mới mỗi 2 giây:
// Claude sửa tới đâu hình đổi tới đó, giữ nguyên chỗ đang xem.
import { useEffect, useMemo, useRef, useState } from "react";
import { Player } from "@remotion/player";
import { prefetch } from "remotion";
import { ChatCut, setCut } from "@rm/chatcut/ChatCut";
import { api, usePoll } from "../../lib/api.js";
import Trong from "./Trong.jsx";
import { toast } from "../../lib/toast.js";

window.remotion_staticBase = "/rpub";
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
// Bản dựng có `xem: true` (tools: projects/…/yapping/bandung.py): dùng <máy>-xem.mp4 và nạp trọn vào trình duyệt trước khi phát.
// Không làm vậy thì mỗi nhát cắt lại mở file gốc mấy trăm MB, mở chậm là màn hình đen.
const nap = new Map();
const nhe = cut => cut.xem ? { ...cut, clips: cut.clips.map(c => ({ ...c, src: `${c.k}-xem.mp4` })) } : cut;
const naps = cut => cut.xem ? [...new Set(cut.clips.flatMap(c => [[`${c.take}/${c.k}-xem.mp4`, "video/mp4"], ...(c.au ? [[`${c.take}/${c.au}`, "audio/mp4"]] : [])]).map(x => x.join("|")))] : [];
function useNap(cut) {
  const L = cut ? naps(cut) : [], key = L.join(","), [st, setSt] = useState({ key: "", pct: 0 });
  useEffect(() => {
    let on = true; const got = L.map(() => 0);
    if (!key) return;
    Promise.all(L.map((x, i) => { const [f, t] = x.split("|");
      if (!nap.has(x)) { const j = { p: 0, cb: new Set() }; j.run = prefetch(`/rpub/chatcut/${f}`, { method: "blob-url", contentType: t, onProgress: e => { if (e.totalBytes) { j.p = e.loadedBytes / e.totalBytes; j.cb.forEach(c => c()); } } }).waitUntilDone().then(() => { j.p = 1; }, e => { nap.delete(x); throw e; }); nap.set(x, j); }
      const j = nap.get(x), cb = () => { got[i] = j.p; if (on && i === 0) setSt(s => { const pct = Math.round(got[0] * 100); return s.pct === pct && s.key !== key ? s : { key: s.key === key ? key : "", pct }; }); }; j.cb.add(cb); cb();
      return j.run.finally(() => j.cb.delete(cb)); }))
      .catch(() => { if (on) toast("Nạp sẵn video không được, xem thử có thể bị khựng", { err: true }); })
      .then(() => on && setSt({ key, pct: 100 }));
    return () => { on = false; };
  }, [key]);
  return [!key || st.key === key, st.pct];
}
export default function PlayPanel({ cid, onNote, onExport, onQuay }) {
  const [d, setD] = useState(null), [err, setErr] = useState(""), [doc, setDoc] = useState(null), pl = useRef(null), at = useRef(0), [t, setT] = useState(0), js = useRef("");
  usePoll(async () => {
    const r = await api("/api/chat_cut_raw?c=" + cid);
    if (r.error) { setErr(r.error); return; }
    setErr(""); const j = JSON.stringify(r.cut);
    if (j !== js.current) { js.current = j; if (pl.current) at.current = pl.current.getCurrentFrame(); setD({ cut: r.cut, len: setCut(cid, nhe(r.cut)), v: Date.now(), render: r.render }); }
    else setD(x => x && JSON.stringify(x.render) !== JSON.stringify(r.render) ? { ...x, render: r.render } : x);
  }, 2000);
  const [san, pct] = useNap(d && d.cut);
  const look = (d && d.cut.look) || {}, up = doc ?? (look.style === "r1p"), R = (d && d.render) || {};
  useEffect(() => { const p = pl.current; if (!p) return; const f = e => setT(Math.floor(e.detail.frame / 30)); p.addEventListener("frameupdate", f); return () => p.removeEventListener("frameupdate", f); }, [d && d.v, up, san]);
  const props = useMemo(() => ({ cid }), [cid]);
  const flip = v => { if (pl.current) at.current = pl.current.getCurrentFrame(); setDoc(v); };
  const render = async () => { const r = await api("/api/cut_render", { cid, doc: up }); if (r.error) toast(r.error, { err: true }); else onExport(); };
  return <section className="rec pv" aria-label="Xem bản dựng" tabIndex={-1}>
    <div className="rh"><div className="pvk">{[[true, "Dọc 9:16"], [false, "Ngang 16:9"]].map(([v, l]) => <button key={l} type="button" aria-pressed={up === v} onClick={() => flip(v)}>{l}</button>)}</div></div>
    {err && <p className="none">{err}</p>}
    {d && !san && <p className="none">Đang nạp hình… {pct}%</p>}
    {d && san && (d.cut.clips.length ? <div className={"pvf" + (up ? " up" : "")}><Player key={d.v + (up ? "d" : "n")} ref={pl} component={ChatCut} inputProps={props} durationInFrames={d.len} initialFrame={Math.min(at.current, d.len - 1)} fps={30}
      compositionWidth={up ? 1080 : 1920} compositionHeight={up ? 1920 : 1080} controls clickToPlay spaceKeyToPlayOrPause doubleClickToFullscreen acknowledgeRemotionLicense style={{ width: "100%", height: "100%" }} /></div> : <Trong k="play" h="Bản dựng chưa có đoạn nào" p="Chọn ☆ video đã quay rồi gửi vào Remotion." nut={[["Mở Video đã quay", onQuay]]} />)}
    {d && d.cut.clips.length > 0 && <div className="pva"><button type="button" onClick={() => { if (pl.current) pl.current.pause(); onNote(`Ở giây ${mmss(t)} của bản dựng: `); }}>Góp ý giây {mmss(t)}</button>
      <button type="button" className="pri" disabled={R.st === "run"} onClick={render}>{R.st === "run" ? `${R.msg || "Đang xuất"}${R.pct ? ` · ${R.pct}%` : "…"}` : "Xuất video"}</button></div>}
  </section>;
}
