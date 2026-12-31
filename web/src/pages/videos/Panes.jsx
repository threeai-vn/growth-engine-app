// Các bước phụ ở cột phải khung điện thoại: ① Làm bài (dựng → xuất video), Phân tích, Tệp, Phiên bản.
import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { useV } from "./ctx.js";
import { PICK, LS, autoRender, buildLabel, buildMode, cl, date, dt, fmt, fmtPick, musItems, musPick, tfmt } from "./util.js";

const Kb = () => <kbd>⏎</kbd>;
function Seg({ items, cur, dis, onPick }) {
  return <div className="opt">{items.map(([val, lab, tip]) => <button key={val} type="button" className={val === cur ? "on" : ""} title={tip || undefined} disabled={dis} onClick={() => onPick(val)}>{lab}</button>)}</div>;
}
function Sub({ id, k, title, state, children }) {
  return <details className="sub" open={!!PICK.open[k + id]} onToggle={e => { PICK.open[k + id] = e.currentTarget.open; }}><summary><b>{title}</b><span className="meta">{state}</span></summary><div className="subb">{children}</div></details>;
}

// CHÍNH: 1 thẻ to cho việc kế tiếp (Dựng → Xuất video → Xong). PHỤ: các việc còn lại gập thành 1 dòng, mở ra khi cần làm lại.
export function ActPane({ k, s, busy, goTab }) {
  const { pid, act, oops, refreshState, poll, SR } = useV();
  const [, bump] = useState(0);
  const fm = s.formats || [], mode = buildMode(k, s, pid), fsel = fmtPick(k, s, pid), fname = (fm.find(f => f.id === fsel) || {}).name || "";
  const stage = !s.cloned ? "build" : !s.rendered ? "render" : "done";
  const head = (n, t) => <div className="hh"><span className="n">{n}</span><b>{t}</b>{busy && <span className="rn">đang chạy…</span>}</div>;
  const pick = (g, val) => { if (g === "mode") { PICK.mode[k] = val; LS.set("rr-mode-" + pid, val); } if (g === "fmt") { PICK.fmt[k] = val; LS.set("rr-fmt-" + pid, val); } if (g === "mus") PICK.mus[k] = val; bump(x => x + 1); };
  const build = () => mode === "remix" ? act("ideas", k) : act("auto", k, fmtPick(k, s, pid), autoRender(pid) ? 1 : 0);
  const unidea = async i => { if (i === "all" && !window.confirm("Xoá tất cả gợi ý của reel này?")) return;
    const r = await api(`/api/unidea?key=${encodeURIComponent(k)}&i=${i}`, true); if (r.error) return oops(r.error); await refreshState([k]); poll(); };
  const remix = async i => { if (s.cloned && !window.confirm("Dựng ý biến tấu này? Bản đang có vẫn nằm trong Phiên bản.")) return;
    const r = await api(`/api/remix?key=${encodeURIComponent(k)}&i=${i}`, true); if (r.error) oops(r.error); poll(); };
  const renderGo = async () => { const m = musPick(k, s);
    let cc = {}; try { cc = await fetch(cl(k, "content.json")).then(r => r.json()); } catch {}
    if (m === "orig" && (cc.speech || []).length && !window.confirm("Video mẫu có lời nói: dùng lại âm thanh gốc sẽ có cả giọng đó. Vẫn xuất video?")) return;
    act("render", k, m); };
  const ideas = mode === "remix" && (s.ideas || []).length > 0 && <div>
    <div className="ideas">{s.ideas.map((x, i) => <div key={i} className="idea"><div className="hd"><b>{x.ten || ""}</b>{x.kieu && <span className="tg2" style={{ color: "var(--accent)", borderColor: "var(--accent)" }}>{x.kieu}</span>}<span className="tg2">{x.tu_khoa || ""}</span><span className="meta">{String(x.dur || "")}s</span></div>
      <div><span className="meta">Hook:</span> {x.an_du_hook || ""}</div>
      <div className="wh">{(x.thi_tham || []).map((w, j) => <i key={j}>{w}</i>)}</div>
      <div><span className="meta">Chốt:</span> <b style={{ color: "var(--accent)" }}>{x.cau_chot || ""}</b></div>
      <details><summary className="meta">Chi tiết · {(x.canh || []).length} cảnh</summary>
        <div><span className="meta">Minh:</span> {x.phe_tot || ""}</div><div><span className="meta" style={{ color: "var(--v-bad)" }}>Phản diện:</span> {x.phe_xau || ""}</div><div><span className="meta">Lật:</span> {x.lat_nguoc || ""}</div>
        {(x.canh || []).map((cc, j) => <div key={j} className="meta">{cc.t || ""}: {cc.hinh || ""} — <span style={{ color: "var(--text)" }}>{cc.chu || ""}</span></div>)}
        {x.bam_goc && <div className="meta">↳ Bám gốc: {x.bam_goc}</div>}<div className="meta">{x.vi_sao || ""}</div></details>
      <div className="ia"><button className="btn" disabled={busy} onClick={() => remix(i)}>Dựng ý này</button><button className="btn ghost" disabled={busy} title="Xoá gợi ý này" onClick={() => unidea(i)}>🗑</button></div></div>)}</div>
    <a href="#" className="meta" onClick={e => { e.preventDefault(); if (!busy) unidea("all"); }}>🗑 Xoá tất cả gợi ý</a></div>;
  // Khối Dựng gọn (anh dặn 23/11/2026): lựa chọn hiện sẵn, không gập "Tuỳ chỉnh"; mỗi lựa chọn 1 hàng nhãn trái + nút; thời gian nằm trong nút Dựng.
  const short = f => (f.short || f.name || "").replace(/^.*\((.+)\)\s*$/, "$1");
  const buildCtl = hero => { const go = hero && !(mode === "remix" && (s.ideas || []).length), ar = autoRender(pid);
    const lbl = mode === "remix" ? ((s.ideas || []).length ? "🎯 Gợi ý 3 ý khác" : "🎯 Gợi ý 3 ý biến tấu") : s.cloned ? "⚡ Dựng lại" : "⚡ Dựng video";
    const eta = mode === "remix" ? "~1 phút" : `~2–4 phút${s.extracted ? "" : " · đọc mẫu trước"}`;
    return <>
      <div className="bopt">
        <span>Cách</span><Seg items={[["clone", "⚡ Theo mẫu", "Dựng lại đúng cấu trúc video mẫu"], ["remix", "🎯 Biến tấu", "Máy gợi ý 3 ý tưởng mới, bạn chọn 1 để dựng"]]} cur={mode} dis={busy} onPick={v => pick("mode", v)} />
        {fm.length > 0 && mode === "clone" && <><span>Dạng</span><Seg items={fm.map(f => [f.id, short(f), `${f.name}${f.skill ? " · " + f.skill : ""}`])} cur={fsel} dis={busy} onPick={v => pick("fmt", v)} /></>}
        {mode === "clone" && <><span>Xong thì</span><Seg items={[["1", "▶ Xuất video luôn", "Dựng xong tự xuất video có tiếng, vào thẳng Chờ duyệt"], ["0", "Dừng ở bản nháp", "Xem bản nháp trước, bấm Xuất video sau"]]} cur={ar ? "1" : "0"} dis={busy}
          onPick={v => { LS.set("rr-thenrd-" + pid, v); bump(x => x + 1); }} /></>}
      </div>
      <button className={"btn bgo " + (go ? "go" : "ghost")} id="b-build" disabled={busy} onClick={build}><span>{lbl}</span><small>{eta}</small>{go && <Kb />}</button>
      {ideas}
    </>; };
  const src = s.src || {};
  const renderCtl = hero => <>
    <div className="fld"><span>Âm thanh</span><Seg items={musItems(s)} cur={musPick(k, s)} dis={busy} onPick={v => pick("mus", v)} /></div>
    <button className={"btn " + (hero ? "go" : "ghost")} id="b-rd" disabled={!(s.cloned && !busy)} onClick={renderGo}>▶ {s.rendered ? "Xuất lại video" : "Xuất video"}{hero && <Kb />}</button>
    <div className="meta">Reel này: {src.planned ? "bài từ kế hoạch, không có video mẫu" : src.audio ? "có video mẫu" : "không có tiếng gốc"} · {src.speech ? "có lời nói gốc" : "không có lời nói gốc"}{src.script ? ` · lời đọc ${({ goc: "soát từ lời gốc", film: "máy viết theo reel", remix: "viết cùng lúc dựng" })[src.script] || "đã có"}` : src.speech ? "" : " → chọn Giọng đọc thì máy tự viết lời khớp từng cảnh"}</div>
  </>;
  void SR;
  return <>
    {stage === "build" ? <section className="hero">{head(1, "Dựng video")}{buildCtl(true)}</section>
      : stage === "render" ? <section className="hero">{head(2, "Xuất video có tiếng")}{renderCtl(true)}</section>
      : <section className="hero done">{head("✓", "Đã có video")}<button className="btn go" onClick={() => goTab("rev")}>Sang Duyệt &amp; sửa →<Kb /></button></section>}
    <div className="subh">Việc khác</div>
    <Sub id="ex" k={k} title="Đọc video mẫu" state={s.extracted ? "đã đọc" : "tự đọc khi dựng"}><div className="row"><button className="btn ghost" id="b-ex" disabled={busy} onClick={() => act("extract", k)}>{s.extracted ? "Đọc lại" : "Đọc video mẫu"}</button><span className="meta">~10 giây · cảnh, chữ, nhịp, câu chuyện</span></div></Sub>
    {stage !== "build" && <Sub id="build" k={k} title="Dựng lại" state={`đã dựng${(fm.find(f => f.id === s.format) || {}).name ? ` · ${fm.find(f => f.id === s.format).name}` : ""}`}>{buildCtl(false)}</Sub>}
    {stage === "done" && <Sub id="render" k={k} title="Xuất lại video" state="✓ đã có video">{renderCtl(false)}</Sub>}
  </>;
}

export function AnaPane({ v, c }) {
  const { LIVE } = useV();
  const st = (c && c.story) || {}, rh = (c && c.rhythm) || {}, pc = (c && c.pace) || {};
  const kv = (k, val) => val ? <div><span className="meta">{k}</span><br /><b>{val}</b></div> : null;
  const [cp, setCp] = useState(false);
  return <>
    <div className="big">
      <div><span>Viral x</span><b>{(v.outlier || 0).toFixed(1)}x</b></div><div><span>Lượt xem</span><b>{fmt(v.views)}</b></div>
      <div><span>{v.platform === "facebook" ? "Reactions" : "Likes"}</span><b>{fmt(v.likes)}</b></div><div><span>Comments</span><b>{fmt(v.comments)}</b></div>
      {v.shares != null && <div><span>Shares</span><b>{fmt(v.shares)}</b></div>}<div><span>Ngày đăng</span><b>{date(v.ts) || "–"}</b></div>
    </div>
    <div className="meta">Viral x = {v.metric_name === "views" ? "lượt xem" : "likes + 3×comments"} ÷ trung vị của kênh</div>
    {v.caption && <p className="capf">{v.caption}</p>}
    {c ? <>
      <div className="meta">{(+c.duration || 0).toFixed(1)}s · {c.width}×{c.height} · {c.scene_count} cảnh · {(c.texts || []).length} dòng chữ · âm thanh: {c.audio_kind}{c.lufs != null ? ` (${c.lufs} LUFS)` : ""}</div>
      <div className="ana">{kv("Nhịp nhạc", rh.bpm ? `${rh.bpm} BPM · trúng phách ${rh.cuts_on_beat}` : "")}{kv("Đổi cảnh", pc.scene_median != null ? `${pc.label} · ${pc.scene_median}s/cảnh` : "")}{kv("Đổi chữ", pc.text_every != null ? `${pc.text_every}s/lần` : "")}{kv("Chủ đề", st.chu_de)}{kv("Hook", st.kieu_hook)}{kv("Khung kể", st.cau_truc)}</div>
      {st.tom_tat && <div className="speech"><b>Câu chuyện</b><br />{st.tom_tat}<br /><span className="meta">Thông điệp:</span> {st.thong_diep || ""}</div>}
      {(st.nhip_truyen || []).length > 0 && <div className="beats">{st.nhip_truyen.map((b, i) => <div key={i}><i>{b.nhip}</i><span className="meta">{tfmt(+b.start || 0)}–{tfmt(+b.end || 0)}</span> {b.mo_ta}</div>)}</div>}
      {st.mo_ta && <div className="speech"><b>Mô tả gợi ý</b> <a href="#" className="cpd" onClick={e => { e.preventDefault(); navigator.clipboard?.writeText(st.mo_ta); setCp(true); }}>{cp ? "đã copy ✓" : "copy"}</a><br />{st.mo_ta}</div>}
      {(st.tu_khoa || []).length > 0 && <div className="kws">{st.tu_khoa.map((x, i) => <span key={i}>{x}</span>)}</div>}
      <div className="scenes">{(c.scenes || []).map(sc => <div key={sc.i} className="scene"><img src={cl(v.key, sc.thumb)} loading="lazy" alt="" /><div><b>{sc.i + 1}</b> · {tfmt(sc.start)}–{tfmt(sc.end)}<br />{(sc.text || []).join(" / ") || "—"}</div></div>)}</div>
      {(c.speech || []).length > 0 && <div className="speech"><b>Lời thoại</b><br />{c.speech.map((x, i) => <span key={i}>{i > 0 && <br />}{tfmt(x.start)} {x.text}</span>)}</div>}
    </> : LIVE ? <div className="meta">Chưa đọc video mẫu: bấm "Đọc video mẫu" ở tab Làm bài.</div> : null}
  </>;
}

export function FilesPane({ k, s, c }) {
  const [prompt, setPrompt] = useState("");
  useEffect(() => { if (c) api(`/api/prompt?key=${encodeURIComponent(k)}`).then(r => setPrompt(r.prompt || "")); }, [k, !!c]);
  return <>
    <div className="links col2">
      {s.extracted && <><a href={cl(k, "content.md")} target="_blank" rel="noopener">content.md</a><a href={cl(k, "sheet.jpg")} target="_blank" rel="noopener">Tờ 1 khung/giây</a>{c && c.has_audio && <a href={cl(k, "audio.m4a")} target="_blank" rel="noopener">Âm thanh gốc</a>}</>}
      {s.cloned && <a href={cl(k, "film.html")} target="_blank" rel="noopener">Bản xem trước</a>}{s.rendered && <a href={cl(k, `${k}_clone.mp4`)} download>Tải video đang dùng</a>}
      <a href="#" id="b-open" onClick={e => { e.preventDefault(); api(`/api/open?key=${encodeURIComponent(k)}`, true); }}>Mở thư mục trong Finder</a></div>
    {c && <textarea className="prompt" id="ptxt" readOnly value={prompt} />}
  </>;
}

// Phiên bản: phát trên máy · so với bản đang dùng · khôi phục · xoá (10 giây hoàn tác) · góp ý sửa từ 1 phiên bản
export function VerPane({ k, s, busy, curN, see, cmpVer }) {
  const { oops, poll, refreshState, PH } = useV();
  const [hid, setHid] = useState({});
  const vers = s.versions || [];
  if (!vers.length) return <div className="meta">Chưa có phiên bản nào. Mỗi lần dựng / sửa / xuất video sẽ được lưu ở đây.</div>;
  const del = n => { setHid(h => ({ ...h, [n]: true })); let undone = false;
    toast(`Đã xoá v${n}`, { action: ["Hoàn tác", () => { undone = true; setHid(h => ({ ...h, [n]: false })); }], ms: 10000 });
    setTimeout(async () => { if (undone) return; const r = await api(`/api/delver?key=${encodeURIComponent(k)}&v=${n}`, true);
      if (r.error) { setHid(h => ({ ...h, [n]: false })); return oops(r.error); }
      if (PH.current.cmp && PH.current.cmp.key === k && PH.current.cmp.n === n) cmpVer(null);
      await refreshState([k]); }, 10000); };
  const restore = async n => { if (!window.confirm(`Khôi phục v${n}? Bản đang dùng vẫn nằm trong lịch sử.`)) return;
    const r = await api(`/api/restore?key=${encodeURIComponent(k)}&v=${n}`, true); if (r.error) return oops(r.error); await refreshState([k]); };
  return <div className="vers">{vers.slice().reverse().map(m => { const cur = m.n === curN;
    return <div key={m.n} className={"ver" + (cur ? " cur" : "")} style={hid[m.n] ? { display: "none" } : undefined}><div className="bd">
      <div className="hd"><b>v{m.n}</b><span>{m.label}</span>{cur && <span className="tg">ĐANG DÙNG</span>}<span className="meta">{dt(m.t)}</span></div>
      {m.feedback && <div><span className="meta">Góp ý:</span> {m.feedback}</div>}{m.note && <div className="meta">{m.note}</div>}
      {m.reply && <details><summary className="meta">Claude trả lời</summary><div style={{ whiteSpace: "pre-wrap", color: "var(--v-soft)", padding: "4px 0 2px 10px" }}>{m.reply}</div></details>}
      <div className="hd">{m.mp4 ? <><button className="btn ghost" onClick={() => see(m.n)}>▶ Phát trên máy</button>
        {!cur && <button className="btn ghost" title={`Phát v${m.n} ở khung SO VỚI bên trái, cạnh bản đang dùng trên điện thoại`} onClick={() => cmpVer(m.n)}>⇆ So với bản đang dùng</button>}
        <a href={cl(k, m.mp4)} download={`${k}_v${m.n}.mp4`}>Tải video</a></> : <span className="meta">chưa xuất video</span>}
        <a href={cl(k, `versions/${String(m.n).padStart(3, "0")}/film.html`)} target="_blank" rel="noopener">Bản xem trước ↗</a>
        {!cur && <><button className="btn ghost" disabled={busy} onClick={() => restore(m.n)}>Khôi phục</button><button className="btn ghost vdel" disabled={busy} title="Xoá hẳn phiên bản này" onClick={() => del(m.n)}>🗑 Xoá</button></>}</div>
      {m.mp4 && <VerFb k={k} n={m.n} cur={cur} busy={busy} oops={oops} poll={poll} />}</div></div>; })}</div>;
}
function VerFb({ k, n, cur, busy, oops, poll }) {
  const [t, setT] = useState("");
  return <details className="vfb"><summary className="meta">✎ Góp ý cho v{n}</summary>
    <textarea rows={3} value={t} onChange={e => setT(e.target.value)} placeholder="Vd: giây 3–5 chữ đè lên đầu người que…" />
    <button className="btn" disabled={busy} onClick={async e => { const x = t.trim(); if (!x) return e.currentTarget.previousSibling.focus();
      const r = await api(`/api/fix?key=${encodeURIComponent(k)}&fb=${encodeURIComponent(x)}&v=${n}`, true); if (r.error) return oops(r.error); poll(); }}>Sửa từ v{n} &amp; xuất lại</button>
    <span className="meta">{cur ? "" : `Lấy v${n} làm gốc rồi sửa; bản đang dùng vẫn nằm lại trong lịch sử.`}</span></details>;
}
