// ② Duyệt & sửa: thanh điều khiển (tua, tốc độ) → máy soát (gate) → quyết định (Duyệt / Chưa đạt) → góp ý kèm mốc giờ → lời đọc bấm để nhảy tới → phiên bản.
import { useEffect, useRef, useState } from "react";
import { api, esc } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { askV } from "./Ask.jsx";
import { useV } from "./ctx.js";
import { ICO } from "./icons.jsx";
import { GATE_KIND, ackGet, ackSet, cl, dt, fbGet, fbSet, gateOpen, mmss, postJSON } from "./util.js";
import { VerPane } from "./Panes.jsx";

// Góp ý nhanh + góp ý chung dự án (tools/learned.py), báo đúng của máy soát (tools/gate_eval.py): nhớ theo dự án trong phiên
const HINTS = {}, EVAL = {};
export const gateLabel = (key, texts, label, src) => postJSON(`/api/gate_label?key=${encodeURIComponent(key)}&label=${label}`, { texts, src }).then(() => { Object.keys(EVAL).forEach(k => delete EVAL[k]); });

// Theo dõi giờ của video đang phát trên máy (vẽ lại ~4 lần/giây, chỉ phần cần)
function useVidTime(getVid, key) {
  const [t, setT] = useState({ ct: 0, d: 0, paused: true });
  useEffect(() => { const vid = getVid(); if (!vid) return;
    const f = () => setT({ ct: vid.currentTime || 0, d: vid.duration || 0, paused: vid.paused });
    const ev = ["timeupdate", "play", "pause", "loadedmetadata", "seeked"]; ev.forEach(e => vid.addEventListener(e, f)); f();
    return () => ev.forEach(e => vid.removeEventListener(e, f)); }, [key, getVid]);
  return t;
}

export default function RevPane({ k, s, busy, curN, getVid, goTab, reelOk, see, cmpVer, revApi }) {
  const { pid, act, PH, SR } = useV();
  const [txt, setTxt] = useState(() => fbGet(k));
  const [all, setAll] = useState(false);
  const [, bump] = useState(0);
  const ta = useRef(null);
  const P = "p=" + encodeURIComponent(pid);
  // góp ý nhanh / đã nhớ + báo đúng máy soát
  const [H, setH] = useState(HINTS[pid] || { chips: [], rules: [] });
  const [G, setG] = useState(EVAL[pid] || {});
  useEffect(() => { if (!HINTS[pid]) api(`/api/fb_hints?${P}`).then(d => { if (d && !d.error) { HINTS[pid] = d; setH(d); } });
    if (!EVAL[pid]) api(`/api/gate_eval?${P}`).then(d => { if (d && !d.error) { EVAL[pid] = d; setG(d); } }); }, [pid]);
  const learned = async (op, o = {}) => { const d = await postJSON(`/api/learned?${P}&op=${op}${o.i != null ? `&i=${o.i}` : ""}`, { text: o.text || "" });
    if (d.rules) { HINTS[pid] = { ...(HINTS[pid] || { chips: [] }), rules: d.rules }; setH(HINTS[pid]); } return d; };
  const gevalLine = G.n >= 3 ? `Máy soát dự án này 30 ngày: báo đúng ${Math.round(G.precision * 100)}% (${G.n} điểm bạn đã xem)${G.miss ? ` · bỏ sót ${G.miss}` : ""}` : "";

  const set = v => { setTxt(v); fbSet(k, v); };
  const insAt = (add, sep) => { const t = ta.current; const v = t ? t.value : txt, p0 = t ? (t.selectionStart ?? v.length) : v.length, p1 = t ? (t.selectionEnd ?? p0) : p0, pre = v.slice(0, p0);
    const a = (pre && !sep.test(pre) ? (sep === NL ? "\n" : " ") : "") + add; const nv = pre + a + v.slice(p1); set(nv);
    setTimeout(() => { if (ta.current) { ta.current.focus(); ta.current.selectionStart = ta.current.selectionEnd = (pre + a).length; } }); };
  const ins = x => insAt(x + " ", NL);
  const vid = () => getVid();
  const seek = x => { const v = vid(); if (v) v.currentTime = Math.max(0, Math.min(v.duration || 0, x)); };
  const markNow = () => { const v = vid(); if (!v) return; v.pause(); ins(`[${mmss(v.currentTime)}]`); };
  const no = () => { markNow(); ta.current && ta.current.scrollIntoView({ block: "center", behavior: "smooth" }); };
  revApi.current = { no, focus: () => ta.current && ta.current.focus() };

  // Gửi góp ý: tick "mọi video sau" thì ghi vào góp ý chung dự án trước
  const sendFix = async () => { const x = txt.trim(); if (!x) return ta.current && ta.current.focus();
    if (all) { await learned("add", { text: x }).catch(() => {}); toast("Đã nhớ góp ý cho mọi video sau của dự án"); }
    const iss = (((SR.current[k] || {}).gate || {}).issues || []).map(i => i.text.toLowerCase()); void iss;
    const L = x.split(/\n+/).map(y => y.replace(/^[-•\s]*(\[\d+:\d{2}\]\s*)?/, "").trim()).filter(y => y.length > 4 && GATE_KIND.test(y));
    if (L.length && !x.startsWith("Máy soát tự động")) gateLabel(k, L, "miss", "gop-y");
    set(""); act("fix", k, x); };

  // điểm máy soát → giờ: "giây 3.2" có sẵn; "câu 10" tra trong lời đọc; "Chữ: 对不起: …" tìm câu có chữ đó
  const gateAt = async it => { if (it.at != null) return it.at;
    let L = PH.current.lines && PH.current.lines[k];
    if (!L) { const rp = await fetch(cl(k, `voice_report.json?v=${s.cur_md5 || ""}`)).then(r => r.ok ? r.json() : null).catch(() => null);
      L = ((rp && rp.segments) || []).map(x => ({ at: +(x.at ?? x.start) || 0, text: x.text || "" })); (PH.current.lines = PH.current.lines || {})[k] = L; }
    if (it.line && L[it.line - 1]) return L[it.line - 1].at;
    const w = (it.text.match(/^Chữ[^:]*:\s*([^:\s]+)\s*:/) || [])[1]; const hit = w && L.find(l => l.text.includes(w)); return hit ? hit.at : null; };
  // 🛠 Điều chỉnh: gom các điểm chưa tick (kèm mốc giờ nếu tra được) thành góp ý, hỏi lại rồi gửi Claude sửa + xuất lại
  const gfix = async () => { const its = gateOpen(k, s).map(i => s.gate.issues[i]); if (!its.length) return;
    const rows = await Promise.all(its.map(async it => { const at = await gateAt(it); return `${at != null ? `[${mmss(at)}] ` : ""}${it.text}`; }));
    const extra = txt.trim();
    const ok = await askV({ title: `Gửi Claude điều chỉnh ${its.length} điểm?`, yes: "Điều chỉnh",
      html: `<ul>${rows.map(r => `<li>${esc(r)}</li>`).join("")}</ul>${extra ? `<p class="meta">Kèm góp ý mình đang gõ: ${esc(extra.slice(0, 200))}</p>` : ""}`,
      note: "Điểm nào máy báo nhầm thì Huỷ, tick điểm đó (không cần sửa) rồi bấm lại. Sửa xong video vẫn ở Chờ duyệt để bạn nghe lại." });
    if (!ok) return;
    const fb = `Máy soát tự động phát hiện các điểm sau, sửa giúp (giữ nguyên phần đang ổn):\n${rows.map(r => "- " + r).join("\n")}${extra ? `\n\nThêm góp ý của mình:\n${extra}` : ""}`;
    gateLabel(k, its.map(x => x.text), "tp", "dieu-chinh"); set(""); act("fix", k, fb); };
  const giGo = async it => { const at = await gateAt(it); if (at == null) return toast("Điểm này không gắn với giây cụ thể · xem cả video");
    seek(Math.max(0, at - 0.5)); const v = vid(); v && v.play().catch(() => {}); };

  // Clip karaoke (tools/lyricclip.py, 23/11/2026): không có film.html, sửa ở Bàn cắt trang Video dài, ở đây chỉ nghe + duyệt.
  const lyric = k.startsWith("lyric_");
  if (!s.cloned && !lyric) return <div className="meta">Chưa có bản clone để duyệt. Làm ở bước <a href="#" onClick={e => { e.preventDefault(); goTab("act"); }}>Làm bài</a> trước.</div>;
  const ok = s.approved, g = s.rendered ? s.gate : null, ack = ackGet(k, s), nOpen = gateOpen(k, s).length;
  const gd = s.gate_diff;
  const gate = !s.rendered ? null : !g ? <section className="gate none"><div className="gh"><b>🔎 Máy đã soát</b><span className="meta">chưa có kết quả soát cho bản này (bản xuất trước khi có máy soát)</span></div></section>
    : !g.issues.length ? <section className="gate pass"><div className="gh"><b>✓ Máy đã soát · đạt</b><span className="meta">vùng an toàn, nhịp đọc, lời đọc, chữ đều ổn</span></div>{gd && gd.before ? <div className="gdiff">🛠 <b>Kết quả điều chỉnh:</b> đã hết {gd.fixed}/{gd.before} điểm</div> : null}</section>
    : <section className={"gate " + (nOpen ? "warn" : "seen")}><div className="gh"><b>{nOpen ? `⚠ Máy soát: ${nOpen} điểm cần xem` : "✓ Đã xem hết điểm máy soát"}</b><span className="meta">bấm điểm để tua tới · tick = đã xem, không cần sửa</span></div>
      {gd && <div className="gdiff">🛠 <b>Kết quả điều chỉnh:</b> đã hết {gd.fixed}/{gd.before} điểm{(gd.left || []).length ? ` · còn ${gd.left.length}` : ""}{(gd.new || []).length ? <> · <b className="nw">phát sinh {gd.new.length} điểm mới</b>, nghe lại kỹ</> : null}</div>}
      {g.issues.map((x, i) => <div key={i} className={"gi" + (ack.includes(i) ? " ack" : "")}><input type="checkbox" checked={ack.includes(i)} title="Đã xem · không cần sửa" onChange={e => {
        const a = ack.filter(y => y !== i); if (e.target.checked) a.push(i); ackSet(k, s, a); gateLabel(k, [x.text], e.target.checked ? "fp" : "clear", "tick"); bump(z => z + 1); }} />
        <a href="#" onClick={e => { e.preventDefault(); giGo(x); }}>{x.text}</a></div>)}
      {nOpen > 0 && <div className="gfix"><button className="btn" id="b-gfix" disabled={busy} onClick={gfix}>🛠 Điều chỉnh {nOpen} điểm chưa tick</button><span className="meta">Claude sửa các điểm này rồi tự xuất lại video (~2–4 phút), bản cũ giữ ở Phiên bản</span></div>}
      {gevalLine && <div className="geval meta">📊 {gevalLine}</div>}</section>;
  const stale = s.rendered && !ok && !s.used && s.approved_stale;
  return <>
    {stale && <div className="restale">🔁 <b>Bản mới, cần duyệt lại.</b> Bạn đã duyệt {s.approved_stale.version ? `v${s.approved_stale.version} ` : "bản trước "}lúc {dt(s.approved_stale.t || 0)}; sau đó video đã được sửa.</div>}
    {s.rendered ? <Transport k={k} getVid={getVid} /> : <div className="meta">Chưa xuất video nên chưa nghe được: bấm Xuất video ở bước <a href="#" onClick={e => { e.preventDefault(); goTab("act"); }}>Làm bài</a>.</div>}
    {!(ok || s.used) && !lyric && gate}
    {s.rendered && (ok || s.used
      ? <section className="hero done"><div className="hh"><span className="n">✓</span><b>{s.used ? "Đã đăng" : "Đã duyệt"}</b>{ok && <span className="rn" style={{ color: "var(--muted)" }}>{dt(ok.t)}{ok.version ? ` · v${ok.version}` : ""}</span>}</div>
        <button className="btn go" onClick={() => goTab("pub")}>Sang Đăng →<kbd>⏎</kbd></button>{ok && !s.used && <a href="#" className="meta" onClick={e => { e.preventDefault(); reelOk(k, false); }}>bỏ duyệt, đưa về Chờ duyệt</a>}</section>
      : <section className="hero"><div className="hh"><span className="n">2</span><b>Nghe xong, bản này ổn chưa?</b></div>
        <div className="okrow"><button className="btn go" id="b-ok" disabled={busy} onClick={() => reelOk(k, true)}>👍 Duyệt · sang Chờ đăng<kbd>A</kbd></button><button className="btn ghost" id="b-no" disabled={busy} title="Dừng video, chèn mốc giờ đang phát vào ô góp ý" onClick={no}>✎ Chưa đạt<kbd>F</kbd></button></div>
        <div className="meta">Chưa đạt thì ghi góp ý bên dưới. Sửa xong video vẫn ở Chờ duyệt để nghe lại.</div></section>)}
    <>
    <section className="blk"><div className="bh"><span className="n">✎</span><b>Góp ý để Claude sửa</b></div>
      <textarea id="fbtxt" ref={ta} value={txt} disabled={busy} onChange={e => set(e.target.value)} placeholder={lyric ? "Bấm ＋ Chèn mốc rồi ghi. Ví dụ: [0:13] thiếu câu 迎接你…; [0:20] tiếng Anh dịch sai, phải là …; chữ hiện sớm 1 giây; cắt dài thêm 5 giây cuối…" : "Bấm ＋ Chèn mốc lúc nghe thấy chỗ chưa ổn rồi ghi vào. Ví dụ: [2:35] chữ đè lên đầu Mai; [4:10] đọc sai thanh điệu…"} />
      <div className="fbchips">{(H.chips || []).map((c, i) => <button key={i} className="chip" disabled={busy} onClick={() => insAt(c + "; ", SP)}>{c}</button>)}</div>
      <div className="row">{s.rendered && <MarkBtn k={k} getVid={getVid} onClick={markNow} />}<button className={"btn " + (ok ? "ghost" : "")} id="b-fix" disabled={busy} onClick={sendFix}>Sửa theo góp ý &amp; xuất lại</button></div>
      <label className="fball"><input type="checkbox" id="fb-all" checked={all} onChange={e => setAll(e.target.checked)} /> Áp dụng cho <b>mọi video sau</b> của dự án <span className="meta">(Claude nhớ luôn, không cần dặn lại)</span></label>
      <div className="meta">{lyric ? "Clip karaoke: Claude sửa đúng theo góp ý (lời, tiếng Anh, nghĩa từ, lúc hiện chữ, thêm / bỏ dòng, đoạn cắt) rồi tự xuất lại, ~2–4 phút. Nháp tự lưu." : "Sửa ~2–4 phút rồi tự xuất lại video; bản cũ giữ ở mục Phiên bản. Nháp tự lưu."}</div>
      {(H.rules || []).length > 0 && <details className="learned"><summary>📚 Dự án đã nhớ {H.rules.length} góp ý chung</summary>{H.rules.map(r => <div key={r.i} className="lr"><span>{r.text}</span><em>{r.date}</em>
        <button title="Bỏ góp ý chung này" onClick={async () => { if (!await askV({ title: "Bỏ góp ý chung này?", html: `<p>${esc(r.text)}</p>`, yes: "Bỏ", note: "Các video sau sẽ không còn tự làm theo góp ý này." })) return; await learned("del", { i: r.i }); }}>×</button></div>)}</details>}
    </section>
    </>
    {s.rendered && (s.audio || {}).music === "voice" && <VoiceLines k={k} s={s} getVid={getVid} ins={ins} seek={seek} />}
    {!lyric && <div className="sech">Phiên bản</div>}{!lyric && <VerPane k={k} s={s} busy={busy} curN={curN} see={see} cmpVer={cmpVer} />}
  </>;
}
const NL = /\n$/, SP = /[\s\n]$/;

function Transport({ k, getVid }) {
  const { PH } = useV();
  const t = useVidTime(getVid, k);
  const [rate, setRate] = useState(PH.current.rate || 1);
  const drag = useRef(false), [dv, setDv] = useState(null);
  useEffect(() => { const v = getVid(); if (v) v.playbackRate = PH.current.rate || 1; }, [k]);
  const v = () => getVid();
  const seek = x => { const e = v(); if (e) e.currentTime = Math.max(0, Math.min(e.duration || 0, x)); };
  return <section className="tp">
    <div className="tpr"><button title="Lùi 5 giây" onClick={() => { const e = v(); e && seek(e.currentTime - 5); }}><ICO.back /><span>5s</span></button>
      <button className="pl" title="Phát / dừng" onClick={() => { const e = v(); if (e) e.paused ? e.play().catch(() => {}) : e.pause(); }}>{t.paused ? <ICO.play /> : <ICO.pause />}</button>
      <button title="Tới 5 giây" onClick={() => { const e = v(); e && seek(e.currentTime + 5); }}><span>5s</span><ICO.fwd /></button>
      <span className="tm"><b id="tp-cur">{mmss(t.ct)}</b> / <span id="tp-dur">{mmss(t.d)}</span></span>
      <span className="spd">{[1, 1.5, 2].map(x => <button key={x} className={rate === x ? "on" : ""} onClick={() => { PH.current.rate = x; setRate(x); const e = v(); if (e) e.playbackRate = x; }}>{x}×</button>)}</span></div>
    <input type="range" id="tp-bar" min="0" max="1000" step="1" aria-label="Tua video" value={dv != null ? dv : t.d ? Math.round(1000 * t.ct / t.d) : 0}
      onChange={e => { drag.current = true; setDv(+e.target.value); const el = v(); if (el && el.duration) seek(el.duration * e.target.value / 1000); }}
      onPointerUp={() => { drag.current = false; setDv(null); }} onKeyUp={() => setDv(null)} />
  </section>;
}
function MarkBtn({ k, getVid, onClick }) {
  const t = useVidTime(getVid, k);
  return <button className="btn ghost" id="b-mark" title="Dừng video và chèn mốc giờ đang phát vào góp ý" onClick={onClick}>＋ Chèn mốc <b id="tp-ins">{mmss(t.ct)}</b></button>;
}

function VoiceLines({ k, s, getVid, ins, seek }) {
  const [lines, setLines] = useState(null);
  const [open, setOpen] = useState(true);
  const t = useVidTime(getVid, k);
  const box = useRef(null);
  useEffect(() => { let dead = false;
    fetch(cl(k, `voice_report.json?v=${s.cur_md5 || ""}-${(s.versions || []).length}`)).then(r => r.ok ? r.json() : null).catch(() => null).then(rp => {
      if (!dead) setLines(((rp && rp.segments) || []).map(x => ({ at: +(x.at ?? x.start) || 0, text: x.text || "", slow: !!x.slow, tone: (x.tone || {}).muc || "" }))); });
    return () => { dead = true; }; }, [k, s.cur_md5, (s.versions || []).length]);
  let cur = -1; (lines || []).forEach((l, i) => { if (l.at <= t.ct + .05) cur = i; });
  useEffect(() => { const b = box.current, r = b && b.children[cur]; if (r && !b.matches(":hover")) b.scrollTop = r.offsetTop - b.offsetTop - b.clientHeight / 3; }, [cur]);
  return <details className="sub" open={open} onToggle={e => setOpen(e.currentTarget.open)}><summary><b>Lời đọc</b><span className="meta" id="vl-n">{lines && lines.length ? `${lines.length} câu · bấm để nhảy tới` : "bấm 1 câu để nhảy tới"}</span></summary>
    <div className="subb"><div className="vls" id="vls" ref={box}>{!lines ? <div className="meta">Đang tải…</div> : !lines.length ? <div className="meta">Bản này chưa có danh sách lời đọc.</div>
      : lines.map((l, i) => <div key={i} className={"vl" + (i === cur ? " on" : "")} onClick={() => { seek(l.at); const v = getVid(); v && v.play().catch(() => {}); }}><span>{mmss(l.at)}</span>
        <p>{l.text}{l.slow && <> <i className="vtag">chậm</i></>}{l.tone === "sai" ? <> <i className="vtag bad" title="Máy chấm đường cao độ: đọc SAI thanh sau nhiều lần thử. Nghe lại.">sai thanh</i></> : l.tone === "nghi" ? <> <i className="vtag warn" title="Máy chấm đường cao độ: chưa chắc đúng thanh. Nghe lại.">nghi thanh</i></> : l.tone === "ok" ? <> <i className="vtag ok" title="Đường cao độ khớp thanh điệu của chữ">✓ thanh</i></> : null}</p>
        <button title="Góp ý câu này" onClick={e => { e.stopPropagation(); const v = getVid(); v && v.pause(); seek(l.at); ins(`[${mmss(l.at)} "${l.text.length > 40 ? l.text.slice(0, 40) + "…" : l.text}"]`); }}>✎</button></div>)}</div></div></details>;
}
