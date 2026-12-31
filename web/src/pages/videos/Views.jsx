// 4 kiểu xem danh sách video: Lưới · Mẫu ↔ Bản của mình · Danh sách · Slider. Bấm 1 video = mở khung điện thoại.
import { useEffect, useRef } from "react";
import Icon from "../../shell/icons.jsx";
import { chanName } from "../../shell/Bar.jsx";
import { useV } from "./ctx.js";
import { LABEL, PLANK, STATS, cl, date, fmt, isPlan, isEp, named, statOfS } from "./util.js";

const STN = Object.fromEntries(STATS);

const cloneSrc = (key, S) => cl(key, `${key}_clone.mp4?v=${(S[key] || {}).cur_md5 || ""}`);
const planTitle = (v, S) => (S[v.key] || {}).title || v.caption || v.key;
// Video tự dựng từ Kế hoạch nội dung không có kênh gốc: hiện tên bài (câu hỏi), không hiện @ke-hoach, lượt xem 0, viral 0.0x
const Who = ({ v, S }) => isPlan(v) ? <span title={planTitle(v, S)}>{planTitle(v, S)}</span> : isEp(v) ? <span title={v.caption}>{v.caption}</span> : <>@{v.handle}</>;
const Nums = ({ v }) => named(v) ? null : <><span>👁 {fmt(v.views)}</span><span>{(v.outlier || 0).toFixed(1)}x</span></>;
const stop = f => e => { e.stopPropagation(); f(e); };

// Nhãn tiến độ trên thẻ: Mẫu · Dựng · Video · Duyệt · Đã đăng (+ Bộ vẽ cũ / Luật cũ ở danh sách)
function Steps({ k, s, cls, stale }) {
  const run = s.running ? s.step : "";
  const I = (lab, ok, st) => <i className={[ok ? "ok" : "", run && run === st ? "run" : ""].join(" ")}>{lab}</i>;
  return <span className={cls}>{!PLANK(k) && I("Mẫu", s.extracted, "extract")}{I("Dựng", s.cloned, null)}{I("Video", s.rendered, "render")}
    {s.rendered && !s.used && I("Duyệt", s.approved, null)}{s.used && <i className="ok used">Đã đăng</i>}
    {stale && s.stale && s.stale.lib && <i className="old" title="MP4 render bằng bộ vẽ cũ: bấm Render lại là xong, không cần Claude">Bộ vẽ cũ</i>}
    {stale && s.stale && s.stale.rules && <i className="old" title="Film dựng theo luật cũ: gửi góp ý để Claude sửa, hoặc dựng lại">Luật cũ</i>}</span>;
}

function Card({ v }) {
  const { DATA, STATE, LIVE, STAT, openPhone, reelDel, reelGet, reelUsed, getting } = useV();
  const ten = chanName({ handle: v.handle, ...(DATA.accounts[v.account] || {}) });
  const qs = STATE[v.key] || {}, thumb = v.thumb || v.thumb_url || "";
  const cls = v.outlier >= 3 ? "hot" : v.outlier >= 1.5 ? "mid" : "";
  const mineT = qs.title && (qs.used || qs.rendered) && ["used", "mp4", "sched", "review"].includes(STAT);
  return (
    <div className={"card" + (qs.used ? " isused" : "")} data-key={v.key} onClick={() => openPhone(v.key)}>
      <div className="thumb" style={{ backgroundImage: `url('${thumb}')` }}>
        {LABEL[v.platform] && !named(v) && <span className={"badge " + v.platform}>{LABEL[v.platform]}</span>}
        {!named(v) && <span className={"viral " + cls} title="Lượt xem so với mức thường thấy của kênh">{(v.outlier || 0).toFixed(1).replace(".", ",")}x</span>}
        {LIVE && (qs.running ? <span className="cst run">Đang chạy</span> : STAT === "all" && (qs.cloned || qs.rendered) ? <span className="cst">{STN[statOfS(qs)] || ""}</span> : null)}
        {LIVE && <button className="rdel" title="Xoá sạch video này (phím D) · 6 giây hoàn tác · lần quét sau không lấy lại" aria-label="Xoá video" onClick={stop(() => reelDel(v.key))}><Icon k="trash" /></button>}
        {LIVE && qs.rendered && <div className="qk">
          <button disabled={!!getting[v.key]} onClick={stop(() => reelGet(v.key))}>{getting[v.key] ? "Đang lấy…" : "Tải + chép"}</button>
          <button className="g" title={qs.used ? "Bỏ đánh dấu đã đăng" : "Đánh dấu đã đăng"} onClick={stop(() => reelUsed(v.key, !qs.used))}>{qs.used ? "↩" : "✓"}</button></div>}
      </div>
      <div className="info">
        {mineT ? <><div className="acc mine" title={qs.title}>{qs.title}</div>{!named(v) && <div className="src">{isEp(v) ? "Bản của mình" : `từ ${ten}`}{qs.used && qs.used.t ? ` · đăng ${new Date(qs.used.t * 1000).toLocaleDateString("vi-VN")}` : ""}</div>}</>
          : named(v) ? <div className="acc mine" title={qs.title || v.caption}>{qs.title || v.caption}</div> : <div className="cap" title={v.caption}>{v.caption || "Không có caption"}</div>}
        {v.platform === "plan" ? <div className="tag2">Dựng {date(v.ts)}{v.duration ? " · " + Math.round(v.duration) + "s" : ""}</div>
          : isEp(v) ? <div className="tag2">Dựng {date(v.ts)}{v.duration ? " · " + Math.round(v.duration) + "s" : ""}</div>
          : <><div className="stats"><span>{v.metric_name === "views" ? <><b>{fmt(v.views)}</b> xem</> : <><b>{fmt(v.likes)}</b> thích</>}</span><span>{date(v.ts)}</span></div>
            {!mineT && <div className="src">{ten}</div>}</>}
      </div>
    </div>
  );
}

// 1:1: rê chuột = phát cả hai, nút ▶ = phát lại từ đầu cùng lúc
function Pair({ v }) {
  const { STATE, openPhone } = useV();
  const s = STATE[v.key] || {}, th = v.thumb || v.thumb_url || "", box = useRef(null);
  const vs = () => [...box.current.querySelectorAll("video")];
  return (
    <div className="pair" data-key={v.key}>
      <div className="two" ref={box} onMouseEnter={() => vs().forEach(x => x.play().catch(() => {}))} onMouseLeave={() => vs().forEach(x => x.pause())}>
        <div className="pv2" style={{ backgroundImage: `url('${th}')` }}>{v.file && <video data-og="" src={v.file} poster={th} preload="none" playsInline muted loop />}<span className="lb">{isPlan(v) ? "BÌA" : "GỐC"}</span></div>
        {s.rendered ? <div className="pv2"><video data-cl="" src={cloneSrc(v.key, STATE)} preload="metadata" playsInline muted loop /><span className="lb c">{isPlan(v) ? "BẢN DỰNG" : "CLONE"}</span></div>
          : <div className="pv2 nocl">{s.running ? <><b style={{ color: "var(--accent)" }}>Đang chạy…</b><span>{s.msg || ""}</span></> : s.cloned ? <>Đã dựng<br />chưa xuất video</> : s.extracted ? <>Đã đọc mẫu<br />chưa dựng</> : "Chưa dựng"}
            <button className="btn ghost" onClick={() => openPhone(v.key)} style={{ padding: "5px 10px", fontSize: 12 }}>Mở Studio</button></div>}
      </div>
      <div className="row"><b className={isPlan(v) ? "pt" : ""}><Who v={v} S={STATE} /></b><Nums v={v} /><Steps k={v.key} s={s} cls="stl" stale /><span className="sp" />
        {s.rendered && v.file && <button className="btn ghost" onClick={() => vs().forEach(x => { x.currentTime = 0; x.muted = !x.hasAttribute("data-cl"); x.play().catch(() => {}); })}>▶ Phát cùng lúc</button>}
        <button className="btn ghost" onClick={() => openPhone(v.key)}>📱 Lướt</button><button className="btn ghost" onClick={() => openPhone(v.key)}>Studio</button></div>
    </div>
  );
}

function Row({ v }) {
  const { STATE, LIVE, openPhone } = useV();
  const th = v.thumb || v.thumb_url || "";
  return (
    <div className="li" data-key={v.key} onClick={() => openPhone(v.key)}><div className="im" style={{ backgroundImage: `url('${th}')` }} />
      <div className="tx"><div className="acc"><Who v={v} S={STATE} /> <span className="meta">{LABEL[v.platform] || ""}{v.duration ? ` · ${Math.round(v.duration)}s` : ""}</span></div><div className="cap">{v.caption || <i>không có caption</i>}</div></div>
      <div className="num">{named(v) ? <span>–</span> : <><b>{fmt(v.views)}</b><span>lượt xem</span></>}</div>
      <div className="num">{named(v) ? <span>–</span> : <><b>{(v.outlier || 0).toFixed(1)}x</b><span>viral</span></>}</div>
      <div className="hm">{LIVE && <Steps k={v.key} s={STATE[v.key] || {}} cls="stl" stale />}</div>
      <div className="num hm"><span>{date(v.ts) || "–"}</span></div></div>
  );
}

function Slide({ v }) {
  const { STATE, LIVE, openPhone } = useV();
  const s = STATE[v.key] || {}, th = v.thumb || v.thumb_url || "", vid = useRef(null);
  const sw = (on, e) => { const b = e.currentTarget; b.parentNode.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
    if (vid.current) { vid.current.src = on === "cl" ? cloneSrc(v.key, STATE) : v.file; vid.current.play().catch(() => {}); } };
  return (
    <div className="slide" data-key={v.key}>
      <div className="sv" style={{ backgroundImage: `url('${th}')` }}>{v.file && <video ref={vid} src={v.file} poster={th} preload="none" playsInline muted loop controls />}
        {s.rendered && v.file && <div className="sw"><button className="on" onClick={e => sw("og", e)}>Gốc</button><button onClick={e => sw("cl", e)}>Bản mình</button></div>}</div>
      <div className="meta2"><b><Who v={v} S={STATE} /></b><Nums v={v} />{LIVE && <Steps k={v.key} s={s} cls="stl" stale />}
        <button className="btn ghost" onClick={() => openPhone(v.key)} style={{ marginLeft: "auto" }}>📱</button><button className="btn ghost" onClick={() => openPhone(v.key)} style={{ marginLeft: 0 }}>Studio</button></div>
    </div>
  );
}

function Slider({ list }) {
  const tr = useRef(null);
  const { phone } = useV();
  const step = d => { const t = tr.current, sl = t && t.querySelector(".slide"); if (sl) t.scrollBy({ left: d * (sl.offsetWidth + 18), behavior: "smooth" }); };
  // slide hiện ≥60% thì tự phát, ra khỏi khung thì dừng
  useEffect(() => {
    const t = tr.current; if (!t) return;
    const io = new IntersectionObserver(es => es.forEach(e => { const x = e.target.querySelector("video"); if (!x) return; e.isIntersecting ? x.play().catch(() => {}) : x.pause(); }), { root: t, threshold: .6 });
    t.querySelectorAll(".slide").forEach(sl => io.observe(sl));
    return () => io.disconnect();
  }, [list]);
  const P = useRef(); P.current = { phone, step };
  useEffect(() => {
    const k = e => { if (P.current.phone || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      if (e.key === "ArrowRight") P.current.step(1); if (e.key === "ArrowLeft") P.current.step(-1); };
    document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k);
  }, []);
  return <div className="slider"><button className="nav p" aria-label="Trước" onClick={() => step(-1)}>‹</button>
    <div className="track" ref={tr}>{list.map(v => <Slide key={v.key} v={v} />)}</div>
    <button className="nav n" aria-label="Sau" onClick={() => step(1)}>›</button></div>;
}

export default function Views() {
  const { ready, filtered: list, VIEW, q, STAT, mine, projects, pid, DATA } = useV();
  if (!ready) return <div className="empty">Đang tải dự án…</div>;
  if (!list.length) {
    const nAcc = projects ? ((projects.find(p => p.id === pid) || {}).accounts || []).length : Object.keys(DATA.accounts).length;
    return <div className="empty">{q.trim() ? <>Không tìm thấy video nào khớp “{q.trim()}”{STAT !== "all" ? " ở tab này" : ""}. Thử ít chữ hơn, hoặc gõ số bài như <b>#5</b>.</>
      : nAcc || mine.length ? (STAT !== "all" ? "Chưa có video nào ở trạng thái này." : "Không có video nào khớp bộ lọc.")
      : <>Chưa có video nào. Bấm <b>Đối thủ</b> rồi dán link kênh để máy lấy video về.</>}</div>;
  }
  if (VIEW === "list") return <div className="list"><div className="li lih"><span /><span>Video</span><span className="num">Lượt xem</span><span className="num">Viral</span><span className="hm">Trạng thái</span><span className="num hm">Ngày</span></div>{list.map(v => <Row key={v.key} v={v} />)}</div>;
  if (VIEW === "pair") return <div className="pairs">{list.map(v => <Pair key={v.key} v={v} />)}</div>;
  if (VIEW === "slide") return <Slider list={list} />;
  return <div className="grid">{list.map(v => <Card key={v.key} v={v} />)}</div>;
}
