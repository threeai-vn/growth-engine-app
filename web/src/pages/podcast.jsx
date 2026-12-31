// Podcast Studio (06/12/2026, tools/podcast.py): duyệt + sửa video dạng podcast (1 cảnh, câu giữa khung, giọng đọc chậm) kiểu studio.
// Bố cục: trái = danh sách tập · giữa = xem trước (khung gốc / điện thoại bảng tin / Reels / YouTube) + dòng thời gian nhiều làn
// (Cảnh · Lời · Giọng · Nhạc · Góp ý) · phải = Cấu trúc (sửa từng tài nguyên) · Góp ý (theo giây, gắn tài nguyên) · Theo dõi (kiểm chất lượng, phiên bản, số sau đăng, nhật ký).
// Xem trước vẽ TRỰC TIẾP bằng khuôn film.html của tập (không cần render): sửa chữ là thấy ngay; đổi chữ/giọng thì bấm Đọc giọng (chỉ đọc lại câu đổi).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem, usePoll } from "../lib/api.js";
import { useApp, useChatCtx, useKeys, useTitle } from "../lib/app.jsx";
import { ask, toast } from "../lib/toast.js";
import "./podcast.css";

const ST = { draft: ["Nháp · chưa đọc giọng", "wait"], review: ["Chờ duyệt", "rev"], approved: ["Đã duyệt", "ok"], rendering: ["Đang xuất MP4", "wait"], done: ["Đã xuất", "ok"], error: ["Lỗi", "bad"] };
const NST = { open: ["Mở", "open"], fixed: ["Đã sửa · xem lại", "fixed"], ok: ["Ổn", "ok"] };
const SPEAKERS = ["serena", "vivian", "uncle_fu", "ryan", "aiden", "ono_anna", "sohee", "eric", "dylan"];
const mmss = t => t == null ? "–" : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const mmssd = t => `${mmss(t)}.${Math.floor((t % 1) * 10)}`;
const ago = s => { const d = Date.now() / 1000 - s; return d < 60 ? "vừa xong" : d < 3600 ? `${Math.round(d / 60)} phút trước` : d < 86400 ? `${Math.round(d / 3600)} giờ trước` : new Date(s * 1000).toLocaleDateString("vi-VN"); };
const TONE = { 1: "#ff6b5e", 2: "#ffa94d", 3: "#46c07a", 4: "#5b9bff", 5: "#9a958c" };
const toneOf = s => { for (const [k, v] of Object.entries({ 1: "āēīōūǖ", 2: "áéíóúǘ", 3: "ǎěǐǒǔǚ", 4: "àèìòùǜ" })) if ([...s.toLowerCase()].some(c => v.includes(c))) return k; return 5; };
const Pin = ({ s }) => <span className="pd-pin">{String(s || "").split(/\s+/).map((q, i) => <span key={i} style={{ color: TONE[toneOf(q)] }}>{q} </span>)}</span>;
const tgtName = (tg, seg) => tg === "all" ? "Cả tập" : tg === "scene" ? "Cảnh" : tg === "music" ? "Nhạc" : tg === "voice" ? "Giọng" : (() => { const i = seg.findIndex(s => s.id === tg); return i < 0 ? "Câu (đã xoá)" : `Câu ${i + 1}`; })();

export default function Podcast() {
  const { pid, refresh } = useApp();
  useTitle("Podcast Studio");
  const [sp, setSp] = useSearchParams();
  const epId = sp.get("e") || "";
  const [list, setList] = useState(null);
  const [E, setE] = useState(null);           // tập từ máy chủ
  const [draft, setDraft] = useState(null);   // bản đang sửa (chưa lưu)
  const [dirty, setDirty] = useState(false);
  const [sel, setSel] = useState("all");      // tài nguyên đang chọn: id câu | scene | music | voice | all
  const [tab, setTab] = useState(() => mem("pd-tab") || "cau");
  const [view, setView] = useState(() => mem("pd-view") || "feed");
  const [newOpen, setNewOpen] = useState(false);
  const [t, setT] = useState(0), [playing, setPlaying] = useState(false);
  const clock = useRef({ t: 0, at: 0, playing: false });
  const voiceEl = useRef(null), musicEl = useRef(null), filmWin = useRef(null);
  const Q = "p=" + encodeURIComponent(pid);

  const loadList = useCallback(async () => { const r = await api("/api/podcast?" + Q); if (!r.error) setList(r.list); }, [pid]);
  const load = useCallback(async () => {
    if (!epId) return setE(null);
    const r = await api(`/api/podcast?${Q}&e=${encodeURIComponent(epId)}`);
    if (r.error) return toast(r.error, { err: 1 });
    setE(r);
  }, [pid, epId]);
  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { setE(null); setDraft(null); setDirty(false); setSel("all"); seek(0); load(); }, [load]);
  useEffect(() => { if (E && !dirty) setDraft(pick(E)); }, [E]);   // dữ liệu mới từ máy chủ chỉ đè bản sửa khi anh chưa sửa gì
  usePoll(() => { load(); loadList(); }, E && E.running ? 2000 : 10000, !!epId);
  useEffect(() => { if (!epId && list && list.length) setSp({ e: list[0].id }, { replace: true }); }, [list, epId]);

  const pick = e => ({ title: e.title, caption: e.caption || "", brand: e.brand || "", lead: e.lead, gap: e.gap, tail: e.tail, voice: { ...e.voice }, music: { ...e.music }, layout: { ...(e.layout || {}) }, bg: { clips: [...((e.bg || {}).clips || [])], cut: (e.bg || {}).cut || 3.2 }, lines: e.lines.map(l => ({ ...l })) });
  const edit = fn => { setDraft(d => { const n = structuredClone(d); fn(n); return n; }); setDirty(true); };

  const save = async () => {
    if (!dirty || !draft) return true;
    const r = await api("/api/pod_save?" + Q, { ep: epId, ...draft });
    if (r.error) { toast(r.error, { err: 1 }); return false; }
    setDirty(false); setE(r); loadList(); refresh();
    if (r.changed && r.changed.length) toast("Đã lưu: " + r.changed.slice(0, 3).join("; ") + (r.changed.length > 3 ? "…" : ""));
    return true;
  };
  const job = async kind => {
    if (!(await save())) return;
    const r = await api("/api/pod_job?" + Q, { ep: epId, kind });
    if (r.error) return toast(r.error, { err: 1 });
    setE(r); loadList();
  };
  const call = async (path, body) => { const r = await api(`/api/${path}?` + Q, { ep: epId, ...body }); if (r.error) { toast(r.error, { err: 1 }); return null; } setE(r); loadList(); refresh(); return r; };

  // ---------- đồng hồ phát: tiếng giọng là đồng hồ chính, khuôn hình vẽ theo t
  const now = () => clock.current.playing ? clock.current.t + (performance.now() - clock.current.at) / 1000 : clock.current.t;
  function seek(x) {
    const d = (E && E.dur) || 1e9; x = Math.max(0, Math.min(x, d));
    clock.current = { ...clock.current, t: x, at: performance.now() }; setT(x);
    if (voiceEl.current) try { voiceEl.current.currentTime = x; } catch {}
    if (musicEl.current && musicEl.current.duration) try { musicEl.current.currentTime = x % musicEl.current.duration; } catch {}
    filmWin.current && filmWin.current.drawAt && filmWin.current.drawAt(x);
  }
  const play = on => {
    const c = clock.current; c.t = now(); c.at = performance.now(); c.playing = on; setPlaying(on);
    if (on && E && c.t >= E.dur - 0.05) seek(0);
    [voiceEl.current, musicEl.current].forEach(a => { if (!a) return; if (on) a.play().catch(() => {}); else a.pause(); });
  };
  useEffect(() => {
    let raf;
    const tick = () => {
      const x = voiceEl.current && clock.current.playing && !voiceEl.current.paused ? voiceEl.current.currentTime : now();
      if (clock.current.playing) { clock.current.t = x; clock.current.at = performance.now(); if (E && x >= E.dur) { play(false); seek(E.dur); } }
      filmWin.current && filmWin.current.drawAt && filmWin.current.drawAt(x);
      setT(x); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [E && E.dur]);
  useEffect(() => { if (musicEl.current && draft) musicEl.current.volume = Math.min(1, (draft.music.vol || 0) * 3); }, [draft && draft.music.vol, E && E.url.music]);

  // ---------- dữ liệu cho khuôn hình: mốc từ máy chủ + chữ đang sửa
  const seg = useMemo(() => {
    if (!E) return [];
    const by = Object.fromEntries((draft ? draft.lines : E.lines).map(l => [l.id, l]));
    return E.seg.filter(s => by[s.id]).map(s => ({ ...s, h: by[s.id].han, p: by[s.id].pin, e: by[s.id].en, edited: by[s.id].han !== s.h }));
  }, [E, draft]);
  const pushFilm = useCallback(() => {
    const w = filmWin.current; if (!w || !w.setEP || !E) return;
    w.setEP({ seg: seg.map(s => ({ s: s.s, d: s.d, h: s.h, p: s.p, e: s.e })), rms: E.rms, dur: E.dur, layout: draft ? draft.layout : E.layout, brand: draft ? draft.brand : E.brand, scene: E.url.scene ? E.url.scene.split("/").pop() : "", bgv: E.bgv || "", date: E.datecard || null });
    w.drawAt && w.drawAt(clock.current.t);
  }, [seg, E, draft]);
  useEffect(pushFilm, [pushFilm]);
  const onFilm = w => { filmWin.current = w; pushFilm(); };

  const cur = seg.findIndex((s, i) => t >= s.s - 0.35 && (i === seg.length - 1 || t < seg[i + 1].s - 0.35));
  const selectLine = (id, go = true) => { setSel(id); setTab("cau"); const s = seg.find(x => x.id === id); if (go && s) seek(s.s - 0.3); };

  // ---------- phím tắt
  useKeys("Podcast Studio", [["Space", "Phát / dừng"], ["← / →", "Lùi / tới 1 giây (Shift: 5 giây)"], ["J / K", "Câu trước / câu sau"], ["N", "Ghi góp ý tại giây đang xem"], ["⌘S", "Lưu"]]);
  useEffect(() => {
    const k = e => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save(); return; }
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || !E) return;
      if (e.key === " ") { e.preventDefault(); play(!clock.current.playing); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); seek(now() + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 5 : 1)); }
      else if (e.key === "j" || e.key === "k") { const i = Math.max(0, Math.min(seg.length - 1, (cur < 0 ? 0 : cur) + (e.key === "j" ? -1 : 1))); seg[i] && selectLine(seg[i].id); }
      else if (e.key === "n") { e.preventDefault(); setTab("note"); setTimeout(() => document.querySelector(".pd-noteinp")?.focus(), 30); }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });
  useEffect(() => { const b = e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } }; addEventListener("beforeunload", b); return () => removeEventListener("beforeunload", b); }, [dirty]);
  useChatCtx(() => E ? { page: "Podcast Studio", tap: E.title, ep: E.id, file: `data/podcast/${pid}/${E.id}/ep.json`, gop_y_mo: (E.notes || []).filter(n => n.st === "open").map(n => `${mmss(n.t)} ${n.text}`) } : { page: "Podcast Studio" });

  const openNotes = E ? (E.notes || []).filter(n => n.st !== "ok") : [];
  const blockers = !E ? [] : [
    E.stale.length && `${E.stale.length} câu chưa đọc giọng`, !E.has_scene && "chưa có cảnh / nền video", openNotes.length && `${openNotes.length} góp ý chưa xong`, dirty && "chưa lưu", E.running && "đang có việc chạy",
  ].filter(Boolean);

  return (
    <div className="pg-podcast"><div className="pd">
      <header className="pd-h">
        <b className="pd-logo">🎧 Podcast Studio</b>
        {E && <>
          <input className="pd-title" value={draft ? draft.title : E.title} onChange={e => edit(d => { d.title = e.target.value; })} />
          <span className={"pd-st " + ST[E.state][1]}>{ST[E.state][0]}</span>
          {E.running ? <span className="pd-run"><i className="pd-spin" />{(E.job && E.job.msg) || E.running.line}{E.job && E.job.prog > 0 && E.job.prog < 1 ? ` · ${Math.round(E.job.prog * 100)}%` : ""}</span>
            : E.job && E.job.error ? <span className="pd-err" title={E.job.error}>⚠ {E.job.msg}</span> : null}
          <span className="pd-sp" />
          {dirty && <button className="pd-b go" onClick={save}>Lưu <kbd>⌘S</kbd></button>}
          <button className="pd-b" disabled={!!E.running || (!E.stale.length && !dirty)} onClick={() => job("podvoice")} title="Chỉ đọc lại những câu đổi chữ / đổi giọng">🎙 Đọc giọng{E.stale.length ? ` (${E.stale.length})` : ""}</button>
          <button className="pd-b go" disabled={!!blockers.length} title={blockers.length ? "Chưa xuất được: " + blockers.join(", ") : "Vẽ khung + ghép tiếng → MP4, chép ra thư mục thành phẩm/Podcast Studio"}
            onClick={async () => { if (await ask({ title: "Duyệt & xuất MP4?", html: `${E.seg.length} câu · ${mmss(E.dur)}. Xuất xong: <b>thư mục thành phẩm/Podcast Studio</b>.`, yes: "Xuất" })) job("podrender"); }}>✓ Duyệt & xuất MP4</button>
        </>}
      </header>
      <div className="pd-body">
        <Bin list={list} cur={epId} onPick={async id => { if (dirty && !(await ask({ title: "Bỏ thay đổi chưa lưu?", yes: "Bỏ", danger: 1 }))) return; setDirty(false); setSp({ e: id }); }} onNew={() => setNewOpen(true)} />
        {!E ? <div className="pd-none">{list && !list.length ? <button className="pd-b go" onClick={() => setNewOpen(true)}>＋ Tạo tập podcast đầu tiên</button> : <span><i className="pd-spin" /> Đang mở…</span>}</div> : <>
          <main className="pd-mid">
            <div className="pd-viewbar">
              {[["frame", "Khung gốc"], ["feed", "📱 Bảng tin FB"], ["reels", "📱 Reels / Shorts"], ["yt", "🖥 YouTube"]].map(([k, l]) =>
                <button key={k} className={view === k ? "on" : ""} onClick={() => { setView(k); mem("pd-view", k); }}>{l}</button>)}
              <span className="pd-sp" />
              <span className="pd-tc">{mmssd(t)} / {mmss(E.dur)}</span>
            </div>
            <Stage view={view} E={E} draft={draft} onFilm={onFilm} playing={playing} play={play} />
            <audio ref={voiceEl} src={E.url.voice || undefined} preload="auto" onLoadedData={() => seek(clock.current.t)} />
            <audio ref={musicEl} src={E.url.music || undefined} preload="auto" loop />
            <div className="pd-transport">
              <button className="pd-b play" onClick={() => play(!playing)}>{playing ? "❚❚" : "▶"}</button>
              <button className="pd-b x" onClick={() => seek(0)} title="Về đầu">⏮</button>
              <button className="pd-b x" onClick={() => cur > 0 && seek(seg[cur - 1].s - 0.3)} title="Câu trước (J)">‹ câu</button>
              <button className="pd-b x" onClick={() => cur < seg.length - 1 && seek(seg[cur + 1].s - 0.3)} title="Câu sau (K)">câu ›</button>
              {!E.url.voice && <span className="pd-warn">Chưa có giọng: xem chữ theo nhịp ước tính, bấm 🎙 Đọc giọng để nghe</span>}
              {E.stale.length > 0 && E.url.voice === "" && null}
              <span className="pd-sp" />
              <QuickNote E={E} seg={seg} t={t} sel={sel} onAdd={(tt, tg, tx) => call("pod_note_add", { t: tt, target: tg, text: tx })} />
            </div>
            <Timeline E={E} seg={seg} t={t} sel={sel} seek={seek} onSel={id => { if (["scene", "music", "voice"].includes(id)) { setSel(id); setTab("cau"); } else selectLine(id, false); }} onNote={n => { setTab("note"); seek(n.t || 0); }} />
          </main>
          <aside className="pd-ins">
            <div className="pd-tabs">
              {[["cau", "Cấu trúc"], ["note", `Góp ý${openNotes.length ? ` · ${openNotes.length}` : ""}`], ["track", "Theo dõi"]].map(([k, l]) =>
                <button key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); mem("pd-tab", k); }}>{l}</button>)}
            </div>
            <div className="pd-pane">
              {tab === "cau" && draft && <Structure E={E} draft={draft} edit={edit} seg={seg} sel={sel} setSel={setSel} seek={seek} job={job} call={call} pid={pid} />}
              {tab === "note" && <Notes E={E} seg={seg} t={t} sel={sel} seek={seek} call={call} job={job} />}
              {tab === "track" && <Track E={E} seg={seg} call={call} selectLine={selectLine} blockers={blockers} />}
            </div>
          </aside>
        </>}
      </div>
      {newOpen && <NewEp pid={pid} list={list || []} onClose={() => setNewOpen(false)} onMade={r => { setNewOpen(false); loadList(); refresh(); setSp({ e: r.id }); }} />}
    </div></div>
  );
}

// ---------------------------------------------------------------- danh sách tập
function Bin({ list, cur, onPick, onNew }) {
  const [f, setF] = useState("all");
  const L = (list || []).filter(x => f === "all" || (f === "todo" ? !["done"].includes(x.state) || x.notes : x.state === "done"));
  return (
    <nav className="pd-bin">
      <button className="pd-b go wide" onClick={onNew}>＋ Tập mới</button>
      <div className="pd-seg">{[["all", "Tất cả"], ["todo", "Cần làm"], ["done", "Đã xuất"]].map(([k, l]) => <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k)}>{l}</button>)}</div>
      <div className="pd-list">
        {L.map(x => (
          <button key={x.id} className={"pd-ep" + (x.id === cur ? " on" : "")} onClick={() => onPick(x.id)}>
            <span className="th" style={x.scene ? { backgroundImage: `url(${x.scene})` } : {}}>{x.aspect === "9:16" ? "9:16" : ""}</span>
            <span className="tx"><b>{x.title}</b>
              <small><span className={"dot " + ST[x.state][1]} />{ST[x.state][0]} · {x.lines} câu{x.dur ? ` · ${mmss(x.dur)}` : ""}</small>
              <small>{x.notes ? <em>{x.notes} góp ý · </em> : ""}{x.versions ? `v${x.versions} · ` : ""}{x.posted ? "đã đăng · " : ""}{ago(x.updated || x.created)}</small>
            </span>
          </button>))}
        {list && !L.length && <p className="pd-mu">Không có tập nào.</p>}
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------- khung xem trước
function Film({ E, onFilm, w, h }) {
  // iframe vẽ ở đúng cỡ gốc (1920×1080 / 1080×1920) rồi thu lại, để chữ và vị trí y hệt bản xuất
  const k = Math.min(w / E.W, h / E.H);
  return (
    <div className="pd-film" style={{ width: E.W * k, height: E.H * k }}>
      <iframe title="film" src={E.url.film} style={{ width: E.W, height: E.H, transform: `scale(${k})` }} onLoad={e => { const win = e.target.contentWindow; const wait = () => win.setEP ? onFilm(win) : setTimeout(wait, 50); wait(); }} />
    </div>
  );
}
function useBox(ref) {
  const [s, setS] = useState({ w: 0, h: 0 });
  useEffect(() => { if (!ref.current) return; const o = new ResizeObserver(([e]) => setS({ w: e.contentRect.width, h: e.contentRect.height })); o.observe(ref.current); return () => o.disconnect(); }, []);
  return s;
}
function Stage({ view, E, draft, onFilm, playing, play }) {
  const box = useRef(null), { w, h } = useBox(box);
  const [safe, setSafe] = useState(() => mem("pd-safe") === "1");
  const page = E.page || "Trang của bạn", cap = (draft ? draft.caption : E.caption) || E.title;
  const tall = E.H > E.W;
  const PW = Math.min(h * 0.46, w * 0.9), PH = PW * 2.165;   // điện thoại ~390×844
  return (
    <div className="pd-stage" ref={box} onClick={e => { if (e.target === box.current) play(!playing); }}>
      {w > 0 && view === "frame" && <Film E={E} onFilm={onFilm} w={w - 24} h={h - 24} />}
      {w > 0 && view === "feed" && (
        <div className="pd-phone" style={{ width: PW, height: PH }}><div className="scr">
          <div className="fb-top"><b>facebook</b><span>＋ 🔍 💬</span></div>
          <div className="fb-post">
            <div className="fb-hd"><span className="av">{page[0]}</span><span><b>{page}</b><small>Vừa xong · 🌐</small></span><span className="dots">···</span></div>
            <div className="fb-cap">{cap}</div>
            <div className="fb-vid" style={{ aspectRatio: tall ? "4/5" : `${E.W}/${E.H}` }}><Film E={E} onFilm={onFilm} w={PW} h={tall ? PW * 1.25 : PW * E.H / E.W} /></div>
            <div className="fb-rx"><span>👍❤️ 1,2K</span><span>86 bình luận · 240 chia sẻ</span></div>
            <div className="fb-act"><span>👍 Thích</span><span>💬 Bình luận</span><span>↗ Chia sẻ</span></div>
          </div>
          <div className="fb-post ghost"><div className="fb-hd"><span className="av" /><span><b>&nbsp;</b><small>&nbsp;</small></span></div></div>
        </div></div>)}
      {w > 0 && view === "reels" && (
        <div className="pd-phone" style={{ width: PW, height: PH }}><div className="scr reels">
          <div className="rl-vid"><Film E={E} onFilm={onFilm} w={PW} h={PH} /></div>
          <div className="rl-top"><b>Reels</b><span>📷</span></div>
          <div className="rl-side"><span>🤍<small>1,2K</small></span><span>💬<small>86</small></span><span>↗<small>240</small></span><span>···</span></div>
          <div className="rl-bot"><div><span className="av">{page[0]}</span><b>{page}</b><span className="fl">Theo dõi</span></div><p>{cap}</p><small>♫ Âm thanh gốc · {page}</small></div>
          {safe && <><div className="sz top" /><div className="sz bot" /><div className="sz side" /></>}
        </div></div>)}
      {w > 0 && view === "yt" && (
        <div className="pd-yt" style={{ width: Math.min(w - 40, (h - 140) * 16 / 9) }}>
          <div className="yt-vid"><Film E={E} onFilm={onFilm} w={Math.min(w - 40, (h - 140) * 16 / 9)} h={Math.min(w - 40, (h - 140) * 16 / 9) * 9 / 16} /></div>
          <h3>{(draft ? draft.title : E.title)}</h3>
          <div className="yt-ch"><span className="av">{page[0]}</span><span><b>{page}</b><small>10,7 N người đăng ký</small></span><span className="sub">Đăng ký</span></div>
        </div>)}
      {view === "reels" && <label className="pd-safe"><input type="checkbox" checked={safe} onChange={e => { setSafe(e.target.checked); mem("pd-safe", e.target.checked ? "1" : "0"); }} /> Vùng bị che</label>}
      {view === "reels" && !tall && <span className="pd-note">Video ngang trong Reels: Facebook để dải đen trên dưới. Muốn đầy màn hình thì làm bản 9:16.</span>}
    </div>
  );
}

// ---------------------------------------------------------------- dòng thời gian
function Timeline({ E, seg, t, sel, seek, onSel, onNote }) {
  const wrap = useRef(null), wav = useRef(null), { w } = useBox(wrap);
  const [zoom, setZoom] = useState(() => +mem("pd-zoom") || 0);   // 0 = vừa khung; >0 = px mỗi giây
  const pps = zoom || Math.max(4, (w - 20) / Math.max(E.dur, 1)), W = E.dur * pps;
  const x = s => s * pps;
  useEffect(() => {   // làn Giọng: vẽ RMS
    const c = wav.current; if (!c) return; c.width = Math.max(1, Math.round(W)); c.height = 40; const X = c.getContext("2d"); X.clearRect(0, 0, c.width, 40);
    X.fillStyle = "#7c8cff"; const r = E.rms || [];
    for (let px = 0; px < c.width; px++) { const i = Math.floor(px / pps * 30); const v = r[i] || 0; if (v > 0.01) X.fillRect(px, 20 - v * 18, 1, Math.max(1, v * 36)); }
  }, [E.rms, W, pps]);
  useEffect(() => { const el = wrap.current; if (!el || !zoom) return; const px = x(t); if (px < el.scrollLeft + 40 || px > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = px - el.clientWidth / 3; }, [Math.floor(t), zoom]);
  const step = E.dur > 600 ? 60 : E.dur > 120 ? 15 : pps > 60 ? 1 : 5;
  const ticks = []; for (let s = 0; s <= E.dur; s += step) ticks.push(s);
  const click = e => { const r = e.currentTarget.getBoundingClientRect(); seek((e.clientX - r.left) / pps); };
  const drag = e => { if (e.buttons !== 1) return; click(e); };
  return (
    <div className="pd-tl">
      <div className="pd-tlh"><b>Dòng thời gian</b><span className="pd-mu">{seg.length} câu · {mmss(E.dur)}</span><span className="pd-sp" />
        <label className="pd-mu">Phóng <input type="range" min="0" max="200" value={zoom} onChange={e => { setZoom(+e.target.value); mem("pd-zoom", e.target.value); }} /></label>
        <button className="pd-b x" onClick={() => { setZoom(0); mem("pd-zoom", "0"); }}>Vừa khung</button></div>
      <div className="pd-tlg">
        <div className="pd-lanes-lb"><span /><span>Cảnh</span><span>Lời</span><span>Giọng</span><span>Nhạc</span><span>Góp ý</span></div>
        <div className="pd-tlw" ref={wrap}>
          <div className="pd-tli" style={{ width: Math.max(W, 10) }} onMouseDown={click} onMouseMove={drag}>
            <div className="pd-ruler">{ticks.map(s => <span key={s} style={{ left: x(s) }}>{mmss(s)}</span>)}</div>
            <div className={"pd-lane scene" + (sel === "scene" ? " sel" : "")}>{(E.bg || {}).clips && E.bg.clips.length ? (() => { const n = Math.max(1, Math.round(E.dur / (E.bg.cut || 3.2))), w = W / n; return Array.from({ length: n }, (_, i) =>
              <div key={i} className="blk clip" style={{ left: i * w, width: w - 2, backgroundImage: `url(/podcast/_stock/${E.bg.clips[i % E.bg.clips.length]}.jpg)` }} onMouseDown={e => { e.stopPropagation(); onSel("scene"); }} />); })()
              : <div className="blk" style={{ left: 0, width: W, backgroundImage: E.url.scene ? `url(${E.url.scene})` : "none" }} onMouseDown={e => { e.stopPropagation(); onSel("scene"); }}>{E.url.scene ? "" : "Chưa có cảnh"}</div>}</div>
            <div className="pd-lane lines">{seg.map((s, i) => {
              const bad = s.zh != null && s.zh < 0.9, hi = s.hsk && s.hsk.max > 3;
              return <div key={s.id} className={"blk" + (s.id === sel ? " sel" : "") + (!s.ok || s.edited ? " stale" : "") + (bad ? " bad" : "")} style={{ left: x(s.s), width: Math.max(3, x(s.d)) }}
                title={`Câu ${i + 1} · ${mmssd(s.s)} · ${s.h}${!s.ok ? " · chưa đọc giọng" : ""}${bad ? ` · Whisper nghe: ${s.heard}` : ""}${hi ? ` · có từ HSK ${s.hsk.max}` : ""}`}
                onMouseDown={e => { e.stopPropagation(); onSel(s.id); seek(s.s); }}><span>{s.h}</span>{hi && <i className="hsk">{s.hsk.max}</i>}</div>;
            })}</div>
            <div className={"pd-lane voice" + (sel === "voice" ? " sel" : "")} onMouseDown={e => { if (e.shiftKey) { e.stopPropagation(); onSel("voice"); } }}><canvas ref={wav} style={{ width: W, height: 40 }} /></div>
            <div className={"pd-lane music" + (sel === "music" ? " sel" : "")}>{E.music && E.music.file ? <div className="blk" style={{ left: 0, width: W }} onMouseDown={e => { e.stopPropagation(); onSel("music"); }}>♫ {E.music.file} · {Math.round(E.music.vol * 100)}%</div> : <div className="blk off" style={{ left: 0, width: W }} onMouseDown={e => { e.stopPropagation(); onSel("music"); }}>Không nhạc</div>}</div>
            <div className="pd-lane notes">{(E.notes || []).filter(n => n.t != null).map(n => <i key={n.id} className={"pin " + n.st} style={{ left: x(n.t) }} title={`${mmss(n.t)} · ${n.text}`} onMouseDown={e => { e.stopPropagation(); onNote(n); }} />)}</div>
            <div className="pd-ph" style={{ left: x(t) }} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- góp ý nhanh dưới khung
function QuickNote({ E, seg, t, sel, onAdd }) {
  const [tx, setTx] = useState("");
  const i = seg.findIndex((s, k) => t >= s.s - 0.35 && (k === seg.length - 1 || t < seg[k + 1].s - 0.35));
  const tg = sel !== "all" ? sel : i >= 0 ? seg[i].id : "all";
  return (
    <form className="pd-qn" onSubmit={async e => { e.preventDefault(); if (!tx.trim()) return; if (await onAdd(+t.toFixed(2), tg, tx)) setTx(""); }}>
      <span className="pd-mu">{mmss(t)} · {tgtName(tg, seg)}</span>
      <input className="pd-noteinp" placeholder="Góp ý tại giây này… (N)" value={tx} onChange={e => setTx(e.target.value)} />
      <button className="pd-b" disabled={!tx.trim()}>Ghi</button>
    </form>
  );
}

// ---------------------------------------------------------------- Cấu trúc: sửa từng tài nguyên
function Structure({ E, draft, edit, seg, sel, setSel, seek, job, call, pid }) {
  const segBy = Object.fromEntries(seg.map(s => [s.id, s]));
  const selRef = useRef(null);
  useEffect(() => { selRef.current && selRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [sel]);
  const [bulk, setBulk] = useState(null);
  const L = draft.lines;
  const mv = (i, d) => edit(x => { const [a] = x.lines.splice(i, 1); x.lines.splice(i + d, 0, a); });
  return (
    <div className="pd-struct">
      <Sec title="Tập" open={sel === "all"} onClick={() => setSel("all")}>
        <Fld l="Chữ đăng (caption)"><textarea rows={3} value={draft.caption} onChange={e => edit(d => { d.caption = e.target.value; })} placeholder="Câu mở bằng câu hỏi chạm nỗi lòng + 1 dòng học gì…" /></Fld>
        <Fld l="Dòng thương hiệu góc trên"><input value={draft.brand} onChange={e => edit(d => { d.brand = e.target.value; })} /></Fld>
        <div className="pd-row3">
          <Fld l="Lặng đầu (s)"><input type="number" step="0.1" value={draft.lead} onChange={e => edit(d => { d.lead = +e.target.value; })} /></Fld>
          <Fld l="Nghỉ giữa câu (s)"><input type="number" step="0.1" value={draft.gap} onChange={e => edit(d => { d.gap = +e.target.value; })} /></Fld>
          <Fld l="Lặng cuối (s)"><input type="number" step="0.1" value={draft.tail} onChange={e => edit(d => { d.tail = +e.target.value; })} /></Fld>
        </div>
        <p className="pd-mu">Khổ {E.aspect} · {E.W}×{E.H}. Đổi nhịp nghỉ không cần đọc giọng lại, chỉ cần Lưu.</p>
      </Sec>

      <Sec title="Cảnh · nền video" open={sel === "scene"} onClick={() => setSel("scene")} badge={!E.has_scene ? "thiếu" : draft.bg.clips.length ? `${draft.bg.clips.length} clip` : ""}>
        <BgClips E={E} draft={draft} edit={edit} pid={pid} />
        <details className="pd-alt" open={!draft.bg.clips.length && !!E.url.scene}><summary>Hoặc 1 ảnh tĩnh (vẽ / tải lên)</summary>
          <Scene E={E} draft={draft} edit={edit} job={job} call={call} pid={pid} /></details>
      </Sec>

      <Sec title="Giọng đọc" open={sel === "voice"} onClick={() => setSel("voice")} badge={E.stale.length ? `${E.stale.length} chưa đọc` : ""}>
        <Fld l="Giọng (Qwen3-TTS local)"><select value={draft.voice.speaker} onChange={e => edit(d => { d.voice.speaker = e.target.value; })}>{SPEAKERS.map(s => <option key={s}>{s}</option>)}</select></Fld>
        <Fld l="Dặn cách đọc"><textarea rows={3} value={draft.voice.instruct} onChange={e => edit(d => { d.voice.instruct = e.target.value; })} /></Fld>
        <p className="pd-mu">Đổi giọng hoặc lời dặn thì mọi câu đọc lại. Sửa chữ một câu thì chỉ câu đó đọc lại.</p>
        <button className="pd-b" disabled={!!E.running} onClick={() => job("podvoice")}>🎙 Đọc giọng{E.stale.length ? ` ${E.stale.length} câu` : " (đã đủ)"}</button>
      </Sec>

      <Sec title="Nhạc nền" open={sel === "music"} onClick={() => setSel("music")}>
        <Fld l="File (data/podcast/_music)"><select value={draft.music.file} onChange={e => edit(d => { d.music.file = e.target.value; })}><option value="">— không nhạc —</option>{(E.musics || []).map(m => <option key={m}>{m}</option>)}</select></Fld>
        <Fld l={`Âm lượng ${Math.round((draft.music.vol || 0) * 100)}%`}><input type="range" min="0" max="0.3" step="0.005" value={draft.music.vol || 0} onChange={e => edit(d => { d.music.vol = +e.target.value; })} /></Fld>
        <p className="pd-mu">Bản xuất chuẩn hoá cả bài về −16 LUFS. Nghe thử ở đây là gần đúng.</p>
      </Sec>

      <div className="pd-lh"><b>Lời · {L.length} câu</b><span className="pd-sp" />
        <button className="pd-b x" onClick={() => setBulk(L.map(l => `${l.han} | ${l.pin} | ${l.en}`).join("\n"))}>Sửa cả kịch bản</button>
        <button className="pd-b x" onClick={() => edit(d => { d.lines.push({ id: "", han: "新的一句。", pin: "", en: "" }); })}>＋ Câu</button></div>
      {bulk != null && <div className="pd-bulk">
        <p className="pd-mu">Mỗi dòng: <code>中文 | pinyin | English</code>. Bỏ trống pinyin thì máy tự điền. Câu giữ nguyên chữ không phải đọc lại.</p>
        <textarea rows={12} value={bulk} onChange={e => setBulk(e.target.value)} />
        <div className="pd-row"><button className="pd-b go" onClick={() => {
          const old = Object.fromEntries(L.map(l => [l.han, l]));
          const rows = bulk.split("\n").filter(r => /[一-鿿]/.test(r)).map(r => { const p = r.split("|").map(s => s.trim()); const o = old[p[0]]; return { id: o ? o.id : "", han: p[0], pin: p.length >= 3 ? p[1] : "", en: p.length >= 3 ? p[2] : p[1] || "" }; });
          edit(d => { d.lines = rows; }); setBulk(null);
        }}>Áp dụng</button><button className="pd-b x" onClick={() => setBulk(null)}>Huỷ</button></div>
      </div>}
      <ol className="pd-lines">
        {L.map((l, i) => {
          const s = segBy[l.id] || {}, on = sel === l.id, stale = !s.ok || s.h !== l.han || !l.id;
          return (
            <li key={l.id || "n" + i} ref={on ? selRef : null} className={"pd-ln" + (on ? " on" : "") + (stale ? " stale" : "")} onClick={() => { if (!on) { setSel(l.id); s.s != null && seek(s.s - 0.3); } }}>
              <div className="pd-lnh"><span className="n">{i + 1}</span><span className="tm">{s.s != null ? mmss(s.s) : "mới"}</span><span className="hz">{l.han}</span>
                {stale && <i className="tag w">chưa đọc</i>}{s.zh != null && s.zh < 0.9 && <i className="tag b" title={"Whisper nghe: " + s.heard}>nghe lệch</i>}{s.hsk && s.hsk.max > 3 && <i className="tag o">HSK {s.hsk.max}</i>}</div>
              {on && <div className="pd-lnb" onClick={e => e.stopPropagation()}>
                <Fld l="Chữ Hán"><input className="hzi" value={l.han} onChange={e => edit(d => { d.lines[i].han = e.target.value; })} /></Fld>
                <Fld l={<>Pinyin <Pin s={l.pin} /></>}><input value={l.pin} onChange={e => edit(d => { d.lines[i].pin = e.target.value; })} placeholder="Để trống: máy tự điền khi lưu" /></Fld>
                <Fld l="Tiếng Anh"><input value={l.en} onChange={e => edit(d => { d.lines[i].en = e.target.value; })} /></Fld>
                <div className="pd-row3"><Fld l="Nghỉ sau câu (s)"><input type="number" step="0.1" placeholder={String(draft.gap)} value={l.gap ?? ""} onChange={e => edit(d => { if (e.target.value === "") delete d.lines[i].gap; else d.lines[i].gap = +e.target.value; })} /></Fld>
                  <Fld l="Giọng dài"><span className="pd-ro">{s.d ? s.d.toFixed(2) + "s" : "–"}</span></Fld><Fld l="HSK"><span className="pd-ro">{s.hsk ? s.hsk.words.map(([w, lv]) => <span key={w + Math.random()} className={"hw l" + (lv || 9)} title={lv ? `HSK ${lv}` : "ngoài HSK"}>{w}</span>) : "–"}</span></Fld></div>
                {s.heard != null && <p className={"pd-heard" + (s.zh < 0.9 ? " bad" : "")}>Whisper nghe: <b>{s.heard || "(không nghe ra)"}</b>{s.zh != null && ` · khớp ${Math.round(s.zh * 100)}%`}</p>}
                <div className="pd-row">
                  <button className="pd-b x" disabled={i === 0} onClick={() => mv(i, -1)}>↑</button><button className="pd-b x" disabled={i === L.length - 1} onClick={() => mv(i, 1)}>↓</button>
                  <button className="pd-b x" onClick={() => edit(d => { d.lines.splice(i + 1, 0, { id: "", han: "", pin: "", en: "" }); })}>＋ chèn sau</button>
                  <span className="pd-sp" /><button className="pd-b x del" onClick={() => edit(d => { d.lines.splice(i, 1); })}>Xoá</button>
                </div>
              </div>}
            </li>);
        })}
      </ol>
    </div>
  );
}
// Nền video kiểu 早安电台 (07/12/2026): anh chọn clip trên Pinterest → kho chung data/podcast/_stock → mỗi tập chọn vài clip, máy cắt ~3 giây/cảnh, xoay vòng cho đủ dài.
function BgClips({ E, draft, edit, pid }) {
  const [stock, setStock] = useState(null), [links, setLinks] = useState(""), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const Q = "p=" + encodeURIComponent(pid);
  useEffect(() => { api(`/api/podcast?${Q}&stock=1`).then(r => { if (!r.error) setStock(r.stock); }); }, [pid]);
  const by = Object.fromEntries((stock || []).map(m => [m.id, m]));
  const C = draft.bg.clips, cut = draft.bg.cut || 3.2, lay = draft.layout || {}, tall = E.H > E.W;
  const n = Math.max(1, Math.round(E.dur / cut)), saved = JSON.stringify(((E.bg || {}).clips) || []) === JSON.stringify(C) && ((E.bg || {}).cut || 3.2) === cut;
  const toggle = id => edit(d => { const i = d.bg.clips.indexOf(id); if (i < 0) d.bg.clips.push(id); else d.bg.clips.splice(i, 1); if (!d.layout.style) d.layout.style = "radio"; });
  const mv = (i, k) => edit(d => { const [a] = d.bg.clips.splice(i, 1); d.bg.clips.splice(i + k, 0, a); });
  const add = async () => {
    setBusy(true); const r = await api("/api/pod_stock_add?" + Q, { links }); setBusy(false);
    if (r.error) return toast(r.error, { err: 1 });
    setStock(r.stock);
    if (r.added.length) { edit(d => { r.added.forEach(id => { if (!d.bg.clips.includes(id)) d.bg.clips.push(id); }); if (!d.layout.style) d.layout.style = "radio"; }); setLinks(""); toast(`Đã thêm ${r.added.length} clip · bấm Lưu (⌘S) để ghép nền`); }
    if (r.errors.length) toast("Không tải được: " + r.errors.join(" · "), { err: 1 });
  };
  const del = async m => { if (!(await ask({ title: "Xoá clip này khỏi kho?", body: "Tập đang dùng clip này sẽ mất cảnh đó.", yes: "Xoá", danger: 1 }))) return; const r = await api("/api/pod_stock_del?" + Q, { id: m.id }); if (!r.error) { setStock(r.stock); edit(d => { d.bg.clips = d.bg.clips.filter(x => x !== m.id); }); } };
  const pool = (stock || []).filter(m => all || !C.includes(m.id));
  const odd = m => m && (tall ? m.w > m.h : m.h > m.w);
  return (<>
    <Fld l="Kiểu chữ"><div className="pd-seg sm">{[["radio", "Radio · chữ dưới (早安电台)"], ["", "Giữa khung + sóng âm"]].map(([k, l]) => <button type="button" key={k || "c"} className={(lay.style || "") === k ? "on" : ""} onClick={() => edit(d => { if (k) d.layout.style = k; else delete d.layout.style; })}>{l}</button>)}</div></Fld>
    <div className="pd-sub">Clip của tập · {C.length} clip → {n} cảnh × {cut.toFixed(1)}s{!saved && <i className="tag w">chưa lưu · ⌘S để ghép</i>}</div>
    {C.length ? <div className="pd-clips">{C.map((id, i) => { const m = by[id]; return (
      <div key={id} className={"pd-clip" + (odd(m) ? " odd" : "")} title={m ? `${m.title || "pin " + id} · ${m.w}×${m.h} · ${Math.round(m.dur)}s` : id}>
        <img src={`/podcast/_stock/${id}.jpg`} alt="" /><i>{i + 1}</i>{odd(m) && <em>{tall ? "ngang" : "dọc"}</em>}
        <span className="ops"><button type="button" disabled={!i} onClick={() => mv(i, -1)}>←</button><button type="button" disabled={i === C.length - 1} onClick={() => mv(i, 1)}>→</button><button type="button" onClick={() => toggle(id)}>×</button></span>
      </div>); })}</div> : <p className="pd-mu">Chưa có clip. Dán link Pinterest bên dưới, hoặc bấm clip trong kho.</p>}
    <Fld l={`Mỗi cảnh ${cut.toFixed(1)} giây (mẫu ~3 giây)`}><input type="range" min="1.5" max="8" step="0.1" value={cut} onChange={e => edit(d => { d.bg.cut = +e.target.value; })} /></Fld>
    {C.length > 1 && <div className="pd-row"><button type="button" className="pd-b x" onClick={() => edit(d => { d.bg.clips.sort(() => Math.random() - 0.5); })}>🔀 Xáo thứ tự</button>
      <span className="pd-mu">{C.length < n ? `Ít clip hơn cảnh: clip lặp lại nhưng lấy đoạn khác.` : ""}</span></div>}
    <div className="pd-sub">Thêm từ Pinterest</div>
    <textarea className="pd-links" rows={3} value={links} onChange={e => setLinks(e.target.value)} placeholder={"Dán link pin video, mỗi dòng 1 link\nhttps://www.pinterest.com/pin/123…/  ·  https://pin.it/…"} />
    <div className="pd-row"><button type="button" className="pd-b go" disabled={busy || !links.trim()} onClick={add}>{busy ? "Đang tải…" : "⤓ Tải vào kho + thêm vào tập"}</button></div>
    <div className="pd-sub">Kho nền · {(stock || []).length} clip<span className="pd-sp" /><label className="pd-chk sm"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> hiện cả clip đã chọn</label></div>
    {stock == null ? <p className="pd-mu">Đang tải…</p> : !pool.length ? <p className="pd-mu">{stock.length ? "Đã dùng hết clip trong kho." : "Kho trống."}</p> :
      <div className="pd-clips pool">{pool.map(m => (
        <button type="button" key={m.id} className={"pd-clip pick" + (C.includes(m.id) ? " on" : "") + (odd(m) ? " odd" : "")} onClick={() => toggle(m.id)} title={`${m.title || "pin " + m.id}${m.by ? " · " + m.by : ""} · ${m.w}×${m.h} · ${Math.round(m.dur)}s · bấm để ${C.includes(m.id) ? "bỏ" : "thêm"}`}>
          <img src={m.thumb} alt="" loading="lazy" /><small>{Math.round(m.dur)}s{odd(m) ? (tall ? " · ngang" : " · dọc") : ""}</small>
          <span className="del" role="button" title="Xoá khỏi kho" onClick={e => { e.stopPropagation(); del(m); }}>×</span>
        </button>))}</div>}
    <p className="pd-mu">Clip {tall ? "ngang" : "dọc"} sẽ bị cắt nhiều khi lấp khung {E.aspect}. Nhạc của clip bị bỏ, chỉ giữ hình. Clip Pinterest là của người khác: nên chọn cảnh chung chung (phố, cây, mưa, quán), không có mặt người rõ hay chữ/logo.</p>
  </>);
}
function Scene({ E, draft, edit, job, call, pid }) {
  const [prompt, setPrompt] = useState((E.scene && E.scene.prompt) || ""), [seed, setSeed] = useState((E.scene && E.scene.seed) || 7);
  const [old, setOld] = useState(null);
  useEffect(() => { setPrompt((E.scene && E.scene.prompt) || ""); setSeed((E.scene && E.scene.seed) || 7); }, [E.scene && E.scene.v]);
  const lay = draft.layout || {}, tall = E.H > E.W;
  const up = async f => { const r = await api(`/api/pod_scene_up?p=${encodeURIComponent(pid)}&e=${encodeURIComponent(E.id)}`, f); if (r.error) return toast(r.error, { err: 1 }); call("pod_scene", {}); toast("Đã thay cảnh"); };
  return (<>
    {E.url.scene && <img className="pd-scimg" src={E.url.scene} alt="" />}
    <Fld l="Mô tả cảnh (tiếng Anh, Z-Image vẽ local)"><textarea rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} /></Fld>
    <div className="pd-row">
      <label className="pd-mu">seed <input type="number" className="sm" value={seed} onChange={e => setSeed(+e.target.value)} /></label>
      <button className="pd-b x" onClick={() => setSeed(Math.floor(Math.random() * 9999))} title="Đổi seed = cùng mô tả, khác bố cục">🎲</button>
      <span className="pd-sp" />
      <button className="pd-b" disabled={!!E.running || !prompt.trim()} onClick={async () => { if (await call("pod_scene", { prompt, seed })) job("podscene"); }}>🖌 Vẽ cảnh</button>
      <label className="pd-b">⤒ Tải ảnh<input type="file" accept="image/*" hidden onChange={e => e.target.files[0] && up(e.target.files[0])} /></label>
    </div>
    <div className="pd-row"><button className="pd-b x" onClick={async () => { const r = await api(`/api/podcast?p=${encodeURIComponent(pid)}&e=${encodeURIComponent(E.id)}&scenes=1`); setOld(r.scenes || []); }}>Cảnh cũ…</button></div>
    {old && <div className="pd-olds">{old.length ? old.map(u => <img key={u} src={u} alt="" title="Dùng lại cảnh này" onClick={async () => { if (await call("pod_scene_restore", { name: u.split("/").pop() })) setOld(null); }} />) : <span className="pd-mu">Chưa có cảnh cũ.</span>}</div>}
    <div className="pd-sub">Vị trí chữ</div>
    <Fld l={`Ngang ${Math.round((lay.tx ?? (tall ? 0.47 : 0.61)) * 100)}%`}><input type="range" min="0.2" max="0.8" step="0.01" value={lay.tx ?? (tall ? 0.47 : 0.61)} onChange={e => edit(d => { d.layout.tx = +e.target.value; })} /></Fld>
    <Fld l={`Dọc ${Math.round((lay.ty ?? (tall ? 0.36 : 0.31)) * 100)}%`}><input type="range" min={tall ? 0.18 : 0.15} max={tall ? 0.62 : 0.6} step="0.01" value={lay.ty ?? (tall ? 0.36 : 0.31)} onChange={e => edit(d => { d.layout.ty = +e.target.value; })} /></Fld>
    <label className="pd-chk"><input type="checkbox" checked={!!lay.glow} onChange={e => edit(d => { d.layout.glow = e.target.checked ? [0.24, 0.44] : undefined; if (!e.target.checked) delete d.layout.glow; })} /> Đèn thở (ánh vàng nhấp nháy nhẹ)</label>
    {lay.glow && <div className="pd-row3">
      <Fld l={`Đèn ngang ${Math.round(lay.glow[0] * 100)}%`}><input type="range" min="0" max="1" step="0.01" value={lay.glow[0]} onChange={e => edit(d => { d.layout.glow = [+e.target.value, d.layout.glow[1]]; })} /></Fld>
      <Fld l={`Đèn dọc ${Math.round(lay.glow[1] * 100)}%`}><input type="range" min="0" max="1" step="0.01" value={lay.glow[1]} onChange={e => edit(d => { d.layout.glow = [d.layout.glow[0], +e.target.value]; })} /></Fld>
    </div>}
  </>);
}

// ---------------------------------------------------------------- Góp ý
function Notes({ E, seg, t, sel, seek, call, job }) {
  const [f, setF] = useState("todo");
  const N = [...(E.notes || [])].sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9)).filter(n => f === "all" || (f === "todo" ? n.st !== "ok" : n.st === "ok"));
  const nOpen = (E.notes || []).filter(n => n.st === "open").length, nFix = (E.notes || []).filter(n => n.st === "fixed").length;
  return (
    <div className="pd-notes">
      <QuickNote E={E} seg={seg} t={t} sel={sel} onAdd={(tt, tg, tx) => call("pod_note_add", { t: tt, target: tg, text: tx })} />
      <div className="pd-row">
        <div className="pd-seg sm">{[["todo", "Chưa xong"], ["ok", "Đã ổn"], ["all", "Tất cả"]].map(([k, l]) => <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k)}>{l}</button>)}</div>
        <span className="pd-sp" />
        <button className="pd-b go" disabled={!nOpen || !!E.running} title="Claude đọc góp ý mở, sửa lời / cảnh / nhạc, rồi tự đọc lại giọng câu đổi" onClick={() => job("podfix")}>✨ Claude sửa {nOpen || ""}</button>
      </div>
      <p className="pd-mu">Vòng duyệt: bạn ghi góp ý (Mở) → bạn tự sửa hoặc bấm Claude sửa (Đã sửa) → bạn xem lại, bấm Ổn. Còn góp ý Mở / Đã sửa thì chưa xuất được.{nFix ? ` ${nFix} góp ý chờ bạn xem lại.` : ""}</p>
      <ul className="pd-nl">
        {N.map(n => (
          <li key={n.id} className={"pd-n " + n.st}>
            <div className="pd-nh">
              {n.t != null ? <button className="tm" onClick={() => seek(n.t)}>{mmssd(n.t)}</button> : <span className="tm">–</span>}
              <span className="tg">{tgtName(n.target, seg)}</span><span className={"st " + NST[n.st][1]}>{NST[n.st][0]}</span><span className="pd-sp" /><small className="pd-mu">{ago(n.at)}</small>
            </div>
            <p>{n.text}</p>
            {n.reply && <p className="rp">↳ {n.reply}</p>}
            <div className="pd-row">
              {n.st !== "ok" && <button className="pd-b x ok" onClick={() => call("pod_note_set", { id: n.id, st: "ok" })}>✓ Ổn</button>}
              {n.st === "open" && <button className="pd-b x" onClick={() => call("pod_note_set", { id: n.id, st: "fixed", reply: "Bạn tự sửa" })}>Đã tự sửa</button>}
              {n.st !== "open" && <button className="pd-b x" onClick={() => call("pod_note_set", { id: n.id, st: "open" })}>Chưa ổn</button>}
              <span className="pd-sp" /><button className="pd-b x del" onClick={async () => { if (await ask({ title: "Xoá góp ý này?", yes: "Xoá", danger: 1 })) call("pod_note_set", { id: n.id, st: "del" }); }}>Xoá</button>
            </div>
          </li>))}
        {!N.length && <p className="pd-mu">{f === "todo" ? "Không còn góp ý nào chờ. Xem lại một lượt rồi Duyệt & xuất MP4." : "Trống."}</p>}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- Theo dõi
function Track({ E, seg, call, selectLine, blockers }) {
  const [P, setP] = useState(E.posted || {}); const [vid, setVid] = useState(null);
  useEffect(() => setP(E.posted || {}), [E.id]);
  const steps = [
    ["Kịch bản", seg.length > 0, `${seg.length} câu`],
    ["Giọng", seg.length > 0 && !E.stale.length, E.stale.length ? `${E.stale.length} câu chưa đọc` : "đủ"],
    ["Cảnh", !!E.has_scene, (E.bg || {}).clips && E.bg.clips.length ? `${E.bg.clips.length} clip nền` : E.url.scene ? "ảnh" : "thiếu"],
    ["Duyệt", !(E.notes || []).some(n => n.st !== "ok") && ["approved", "rendering", "done"].includes(E.state) || (E.versions || []).length > 0, `${(E.notes || []).filter(n => n.st !== "ok").length} góp ý chờ`],
    ["Xuất MP4", (E.versions || []).length > 0, (E.versions || []).length ? `v${E.versions.length}` : "chưa"],
    ["Đăng", !!(E.posted || {}).url, (E.posted || {}).url ? "có link" : "chưa"],
  ];
  const hskBad = seg.filter(s => s.hsk && s.hsk.max > 3), heardBad = seg.filter(s => s.zh != null && s.zh < 0.9), long = seg.filter(s => [...s.h].filter(c => /[一-鿿]/.test(c)).length > 12);
  const lv = {}; seg.forEach(s => (s.hsk ? s.hsk.words : []).forEach(([, l]) => { const k = l ? (l > 6 ? "7–9" : String(l)) : "ngoài"; lv[k] = (lv[k] || 0) + 1; }));
  const tot = Object.values(lv).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="pd-track">
      <div className="pd-steps">{steps.map(([l, ok, s], i) => <div key={l} className={"st" + (ok ? " ok" : "")}><i>{ok ? "✓" : i + 1}</i><b>{l}</b><small>{s}</small></div>)}</div>
      {blockers.length > 0 && <p className="pd-warn">Chưa xuất được: {blockers.join(" · ")}</p>}

      <div className="pd-sub">Kiểm chất lượng (máy)</div>
      <div className="pd-qa">
        <div><b>{mmss(E.dur)}</b><small>độ dài</small></div><div><b>{seg.length ? (seg.reduce((a, s) => a + s.d, 0) / seg.length).toFixed(1) : "–"}s</b><small>giọng TB / câu</small></div>
        <div className={heardBad.length ? "bad" : ""}><b>{heardBad.length}</b><small>câu Whisper nghe lệch</small></div><div className={hskBad.length ? "warn" : ""}><b>{hskBad.length}</b><small>câu có từ trên HSK 3</small></div>
      </div>
      <div className="pd-hskbar">{["1", "2", "3", "4", "5", "6", "7–9", "ngoài"].filter(k => lv[k]).map(k => <span key={k} className={"l" + k[0]} style={{ flex: lv[k] }} title={`HSK ${k}: ${lv[k]} từ`}>{lv[k] / tot > 0.06 ? `HSK${k}` : ""}</span>)}</div>
      {[...heardBad.map(s => [s, `Whisper nghe «${s.heard}»`]), ...hskBad.map(s => [s, `từ HSK ${s.hsk.max}: ${s.hsk.words.filter(w => (w[1] || 9) > 3).map(w => w[0]).join(", ")}`]), ...long.map(s => [s, "câu dài > 12 chữ"])].map(([s, why], k) =>
        <button key={k} className="pd-qi" onClick={() => selectLine(s.id)}><span className="hz">{s.h}</span><small>{why}</small></button>)}
      <p className="pd-mu">Máy không chấm được câu có tự nhiên hay không. Tuần đầu nên nhờ người bản xứ đọc cả kịch bản một lượt, ghi góp ý vào đây.</p>

      <div className="pd-sub">Phiên bản đã xuất</div>
      {(E.versions || []).length ? [...E.versions].reverse().map(v => (
        <div key={v.n} className="pd-ver"><b>v{v.n}</b><span>{new Date(v.at * 1000).toLocaleString("vi-VN")} · {mmss(v.dur)} · {v.lines} câu{v.took ? ` · xuất ${Math.round(v.took / 60)} phút` : ""}</span>
          <button className="pd-b x" onClick={() => setVid(vid === v.n ? null : v.n)}>{vid === v.n ? "Đóng" : "▶ Xem"}</button>
          {vid === v.n && <video src={E.url.film.replace(/film\.html.*$/, "") + v.file} controls autoPlay />}</div>))
        : <p className="pd-mu">Chưa xuất bản nào. Bản xuất chép ra thư mục thành phẩm/Podcast Studio.</p>}

      <div className="pd-sub">Sau khi đăng</div>
      <Fld l="Link bài"><input value={P.url || ""} onChange={e => setP({ ...P, url: e.target.value })} placeholder="https://facebook.com/…" /></Fld>
      <div className="pd-row3">
        {[["views", "Lượt xem"], ["reach", "Người tiếp cận"], ["avg_watch", "Xem TB (giây)"], ["shares", "Chia sẻ"], ["comments", "Bình luận"]].map(([k, l]) =>
          <Fld key={k} l={l}><input type="number" value={P[k] ?? ""} onChange={e => setP({ ...P, [k]: e.target.value === "" ? null : +e.target.value })} /></Fld>)}
      </div>
      {P.avg_watch != null && E.dur ? <p className="pd-mu">Người xem nghe trung bình <b>{Math.round(P.avg_watch / E.dur * 100)}%</b> tập. Trên ~60 giây là có nhóm chịu nghe dài.</p> : null}
      <button className="pd-b" onClick={() => call("pod_posted", P)}>Lưu số</button>

      <div className="pd-sub">Nhật ký</div>
      <ul className="pd-log">{[...(E.log || [])].reverse().slice(0, 80).map((l, i) => <li key={i} className={l.kind}><small>{ago(l.at)}</small>{l.msg}</li>)}</ul>
    </div>
  );
}

// ---------------------------------------------------------------- tập mới
function NewEp({ pid, list, onClose, onMade }) {
  const [title, setTitle] = useState(""), [aspect, setAspect] = useState("16:9"), [script, setScript] = useState(""), [copy, setCopy] = useState(""), [busy, setBusy] = useState(false);
  const tmr = new Date(Date.now() + 86400000), iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const [greet, setGreet] = useState("morning"), [date, setDate] = useState(iso(tmr)), [bgFrom, setBgFrom] = useState("rand"), [stock, setStock] = useState([]);
  useEffect(() => { api(`/api/podcast?p=${encodeURIComponent(pid)}&stock=1`).then(r => { if (!r.error) setStock(r.stock); }); }, [pid]);
  const clips = () => { if (bgFrom === "rand") return [...stock].sort(() => Math.random() - 0.5).slice(0, 8).map(m => m.id); const src = list.find(x => x.id === bgFrom); return src ? (src.clips || []) : []; };
  const n = script.split("\n").filter(r => /[一-鿿]/.test(r)).length;
  return (
    <div className="pd-modal" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <form className="pd-dlg" onSubmit={async e => { e.preventDefault(); setBusy(true); const r = await api("/api/pod_create?p=" + encodeURIComponent(pid), { title, aspect, script, copy_scene: copy, date: greet ? date : "", greet, clips: bgFrom ? clips() : [] }); setBusy(false); if (r.error) return toast(r.error, { err: 1 }); onMade(r); }}>
        <h3>Tập podcast mới</h3>
        <Fld l="Tên tập"><input autoFocus required value={title} onChange={e => setTitle(e.target.value)} placeholder="It's okay to be slow" /></Fld>
        <Fld l="Khổ"><div className="pd-seg sm">{[["16:9", "16:9 · podcast / YouTube"], ["9:16", "9:16 · Reels / Shorts"]].map(([k, l]) => <button type="button" key={k} className={aspect === k ? "on" : ""} onClick={() => setAspect(k)}>{l}</button>)}</div></Fld>
        <Fld l={`Kịch bản · ${n} câu`}><textarea rows={10} value={script} onChange={e => setScript(e.target.value)} placeholder={"晚上好，你今天累吗？ | wǎn shang hǎo, nǐ jīn tiān lèi ma? | Good evening. Are you tired today?\n别人都走得很快。 | | Everyone else seems to move so fast."} /></Fld>
        <p className="pd-mu">Mỗi dòng 1 câu: <code>中文 | pinyin | English</code>, pinyin để trống thì máy tự điền.{greet ? " Câu chào theo ngày máy tự thêm lên đầu, không cần viết." : " Câu đầu nên là câu chào."}</p>
        <div className="pd-row3"><Fld l="Lời chào mở đầu"><select value={greet} onChange={e => setGreet(e.target.value)}><option value="morning">早安 · Good morning</option><option value="noon">午安 · Good afternoon</option><option value="evening">晚安 · Good night</option><option value="">Không chào theo ngày</option></select></Fld>
          {greet && <Fld l="Ngày đăng (câu mở + thẻ ngày)"><input type="date" value={date} onChange={e => setDate(e.target.value)} /></Fld>}</div>
        <Fld l="Nền video"><select value={bgFrom} onChange={e => setBgFrom(e.target.value)}><option value="rand">8 clip ngẫu nhiên trong kho ({stock.length} clip)</option>{list.filter(x => (x.clips || []).length).map(x => <option key={x.id} value={x.id}>Dùng clip của: {x.title}</option>)}<option value="">Không, dùng ảnh tĩnh</option></select></Fld>
        <Fld l="Cảnh ảnh tĩnh"><select value={copy} onChange={e => setCopy(e.target.value)}><option value="">Vẽ cảnh mới sau</option>{list.filter(x => x.scene).map(x => <option key={x.id} value={x.id}>Chép cảnh của: {x.title}</option>)}</select></Fld>
        <div className="pd-row"><span className="pd-sp" /><button type="button" className="pd-b x" onClick={onClose}>Huỷ</button><button className="pd-b go" disabled={busy || !title.trim()}>{busy ? "Đang tạo…" : "Tạo tập"}</button></div>
      </form>
    </div>
  );
}

const Sec = ({ title, open, onClick, badge, children }) => (
  <section className={"pd-sec" + (open ? " open" : "")}><button className="pd-sech" onClick={onClick}><b>{title}</b>{badge && <i className="tag w">{badge}</i>}<span className="pd-sp" /><span className="ar">{open ? "▾" : "▸"}</span></button>{open && <div className="pd-secb">{children}</div>}</section>
);
const Fld = ({ l, children }) => <label className="pd-fld"><span>{l}</span>{children}</label>;
