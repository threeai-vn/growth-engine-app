// Đăng video dài (11/12/2026 → 15/12 thành luồng 3 bước cho YouTube): Duyệt video → Ảnh bìa → Tiêu đề / Mô tả → tự tải lên YouTube (tools/vlong.py).
// Sửa dựng thì duyệt ở Remotion; trang này bắt đầu từ lúc ĐÃ RENDER. Bước 2 dùng nguyên Xưởng ảnh bìa (thumbs/Studio.jsx), không làm bản thứ hai.
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useApp, useKeys, useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import { pageUrl } from "../lib/terms.js";
import Go from "../shell/Go.jsx";
import Studio from "./thumbs/Studio.jsx";
import "./thumbs.css";
import "./longreview.css";

const mmss = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const ST = { open: "Chờ Claude sửa", fixed: "Claude đã sửa · bạn xem lại", ok: "Xong" };

const clean = t => (t || "").replace(/^Bản dài 16:9 · /, "");
const STEPS = [["video", "Duyệt video"], ["bia", "Ảnh bìa"], ["chu", "Tiêu đề + mô tả"]];
const nextOf = x => (STEPS.find(([k]) => !x.steps[k]) || ["chu"])[0];
const stText = x => x.done ? (x.steps.bia ? "✓ Sẵn sàng đăng" : "Đã chốt · chưa có bìa") : x.stale ? "Bản mới · cần duyệt lại" : x.open + x.fixed ? `${x.open + x.fixed} góp ý đang mở` : "Tiếp: " + STEPS.find(s => s[0] === nextOf(x))[1];

export default function LongReview() {
  const { pid, name, refresh } = useApp();
  useTitle("Đăng video dài");
  const [sp, setSp] = useSearchParams();
  const [L, setL] = useState(null);
  const ep = sp.get("e") || (L && L[0] && L[0].ep) || "";
  const cur = (L || []).find(x => x.ep === ep);
  const b = sp.get("b"), step = STEPS.some(s => s[0] === b) ? b : cur ? nextOf(cur) : "video";   // không ghi b= thì mở đúng bước đang dở
  const go = k => { setSp({ p: pid, e: ep, b: k }, { replace: true }); scrollTo(0, 0); };
  const vid = useRef(null), ta = useRef(null);
  const [t, setT] = useState({ ct: 0, d: 0, paused: true });
  const [txt, setTxt] = useState(""), [at, setAt] = useState(null), [busy, setBusy] = useState(false);
  const PQ = "p=" + encodeURIComponent(pid);

  const load = () => api("/api/vlong?" + PQ).then(d => setL(d.list || []));
  useEffect(() => { setL(null); load(); }, [pid]);
  useEffect(() => { if (!L || L.every(x => x.qc)) return; const i = setInterval(load, 6000); return () => clearInterval(i); }, [L, pid]);   // máy đang soát file: hỏi lại tới khi có kết quả
  useEffect(() => { const f = () => load(); addEventListener("rr-changed", f); return () => removeEventListener("rr-changed", f); }, [pid]);

  // giờ đang phát (vẽ lại theo timeupdate)
  useEffect(() => { const v = vid.current; if (!v) return;
    const f = () => setT({ ct: v.currentTime || 0, d: v.duration || 0, paused: v.paused });
    const ev = ["timeupdate", "play", "pause", "loadedmetadata", "seeked"]; ev.forEach(e => v.addEventListener(e, f)); f();
    return () => ev.forEach(e => v.removeEventListener(e, f)); }, [cur && cur.src, step]);

  const seek = x => { const v = vid.current; if (v) { v.currentTime = Math.max(0, Math.min(v.duration || 0, x)); } };
  const play = x => { seek(x); const v = vid.current; v && v.play().catch(() => {}); };
  const mark = () => { const v = vid.current; if (!v) return; v.pause(); setAt(v.currentTime); setTimeout(() => ta.current && ta.current.focus()); };
  const post = async (a, b) => { setBusy(true); const r = await api(`/api/${a}?${PQ}`, { ep, ...b }); setBusy(false);
    if (r.error) { toast(r.error, { err: true }); return null; } setL(l => l.map(x => x.ep === r.ep ? r : x)); refresh && refresh(); return r; };
  const send = async () => { const x = txt.trim(); if (!x) return ta.current && ta.current.focus();
    if (await post("vlong_add", { t: at, text: x })) { setTxt(""); setAt(null); toast("Đã ghi góp ý. Nhắn Claude “sửa theo góp ý bản dài” để sửa."); } };
  const approve = async ok => { const r = await post("vlong_ok", { ok }); if (!r) return; toast(ok ? "Đã duyệt video" : "Đã bỏ duyệt"); go(ok ? nextOf(r) : "video"); };

  // phím: Space phát/dừng, J/L lùi/tới 5 s, M chèn mốc, A duyệt
  useEffect(() => { const k = e => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return; const v = vid.current; if (!v) return;
      if (e.key === " ") { e.preventDefault(); v.paused ? v.play().catch(() => {}) : v.pause(); }
      else if (e.key === "j" || e.key === "ArrowLeft") seek(v.currentTime - 5);
      else if (e.key === "l" || e.key === "ArrowRight") seek(v.currentTime + 5);
      else if (e.key === "m") { e.preventDefault(); mark(); }
      else if (e.key === "a" && cur && !cur.ok && !cur.open && !cur.fixed) approve(true); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [cur, step]);
  useKeys("Đăng video dài", [["Space", "Phát / dừng"], ["J / L", "Lùi / tới 5 giây"], ["M", "Dừng + chèn mốc góp ý"], ["A", "Duyệt video · sang Ảnh bìa"]]);

  if (!L) return <div className="pg-longreview"><div className="lr-empty">Đang tải…</div></div>;
  if (!L.length) return <div className="pg-longreview"><div className="lr-empty">Dự án này chưa có bản dài nào đã render (file <b>00 …mp4</b> trong thư mục thành phẩm của tập).</div></div>;

  const ch = cur.chapters || [], dur = t.d || 1;
  const chNow = ch.reduce((a, c, i) => c.t <= t.ct + 0.1 ? i : a, -1);
  const left = cur.open + cur.fixed;
  return <><div className={"pg-longreview" + (step === "bia" ? " top" : "")}>
    <div className="lr-tabs">{L.map(x => <button key={x.ep} className={x.ep === ep ? "on" : ""} onClick={() => setSp({ p: pid, e: x.ep }, { replace: true })}>
      {x.cover ? <img src={x.cover} alt="" /> : <i className="noimg">chưa có bìa</i>}<span><b>{clean(x.meta.ok_t ? x.meta.title : x.title)}</b><em className={x.done ? "ok" : x.stale ? "stale" : ""}>{stText(x)}</em></span></button>)}</div>

    <nav className="lr-steps" aria-label="Các bước đăng video dài">
      {STEPS.map(([k, l], i) => <button key={k} className={(step === k ? "on" : "") + (cur.steps[k] ? " ok" : "")} aria-current={step === k ? "step" : undefined} onClick={() => go(k)}><i>{cur.steps[k] ? "✓" : i + 1}</i>{l}</button>)}
      <a className={"end" + (cur.done ? " ok" : "")} href="https://studio.youtube.com/" target="_blank" rel="noreferrer"><i>{cur.done ? "✓" : 4}</i>Đăng lên YouTube</a>
    </nav>

    {step === "chu" && <Meta key={cur.ep} pid={pid} name={name} cur={cur} post={post} go={go} />}

    {step === "video" && <div className="lr-main">
      <div className="lr-watch">
        <div className="lr-player"><video key={cur.src} ref={vid} src={cur.src} poster={cur.cover} controls playsInline preload="metadata" /></div>
        {ch.length > 0 && <div className="lr-chbar" title="Bấm để nhảy tới chương">{ch.map((c, i) => { const e = i + 1 < ch.length ? ch[i + 1].t : dur;
          const fill = Math.max(0, Math.min(1, (t.ct - c.t) / Math.max(1, e - c.t)));
          return <button key={i} style={{ flex: Math.max(1, e - c.t) }} className={i === chNow ? "on" : ""} onClick={() => play(c.t)} title={`${mmss(c.t)} ${c.l}`}><i style={{ width: fill * 100 + "%" }} /></button>; })}
          {(cur.notes || []).filter(n => n.t != null && n.st !== "ok").map(n => <span key={n.id} className="pin" style={{ left: (n.t / dur) * 100 + "%" }} title={n.text} onClick={() => play(Math.max(0, n.t - 1))} />)}</div>}
        <h1>{clean(cur.meta.title || cur.title)}</h1>
        <div className="lr-chan"><span className="av">{(name || pid).split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase()}</span><div><b>{name || pid}</b><em>{mmss(t.d)} · {cur.file}</em></div></div>
        {ch.length > 0 && <div className="lr-chapters"><div className="h">Chương</div>{ch.map((c, i) => <button key={i} className={i === chNow ? "on" : ""} onClick={() => play(c.t)}><span>{mmss(c.t)}</span>{c.l}</button>)}</div>}
      </div>

      <aside className="lr-side">
        {cur.ok
          ? <section className="lr-hero done"><b>✓ Đã duyệt video</b>{!cur.done && <button className="btn go" onClick={() => go(nextOf(cur))}>Tiếp: {STEPS.find(s => s[0] === nextOf(cur))[1]} →</button>}<a href="#" onClick={e => { e.preventDefault(); approve(false); }}>bỏ duyệt</a></section>
          : <section className="lr-hero">
            {cur.stale && <div className="stale">Bản này đã render lại sau lần bạn duyệt, xem lại rồi duyệt lần nữa.</div>}
            <b>Xem xong, bản dài này ổn chưa?</b>
            <div className="row"><button className="btn go" disabled={busy || left > 0} onClick={() => approve(true)}>👍 Duyệt · sang Ảnh bìa<kbd>A</kbd></button>
              <button className="btn ghost" onClick={mark}>✎ Chưa đạt<kbd>M</kbd></button></div>
            {left > 0 && <div className="meta">Còn {left} góp ý chưa xong, xác nhận hết rồi mới duyệt được.</div>}
          </section>}

        <section className="ck"><div className="h">Máy soát file render</div>{cur.qc ? cur.qc.map(c => <div key={c.l} className={c.ok ? "ok" : "bad"}>{c.ok ? "✓" : "✗"} {c.t != null ? <a href="#" onClick={e => { e.preventDefault(); play(Math.max(0, c.t - 1)); }}>{c.l}</a> : c.l}</div>) : <div className="meta">Đang soát tiếng, màn đen, chỗ câm…</div>}</section>

        <section className="lr-note">
          <div className="h">Góp ý để Claude sửa</div>
          <textarea ref={ta} value={txt} onChange={e => setTxt(e.target.value)} placeholder="Bấm ＋ Chèn mốc lúc thấy chỗ chưa ổn rồi ghi. Ví dụ: thẻ hiện trễ, cắt hụt chữ, chữ sai chính tả…"
            onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} />
          <div className="row"><button className="btn ghost" onClick={mark}>＋ Chèn mốc <b>{mmss(at ?? t.ct)}</b></button>
            {at != null && <span className="at">mốc {mmss(at)} <a href="#" onClick={e => { e.preventDefault(); setAt(null); }}>×</a></span>}
            <button className="btn" disabled={busy || !txt.trim()} onClick={send}>Ghi góp ý<kbd>⌘⏎</kbd></button></div>
        </section>

        <section className="lr-list">
          {(cur.notes || []).length === 0 ? <div className="meta">Chưa có góp ý nào.</div>
            : [...cur.notes].sort((a, b) => (a.t ?? 1e9) - (b.t ?? 1e9)).map(n => <div key={n.id} className={"n " + n.st}>
              <div className="nt">{n.t != null && <a href="#" onClick={e => { e.preventDefault(); play(Math.max(0, n.t - 1)); }}>{mmss(n.t)}</a>}<em>{ST[n.st]}</em></div>
              <p>{n.text}</p>{n.reply && <p className="rp">Claude: {n.reply}</p>}
              <div className="na">{n.st === "fixed" && <><button onClick={() => post("vlong_set", { id: n.id, st: "ok" })}>Ổn rồi</button><button onClick={() => post("vlong_set", { id: n.id, st: "open" })}>Chưa, sửa tiếp</button></>}
                {n.st === "open" && <button onClick={() => post("vlong_set", { id: n.id, st: "del" })}>Xoá</button>}</div>
            </div>)}
        </section>
      </aside>
    </div>}
  </div>
    {step === "bia" && <Cover key={cur.ep} pid={pid} name={name} cur={cur} reload={load} next={() => go(cur.steps.chu ? "chu" : nextOf({ ...cur, steps: { ...cur.steps, bia: true } }))} />}
  </>;
}

// Bước 2: Xưởng ảnh bìa ngay tại đây. Chốt bìa 16:9 là xong bước; bìa reel nằm cùng dãy, không chặn video dài.
function Cover({ pid, name, cur, reload, next }) {
  const [slug, setSlug] = useState(cur.bia.bo), [rivals, setRivals] = useState(null);
  useEffect(() => { api("/api/thumb_rivals?p=" + encodeURIComponent(pid)).then(r => setRivals(r.list || [])); }, [pid]);
  const changed = useCallback(() => reload(), [pid]);
  if (!cur.bia.bo) return <div className="pg-longreview top"><div className="lr-empty">{cur.cover ? <><img className="lr-onecov" src={cur.cover} alt="Ảnh bìa hiện có" /><p>Tập này đã có sẵn ảnh bìa trong thư mục thành phẩm.</p><button className="btn go" onClick={next}>Tiếp: Tiêu đề + mô tả →</button></>
    : <p>Tập này chưa có bộ bìa. Nhắn Claude “làm bìa cho {cur.ep}” để tạo 3 bản 16:9 từ mặt mình trong video.</p>}</div></div>;
  // Xưởng nằm ngoài .pg-longreview: CSS .yt/.tx/.btn/.row của trang này từng đè lên khung xem thử, chữ bìa bé tí
  return <>
    <div className="pg-longreview top"><div className="lr-bar"><span>{cur.bia.ok ? "✓ Bìa 16:9 đã chốt." : "Chọn 1 trong 3 bản, chỉnh trên ảnh, bấm Kiểm rồi Chốt."} <em>{cur.bia.reels[1] > 0 && `Bìa reel ${cur.bia.reels[0]}/${cur.bia.reels[1]}, làm sau cũng được.`}</em></span>
      <button className="btn go" disabled={!cur.bia.ok} onClick={next}>Tiếp: Tiêu đề + mô tả →</button></div></div>
    <div className="pg-thumbs lr-embed"><main className="tm"><Studio key={slug} pid={pid} slug={slug} rivals={rivals} chan={name || pid} onChanged={changed} onOpen={setSlug} /></main></div>
  </>;
}

// Bước 3: chữ YouTube. Bên trái sửa, bên phải là thẻ video ở cỡ điện thoại + dòng soát ✓/✗ của máy.
function Meta({ pid, name, cur, post, go }) {
  const [m, setM] = useState(cur.meta), [busy, setBusy] = useState(false);
  const dirty = ["title", "description", "tags"].some(k => m[k] !== cur.meta[k]);
  const set = (k, v) => setM(x => ({ ...x, [k]: v }));
  const save = async ok => { setBusy(true); const r = await post("vlong_meta", { title: m.title, description: m.description, tags: m.tags, ok }); setBusy(false); if (r) { setM(r.meta); toast(ok ? (r.done ? "Đủ bộ · video sẵn sàng đăng" : "Đã chốt chữ") : "Đã lưu, máy soát lại rồi"); } };
  const copy = async (t, l) => { try { await navigator.clipboard.writeText(t); toast("Đã chép " + l); } catch { toast("Không chép được", { err: true }); } };
  const swap = t => setM(x => ({ ...x, title: t, alts: [x.title, ...x.alts.filter(a => a !== t)].filter(Boolean) }));
  // chép mốc chương thật của bản cắt đè lên các dòng mốc trong mô tả (giữ phần chữ còn lại)
  const fixCh = () => { const re = /^\s*(\d+:)?\d{1,2}:\d{2}\s/, ls = m.description.split("\n"), i = ls.findIndex(l => re.test(l)), rest = ls.filter(l => !re.test(l));
    const ch = cur.cut.map(c => `${mmss(c.t)} ${c.l}`); rest.splice(i < 0 ? rest.length : i, 0, ...(i < 0 ? ["", ...ch] : ch)); set("description", rest.join("\n")); };
  const ok = cur.steps.chu && !dirty, miss = STEPS.filter(([k]) => k !== "chu" && !cur.steps[k]);
  const F = (k, l, hint, el) => <div className="f"><div className="fh"><b>{l}</b><span>{hint}</span><button className="btn ghost s" onClick={() => copy(m[k], l.toLowerCase())}>Chép</button></div>{el}</div>;
  return <div className="lr-meta">
    <div className="ed">
      {F("title", "Tiêu đề", <em className={m.title.length > 60 ? "bad" : ""}>{m.title.length}/60</em>, <input value={m.title} aria-label="Tiêu đề" onChange={e => set("title", e.target.value)} />)}
      {m.alts.length > 0 && <div className="alts"><span>Đổi sang:</span>{m.alts.map(a => <button key={a} onClick={() => swap(a)}>{a}</button>)}</div>}
      {F("description", "Mô tả", <em>{m.description.length}/5000</em>, <textarea value={m.description} aria-label="Mô tả" rows={18} onChange={e => set("description", e.target.value)} />)}
      {cur.cut.length > 0 && <button className="btn ghost s" onClick={fixCh}>Lấy lại mốc chương theo bản cắt</button>}
      {F("tags", "Tag", <em>cách nhau bằng dấu phẩy</em>, <textarea value={m.tags} aria-label="Tag" rows={3} onChange={e => set("tags", e.target.value)} />)}
    </div>
    <aside className="lr-side">
      <section className="yt"><div className="im">{cur.cover ? <img src={cur.cover} alt="" /> : <button onClick={() => go("bia")}>Chưa có bìa · làm bước 2</button>}<span>{mmss(cur.dur)}</span></div>
        <div className="tx"><b>{m.title || "Chưa có tiêu đề"}</b><em>{name} · Mới</em></div></section>
      <section className="ck">{cur.check.map(c => <div key={c.l} className={c.ok ? "ok" : c.must ? "bad" : "warn"}>{c.ok ? "✓" : "✗"} {c.l}</div>)}{dirty && <div className="meta">Đang sửa, bấm Lưu để máy soát lại.</div>}</section>
      <section className="lr-hero">{ok ? <><b>✓ Đã chốt chữ</b>{cur.done ? <div className="row"><a className="btn go" href="https://studio.youtube.com/" target="_blank" rel="noreferrer">Mở YouTube Studio ↗</a></div> : <div className="meta">Còn thiếu: {miss.map(([k, l]) => <a key={k} href="#" onClick={e => { e.preventDefault(); go(k); }}>{l} </a>)}</div>}</>
        : <div className="row"><button className="btn go" disabled={busy} onClick={() => save(true)}>Chốt chữ{miss.length ? "" : ""}</button>{dirty && <button className="btn ghost" disabled={busy} onClick={() => save(false)}>Lưu</button>}</div>}</section>
    </aside>
  </div>;
}
