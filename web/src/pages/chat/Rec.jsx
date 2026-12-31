// Quay mặt ngay trong phiên chat (16/12/2026): 1–2 camera thật + micro + sóng giọng → xem lại → gắn vào tin nhắn cho Claude.
// Mỗi 2 giây gửi 1 khúc về máy chủ (tools/chattake.py), nên tắt tab giữa chừng vẫn còn phần đã quay.
import { Brief, Look, STYLE, Todo, useBrief } from "./Tasks.jsx";
import { useEffect, useRef, useState } from "react";
import { api, mem } from "../../lib/api.js";
import Trong from "./Trong.jsx";
import KichBan, { useKichBan } from "./KichBan.jsx";
import { ask, toast } from "../../lib/toast.js";
import { khongDay, locMic, micNen } from "../../lib/mic.js";

const MIME = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"];
export const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const saved = () => { try { return JSON.parse(localStorage.getItem("rr.cutlook")) || {}; } catch { return {}; } };
const post2 = (u, b) => api("/api/" + u, b);
const short = l => (l || "Camera").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "");
const KO_HINH = "Máy này không gửi hình. Tắt mở lại máy quay rồi rút cắm lại dây, hình sẽ tự lên";
// Có khung hình nào tới trong ms giây không (Osmo hay mở được mà không gửi hình, ô xem trước đen thui)
const coHinh = (s, ms = 1500) => new Promise(z => { const v = document.createElement("video"); v.muted = true; v.srcObject = s; const xong = k => { clearTimeout(t); v.srcObject = null; z(k); }, t = setTimeout(() => xong(false), ms); v.requestVideoFrameCallback(() => xong(true)); v.play().catch(() => {}); });
// Osmo bị thu 720p từ 16/12 tới 24/12: trang mở thử camera để xin quyền 2 lần chồng nhau (StrictMode), lần thử không xin cỡ hình nên
// Osmo vào 720p, rồi lần mở thật dùng chung luồng 720p đó. Giờ: cả trang chỉ xin quyền 1 lần, lần xin cũng đòi 1080p, mở xong dưới 1080p thì tắt, chờ máy nhả, mở lại.
const CO = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 }, resizeMode: "none" };   // none: lấy nguyên khung của máy, không cho Chrome cắt cho vừa 16:9
let quyen = null;
const xinQuyen = () => quyen = quyen || (async () => {
  const d = await navigator.mediaDevices.enumerateDevices(); if (d.some(x => x.kind === "videoinput" && x.label) && d.some(x => x.kind === "audioinput" && x.label)) return;
  const s = await navigator.mediaDevices.getUserMedia({ video: CO, audio: true }); s.getTracks().forEach(t => t.stop());
})().finally(() => { quyen = null; });
const canh = s => { const t = s && s.getVideoTracks()[0], g = t ? t.getSettings() : {}; return Math.min(g.width || 0, g.height || 0); };   // cạnh ngắn: 1080, 720…
const moHinh = async (d, con = () => true) => {
  const xin = () => navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: d }, ...CO } });
  let s = await xin();
  for (const cho of [500, 1500]) { const c = canh(s), m = s.getVideoTracks()[0].getCapabilities?.() || {}; if (!con() || !c || c >= 1080 || Math.min(m.width?.max || 0, m.height?.max || 0) < 1080) break;
    s.getTracks().forEach(t => t.stop()); await new Promise(z => setTimeout(z, cho)); s = await xin(); }
  return s;
};
const isPhone = d => /iphone|ipad/i.test(d.label);
const post = (u, b) => api("/api/take_" + u, b);

// Sóng giọng chạy từ phải sang + mức micro
// nghe (ref, tuỳ chọn): co = đã nghe thấy giọng từ lúc mở micro, lan = nghe thấy trong lần quay này, im = số ms im từ đầu lần quay
export function Wave({ stream, on, onQuiet, nghe }) {
  const cv = useRef(null), onR = useRef(on); onR.current = on;
  useEffect(() => {
    if (!stream) return;
    const ac = new AudioContext(), an = ac.createAnalyser(), buf = new Float32Array(an.fftSize = 2048); ac.createMediaStreamSource(stream).connect(an); ac.resume();
    const L = []; let raf, last = 0, pk = 0, heard = performance.now(), quiet = null;
    const loop = now => {
      raf = requestAnimationFrame(loop); an.getFloatTimeDomainData(buf); for (const x of buf) pk = Math.max(pk, Math.abs(x));
      if (now - last < 40) return; const dt = Math.min(100, now - last); last = now;
      if (nghe) { const n = nghe.current; if (pk > 0.03) n.co = n.lan = true; else if (onR.current && !n.lan) n.im += dt; }
      if (pk > 0.012) heard = now; const q = now - heard > 3000; if (q !== quiet) { quiet = q; onQuiet(q); }
      L.push([pk, onR.current]); pk = 0;
      const c = cv.current; if (!c) return; const r = devicePixelRatio, w = c.clientWidth * r, h = c.clientHeight * r; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const g = c.getContext("2d"), st = 5 * r, n = Math.floor(w / st); while (L.length > n) L.shift(); g.clearRect(0, 0, w, h);
      L.forEach(([v, o], i) => { const y = Math.max(2 * r, Math.min(1, Math.pow(v, .6) * 1.15) * h); g.fillStyle = v > .98 ? "#ff6b6b" : o ? "#D4FF4F" : "#6f7685"; g.fillRect(w - (L.length - i) * st, (h - y) / 2, 3 * r, y); });
    };
    raf = requestAnimationFrame(loop); return () => { cancelAnimationFrame(raf); ac.close(); };
  }, [stream]);
  return <canvas ref={cv} className="wave" aria-label="Sóng giọng" />;
}
const Cam = ({ stream }) => { const v = useRef(null); useEffect(() => { if (v.current) v.current.srcObject = stream || null; }, [stream]); return <video ref={v} autoPlay muted playsInline />; };

function Rec({ cid, root, onClose, onDone, onBusy, doan }) {
  const [devs, setDevs] = useState(null), [sel, setSel] = useState({}), [st, setSt] = useState({}), [mic, setMic] = useState(null), [bad, setBad] = useState({});
  const [on, setOn] = useState(false), [saving, setSaving] = useState(false), [sec, setSec] = useState(0), [quiet, setQuiet] = useState(false);
  const [lon, setLon] = useState("a");   // máy đang hiện to, chỉ đổi cách xem, không đổi cách quay
  const [lan, setLan] = useState({ a: 0, b: 0, mic: 0 }), thu = useRef({}), co = useRef(null), coM = useRef(null), nghe = useRef({ co: false, lan: false, im: 0 }), hoi = useRef(false), choIm = useRef(false), selR = useRef(sel); selR.current = sel;   // lan: tăng 1 là mở lại máy đó
  const moLai = k => { thu.current[k] = 0; setLan(x => ({ ...x, [k]: x[k] + 1 })); };
  const doanR = useRef(doan); doanR.current = doan;
  const live = useRef({}), job = useRef(null), alive = useRef(true), cidR = useRef(cid); cidR.current = cid;
  useEffect(() => { root.current.focus(); }, []);
  // Xin quyền 1 lần để biết tên máy, rồi chọn máy đã nhớ; iPhone xếp cuối vì chọn là điện thoại tự bật camera
  useEffect(() => {
    alive.current = true;
    const ls = async () => {
      const d = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.deviceId); if (!alive.current) return;
      const v = d.filter(x => x.kind === "videoinput").sort((a, b) => isPhone(a) - isPhone(b)), m = locMic(d), kd = m.find(khongDay);
      setDevs({ v, m });
      const truoc = co.current; co.current = new Set(v.map(x => x.deviceId));   // máy vừa cắm lại thì tự mở
      if (truoc && !job.current) ["a", "b"].forEach(k => { const id = selR.current[k]; if (id && co.current.has(id) && !truoc.has(id)) moLai(k); });
      // micro không dây vừa lên (cắm muộn, tắt mở lại): tự chuyển sang nó
      const truocM = coM.current; coM.current = new Set(m.map(x => x.deviceId));
      if (truocM && kd && !truocM.has(kd.deviceId) && !job.current) { if (selR.current.mic === kd.deviceId) moLai("mic"); else setSel(s => s.ok ? { ...s, mic: kd.deviceId } : s); }
      setSel(s => { if (s.ok) return s; const has = (k, l) => { const x = mem(k); return x === "off" || l.some(y => y.deviceId === x) ? x : null; };
        const a = has("rr-take-a", v) || (v[0] || {}).deviceId || "", b = has("rr-take-b", v) || (v.find(x => x.deviceId !== a && !isPhone(x)) || {}).deviceId || "off";
        return { ok: 1, a: a === "off" ? (v[0] || {}).deviceId : a, b: b === a ? "off" : b, mic: micNen(m) }; });
    };
    (async () => {
      try { await xinQuyen(); } catch (e) { if (alive.current) setBad({ all: e.name === "NotAllowedError" ? "Chrome chưa được phép dùng camera và micro. Bấm biểu tượng camera trên thanh địa chỉ để cho phép." : "Không mở được camera hoặc micro: " + e.message }); }
      ls();
    })();
    navigator.mediaDevices.addEventListener("devicechange", ls);
    return () => { alive.current = false; navigator.mediaDevices.removeEventListener("devicechange", ls); if (job.current) job.current.stop(); else Object.values(live.current).forEach(s => s.getTracks().forEach(t => t.stop())); };
  }, []);
  const open = (k, want, set) => useEffect(() => {
    if (!sel.ok) return; let dead = false;
    const old = live.current[k]; if (old) { old.getTracks().forEach(t => t.stop()); delete live.current[k]; } set(null); setBad(b => ({ ...b, [k]: "" }));
    if (k === "mic") nghe.current = { co: false, lan: false, im: 0 };
    if (sel[k] === "off" || !sel[k]) return;   // không bao giờ tự lấy "micro mặc định" của Chrome
    want(sel[k], () => !dead && alive.current).then(s => { if (dead || !alive.current) return s.getTracks().forEach(t => t.stop()); live.current[k] = s; set(s);
      if (k !== "mic") coHinh(s, 5000).then(ok => { if (ok || dead || !alive.current || job.current || live.current[k] !== s) return;
        s.getTracks().forEach(t => t.stop()); delete live.current[k]; set(null);
        if (!thu.current[k]) { thu.current[k] = 1; setLan(x => ({ ...x, [k]: x[k] + 1 })); } else setBad(b => ({ ...b, [k]: KO_HINH })); });
      s.getTracks()[0].onended = () => { if (job.current) { toast("Một thiết bị bị ngắt, máy dừng và giữ phần đã quay", { err: true }); stop(); } else { delete live.current[k]; set(null); setBad(b => ({ ...b, [k]: "Thiết bị bị ngắt, cắm lại là tự lên hình" })); } };
    }, () => !dead && setBad(b => ({ ...b, [k]: k === "mic" ? "Không mở được micro" : "Không mở được camera này, có thể app khác đang dùng" })));
    return () => { dead = true; };
  }, [sel.ok, sel[k], lan[k]]);
  open("a", moHinh, s => setSt(x => ({ ...x, a: s }))); open("b", moHinh, s => setSt(x => ({ ...x, b: s })));
  open("mic", d => navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: d }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } }), setMic);
  const choose = (k, v) => { mem("rr-take-" + k, v); thu.current[k] = 0; setSel(s => ({ ...s, [k]: v })); root.current && root.current.focus(); };   // trả con trỏ về khung để phím cách quay được ngay
  useEffect(() => { if (!on) return; const t0 = Date.now(), t = setInterval(() => setSec((Date.now() - t0) / 1000), 250), bu = e => e.preventDefault(); addEventListener("beforeunload", bu); return () => { clearInterval(t); removeEventListener("beforeunload", bu); }; }, [on]);
  useEffect(() => onBusy(on || saving), [on, saving]);

  // Máy đang mở nhưng không gửi khung hình nào (Osmo hay bị): mở lại 1 lần, vẫn không có thì quay bằng máy còn lại
  const kiem = async k => {
    if (await coHinh(live.current[k])) return true;
    const cu = live.current[k]; cu.getTracks().forEach(t => t.stop());
    try { const s = await moHinh(sel[k]); s.getTracks()[0].onended = cu.getTracks()[0].onended; if (await coHinh(s)) { live.current[k] = s; setSt(x => ({ ...x, [k]: s })); return true; } s.getTracks().forEach(t => t.stop()); } catch { /* máy đã rút */ }
    delete live.current[k]; setSt(x => ({ ...x, [k]: null })); setBad(b => ({ ...b, [k]: KO_HINH })); return false;
  };
  const can = (st.a || st.b) && !saving;
  const tenMic = () => short((((devs || {}).m || []).find(d => d.deviceId === sel.mic) || {}).label || "");
  // Hỏi trước khi quay nếu micro sai hoặc chưa nghe thấy giọng. Trả về true là được quay
  const kiemMic = async () => {
    const kd = ((devs || {}).m || []).find(khongDay), ten = x => x.replace(/[&<>]/g, "");
    if (!live.current.mic) { await ask({ title: "Chưa có micro, chưa quay được", html: `<p>${kd ? "Micro không dây có cắm nhưng chưa mở được. Rút cắm lại đầu thu rồi thử lại." : "Không thấy micro không dây. Cắm đầu thu vào máy, trang tự nhận."}</p>`, yes: "Đã hiểu", no: "Đóng" }); return false; }
    const cur = ((devs || {}).m || []).find(d => d.deviceId === sel.mic);
    if (!khongDay(cur) && !await ask({ title: "Đang không dùng micro không dây", html: `<p>Micro đang chọn: <b>${ten(tenMic())}</b>.${kd ? " Micro không dây đang cắm, chọn lại ở ô Micro." : " Không thấy micro không dây, kiểm đầu thu."}</p>`, yes: "Vẫn quay", no: "Để kiểm lại", danger: true, safe: true })) return false;
    if (!nghe.current.co && !choIm.current) { if (!await ask({ title: "Chưa nghe thấy giọng bạn", html: `<p>Micro <b>${ten(tenMic())}</b> đang im. Nói thử một câu, thấy sóng nhảy rồi hãy quay. Vẫn im thì kiểm nút tắt tiếng và pin của mic cài áo.</p>`, yes: "Vẫn quay, không cần tiếng", no: "Để thử mic", danger: true, safe: true })) return false; choIm.current = true; }
    return true;
  };
  const start = async () => {
    if (!can || job.current || hoi.current) return;
    hoi.current = true; const duoc = await kiemMic(); hoi.current = false; if (root.current) root.current.focus(); if (!duoc || !alive.current || job.current) return;
    const J = job.current = { stop() {} };
    const mo = ["a", "b"].filter(k => live.current[k]), tot = await Promise.all(mo.map(kiem)), cams = mo.filter((_, i) => tot[i]);
    if (!cams.length || !alive.current) { job.current = null; if (alive.current) toast("Chưa máy nào gửi hình, bạn rút cắm lại camera", { err: true }); return; }
    if (cams.length < mo.length) toast("Một máy không gửi hình, đang quay bằng máy còn lại", { err: true });
    const name = k => short(((devs.v.find(d => d.deviceId === sel[k])) || {}).label);
    const r = await post("start", { cid: cidR.current, cams: cams.map(name), doan: doanR.current });
    if (r.error || !alive.current) { job.current = null; if (r.error) toast(r.error, { err: true }); else post("finish", { id: r.id }); return; }
    const mimeType = MIME.find(m => MediaRecorder.isTypeSupported(m)); let fail = "", ended = false;
    const recs = cams.map((k, i) => {
      const rec = new MediaRecorder(new MediaStream([...live.current[k].getVideoTracks(), ...live.current.mic.getAudioTracks()]), { mimeType, videoBitsPerSecond: 9e6, audioBitsPerSecond: 192e3 });
      let at = 0, chain = Promise.resolve(), key = "ab"[i];
      rec.ondataavailable = e => { if (!e.data.size) return; chain = chain.then(async () => {
        for (let t = 0; !fail; t++) { const x = await api(`/api/take_chunk?id=${r.id}&k=${key}&at=${at}`, e.data); if (!x.error) { at += e.data.size; return; }
          if (t >= 8 || /Ổ cứng|đã đóng/.test(x.error)) { fail = x.error; J.stop(); return; } await new Promise(z => setTimeout(z, 1500)); } }); };
      const done = new Promise(z => { rec.onstop = () => z(); }); return { rec, end: () => done.then(() => chain) };
    });
    J.stop = async () => {
      if (ended) return; ended = true; if (alive.current) { setOn(false); setSaving(true); }
      recs.forEach(x => x.rec.state !== "inactive" && x.rec.stop()); await Promise.race([Promise.all(recs.map(x => x.end())), new Promise(z => setTimeout(z, 60000))]);
      const v = await post("finish", { id: r.id }); job.current = null;
      if (!alive.current) { Object.values(live.current).forEach(s => s.getTracks().forEach(t => t.stop())); return; }
      setSaving(false); if (fail) toast("Dừng giữa chừng: " + fail, { err: true }); if (v.error) toast(v.error, { err: true }); else onDone(v);
    };
    nghe.current.lan = false; nghe.current.im = 0; recs.forEach(x => x.rec.start(2000)); setSec(0); setOn(true); if (!alive.current) J.stop();
  };
  const stop = () => job.current && job.current.stop();
  // Quay 6 giây đầu mà không có giọng nào thì tự dừng, khỏi quay cả buổi mới biết mất tiếng
  useEffect(() => { if (!on || choIm.current) return; const t = setInterval(() => { const n = nghe.current; if (n.lan || n.im < 6000) return; clearInterval(t); n.co = false; stop();
    ask({ title: "Đã dừng vì không nghe thấy giọng", html: "<p>6 giây đầu không có tiếng nào vào micro. Kiểm nút tắt tiếng và pin của mic cài áo, nói thử thấy sóng nhảy rồi quay lại đoạn này.</p>", yes: "Đã hiểu", no: "Đóng" }).then(() => root.current && root.current.focus()); }, 250); return () => clearInterval(t); }, [on]);
  const K = useRef(null); K.current = e => {
    // chỉ nhận phím khi con trỏ đang ở khung camera hoặc nút Quay. Ô chữ (đề bài, chat), nút khác, hay chưa chọn gì thì bỏ qua,
    // không thì gõ dấu cách là máy tự quay (anh báo 16/12)
    const f = e.target.closest && e.target.closest("input,textarea,select,button,a,video,[contenteditable]");
    if (e.isComposing || !root.current || !root.current.contains(e.target) || (f && !f.classList.contains("rb"))) return;
    if (e.code === "Space") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) on ? stop() : start(); } else if (e.key === "Escape" && !on && !saving) { e.stopPropagation(); onClose(); }
  };
  useEffect(() => { const f = e => K.current(e); document.addEventListener("keydown", f, true); return () => document.removeEventListener("keydown", f, true); }, []);

  // 27/12/2026 anh: nút Quay nằm tận dưới 2 khung camera. Giờ 1 khung to, máy 2 thu vào góc, thanh Quay dính đáy nên lúc nào cũng thấy
  const hai = !!sel.b && sel.b !== "off", to = hai ? lon : "a", nho = to === "a" ? "b" : "a", may = { a: "Máy 1", b: "Máy 2" };
  const net = k => <span className={"net" + (canh(st[k]) < 1080 ? " thap" : "")}>{canh(st[k])}p</span>;
  const loi = (hai ? ["a", "b"] : ["a"]).filter(k => !on && (bad[k] || (st[k] && canh(st[k]) < 1080)));
  const chon = (k, l) => <label><span>{l}</span><select value={sel[k] || ""} disabled={on || saving} onChange={e => choose(k, e.target.value)}>{k === "b" && <option value="off">Không dùng</option>}
    {((devs || {}).v || []).map(d => <option key={d.deviceId} value={d.deviceId} disabled={d.deviceId === sel[k === "a" ? "b" : "a"]}>{short(d.label)}</option>)}</select></label>;
  const nhac = bad.mic || (sel.ok && !sel.mic ? "Chưa có micro không dây" : quiet && mic ? "Chưa nghe thấy giọng" : "");
  if (bad.all) return <p className="rbad">{bad.all}</p>;
  return <div className="quay">
    <div className={"vf san" + (on ? " rec" : "")}>
      {st[to] ? <><Cam stream={st[to]} />{net(to)}</> : <p>{bad[to] ? may[to] + " chưa lên hình" : "Đang mở camera…"}</p>}
      {hai && <button type="button" className="pip" aria-label={"Xem to " + may[nho]} title={"Bấm để xem to " + may[nho]} onClick={() => { setLon(nho); root.current.focus(); }}>{st[nho] ? <Cam stream={st[nho]} /> : <em>{bad[nho] ? "Lỗi" : "Đang mở…"}</em>}<small>{may[nho]}</small></button>}
    </div>
    {loi.map(k => <p key={k} className="qloi"><span><b>{may[k]}:</b> {bad[k] || `hình chỉ ${canh(st[k])}p. Đóng tab hay app khác đang mở máy này rồi mở lại`}</span><button type="button" onClick={() => { moLai(k); root.current.focus(); }}>Mở lại</button></p>)}
    <div className="qbar">
      <div className={"qmic" + (nhac ? " warn" : "")}><Wave stream={mic} on={on} onQuiet={setQuiet} nghe={nghe} /><small>{nhac || "Micro nghe rõ"}</small></div>
      <button type="button" className={"rb" + (on ? " on" : "")} disabled={!on && !can} onClick={on ? stop : start}><i />{saving ? "Đang lưu…" : on ? "Dừng " + mmss(sec) : "Quay"}</button>
      <small className="qphim"><kbd>Phím cách</kbd>{on ? "để dừng" : "để quay"}</small>
    </div>
    <div className="qmay">{chon("a", "Máy 1")}{chon("b", "Máy 2")}
      <label><span>Micro</span><select value={sel.mic || ""} disabled={on || saving} onChange={e => choose("mic", e.target.value)}><option value="" disabled>Chưa có micro</option>{((devs || {}).m || []).map(d => <option key={d.deviceId} value={d.deviceId}>{short(d.label)}</option>)}</select></label></div>
  </div>;
}

// Xem tại chỗ trong danh sách: 2 máy chạy cùng nhau, tiếng lấy từ máy 1; bấm sóng hoặc câu nói để nhảy tới
function Play({ m }) {
  const [t, setT] = useState(0), A = useRef(null), B = useRef(null);
  const sync = () => { const a = A.current, b = B.current; if (!a || !b) return; if (Math.abs(a.currentTime - b.currentTime) > .15) b.currentTime = a.currentTime; b.playbackRate = a.playbackRate; a.paused ? b.pause() : b.play().catch(() => {}); };
  const go = s => { const a = A.current; if (a) { a.currentTime = s; a.play().catch(() => {}); } };
  const cams = m.cams.filter(c => c.url), dur = m.dur || 0, pk = m.peaks || [], S = m.sents || [];
  return <div className="play">
    {cams.length > 0 && <div className={"cams" + (cams.length > 1 ? " two" : "")}>{cams.map((c, i) => <div key={c.k} className="cam"><div className="vf rv"><video ref={i ? B : A} src={c.url} controls={!i} muted={!!i} playsInline preload="auto"
      {...(i ? {} : { onPlay: sync, onPause: sync, onSeeked: sync, onRateChange: sync, onTimeUpdate: e => { setT(e.target.currentTime); sync(); } })} /></div><small>{c.name}</small></div>)}</div>}
    {pk.length > 0 && <button type="button" className="pk" aria-label="Sóng giọng, bấm để nhảy tới" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); go((e.clientX - r.left) / r.width * dur); }}>
      <svg viewBox={`0 0 ${pk.length} 100`} preserveAspectRatio="none" aria-hidden="true">{pk.map((v, i) => { const h = Math.max(3, Math.pow(v, .6) * 100); return <rect key={i} x={i} y={50 - h / 2} width=".7" height={h} fill={i / pk.length * dur <= t ? "#D4FF4F" : "#555b69"} />; })}</svg></button>}
    <div className="say">{S.map(([a, x], i) => <button key={i} type="button" className={t >= a && t < (S[i + 1] || [1e9])[0] ? "on" : ""} onClick={() => go(a)}><i>{mmss(a)}</i>{x}</button>)}</div>
    <div className="act"><button type="button" className="txt" onClick={() => post("reveal", { id: m.id })}>Mở trong Finder</button></div>
  </div>;
}

// Ngăn bên phải: quay ở trên, video của phiên thành danh sách ngay bên dưới. cam = có bật camera không (mở để xem lại thì không bật)
export default function Panel({ cid, cam, openId, attached, onSent, onCam, onClose, onMade, onAttach, onGone, onBusy }) {
  const [l, setL] = useState(null), [op, setOp] = useState(openId || ""), root = useRef(null), cur = useRef(cid); cur.current = cid;
  const load = async () => { const c = cur.current, r = await api("/api/chat_takes?c=" + c); if (c === cur.current && r.list) setL(r.list); };
  useEffect(() => { load(); }, [cid]);
  useEffect(() => { setOp(openId || ""); if (openId) load(); }, [openId]);
  useEffect(() => { if (!(l || []).some(m => m.status === "dang")) return; const t = setTimeout(load, 1500); return () => clearTimeout(t); }, [l]);
  useEffect(() => { if (op && l && root.current) { const e = root.current.querySelector(`[data-t="${op}"]`); e && e.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }, [op, !l]);
  const del = async m => {
    if (!await ask({ title: `Xoá video ${new Date(m.t * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}${m.dur ? " · " + mmss(m.dur) : ""}?`, html: `<p>Xoá hẳn khỏi máy, không lấy lại được.${m.remo ? " Đoạn đã gửi vào bản dựng Remotion vẫn còn, muốn bỏ thì gỡ ở đó." : ""}</p>`, yes: "Xoá", danger: true })) return;
    const r = await post("del", { id: m.id }); if (r.error) return toast(r.error, { err: true });
    if (op === m.id) setOp(""); onGone(m.id); load(); };
  const star = async m => { const on = !m.star, put = v => setL(x => x.map(y => y.id === m.id ? { ...y, star: v } : y)); put(on); const r = await post("star", { id: m.id, on }); if (r.error) { put(!on); toast(r.error, { err: true }); } };
  const [sending, setSending] = useState(false), ready = (l || []).filter(m => m.star && !m.remo && m.status === "xong"), inR = (l || []).filter(m => m.remo).length;
  const [sheet, setSheet] = useState(false), [look, setLook] = useState(() => saved().look || STYLE.phim), [todo, setTodo] = useState(() => [...new Set([...(saved().todo || ["lap", "chu"]), "bia"])]);
  const B = useBrief(cid, () => ready.map(m => m.id), b => { setLook({ style: b.style, cap: b.phu_de, grade: b.chinh_mau, music: b.nhac, end: b.man_ket, title: b.tieu_de }); setTodo([...new Set([...b.viec, "bia"])]); });
  const toRemo = async () => { setSending(true); localStorage.setItem("rr.cutlook", JSON.stringify({ look: { ...look, title: "" }, todo })); const r = await post2("cut_send", { cid, takes: ready.map(m => m.id), adopt: (l || []).map(m => m.id), look, todo, brief: B.brief }); setSending(false); if (r.error) return toast(r.error, { err: true }); setSheet(false); B.reset(); toast(todo.length || B.brief ? `Đã gửi ${r.sent} bản. Claude đang dựng ở phiên riêng` : `Đã gửi ${r.sent} bản vào Remotion`); if (r.cid !== cid) onSent(r.cid); else load(); };
  const [busy, setBusy] = useState(false), list = (l || []).filter(m => m.status !== "quay"), K = useKichBan(cid);
  return <section className={"rec" + (list.length ? " has" : "") + (cam ? " cam1" : "")} aria-label="Quay mặt và video của phiên" ref={root} tabIndex={-1}>
    <KichBan K={K} takes={l} on={busy} cam={cam} root={root} />
    {cam ? <Rec cid={cid} root={root} doan={K.co ? K.doan : ""} onClose={onClose} onBusy={b => { setBusy(b); onBusy(b); if (b) setOp(""); }} onDone={v => { onMade(v.id); load(); if (K.co) K.sau(); }} />
      : list.length > 0 && <button type="button" className="sec big" onClick={onCam}>Bật camera để quay</button>}
    {!cam && l && !list.length && <Trong k="vid" h="Chưa có video nào" p="Quay mặt ngay tại đây, quay xong máy tự chép lời." nut={[["Bật camera để quay", onCam]]} />}
    <div className="tk">{list.map(m => { const c = m.cams.find(x => x.url), o = op === m.id, at = attached.includes(m.id); return <article key={m.id} data-t={m.id} className={o ? "on" : ""}>
      <div className="row"><button type="button" className="hd" aria-expanded={o} onClick={() => setOp(o ? "" : m.id)}>
        {c ? <video src={c.url + "#t=0.5"} preload="metadata" muted /> : <span className="ph">{m.status === "dang" && <span className="spin" />}</span>}
        <span><b>{new Date(m.t * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}{m.dur ? " · " + mmss(m.dur) : ""}{m.doan && <i className="kbtag">{m.doan}</i>}</b>
          <small>{m.status === "dang" ? m.step + "…" : m.err || ((m.sents || [])[0] || [])[1] || "Không nghe thấy lời nói"}</small>
          {m.remo && <small className="sent">✓ Remotion {new Date(m.remo.t * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} · đoạn {m.remo.n}</small>}</span></button>
        <button type="button" className="star" aria-pressed={!!m.star} aria-label={m.star ? "Bỏ chọn bản này" : "Chọn bản này"} title={m.star ? "Đã chọn, bấm để bỏ" : "Chọn bản này"} onClick={() => star(m)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.2 2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.100-4.500-4.200 6.100-.8z" /></svg></button>
        {m.status !== "loi" && <button type="button" className={"ib" + (at ? " ok" : "")} disabled={at} aria-label="Gắn vào chat" title={at ? "Đã gắn vào tin nhắn" : "Gắn vào chat"} onClick={() => onAttach(m)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={at ? "m5 12.5 4.5 4.5L19 7.5" : "M12 5v14M5 12h14"} /></svg></button>}
        <button type="button" className="ib del" disabled={m.status === "dang"} aria-label="Xoá video" title="Xoá video" onClick={() => del(m)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10.200 10.500v5.500M13.800 10.500v5.500" /></svg></button></div>
      {o && <Play m={m} />}</article>; })}</div>
    {sheet && ready.length > 0 ? <div className="foot sheet">
      <h3>Dựng {ready.length} bản đã chọn</h3>
      <Brief B={B} />
      <b>Máy làm ngay</b><Look v={look} set={x => setLook({ ...look, ...x })} />
      <b>Claude làm tiếp, ở một phiên chat riêng</b><Todo v={todo} set={setTodo} />
      <div className="acts"><button type="button" className="sec" disabled={sending} onClick={() => setSheet(false)}>Thôi</button><button type="button" className="pri" disabled={sending || B.busy} onClick={toRemo}>{sending ? "Đang chép lời và ghép…" : "Gửi và dựng"}</button></div></div>
    : list.length > 0 && <div className={"foot" + (cam ? " nhe" : "")}>{ready.length || !inR ? <span>{ready.length ? "" : "Bấm ☆ để chọn bản cần dựng"}</span> : <span>Các bản đã chọn đều ở Remotion</span>}
      <button type="button" className={cam ? "sec" : "pri"} disabled={!ready.length || sending || busy} onClick={() => setSheet(true)}>{ready.length ? `Gửi ${ready.length} bản vào Remotion` : "Gửi vào Remotion"}</button></div>}
  </section>;
}
