// Giọng nói của anh · Phòng thu (28/11/2026): trái = danh sách bản thu, phải = sân khấu (thu trực tiếp có sóng âm,
// hoặc nghe lại bản đã chọn: sóng âm bấm để tua + lời chép sửa được). Whisper local chép lời (tools/voice_notes.py).
// GET /api/voice_notes · POST /api/voice_upload?ext=&title=&kind= (thân = file) · POST /api/voice_update · GET /vn/<file>
// Phím: Space = thu / dừng (khi không gõ chữ) · P = tạm dừng khi đang thu
import { useEffect, useRef, useState } from "react";
import { api, usePoll, mem } from "../lib/api.js";
import { useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import "./voice.css";

const KINDS = [["chuyen", "Câu chuyện"], ["goc-nhin", "Góc nhìn"], ["cau-tu", "Câu từ hay"], ["y-tuong", "Ý tưởng"], ["viec", "Việc cần làm"]];
const KL = Object.fromEntries(KINDS);
const ST = { cho: "Chờ chép lời", dang: "Đang chép lời…", loi: "Chép lời lỗi" };
const mmss = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;
const clock = s => { const t = Math.max(0, s || 0); return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}.${Math.floor((t % 1) * 10)}`; };
const when = t => new Date(t * 1000).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;

// Sóng âm trực tiếp lúc thu: mỗi 40 ms lấy 1 mức âm, vẽ cột chạy từ phải sang trái
function Live({ an, paused }) {
  const cv = useRef(null), lv = useRef([]), pz = useRef(paused);
  pz.current = paused;
  useEffect(() => {
    if (!an) return;
    const buf = new Float32Array(an.fftSize); let raf, last = 0;
    const draw = ts => {
      raf = requestAnimationFrame(draw);
      const c = cv.current; if (!c) return;
      if (ts - last > 40) {
        last = ts; an.getFloatTimeDomainData(buf);
        let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        lv.current.push(pz.current ? 0 : Math.min(1, Math.sqrt(s / buf.length) * 5));
        if (lv.current.length > 400) lv.current.shift();
      }
      const w = c.clientWidth, h = c.clientHeight, r = devicePixelRatio || 1;
      if (c.width !== w * r) { c.width = w * r; c.height = h * r; }
      const x = c.getContext("2d"); x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, h);
      const bw = 4, gap = 3, n = Math.floor(w / (bw + gap)), L = lv.current.slice(-n);
      x.fillStyle = pz.current ? "#5d626d" : "#D4FF4F";
      L.forEach((v, i) => { const bh = Math.max(3, v * h * .9); x.fillRect(w - (L.length - i) * (bw + gap), (h - bh) / 2, bw, bh); });
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); lv.current = []; };
  }, [an]);
  return <canvas ref={cv} className="live" />;
}

// Sóng âm của bản đã thu: giải mã file → 220 cột, bấm để tua
function Wave({ src, au }) {
  const [pk, setPk] = useState(null);
  const [t, setT] = useState(0);
  useEffect(() => {
    let off = false; setPk(null);
    const ac = new AudioContext();
    fetch(src).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(buf => {
      const d = buf.getChannelData(0), N = 220, step = Math.max(1, Math.floor(d.length / N)), p = [];
      for (let i = 0; i < N; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step && j < d.length; j += 16) m = Math.max(m, Math.abs(d[j])); p.push(m); }
      const mx = Math.max(...p) || 1; if (!off) setPk(p.map(v => Math.max(.04, v / mx)));
    }).catch(() => !off && setPk([])).finally(() => ac.close());
    return () => { off = true; };
  }, [src]);
  useEffect(() => {
    const a = au.current; if (!a) return; let raf;
    const tick = () => { setT(a.currentTime); if (!a.paused) raf = requestAnimationFrame(tick); };
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); };
    ["play", "seeked", "pause", "loadedmetadata"].forEach(e => a.addEventListener(e, on));
    return () => { cancelAnimationFrame(raf); ["play", "seeked", "pause", "loadedmetadata"].forEach(e => a.removeEventListener(e, on)); };
  }, [au, src]);
  const dur = au.current?.duration || 0, f = dur && isFinite(dur) ? t / dur : 0;
  const seek = e => { const a = au.current, r = e.currentTarget.getBoundingClientRect(); if (a && isFinite(a.duration)) a.currentTime = ((e.clientX - r.left) / r.width) * a.duration; };
  if (!pk) return <div className="wave ld">Đang vẽ sóng âm…</div>;
  if (!pk.length) return <div className="wave ld">Không vẽ được sóng âm, vẫn nghe được</div>;
  return <div className="wave" onClick={seek}>{pk.map((v, i) => <i key={i} className={i / pk.length < f ? "on" : ""} style={{ height: v * 100 + "%" }} />)}<b style={{ left: f * 100 + "%" }} /></div>;
}

function Player({ n, reload, onDel }) {
  const au = useRef(null);
  const [play, setPlay] = useState(false);
  const [rate, setRate] = useState(1);
  const [t, setT] = useState(0);
  const [tx, setTx] = useState(n.text || "");
  const [ti, setTi] = useState(n.title || "");
  useEffect(() => { setTx(n.text || ""); setTi(n.title || ""); setPlay(false); }, [n.id]);
  useEffect(() => { setTx(x => (x === "" ? n.text || "" : x)); }, [n.text]);
  useEffect(() => { if (au.current) au.current.playbackRate = rate; }, [rate, n.id]);
  const save = async body => { const r = await api("/api/voice_update", { id: n.id, ...body }); if (r.error) toast(r.error); else reload(); return r; };
  const toggle = () => { const a = au.current; if (!a) return; a.paused ? a.play() : a.pause(); };
  const skip = s => { const a = au.current; if (a) a.currentTime = Math.max(0, a.currentTime + s); };
  useEffect(() => {
    const k = e => { if (typing(e)) return; if (e.key === "k" || e.key === "K") { e.preventDefault(); toggle(); } if (e.key === "j") skip(-5); if (e.key === "l") skip(5); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, []);
  const dirty = tx !== (n.text || "");
  const words = tx.trim() ? tx.trim().split(/\s+/).length : 0;
  return (
    <div className="take">
      <div className="take-h">
        <input className="ti" value={ti} placeholder="Đặt tên cho bản thu" onChange={e => setTi(e.target.value)} onBlur={() => ti !== (n.title || "") && save({ title: ti })} onKeyDown={e => e.key === "Enter" && e.target.blur()} />
        <select value={n.kind} onChange={e => save({ kind: e.target.value })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="meta">{when(n.t)} · {mmss(n.dur)}{ST[n.status] && <b className={n.status}> · {ST[n.status]}</b>}{n.err && <em> {n.err}</em>}</div>

      <div className="deck">
        <audio ref={au} preload="metadata" src={"/vn/" + n.file} onPlay={() => setPlay(true)} onPause={() => setPlay(false)} onEnded={() => setPlay(false)} onTimeUpdate={e => setT(e.target.currentTime)} />
        <Wave src={"/vn/" + n.file} au={au} />
        <div className="tp">
          <span className="tc">{clock(t)} <i>/ {clock(n.dur)}</i></span>
          <div className="tp-c">
            <button className="sk" title="Lùi 5 giây (J)" onClick={() => skip(-5)}>−5</button>
            <button className="pl" title="Phát / dừng (K)" onClick={toggle}>{play ? <svg viewBox="0 0 24 24"><path d="M7 5h3v14H7zM14 5h3v14h-3z" /></svg> : <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>}</button>
            <button className="sk" title="Tới 5 giây (L)" onClick={() => skip(5)}>+5</button>
          </div>
          <div className="rate">{[1, 1.5, 2].map(r => <button key={r} className={rate === r ? "on" : ""} onClick={() => setRate(r)}>{r}×</button>)}</div>
        </div>
      </div>

      <div className="paper">
        <div className="paper-h"><span>Lời đã chép</span><em>{words ? words + " chữ" : ""}</em></div>
        {n.status === "xong" || tx ? <textarea value={tx} onChange={e => setTx(e.target.value)} placeholder="Chưa có lời" />
          : <div className="wait">{n.status === "loi" ? "Chép lời lỗi. Bấm “Chép lời lại”." : "Máy đang chép lời, xong sẽ hiện ở đây…"}</div>}
        <div className="acts">
          {dirty && <button className="pri" onClick={() => save({ text: tx })}>Lưu lời đã sửa</button>}
          {tx && <button onClick={() => navigator.clipboard.writeText(tx).then(() => toast("Đã chép lời"))}>Chép lời</button>}
          <a className="btn" href={"/vn/" + n.file} download={(n.title || n.id) + "." + n.file.split(".").pop()}>Tải file</a>
          {n.status !== "dang" && <button onClick={() => confirm("Chép lời lại từ đầu? Phần bạn đã sửa sẽ mất.") && save({ redo: true })}>Chép lời lại</button>}
          <button className="del" onClick={async () => { if (confirm("Xoá bản thu này? File chuyển vào data/voice-notes/.xoa")) { const r = await save({ delete: true }); if (!r.error) onDel(); } }}>Xoá</button>
        </div>
      </div>
    </div>
  );
}

export default function Voice() {
  useTitle("Phòng thu · Giọng nói của bạn");
  const [D, setD] = useState(null);
  const [sel, setSel] = useState(null);
  const [kind, setKind] = useState("chuyen");
  const [title, setTitle] = useState("");
  const [rec, setRec] = useState(null);   // {mr, st, ctx, an, t0, acc, pz}
  const [, tick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState("");
  const [qq, setQq] = useState("");
  const [devs, setDevs] = useState([]);
  const [dev, setDev] = useState(mem("vn-mic") || "");
  const [stage, setStage] = useState("rec");   // rec = phòng thu · take = nghe bản đã chọn
  const chunks = useRef([]);
  const fileIn = useRef(null);
  const recR = useRef(null); recR.current = rec;

  const load = () => api("/api/voice_notes").then(r => !r.error && setD(r));
  const notes = D?.notes || [];
  const pending = notes.some(n => n.status === "cho" || n.status === "dang");
  usePoll(load, pending ? 3000 : 30000);
  useEffect(() => { if (!rec || rec.pz) return; const t = setInterval(() => tick(x => x + 1), 100); return () => clearInterval(t); }, [rec]);
  const listDevs = () => navigator.mediaDevices?.enumerateDevices().then(d => setDevs(d.filter(x => x.kind === "audioinput" && x.deviceId))).catch(() => {});
  useEffect(() => { listDevs(); }, []);
  const secs = rec ? (rec.acc + (rec.pz ? 0 : Date.now() - rec.t0)) / 1000 : 0;

  const send = async (blob, ext) => {
    setBusy(true);
    const r = await api(`/api/voice_upload?ext=${ext}&kind=${kind}&title=${encodeURIComponent(title)}`, blob);
    setBusy(false);
    if (r.error) return toast(r.error);
    toast("Đã lưu. Máy đang chép lời"); setTitle(""); await load(); setSel(r.note.id); setStage("take");
  };
  const start = async () => {
    if (recR.current || busy) return;
    let st;
    try { st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: dev ? { exact: dev } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
    catch { try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return toast("Trình duyệt chưa cho dùng micro"); } }
    listDevs();
    const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(st).connect(an);
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t)) || "";
    const mr = new MediaRecorder(st, type ? { mimeType: type } : {});
    chunks.current = [];
    mr.ondataavailable = e => e.data.size && chunks.current.push(e.data);
    mr.onstop = () => {
      st.getTracks().forEach(t => t.stop()); ctx.close();
      const b = new Blob(chunks.current, { type: mr.mimeType });
      if (b.size) send(b, mr.mimeType.includes("mp4") ? "m4a" : "webm");
    };
    mr.start(1000); setStage("rec"); setRec({ mr, st, ctx, an, t0: Date.now(), acc: 0, pz: false });
  };
  const stop = () => { const r = recR.current; if (!r) return; r.mr.state !== "inactive" && r.mr.stop(); setRec(null); };
  const pause = () => setRec(r => {
    if (!r) return r;
    if (r.pz) { r.mr.resume(); return { ...r, pz: false, t0: Date.now() }; }
    r.mr.pause(); return { ...r, pz: true, acc: r.acc + Date.now() - r.t0 };
  });
  const cancel = () => { const r = recR.current; if (!r || !confirm("Bỏ bản đang thu, không lưu?")) return; r.mr.onstop = null; r.mr.stop(); r.st.getTracks().forEach(t => t.stop()); r.ctx.close(); setRec(null); };
  useEffect(() => {
    const k = e => {
      if (typing(e)) return;
      if (e.code === "Space") { e.preventDefault(); recR.current ? stop() : start(); }
      if ((e.key === "p" || e.key === "P") && recR.current) pause();
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  useEffect(() => () => { const r = recR.current; if (r) { r.mr.onstop = null; r.mr.state !== "inactive" && r.mr.stop(); r.st.getTracks().forEach(t => t.stop()); r.ctx.close(); } }, []);
  const pick = e => { const x = e.target.files?.[0]; e.target.value = ""; if (x) send(x, (x.name.split(".").pop() || "").toLowerCase()); };

  const q = qq.trim().toLowerCase();
  const shown = notes.filter(n => (!f || n.kind === f) && (!q || (n.title + " " + n.text).toLowerCase().includes(q)));
  const cur = stage === "take" && notes.find(n => n.id === sel);
  const total = notes.reduce((s, n) => s + (n.dur || 0), 0);

  return (
    <div className="pg-voice">
      <aside className="takes">
        <div className="takes-h">
          <div><div className="eye">Phòng thu</div><h1>Giọng nói của bạn</h1></div>
          <button className={"new" + (stage === "rec" ? " on" : "")} onClick={() => setStage("rec")} title="Về phòng thu"><i />Thu mới</button>
        </div>
        <div className="sum">{notes.length} bản thu · {mmss(total)} giọng bạn</div>
        <input className="q" value={qq} placeholder="Tìm trong tên và lời…" onChange={e => setQq(e.target.value)} />
        <div className="fk">{[["", "Tất cả"], ...KINDS].map(([k, l]) => <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k)}>{l}</button>)}</div>
        <div className="list">
          {!D ? <p className="empty">Đang tải…</p> : shown.length ? shown.map(n => (
            <button key={n.id} className={"it" + (cur && cur.id === n.id ? " on" : "")} onClick={() => { setSel(n.id); setStage("take"); }}>
              <span className="it-t">{n.title || (n.text || "").slice(0, 48) || "Bản thu không tên"}</span>
              <span className="it-m"><i className={"dot " + n.status} />{KL[n.kind] || "Khác"} · {when(n.t)}<b>{mmss(n.dur)}</b></span>
            </button>
          )) : <p className="empty">{notes.length ? "Không có bản thu khớp." : "Chưa có bản thu nào."}</p>}
        </div>
        {D?.merged && <button className="merged" title={D.merged} onClick={() => navigator.clipboard.writeText(D.merged).then(() => toast("Đã chép đường dẫn file gộp"))}>File gộp cho Claude: tat-ca.md</button>}
      </aside>

      <main className="stage">
        {cur ? <Player key={cur.id} n={cur} reload={load} onDel={() => { setSel(null); setStage("rec"); }} /> : (
          <div className={"booth" + (rec ? " live-on" : "") + (rec?.pz ? " pz" : "")}>
            <div className="booth-top">
              <span className={"onair" + (rec && !rec.pz ? " on" : "")}>{rec ? (rec.pz ? "Tạm dừng" : "Đang thu") : busy ? "Đang lưu…" : "Sẵn sàng"}</span>
              <select className="mic" value={dev} disabled={!!rec} onChange={e => { setDev(e.target.value); mem("vn-mic", e.target.value); }}>
                <option value="">Micro mặc định</option>
                {devs.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || "Micro " + d.deviceId.slice(0, 6)}</option>)}
              </select>
            </div>
            <div className="timer">{clock(secs)}</div>
            <div className="scope">{rec ? <Live an={rec.an} paused={rec.pz} /> : <div className="flat" />}</div>
            <div className="ctl">
              {rec && <button className="sm" onClick={cancel} title="Bỏ, không lưu">Bỏ</button>}
              <button className={"recbtn" + (rec ? " on" : "")} disabled={busy} onClick={rec ? stop : start} title={rec ? "Dừng và lưu (Space)" : "Bắt đầu thu (Space)"}><i /></button>
              {rec && <button className="sm" onClick={pause} title="Tạm dừng / thu tiếp (P)">{rec.pz ? "Thu tiếp" : "Tạm dừng"}</button>}
            </div>
            <div className="hint">{rec ? "Bấm nút đỏ hoặc Space để dừng và lưu" : "Bấm nút đỏ hoặc Space để bắt đầu thu"}</div>
            <div className="slate">
              <div className="fk">{KINDS.map(([k, l]) => <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{l}</button>)}</div>
              <input value={title} placeholder="Tên ngắn (không bắt buộc), vd: Ngày dự án dừng lại" onChange={e => setTitle(e.target.value)} />
              <div className="up">
                <button className="ghost" disabled={!!rec || busy} onClick={() => fileIn.current?.click()}>Tải file ghi âm lên</button>
                <span>Ghi trên điện thoại thì AirDrop về máy rồi tải lên. Máy chép lời ngay trên máy, không gửi ra ngoài.</span>
              </div>
              <input ref={fileIn} type="file" accept="audio/*,.m4a,.mp3,.wav,.webm,.caf,video/mp4" hidden onChange={pick} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
