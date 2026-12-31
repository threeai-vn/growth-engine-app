// Chế độ quay gọn (15/12/2026, anh: "giống phòng tập nói nhưng gọn hơn: chỉ preview cam, CTA, resource").
// Cột trái của Chế độ quay ở trang Kịch bản quay: camera + NÚT QUAY (CTA), thứ cần chiếu.
// Bản quay lưu vào Phòng tập nói (cùng /api/practice_upload, gắn file kịch bản) → ở đó chép lời, chấm từ đệm như mọi lần quay.
import { useEffect, useMemo, useRef, useState } from "react";
import { api, mem } from "../../lib/api.js";
import { toast, ask } from "../../lib/toast.js";
import { pageUrl } from "../../lib/terms.js";
import Go from "../../shell/Go.jsx";
import { useMic, Wave } from "../practice/audio.jsx";

const plain = x => String(x || "").replace(/\*\*|⏸/g, "").replace(/\s+/g, " ").trim();
const RES = /^(chiếu|hình|màn|ảnh|quay|b-?roll|chèn|cầm)\b/i;

// Tài nguyên = dòng [Chiếu: …] / [Hình: …] trong cụm + mục "Chuẩn bị".
export function resOf(blocks) {
  const res = [];
  blocks.forEach(b => {
    if (b.t !== "cum") return;
    b.kids.filter(k => k.t === "cue").forEach(k => { const m = k.s.match(/^([^:：]+)[:：]\s*(.*)$/); if (m && RES.test(m[1].trim())) res.push({ n: b.n, k: m[1].trim(), s: m[2], cum: b.s }); });
  });
  return res;
}

const pickMime = () => ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function send(url, blob, onProg) {
  return new Promise(res => {
    const x = new XMLHttpRequest(); x.open("POST", url);
    x.upload.onprogress = e => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = () => { try { res(JSON.parse(x.responseText)); } catch { res({ error: "Máy chủ trả lỗi " + x.status }); } };
    x.onerror = () => res({ error: "Mất kết nối khi tải lên" }); x.send(blob);
  });
}

function Cam({ pid, file, title, cumNow }) {
  const v = useRef(null), R = useRef(null);
  const [clip, setClip] = useState(null), [rev, setRev] = useState(0), blobs = useRef({});   // clip = bản đang lưu (xem ngay trên máy); blobs: mã lần quay → url trên máy
  const [st, setSt] = useState("ready"), [el, setEl] = useState(0), [prog, setProg] = useState(0), [last, setLast] = useState(null);
  const [on, setOn] = useState(() => mem("sc-cam-on") !== "0");
  const [devs, setDevs] = useState([]), [dev, setDev] = useState(() => mem("sc-cam") || ""), [err, setErr] = useState("");
  const [flip, setFlip] = useState(() => mem("sc-cam-flip") !== "0"), [grid, setGrid] = useState(true);
  const [vs, setVs] = useState(null);   // luồng camera
  const [mics, setMics] = useState([]), [mic, setMic] = useState(() => mem("sc-mic") || ""), [ms, setMs] = useState(null), [micErr, setMicErr] = useState("");
  const lsDev = async () => { const all = await navigator.mediaDevices.enumerateDevices(); setDevs(all.filter(d => d.kind === "videoinput")); setMics(all.filter(d => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")); };
  useEffect(() => { const f = () => lsDev(); navigator.mediaDevices.addEventListener("devicechange", f); return () => navigator.mediaDevices.removeEventListener("devicechange", f); }, []);
  // camera và mic mở riêng: hỏng một bên vẫn thấy rõ bên nào hỏng
  useEffect(() => {
    if (!on) { setVs(null); return; }
    let s = null, dead = false; setErr("");
    navigator.mediaDevices.getUserMedia({ video: { deviceId: dev ? { exact: dev } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } })
      .then(x => { if (dead) { x.getTracks().forEach(t => t.stop()); return; } s = x; setVs(x); if (v.current) v.current.srcObject = x; lsDev(); })
      .catch(e => { if (!dead) setErr(e && e.name === "NotAllowedError" ? "Chưa cho phép dùng camera" : dev ? "Không mở được máy này" : "Không mở được camera"); if (dev) { setDev(""); mem("sc-cam", ""); } });
    return () => { dead = true; setVs(null); if (s) s.getTracks().forEach(t => t.stop()); };
  }, [on, dev]);
  useEffect(() => { if (v.current && vs && v.current.srcObject !== vs) v.current.srcObject = vs; }, [vs]);
  useEffect(() => {
    let s = null, dead = false; setMicErr("");
    navigator.mediaDevices.getUserMedia({ audio: { deviceId: mic ? { exact: mic } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .then(x => { if (dead) { x.getTracks().forEach(t => t.stop()); return; } s = x; setMs(x); lsDev();
        x.getAudioTracks().forEach(t => { t.onended = () => { setMicErr("Mic vừa mất kết nối"); setMs(null); }; }); })
      .catch(e => { if (!dead) setMicErr(e && e.name === "NotAllowedError" ? "Chưa cho phép dùng mic" : "Không mở được mic"); if (mic) { setMic(""); mem("sc-mic", ""); } });
    return () => { dead = true; setMs(null); if (s) s.getTracks().forEach(t => t.stop()); };
  }, [mic]);
  const M = useMic(ms), A = M.st;
  const micLabel = (ms && ms.getAudioTracks()[0] && ms.getAudioTracks()[0].label) || "";
  const mst = micErr ? ["bad", micErr] : !A ? ["", "Đang mở mic…"] : performance.now() - A.clip < 2000 ? ["warn", "Tiếng quá to, sắp vỡ · hạ gain mic"]
    : A.silent < 1.5 ? ["ok", `Mic đang nhận tiếng · ${Math.round(A.lvl)} dB`] : A.silent > 8 ? ["warn", "Chưa nghe tiếng nào · nói thử một câu"] : ["", "Mic đã nối · nói thử để kiểm"];
  // NÚT QUAY: ghi camera + mic → lưu vào Phòng tập nói, gắn file kịch bản này
  const start = () => {
    if (!vs) return toast("Camera chưa lên hình", { err: 1 });
    if (!ms || micErr) return toast("Mic chưa kết nối, chưa quay được", { err: 1 });
    const x = new MediaStream([...vs.getVideoTracks(), ...ms.getAudioTracks()]);
    const mime = pickMime(), r = new MediaRecorder(x, mime ? { mimeType: mime, videoBitsPerSecond: 12e6 } : undefined), chunks = [];
    r.ondataavailable = e => e.data.size && chunks.push(e.data);
    R.current = { r, chunks, t: performance.now(), cum: (cumNow && cumNow()) || "", done: new Promise(res => { r.onstop = res; }) };
    r.start(1000); setEl(0); setSt("rec");
  };
  const stop = async () => {
    const o = R.current; if (!o || o.r.state !== "recording") return;
    o.r.stop(); setSt("up"); setProg(0); setLast(null); await o.done; R.current = null;
    const type = o.r.mimeType || "video/webm", ext = type.includes("mp4") ? "mp4" : "webm", blob = new Blob(o.chunks, { type });
    const url = URL.createObjectURL(blob);
    setClip({ url, dur: (performance.now() - o.t) / 1000, cum: o.cum });   // xem lại ngay trên máy, không chờ tải lên
    const res = await send("/api/practice_upload?" + new URLSearchParams({ ext, topic: (o.cum ? `[${o.cum}] ` : "") + (title || "") }), blob, setProg);
    setSt("ready");
    if (res.error) { setClip(c => c && { ...c, err: res.error }); return toast("Không lưu được: " + res.error, { err: 1 }); }
    await api("/api/practice_update", { id: res.id, file });
    blobs.current[res.id] = url; setClip(null); setLast(res.id); setRev(x => x + 1); toast("Đã lưu vào Phòng tập nói, máy đang chép lời");
  };
  useEffect(() => () => { Object.values(blobs.current).forEach(u => URL.revokeObjectURL(u)); }, []);
  useEffect(() => { if (st !== "rec") return; const iv = setInterval(() => setEl((performance.now() - R.current.t) / 1000), 250); return () => clearInterval(iv); }, [st]);
  useEffect(() => { if (st === "ready") return;   // đang quay / đang lưu: Esc không thoát (khỏi mất bản quay)
    const k = e => { if (e.key === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); toast(st === "rec" ? "Đang quay, bấm Dừng trước" : "Đang lưu, đợi chút"); } };
    addEventListener("keydown", k, true); return () => removeEventListener("keydown", k, true); }, [st]);
  useEffect(() => () => { const o = R.current; if (o && o.r.state === "recording") o.r.stop(); }, []);   // thoát giữa chừng: bỏ bản đang quay
  const tog = () => { setOn(o => { mem("sc-cam-on", o ? "0" : "1"); return !o; }); };
  return <section className="rs-cam">
    <div className="rs-h"><b>Camera</b><span className="sp" />
      {on && devs.length > 1 && <select value={dev} onChange={e => { setDev(e.target.value); mem("sc-cam", e.target.value); }} aria-label="Chọn camera">
        <option value="">Mặc định</option>{devs.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || "Camera"}</option>)}</select>}
      {on && <button type="button" className={grid ? "on" : ""} onClick={() => setGrid(g => !g)} title="Lưới 1/3 để canh mắt">#</button>}
      {on && <button type="button" className={flip ? "on" : ""} onClick={() => setFlip(f => { mem("sc-cam-flip", f ? "0" : "1"); return !f; })} title="Lật gương">⇋</button>}
      <button type="button" onClick={tog} disabled={st !== "ready"}>{on ? "Tắt" : "Bật"}</button></div>
    <div className="rs-v">
      {on ? <video ref={v} autoPlay muted playsInline style={{ transform: flip ? "scaleX(-1)" : "none" }} /> : <div className="rs-off">Camera đang tắt</div>}
      {on && grid && <i className="g" aria-hidden="true" />}
      {err && <div className="rs-off">{err}</div>}
      {st === "rec" && <span className="rs-live">● {mmss(el)}</span>}
    </div>
    <div className={"rs-mic " + mst[0]}>
      <div className="rs-h"><b>Mic</b><span className="sp" />
        {mics.length > 1 && <select value={mic} onChange={e => { setMic(e.target.value); mem("sc-mic", e.target.value); }} aria-label="Chọn mic" disabled={st !== "ready"}>
          <option value="">Mặc định</option>{mics.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || "Mic"}</option>)}</select>}</div>
      {A ? <Wave st={A} h={48} /> : <div className="rs-wave0" />}
      <div className="rs-ms"><i />{mst[1]}</div>
      {micLabel && <div className="rs-ml" title={micLabel}>{micLabel}</div>}
    </div>
    <button type="button" className={"rs-rec " + st} disabled={!on || !!err || !ms || !!micErr || st === "up"} onClick={st === "rec" ? stop : start}>
      {st === "rec" ? <><i className="sq" />Dừng · {mmss(el)}</> : st === "up" ? `Đang lưu… ${prog}%` : <><i className="dot" />Quay</>}</button>
    {st !== "rec" && <Takes pid={pid} file={file} pending={clip} up={st === "up" ? prog : null} blobs={blobs.current} rev={rev} last={last} />}
  </section>;
}

// Các bản đã quay của kịch bản này (mọi lần, cả hôm trước), gom theo đoạn đang mở lúc bấm Quay (A1, A2…). Bấm 1 ô = xem bản đó.
const cumOf = t => { const m = /^\[(.+?)\]/.exec(t.topic || ""); return m ? m[1] : "Không ghi đoạn"; };
const ST = { cho: "chờ chép", dang: "đang chép", xong: "", loi: "lỗi" };
function Takes({ pid, file, pending, up, blobs, rev, last }) {
  const [ls, setLs] = useState(null), [sel, setSel] = useState(""), pv = useRef(null);
  const load = () => api("/api/practice").then(d => setLs(((d && d.takes) || []).filter(t => t.file === file)));
  useEffect(() => { load(); }, [file, rev]);   // eslint-disable-line
  const busy = (ls || []).some(t => t.status === "cho" || t.status === "dang");
  useEffect(() => { if (!busy) return; const iv = setInterval(load, 4000); return () => clearInterval(iv); }, [busy, file]);   // eslint-disable-line
  useEffect(() => { if (last) setSel(last); }, [last]);
  useEffect(() => { if (pending) setSel("new"); }, [pending]);
  const all = [...(pending ? [{ id: "new", url: pending.url, dur: pending.dur, topic: pending.cum ? `[${pending.cum}]` : "", status: pending.err ? "loi" : "up" }] : []), ...(ls || [])];
  const cur = all.find(t => t.id === sel) || all[0];
  const src = t => t && (blobs[t.id] || t.url);
  useEffect(() => { const v = pv.current; if (v && cur && (cur.id === "new" || cur.id === last)) { v.currentTime = 0; v.play().catch(() => {}); } }, [cur && cur.id]);   // eslint-disable-line
  const star = async t => { setLs(l => l.map(x => x.id === t.id ? { ...x, chon: !t.chon } : x)); await api("/api/practice_update", { id: t.id, chon: !t.chon }); load(); };
  const del = async t => { if (!(await ask({ title: "Xoá bản quay này?", html: `${cumOf(t)}${t.dur ? " · " + mmss(t.dur) : ""}<br><small>Chuyển vào Thùng rác của máy, lấy lại được.</small>`, yes: "Xoá" }))) return;
    const r = await api("/api/practice_del", { id: t.id }); if (r && r.error) return toast(r.error, { err: 1 });
    if (blobs[t.id]) { URL.revokeObjectURL(blobs[t.id]); delete blobs[t.id]; } if (sel === t.id) setSel(""); toast("Đã chuyển vào Thùng rác"); load(); };
  if (!all.length) return ls === null ? null : <p className="mute rs-none">Chưa có bản quay nào cho kịch bản này.</p>;
  const groups = []; all.forEach(t => { const k = cumOf(t), g = groups.find(x => x.k === k); g ? g.ts.push(t) : groups.push({ k, ts: [t] }); });
  groups.sort((a, b) => a.k === "Không ghi đoạn" ? 1 : b.k === "Không ghi đoạn" ? -1 : a.k.localeCompare(b.k, "vi", { numeric: true }));
  const no = t => { const g = groups.find(x => x.k === cumOf(t)); return g.ts.length - g.ts.indexOf(t); };   // bản số mấy trong đoạn đó (cũ nhất = 1)
  return <div className="rs-out">
    <div className="rs-h"><b>Bản đã quay</b><small>{all.length} bản</small><span className="sp" />
      <Go className="rs-last" to={pageUrl("practice", pid)}>Phòng tập nói →</Go></div>
    {cur && <>
      <video ref={pv} key={cur.id} src={src(cur)} controls playsInline preload="metadata" />
      <div className="rs-os"><b>{cumOf(cur)} · bản {no(cur)}</b>{cur.dur ? " · " + mmss(cur.dur) : ""}
        {cur.id === "new" ? (cur.status === "loi" ? " · chưa lưu được" : up != null ? ` · đang lưu ${up}%` : "") : ST[cur.status] ? " · " + ST[cur.status] : ""}
        {cur.id !== "new" && <button type="button" className={"rs-star" + (cur.chon ? " on" : "")} onClick={() => star(cur)} title="Đánh dấu bản chọn để dựng">{cur.chon ? "★ Bản chọn" : "☆ Chọn bản này"}</button>}</div>
    </>}
    {groups.map(g => <div key={g.k} className="rs-g">
      <div className="rs-gh">{g.k}<small>{g.ts.length} bản{g.ts.some(t => t.chon) ? " · có bản chọn" : ""}</small></div>
      <div className="rs-tk">{g.ts.map(t => <div role="button" tabIndex={0} key={t.id} className={"rs-t" + (cur && cur.id === t.id ? " on" : "") + (t.chon ? " chon" : "")} onClick={() => setSel(t.id)} onKeyDown={e => e.key === "Enter" && setSel(t.id)} title={t.topic || ""}>
        <video src={src(t) + (blobs[t.id] || t.id === "new" ? "" : "#t=0.6")} muted playsInline preload="metadata" />
        <span className="n">{no(t)}</span>
        {t.id !== "new" && <span className="act">
          <button type="button" className={"st" + (t.chon ? " on" : "")} onClick={e => { e.stopPropagation(); star(t); }} title={t.chon ? "Bỏ chọn" : "Chọn bản này (thích)"} aria-label="Chọn">{t.chon ? "★" : "☆"}</button>
          <button type="button" className="rm" onClick={e => { e.stopPropagation(); del(t); }} title="Xoá bản này" aria-label="Xoá">🗑</button></span>}
        <span className="d">{t.status === "up" ? "lưu…" : t.status === "loi" ? "lỗi" : t.dur ? mmss(t.dur) : ST[t.status] || ""}</span></div>)}</div>
    </div>)}
  </div>;
}

export default function RecSide({ pid, file, title, cumNow, blocks, boxes, onJump, onBox }) {
  const res = useMemo(() => resOf(blocks), [blocks]);
  return <aside className="rs" aria-label="Camera, nút quay, tài nguyên">
    <Cam pid={pid} file={file} title={title} cumNow={cumNow} />
    <section><div className="rs-h"><b>Tài nguyên</b><small>{res.length + boxes.length || "không có"}</small></div>
      {res.map((r, i) => <button type="button" key={i} className="rs-res" onClick={() => onJump(r.n)} title={"Ở cụm: " + r.cum}><em>{r.k}</em><span>{r.s}</span></button>)}
      {boxes.length > 0 && <ul className="rs-box">{boxes.map(x => <li key={x.n} className={x.box ? "done" : ""}><label><input type="checkbox" checked={x.box} onChange={() => onBox(x.n)} /><span>{plain(x.s)}</span></label></li>)}</ul>}
    </section>
  </aside>;
}
