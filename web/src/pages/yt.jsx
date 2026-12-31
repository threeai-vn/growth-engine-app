// Phiên YouTube: lấy video đã lên Facebook mà chưa có trên kênh YouTube, chia theo ngày, soạn tiêu đề · mô tả · tag để anh tự dán vào YouTube Studio.
// Chuyển từ tools/yt.html (22/11/2026). Phím: Enter chép phần kế / sang video kế, 1–3 chép từng phần, Esc về danh sách.
import { useEffect, useRef, useState } from "react";
import { api, mem } from "../lib/api.js";
import { useApp, useKeys, useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import { toast } from "../lib/toast.js";
import Go from "../shell/Go.jsx";
import "./yt.css";

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {
    const a = document.createElement("textarea"); a.value = t; a.style.position = "fixed"; a.style.opacity = 0; document.body.appendChild(a); a.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {} a.remove(); return ok;
  }
}
const mmss = s => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : s + "s";
const FIELDS = [["title", "Tiêu đề", 100], ["description", "Mô tả", 5000], ["tags", "Tag", 500]];
// độ dài tag theo cách YouTube đếm: tag có dấu cách tính thêm 2 ký tự ngoặc kép, cộng dấu phẩy
const ylen = v => { const T = v.split(",").map(t => t.trim()).filter(Boolean); return T.reduce((a, t) => a + t.length + (t.includes(" ") ? 2 : 0), 0) + Math.max(0, T.length - 1); };

export default function Yt() {
  const { pid } = useApp();
  useTitle("Phiên YouTube");
  useKeys("Phiên YouTube", [["Enter", "Làm từng video / chép phần tiếp theo"], ["1 · 2 · 3", "Chép tiêu đề · mô tả · tag"], ["Esc", "Về danh sách"]]);
  const PQ = "p=" + encodeURIComponent(pid);
  const [S, setS] = useState(null);
  const [err, setErr] = useState("");
  const [PER, setPER] = useState(() => +mem("rr-yt-per") || 15);
  const [SKIP, setSKIP] = useState(() => new Set());
  const [DONE, setDONE] = useState(() => new Set());
  const [CUR, setCUR] = useState(-1);
  const [FI, setFI] = useState(0);
  const [cpd, setCpd] = useState({});       // ô đã chép: i → "ok" | "fail"
  const [EDIT, setEDIT] = useState({});
  const [tags, setTags] = useState("");
  const [dl, setDl] = useState("");         // chữ nút Gom khi đang gom / đã gom
  const [AF, setAF] = useState(null);       // Điền + hẹn giờ: null | "busy" | kết quả xem trước / đã hẹn
  const [AH, setAH] = useState(() => +mem("rr-yt-hour") || 20);
  const [AG, setAG] = useState(() => +mem("rr-yt-gap") || 2);
  const [TK, setTK] = useState(null);       // TikTok qua Buffer: null | "busy" | kết quả

  useEffect(() => {
    setS(null); setErr(""); setCUR(-1); setSKIP(new Set()); setDONE(new Set()); setEDIT({});
    api("/api/yt_session?fresh=1&" + PQ).then(r => { if (r.error) return setErr(r.error); setS(r); setTags(r.tags.tags); });
  }, [PQ]);

  const I = S ? S.todo.filter(x => !SKIP.has(x.key)) : [];
  const val = (x, f) => (EDIT[x.key] && EDIT[x.key][f] != null) ? EDIT[x.key][f] : x[f];
  const list = () => setCUR(-1);
  const step = (i, nDone = DONE.size) => {
    if (i >= I.length) { list(); return toast(`Xong ${nDone} video. Nhớ kiểm lại trong YouTube Studio.`); }
    setCUR(i); setFI(0); setCpd({}); cp(0, I[i]);
  };
  async function cp(i, x = I[CUR]) {
    setFI(i); const ok = await copyText(val(x, FIELDS[i][0]));
    setCpd(c => ({ ...c, [i]: ok ? "ok" : "fail" }));
  }
  async function advance() {
    if (FI < 2) return cp(FI + 1);
    const x = I[CUR], nd = new Set(DONE).add(x.key); setDONE(nd);
    api(`/api/yt_session_mark?${PQ}&key=${encodeURIComponent(x.key)}`, true);
    step(CUR + 1, nd.size);
  }
  const go = () => step(Math.max(0, I.findIndex(x => !DONE.has(x.key))));

  // ô "mỗi ngày": như bản cũ, chỉ áp khi ô báo change (Enter, rời ô, bấm mũi tên), không áp từng phím gõ
  const perRef = useRef(null);
  useEffect(() => { const el = perRef.current; if (!el) return;
    const h = () => { const n = Math.max(1, +el.value || 15); setPER(n); mem("rr-yt-per", String(n)); };
    el.addEventListener("change", h); return () => el.removeEventListener("change", h); });

  // phím tắt: gắn lại mỗi lần vẽ để luôn thấy state mới nhất
  const keyRef = useRef(null);
  keyRef.current = e => {
    const typing = document.activeElement && document.activeElement.tagName === "TEXTAREA";
    if (e.key === "Escape" && CUR >= 0) { e.preventDefault(); if (typing) document.activeElement.blur(); else list(); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.activeElement && /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
    if (!S) return;
    if (e.key === "Enter") { e.preventDefault(); CUR >= 0 ? advance() : I.length && go(); }
    else if (CUR >= 0 && /^[123]$/.test(e.key)) { e.preventDefault(); cp(+e.key - 1); }
  };
  useEffect(() => { const h = e => keyRef.current(e); document.addEventListener("keydown", h); return () => document.removeEventListener("keydown", h); }, []);

  if (err) return <div className="pg-yt"><main id="m"><p className="warn">{err}</p></main></div>;
  if (!S) return <div className="pg-yt"><main id="m"><p className="meta">Đang đọc danh sách video và kênh YouTube…</p></main></div>;

  if (CUR >= 0 && I[CUR]) {
    const i = CUR, x = I[i], day = Math.floor(i / PER) + 1, no = String(i % PER + 1).padStart(2, "0");
    return <div className="pg-yt"><main id="m">
      <div className="top"><h1>Video {i + 1}/{I.length}</h1><span className="meta">Ngày {day} · file <b>{no} · …</b> · {mmss(x.dur)} · {x.short ? "Shorts" : "video thường (dài hơn 3 phút)"}</span>
        <button className="btn ghost" id="back" style={{ marginLeft: "auto" }} onClick={list}>← Danh sách <kbd>Esc</kbd></button></div>
      <div className={"step" + (x.wide ? " wide" : "")}><div className="media"><video key={x.key} src={"/" + (x.mp4 || `clone/${x.key}/${x.key}_clone.mp4`)} controls muted playsInline preload="metadata" />
        {x.wthumb && <a className="wt" href={"/" + x.wthumb} download={`${x.title.slice(0, 50)} · ảnh bìa.jpg`} title="Tải ảnh bìa"><img src={"/" + x.wthumb} alt="" /><span>Ảnh bìa · bấm để tải</span></a>}</div><div>
        {FIELDS.map(([f, lab, max], k) => { const v = val(x, f);
          return <div key={f} className={"f" + (FI === k ? " on" : "") + (cpd[k] === "ok" ? " cp" : "")} data-i={k}>
            <div className="h">{k + 1}. {lab} <span className="st">{cpd[k] === "ok" ? "✓ Đã chép, ⌘V vào Studio" : cpd[k] === "fail" ? "Chưa chép được" : ""}</span>
              <button className="btn ghost" style={{ padding: "4px 10px" }} onClick={() => cp(k)}>Chép <kbd>{k + 1}</kbd></button></div>
            <textarea data-f={f} rows={f === "description" ? 6 : f === "tags" ? 3 : 2} value={v} onChange={e => setEDIT(E => ({ ...E, [x.key]: { ...(E[x.key] || {}), [f]: e.target.value } }))} />
            <div className="n"><span>{v.length}</span>/{max} ký tự</div></div>; })}
        <div className="meta">Trong YouTube Studio: dán Tiêu đề → Mô tả → bấm "Hiện thêm" để dán Tag. Chọn "Không, nội dung này không dành cho trẻ em".</div>
        <div className="acts"><button className="btn okb" id="next" onClick={advance}>{FI < 2 ? `Enter: chép ${FIELDS[FI + 1][1].toLowerCase()}` : `✓ Xong, sang video ${CUR + 2} (Enter)`}</button>
          <button className="btn ghost" id="skip" onClick={() => step(i + 1)}>Bỏ qua</button>{i > 0 && <button className="btn ghost" id="prev" onClick={() => step(i - 1)}>← Video trước</button>}</div>
      </div></div>
    </main></div>;
  }

  const days = Math.ceil(I.length / PER) || 0, tn = ylen(tags);
  const saveTags = async () => {
    const r = await api("/api/yt_session_tags?" + PQ, { tags });
    if (r.error) return toast(r.error, { err: true });
    setS(s => ({ ...s, tags: r, todo: s.todo.map(x => ({ ...x, tags: r.tags })) })); setTags(r.tags);
    toast(`Đã lưu tag chung (${r.len}/500), áp cho mọi video`);
  };
  const gom = async () => {
    setDl("busy");
    const r = await api("/api/yt_session_download?" + PQ, { keys: I.map(x => x.key), per_day: PER });
    setDl("done");
    if (r.error) toast(r.error, { err: true }); else toast(`Đã gom ${r.n} video (không tốn thêm dung lượng) vào ${r.days} thư mục Ngày, Finder đã mở`);
  };
  const auto = async dry => {
    mem("rr-yt-hour", String(AH)); mem("rr-yt-gap", String(AG));
    if (!dry && !confirm(`Điền thông tin và hẹn giờ ${AF.plan.length} video trên YouTube?`)) return;
    setAF("busy");
    const r = await api("/api/yt_session_autofill?" + PQ, { hour: AH, gap: AG, dry });
    if (r.error) { setAF(null); return toast(r.error, { err: true }); }
    setAF({ ...r, dry });
    if (!dry) {
      toast(r.errors.length ? `Đã hẹn ${r.done}/${r.plan.length} video, ${r.errors.length} lỗi` : `Đã điền + hẹn giờ ${r.done} video. Tải lại YouTube Studio để xem.`, r.errors.length ? { err: true } : undefined);
      api("/api/yt_session?fresh=1&" + PQ).then(x => { if (!x.error) setS(x); });
    }
  };
  const afBox = AF && AF !== "busy" && <div className="af">
    {AF.dry ? <>
      <div className="h"><b>{AF.plan.length ? `${AF.plan.length} video đã kéo lên, chưa điền` : "Không thấy video nào mới kéo lên mà chưa điền"}</b>
        {AF.last && <span className="meta">Lịch cuối đang có: {AF.last}</span>}</div>
      {AF.plan.map(p => <div className="afr" key={p.id}><span className="t">{p.at_txt}</span><div><b>{p.title}</b><span className="meta">từ file: {p.from.slice(0, 60)} · {p.short ? "Shorts" : "video thường"} · {p.tags.length} tag</span></div></div>)}
      {AF.miss.length > 0 && <div className="warn">Không khớp được với video trong máy (bỏ qua): {AF.miss.join(" · ")}</div>}
      <div className="acts">{AF.plan.length > 0 && <button className="btn okb" onClick={() => auto(false)}>✓ Điền + hẹn giờ {AF.plan.length} video</button>}
        <button className="btn ghost" onClick={() => setAF(null)}>Đóng</button></div>
    </> : <>
      <div className="h"><b>Đã hẹn {AF.done}/{AF.plan.length} video</b><span className="meta">Mở lại YouTube Studio để thấy "Đã lên lịch"</span></div>
      {AF.errors.map((e, i) => <div className="warn" key={i}>{e}</div>)}
      <div className="acts"><button className="btn ghost" onClick={() => setAF(null)}>Đóng</button></div>
    </>}
  </div>;
  const tiktok = async dry => {
    if (!dry && !confirm(`Đưa ${TK.plan.length} video lên Cloudinary và hẹn TikTok qua Buffer?`)) return;
    setTK(dry ? "busy" : { ...TK, running: true });
    const r = await api("/api/tiktok_buffer?" + PQ, { hour: AH, gap: AG, dry });
    if (r.error) { setTK(null); return toast(r.error, { err: true }); }
    setTK({ ...r, dry });
    if (!dry) toast(r.errors.length ? `Đã hẹn ${r.done}/${r.plan.length} video TikTok, ${r.errors.length} lỗi` : `Đã hẹn ${r.done} video TikTok qua Buffer`, r.errors.length ? { err: true } : undefined);
  };
  const tkBox = TK && TK !== "busy" && <div className="af">
    <div className="h"><b>{TK.dry ? `TikTok ${TK.channel}: ${TK.plan.length} video sẽ hẹn` : `Đã hẹn ${TK.done}/${TK.plan.length} video TikTok`}</b>
      <span className="meta">Buffer đang chờ {TK.queued}/{TK.limit} bài{TK.last ? ` · lịch cuối ${TK.last}` : ""}{TK.left ? ` · còn ${TK.left} video cho lần sau` : ""}</span></div>
    {TK.dry && TK.plan.map(p => <div className="afr" key={p.key}><span className="t">{p.at_txt}</span><div><b>{p.title}</b><span className="meta">{p.mb} MB · caption: {p.caption.split("\n")[0].slice(0, 60)}…</span></div></div>)}
    {TK.dry && !TK.plan.length && <div className="meta">{TK.free ? "Không còn video nào chưa hẹn TikTok." : "Buffer đã kín chỗ chờ (gói miễn phí). Đợi vài bài đăng xong rồi bấm lại."}</div>}
    {(TK.errors || []).map((e, i) => <div className="warn" key={i}>{e}</div>)}
    <div className="acts">{TK.dry && TK.plan.length > 0 && <button className="btn okb" disabled={TK.running} onClick={() => tiktok(false)}>{TK.running ? "Đang đưa video lên… (vài phút)" : `✓ Hẹn ${TK.plan.length} video TikTok`}</button>}
      <button className="btn ghost" onClick={() => setTK(null)}>Đóng</button></div>
  </div>;
  const row = (x, k) => <div key={x.key} className={"it" + (DONE.has(x.key) ? " done" : "")}><span className="k">{String(k % PER + 1).padStart(2, "0")}</span>{x.wthumb ? <img className="w" src={"/" + x.wthumb} alt="" /> : x.thumb ? <img src={"/" + x.thumb} alt="" /> : <img alt="" />}
    <div className="tt"><b>{x.title}</b><span className="meta">{mmss(x.dur)} · {x.fb_at ? "Facebook hẹn " + new Date(x.fb_at * 1000).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) : "đã lên Facebook"}</span></div>
    {x.uploaded && <span className="tag" style={{ background: "var(--v-ok-bg)", color: "var(--v-ok)" }}>Đã tải lên · cần điền</span>}{x.wide ? <span className="tag" style={{ background: "var(--v-panel2)", color: "var(--v-vi-t)" }}>Bản ngang 16:9 + ảnh bìa</span> : <span className={"tag" + (x.short ? " s" : "")}>{x.short ? "Shorts" : "Video thường"}</span>}
    <button className="btn ghost" onClick={() => step(k)}>Làm</button><button className="x" title="Bỏ video này khỏi phiên" onClick={() => setSKIP(s => new Set(s).add(x.key))}>×</button></div>;
  return <div className="pg-yt"><main id="m">
    <div className="top"><h1>▶ Phiên YouTube</h1><span className="meta">{S.channel || "Kênh YouTube"} · {I.length} video cần đăng · {days} ngày</span>
      <Go className="btn ghost" style={{ marginLeft: "auto", textDecoration: "none" }} to={pageUrl("videos", pid)}>← Video ngắn</Go></div>
    <div className="meta">Lấy các video đã đăng / đã hẹn trên Facebook, bỏ video đã có trên kênh. Bạn tự tải lên YouTube Studio; app soạn sẵn <b>tiêu đề · mô tả · tag</b> và chép từng phần.</div>
    {S.error && <div className="warn">Không đọc được kênh YouTube ({S.error}), nên chưa lọc được video trùng.</div>}
    {S.skipped.length > 0 && <div className="meta" style={{ marginTop: 6 }}>Đã bỏ {S.skipped.length} video có sẵn trên kênh / đã làm xong: {S.skipped.map(x => x.title.slice(0, 40)).join(" · ")}</div>}
    <div className="f" style={{ marginTop: 12 }}><div className="h">🏷 Tag chung cho mọi video <span className="st" id="tgs">{S.tags.source} · <b id="tgn" style={{ color: tn > 500 ? "var(--v-bad)" : undefined }}>{tn}</b>/500</span>
      <button className="btn ghost" id="tgsave" style={{ padding: "4px 10px" }} onClick={saveTags}>Lưu</button></div>
      <textarea id="tg" rows={3} value={tags} onChange={e => setTags(e.target.value)} /></div>
    <div className="bar">Mỗi ngày <input id="per" ref={perRef} type="number" min="1" max="50" defaultValue={PER} key={PER} /> video
      <button className="btn" id="dl" disabled={!I.length || dl === "busy"} onClick={gom}>{dl === "busy" ? "Đang gom…" : dl === "done" ? "📂 Gom lại" : `📂 Gom ${I.length} video vào 1 thư mục để kéo vào Studio`}</button>
      <button className="btn okb" id="go" disabled={!I.length} onClick={go}>▶ Làm từng video <kbd>Enter</kbd></button></div>
    <div className="bar"><b>Đã kéo vào Studio?</b> Đăng lúc <input type="number" min="0" max="23" value={AH} onChange={e => setAH(Math.min(23, Math.max(0, +e.target.value || 0)))} />h, cứ
      <input type="number" min="1" max="14" value={AG} onChange={e => setAG(Math.max(1, +e.target.value || 1))} /> ngày 1 video
      <button className="btn" id="af" disabled={AF === "busy"} onClick={() => auto(true)}>{AF === "busy" ? "Đang đọc kênh…" : "🗓 Điền + hẹn giờ video vừa kéo lên"}</button></div>
    {afBox}
    <div className="bar"><b>♪ TikTok qua Buffer</b> cùng giờ và nhịp ở trên, châm vào chỗ trống của Buffer
      <button className="btn" id="tk" disabled={TK === "busy"} onClick={() => tiktok(true)}>{TK === "busy" ? "Đang đọc Buffer…" : "🎵 Hẹn TikTok"}</button></div>
    {tkBox}
    {Array.from({ length: days }, (_, d) => { const part = I.slice(d * PER, d * PER + PER);
      return <div className="day" key={d}><h2>Ngày {d + 1} <span className="meta">{part.length} video · {part.filter(x => x.short).length} Shorts</span></h2>{part.map((x, j) => row(x, d * PER + j))}</div>; })}
    {!I.length && <p className="meta" style={{ marginTop: 20 }}>🎉 Không còn video nào cần đăng YouTube.</p>}
  </main></div>;
}
