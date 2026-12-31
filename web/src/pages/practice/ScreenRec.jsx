// Quay màn hình (15/12/2026, anh: "cho anh 1 concept quay video màn hình"). Dạng "Làm thật trên màn hình":
// 1 nút ghi cùng lúc màn hình + webcam + mic. Dàn ý nằm trong cửa sổ nổi (Document Picture-in-Picture), phím M / nút "＋ Bước" đánh dấu
// sang bước mới → máy chia chương. Dừng → webcam đi qua chép lời + chấm như mọi lần quay; máy chủ ghép 16:9 (màn hình + mặt tròn góc)
// và 9:16 (màn hình trên, mặt dưới), cắt từ đệm, ra thư mục thành phẩm/Phòng tập nói (tools/practice.py → screen_build).
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, mem } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { beats as beatsOf, compact } from "./outline.js";

const mime = () => ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function send(url, blob, onProg) {
  return new Promise(res => {
    const x = new XMLHttpRequest(); x.open("POST", url);
    x.upload.onprogress = e => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = () => { try { res(JSON.parse(x.responseText)); } catch { res({ error: "Máy chủ trả lỗi " + x.status }); } };
    x.onerror = () => res({ error: "Mất kết nối khi tải lên" }); x.send(blob);
  });
}

export default function ScreenRec({ topic, setTopic, ideas, outline, alt, onDone, onBack }) {
  const B = useMemo(() => (outline ? beatsOf(outline, alt) : []), [outline, alt]);
  const [st, setSt] = useState("idle");   // idle | ready | rec | up
  const [t, setT] = useState(0), [bi, setBi] = useState(0), [marks, setMarks] = useState([]), [prog, setProg] = useState("");
  const [pip, setPip] = useState(null);
  const scr = useRef(null), cam = useRef(null), vS = useRef(null), vC = useRef(null), recs = useRef([]), t0 = useRef(0), mk = useRef([]);

  const stopStreams = () => { [scr.current, cam.current].forEach(s => s && s.getTracks().forEach(x => x.stop())); scr.current = cam.current = null; };
  useEffect(() => () => { stopStreams(); if (pip) pip.close(); }, []);   // eslint-disable-line

  const prepare = async () => {
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, width: { ideal: 2560 } }, audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "include" });
      const mic = mem("prac-mic") || "";
      const c = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: 30 },
        audio: { ...(mic ? { deviceId: { exact: mic } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      scr.current = s; cam.current = c;
      s.getVideoTracks()[0].addEventListener("ended", () => { if (recs.current.length) stop(); else { stopStreams(); setSt("idle"); } });
      setSt("ready");

    } catch (e) { toast("Chưa có quyền quay màn hình hoặc webcam: " + (e.message || e.name), { err: 1 }); stopStreams(); setSt("idle"); }
  };

  // 15/12 anh: "tối thui" — gắn luồng vào <video> SAU khi khung xem đã hiện (setTimeout trước đó chạy lúc thẻ video chưa có)
  useEffect(() => {
    const hook = (v, st_) => { if (v && st_ && v.srcObject !== st_) { v.srcObject = st_; v.play().catch(() => {}); } };
    hook(vS.current, scr.current); hook(vC.current, cam.current);
  });
  const openPip = async () => {
    if (!window.documentPictureInPicture) { toast("Trình duyệt chưa hỗ trợ cửa sổ nổi. Dùng Chrome mới nhất.", { err: 1 }); return null; }
    if (pip) return pip;
    const w = await window.documentPictureInPicture.requestWindow({ width: 360, height: 560 });
    w.document.head.innerHTML = `<style>${PIP_CSS}</style>`; w.document.title = "Dàn ý";
    w.addEventListener("pagehide", () => setPip(null));
    w.addEventListener("keydown", e => { if (e.key === "m" || e.key === "M" || e.key === "ArrowDown") { e.preventDefault(); markRef.current(); } if (e.key === "ArrowUp") { e.preventDefault(); setBi(b => Math.max(0, b - 1)); } });
    setPip(w); return w;
  };

  const biRef = useRef(0); biRef.current = bi;
  const mark = () => {   // không ghi bên trong hàm cập nhật state (React chạy 2 lần → 2 mốc)
    const n = Math.min(B.length ? B.length - 1 : 999, biRef.current + 1); biRef.current = n; setBi(n);
    if (!recs.current.length) return;
    const now = (performance.now() - t0.current) / 1000;
    const title = B[n] ? B[n].title || B[n].sec : `Bước ${mk.current.length + 2}`;
    mk.current = [...mk.current, { t: Math.round(now * 10) / 10, i: n, b: title }]; setMarks(mk.current);
  };
  const markRef = useRef(mark); markRef.current = mark;
  useEffect(() => { const k = e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return; if (e.key === "m") { e.preventDefault(); mark(); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k); });

  const start = async () => {
    if (!scr.current || !cam.current) return;
    await openPip();
    const type = mime();
    const mk2 = (stream, bps) => { const r = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bps }); const chunks = []; r.ondataavailable = e => e.data.size && chunks.push(e.data);
      const done = new Promise(res => { r.onstop = res; }); return { r, chunks, done }; };
    recs.current = [mk2(cam.current, 8e6), mk2(scr.current, 12e6)];
    mk.current = []; setMarks([]); setBi(0);
    recs.current.forEach(o => o.r.start(1000)); t0.current = performance.now(); setSt("rec");
  };
  useEffect(() => { if (st !== "rec") return; const i = setInterval(() => setT((performance.now() - t0.current) / 1000), 250); return () => clearInterval(i); }, [st]);

  const stop = async () => {
    const list = recs.current; if (!list.length) return;
    recs.current = []; setSt("up");
    list.forEach(o => o.r.state === "recording" && o.r.stop()); await Promise.all(list.map(o => o.done));
    stopStreams(); if (pip) { pip.close(); setPip(null); }
    const type = list[0].r.mimeType || "video/webm", ext = type.includes("mp4") ? "mp4" : "webm";
    setProg("Đang lưu webcam… 0%");
    const res = await send("/api/practice_upload?" + new URLSearchParams({ ext, topic: topic || "Quay màn hình" }), new Blob(list[0].chunks, { type }), p => setProg(`Đang lưu webcam… ${p}%`));
    if (res.error) { setSt("idle"); toast("Không lưu được: " + res.error, { err: 1 }); return; }
    setProg("Đang lưu màn hình… 0%");
    const r2 = await send("/api/practice_attach?" + new URLSearchParams({ id: res.id, name: `screen.${ext}` }), new Blob(list[1].chunks, { type }), p => setProg(`Đang lưu màn hình… ${p}%`));
    if (r2.error) toast("File màn hình không lưu được: " + r2.error, { err: 1 });
    await api("/api/practice_update", { id: res.id, view: "y", file: mem("prac-file") || "", beats: mk.current, plan: outline ? compact(outline, alt) : null, ...(r2.error ? {} : { screen_build: true }) });
    setProg(""); setSt("idle"); onDone(res);
  };

  const cur = B[bi], nxt = B[bi + 1];
  const Outline = <div className="sr-pip">
    <div className="h"><b>{st === "rec" ? "● " + mmss(t) : "Dàn ý"}</b><span>{B.length ? `${Math.min(bi + 1, B.length)}/${B.length}` : ""}</span></div>
    {cur ? <div className="cur"><small>{cur.sec}</small><b>{cur.title}</b>{(cur.keys && cur.keys.length ? cur.keys : cur.lines.slice(0, 2)).map((k, i) => <span key={i}>{k}</span>)}</div>
      : <div className="cur"><b>Chưa có dàn ý</b><span>Bấm ＋ Bước mỗi khi sang việc mới.</span></div>}
    {nxt && <div className="nx">Tiếp: {nxt.title}</div>}
    <div className="bt"><button onClick={mark}>＋ Bước <kbd>M</kbd></button>{st === "rec" && <button className="stop" onClick={stop}>■ Dừng</button>}</div>
    <p className="tip">Bấm vào cửa sổ này rồi nhấn M. Cửa sổ nổi không bị quay nếu bạn chia sẻ 1 cửa sổ app (không chia sẻ cả màn hình).</p>
  </div>;

  return <div className="sr">
    <div className="sr-top">
      {st === "idle" && onBack && <button className="btn ghost" onClick={onBack} title="Về phòng quay mặt">← Phòng quay</button>}
      <input value={topic} onChange={e => setTopic(e.target.value)} placeholder="Đề video, ví dụ: Dán bảng giá, AI soạn 30 câu trả lời khách" list="sr-ideas" />
      <datalist id="sr-ideas">{(ideas || []).map(x => <option key={x.f} value={x.t} />)}</datalist>
      {st === "idle" && <button className="btn" onClick={prepare}>🖥 Chọn màn hình + bật webcam</button>}
      {st === "ready" && <><button className="btn rec" onClick={start}>● Bắt đầu quay</button><button className="btn ghost" onClick={openPip}>Mở dàn ý nổi</button>
        <button className="btn ghost" onClick={() => { stopStreams(); setSt("idle"); }}>Huỷ</button></>}
      {st === "rec" && <><span className="sr-clock">● {mmss(t)}</span><button className="btn ghost" onClick={mark}>＋ Bước <kbd>M</kbd></button><button className="btn rec" onClick={stop}>■ Dừng</button></>}
      {st === "up" && <span className="sr-clock">{prog || "Đang lưu…"}</span>}
    </div>
    {st === "idle" ? <div className="sr-empty">
      <h2>Quay màn hình · làm thật, vừa làm vừa nói</h2>
      <ol>
        <li>Chọn bài trong Backlog (Phòng quay) hoặc gõ đề ở trên. Dàn ý hiện trong cửa sổ nổi nhỏ.</li>
        <li>Bấm <b>Chọn màn hình</b>: nên chọn <b>1 cửa sổ</b> (ChatGPT, Zalo web…) thay vì cả màn hình, để cửa sổ dàn ý không lọt vào hình.</li>
        <li>Mỗi lần sang bước mới bấm <b>M</b> (hoặc ＋ Bước trong cửa sổ nổi): máy chia chương.</li>
        <li>Dừng: máy chép lời, cắt từ đệm, ghép <b>16:9</b> (màn hình + mặt tròn góc) và <b>9:16</b> (màn hình trên, mặt dưới), ra thư mục thành phẩm/Phòng tập nói.</li>
      </ol>
      <p className="mute">Mic: dùng mic đã chọn ở Phòng quay. Mở đầu bằng kết quả ("30 tin hỏi giá, trả lời trong 2 phút"), rồi làm từng bước.</p>
    </div> : <div className="sr-stage">
      <div className="sr-scr"><video ref={vS} autoPlay muted playsInline /><video ref={vC} className="sr-cam" autoPlay muted playsInline /></div>
      <aside className="sr-side">{Outline}{marks.length > 0 && <div className="sr-marks">{marks.map((m, i) => <div key={i}><b>{mmss(m.t)}</b> {m.b}</div>)}</div>}</aside>
    </div>}
    {pip && createPortal(Outline, pip.document.body)}
  </div>;
}

const PIP_CSS = `body{margin:0;background:#14151a;color:#eef0f4;font:15px/1.4 -apple-system,system-ui,sans-serif}
.sr-pip{padding:14px;display:flex;flex-direction:column;gap:12px;height:100vh;box-sizing:border-box}
.sr-pip .h{display:flex;justify-content:space-between;font-size:14px}.sr-pip .h b{color:#ff5a5a}
.sr-pip .cur{display:flex;flex-direction:column;gap:6px;background:#1f2129;border:2px solid #d6f24a;border-radius:14px;padding:14px}
.sr-pip .cur small{color:#9aa0ad;font-size:12px}.sr-pip .cur b{font-size:22px;line-height:1.2}.sr-pip .cur span{font-size:17px;color:#d6f24a}
.sr-pip .nx{color:#9aa0ad;font-size:14px}.sr-pip .bt{display:flex;gap:8px}
.sr-pip button{flex:1;font:600 15px system-ui;padding:12px;border-radius:10px;border:0;background:#d6f24a;color:#14151a;cursor:pointer}
.sr-pip button.stop{background:#ff5a5a;color:#fff}.sr-pip kbd{font-size:11px;opacity:.7;margin-left:4px}.sr-pip .tip{font-size:11.5px;color:#7d8391;margin:auto 0 0}`;
