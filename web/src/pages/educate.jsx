// Bài giảng 3 phút (23/11/2026): 1 bài = 1 khái niệm. Quay kiểu phỏng vấn: em hỏi, anh giải đáp nhìn máy; minh hoạ phủ sau.
// Mỗi bài là MẠCH CÂU HỎI (item.qs) đi qua câu chuyện: Mở màn → Khối (1 clip/khối, Kể → Nhưng → Thành ra → Chốt) → Chỗ hay quên → Tóm lại → Lời chào.
// Nhịp làm mỗi ngày 1 bài: chọn khái niệm → script (máy viết, anh sửa) → duyệt → quay theo bản đọc → dựng → đăng.
// Dữ liệu: GET /api/educate?p=, ghi qua POST /api/edu_save | edu_del | edu_write (tools/educate.py, projects/<pid>/educate.json).
// Luật viết: projects/<pid>/skills/educate-pure.md. Trang tự soát: thời lượng, từ khó (rules.jargon), câu dài, clip mở bằng mặt.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem } from "../lib/api.js";
import { useApp, useChatCtx, useKeys, useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import { ask, toast } from "../lib/toast.js";
import Go from "../shell/Go.jsx";
import RaeaPanel from "./educate/RaeaPanel.jsx";
import "./educate.css";

const ST = [["idea", "Ý tưởng"], ["script", "Có script"], ["ok", "Đã duyệt"], ["shot", "Đã quay"], ["edited", "Đã dựng"], ["posted", "Đã đăng"]];
const STL = Object.fromEntries(ST);
const words = s => (String(s || "").match(/[\p{L}\p{N}]+/gu) || []).length;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
// Vai của từng câu hỏi trong mạch phỏng vấn (23/11/2026): Mở màn → các Khối (mỗi khối 1 clip) → Chỗ hay quên → Tóm lại → Lời chào
const ROLE = { mo: "Mở màn", khoi: "Khối", quen: "Chỗ hay quên", tom: "Tóm lại", chao: "Lời chào" };
const SPINE = r => r === "khoi" || r === "quen";
// Tờ chuẩn bị (26/11/2026): 1 câu hỏi · 1 khung câu chuyện · 1–3 ý chính · tổng quan đã kiểm. Máy làm ở bước research của "Dựng bài giảng".
const hasBrief = ed => !!(ed && ed.brief && ed.brief.keys && ed.brief.keys.length);
function Brief({ b, big }) {
  const st = b.story || {}, fx = b.facts || [], ok = fx.filter(f => f.ok).length;
  return (
    <div className={"brief" + (big ? " big" : "")}>
      <div className="bq"><span className="tg">Câu hỏi của bài</span><p>{b.question}</p></div>
      {(st.canh || st.ke) && <div className="bs"><span className="tg">Khung câu chuyện</span>{st.canh && <p className="canh">{st.canh}</p>}
        <ol className="rd-spine">{[["ke", "Kể", st.ke], ["nh", "Nhưng", st.nhung], ["tr", "Thành ra", st.thanhra]].filter(y => y[2]).map(([c, l, v]) => <li key={c} className={c}><span>{l}</span>{v}</li>)}</ol></div>}
      <div className="bk"><span className="tg">Ý chính</span><ol>{b.keys.map((k, i) => <li key={i}><b>{k.kw}</b><span>{k.y}</span></li>)}</ol></div>
      {b.value && <div className="bv"><span className="tg">Người xem mang về</span><p>{b.value}</p></div>}
      {fx.length > 0 && <div className="bf"><span className="tg">Tổng quan đã kiểm · {ok}/{fx.length} đã đọc tận nguồn</span><ul>{fx.map((f, i) => <li key={i} className={f.ok ? "ok" : "no"}>
        <i aria-label={f.ok ? "đã kiểm" : "chưa chắc"}>{f.ok ? "✓" : "?"}</i><span>{f.text}{(f.source || f.date) && <small> · {f.url ? <a href={f.url} target="_blank" rel="noreferrer noopener">{f.source || "nguồn"}</a> : f.source}{f.date ? " · " + f.date : ""}{f.note ? " · " + f.note : ""}</small>}</span></li>)}</ul></div>}
    </div>
  );
}
const roleLabel = x => x.role === "khoi" ? `Khối · clip ${x.clip || "?"}` : ROLE[x.role] || x.role;
const KIND = { logic: "Logic câu chuyện", fact: "Thông tin", lang: "Ngôn ngữ", clip: "Cắt clip", face: "Câu hỏi", flat: "Lãng xẹt" };

// Soát 1 đoạn: từ khó + câu dài. Trả về [{k:"jar"|"long", t, fix}]
function issuesOf(say, jre, jmap, maxw) {
  const out = [];
  if (jre) { const seen = new Set(); for (const m of say.matchAll(jre)) { const k = m[0].toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ k: "jar", t: m[0], fix: jmap[k] }); } } }
  for (const c of say.split(/(?<=[.!?…])\s+/)) { const n = words(c); if (n > maxw) out.push({ k: "long", t: c.length > 60 ? c.slice(0, 58) + "…" : c, fix: `${n} tiếng, nên ≤ ${maxw}` }); }
  return out;
}

export default function Educate() {
  const { pid } = useApp();
  useTitle("Bài giảng 3 phút");
  const [sp, setSp] = useSearchParams();
  const [D, setD] = useState(null), [err, setErr] = useState("");
  const [cat, setCat] = useState(() => mem("rr-edu-cat") || ""), [stf, setStf] = useState(() => mem("rr-edu-st") || ""), [q, setQ] = useState("");
  const [ed, setEd] = useState(null), [saved, setSaved] = useState(""), [reader, setReader] = useState(false);
  const sel = Number(sp.get("i")) || 0;
  const dirty = useRef(false), timer = useRef(null), edRef = useRef(null), searchEl = useRef(null);
  edRef.current = ed;
  const post = (a, body) => api(`/api/${a}?p=${encodeURIComponent(pid)}`, body || {});

  const load = useCallback(async () => {
    const d = await api(`/api/educate?p=${encodeURIComponent(pid)}`);
    if (d.error || !d.items) { setErr(d.error || "Không gọi được máy chủ"); return; }
    setErr(""); setD(d);
  }, [pid]);
  useEffect(() => { setD(null); setEd(null); load(); }, [load]);
  useEffect(() => { mem("rr-edu-cat", cat); mem("rr-edu-st", stf); }, [cat, stf]);

  const items = D ? D.items : [];
  const R = (D && D.rules) || { wps: 4.5, target: 180, max_words: 22, jargon: [] };
  const busy = items.some(i => i.job && /queued|running/.test(i.job.state));
  useEffect(() => { if (!busy) return; const t = setInterval(load, 3000); return () => clearInterval(t); }, [busy, load]);

  // Bài đang mở: lấy bản trên máy chủ, trừ khi anh đang gõ dở (dirty)
  useEffect(() => {
    if (!D) return;
    const it = items.find(i => i.id === sel) || null;
    if (!it) { if (!sel && items.length) setSp(p => { p.set("i", String(items[0].id)); return p; }, { replace: true }); setEd(null); return; }
    if (!dirty.current || !edRef.current || edRef.current.id !== it.id) { setEd(JSON.parse(JSON.stringify(it))); dirty.current = false; }
    else setEd(e => ({ ...e, job: it.job }));
  }, [D, sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const e = edRef.current; if (!e || !dirty.current) return;
    dirty.current = false; setSaved("Đang lưu…");
    const body = { id: e.id }; ["cat", "concept", "question", "one_line", "metaphor", "status", "day", "note", "segs", "qs"].forEach(k => body[k] = e[k]);
    const r = await post("edu_save", body);
    if (r.error) { dirty.current = true; setSaved(""); toast("Chưa lưu được: " + r.error, { err: 1 }); return; }
    setSaved("Đã lưu"); setD(d => d && { ...d, items: d.items.map(i => i.id === r.item.id ? { ...r.item, job: i.job } : i) });
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = patch => { setEd(e => ({ ...e, ...(typeof patch === "function" ? patch(e) : patch) })); dirty.current = true; setSaved("Chưa lưu"); clearTimeout(timer.current); timer.current = setTimeout(flush, 700); };
  useEffect(() => () => { flush(); }, [flush]);
  const open = async id => { await flush(); setSp(p => { p.set("i", String(id)); return p; }, { replace: true }); };

  // ---- soát chữ
  const jmap = useMemo(() => Object.fromEntries((R.jargon || []).map(([a, b]) => [a.toLowerCase(), b])), [R.jargon]);
  const jre = useMemo(() => { const ks = (R.jargon || []).map(x => x[0]).filter(Boolean).sort((a, b) => b.length - a.length); return ks.length ? new RegExp(`(?<![\\p{L}\\p{N}])(${ks.map(reEsc).join("|")})(?![\\p{L}\\p{N}])`, "giu") : null; }, [R.jargon]);
  const segs = (ed && ed.segs) || [];
  // Mạch câu hỏi. Bài cũ chỉ có script đọc (segs) thì rút tạm mạch từ script, anh sửa là lưu thành mạch thật.
  const legacy = !!ed && !(ed.qs && ed.qs.length) && segs.some(x => x.say);
  const qs = useMemo(() => !ed ? [] : (ed.qs && ed.qs.length) ? ed.qs : qsFromSegs(ed), [ed]);
  const stat = useMemo(() => {
    const w = qs.map(x => words(x.ref)), tot = w.reduce((a, b) => a + b, 0);
    const iss = qs.map(x => issuesOf([x.q, x.chot, x.ref].filter(Boolean).join(" "), jre, jmap, R.max_words));
    const clips = qs.map((x, i) => ({ ...x, i, w: w[i] })).filter(x => x.clip);
    return { w, tot, sec: tot / R.wps, iss, jar: iss.flat().filter(x => x.k === "jar").length, long: iss.flat().filter(x => x.k === "long").length, clips };
  }, [qs, jre, jmap, R.max_words, R.wps]);

  // ---- danh sách
  const norm = s => String(s || "").toLowerCase();
  const shown = items.filter(i => (!cat || i.cat === cat) && (!stf || i.status === stf) && (!q || norm(i.concept + " " + i.question).includes(norm(q))));
  const cnt = s => items.filter(i => i.status === s).length;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = [...Array(14)].map((_, k) => { const d = new Date(today); d.setDate(d.getDate() + k); return d; });
  const byDay = Object.fromEntries(items.filter(i => i.day).map(i => [i.day, i]));
  const todayIt = byDay[ymd(today)];

  const addNew = async () => {
    await flush();
    const r = await post("edu_save", { cat: cat || "hieu", concept: "Khái niệm mới", question: "", one_line: "", metaphor: "", segs: [] });
    if (r.error) return toast(r.error, { err: 1 });
    await load(); setSp(p => { p.set("i", String(r.item.id)); return p; }, { replace: true });
  };
  const del = async () => {
    if (!ed || !(await ask({ title: "Xoá bài này?", html: `“${ed.concept}” và script của nó sẽ mất.`, yes: "Xoá", danger: true }))) return;
    dirty.current = false; const r = await post("edu_del", { id: ed.id });
    if (r.error) return toast(r.error, { err: 1 });
    setSp(p => { p.delete("i"); return p; }, { replace: true }); load();
  };
  const write = async () => {
    await flush();
    const has = !!(ed.qs && ed.qs.length);
    const note = has ? await ask({ title: "Máy soạn lại mạch câu hỏi?", html: "Mạch đang có sẽ bị thay. Máy soạn xong tự kiểm câu chuyện một vòng. Muốn sửa theo hướng nào thì ghi vào ô dưới (bỏ trống = soạn mới).", input: "", placeholder: "vd: thêm ví dụ ở văn phòng, bớt khối cuối", yes: "Soạn lại" })
      : await ask({ title: "Máy soạn mạch câu hỏi cho bài này?", html: `Vòng 1: máy dựng câu chuyện thành chuỗi câu hỏi em hỏi, bạn giải đáp (theo <code>skills/educate-story.md</code>), mỗi câu có mạch Kể → Nhưng → Thành ra → Chốt, khoảng ${mmss(R.target)}.<br>Vòng 2: máy biên tập kiểm logic câu chuyện, thông tin, ngôn ngữ (theo <code>skills/educate-review.md</code>). Mất 2–5 phút.`, input: "", placeholder: "Góp ý thêm (không bắt buộc)", yes: "Soạn" });
    if (note === null) return;
    const r = await post("edu_write", { id: ed.id, note });
    if (r.error) return toast(r.error, { err: 1 });
    toast("Đã giao máy soạn, xong tự hiện ở đây"); load();
  };
  const deep = async () => {
    await flush();
    if (!(await ask({ title: "Máy research lại bài này?", html: "Bước 1: máy tìm và đọc 3–6 nguồn, kiểm từng con số, rút 1–3 ý chính, dựng khung câu chuyện (tờ chuẩn bị).<br>Bước 2: soạn lại mạch câu hỏi bám tờ đó. Bước 3: tự kiểm. Mạch đang có sẽ bị thay. Mất 5–15 phút.", yes: "Research" }))) return;
    const r = await post("edu_deep", { id: ed.id });
    if (r.error) return toast(r.error, { err: 1 });
    toast("Máy đang research, xong tự hiện ở đây"); load();
  };
  const toQs = async () => {
    await flush();
    if (!(await ask({ title: "Máy chuyển script cũ sang mạch câu hỏi?", html: "Giữ nguyên câu chuyện, ví dụ, con số. Máy điền mạch Kể → Nhưng → Thành ra, câu chốt và những thứ phải nói đúng cho từng câu hỏi, rồi tự kiểm một vòng. Script cũ vẫn giữ. Tốn 2 lượt Claude, mất 2–4 phút.", yes: "Chuyển" }))) return;
    const r = await post("edu_toqs", { id: ed.id });
    if (r.error) return toast(r.error, { err: 1 });
    toast("Máy đang chuyển, xong tự hiện ở đây"); load();
  };
  const check = async () => {
    await flush();
    if (!(await ask({ title: "Máy kiểm lại mạch này?", html: "Máy biên tập soát: câu chuyện có liền mạch qua các câu hỏi không, mỗi khối có đủ Kể → Nhưng → Thành ra không, thông tin phải nói đúng có khớp không, ví dụ có lai sang cảnh thật không, câu hỏi có tự nhiên không. Sửa ít nhất có thể, giữ bản trước để quay lại.", yes: "Kiểm" }))) return;
    const r = await post("edu_review", { id: ed.id });
    if (r.error) return toast(r.error, { err: 1 });
    toast("Đã giao máy kiểm, xong tự hiện ở đây"); load();
  };
  const undoReview = async () => {
    if (!ed.review || !ed.review.before) return;
    if (!(await ask({ title: "Quay về bản trước khi kiểm?", html: "Bản hiện tại (máy đã sửa) sẽ bị thay bằng bản trước vòng kiểm.", yes: "Quay về" }))) return;
    const b = ed.review.before;
    edit(b.length && "q" in b[0] ? { qs: b } : { segs: b, qs: [] });
  };
  const autoDays = async () => {
    await flush();
    const free = days.slice(1).filter(d => !byDay[ymd(d)]);
    const pick = items.filter(i => !i.day && ["ok", "script"].includes(i.status)).concat(items.filter(i => !i.day && i.status === "idea" && i.cat !== "chuyen")).slice(0, free.length);
    if (!pick.length) return toast("Không còn bài nào chưa xếp lịch");
    if (!(await ask({ title: `Xếp ${pick.length} bài vào ${pick.length} ngày trống?`, html: "Mỗi ngày 1 bài, bắt đầu từ ngày mai. Bài đã duyệt / có script đi trước. Chỉ ghi ngày vào kế hoạch, không đăng gì.", yes: "Xếp lịch" }))) return;
    for (let k = 0; k < pick.length; k++) await post("edu_save", { id: pick[k].id, day: ymd(free[k]) });
    load();
  };
  const copy = () => {
    const t = `# ${ed.concept}\n${ed.one_line || ""}\n\n` + qs.map((x, n) => `${n + 1}. [${roleLabel(x)}] ${x.q}`
      + (SPINE(x.role) ? `\n   Kể: ${x.ke}\n   Nhưng: ${x.nhung}\n   Thành ra: ${x.thanhra}` : "")
      + (x.chot ? `\n   Chốt: ${x.chot}` : "") + (x.facts && x.facts.length ? `\n   Phải nói đúng: ${x.facts.join(" · ")}` : "")
      + (x.ref ? `\n   Lời mẫu: ${x.ref}` : "")).join("\n\n");
    navigator.clipboard.writeText(t).then(() => toast("Đã chép mạch câu hỏi"), () => toast("Không chép được", { err: 1 }));
  };

  // sửa mạch: lần sửa đầu của bài cũ sẽ lưu mạch tạm thành mạch thật
  const base = e => (e.qs && e.qs.length) ? e.qs : qsFromSegs(e);
  const setQi = (i, patch) => edit(e => ({ qs: base(e).map((x, k) => k === i ? { ...x, ...patch } : x) }));
  const moveQ = (i, d) => edit(e => { const a = [...base(e)]; const j = i + d; if (j < 0 || j >= a.length) return {}; [a[i], a[j]] = [a[j], a[i]]; return { qs: a }; });
  const addQ = i => edit(e => { const a = [...base(e)]; const clip = Math.max(0, ...a.map(x => x.clip || 0)) + 1; a.splice(i + 1, 0, { role: "khoi", q: "", ke: "", nhung: "", thanhra: "", chot: "", facts: [], show: "", ref: "", clip }); return { qs: a }; });
  const rmQ = i => edit(e => ({ qs: base(e).filter((_, k) => k !== i) }));

  useKeys("Bài giảng 3 phút", [["/", "Tìm khái niệm"], ["R", "Mở phỏng vấn"], ["Esc", "Đóng bản đọc"]]);
  useEffect(() => {
    const k = e => { const t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); searchEl.current && searchEl.current.focus(); }
      else if (e.key.toLowerCase() === "r" && edRef.current && !reader) { e.preventDefault(); setReader(true); } };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [reader]);
  useChatCtx(() => ({ edu: ed ? { id: ed.id, concept: ed.concept, status: STL[ed.status], secs: Math.round(stat.sec), questions: qs.length, legacy_script: legacy, jargon: stat.jar, long: stat.long } : null }));

  if (err) return <div className="pg-educate"><main><div className="warn">{err} <button className="lnk" onClick={load}>Thử lại</button></div></main></div>;
  if (!D) return <div className="pg-educate"><main><p className="meta">Đang tải…</p></main></div>;
  const job = ed && ed.job && /queued|running/.test(ed.job.state) ? ed.job : null;
  const over = stat.sec > R.target * 1.34, short = stat.tot && stat.sec < R.target * 0.55;
  const catOf = id => (D.cats.find(c => c.id === id) || {}).ten || id;

  const has = qs.length > 0;
  const goSeg = i => { const el = document.getElementById("q-" + i); el && el.scrollIntoView({ block: "center", behavior: "smooth" }); };
  const cur = ed ? ST.findIndex(x => x[0] === ed.status) : -1;

  // Bố cục 23/11 tối: tận dụng cả bề ngang. Đầu trang 2 dòng (tên + số + lịch 14 ngày gọn); dưới là 3 cột:
  // kho khái niệm | script (cột chính, thanh soát dính trên cùng) | thông tin bài + clip. Cột hai bên dính màn hình, cuộn riêng.
  return (
    <div className="pg-educate">
      <header className="top">
        <div className="hd">
          <h1>Bài giảng 3 phút</h1>
          <div className="kpi">{ST.slice(1).map(([k, l]) => <span key={k}><b>{cnt(k)}</b>{l.toLowerCase()}</span>)}<span><b>{items.length}</b>khái niệm</span></div>
          <div className="sp" />
          <span className="meta">{todayIt ? <>Hôm nay quay: <button className="lnk" onClick={() => open(todayIt.id)}>{todayIt.concept}</button></> : "Hôm nay chưa xếp bài"}</span>
          <button className="btn ghost sm" onClick={autoDays}>Xếp lịch ngày trống</button>
        </div>
        <div className="days">{days.map((d, k) => { const it = byDay[ymd(d)];
          return <button key={k} className={"day" + (k === 0 ? " now" : "") + (it ? " has st-" + it.status : "") + (it && it.id === sel ? " on" : "")} onClick={() => it && open(it.id)} disabled={!it} title={it ? `${it.concept} · ${STL[it.status]}` : "Trống"}>
            <span className="dw">{k === 0 ? "Hôm nay" : `${WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`}</span>
            <span className="dt">{it ? it.concept : "—"}</span>
          </button>; })}</div>
      </header>

      <div className="ws">
        {/* Cột 1 · kho khái niệm */}
        <aside className="list">
          <div className="lh">
            <input ref={searchEl} placeholder="Tìm…  ( / )" value={q} onChange={e => setQ(e.target.value)} />
            <select value={stf} onChange={e => setStf(e.target.value)} aria-label="Lọc theo trạng thái">
              <option value="">Mọi trạng thái</option>{ST.map(([k, l]) => <option key={k} value={k}>{l} ({cnt(k)})</option>)}
            </select>
            <button className="btn sm" onClick={addNew} title="Thêm khái niệm">＋</button>
          </div>
          <div className="chips">
            <button className={"chip" + (!cat ? " on" : "")} onClick={() => setCat("")}>Tất cả <i>{items.length}</i></button>
            {D.cats.map(c => <button key={c.id} className={"chip" + (cat === c.id ? " on" : "")} onClick={() => setCat(cat === c.id ? "" : c.id)} title={c.muc_tieu}>{c.ten} <i>{items.filter(i => i.cat === c.id).length}</i></button>)}
          </div>
          <div className="rows">
            {shown.length ? shown.map(i => (
              <button key={i.id} className={"it" + (i.id === sel ? " on" : "")} onClick={() => open(i.id)}>
                <span className="t1"><span className={"dot st-" + i.status} title={STL[i.status]} /><b>{i.concept}</b>{i.job && /queued|running/.test(i.job.state) && <i className="pulse" title="Máy đang viết" />}{i.day && <span className="ct">{i.day.slice(8)}/{+i.day.slice(5, 7)}</span>}</span>
                <span className="t2">{i.question || "chưa có câu hỏi"}</span>
              </button>)) : <p className="meta">Không có bài nào khớp bộ lọc.</p>}
          </div>
          <div className="lgd">{ST.map(([k, l]) => <span key={k}><span className={"dot st-" + k} />{l}</span>)}</div>
        </aside>

        {/* Cột 2 · script */}
        {ed ? <section className="main">
          <div className="shd">
            <div className="r1">
              <input className="cname" value={ed.concept} onChange={e => edit({ concept: e.target.value })} aria-label="Tên khái niệm" />
              <span className="save">{job ? <span className="busy"><i className="pulse" />{job.msg || "Máy đang soạn…"}</span> : saved}</span>
              <div className="sp" />
              {has && <button className="tb" onClick={check} disabled={!!job || legacy} title={legacy ? "Chuyển sang mạch câu hỏi trước" : "Máy biên tập soát mạch câu chuyện"}><Ico k="check" />Kiểm lại</button>}
              {has && <button className="tb" onClick={copy} title="Chép cả mạch câu hỏi"><Ico k="copy" /></button>}
              <button className="tb" onClick={deep} disabled={!!job} title="Tìm nguồn, kiểm số, rút 1–3 ý chính, dựng khung truyện rồi soạn lại mạch câu hỏi"><Ico k="check" />Research</button>
              <button className="tb" onClick={write} disabled={!!job} title="Máy soạn chuỗi câu hỏi theo câu chuyện rồi tự kiểm một vòng"><Ico k="pen" />{ed.qs && ed.qs.length ? "Soạn lại" : "Máy soạn"}</button>
              {has && <button className="btn sm" onClick={() => setReader(true)} title="Em hỏi từng câu, bạn trả lời nhìn máy (phím R)"><Ico k="read" />Phỏng vấn</button>}
            </div>
            {has && <div className="r2">
              <span className={"dur" + (over ? " bad" : short ? " warn" : "")} title={`Ước theo lời mẫu, ${R.wps} tiếng/giây`}>{mmss(stat.sec)}<small> / {mmss(R.target)}</small></span>
              <span className="meta">{qs.length} câu hỏi · {stat.clips.length} clip</span>
              {stat.jar > 0 && <span className="flag">{stat.jar} từ khó</span>}{stat.long > 0 && <span className="flag">{stat.long} câu dài</span>}
              {!stat.jar && !stat.long && <span className="okk">Chữ dễ hiểu</span>}
            </div>}
            {has && <nav className="arc" aria-label="Mạch câu chuyện">{qs.map((x, i) => <button key={i} className={"r-" + x.role} onClick={() => goSeg(i)} style={{ flexGrow: Math.max(stat.w[i], 25) }} title={x.q}><b>{x.role === "khoi" ? "Clip " + (x.clip || "?") : ROLE[x.role]}</b><span>{x.q}</span></button>)}</nav>}
          </div>
          {ed.job && ed.job.state === "error" && <div className="warn">Lần chạy trước lỗi: {ed.job.error}</div>}
          {legacy && <div className="legacy"><span>Bài này còn ở dạng <b>script đọc</b>. Mạch dưới đây máy rút tạm từ script: câu hỏi và câu chốt có rồi, còn thiếu Kể → Nhưng → Thành ra.</span><button className="btn sm" onClick={toQs} disabled={!!job}>Máy chuyển sang mạch câu hỏi</button></div>}
          {over && <div className="note">Dài hơn {mmss(R.target * 1.34)}: cân nhắc bỏ bớt một khối, hoặc tách thành 2 bài.</div>}

          {ed.mo_alts?.alts?.length > 0 && <details className="bwrap mo-alts" open><summary>{ed.mo_alts.alts.length} bản mở · quay từng bản, chọn 1, bản nào cũng dừng ở câu nối</summary><MoAlts m={ed.mo_alts} /></details>}
          {hasBrief(ed) && <details className="bwrap" open={!has}><summary>Tờ chuẩn bị · câu hỏi, khung truyện, {ed.brief.keys.length} ý chính, tổng quan đã kiểm</summary><Brief b={ed.brief} /></details>}
          <ol className="qs">
            {qs.map((x, i) => <QCard key={i} x={x} i={i} n={qs.length} sec={stat.w[i] / R.wps} iss={stat.iss[i] || []}
              set={p => setQi(i, p)} move={d => moveQ(i, d)} add={() => addQ(i)} rm={() => rmQ(i)} />)}
          </ol>
          {!has && <div className="empty">
            <p>Chưa có mạch câu hỏi. Bấm <b>Máy soạn</b>: máy dựng câu chuyện thành chuỗi câu em hỏi, bạn giải đáp, rồi tự kiểm một vòng. Hoặc tự thêm từng câu.</p>
            <button className="tb" onClick={() => edit({ qs: [{ role: "mo", q: "", ke: "", nhung: "", thanhra: "", chot: "", facts: [], show: "", ref: "", clip: null }] })}>＋ Câu hỏi đầu tiên</button>
          </div>}
        </section> : <section className="main"><p className="meta pad">Chọn một khái niệm bên trái, hoặc bấm ＋.</p></section>}

        {/* Cột 3 · thông tin bài, kết quả kiểm, clip */}
        {ed && <aside className="rail">
          <div className="steps">{ST.map(([k, l], n) =>
            <button key={k} className={"stp" + (n < cur ? " done" : n === cur ? " cur" : "")} onClick={() => edit({ status: k })} title={"Đặt trạng thái: " + l}><i>{n < cur ? "✓" : n + 1}</i>{l}</button>)}</div>
          {/* Bản dựng bằng raea của bài này (raea/<thư mục>/raea.json có "edu": số bài); bài chưa có thì không hiện gì */}
          <RaeaPanel pid={pid} edu={ed.id} />
          <div className="card">
            <label>Người xem thắc mắc gì <textarea rows={1} value={ed.question || ""} onChange={e => edit({ question: e.target.value })} placeholder="vd: AI Agent là gì mà ai cũng nói?" /></label>
            <label>Ý chính, một câu đời thường <textarea rows={1} value={ed.one_line || ""} onChange={e => edit({ one_line: e.target.value })} /></label>
            <label>Ví dụ đời thường xuyên suốt <textarea rows={1} value={ed.metaphor || ""} onChange={e => edit({ metaphor: e.target.value })} placeholder="đi chợ, nấu cơm, quán ăn, người làm mới…" /></label>
            <div className="two">
              <label>Danh mục <select value={ed.cat} onChange={e => edit({ cat: e.target.value })}>{D.cats.map(c => <option key={c.id} value={c.id}>{c.ten}</option>)}</select></label>
              <label>Ngày quay <input type="date" value={ed.day || ""} onChange={e => edit({ day: e.target.value })} /></label>
            </div>
            {(ed.note || ed.cat === "chuyen") && <label>Ghi chú <input value={ed.note || ""} onChange={e => edit({ note: e.target.value })} /></label>}
          </div>
          {ed.review && <Review rv={ed.review} onUndo={undoReview} onGo={goSeg} />}
          {stat.clips.length > 0 && <div className="card">
            <h3>Clip cắt ra <span className="meta">mỗi câu trả lời là 1 clip</span></h3>
            <div className="clips">{stat.clips.map(c =>
              <button key={c.i} className="cl" onClick={() => goSeg(c.i)}>
                <span className="c1"><b>{c.role === "khoi" ? "Clip " + c.clip : ROLE[c.role] + " · clip " + c.clip}</b><span className="meta">{mmss(c.w / R.wps)}</span></span>
                <span className="c2">{c.q}</span>
              </button>)}</div>
          </div>}
          <div className="foot">
            <span className="meta" title="Luật máy viết: skills/educate-story.md · máy kiểm: skills/educate-review.md · luật kênh: skills/educate-pure.md">Quay xong thì dựng ở <Go to={pageUrl("remotion", pid)}>Remotion</Go></span>
            <button className="lnk red" onClick={del}>Xoá bài này</button>
          </div>
        </aside>}
      </div>
      {reader && ed && <Reader ed={ed} qs={qs} wps={R.wps} onClose={() => setReader(false)} />}
    </div>
  );
}

// Icon nét mảnh, cùng kiểu thanh bên (thay emoji)
const IC = { read: <><path d="M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4z"/><path d="M20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z"/></>,
  check: <><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/><path d="m8.5 11 1.8 1.8 3.4-3.6"/></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
  pen: <><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></> };
function Ico({ k }) { return <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">{IC[k]}</svg>; }

// Kết quả vòng kiểm của máy biên tập: điểm, đã sửa gì, bấm "đoạn N" để nhảy tới
function Review({ rv, onUndo, onGo }) {
  const [open, setOpen] = useState(false);
  const iss = rv.issues || [];
  const when = rv.t ? new Date(rv.t * 1000).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "";
  const good = (rv.score || 0) >= 8;
  return (
    <div className={"rv" + (good ? " good" : "")}>
      <div className="rv-h">
        <b className="sc">{rv.score != null ? rv.score : "?"}<small>/10</small></b>
        <span>{iss.length ? `Máy biên tập đã sửa ${iss.length} chỗ` : "Máy biên tập không thấy lỗi"} · {when}</span>
        <div className="sp" />
        {iss.length > 0 && <button className="lnk" onClick={() => setOpen(o => !o)}>{open ? "Thu gọn" : "Xem đã sửa gì"}</button>}
        {rv.before && <button className="lnk" onClick={onUndo}>↶ Bản trước khi kiểm</button>}
      </div>
      {open && <ul>{iss.map((x, k) => <li key={k}><span className={"kd k-" + x.kind}>{KIND[x.kind] || x.kind}</span>{x.seg != null && <button className="lnk" onClick={() => onGo(x.seg)}>câu {x.seg + 1}</button>} {x.problem}{x.fix && <em> → {x.fix}</em>}</li>)}</ul>}
    </div>
  );
}

// Gom script cũ (đoạn đọc) thành từng lượt: Mở bài → Clip 1…N → Kết bài
function takesOf(segs) {
  const out = []; let seen = false;
  segs.forEach((x, i) => { const key = x.clip ? "c" + x.clip : seen ? "end" : "open"; if (x.clip) seen = true;
    const last = out[out.length - 1];
    if (last && last.key === key) last.idx.push(i); else out.push({ key, clip: x.clip, idx: [i] }); });
  return out;
}
// Bài cũ chỉ có script đọc: rút tạm mạch câu hỏi (không tốn lượt máy). Câu hỏi = câu mặt kết bằng "?", chốt = câu mặt cuối.
function qsFromSegs(ed) {
  const segs = (ed.segs || []).filter(s => s.say), tks = takesOf(segs);
  return tks.map(tk => {
    const ss = tk.idx.map(i => segs[i]);
    const qf = ss.find(x => x.t === "face" && /\?\s*$/.test(x.say));
    const close = [...ss].reverse().find(x => x.t === "face" && !/\?\s*$/.test(x.say));
    const role = tk.key === "open" ? "mo" : tk.key === "end" ? "chao" : "khoi";
    const q = role === "mo" ? (ed.question || "Chuyện gì khiến người ta hỏi về " + ed.concept + "?")
      : role === "chao" ? "Bạn muốn hỏi người xem điều gì?" : qf ? qf.say : ss[0].say.split(/(?<=[.!?…])\s+/)[0];
    return { role, q, ke: "", nhung: "", thanhra: "", chot: close && close !== qf ? close.say : "", facts: [],
      show: ss.map(x => x.show).filter(Boolean).join(" / "), ref: ss.map(x => x.say).join(" "), clip: tk.clip || null };
  });
}

// 1 câu hỏi = 1 thẻ. Chính: câu em hỏi. Dưới: mạch trả lời Kể → Nhưng → Thành ra → Chốt, rồi "phải nói đúng".
// Phụ (gập): lời mẫu để chuẩn bị + hình minh hoạ.
function QCard({ x, i, n, sec, iss, set, move, add, rm }) {
  const spine = SPINE(x.role);
  const [open, setOpen] = useState(!spine && !!x.ref);
  return (
    <li id={"q-" + i} className={"qc r-" + x.role}>
      <div className="qh">
        <span className="qn">{i + 1}</span>
        <span className="role">{roleLabel(x)}</span>
        {sec > 0 && <span className="meta">~{mmss(sec)}</span>}
        <div className="sp" />
        <div className="tools">
          <select value={x.role} onChange={e => set({ role: e.target.value })} aria-label="Vai của câu hỏi">{Object.entries(ROLE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select value={x.clip || ""} onChange={e => set({ clip: e.target.value ? +e.target.value : null })} aria-label="Clip"><option value="">không cắt</option>{[1, 2, 3, 4, 5, 6].map(c => <option key={c} value={c}>clip {c}</option>)}</select>
          <button onClick={add} title="Thêm câu hỏi ở dưới">＋</button>
          <button onClick={() => move(-1)} disabled={!i} title="Lên">↑</button>
          <button onClick={() => move(1)} disabled={i === n - 1} title="Xuống">↓</button>
          <button onClick={rm} title="Xoá câu hỏi">✕</button>
        </div>
      </div>
      <textarea className="qq" rows={1} value={x.q} onChange={e => set({ q: e.target.value })} placeholder="Em hỏi bạn câu gì?" aria-label={"Câu hỏi " + (i + 1)} />
      {spine && <div className="spine">
        <label className="ke"><span>Kể</span><textarea rows={1} value={x.ke} onChange={e => set({ ke: e.target.value })} placeholder="đặt cảnh: ai, ở đâu, muốn gì" /></label>
        <label className="nh"><span>Nhưng</span><textarea rows={1} value={x.nhung} onChange={e => set({ nhung: e.target.value })} placeholder="trở ngại, chỗ vướng" /></label>
        <label className="tr"><span>Thành ra</span><textarea rows={1} value={x.thanhra} onChange={e => set({ thanhra: e.target.value })} placeholder="kết quả, bài học" /></label>
      </div>}
      <div className="row2">
        <label className="ch"><span>{x.role === "mo" ? "Câu mở gợi ý" : x.role === "chao" ? "Câu hỏi người xem" : "Chốt"}</span><textarea rows={1} value={x.chot} onChange={e => set({ chot: e.target.value })} placeholder="câu dễ nhớ, có thể nói nguyên văn" /></label>
        <label className="fx"><span>Phải nói đúng</span><input value={(x.facts || []).join(" · ")} onChange={e => set({ facts: e.target.value.split(/\s*·\s*/).filter((v, k, a) => v || k === a.length - 1) })} placeholder="tên, con số, mốc · cách nhau bằng ·" /></label>
      </div>
      {iss.length > 0 && <div className="iss">{iss.map((y, k) => <span key={k} className={y.k}>{y.k === "jar" ? <>“{y.t}” → {y.fix || "nói thường hơn"}</> : <>Câu dài: “{y.t}” · {y.fix}</>}</span>)}</div>}
      <button className="more" onClick={() => setOpen(o => !o)} aria-expanded={open}>{open ? "▾" : "▸"} Lời mẫu & hình minh hoạ <span className="meta">để chuẩn bị, không đọc khi quay</span></button>
      {open && <div className="ref">
        <textarea rows={2} value={x.ref} onChange={e => set({ ref: e.target.value })} placeholder="Lời trả lời mẫu, giọng nói đời thường…" aria-label="Lời mẫu" />
        <textarea className="show" rows={1} value={x.show} onChange={e => set({ show: e.target.value })} placeholder="Hình phủ lên câu trả lời: vật gì, chữ gì hiện, chuyển động gì…" aria-label="Hình minh hoạ" />
      </div>}
    </li>
  );
}

// Phỏng vấn (23/11/2026, anh chọn): em là người hỏi ngồi cạnh, anh giải đáp nhìn máy, không đọc script.
// Mỗi màn 1 câu hỏi: câu hỏi chữ to → mạch Kể → Nhưng → Thành ra → Chốt → phải nói đúng. Câu hỏi không lên video.
// ← / → câu trước / sau · N xem lời mẫu · Esc đóng
function Reader({ ed, qs, wps, onClose }) {
  const list = [...(hasBrief(ed) ? [{ role: "prep", q: "Chuẩn bị" }] : []), ...qs.filter(x => x.q)];
  const [k, setK] = useState(0), [full, setFull] = useState(false);
  useEffect(() => {
    const h = e => { if (e.key === "Escape") { e.preventDefault(); onClose(); }
      else if (["ArrowRight", "ArrowDown", " ", "PageDown"].includes(e.key)) { e.preventDefault(); setK(x => Math.min(list.length - 1, x + 1)); }
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); setK(x => Math.max(0, x - 1)); }
      else if (e.key.toLowerCase() === "n") { e.preventDefault(); setFull(v => !v); } };
    addEventListener("keydown", h, true); return () => removeEventListener("keydown", h, true);
  }, [list.length, onClose]);
  const x = list[k] || { q: "", role: "khoi" };
  const spine = SPINE(x.role) && (x.ke || x.nhung || x.thanhra);
  return (
    <div className="rd" role="dialog" aria-modal="true" aria-label="Phỏng vấn">
      <div className="rd-h">
        <b>{ed.concept}</b>
        <nav className="rd-tk">{list.map((t, n) => <button key={n} className={n === k ? "on" : ""} onClick={() => setK(n)}>{t.role === "prep" ? "Chuẩn bị" : t.role === "khoi" ? "Clip " + (t.clip || n) : ROLE[t.role]}</button>)}</nav>
        <div className="sp" />
        <label className="rd-full"><input type="checkbox" checked={full} onChange={e => setFull(e.target.checked)} />Lời mẫu (N)</label>
        <button className="x" onClick={onClose} aria-label="Đóng">×</button>
      </div>
      <div className="rd-b">
        {x.role === "prep" ? <><div className="rd-meta">Đọc một lượt trước khi bấm quay. Bấm → để vào câu hỏi đầu.</div><Brief b={ed.brief} big /></> : <>
        <div className="rd-meta">Câu {k + 1}/{list.length} · {roleLabel(x)}{x.ref ? ` · trả lời khoảng ${mmss(words(x.ref) / wps)}` : ""}</div>
        <p className="rd-q">{x.q}</p>
        {x.role === "mo" && ed.mo_alts?.alts?.length > 0 && <MoAlts m={ed.mo_alts} big />}
        <p className="rd-tip">Nhìn máy, kể cho người ngồi cạnh. Mở đầu bằng cách nói lại ý câu hỏi (câu hỏi không lên video).</p>
        {spine && <ol className="rd-spine">
          {[["ke", "Kể", x.ke], ["nh", "Nhưng", x.nhung], ["tr", "Thành ra", x.thanhra]].filter(y => y[2]).map(([c, l, v]) => <li key={c} className={c}><span>{l}</span>{v}</li>)}
        </ol>}
        {x.chot && <div className="rd-close"><span className="tg">{x.role === "mo" ? "Câu mở gợi ý" : x.role === "chao" ? "Hỏi người xem" : "Chốt"}</span><p>{x.chot}</p></div>}
        {x.facts && x.facts.length > 0 && <div className="rd-kw"><span className="tg">Phải nói đúng</span><ul>{x.facts.map((c, n) => <li key={n}>{c}</li>)}</ul></div>}
        {(full || (!spine && !x.chot)) && x.ref && <div className="rd-full-t"><span className="tg">Lời mẫu · đọc để nắm ý, không cần nói y chang</span><p>{x.ref}</p></div>}</>}
        <div className="rd-nav">
          <button onClick={() => setK(v => Math.max(0, v - 1))} disabled={!k}>← Câu trước</button>
          <span>Trả lời xong thì bấm → . Muốn nói lại thì cứ nói lại, lúc dựng máy chọn lần hay nhất.</span>
          <button onClick={() => setK(v => Math.min(list.length - 1, v + 1))} disabled={k >= list.length - 1}>Câu sau →</button>
        </div>
      </div>
    </div>
  );
}

// 07/12: mở bài quay nhiều bản (kiểu mở), chung một câu nối vào thân bài. Dữ liệu: item.mo_alts = {noi, alts:[{kieu, x, cau, ref, tieu_de, cu}]}
function MoAlts({ m, big }) {
  return <div className={"moa" + (big ? " big" : "")}>
    <ol>{m.alts.map((a, i) => <li key={i}>
      <span className="k">Bản {i + 1} · {a.kieu}{a.x ? ` · ${a.x}` : ""}{a.cu ? " · bản đang có" : ""}</span>
      <p className="c">{a.cau}</p>
      {a.ref && <p className="r">{a.ref}</p>}
      {a.tieu_de && <p className="t">Tiêu đề khớp: {a.tieu_de}</p>}
    </li>)}</ol>
    {m.noi && <p className="noi"><span className="k">Câu nối, chung cho mọi bản</span>{m.noi}</p>}
  </div>;
}
