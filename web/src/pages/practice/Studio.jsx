// Phòng quay kiểu bàn điều khiển studio podcast (09/12/2026, anh yêu cầu: "chuẩn studio preview podcast, có cấu trúc góc máy, nhiều góc quay").
// Bố cục: thanh công cụ → teleprompter → [PREVIEW | PROGRAM] + cột đo → dải nguồn (mỗi ô 1 góc máy A–E) → sóng giọng → nút quay.
// - Mỗi ô nguồn: 1 máy thật (webcam, iPhone, DJI cắm USB…) hoặc 1 góc ảo cắt từ máy thật (zoom + tâm).
// - PROGRAM vẽ lên canvas 1920×1080 = bản ghi chính (đã cắt góc) → chép lời, chấm từ đệm như cũ.
// - Ghi riêng từng máy thật (ISO) + nhật ký đổi góc để dựng lại sau.
// - Tự cắt: đổi góc ở chỗ ngắt câu theo luật trong angles.js (Trung là nhà).
// Phím: Space quay/dừng · 1–6 cắt thẳng sang ô đó · Shift+1–6 đưa ô vào PREVIEW · Enter CUT (PREVIEW ↔ PROGRAM)
//       A bật/tắt Tự cắt · G soát góc máy · ↑ ↓ teleprompter · R về đầu · P chạy thử chữ · S sơ đồ góc máy
import { useEffect, useMemo, useRef, useState } from "react";
import { api, mem } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { useMic, Wave, Meter } from "./audio.jsx";
import Prompter from "./Prompter.jsx";
import OutlinePrompter from "./OutlinePrompter.jsx";
import { beats as beatsOf, lint as lintOf, compact } from "./outline.js";
import { useFraming, FrameOverlay, FramingPanel, checkFrame } from "./Framing.jsx";
import { ANGLES, ORDER, RULES, DEFAULT_SLOTS } from "./angles.js";
import { PW, PH, cropOf, drawSlot, devOf, isReal, useCams, useDevices, camName, nextAuto, FloorPlan } from "./multicam.jsx";

const LIMITS = [[60, "1:00"], [90, "1:30"], [180, "3:00"], [0, "∞"]];
const TEMPO = [140, 185];
const mmss = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;
const tv = w => !w ? "" : w < TEMPO[0] ? "mid" : w > TEMPO[1] ? "bad" : "ok";
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
const pickMime = () => ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
const loadSlots = () => { try { const x = JSON.parse(mem("prac-slots") || "null"); return Array.isArray(x) && x.length ? x : DEFAULT_SLOTS; } catch { return DEFAULT_SLOTS; } };

function send(url, blob, onProg) {   // XHR để có % tải lên
  return new Promise(res => {
    const x = new XMLHttpRequest();
    x.open("POST", url);
    x.upload.onprogress = e => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = () => { try { res(JSON.parse(x.responseText)); } catch { res({ error: "Máy chủ trả lỗi " + x.status }); } };
    x.onerror = () => res({ error: "Mất kết nối khi tải lên" });
    x.send(blob);
  });
}

function Tag({ a, sm }) {
  const A = ANGLES[a] || ANGLES.B;
  return <span className={"atag" + (sm ? " sm" : "")} style={{ "--ac": A.c }}>{a} · {A.name}</span>;
}

// ── Sơ đồ góc máy: sửa từng ô nguồn + bảng góc chuẩn + luật đổi góc ──
function Setup({ slots, setSlots, cams, C, pg, iso, setIso, onClose }) {
  const [busy, setBusy] = useState("");
  const put = (k, o) => setSlots(slots.map(s => s.k === k ? { ...s, ...o } : s));
  const reals = slots.filter(isReal);
  const add = () => {
    const k = String([1, 2, 3, 4, 5, 6].find(n => !slots.some(s => s.k === String(n))) || "");
    if (!k) return toast("Tối đa 6 góc");
    const used = new Set(slots.map(s => s.angle));
    setSlots([...slots, { k, dev: "", src: reals[0] ? reals[0].k : "", angle: ORDER.find(a => !used.has(a)) || "C", z: reals[0] ? 1.5 : 1, cx: 0.5, cy: 0.45 }]);
  };
  const del = k => {
    if (slots.length < 2) return;
    setSlots(slots.filter(s => s.k !== k).map(s => s.src === k ? { ...s, src: "", dev: devOf(slots, s) } : s));
  };
  const setSrc = (s, val) => val.startsWith("v:") ? put(s.k, { src: val.slice(2), z: Math.max(1.4, s.z) }) : put(s.k, { src: "", dev: val.slice(2), z: 1, cx: 0.5, cy: 0.5 });
  const face = async s => {   // canh vùng cắt theo mặt: mắt ở 1/3 trên, cỡ mặt đúng chuẩn của góc
    const v = C.get(devOf(slots, s)).video; if (!v || !v.videoWidth) return toast("Máy nguồn chưa lên hình", { err: 1 });
    setBusy(s.k);
    const r = await checkFrame(v, s.angle); setBusy("");
    if (r.error || !r.face) return toast(r.error || "Không thấy mặt trong máy nguồn", { err: 1 });
    const [x, y, w, h] = r.face, vw = v.videoWidth, vh = v.videoHeight;
    const A = ANGLES[s.angle], t = A.face ? (A.face[0] + A.face[1]) / 2 : 0.3;
    const { bh } = cropOf(vw, vh, 1);
    const z = Math.max(1, Math.min(3, t * bh / (h * vh)));
    const ch = (bh / z) / vh, eye = y + h * 0.42;
    put(s.k, { z: Math.round(z * 100) / 100, cx: Math.round((x + w / 2) * 1000) / 1000, cy: Math.round((eye + (0.5 - 0.36) * ch) * 1000) / 1000 });
    toast(`Đã canh ô ${s.k} theo mặt · zoom ${z.toFixed(2)}×`);
  };
  return <div className="setup">
    <div className="su-h"><b>Sơ đồ góc máy</b><span className="sp" /><button type="button" className="x" onClick={onClose} aria-label="Đóng">×</button></div>
    <FloorPlan slots={slots} pg={pg} />
    <div className="su-list">
      {slots.map(s => {
        const o = C.get(devOf(slots, s));
        return <div key={s.k} className="su-row" style={{ "--ac": ANGLES[s.angle].c }}>
          <div className="su-top">
            <span className="num">{s.k}</span>
            <select value={s.angle} onChange={e => put(s.k, { angle: e.target.value })} aria-label="Góc máy">
              {ORDER.map(a => <option key={a} value={a}>{a} · {ANGLES[a].name}</option>)}</select>
            <select value={s.src ? "v:" + s.src : "d:" + s.dev} onChange={e => setSrc(s, e.target.value)} aria-label="Nguồn hình">
              <optgroup label="Máy thật"><option value="d:">📷 Camera mặc định</option>{cams.map(c => <option key={c.deviceId} value={"d:" + c.deviceId}>📷 {camName(cams, c.deviceId)}</option>)}</optgroup>
              {reals.filter(r => r.k !== s.k).length > 0 && <optgroup label="Góc ảo (cắt từ máy khác)">{reals.filter(r => r.k !== s.k).map(r => <option key={r.k} value={"v:" + r.k}>✂ Cắt từ ô {r.k}</option>)}</optgroup>}
            </select>
            <button type="button" className="x" onClick={() => del(s.k)} disabled={slots.length < 2} aria-label={`Bỏ ô ${s.k}`}>×</button>
          </div>
          {o.err && <p className="su-err">{o.err}</p>}
          <div className="su-crop">
            <label>Zoom <input type="range" min="1" max="3" step="0.05" value={s.z} onChange={e => put(s.k, { z: +e.target.value })} /> <b>{(+s.z).toFixed(2)}×</b></label>
            {s.z > 1.01 && <><label>Ngang <input type="range" min="0" max="1" step="0.005" value={s.cx} onChange={e => put(s.k, { cx: +e.target.value })} /></label>
              <label>Dọc <input type="range" min="0" max="1" step="0.005" value={s.cy} onChange={e => put(s.k, { cy: +e.target.value })} /></label></>}
            {ANGLES[s.angle].face && <button type="button" onClick={() => face(s)} disabled={!!busy}>{busy === s.k ? "Đang tìm mặt…" : "◎ Canh theo mặt"}</button>}
            <label className="ck"><input type="checkbox" checked={s.auto !== false} onChange={e => put(s.k, { auto: e.target.checked })} /> Tự cắt</label>
          </div>
        </div>;
      })}
      <button type="button" className="su-add" onClick={add} disabled={slots.length >= 6}>+ Thêm góc</button>
    </div>
    <label className="ck su-iso"><input type="checkbox" checked={iso} onChange={e => setIso(e.target.checked)} /> Ghi riêng từng máy thật (ISO) để dựng lại góc sau</label>
    <div className="su-guide">
      <span className="lb">Cấu trúc góc máy chuẩn</span>
      {ORDER.map(a => { const A = ANGLES[a]; return <div key={a} className="ag" style={{ "--ac": A.c }}>
        <div className="ag-h"><Tag a={a} sm /><span className="mute sm">{A.en} · giữ {A.hold[0]}–{A.hold[1]}s{A.face ? ` · mặt ${A.face[0] * 100}–${A.face[1] * 100}% khung` : ""}</span></div>
        <p>{A.use}</p><p className="mute">{A.tip}</p></div>; })}
      <span className="lb">Luật đổi góc</span>
      <ol>{RULES.map(r => <li key={r}>{r}</li>)}</ol>
    </div>
  </div>;
}

export default function Studio({ topic, setTopic, ideas, script, setScript, onDone, outline, alt, setAlt, onList, listOpen, onScreen }) {
  // ── Dàn ý theo cụm thông tin (09/12): "chu" = Từng chữ, "y" = Dàn ý ──
  const [view, setViewS] = useState(() => mem("prac-view") || "chu");
  const setView = v => { setViewS(v); mem("prac-view", v); };
  const blist = useMemo(() => outline ? beatsOf(outline, alt) : [], [outline, alt]);
  const lints = useMemo(() => outline ? lintOf(outline, alt) : [], [outline, alt]);
  const [bi, setBi] = useState(0), [showL, setShowL] = useState(false);
  const beatLog = useRef([]);
  const toBeat = n => setBi(Math.max(0, Math.min(blist.length - 1, n)));
  // ── góc máy ──
  const [slots, setSlotsS] = useState(loadSlots);
  const setSlots = x => { setSlotsS(x); mem("prac-slots", JSON.stringify(x)); };
  const [pg, setPg] = useState(() => loadSlots()[0].k), [pv, setPv] = useState(() => (loadSlots()[1] || loadSlots()[0]).k);
  const [auto, setAuto] = useState(() => mem("prac-auto") === "1"), [iso, setIsoS] = useState(() => mem("prac-iso") !== "0");
  const setIso = b => { setIsoS(b); mem("prac-iso", b ? "1" : "0"); };
  const [setup, setSetup] = useState(false), [g916, setG916] = useState(() => mem("prac-916") === "1");
  const C = useCams(slots.filter(isReal).map(s => s.dev));
  const { cams, mics } = useDevices(C.ver);
  const sOf = k => slots.find(s => s.k === k) || slots[0];
  useEffect(() => { if (!slots.some(s => s.k === pg)) setPg(slots[0].k); if (!slots.some(s => s.k === pv)) setPv((slots[1] || slots[0]).k); }, [slots]);   // eslint-disable-line

  // ── micro (tách riêng khỏi camera: đổi máy quay không làm mất tiếng) ──
  const [mic, setMic] = useState(() => mem("prac-mic") || ""), [micS, setMicS] = useState(null), [err, setErr] = useState("");
  useEffect(() => {
    let s = null, dead = false;
    (async () => {
      const want = d => ({ audio: { deviceId: d ? { exact: d } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: false } });
      try { s = await navigator.mediaDevices.getUserMedia(want(mic)); }
      catch (e) {
        if (mic) { try { s = await navigator.mediaDevices.getUserMedia(want("")); setMic(""); mem("prac-mic", ""); } catch { /* */ } }
        if (!s) setErr(e.name === "NotAllowedError" ? "Chrome chưa cho dùng micro: bấm biểu tượng trên thanh địa chỉ → Cho phép, rồi tải lại trang." : "Không mở được micro: " + (e.message || e.name));
      }
      if (dead) { s && s.getTracks().forEach(t => t.stop()); return; }
      setMicS(s);
    })();
    return () => { dead = true; s && s.getTracks().forEach(t => t.stop()); };
  }, [mic]);
  const A = useMic(micS);

  // ── vẽ: PROGRAM 1920×1080 (bản ghi), PREVIEW, các ô nguồn ──
  const pgCv = useRef(null), pvCv = useRef(null), tiles = useRef({});
  const R = useRef({}); R.current = { slots, pg, pv, C };
  useEffect(() => {
    let raf, last = 0;
    const loop = now => {
      raf = requestAnimationFrame(loop);
      if (now - last < 1000 / 31) return; last = now;
      const { slots, pg, pv, C } = R.current;
      const vid = s => C.get(devOf(slots, s)).video;
      const P = slots.find(s => s.k === pg) || slots[0], V = slots.find(s => s.k === pv) || slots[0];
      if (pgCv.current) drawSlot(pgCv.current.getContext("2d"), vid(P), P, PW, PH);
      if (pvCv.current) drawSlot(pvCv.current.getContext("2d"), vid(V), V, 960, 540);
      for (const s of slots) { const c = tiles.current[s.k]; if (c) drawSlot(c.getContext("2d"), vid(s), s, 384, 216); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ── đổi góc + nhật ký ──
  const [st, setSt] = useState("ready"), [n, setN] = useState(3), [el, setEl] = useState(0), [prog, setProg] = useState("");
  const t0 = useRef(0), cutLog = useRef([]), shotT = useRef(performance.now());
  const recording = st === "rec";
  // Màn quay tập trung (09/12/2026, theo nghiên cứu teleprompter: chữ sát ống kính, người nói chỉ thấy chữ):
  // lúc quay / chờ giọng thì ẩn hết, chỉ còn dải chữ 3–4 dòng ngay dưới webcam + chấm REC nhỏ. F = xem trước.
  const [focusOn, setFocusOn] = useState(() => mem("prac-focus") !== "0");
  const [fpos, setFpos] = useState(() => mem("prac-fpos") || "top");   // top = sát webcam MacBook · mid = giữa màn (laptop đặt cạnh DJI)
  const [peek, setPeek] = useState(false);
  const focus = peek || (focusOn && (recording || st === "arm" || st === "count"));
  const cut = k => {
    if (!slots.some(s => s.k === k) || k === pg) return;
    setPv(pg); setPg(k); shotT.current = performance.now();
    if (recording) cutLog.current.push({ t: (performance.now() - t0.current) / 1000, s: k, a: sOf(k).angle });
  };
  const [shot, setShot] = useState(0);
  useEffect(() => { const iv = setInterval(() => setShot((performance.now() - shotT.current) / 1000), 200); return () => clearInterval(iv); }, []);
  // Tự cắt: đủ thời gian tối thiểu của góc đang lên + vừa ngắt câu (im 0,25–1,2 giây)
  useEffect(() => {
    if (!auto) return;
    const iv = setInterval(() => {
      const cur = sOf(pg), Ang = ANGLES[cur.angle], held = (performance.now() - shotT.current) / 1000;
      const minHold = cur.angle === "B" ? 6 : Ang.hold[0] + 1;
      const sil = A.st ? A.st.silent : 0;
      if (held >= minHold && sil >= 0.25 && sil <= 1.2) { const k = nextAuto(slots, pg); if (k) cut(k); }
    }, 100);
    return () => clearInterval(iv);
  });   // eslint-disable-line

  // ── teleprompter (giữ như bản 07/12) ──
  const [limit, setLimit] = useState(() => +(mem("prac-limit") ?? 90));
  const [mode, setMode] = useState(() => mem("prac-pmode") || "voice"), [wpm, setWpm] = useState(() => +(mem("prac-pwpm") || 160));
  const [size, setSize] = useState(() => +(mem("prac-psize") || 36)), [edit, setEdit] = useState(false), [showF, setShowF] = useState(false);
  const [pos, setPos] = useState(0), [run, setRun] = useState(false);
  const base = useRef({ syl: 0, t: 0, pos: 0 });
  const words = useMemo(() => script.split(/\s+/).filter(Boolean).length, [script]);
  const go_ = on => { setRun(on); base.current = { syl: A.st ? A.st.syl : 0, t: performance.now(), pos }; if (on && A.st && !A.st.counting) A.start(); };
  useEffect(() => {
    if (!run) return;
    const iv = setInterval(() => {
      const b = base.current;
      const p = mode === "voice" ? b.pos + ((A.st ? A.st.syl : 0) - b.syl) * A.cal : b.pos + (performance.now() - b.t) / 60000 * wpm;
      setPos(Math.min(words, p));
    }, 80);
    return () => clearInterval(iv);
  }, [run, mode, wpm, words, A.st, A.cal]);   // eslint-disable-line
  const jump = p => { const q = Math.max(0, Math.min(words, p)); setPos(q); base.current = { syl: A.st ? A.st.syl : 0, t: performance.now(), pos: q }; };
  const lineStep = d => {
    let k = 0; const starts = script.split("\n").filter(s => s.trim()).map(s => { const a = k; k += s.trim().split(/\s+/).length; return a; });
    const i = starts.findIndex((a, j) => pos < (starts[j + 1] ?? 1e9));
    jump(starts[Math.max(0, Math.min(starts.length - 1, i + d))] ?? 0);
  };

  // ── soát góc máy: soát đúng khung PROGRAM, chuẩn cỡ mặt theo góc đang lên ──
  const F = useFraming(() => pgCv.current);
  const check = () => { setShowF(true); F.run(sOf(pg).angle); };

  // ── quay: PROGRAM (canvas + micro) là bản chính; mỗi máy thật ghi riêng nếu bật ISO ──
  // Cách bắt đầu (09/12): "voice" = Khi nói: Space là máy ghi sẵn (ARMED), mở miệng nói ≥0,3s mới tính là bắt đầu,
  // lùi 0,6s cho khỏi mất chữ đầu; lúc lưu cắt bỏ đoạn chờ (ta) + đoạn với tay bấm dừng (tb). "count" = đếm 3-2-1 như cũ.
  const [how, setHowS] = useState(() => mem("prac-start") || "voice");
  const setHow = v => { setHowS(v); mem("prac-start", v); };
  const recs = useRef([]), recT = useRef(0), head = useRef(0);
  useEffect(() => { if (st === "rec") beatLog.current.push({ t: Math.round((performance.now() - t0.current) / 100) / 10, i: bi, b: (blist[bi] || {}).title || "" }); }, [bi]);   // eslint-disable-line
  const start = () => {
    if (st !== "ready") return;
    if (!micS) return toast("Chưa có micro", { err: 1 });
    if (how === "voice") { rec(); jump(0); setSt("arm"); return; }
    setSt("count"); setN(3);
    let k = 3; const iv = setInterval(() => { k--; setN(k); if (k <= 0) { clearInterval(iv); rec(); live(performance.now()); } }, 800);
  };
  const live = t => {   // lần quay chính thức bắt đầu từ mốc t (performance.now)
    head.current = Math.max(0, (t - recT.current) / 1000);
    t0.current = recT.current + head.current * 1000; shotT.current = performance.now();
    cutLog.current = [{ t: 0, s: pg, a: sOf(pg).angle }];
    beatLog.current = [{ t: 0, i: 0, b: (blist[0] || {}).title || "" }]; setBi(0);
    A.start(); setPos(0); setRun(true); base.current = { syl: 0, t: performance.now(), pos: 0 };   // chữ chạy từ đầu, đếm tiếng từ 0
    setEl(0); setSt("rec");
  };
  useEffect(() => {   // đang chờ giọng: giọng liền ≥0,3s (ho, gõ phím ngắn hơn) → bắt đầu
    if (st !== "arm") return;
    const iv = setInterval(() => {
      const s = A.st, now = performance.now();
      if (s && s.onFrom && now - s.onFrom >= 300) live(Math.max(recT.current, s.onFrom - 600));
      else if (now - recT.current > 180000) { cancel(); toast("Chờ 3 phút chưa nghe tiếng, đã huỷ"); }
    }, 50);
    return () => clearInterval(iv);
  }, [st]);   // eslint-disable-line
  const cancel = () => {
    recs.current.forEach(o => o.r.state === "recording" && o.r.stop());
    recs.current = []; setRun(false); setSt("ready");
  };
  const rec = () => {
    const mime = pickMime(), aud = micS.getAudioTracks();
    const mk = (stream, bps) => {
      const o = { chunks: [], r: new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: bps } : undefined) };
      o.r.ondataavailable = e => e.data.size && o.chunks.push(e.data);
      o.done = new Promise(res => { o.r.onstop = res; });
      return o;
    };
    const main = mk(new MediaStream([...pgCv.current.captureStream(30).getVideoTracks(), ...aud]), 12e6);
    main.main = true;
    const list = [main];
    if (iso) for (const s of slots.filter(isReal)) {
      const o = C.get(s.dev); if (!o.stream) continue;
      const x = mk(new MediaStream([...o.stream.getVideoTracks(), ...aud]), 10e6); x.slot = s; list.push(x);
    }
    recs.current = list;
    list.forEach(o => o.r.start(1000));
    recT.current = performance.now();
  };
  const stop = async () => {
    const list = recs.current; if (!list.length || list[0].r.state !== "recording") return;
    const now = performance.now(), last = A.st ? Math.min(now, A.st.silentFrom + 800) : now;   // cắt đoạn im lúc với tay bấm dừng
    const end = last > t0.current + 1000 ? last : now;
    const syl = A.stop(), secs = (end - t0.current) / 1000;
    setRun(false); setSt("up"); setProg("Đang lưu bản PROGRAM… 0%");
    list.forEach(o => o.r.state === "recording" && o.r.stop());
    await Promise.all(list.map(o => o.done));
    const type = list[0].r.mimeType || "video/webm", ext = type.includes("mp4") ? "mp4" : "webm";
    const q = new URLSearchParams({ ext, topic, syl: String(syl), wpm: String(Math.round(syl / Math.max(1, secs) * 60)),
      ta: head.current.toFixed(2), tb: ((end - recT.current) / 1000).toFixed(2) });
    const res = await send("/api/practice_upload?" + q, new Blob(list[0].chunks, { type }), p => setProg(`Đang lưu bản PROGRAM… ${p}%`));
    if (res.error) { setSt("ready"); setErr(res.error); toast("Không lưu được: " + res.error, { err: 1 }); return; }
    await api("/api/practice_update", { id: res.id, cuts: cutLog.current, view, file: mem("prac-file") || "", beats: view === "y" ? beatLog.current : [], plan: outline ? compact(outline, alt) : null, cams: slots.map(s => ({ k: s.k, angle: s.angle, label: s.src ? `ảo từ ô ${s.src}` : camName(cams, s.dev), virtual: !!s.src, z: s.z })) });
    const isos = list.filter(o => !o.main);
    for (let i = 0; i < isos.length; i++) {
      const o = isos[i];
      const r = await send(`/api/practice_attach?` + new URLSearchParams({ id: res.id, name: `iso-${o.slot.k}.${ext}`, s: o.slot.k, a: o.slot.angle }),
        new Blob(o.chunks, { type }), p => setProg(`Đang lưu máy riêng ${i + 1}/${isos.length}… ${p}%`));
      if (r.error) toast(`Máy ô ${o.slot.k} không lưu được: ${r.error}`, { err: 1 });
    }
    recs.current = []; setSt("ready"); setProg("");
    onDone(res);
  };
  useEffect(() => {
    if (st !== "rec") return;
    const iv = setInterval(() => { const s = (performance.now() - t0.current) / 1000; setEl(s); if (limit && s >= limit) stop(); }, 200);
    return () => clearInterval(iv);
  }, [st, limit]);   // eslint-disable-line

  useEffect(() => {
    const h = e => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const num = /^Digit([1-6])$/.exec(e.code);
      if (num) { e.preventDefault(); e.shiftKey ? setPv(num[1]) : cut(num[1]); return; }
      if (e.code === "Space") { e.preventDefault(); recording ? stop() : st === "arm" ? cancel() : st === "ready" ? start() : null; }
      else if (e.key === "Escape" && st === "arm") cancel();
      else if (e.key === "Enter") { e.preventDefault(); cut(pv); }
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); view === "y" ? toBeat(bi - 1) : lineStep(-1); }
      else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); view === "y" ? toBeat(bi + 1) : lineStep(1); }
      else if (e.key.toLowerCase() === "f") setPeek(x => !x);
      else if (e.key.toLowerCase() === "t" && focus) setFpos(x => { const y = x === "top" ? "mid" : "top"; mem("prac-fpos", y); return y; });
      else if (e.key === "Escape" && peek) setPeek(false);
      else if (e.key.toLowerCase() === "r") { jump(0); setBi(0); }
      else if (e.key.toLowerCase() === "g") check();
      else if (e.key.toLowerCase() === "s") setSetup(x => !x);
      else if (e.key.toLowerCase() === "a") { setAuto(x => { mem("prac-auto", x ? "0" : "1"); return !x; }); }
      else if (e.key.toLowerCase() === "p" && !recording) go_(!run);
    };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  });

  // Cột teleprompter dọc nằm đúng giữa MÀN HÌNH (dưới webcam), không phải giữa vùng trang: đo mép trái lưới rồi tính bề rộng cột trái
  const gridRef = useRef(null), [lw, setLw] = useState(0);
  useEffect(() => {
    const fit = () => { const g = gridRef.current; if (!g) return; const r = g.getBoundingClientRect(); const pw = Math.min(520, innerWidth * 0.36);
      g.style.setProperty("--pw", pw + "px"); const x = innerWidth / 2 - r.left - pw / 2 - 12; setLw(x >= 210 ? Math.round(x) : 0); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(document.body); return () => ro.disconnect();
  }, [listOpen]);   // eslint-disable-line
  const left = limit ? Math.max(0, limit - el) : el;
  const sil = A.st ? A.st.silent : 0;
  const P = sOf(pg), V = sOf(pv), PA = ANGLES[P.angle];
  const hold = PA.hold, shotLv = shot < hold[0] ? "" : shot <= hold[1] ? "ok" : "mid";
  const camErr = slots.filter(isReal).map(s => C.get(s.dev).err).find(Boolean);
  const nCuts = recording ? cutLog.current.length - 1 : 0;
  const locked = recording || st === "arm";

  const lvlPct = A.st ? Math.max(0, Math.min(100, (A.st.hold + 60) / 60 * 100)) : 0;
  return <div className={"studio mc v2 " + st + (focus ? " focus f-" + fpos : "")} style={focus ? { "--fh": Math.round(size * (view === "y" ? 1.3 * 5 : 1.35 * 4)) + 40 + "px" } : undefined}>
    {focus && <div className="fbar" role="status">
      {st === "count" ? <b className="fcd">{n || "▶"}</b> : recording ? <><i className="dot" />REC {mmss(left)}</> : st === "arm" ? <><i className="dot arm" />Nói khi sẵn sàng</> : <>Xem trước màn quay</>}
      <span className="flv"><i style={{ width: lvlPct + "%" }} className={A.st && A.st.hold > -3 ? "hot" : ""} /></span>
      <span className="fk">{recording ? "Space dừng" : st === "arm" ? "Space huỷ" : "F / Esc thoát"} · → nhịp · T đổi chỗ chữ</span>
    </div>}
    <div className="bar">
      <button type="button" className="tg" onClick={onList} title="Hiện / ẩn danh sách lần quay và thử thách">☰</button>
      {onScreen && <button type="button" className="tg" onClick={onScreen} title="Quay màn hình: màn hình + webcam + mic, ra 16:9 và 9:16 (15/12)">🖥 Màn hình</button>}
      <input className="topic" value={topic} onChange={e => setTopic(e.target.value, "")} placeholder="Đề lần này (vd: AI Agent là gì? Nói trong một câu)" disabled={locked} />
      <select value="" onChange={e => { const it = ideas[+e.target.value]; if (it) setTopic(it.t, it.f); }} disabled={locked || !ideas.length} aria-label="Lấy đề + kịch bản từ Kịch bản quay">
        <option value="">Kịch bản quay ▾</option>{[...new Set(ideas.map(it => it.p))].map(g => <optgroup key={g} label={g}>{ideas.map((it, i) => it.p === g && <option key={i} value={i}>{it.thu}. {it.t}</option>)}</optgroup>)}</select>
      <div className="seg" role="group" aria-label="Thời lượng">{LIMITS.map(([s, l]) => <button type="button" key={s} className={limit === s ? "on" : ""} disabled={locked} onClick={() => { setLimit(s); mem("prac-limit", String(s)); }}>{l}</button>)}</div>
      <select value={mic} onChange={e => { setMic(e.target.value); mem("prac-mic", e.target.value); }} disabled={locked} aria-label="Micro">
        <option value="">🎙 Micro mặc định</option>{mics.map(c => <option key={c.deviceId} value={c.deviceId}>🎙 {c.label || "Micro"}</option>)}</select>
      <button type="button" className={"tg" + (how === "voice" ? " on" : "")} disabled={locked} onClick={() => setHow(how === "voice" ? "count" : "voice")}
        title={how === "voice" ? "Đang bật: bấm Space rồi cứ nói khi sẵn sàng, máy tự bắt đầu ở câu đầu và cắt đoạn chờ. Bấm để đổi sang đếm 3-2-1" : "Đang đếm 3-2-1. Bấm để đổi sang bắt đầu khi nói"}>{how === "voice" ? "🗣 Khi nói" : "3-2-1"}</button>
      <button type="button" className={"tg" + (setup ? " on" : "")} onClick={() => setSetup(!setup)} title="Sơ đồ góc máy (S)">⚙ Góc máy · {slots.length}</button>
      <button type="button" className={"tg" + (auto ? " on" : "")} onClick={() => { setAuto(!auto); mem("prac-auto", auto ? "0" : "1"); }} title="Tự đổi góc ở chỗ ngắt câu (A)" disabled={slots.length < 2}>⟲ Tự cắt</button>
      <button type="button" className={"tg" + (showF ? " on" : "")} onClick={() => showF ? setShowF(false) : check()} title="Soát khung PROGRAM theo chuẩn góc đang lên (G)">◎ Soát</button>
      <button type="button" className={"tg" + (focusOn ? " on" : "")} onClick={() => { setFocusOn(!focusOn); mem("prac-focus", focusOn ? "0" : "1"); }}
        title="Lúc quay chỉ hiện dải chữ sát webcam, ẩn mọi thứ khác. Bấm F để xem trước">◉ Màn quay gọn</button>
      <button type="button" className={"tg" + (g916 ? " on" : "")} onClick={() => { setG916(!g916); mem("prac-916", g916 ? "0" : "1"); }} title="Khung 9:16 để cắt reel">▯ 9:16</button>
    </div>

    <div className="v2g" ref={gridRef} style={{ "--lw": lw ? lw + "px" : undefined }}>
      <aside className="rail v2-l">
        <div className={"tempo " + tv(A.tempo)}>
          <span className="lb">Tempo · 15 giây gần nhất</span>
          <b>{A.tempo || "–"}</b><span className="u">tiếng / phút</span>
          <div className="tbar"><i className="zone" style={{ left: `${TEMPO[0] / 260 * 100}%`, width: `${(TEMPO[1] - TEMPO[0]) / 260 * 100}%` }} /><i className="nd" style={{ left: `${Math.min(100, (A.tempo || 0) / 260 * 100)}%` }} /></div>
          <small>{!A.tempo ? "Nói thử để đo" : A.tempo < TEMPO[0] ? "Chậm, nói gọn hơn" : A.tempo > TEMPO[1] ? "Nhanh, thở chậm lại" : "Vừa nghe"} · dễ nghe {TEMPO[0]}–{TEMPO[1]}</small>
        </div>
        <div className="mx">
          <div><b>{A.syl}</b><span>tiếng đã nói</span></div>
          <div className={sil > 1.5 && recording ? "warn" : ""}><b>{sil > 0.4 ? sil.toFixed(1) + "s" : "–"}</b><span>đang im</span></div>
          <div><b>{recording ? nCuts : "–"}</b><span>lần đổi góc</span></div>
        </div>
        <div className="lvl"><Meter st={A.st} /><div><span className="lb">Mức micro</span><b>{A.st ? Math.round(A.st.hold) : "–"} dB</b>
          <small>{!A.st ? "" : A.st.hold > -3 ? "Sắp vỡ tiếng: hạ gain / lùi micro" : A.st.hold < -30 ? "Nhỏ quá: lại gần micro" : "Vừa (đỉnh −12 đến −6 là đẹp)"}</small></div></div>
        <div className="now-ang" style={{ "--ac": PA.c }}>
          <span className="lb">Góc đang lên</span>
          <Tag a={P.angle} />
          <p>{PA.use}</p>
        </div>
        <div className="wavebox"><Wave st={A.st} h={64} /><span className="wl">Sóng giọng · 10 giây</span></div>
      </aside>
      <section className="v2-c">
    <div className="prompt tall">
      {edit ? <textarea autoFocus value={script} onChange={e => setScript(e.target.value)} placeholder="Dán lời cần nói, mỗi dòng một hơi." />
        : view === "y" ? <OutlinePrompter list={blist} idx={bi} size={size} onJump={toBeat} rlx={focus ? 0.16 : undefined} />
        : <Prompter text={script} pos={pos} size={size} live={run} onJump={jump} rlx={focus ? 0.16 : undefined} />}
      <div className="pctl">
        <div className="seg sm" role="group" aria-label="Kiểu teleprompter">
          <button type="button" className={view === "chu" ? "on" : ""} onClick={() => setView("chu")} title="Hiện đủ từng chữ, chạy theo giọng">Từng chữ</button>
          <button type="button" className={view === "y" ? "on" : ""} onClick={() => setView("y")} title="Theo cụm thông tin: đủ chữ ở mở/chốt/kết, giữa chỉ từ khoá. ↓ ↑ sang nhịp">Dàn ý</button></div>
        {/* 14/12 anh: "không chọn được các bản mở" → hiện thành nút to, rõ từng bản A1/A2/A3 thay cho ô chọn nhỏ */}
        {outline && outline.sections.some(x => x.alts) && <div className="seg sm altpick" role="group" aria-label="Bản mở bài"><span className="altl">Mở bài</span>
          {outline.sections.find(x => x.alts).alts.map((a, i) => <button key={i} type="button" className={alt === i ? "on" : ""} disabled={locked} onClick={() => setAlt(i)} title={a.lines.join(" ")}>{a.title.split("·").slice(0, 2).join("·").trim()}</button>)}</div>}
        {view === "chu" && <><button type="button" className={"pl" + (run ? " on" : "")} onClick={() => go_(!run)} disabled={recording || edit || !words} title="Chạy thử teleprompter không quay (P)">{run ? "❚❚" : "▶"}</button>
        <div className="seg sm" role="group" aria-label="Cách chạy chữ">
          <button type="button" className={mode === "voice" ? "on" : ""} onClick={() => { setMode("voice"); mem("prac-pmode", "voice"); go_(run); }}>Theo giọng</button>
          <button type="button" className={mode === "auto" ? "on" : ""} onClick={() => { setMode("auto"); mem("prac-pmode", "auto"); go_(run); }}>Tự chạy</button></div>
        </>}
        {view === "chu" && mode === "auto" && <label className="sm">Tốc độ <input type="number" min="80" max="260" step="10" value={wpm} onChange={e => { setWpm(+e.target.value); mem("prac-pwpm", e.target.value); go_(run); }} /> tiếng/ph</label>}
        <label className="sm">Cỡ chữ <input type="range" min="24" max="72" value={size} onChange={e => { setSize(+e.target.value); mem("prac-psize", e.target.value); }} /></label>
        <span className="sp" />
        {view === "y" ? <span className="mute sm">↓ ↑ sang nhịp</span> : <span className="mute sm">{words ? `${words} tiếng · đọc ~${mmss(words / 165 * 60)}` : ""}</span>}
        {lints.length > 0 && (() => { const bad = lints.filter(l => !l.ok).length; return <button type="button" className={"lk lintb " + (bad ? "mid" : "ok")} onClick={() => setShowL(!showL)} title="Soát kịch bản theo 4 thông tin · Mạch lạc">{bad ? `Soát: ${bad} chỗ cần sửa` : "✓ Kịch bản chuẩn"}</button>; })()}
        {showL && <div className="lint"><ul>{lints.map((l, i) => <li key={i}><span className={l.ok ? "ok" : l.soft ? "soft" : "no"}>{l.ok ? "✓" : l.soft ? "–" : "✗"}</span><b>{l.t}</b>{!l.ok || i === 0 ? <small>{l.d}</small> : null}</li>)}</ul></div>}
        <button type="button" className="lk" onClick={() => setEdit(!edit)} disabled={locked}>{edit ? "✓ Xong" : "Sửa kịch bản"}</button>
      </div>
    </div>

        <div className="ctl">
          {recording ? <button type="button" className="stop" onClick={stop}>■ Dừng <kbd>Space</kbd></button>
            : st === "arm" ? <button type="button" className="stop" onClick={cancel}>× Huỷ chờ <kbd>Space</kbd></button>
            : <button type="button" className="go" disabled={st !== "ready"} onClick={start}>● Quay <kbd>Space</kbd></button>}
        </div>
      </section>
      <section className="v2-r">
          <div className={"mon pg" + (recording ? " live" : "")} style={{ "--ac": PA.c }}>
            <div className="mh"><b className="pgm">PROGRAM</b><span className="num">{P.k}</span><Tag a={P.angle} sm /><span className="sp" />
              <span className={"shot " + shotLv} title={`Góc ${PA.name} nên giữ ${hold[0]}–${hold[1]} giây`}>cảnh {shot.toFixed(0)}s / {hold[0]}–{hold[1]}s</span></div>
            <div className="scr">
              <canvas ref={pgCv} width={PW} height={PH} />
              <div className="thirds" aria-hidden="true" />
              {g916 && <div className="g916" aria-hidden="true" />}
              {showF && <FrameOverlay res={F.res} />}
              {(camErr || err) && st === "ready" && !recording && <div className="ov err sm">{err || camErr}</div>}
              {st === "count" && <div className="ov big">{n || "▶"}</div>}
              {st === "arm" && <div className="ov arm"><b>Sẵn sàng</b><span>Hít một hơi, nhìn vào ống kính. Cứ nói khi bạn muốn, máy tự bắt đầu ở câu đầu tiên.</span><small>Space / Esc để huỷ</small></div>}
              {st === "up" && <div className="ov">{prog}</div>}
              <div className={"tally" + (recording ? " on" : st === "arm" ? " arm" : "")}>{recording ? <><span className="dot" />REC {mmss(el)}</> : st === "arm" ? <><span className="dot" />CHỜ GIỌNG</> : "STANDBY"}</div>
              {recording && limit > 0 && <div className="cd"><b>{mmss(left)}</b><i style={{ width: `${Math.min(100, el / limit * 100)}%` }} /></div>}
              {showF && !recording && <FramingPanel f={{ ...F, angle: P.angle }} onClose={() => setShowF(false)} />}
            </div>
          </div>
          <div className="mon pv" style={{ "--ac": ANGLES[V.angle].c }}>
            <div className="mh"><b className="pvw">PREVIEW</b><span className="num">{V.k}</span><Tag a={V.angle} sm /></div>
            <div className="scr" onClick={() => cut(pv)} title="Bấm để đưa lên PROGRAM (Enter)"><canvas ref={pvCv} width="960" height="540" /></div>
            <button type="button" className="cutb" onClick={() => cut(pv)} disabled={pv === pg}>CUT <kbd>Enter</kbd></button>
            <div className="srcs" role="list" aria-label="Các góc máy">
              {slots.map(s => {
                const A_ = ANGLES[s.angle], o = C.get(devOf(slots, s));
                return <button type="button" role="listitem" key={s.k} style={{ "--ac": A_.c }} className={"src" + (s.k === pg ? " is-pg" : "") + (s.k === pv && s.k !== pg ? " is-pv" : "")}
                  onClick={() => setPv(s.k)} onDoubleClick={() => cut(s.k)} title={`Bấm: đưa vào PREVIEW · bấm đúp hoặc phím ${s.k}: cắt thẳng lên PROGRAM`}>
                  <canvas ref={c => (tiles.current[s.k] = c)} width="384" height="216" />
                  <span className="num">{s.k}</span><Tag a={s.angle} sm />
                  <span className="nm">{s.src ? `✂ ảo từ ô ${s.src} · ${(+s.z).toFixed(1)}×` : camName(cams, s.dev)}</span>
                  {o.err && <span className="se">!</span>}
                </button>;
              })}
              {slots.length < 6 && <button type="button" className="src add" onClick={() => setSetup(true)}>+ Góc máy</button>}
            </div>
          </div>
        <p className="hint">1–{slots.length} cắt góc · Shift+số PREVIEW · Enter CUT · A tự cắt · S sơ đồ góc · G soát khung · ↑ ↓ R teleprompter</p>
      </section>
      {setup && <Setup slots={slots} setSlots={setSlots} cams={cams} C={C} pg={pg} iso={iso} setIso={setIso} onClose={() => setSetup(false)} />}
    </div>
  </div>;
}
