// Bàn cắt clip karaoke 9:16.
// 05/12/2026 làm lại kiểu studio dựng phim: TRÁI danh sách MV (mới → cũ, nhóm theo ngày thêm, nhãn Mới / Đang dở / Xong),
// GIỮA video + thanh thời gian (kéo 2 mép clip, tự hít vào đầu/cuối câu) + lời cả bài, PHẢI bảng clip + xem lại clip đã xuất + cài đặt MV.
// Bản cũ (lướt từng MV): LyricDesk.prev-ux.jsx.bak.
// 1 MV cắt được NHIỀU clip (id clip = <id YouTube>-2, -3…). Clip xuất xong tự vào Video ngắn · Chờ duyệt.
// Máy chủ: /api/lyricclips (có added / done_at), /api/lyricclip_save|run|del, /api/lyricsong_run (tools/lyricclip.py).
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { api, mem, usePoll } from "../../lib/api.js";
import { ask, toast } from "../../lib/toast.js";
import "./LyricDesk.css";
import { RightsBadge, RightsBox, risky, STATUS } from "./Rights.jsx";

const fmt = s => s == null || s === "" ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const fmt1 = s => s == null ? "" : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
// "1:05" | "65" | "1:05.5" → giây; trống → null
const parse = x => { x = String(x || "").trim(); if (!x) return null; const p = x.split(":").map(Number); if (p.some(isNaN)) return NaN; return p.reduce((a, b) => a * 60 + b, 0); };
const ytOf = c => c.vid || c.id.slice(0, 11);
const isBusy = c => c.state === "queued" || c.state === "running";
const TARGET = 25, MAXLEN = 30;   // clip lý tưởng 25 giây, quá 30 giây hiện cam (số liệu FB 23/11/2026: reel 15–30 giây thắng xa)
const r1 = x => Math.round(x * 10) / 10;
const thumbOf = (v, yt) => v && v.thumb ? (/^(https?:|\/)/.test(v.thumb) ? v.thumb : "/" + v.thumb) : `https://i.ytimg.com/vi/${yt}/mqdefault.jpg`;
// Cửa sổ clip bắt đầu từ câu i: Đầu = trước câu 0,3s; Kết = cuối câu sao cho dài gần 25s nhất mà không quá 30s (không cắt giữa câu).
function win(lines, i, dur) {
  const a = Math.max(0, lines[i].s - 0.3); let best = null;
  for (let j = i; j < lines.length; j++) { const L = lines[j].e + 0.6 - a; if (L > MAXLEN) break; if (!best || Math.abs(L - TARGET) < Math.abs(best - TARGET)) best = L; }
  const b = Math.min(dur || 1e9, a + (best ?? TARGET));
  return { start: r1(a), end: r1(b) };
}
// câu đầu tiên của điệp khúc (lặp ≥ 2 lần, sau 10 giây đầu); không có thì câu đầu tiên có lời
const firstChorus = lines => { const k = lines.findIndex(l => l.rep >= 2 && l.s > 10); return k >= 0 ? k : 0; };
// hít mép clip vào đầu câu (Đầu) / cuối câu (Kết) khi kéo gần (< 0,6s); giữ Alt để kéo tự do
const snap = (x, lines, edge, free) => {
  if (free || !lines.length) return r1(x);
  let best = x, d = 0.6;
  for (const l of lines) { const p = edge === "a" ? l.s - 0.3 : l.e + 0.6; if (Math.abs(p - x) < d) { d = Math.abs(p - x); best = p; } }
  return r1(Math.max(0, best));
};

// Trạng thái clip đã xuất, đọc từ Video ngắn (máy chủ trả c.rev): xuất xong → chờ duyệt → duyệt → chờ đăng → đánh dấu đã đăng
const REV = { used: { t: "✓ đã đăng", c: "used", d: "Đã đánh dấu đăng ở Video ngắn" }, approved: { t: "chờ đăng", c: "ok", d: "Đã duyệt, đang ở Video ngắn · Chờ đăng" },
  review: { t: "chờ duyệt", c: "rev", d: "Đã xuất, đang ở Video ngắn · Chờ duyệt" }, "": { t: "đã xuất", c: "ok", d: "Đã xuất MP4" } };
// Trạng thái 1 MV: new = chưa xuất clip nào · part = có clip đã xuất, còn clip chờ · done = mọi clip đã xuất
function mvState(g) {
  const busy = g.clips.some(isBusy), n = g.clips.length, ok = g.clips.filter(c => c.mp4).length, err = g.clips.some(c => !isBusy(c) && c.state === "error");
  const used = g.clips.filter(c => c.mp4 && c.rev === "used").length;
  return { busy, n, ok, used, todo: g.clips.filter(c => !isBusy(c) && !c.mp4).length, err, k: ok === 0 ? "new" : ok === n ? "done" : "part" };
}
const dayKey = t => { if (!t) return "Không rõ ngày"; const d = new Date(t * 1000), n = new Date(); const z = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((z(n) - z(d)) / 864e5); return diff === 0 ? "Hôm nay" : diff === 1 ? "Hôm qua" : diff < 7 ? `${diff} ngày trước` : d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }); };

// Trình phát: video đã tải thì phát file trên máy, chưa thì nhúng YouTube (hỏi giờ đang phát + tua qua postMessage).
const Player = forwardRef(function Player({ v, yt, title, onTime }, ref) {
  const fr = useRef(null), vd = useRef(null), now = useRef(0), cb = useRef(onTime), paused = useRef(true); cb.current = onTime;
  const file = v && v.file;
  const yc = (func, args = []) => fr.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  useImperativeHandle(ref, () => ({
    time: () => (file && vd.current ? vd.current.currentTime : now.current),
    seek: (t, play = true) => {
      t = Math.max(0, t);
      if (file && vd.current) { vd.current.currentTime = t; if (play) vd.current.play().catch(() => {}); return; }
      now.current = t; yc("seekTo", [t, true]); if (play) yc("playVideo");
    },
    toggle: () => { if (file && vd.current) { vd.current.paused ? vd.current.play().catch(() => {}) : vd.current.pause(); return; } yc(paused.current ? "playVideo" : "pauseVideo"); },
    pause: () => { if (vd.current) vd.current.pause(); else yc("pauseVideo"); },
    playing: () => (file && vd.current ? !vd.current.paused : !paused.current),
  }), [file]);
  useEffect(() => {
    if (file) return;
    const on = e => { if (!String(e.origin).includes("youtube") || e.source !== fr.current?.contentWindow) return;
      try { const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data, I = d && d.info; if (!I) return;
        if (I.playerState != null) paused.current = I.playerState !== 1;
        if (I.currentTime != null) { now.current = I.currentTime; cb.current && cb.current(I.currentTime, I.duration || null); } } catch {} };
    addEventListener("message", on);
    const t = setInterval(() => { try { fr.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: yt }), "*"); } catch {} }, 250);
    return () => { removeEventListener("message", on); clearInterval(t); };
  }, [yt, file]);
  if (file) return <video ref={vd} src={"/" + file.replace(/^\//, "")} preload="auto" onClick={e => (e.target.paused ? e.target.play() : e.target.pause())}
    onTimeUpdate={e => cb.current && cb.current(e.target.currentTime, e.target.duration || null)} onLoadedMetadata={e => cb.current && cb.current(0, e.target.duration || null)} />;
  return <iframe ref={fr} title={title} src={`https://www.youtube.com/embed/${yt}?enablejsapi=1&rel=0&modestbranding=1&origin=${encodeURIComponent(location.origin)}`} allow="autoplay; encrypted-media" allowFullScreen />;
});

// Thanh thời gian: làn lời (vàng = điệp khúc), các clip (tím = chờ, xanh = đã xuất), clip đang chọn có 2 tay nắm kéo được, kim đang phát.
// Bấm chỗ trống để tua. Kéo mép: hít vào đầu / cuối câu; giữ Alt để kéo tự do.
function Timeline({ dur, t, clips, sel, lines, onSeek, onPick, onEdge }) {
  const bar = useRef(null), [drag, setDrag] = useState(null), [hov, setHov] = useState(null);
  if (!dur) return <div className="ds-tl empty"><span className="lf-spin" /> Đang lấy độ dài MV…</div>;
  const pc = x => `${Math.max(0, Math.min(100, (x / dur) * 100))}%`;
  const at = e => { const r = bar.current.getBoundingClientRect(); return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur)); };
  const down = (e, c, edge) => { e.stopPropagation(); e.preventDefault(); onPick(c.id); bar.current.setPointerCapture(e.pointerId);
    setDrag({ id: c.id, edge, a: c.start || 0, b: c.end ?? dur }); };
  const move = e => { const x = at(e); setHov(x);
    if (!drag) return; const s = snap(x, lines, drag.edge, e.altKey);
    setDrag(d => d.edge === "a" ? { ...d, a: Math.min(s, d.b - 1) } : { ...d, b: Math.max(s, d.a + 1) }); };
  const up = () => { if (!drag) return; const c = clips.find(x => x.id === drag.id);
    if (c && (drag.a !== (c.start || 0) || drag.b !== (c.end ?? dur))) onEdge(drag.id, { start: drag.a, end: drag.b }, drag.edge);
    setDrag(null); };
  const ticks = []; const step = dur > 300 ? 60 : 30; for (let s = step; s < dur; s += step) ticks.push(s);
  return (
    <div className={"ds-tl" + (drag ? " drag" : "")} ref={bar} onPointerMove={move} onPointerUp={up} onPointerLeave={() => !drag && setHov(null)} onClick={e => !drag && onSeek(at(e))}>
      <div className="ds-ruler">{ticks.map(s => <span key={s} style={{ left: pc(s) }}>{fmt(s)}</span>)}</div>
      <div className="ds-lane">{lines.map((l, k) => <div key={k} className={"ds-lw" + (l.rep >= 2 ? " rep" : "")} style={{ left: pc(l.s), width: pc(l.e - l.s) }} />)}</div>
      {clips.map((c, k) => { const D = drag && drag.id === c.id ? drag : null, a = D ? D.a : c.start || 0, b = D ? D.b : c.end ?? dur, on = c.id === sel;
        return <div key={c.id} className={"ds-r" + (on ? " sel" : "") + (c.mp4 ? " done" : "") + (isBusy(c) ? " busy" : "") + (b - a > MAXLEN ? " long" : "")} style={{ left: pc(a), width: pc(b - a) }}
          title={`Clip ${k + 1}: ${fmt1(a)} → ${fmt1(b)} (${(b - a).toFixed(1)}s)`} onClick={e => { e.stopPropagation(); onPick(c.id); onSeek(a); }}>
          <span>{k + 1}</span>
          {on && !isBusy(c) && <><i className="ds-hd a" onPointerDown={e => down(e, c, "a")} /><i className="ds-hd b" onPointerDown={e => down(e, c, "b")} /></>}
          {D && <em>{(b - a).toFixed(1)}s</em>}
        </div>; })}
      <div className="ds-ph" style={{ left: pc(t) }} />
      {hov != null && !drag && <div className="ds-hv" style={{ left: pc(hov) }}><b>{fmt(hov)}</b></div>}
    </div>
  );
}

// Lời cả bài: ô vàng = điệp khúc. Bấm 1 câu = clip ~25 giây bắt đầu từ câu đó; Shift+bấm = đặt Kết ở cuối câu.
function Lyrics({ song, t, clip, onPick, onRetry }) {
  const box = useRef(null), lines = (song && song.lines) || [];
  const now = lines.findIndex(l => t >= l.s - 0.2 && t <= l.e + 0.4);
  useEffect(() => {   // giữ câu đang hát trong tầm nhìn (chỉ cuộn khung lời)
    const c = box.current, el = c && c.querySelector(".ll.now"); if (!el) return;
    if (el.offsetTop < c.scrollTop || el.offsetTop + el.offsetHeight > c.scrollTop + c.clientHeight) c.scrollTop = el.offsetTop - c.clientHeight / 3;
  }, [now]);
  if (!song || !song.state) return <div className="ds-lys mu">Chưa nghe lời bài này <button className="lf-lk" onClick={onRetry}>🎧 Nghe lời cả bài</button></div>;
  if (song.state === "error") return <div className="ds-lys lf-err" title={song.error}>Nghe lời lỗi: {song.error} <button className="lf-lk" onClick={onRetry}>↻ Thử lại</button></div>;
  if (song.state !== "done") return <div className="ds-lys mu"><span className="lf-spin" />{song.step || "Chờ lượt…"} · nghe xong hiện lời + điệp khúc</div>;
  if (!lines.length) return <div className="ds-lys mu">Không nghe ra lời trong MV này.</div>;
  const a = clip ? clip.start || 0 : -1, b = clip ? clip.end ?? 1e9 : -1;
  const src = song.ref && song.ref.url ? <div className="ds-ref">✓ Lời chuẩn: <a href={song.ref.url.startsWith("http") ? song.ref.url : undefined} target="_blank" rel="noopener">{song.ref.name || song.ref.url}</a> · câu viền đỏ khớp yếu, nghe lại trước khi xuất</div>
    : song.warn ? <div className="ds-ref warn">⚠ {song.warn}</div> : null;
  return (<>{src}
    <div className="ds-lyl" ref={box}>
      {lines.map((l, i) => <button key={i} className={"ll" + (l.rep >= 2 ? " rep" : "") + (l.ok != null && l.ok < 0.7 ? " weak" : "") + (i === now ? " now" : "") + (l.s >= a - 0.1 && l.e <= b + 0.1 ? " in" : "")}
        title={`${l.py || ""}${l.ok != null ? `\nKhớp với tiếng hát ${Math.round(l.ok * 100)}%` : ""}\nBấm: clip ~${TARGET}s từ câu này · Shift+bấm: đặt Kết ở cuối câu`} onClick={e => onPick(i, e.shiftKey)}>
        <i>{fmt(l.s)}</i>{l.rep >= 2 && <em>★</em>}<b>{l.han}</b></button>)}
    </div></>
  );
}

// 1 dòng clip: số · Đầu – Kết · độ dài · trạng thái · Xuất. Ô giờ gõ tay (Enter để lưu) hoặc dùng phím I / O, kéo mép trên thanh thời gian.
function Row({ c, n, dur, sel, onSel, onChange, onDel, onRun, onPlay }) {
  const [st, setSt] = useState(fmt1(c.start ?? 0)), [en, setEn] = useState(c.end == null ? "" : fmt1(c.end));
  useEffect(() => { setSt(fmt1(c.start ?? 0)); setEn(c.end == null ? "" : fmt1(c.end)); }, [c.id, c.start, c.end]);
  const busy = isBusy(c);
  const commit = () => { const a = parse(st), b = parse(en);
    if (Number.isNaN(a) || Number.isNaN(b)) return toast("Giây không hợp lệ: gõ 75 hoặc 1:15", { err: true });
    if (b != null && b <= (a || 0)) return toast("Kết phải sau Đầu", { err: true });
    if ((a || 0) !== (c.start || 0) || b !== (c.end ?? null)) onChange(c.id, { start: a || 0, end: b }); };
  const key = e => { if (e.key === "Enter" || e.key === "Escape") e.target.blur(); };
  const len = (c.end ?? dur ?? 0) - (c.start || 0), long = len > MAXLEN;
  const stt = busy ? <span className="ds-st run">{c.state === "running" ? "đang xuất" : "chờ lượt"}</span>
    : c.state === "error" ? <span className="ds-st err" title={c.error}>lỗi</span>
    : c.mp4 ? <a className={"ds-st " + (REV[c.rev] || REV[""]).c} href={"/" + c.mp4} target="_blank" rel="noopener" onClick={e => e.stopPropagation()}
        title={(REV[c.rev] || REV[""]).d + (c.rev_at ? " · " + new Date(c.rev_at * 1000).toLocaleDateString("vi-VN") : "") + "\nBấm: mở clip 9:16 trong tab mới"}>{(REV[c.rev] || REV[""]).t}</a>
    : <span className="ds-st todo">chưa xuất</span>;
  return (
    <div className={"ds-row" + (sel ? " sel" : "") + (c.mp4 ? " done" : "") + (busy ? " busy" : "")} onClick={onSel}>
      <button className="ds-n" title="Nghe clip từ đầu (P)" onClick={e => { e.stopPropagation(); onSel(); onPlay(c); }}>{n}</button>
      <div className="ds-io">
        <input value={st} disabled={busy} onChange={e => setSt(e.target.value)} onBlur={commit} onKeyDown={key} onClick={e => e.stopPropagation()} title="Đầu clip · phím I lấy giây đang phát" />
        <span>→</span>
        <input value={en} disabled={busy} onChange={e => setEn(e.target.value)} onBlur={commit} onKeyDown={key} onClick={e => e.stopPropagation()} placeholder="hết" title="Kết clip · phím O lấy giây đang phát" />
      </div>
      <span className={"ds-len" + (long ? " long" : "")} title={long ? `Dài quá ${MAXLEN} giây: reel 15–30 giây được xem nhiều nhất` : ""}>{len > 0 ? len.toFixed(1) + "s" : ""}</span>
      {stt}
      <div className="ds-ra">
        {!busy && <button className={c.mp4 ? "ds-b" : "ds-b go"} title={c.mp4 ? "Xuất lại clip này" : "Xuất clip này (E)"} onClick={e => { e.stopPropagation(); onRun([c.id]); }}>{c.mp4 ? "↻" : "Xuất"}</button>}
        {!busy && <button className="ds-b x" title="Xoá clip" onClick={e => { e.stopPropagation(); onDel([c]); }}>✕</button>}
      </div>
      {busy && <div className="ds-prog"><i style={{ width: `${Math.round((c.prog || 0.02) * 100)}%` }} /><span>{c.step || "Chờ lượt…"}</span></div>}
      {!busy && c.state === "error" && <div className="ds-errl" title={c.error}>{c.error}</div>}
    </div>
  );
}

// Khu làm việc của 1 MV: giữa (video + thanh thời gian + lời) và phải (clip + xem lại + cài đặt). Đổi MV thì gắn lại từ đầu (key = id YouTube).
function Editor({ g, v, song, st, onChange, onDel, onRun, onAdd, onSong, pid, right, onRights, nav }) {
  const pl = useRef(null);
  const [t, setT] = useState(0), [dur, setDur] = useState(v ? v.duration : null);
  const c0 = g.clips[0], crop = c0.crop || "cut", cut = c0.cut || 0.18;
  const [sel, setSel] = useState(() => (g.clips.find(c => !c.mp4 && !isBusy(c)) || g.clips[g.clips.length - 1]).id);
  const selC = g.clips.find(c => c.id === sel) || g.clips[0];
  const [more, setMore] = useState(false);
  const lines = (song && song.state === "done" && song.lines) || [], D = dur || (song && song.dur) || (v && v.duration) || null;
  const onTime = (x, d) => { setT(x); if (d) setDur(d); };
  const setAll = patch => g.clips.forEach(c => onChange(c.id, patch));   // cách xử lý chữ in sẵn áp cho mọi clip của MV
  const now = () => (pl.current ? pl.current.time() : t);
  const seek = (x, play = true) => { pl.current && pl.current.seek(x, play); setT(x); };
  const add = async () => {   // clip mới ~25 giây từ chỗ đang phát (có lời thì bắt đầu ở câu gần nhất, kết đúng cuối câu)
    const x = now(), k = lines.findIndex(l => l.e > x);
    const w = k >= 0 ? win(lines, k, D) : { start: Math.floor(x), end: Math.min(D || 1e9, Math.floor(x) + TARGET) };
    const id = await onAdd(g, w.start, w.end); if (id) setSel(id);
  };
  const pick = async (k, shift) => {
    const c = selC;
    if (shift) { const b = r1(lines[k].e + 0.6); if (b > (c.start || 0) && !isBusy(c)) onChange(c.id, { end: b }); else toast("Kết phải sau Đầu", { err: true }); return; }
    const w = win(lines, k, D);
    if (c.mp4 || isBusy(c)) { const id = await onAdd(g, w.start, w.end); if (id) setSel(id); }   // clip đã xuất: không ghi đè, thêm clip mới
    else onChange(c.id, w);
    seek(w.start);
  };
  const edge = (id, patch, which) => { const c = g.clips.find(x => x.id === id);
    if (c && c.mp4) { onAdd(g, patch.start, patch.end).then(nid => nid && setSel(nid)); toast("Clip đã xuất: tạo clip mới thay vì ghi đè"); }
    else onChange(id, patch);
    seek(which === "a" ? patch.start : Math.max(0, patch.end - 3)); };
  const auto = useRef(false);
  useEffect(() => {   // MV mới (1 clip còn 0:00 → hết, chưa xuất): nghe lời xong tự đặt clip vào điệp khúc đầu tiên
    if (auto.current || !lines.length || g.clips.length !== 1) return;
    const c = g.clips[0]; if (c.mp4 || isBusy(c) || (c.start || 0) !== 0 || c.end != null) return;
    auto.current = true; onChange(c.id, win(lines, firstChorus(lines), D));
  }, [lines.length]);
  const todo = g.clips.filter(c => !isBusy(c) && !c.mp4);
  useEffect(() => {   // phím của MV đang mở
    const k = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
      const x = e.key.toLowerCase(), c = selC;
      if (x === "i" && !isBusy(c)) { e.preventDefault(); const a = r1(now()); if (c.mp4) { onAdd(g, a, Math.min(D || 1e9, a + TARGET)).then(id => id && setSel(id)); return; } onChange(c.id, c.end != null && c.end <= a ? { start: a, end: null } : { start: a }); }
      else if (x === "o" && !isBusy(c)) { e.preventDefault(); const b = r1(now()); if (c.mp4) return toast("Clip đã xuất: bấm N hoặc I để tạo clip mới", { err: true }); if (b > (c.start || 0)) onChange(c.id, { end: b }); else toast("Kết phải sau Đầu", { err: true }); }
      else if (x === "n") { e.preventDefault(); add(); }
      else if (x === "p") { e.preventDefault(); seek(c.start || 0); }
      else if (x === "e" && !e.shiftKey) { e.preventDefault(); if (!isBusy(c)) onRun([c.id]); }
      else if (x === "e" && e.shiftKey) { e.preventDefault(); if (todo.length) onRun(todo.map(z => z.id)); }
      else if (/^[1-9]$/.test(e.key) && g.clips[+e.key - 1]) { e.preventDefault(); const z = g.clips[+e.key - 1]; setSel(z.id); seek(z.start || 0); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const d = (e.shiftKey ? 5 : e.altKey ? 0.5 : 2) * (e.key === "ArrowLeft" ? -1 : 1); seek(Math.max(0, now() + d), pl.current?.playing?.()); }
      else if (e.key === " " && e.target.tagName !== "VIDEO") { e.preventDefault(); pl.current && pl.current.toggle(); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });
  const len = (selC.end ?? D ?? 0) - (selC.start || 0);
  return (
    <>
      <div className="ds-main">
        <div className="ds-title">
          <b title={c0.title}>{c0.title || g.yt}</b>
          <span className="lf-mu">{fmt(D)}{c0.handle ? ` · @${decodeURIComponent(c0.handle)}` : ""}</span>
          <RightsBadge e={right} small />
          <span style={{ flex: 1 }} />
          <button className="ds-nav" title="MV trước (K / ↑)" onClick={() => nav(-1)}>↑</button>
          <button className="ds-nav" title="MV kế (J / ↓)" onClick={() => nav(1)}>↓</button>
        </div>
        <div className="ds-stage"><div className="ds-pl"><Player ref={pl} v={v} yt={g.yt} title={c0.title} onTime={onTime} /></div></div>
        <div className="ds-tr">
          <span className="ds-tc"><b>{fmt1(t)}</b> / {fmt(D)}</span>
          <button className="ds-b" title="Lùi 2s (←)" onClick={() => seek(Math.max(0, now() - 2), pl.current?.playing?.())}>−2s</button>
          <button className="ds-b play" title="Phát / dừng (Space)" onClick={() => pl.current && pl.current.toggle()}>▶︎❚❚</button>
          <button className="ds-b" title="Tiến 2s (→)" onClick={() => seek(now() + 2, pl.current?.playing?.())}>+2s</button>
          <span className="ds-sep" />
          <button className="ds-b" title="Đặt Đầu clip đang chọn = giây đang phát (I)" disabled={isBusy(selC)} onClick={() => onChange(selC.id, { start: r1(now()) })}>[ Đầu</button>
          <button className="ds-b" title="Đặt Kết clip đang chọn = giây đang phát (O)" disabled={isBusy(selC) || !!selC.mp4} onClick={() => { const b = r1(now()); b > (selC.start || 0) ? onChange(selC.id, { end: b }) : toast("Kết phải sau Đầu", { err: true }); }}>Kết ]</button>
          <button className="ds-b" title="Nghe clip đang chọn từ đầu (P)" onClick={() => seek(selC.start || 0)}>▶ Clip {g.clips.indexOf(selC) + 1}</button>
          <span className={"ds-len" + (len > MAXLEN ? " long" : "")}>{len > 0 ? len.toFixed(1) + "s" : ""}</span>
          <span style={{ flex: 1 }} />
          <button className="ds-b ds-addt" onClick={add} title="Thêm clip ~25s từ chỗ đang phát (N)">＋ Clip <kbd>N</kbd></button>
        </div>
        <Timeline dur={D} t={t} clips={g.clips} sel={selC.id} lines={lines} onSeek={x => seek(x)} onPick={setSel} onEdge={edge} />
        <Lyrics song={song} t={t} clip={selC} onPick={pick} onRetry={() => onSong(g)} />
      </div>
      <aside className="ds-insp">
        <div className="ds-ih"><b>Clip</b><span className="lf-mu">{st.n} clip · {st.ok} đã xuất{st.used ? ` · ${st.used} đã đăng` : ""}</span><span style={{ flex: 1 }} />
          {todo.length > 0 && <button className="ds-b go" title="Xuất mọi clip chưa xuất của MV này (Shift+E)" onClick={() => onRun(todo.map(c => c.id))}>Xuất {todo.length}</button>}</div>
        <div className="ds-rows">
          {g.clips.map((c, k) => <Row key={c.id} c={c} n={k + 1} dur={D} sel={c.id === selC.id} onSel={() => setSel(c.id)} onPlay={z => seek(z.start || 0)} onChange={onChange} onDel={onDel} onRun={onRun} />)}
          <button className="ds-add" onClick={add} title="Thêm clip ~25s từ chỗ đang phát">＋ Thêm clip <kbd>N</kbd></button>
        </div>
        <div className="ds-rev">
          {selC.mp4 ? <><div className="ds-ih"><b>Xem lại clip {g.clips.indexOf(selC) + 1}</b><span style={{ flex: 1 }} /><a className="lf-lk" href={"/" + selC.mp4} target="_blank" rel="noopener">Mở ↗</a></div>
            <video key={selC.mp4} src={"/" + selC.mp4} controls preload="metadata" /></>
            : <div className="ds-revph">{isBusy(selC) ? <><span className="lf-spin" /> Đang xuất clip {g.clips.indexOf(selC) + 1}…</> : <>Clip {g.clips.indexOf(selC) + 1} chưa xuất<br /><span className="lf-mu">Bấm <kbd>E</kbd> để xuất, xong xem lại ngay ở đây</span></>}</div>}
        </div>
        <details className="ds-more" open={more} onToggle={e => setMore(e.target.open)}>
          <summary>Cài đặt MV <span className="lf-mu">{crop === "keep" ? "giữ nguyên khung" : `cắt dải chữ ${Math.round(cut * 100)}%`}</span></summary>
          <div className="ds-opt">
            <span className="lf-mu">Chữ in sẵn trong MV</span>
            <div className="lf-segc">
              <button className={crop !== "keep" ? "on" : ""} onClick={() => setAll({ crop: "cut" })} title="Phóng nhẹ, cắt bỏ dải phụ đề ở đáy hình gốc">Cắt dải chữ</button>
              <button className={crop === "keep" ? "on" : ""} onClick={() => setAll({ crop: "keep" })} title="Giữ nguyên khung 16:9">Giữ nguyên</button>
            </div>
            {crop !== "keep" && <label className="lf-cut" title="Phần trăm chiều cao ở đáy hình gốc bị cắt đi (chỗ phụ đề in sẵn)">bỏ đáy<input type="range" min="8" max="35" value={Math.round(cut * 100)} onChange={e => setAll({ cut: +e.target.value / 100 })} /><b>{Math.round(cut * 100)}%</b></label>}
          </div>
          <RightsBox pid={pid} yt={g.yt} title={c0.title} e={right} onSaved={onRights} />
          <button className="ds-b x wide" title="Bỏ MV này và mọi clip của nó khỏi bàn cắt" onClick={() => onDel(g.clips, true)}>Xoá MV khỏi bàn cắt</button>
        </details>
      </aside>
    </>
  );
}

const FILTERS = [["todo", "Cần làm"], ["done", "Xong"], ["all", "Tất cả"]];

export default function LyricDesk({ pid, videos, pick, onClose }) {
  const [list, setList] = useState(null), [songs, setSongs] = useState({}), [rights, setRights] = useState({});
  const KEY = "rr-desk-" + pid;
  const [ui, setUi] = useState(() => { try { return { f: "todo", sort: "new", q: "", ...JSON.parse(mem(KEY) || "{}") }; } catch { return { f: "todo", sort: "new", q: "" }; } });
  const upd = p => setUi(u => { const n = { ...u, ...p }; mem(KEY, JSON.stringify({ f: n.f, sort: n.sort, cur: n.cur })); return n; });
  const binRef = useRef(null), once = useRef(false);
  const byYt = useMemo(() => Object.fromEntries(videos.map(v => [v.id, v])), [videos]);
  const q = "?p=" + encodeURIComponent(pid);
  const reload = async () => { const r = await api("/api/lyricclips" + q); if (r.error) toast(r.error, { err: true }); setList(r.list || []); if (r.songs) setSongs(r.songs); if (r.rights) setRights(r.rights); return r.list || []; };

  useEffect(() => {   // MV mới chọn → thêm 1 clip mặc định (0:00 → hết, cắt dải chữ). Chỉ lưu 1 lần dù React gắn trang 2 lần.
    if (once.current) return; once.current = true;
    (async () => {
      const curL = (await api("/api/lyricclips" + q)).list || [];
      const have = new Set(curL.map(ytOf));
      const add = pick.filter(v => !have.has(v.id)).map(v => ({ id: v.id, vid: v.id, handle: v.handle, title: v.title, start: 0, end: null, crop: "cut" }));
      if (add.length) { const r = await api("/api/lyricclip_save" + q, { items: add }); if (r.error) toast("Lưu video vào bàn cắt lỗi: " + r.error, { err: true }); }
      const L = await reload();
      // MV có từ trước (chưa nghe lời cả bài): xếp nghe luôn, Whisper chạy trên máy, không tốn credit
      const r0 = await api("/api/lyricclips" + q);
      for (const g of groups(L)) if (!(r0.songs || {})[g.yt]?.state) await api("/api/lyricsong_run" + q, { yt: g.yt, handle: g.clips[0].handle });
      if (pick.length) upd({ cur: pick[0].id, f: "todo" });
    })();
  }, []);
  const hearing = Object.values(songs).some(s => s && (s.state === "queued" || s.state === "running"));
  const running = (list || []).some(isBusy) || hearing;
  usePoll(async () => { const r = await api("/api/lyricclips" + q); if (r.list) setList(r.list); if (r.songs) setSongs(r.songs); }, 3000, running);
  const song = async g => { const r = await api("/api/lyricsong_run" + q, { yt: g.yt, handle: g.clips[0].handle }); if (r.error) return toast(r.error, { err: true });
    setSongs(S => ({ ...S, [g.yt]: { state: "queued", step: "Chờ lượt…" } })); };

  // gom theo MV + trạng thái, xếp theo ngày thêm (mới → cũ mặc định)
  const ALL = useMemo(() => groups(list || []).map(g => ({ ...g, st: mvState(g), added: Math.min(...g.clips.map(c => c.added || 9e9)), last: Math.max(0, ...g.clips.map(c => Math.max(c.added || 0, c.done_at || 0))) })), [list]);
  const cnt = { todo: ALL.filter(g => g.st.k !== "done" || g.st.busy).length, done: ALL.filter(g => g.st.k === "done" && !g.st.busy).length, all: ALL.length };
  const sticky = useRef(null);   // MV đang mở luôn ở lại danh sách dù vừa xuất xong (khỏi nhảy mất khi đang làm)
  const LIST = useMemo(() => {
    const qq = ui.q.trim().toLowerCase();
    let l = ALL.filter(g => (ui.f === "all" || (ui.f === "done" ? g.st.k === "done" && !g.st.busy : g.st.k !== "done" || g.st.busy) || g.yt === sticky.current) && (!qq || (g.clips[0].title || "").toLowerCase().includes(qq)));
    const f = { new: (a, b) => b.added - a.added, old: (a, b) => a.added - b.added, act: (a, b) => b.last - a.last }[ui.sort] || ((a, b) => b.added - a.added);
    return l.sort(f);
  }, [ALL, ui.f, ui.sort, ui.q]);
  const curI = Math.max(0, LIST.findIndex(g => g.yt === ui.cur));
  const G = LIST[curI] || null;
  sticky.current = G ? G.yt : null;
  const go = i => { const g = LIST[Math.max(0, Math.min(LIST.length - 1, i))]; if (!g) return; upd({ cur: g.yt });
    requestAnimationFrame(() => binRef.current?.querySelector(`[data-yt="${g.yt}"]`)?.scrollIntoView({ block: "nearest" })); };
  useEffect(() => { if (G && ui.cur !== G.yt) upd({ cur: G.yt }); }, [G && G.yt]);

  const change = async (id, patch) => {
    setList(L => L.map(c => c.id === id ? { ...c, ...patch } : c));
    const r = await api("/api/lyricclip_save" + q, { items: [{ id, ...patch }] });
    if (r.error) toast(r.error, { err: true });
  };
  const del = async (cs, whole) => {
    const done = cs.filter(c => c.mp4).length;
    if (!await ask({ title: whole ? "Xoá MV này khỏi bàn cắt?" : "Xoá clip này?", yes: "Xoá", danger: true,
      html: (whole ? `<p>Xoá ${cs.length} clip của MV này.</p>` : "") + (done ? "<p>Clip đã vào Video ngắn vẫn giữ ở đó (xoá ở trang Video ngắn nếu không cần).</p>" : "") })) return;
    if (whole) { const i = curI; for (const c of cs) await api(`/api/lyricclip_del${q}&id=${encodeURIComponent(c.id)}`, true); const L = await reload(); const nx = LIST.filter(g => g.yt !== cs[0].vid && g.yt !== ytOf(cs[0]))[i]; if (nx) upd({ cur: nx.yt }); return; }
    for (const c of cs) await api(`/api/lyricclip_del${q}&id=${encodeURIComponent(c.id)}`, true);
    reload();
  };
  const run = async ids => {
    if (!ids.length) return;
    // bài đã bị chặn / gỡ ở nền tảng nào đó: hỏi lại trước khi xuất (23/11/2026)
    const bad = [...new Set(ids.map(id => (list || []).find(c => c.id === id)).filter(Boolean).map(ytOf))].filter(y => risky(rights[y]));
    if (bad.length && !await ask({ title: "Bài này đã bị chặn hoặc gỡ vì bản quyền", yes: "Vẫn xuất", danger: true,
      html: bad.map(y => `<p><b>${(rights[y].title || y).replace(/</g, "&lt;")}</b><br>` + Object.entries(rights[y].marks).map(([p, m]) => `${p}: ${STATUS[m.status].t}${m.owner ? " · " + m.owner : ""}`).join("<br>") + "</p>").join("") + "<p>Đăng lại có thể bị gỡ hoặc dính gậy.</p>" })) return;
    const r = await api("/api/lyricclip_run" + q, { ids });
    if (r.error) return toast(r.error, { err: true });
    if (r.list) setList(r.list); toast(ids.length > 1 ? `Đã xếp ${r.queued} clip vào hàng chờ` : "Đã xếp clip vào hàng chờ · xong tự vào Video ngắn · Chờ duyệt");
  };
  const add = async (g, a, b) => {   // thêm 1 clip nữa từ cùng MV: id <yt>-<n>, cài đặt cắt chữ chép từ clip đầu
    const ns = g.clips.map(c => c.id === g.yt ? 1 : +(c.id.slice(12)) || 1), n = Math.max(1, ...ns) + 1, c0 = g.clips[0];
    const it = { id: `${g.yt}-${n}`, vid: g.yt, handle: c0.handle, title: c0.title, start: a, end: b ?? null, crop: c0.crop || "cut", cut: c0.cut };
    const r = await api("/api/lyricclip_save" + q, { items: [it] }); if (r.error) { toast(r.error, { err: true }); return null; }
    setList(r.list || []); toast(`Đã thêm Clip ${g.clips.length + 1}: ${fmt(a)} → ${fmt(b)}`);
    return it.id;
  };

  useEffect(() => {   // phím chung: đổi MV, đóng bàn cắt
    const k = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
      const x = e.key.toLowerCase();
      if (e.key === "Escape") onClose();
      else if (x === "j" || e.key === "ArrowDown") { e.preventDefault(); go(curI + 1); }
      else if (x === "k" || e.key === "ArrowUp") { e.preventDefault(); go(curI - 1); }
      else if (e.key === "/") { e.preventDefault(); document.querySelector(".ds-find")?.focus(); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [LIST, curI]);

  const todoAll = (list || []).filter(c => !isBusy(c) && !c.mp4), nRun = (list || []).filter(isBusy).length;
  let lastDay = "";
  return (
    <div className="ld ds" role="dialog" aria-label="Bàn cắt clip karaoke">
      <div className="ds-h">
        <b className="ds-logo">✂ Bàn cắt karaoke</b>
        <span className="lf-mu">{list ? `${ALL.length} MV · ${list.length} clip` : "Đang tải…"}</span>
        {nRun > 0 && <span className="ds-run"><span className="lf-spin" /> đang xuất {nRun}</span>}
        {hearing && <span className="ds-run"><span className="lf-spin" /> đang nghe lời</span>}
        <span style={{ flex: 1 }} />
        {todoAll.length > 0 && <button className="ds-b go" title="Xuất mọi clip chưa xuất của mọi MV" onClick={() => run(todoAll.map(c => c.id))}>Xuất cả {todoAll.length} clip chờ</button>}
        <button className="ds-b" onClick={onClose}>Đóng <kbd>Esc</kbd></button>
      </div>
      <div className="ds-body">
        <nav className="ds-bin">
          <div className="ds-seg">{FILTERS.map(([v, l]) => <button key={v} className={ui.f === v ? "on" : ""} onClick={() => upd({ f: v })}>{l}<i>{cnt[v]}</i></button>)}</div>
          <div className="ds-binbar">
            <input className="ds-find" type="search" placeholder="Tìm MV…  /" value={ui.q} onChange={e => setUi(u => ({ ...u, q: e.target.value }))} onKeyDown={e => e.key === "Escape" && e.target.blur()} />
            <select value={ui.sort} onChange={e => upd({ sort: e.target.value })} title="Thứ tự">
              <option value="new">Mới → cũ</option><option value="old">Cũ → mới</option><option value="act">Vừa làm</option>
            </select>
          </div>
          <div className="ds-list" ref={binRef}>
            {list && !LIST.length && <div className="ds-empty">{ALL.length ? (ui.f === "todo" ? "Hết việc 🎉 Mọi MV đã xuất xong." : "Không có MV nào khớp.") : "Chưa có MV nào. Đóng bàn cắt, bấm \"✂ Clip karaoke\" rồi chọn MV."}</div>}
            {LIST.map((g, i) => {
              const d = ui.sort === "act" ? dayKey(g.last) : dayKey(g.added === 9e9 ? 0 : g.added), head = d !== lastDay; lastDay = d;
              const s = g.st, v = byYt[g.yt], sg = songs[g.yt];
              return <div key={g.yt} className="ds-grp">
                {head && <div className="ds-day">{d}</div>}
                <button data-yt={g.yt} className={"ds-mv" + (i === curI ? " on" : "")} onClick={() => go(i)} title={g.clips[0].title}>
                  <span className="ds-th"><img loading="lazy" src={thumbOf(v, g.yt)} alt="" />{risky(rights[g.yt]) && <em className="ds-c">©</em>}</span>
                  <span className="ds-mt">
                    <b>{g.clips[0].title || g.yt}</b>
                    <span className="ds-mm">
                      {s.busy ? <span className="ds-p run"><span className="lf-spin" />đang xuất</span>
                        : s.k === "new" ? <span className="ds-p new">Mới</span>
                        : s.k === "part" ? <span className="ds-p part">Đang dở</span>
                        : <span className="ds-p done">✓ Xong</span>}
                      {s.err && <span className="ds-p err">lỗi</span>}
                      <span className="ds-ct" title={`${s.ok}/${s.n} clip đã xuất · ${s.used} đã đăng`}>{s.ok}/{s.n} xuất{s.used ? ` · ${s.used} đăng` : ""}</span>
                      {sg && sg.state !== "done" && sg.state !== "error" && <span className="ds-ct">· nghe lời…</span>}
                    </span>
                  </span>
                </button>
              </div>;
            })}
          </div>
        </nav>
        {G ? <Editor key={G.yt} g={G} v={byYt[G.yt]} song={songs[G.yt]} st={G.st} onChange={change} onDel={del} onRun={run} onAdd={add} onSong={song}
          pid={pid} right={rights[G.yt]} onRights={setRights} nav={d => go(curI + d)} />
          : <div className="ds-main ds-none">{list ? "Chọn 1 MV ở cột trái" : <span className="lf-spin" />}</div>}
      </div>
      <div className="ds-keys">
        <span><kbd>Space</kbd> phát</span><span><kbd>←</kbd><kbd>→</kbd> ±2s (Shift ±5s)</span><span><kbd>I</kbd><kbd>O</kbd> Đầu / Kết</span>
        <span><kbd>P</kbd> nghe clip</span><span><kbd>1</kbd>–<kbd>9</kbd> chọn clip</span><span><kbd>N</kbd> thêm clip</span><span><kbd>E</kbd> xuất · <kbd>⇧E</kbd> xuất cả MV</span>
        <span><kbd>J</kbd><kbd>K</kbd> MV kế / trước</span><span>bấm câu lời = clip 25s · ⇧bấm = đặt Kết</span><span>kéo mép clip trên thanh (Alt: tự do)</span>
      </div>
    </div>
  );
}

function groups(list) {   // gom clip theo MV, giữ thứ tự máy chủ trả (đã xếp theo MV rồi số clip)
  const m = new Map();
  for (const c of list) { const y = ytOf(c); if (!m.has(y)) m.set(y, { yt: y, clips: [] }); m.get(y).clips.push(c); }
  return [...m.values()];
}
