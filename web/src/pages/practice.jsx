// Phòng tập nói · kiểu studio (07/12/2026; 09/12: bàn điều khiển nhiều góc máy ở practice/Studio.jsx, làm lại theo góp ý anh: "chuẩn studio, có sóng giọng, đo tempo + số tiếng real time, có teleprompter").
// Quay: teleprompter sát mép trên (gần webcam) · hình camera + khung mặt/đường 1/3 · cột đo bên phải (tempo trực tiếp, số tiếng,
// im lặng, mức micro) · sóng giọng chạy dưới hình. Tất cả đo ngay trên máy (practice/audio.jsx), không gửi âm thanh đi đâu.
// Xong mỗi lần quay: Whisper chép từng tiếng (giữ ừm/à) → chấm từ đệm, sóng cả lần quay có đánh dấu → "Ra bản sạch" để đem dựng.
// Máy chủ: tools/practice.py · GET /api/practice[?id=] · POST practice_upload?ext=&topic=&syl=&wpm= · practice_update · practice_del · practice_clean · practice_check (ảnh JPEG)
// Phím (chế độ quay): Space quay/dừng · ↑ ↓ teleprompter lùi/tới 1 dòng · R về đầu kịch bản · G soát góc máy · ← → (xem lại) lần trước/sau · N từ đệm kế
import { useEffect, useMemo, useRef, useState } from "react";
import { api, mem, usePoll } from "../lib/api.js";
import { useTitle, useApp } from "../lib/app.jsx";
import { toast, ask } from "../lib/toast.js";
import { parseBacklog, BACKLOG } from "./scripts/Backlog.jsx";
import { fromMd, fromEducate, fromText, spokenOf } from "./practice/outline.js";
import Coherence from "./practice/Coherence.jsx";
import Studio from "./practice/Studio.jsx";
import ScreenRec from "./practice/ScreenRec.jsx";
import { ANGLES } from "./practice/angles.js";
import "./practice.css";

const K = { pure: "Ậm ừ", phrase: "Cụm đệm", starter: "Mở câu cho có", pause: "Im lâu", repeat: "Nói lặp" };
const COL = { pure: "#FF7A70", phrase: "#FFB84D", starter: "#C58BFF", repeat: "#5FB4FF", pause: "#ffffff55" };
const TEMPO = [140, 185];   // tiếng/phút dễ nghe cho video giảng giải tiếng Việt (đo thực tế ~150–180)
const mmss = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;
// 13/12: số phiên bản theo đề (v1 = lần quay sớm nhất) + mã 3 ký tự cuối id để phân biệt các lần cùng phút
const verOf = (takes, t) => { const same = (takes || []).filter(x => (x.topic || "") === (t.topic || "")).sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1)); return same.findIndex(x => x.id === t.id) + 1; };
const code = id => "#" + String(id || "").slice(-3);
const when = t => new Date(t * 1000).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const lv = (fpm, goal = 2) => fpm == null ? "" : fpm <= goal ? "ok" : fpm <= goal * 2.5 ? "mid" : "bad";
const tv = w => !w ? "" : w < TEMPO[0] ? "mid" : w > TEMPO[1] ? "bad" : "ok";
const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
const MAC_DINH = "kenh-cua-toi";

function upload(blob, q, onProg) {   // XHR để có % tải lên (file DJI lớn)
  return new Promise(res => {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/practice_upload?" + new URLSearchParams(q));
    x.upload.onprogress = e => e.lengthComputable && onProg(Math.round(e.loaded / e.total * 100));
    x.onload = () => { try { res(JSON.parse(x.responseText)); } catch { res({ error: "Máy chủ trả lỗi " + x.status }); } };
    x.onerror = () => res({ error: "Mất kết nối khi tải lên" });
    x.send(blob);
  });
}

function Trend({ takes, goal }) {
  const xs = takes.filter(t => t.stats).slice(0, 30).reverse();
  if (xs.length < 2) return <span className="mute sm">Biểu đồ hiện sau 2 lần quay</span>;
  const W = 220, H = 40, mx = Math.max(goal * 3, ...xs.map(t => t.stats.fpm));
  const x = i => 4 + i * (W - 8) / (xs.length - 1), y = v => H - 4 - (v / mx) * (H - 8);
  return <svg className="trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Từ đệm mỗi phút qua các lần quay">
    <line x1="0" x2={W} y1={y(goal)} y2={y(goal)} className="goal" />
    <polyline points={xs.map((t, i) => `${x(i)},${y(t.stats.fpm)}`).join(" ")} />
    {xs.map((t, i) => <circle key={t.id} cx={x(i)} cy={y(t.stats.fpm)} r="2.5" className={lv(t.stats.fpm, goal)}><title>{when(t.t)} · {t.stats.fpm}/phút</title></circle>)}
  </svg>;
}

// Sóng cả lần quay, đánh dấu từ đệm theo màu, vạch chạy theo video, bấm để tua
function TakeWave({ peaks, marks, dur, cur, onSeek, cuts }) {
  const cv = useRef(null);
  useEffect(() => {
    const c = cv.current; if (!c || !peaks || !peaks.length) return;
    const W = c.width = c.clientWidth * devicePixelRatio, H = c.height = c.clientHeight * devicePixelRatio;
    const x = c.getContext("2d"), bw = W / peaks.length, mid = H / 2;
    (marks || []).forEach(m => { x.fillStyle = COL[m.k] + (m.k === "pause" ? "" : "40"); const a = m.a / dur * W, b = Math.max(2, (m.b - m.a) / dur * W); x.fillRect(a, 0, b, H); });
    peaks.forEach((p, i) => { const h = Math.max(1, p * H * 0.9); x.fillStyle = "#cfd3dc"; x.fillRect(i * bw, mid - h / 2, Math.max(1, bw - 0.3), h); });
    (marks || []).filter(m => m.k !== "pause").forEach(m => { x.fillStyle = COL[m.k]; x.fillRect(m.a / dur * W, 0, 3, H * 0.14); });
  }, [peaks, marks, dur]);
  return <div className="tw" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onSeek((e.clientX - r.left) / r.width * dur); }}>
    {cuts && cuts.length > 0 && <div className="angs" aria-label="Góc máy theo thời gian">{cuts.map((c, i) => {
      const b = (cuts[i + 1] || { t: dur }).t, A = ANGLES[c.a] || ANGLES.B;
      return <i key={i} style={{ left: `${c.t / dur * 100}%`, width: `${Math.max(0, b - c.t) / dur * 100}%`, background: A.c }} title={`${mmss(c.t)} · ô ${c.s} · ${c.a} ${A.name} · ${(b - c.t).toFixed(1)}s`} />;
    })}</div>}
    <canvas ref={cv} /><i className="ph" style={{ left: `${(cur / Math.max(1, dur)) * 100}%` }} />
  </div>;
}

// Thống kê góc máy của 1 lần quay nhiều góc: % thời lượng mỗi góc, độ dài cảnh trung bình, file ghi riêng từng máy
function Angles({ m }) {
  const cuts = m.cuts, dur = m.dur || 1, by = {};
  cuts.forEach((c, i) => { const d = (cuts[i + 1] || { t: dur }).t - c.t; by[c.a] = (by[c.a] || 0) + Math.max(0, d); });
  const avg = dur / cuts.length;
  return <div className="angstat">
    <span className={"k " + (avg >= 4 && avg <= 8 ? "ok" : "mid")}><b>{avg.toFixed(1)}s</b> cảnh trung bình <small>(dễ xem 4–8s)</small></span>
    <span className="k"><b>{cuts.length - 1}</b> lần đổi góc</span>
    {Object.entries(by).sort((a, b) => b[1] - a[1]).map(([a, d]) => <span key={a} className="ab"><i style={{ background: (ANGLES[a] || ANGLES.B).c }} />{a} {(ANGLES[a] || {}).name} {Math.round(d / dur * 100)}%</span>)}
    {(m.iso || []).length > 0 && <span className="isos">Ghi riêng: {m.iso.map(x => <a key={x.name} href={x.url} target="_blank" rel="noreferrer">ô {x.s} · {x.a} ↗</a>)}</span>}
  </div>;
}

function Review({ id, goal, takes, onChanged, onDeleted }) {
  const [m, setM] = useState(null), [busy, setBusy] = useState(""), [cur, setCur] = useState(0), [clean, setClean] = useState(false);
  const v = useRef(null);
  const load = () => api(`/api/practice?id=${id}`).then(r => !r.error && setM(r));
  useEffect(() => { setM(null); setClean(false); load(); }, [id]);   // eslint-disable-line
  const so = (m && m.screen_out) || null;
  usePoll(load, 2500, !!m && (m.status === "cho" || m.status === "dang" || (so && (so.status === "cho" || so.status === "dang"))));
  useEffect(() => {
    if (!m || m.status !== "xong") return;
    onChanged();
    // tự chỉnh hệ số đếm tiếng trực tiếp theo số Whisper đếm thật (lần quay bằng webcam)
    if (m.live && m.live.syl > 30 && m.stats && m.stats.words > 30 && !mem("prac-cal-" + m.id)) {
      const r = m.stats.words / m.live.syl, old = +(mem("prac-cal") || 1);
      mem("prac-cal", String(Math.round((old * 0.6 + r * 0.4) * 1000) / 1000)); mem("prac-cal-" + m.id, "1");
    }
  }, [m && m.status]);   // eslint-disable-line
  const marks = (m && m.marks) || [];
  const fills = marks.filter(x => x.k !== "pause");
  const byWord = useMemo(() => { const o = {}; marks.forEach(x => { if (x.k === "pause") return; for (let i = x.i; i <= x.j; i++) o[i] = x.k; }); return o; }, [m]);   // eslint-disable-line
  const pauseAt = useMemo(() => { const o = {}; marks.forEach(x => { if (x.k === "pause") o[x.i] = x; }); return o; }, [m]);   // eslint-disable-line
  const seek = t => { const el = v.current; if (!el) return; el.currentTime = Math.max(0, t - 0.6); el.play(); };
  const next = () => { const t = v.current ? v.current.currentTime : 0; const f = fills.find(x => x.a > t + 0.7) || fills[0]; if (f) seek(f.a); };
  useEffect(() => {
    const h = e => { if (typing(e) || e.metaKey || e.ctrlKey) return; if (e.key.toLowerCase() === "n") { e.preventDefault(); next(); } };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  });
  if (!m) return <p className="emp">Đang tải…</p>;
  const s = m.stats;
  const toClean = async () => {
    setBusy("clean"); toast("Đang cắt từ đệm, ra bản sạch…");
    const r = await api("/api/practice_clean", { id }); setBusy("");
    if (r.error) return toast("Không cắt được: " + r.error, { err: 1 });
    setM(r); setClean(true); onChanged();
    toast(`Xong bản sạch: bỏ ${r.clean.cut}s, còn ${mmss(r.clean.dur)}. Đã chép ra thư mục thành phẩm/Phòng tập nói.`);
  };
  const del = async () => {
    if (!await ask({ title: "Xoá lần quay này?", html: "File chuyển vào Thùng rác, lấy lại được.", yes: "Xoá", danger: true })) return;
    const r = await api("/api/practice_del", { id }); if (r.error) return toast(r.error, { err: 1 }); onDeleted();
  };
  const copyTopic = async () => { try { await navigator.clipboard.writeText(m.topic || ""); toast("Đã chép đề"); } catch { toast("Không chép được", { err: 1 }); } };
  const toggleChon = async () => { const r = await api("/api/practice_update", { id, chon: !m.chon }); if (r.error) return toast(r.error, { err: 1 }); setM(r); onChanged(); toast(r.chon ? `Đã chọn v${verOf(takes, r)} ${code(id)}` : "Bỏ chọn"); };
  const setTopic = async () => { const t = prompt("Đề của lần quay này:", m.topic || ""); if (t == null) return; const r = await api("/api/practice_update", { id, topic: t }); if (!r.error) { setM(r); onChanged(); } };
  const rebuild = async () => { const r = await api("/api/practice_update", { id, screen_build: true }); if (r.error) return toast(r.error, { err: 1 }); setM(r); toast("Đang ghép lại bản màn hình…"); };
  const scrBox = m.screen_url && <div className="scr-out">
    <b>🖥 Quay màn hình · {so ? (so.status === "xong" ? `xong ${mmss(so.dur)}` : so.status === "loi" ? "lỗi" : so.step || "đang chờ…") : "chưa ghép"}</b>
    {so && so.status === "loi" && <p className="mute sm">{so.err}</p>}
    {so && so.status === "xong" && <><div className="vids"><video src={so.u169} controls playsInline style={{ width: 420 }} /><video src={so.u916} controls playsInline style={{ width: 150 }} /></div>
      <p className="mute sm">Đã chép ra thư mục thành phẩm/Phòng tập nói: bản 16:9, bản 9:16 và file chương{so.clean ? ", đã cắt từ đệm" : ""}.</p>
      {(so.chapters || []).length > 1 && <pre className="mute sm">{so.chapters.join("\n")}</pre>}</>}
    {(!so || so.status === "xong" || so.status === "loi") && <button className="btn ghost sm" onClick={rebuild}>{so ? "Ghép lại" : "Ghép 16:9 + 9:16"}</button>}
  </div>;
  return <div className="rv">
    {scrBox}
    <div className="rv-top">
      <div className="rv-v">
        <video ref={v} key={clean ? "c" : "o"} src={clean && m.clean_url ? m.clean_url : m.url} controls playsInline onTimeUpdate={e => setCur(e.currentTarget.currentTime)} />
        {m.clean_url && <div className="seg sm" role="group" aria-label="Bản xem">
          <button type="button" className={!clean ? "on" : ""} onClick={() => setClean(false)}>Bản gốc {mmss(m.dur)}</button>
          <button type="button" className={clean ? "on" : ""} onClick={() => setClean(true)}>Bản sạch {mmss(m.clean.dur)}</button></div>}
      </div>
      <div className="rv-b">
        <div className="rv-h"><h2>{m.topic || <span className="mute">Chưa đặt đề</span>}</h2><button type="button" className="lk" onClick={copyTopic}>Chép đề</button><button type="button" className="lk" onClick={setTopic}>Sửa đề</button></div>
        <p className="mute sm"><b>v{verOf(takes, m)}</b> {code(m.id)} · {when(m.t)} · {mmss(m.dur)}
          <button type="button" className={"chon" + (m.chon ? " on" : "")} aria-pressed={!!m.chon} onClick={toggleChon}>{m.chon ? "★ Đã chọn" : "☆ Chọn bản này"}</button></p>
        {(m.status === "cho" || m.status === "dang") && <p className="wait"><span className="spin" />{m.step || "Chờ lượt chép lời…"}</p>}
        {m.status === "loi" && <p className="err">Lỗi: {m.err} <button type="button" onClick={async () => { const r = await api("/api/practice_update", { id, retry: 1 }); !r.error && setM(r); }}>Chạy lại</button></p>}
        {s && <>
          <div className="kpi">
            <div className={"k main " + lv(s.fpm, goal)}><b>{s.fpm}</b><span>từ đệm / phút</span><small>mục tiêu ≤ {goal} · tổng {s.fill}</small></div>
            <div className={"k " + tv(s.wpm)}><b>{s.wpm}</b><span>tiếng / phút</span><small>{m.live && m.live.wpm ? `đo trực tiếp ${m.live.wpm}` : "dễ nghe " + TEMPO.join("–")}</small></div>
            <div className={"k " + (s.pauses > s.dur / 20 ? "mid" : "")}><b>{s.pauses}</b><span>chỗ im &gt; 1s</span><small>lâu nhất {s.longest}s</small></div>
            <div className={"k " + (s.repeats ? "mid" : "")}><b>{s.repeats}</b><span>chỗ nói lặp</span><small>{s.words} tiếng</small></div>
          </div>
          {s.top && s.top.length > 0 && <p className="top"><span className="mute">Hay đệm nhất:</span> {s.top.map(([w, n]) => <span key={w} className="chip">“{w}” × {n}</span>)}</p>}
          <div className="act">
            <button type="button" onClick={next} disabled={!fills.length}>▶ Từ đệm kế tiếp <kbd>N</kbd></button>
            <button type="button" className="pri" onClick={toClean} disabled={!!busy}>{busy === "clean" ? "Đang cắt…" : m.clean ? "↻ Cắt lại bản sạch" : "✂ Ra bản sạch"}</button>
            <span className="sp" /><button type="button" className="del" onClick={del}>Xoá</button>
          </div>
          {m.clean && <p className="okline">✓ Bản sạch ở <code>{m.clean.file.split("/").slice(-2).join("/")}</code> · bỏ {m.clean.cut}s. Bảo Claude “dựng bản tập nói này”.</p>}
        </>}
      </div>
    </div>
    {m.peaks && <TakeWave peaks={m.peaks} marks={marks} dur={m.dur} cur={cur} onSeek={seek} cuts={m.cuts} />}
    {m.status === "xong" && <Coherence m={m} dur={m.dur} onSeek={seek} onUpdate={setM} />}
    {m.cuts && m.cuts.length > 0 && <Angles m={m} />}
    {s && <>
      <p className="lg mute">{Object.entries(K).map(([k, l]) => <span key={k}><i style={{ background: COL[k] }} />{l}</span>)}</p>
      <div className="tx" aria-label="Lời chép, bấm chữ để nghe lại">
        {(m.words || []).map((w, i) => <span key={i}>{pauseAt[i] && <button type="button" className="pz" onClick={() => seek(pauseAt[i].a)} title={`Im ${pauseAt[i].txt}`}>⏸ {pauseAt[i].txt}</button>}
          <button type="button" className={"w" + (byWord[i] ? " f " + byWord[i] : "") + (cur >= w.s && cur < w.e + 0.05 ? " now" : "")} onClick={() => seek(w.s)} title={byWord[i] ? K[byWord[i]] : undefined}>{w.w}</button>{" "}</span>)}
      </div>
    </>}
  </div>;
}

export default function Practice() {
  useTitle("Phòng tập nói");
  const [L, setL] = useState(null), [sel, setSel] = useState(() => mem("prac-sel") || "");
  const [mode, setMode] = useState("rec");
  const [listOpen, setListOpen] = useState(() => mem("prac-list") === "1");   // Phòng quay: ẩn danh sách để cột chữ nằm giữa màn hình
  const toggleList = () => { setListOpen(!listOpen); mem("prac-list", listOpen ? "0" : "1"); };
  const [topic, setTopicS] = useState(() => mem("prac-topic") || ""), [script, setScriptS] = useState(() => mem("prac-script") || "");
  const [ideas, setIdeas] = useState([]), [drag, setDrag] = useState(false), [up, setUp] = useState(null);
  // Dàn ý theo cụm thông tin (09/12): nạp từ file kịch bản quay (talking-head/*.md) hoặc Bài giảng 3 phút (educate:<id>)
  const [outline, setOutlineS] = useState(() => { try { return JSON.parse(mem("prac-outline") || "null"); } catch { return null; } });
  const [alt, setAltS] = useState(() => +(mem("prac-alt") || 0));
  const setOutline = o => { setOutlineS(o); mem("prac-outline", o ? JSON.stringify(o) : ""); };
  const setAlt = a => { setAltS(a); mem("prac-alt", String(a)); if (outline) setScriptS(spokenOf(outline, a)), mem("prac-script", spokenOf(outline, a)); };
  const setScript = t => {   // sửa tay: dàn ý dựng lại từ chữ (để trống 1 dòng giữa các cụm)
    setScriptS(t); mem("prac-script", t);
    if (!outline || outline.src === "text") setOutline(t.trim() ? fromText(t) : null);
  };
  const setTopic = async (t, file) => {
    setTopicS(t); mem("prac-topic", t);
    if (file !== undefined) mem("prac-file", file || "");
    let o = null;
    const th = /^(?:([\w-]+):)?(talking-head\/.+)$/.exec(file || "");   // 09/12: "<dự án>:talking-head/x.md"
    const edu = /^(?:([\w-]+):)?educate:(.+)$/.exec(file || "");
    if (th) {
      const r = await api(`/api/project_file?p=${th[1] || MAC_DINH}&f=${encodeURIComponent(th[2])}`);
      if (!r.error && r.text) o = fromMd(r.text);
    } else if (edu) {
      const r = await api(`/api/educate?p=${edu[1] || MAC_DINH}`);
      const it = !r.error && (r.items || []).find(x => String(x.id) === edu[2]);
      if (it) o = fromEducate(it);
    }
    if (o && o.sections.length) {
      setOutline(o); setAltS(0); mem("prac-alt", "0");
      const sp = spokenOf(o, 0); setScriptS(sp); mem("prac-script", sp);
      toast(`Đã nạp ${o.sections.length} cụm vào teleprompter`);
    }
  };
  // 14/12: dàn ý lưu trong máy có thể là bản cũ (chưa tách A1/A2/A3) → mở trang là đọc lại file kịch bản, giữ bản mở đang chọn
  useEffect(() => {
    const file = mem("prac-file") || "", th = /^(?:([\w-]+):)?(talking-head\/.+)$/.exec(file);
    if (!th) return;
    api(`/api/project_file?p=${th[1] || MAC_DINH}&f=${encodeURIComponent(th[2])}`).then(r => {
      if (r.error || !r.text) return;
      const o = fromMd(r.text); if (!o.sections.length) return;
      const mo = o.sections.find(x => x.alts), a = mo ? Math.min(+(mem("prac-alt") || 0), mo.alts.length - 1) : 0;
      setOutline(o); setAltS(a); mem("prac-alt", String(a));
      const sp = spokenOf(o, a); setScriptS(sp); mem("prac-script", sp);
    });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const load = () => api("/api/practice").then(r => !r.error && setL(r));
  useEffect(() => { load(); }, []);
  // Trang khác gọi sang: "prac-go" = nạp bài rồi mở màn quay, "prac-open" = mở 1 lần quay
  useEffect(() => {
    const g = mem("prac-go"), o = mem("prac-open");
    if (g) { mem("prac-go", ""); try { const x = JSON.parse(g); setTopic(x.t, x.f); setMode("rec"); } catch {} }
    if (o) { mem("prac-open", ""); pick(o); }
  }, []);   // eslint-disable-line
  usePoll(load, 4000, !!L && L.takes.some(t => t.status === "cho" || t.status === "dang"));
  // Bài để quay = Backlog kịch bản của MỌI dự án có talking-head/backlog.md, nhóm theo dự án
  const { projects } = useApp();
  useEffect(() => {
    const ps = (projects || []).map(p => ({ id: p.id, name: p.name }));
    if (!ps.length) return;
    Promise.all(ps.map(p => api(`/api/project_file?p=${p.id}&f=${encodeURIComponent(BACKLOG)}`).then(r => r.error || !r.text ? [] :
      parseBacklog(r.text).rows.filter(x => /^\d+$/.test(x.thu)).sort((a, b) => +a.thu - +b.thu).slice(0, 15)
        .map(x => ({ t: x.t, f: /^(talking-head\/|educate:)/.test(x.f) ? `${p.id}:${x.f}` : x.f, thu: x.thu, st: x.tt || "", p: p.name }))))).then(a => setIdeas(a.flat()));
  }, [projects]);
  const pick = id => { setSel(id); mem("prac-sel", id); setMode("rv"); };
  const done = r => { toast("Đã lưu. Máy đang chép lời và chấm."); load(); pick(r.id); };
  const takes = (L && L.takes) || [], goal = (L && L.goal) || 2;
  useEffect(() => {
    const h = e => { if (typing(e) || e.metaKey || e.ctrlKey || mode !== "rv" || !takes.length) return;
      const i = takes.findIndex(t => t.id === sel); if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const j = Math.max(0, Math.min(takes.length - 1, i + (e.key === "ArrowLeft" ? 1 : -1))); pick(takes[j].id); } };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  });
  const drop = async e => {
    e.preventDefault(); setDrag(false);
    const f = [...(e.dataTransfer.files || [])].find(x => /\.(mp4|mov|m4v|webm|mkv)$/i.test(x.name));
    if (!f) return toast("Thả file video (mp4, mov…) vào đây", { err: 1 });
    setUp(0);
    const r = await upload(f, { ext: f.name.split(".").pop().toLowerCase(), topic: topic || f.name.replace(/\.[^.]+$/, "") }, setUp);
    setUp(null);
    if (r.error) return toast("Không tải lên được: " + r.error, { err: 1 });
    done(r);
  };
  const today = takes.filter(t => t.stats && new Date(t.t * 1000).toDateString() === new Date().toDateString());
  const best = today.length ? Math.min(...today.map(t => t.stats.fpm)) : null;

  return <div className={"pg-practice" + (drag ? " drag" : "") + (mode === "rec" && !listOpen ? " nolist" : "")} onDragOver={e => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDrag(true); } }} onDragLeave={e => e.currentTarget === e.target && setDrag(false)} onDrop={drop}>
    <aside className="list">
      <div className="lh"><h1>Phòng tập nói</h1></div>
      <div className="sum">
        <div><b>{today.length}</b><span>lần hôm nay</span></div>
        <div className={lv(best, goal)}><b>{best ?? "–"}</b><span>đệm/ph tốt nhất</span></div>
      </div>
      <Trend takes={takes} goal={goal} />
      <button type="button" className={"new" + (mode === "rec" ? " on" : "")} onClick={() => setMode("rec")}>● Phòng quay</button>
      <button type="button" className={"new scr" + (mode === "scr" ? " on" : "")} onClick={() => setMode("scr")}>🖥 Quay màn hình</button>
      {up != null && <div className="it up">Đang tải file lên… {up}%</div>}
      <div className="takes">
        {!L ? <p className="emp">Đang tải…</p> : !takes.length ? <p className="emp sm">Chưa có lần quay nào.</p>
          : takes.map(t => <button type="button" key={t.id} className={"it" + (mode === "rv" && sel === t.id ? " on" : "")} onClick={() => pick(t.id)}>
            <span className="t">{t.chon ? "★ " : ""}{t.topic || "Chưa đặt đề"}</span>
            <span className="m"><b>v{verOf(takes, t)}</b> {code(t.id)} · {when(t.t)} · {mmss(t.dur)}{t.clean ? " · ✂" : ""}</span>
            {t.stats ? <span className={"b " + lv(t.stats.fpm, goal)}>{t.stats.fpm}</span> : <span className="b">{t.status === "loi" ? "lỗi" : "…"}</span>}
          </button>)}
      </div>
      <p className="mute sm drop">Kéo thả file DJI vào trang để chấm.</p>
    </aside>
    <main className="stage">
      {mode === "scr" ? <ScreenRec topic={topic} setTopic={setTopic} ideas={ideas} outline={outline} alt={alt} onDone={done} onBack={() => setMode("rec")} />
        : mode === "rec" ? <Studio topic={topic} setTopic={setTopic} ideas={ideas} script={script} setScript={setScript} onDone={done} outline={outline} alt={alt} setAlt={setAlt} onList={toggleList} listOpen={listOpen} onScreen={() => setMode("scr")} />
        : sel ? <Review id={sel} goal={goal} takes={takes} onChanged={load} onDeleted={() => { setSel(""); setMode("rec"); load(); }} /> : <p className="emp">Chọn một lần quay bên trái.</p>}
    </main>
    {drag && <div className="dropov">Thả file video vào để chấm</div>}
  </div>;
}
