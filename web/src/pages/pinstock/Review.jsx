// Duyệt pin kiểu điện thoại (01/12/2026): mobile first, giữa là iPhone lướt dọc y như Facebook Reels,
// phải là bảng thao tác nhanh có phím tắt. Lướt = J/K hoặc ↑↓ hoặc cuộn như trên máy thật.
// Khung máy, số đo và icon lấy từ khung "Xem như điện thoại" của Video ngắn (pages/videos/Phone.jsx).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IC } from "../videos/icons.jsx";
import { api, mem } from "../../lib/api.js";
import "./review.css";

const fmt = n => !n ? "0" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "").replace(".", ",") + " Tr" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "").replace(".", ",") + " N" : String(n);
const mmss = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "?";
const srcOf = it => it.preview || (it.hls ? `/api/pin_prev?id=${it.id}` : it.src);
const shapeTxt = it => { const r = (it.h || it.th || 16) / (it.w || it.tw || 9); return r > 1.7 ? "Dọc 9:16" : r > 1.25 ? "Dọc 4:5 / 3:4" : r < 0.8 ? "Ngang" : "Vuông"; };
const K = ({ k }) => <kbd className="rk">{k}</kbd>;

export default function Review({ items, start, st, onPick, onSkip, skipped, onRel, onReveal, onClose, more, title, counts, onMark, onBg, bgIds }) {
  const feed = useRef(null), secs = useRef({}), vids = useRef({});
  const [ai, setAi] = useState(start || 0);
  const [muted, setMuted] = useState(() => mem("pin-rv-mute") !== "0");
  const [clean, setClean] = useState(false), [safe, setSafe] = useState(false);
  const [auto, setAuto] = useState(() => mem("pin-rv-auto") !== "0");   // tải / bỏ qua xong tự sang video kế
  const [k, setK] = useState(1);
  const [ps, setPs] = useState(false), [liked, setLiked] = useState({});
  const it = items[ai] || {};
  const s = st[it.id] || (it.saved ? "ok" : skipped.has(it.id) ? "skip" : "");

  useLayoutEffect(() => { const f = () => setK(+Math.min((innerHeight - 32) / 876, 1.05, innerWidth < 900 ? (innerWidth - 8) / 417 : 9).toFixed(4)); f(); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  useLayoutEffect(() => { if (feed.current) feed.current.scrollTop = (start || 0) * feed.current.clientHeight; }, []);   // eslint-disable-line
  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setAi(+e.target.dataset.i); }), { root: feed.current, threshold: .7 });
    Object.values(secs.current).forEach(x => x && io.observe(x)); return () => io.disconnect();
  }, [items.length]);
  useEffect(() => {   // phát reel đang xem, dừng các reel khác; gần cuối thì tải thêm
    Object.entries(vids.current).forEach(([id, x]) => { if (x && id !== it.id) x.pause(); });
    const x = vids.current[it.id]; if (x) { x.muted = muted; x.currentTime = 0; x.play().catch(() => {}); }
    setPs(false);
    if (ai >= items.length - 4 && more) more();
    const next = items.slice(ai + 1, ai + 4).filter(x => x.hls && !x.preview).map(x => x.id);   // chuyển sẵn 3 video kế (bản nhẹ); video đang xem tự phát ngay khi đang chuyển
    if (next.length) api("/api/pin_warm", { ids: next });
  }, [ai, it.id]);   // eslint-disable-line
  useEffect(() => { Object.values(vids.current).forEach(x => x && (x.muted = muted)); mem("pin-rv-mute", muted ? "1" : "0"); }, [muted]);
  useEffect(() => { mem("pin-rv-auto", auto ? "1" : "0"); }, [auto]);

  const go = d => { const F = feed.current; if (F) F.scrollBy({ top: d * F.clientHeight, behavior: "smooth" }); };
  const toggle = () => { const x = vids.current[it.id]; if (!x) return; if (x.paused) x.play().catch(() => {}); else x.pause(); };
  const dl = () => { if (!it.id) return; if (s === "ok") return onReveal(it); onPick(it); if (auto) setTimeout(() => go(1), 250); };
  const skip = () => { if (!it.id) return; onSkip(it); if (auto) go(1); };

  const R = useRef(); R.current = { dl, skip, go, toggle, it, setMuted, setClean, setSafe, setAuto, onRel, onReveal, onClose, s, onMark, onBg };
  useEffect(() => {
    const h = e => {
      const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const r = R.current, key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const map = {
        j: () => r.go(1), ArrowDown: () => r.go(1), k: () => r.go(-1), ArrowUp: () => r.go(-1),
        d: r.dl, Enter: r.dl, x: r.skip, s: r.skip, " ": r.toggle,
        m: () => r.setMuted(m => !m), e: () => r.setClean(c => !c), w: () => r.setSafe(c => !c), a: () => r.setAuto(c => !c),
        r: () => r.it.id && r.onRel(r.it), o: () => r.it.id && open(`https://www.pinterest.com/pin/${r.it.id}/`, "_blank", "noopener"),
        p: () => r.it.id && r.onBg && r.onBg(r.it),
        f: () => r.s === "ok" && r.onReveal(r.it), l: () => r.s === "ok" && r.onMark && r.onMark(r.it), Escape: r.onClose,
      };
      if (map[key]) { e.preventDefault(); e.stopImmediatePropagation(); map[key](); }
    };
    document.addEventListener("keydown", h, true); return () => document.removeEventListener("keydown", h, true);
  }, []);

  const nOk = items.filter(x => (st[x.id] || (x.saved ? "ok" : "")) === "ok").length, nSkip = items.filter(x => skipped.has(x.id)).length;
  const now = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

  return <div className="pin-rv">
    <div className="rv-wrap">
      <aside className="rv-side">
        <b className="rv-n">{ai + 1} <small>/ {items.length}{more ? "+" : ""}</small></b>
        <span className="rv-q">{title}</span>
        <div className="rv-bar"><i style={{ width: `${100 * (ai + 1) / Math.max(1, items.length)}%` }} /></div>
        <div className="rv-cnt"><span className="ok">✓ {nOk} đã tải</span><span className="sk">✕ {nSkip} bỏ qua</span><span>{Math.max(0, items.length - nOk - nSkip)} chưa xem</span></div>
        {counts && <div className="rv-batch"><span>Thư mục Chờ đăng</span><b>{counts.wait || 0} video</b><span>đã lên lịch {counts.scheduled || 0}</span></div>}
        <div className="rv-tools">
          <button type="button" className={!muted ? "on" : ""} onClick={() => setMuted(!muted)}>{muted ? "🔇 Tiếng tắt" : "🔊 Tiếng bật"}<K k="M" /></button>
          <button type="button" className={clean ? "on" : ""} onClick={() => setClean(!clean)}>Ẩn giao diện<K k="E" /></button>
          <button type="button" className={safe ? "on" : ""} onClick={() => setSafe(!safe)}>Vùng an toàn<K k="W" /></button>
        </div>
      </aside>

      <div className="phone" style={{ "--k": k }}><div className="bz"><div className={["scrn fb", clean ? "clean" : "", safe ? "sz" : ""].join(" ")}>
        <div className="sb"><b>{now}</b><span className="isl" /><span className="sbr">▂▄▆ 5G <i className="bat" /></span></div>
        <div className="tb"><b>Reels</b><span className="sp" /><IC.search /><IC.dotc /></div>
        <div className="feed" ref={feed}>{items.map((x, i) => {
          const near = Math.abs(i - ai) <= 1, xs = st[x.id] || (x.saved ? "ok" : skipped.has(x.id) ? "skip" : "");
          return <section key={x.id} className={"rl" + (i === ai && ps ? " ps" : "")} data-i={i} ref={el => { secs.current[x.id] = el; }}>
            {x.thumb && <img className="po" src={x.thumb} alt="" referrerPolicy="no-referrer" />}
            {near && <video ref={el => { vids.current[x.id] = el; }} src={srcOf(x)} playsInline loop muted={muted} preload="auto" onPlay={() => i === ai && setPs(false)} onPause={() => i === ai && setPs(true)} />}
            <div className="tap" onClick={toggle} onDoubleClick={() => setLiked(o => ({ ...o, [x.id]: !o[x.id] }))} /><div className="paused">▶</div>
            {xs && <span className={"rv-tag " + xs}>{xs === "ok" ? "✓ ĐÃ TẢI" : xs === "dl" ? "ĐANG TẢI…" : xs === "err" ? "LỖI TẢI" : "✕ BỎ QUA"}</span>}
            <div className="safe"><i className="z1" /><i className="z2" /><i className="z3" /><em>vùng an toàn</em></div>
            <div className="rail">
              <button type="button" className={"ra lk" + (liked[x.id] ? " on" : "")} onClick={() => setLiked(o => ({ ...o, [x.id]: !o[x.id] }))}><span><IC.like /></span><b>{fmt(x.saves)}</b></button>
              <button type="button" className="ra"><span><IC.cmt /></span><b>0</b></button>
              <button type="button" className="ra"><span><IC.share /></span><b>0</b></button>
              <button type="button" className="ra"><span><IC.save /></span><b>0</b></button>
              <button type="button" className="ra"><IC.dots /></button>
            </div>
            <div className="bot">
              <div className="who"><span className="av2">{(x.by || "P").slice(0, 1).toUpperCase()}</span>
                <div className="nm"><b>{x.by || "Pinterest"}</b><div className="mu"><span className="note">♫</span><span className="mq"><span>Âm thanh gốc · {x.by || x.user || "Pinterest"}</span></span></div></div>
                <span className="fl">Theo dõi</span></div>
              {(x.title || x.desc) && <div className="cp"><span className="tx">{x.title || x.desc}</span></div>}
              <div className="cm"><i />Viết bình luận…</div>
            </div>
          </section>; })}</div>
        <div className="nb"><span><IC.home /></span><span className="on"><IC.reel /></span><span><IC.user /></span><span><IC.bell /></span><span className="me" /></div>
        <div className="hb" />
      </div></div></div>

      <aside className="rv-work">
        <div className="rv-h"><span>Pin {it.id}</span><button type="button" className="x" onClick={onClose} title="Thoát (Esc)">×<K k="Esc" /></button></div>
        <div className="rv-info">
          <b className="ttl">{it.title || it.desc || "Không tiêu đề"}</b>
          <dl>
            <dt>Người đăng</dt><dd>{it.by || "—"}{it.user ? ` · @${it.user}` : ""}</dd>
            <dt>Lượt lưu</dt><dd>{(it.saves || 0).toLocaleString("vi-VN")}</dd>
            <dt>Ngày đăng</dt><dd>{it.created || "—"}</dd>
            <dt>Video</dt><dd>{shapeTxt(it)} · {it.w || "?"}×{it.h || "?"} · {mmss(it.dur)}</dd>
          </dl>
        </div>
        <div className="rv-act">
          <button type="button" className={"big dl " + (s === "ok" ? "done" : s === "dl" ? "run" : "")} onClick={dl}>
            {s === "ok" ? "✓ Đã tải · mở thư mục" : s === "dl" ? "Đang tải…" : s === "err" ? "Lỗi, tải lại" : "⤓ Tải về máy"}<K k="D" /></button>
          {onBg && <button type="button" className={"big bgp" + (bgIds && bgIds.has(String(it.id)) ? " done" : "")} onClick={() => it.id && onBg(it)}>{bgIds && bgIds.has(String(it.id)) ? "🎙 Đã có trong nền podcast" : "🎙 Thêm vào nền podcast"}<K k="P" /></button>}
          <button type="button" className={"big sk" + (s === "skip" ? " done" : "")} onClick={skip}>{s === "skip" ? "✕ Đã bỏ qua" : "✕ Bỏ qua"}<K k="X" /></button>
          <div className="row">
            <button type="button" onClick={() => go(-1)}>↑ Video trước<K k="K" /></button>
            <button type="button" onClick={() => go(1)}>↓ Video kế<K k="J" /></button>
          </div>
          <div className="row">
            <button type="button" onClick={() => it.id && onRel(it)}>≈ Reel giống pin này<K k="R" /></button>
            <button type="button" onClick={() => it.id && open(`https://www.pinterest.com/pin/${it.id}/`, "_blank", "noopener")}>↗ Mở Pinterest<K k="O" /></button>
          </div>
          {s === "ok" && onMark && <button type="button" className="mkb" onClick={() => onMark(it)}>✓ Đã lên lịch Facebook · chuyển khỏi Chờ đăng<K k="L" /></button>}
          <label className="auto"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> Tải / bỏ qua xong tự sang video kế <K k="A" /></label>
        </div>
        <div className="rv-keys">
          <b>Phím tắt</b>
          <ul>
            <li><K k="J" /><K k="↓" /> video kế · <K k="K" /><K k="↑" /> video trước</li>
            <li><K k="D" /><K k="⏎" /> tải · <K k="P" /> nền podcast · <K k="X" /> bỏ qua · <K k="F" /> mở thư mục</li>
            <li><K k="L" /> đã lên lịch Facebook (chuyển khỏi Chờ đăng)</li>
            <li><K k="Space" /> dừng / phát · <K k="M" /> tiếng</li>
            <li><K k="R" /> reel giống pin này · <K k="O" /> mở Pinterest</li>
            <li><K k="E" /> ẩn giao diện · <K k="W" /> vùng an toàn · <K k="Esc" /> thoát</li>
          </ul>
        </div>
      </aside>
    </div>
  </div>;
}
