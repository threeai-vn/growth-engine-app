// Nói thay gõ (16/12/2026): bấm micro hoặc ⌥V, nói, bấm Xong → Whisper trên máy chép lời → chữ vào ô soạn để anh xem rồi mới gửi.
import { useEffect, useRef, useState } from "react";
import { api, mem } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { Ic } from "./Bar.jsx";
import { Wave, mmss } from "./Rec.jsx";
import { micId } from "../../lib/mic.js";

export function useVoice(onText, lock) {
  const [st, setSt] = useState(""), [stream, setStream] = useState(null), [sec, setSec] = useState(0), R = useRef({}), cb = useRef(onText); cb.current = onText;   // "" | mo | ghi | chep | loi
  const off = () => { clearInterval(R.current.t); (R.current.s ? R.current.s.getTracks() : []).forEach(t => t.stop()); R.current.s = null; setStream(null); };
  useEffect(() => { R.current.dead = false; return () => { R.current.dead = true; R.current.drop = true; off(); }; }, []);
  const send = async b => {
    setSt("chep"); const r = await api("/api/chat_voice", b); if (R.current.dead) return;
    if (r.error) { R.current.blob = b; setSt("loi"); return toast(r.error, { err: true }); }
    R.current.blob = null; setSt(""); r.text ? cb.current(r.text) : toast("Không nghe thấy lời nói, bạn thử lại gần micro hơn", { err: true });
  };
  const start = async () => {
    if (st === "mo" || st === "ghi" || st === "chep" || lock) return; setSt("mo"); R.current.drop = false;
    const id = await micId(); let s;
    const get = d => navigator.mediaDevices.getUserMedia({ audio: { deviceId: d ? { exact: d } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    try { s = await get(id).catch(e => { if (e.name === "NotAllowedError" || !id) throw e; return get(""); }); }
    catch (e) { setSt(""); return toast(e.name === "NotAllowedError" ? "Chrome chưa được phép dùng micro. Bấm biểu tượng ổ khoá cạnh địa chỉ để bật" : "Không mở được micro", { err: true }); }
    if (R.current.dead || R.current.drop) { s.getTracks().forEach(t => t.stop()); return; }
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t)), rec = new MediaRecorder(s, type ? { mimeType: type } : {}), L = [], t0 = Date.now();
    rec.ondataavailable = e => e.data.size && L.push(e.data);
    rec.onstop = () => { off(); if (R.current.drop) return setSt(""); send(new Blob(L, { type: rec.mimeType })); };
    Object.assign(R.current, { s, rec, t: setInterval(() => { const x = (Date.now() - t0) / 1000; setSec(x); if (x > 600) stop(); }, 250) }); rec.start(1000); setSec(0); setStream(s); setSt("ghi");
  };
  const stop = () => { const r = R.current.rec; if (r && r.state !== "inactive") r.stop(); };
  const cancel = () => { R.current.drop = true; R.current.blob = null; const r = R.current.rec; r && r.state !== "inactive" ? r.stop() : setSt(""); };
  return { st, stream, sec, start, stop, cancel, retry: () => R.current.blob && send(R.current.blob), toggle: () => st === "ghi" ? stop() : start() };
}
export const Mic = ({ v, lock }) => <button type="button" className="att mic" aria-label="Nói thay gõ" title={lock ? "Đang quay, quay xong rồi nói" : "Nói thay gõ (⌥V)"} disabled={lock || v.st === "mo"} onClick={v.start}><Ic k="mic" /></button>;
export function VoiceBar({ v }) {
  const b = useRef(null); useEffect(() => { b.current && b.current.focus(); }, [v.st]);
  return <div className="vbar" role="status" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); v.cancel(); } }}>
    {v.st === "ghi" ? <>
      <button type="button" className="att" aria-label="Bỏ đoạn vừa nói" title="Bỏ (Esc)" onClick={v.cancel}><Ic k="x" /></button>
      <Wave stream={v.stream} on onQuiet={() => {}} /><time>{mmss(v.sec)}</time>
      <button type="button" ref={b} className="ok" title="Xong, chép thành chữ (⏎)" onClick={v.stop}>Xong</button></>
      : v.st === "loi" ? <><span>Chưa chép được đoạn vừa nói.</span><button type="button" className="txt" onClick={v.cancel}>Bỏ</button><button type="button" ref={b} className="ok" onClick={v.retry}>Thử lại</button></>
        : <><span className="spin" /><span>Đang chép lời thành chữ…</span></>}
  </div>;
}
