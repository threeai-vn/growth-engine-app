// Xem bìa đang sửa giữa feed đối thủ thật (25/11/2026): Trang chủ · Tìm kiếm · Xem video (cột gợi ý), hoặc cả 3 một lúc.
// Ảnh của mình vẽ trực tiếp bằng Live nên kéo trên khung sửa là ở đây đổi theo. Bấm vào 1 video đối thủ = đặt bìa mình vào chỗ đó.
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dur, num } from "./util.js";
import { IC } from "../videos/icons.jsx";

const STOP = new Set("và là của có cho với một các những này thì mà để khi không được trong như nào gì bạn câu chuyện người từ về đến hay ra vào the a an of to in and how why for is".split(" "));
const toks = s => String(s || "").normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !STOP.has(w));
const HUES = ["#8e5bd9", "#2f7fd1", "#c2544b", "#2f9467", "#b9762a", "#4a5bc7", "#a8447f"];
const hue = s => HUES[[...String(s)].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length];
const thumb = (v, big) => `https://i.ytimg.com/vi/${v.id}/${big ? "hqdefault" : "mqdefault"}.jpg`;
const views = v => v.views ? `${num(v.views)} lượt xem` : "";

const Av = ({ n, s }) => <i className="av" style={{ background: hue(n), width: s, height: s, fontSize: s * .45 }}>{String(n || "?").trim().charAt(0).toUpperCase()}</i>;

// 1 video ở 3 kiểu hiển thị: home (ô lưới) · row (kết quả tìm kiếm) · side (cột gợi ý)
const Tile = memo(function Tile({ kind, v, c, chan, at, onPut, Live, faces, base }) {
  const ch = c ? chan : v.channel, sub = c ? (c.oldImg ? "Cũ · đang dùng trên YouTube" : "Mới") : views(v);
  const body = <>
    <span className="im">{c && c.oldImg ? <img src={c.oldImg} alt="Ảnh bìa cũ" /> : c ? <Live c={c} faces={faces} base={base} /> : <><img loading="lazy" decoding="async" src={thumb(v)} alt="" />{v.dur > 0 && <em className="d">{dur(v.dur)}</em>}</>}</span>
    <span className="tx">{kind === "home" && <Av n={ch} s={32} />}<span className="tw">
      <b className="tt">{c ? c.title : v.title}</b>
      {kind === "row" ? <><small>{sub}</small><small className="chr"><Av n={ch} s={20} />{ch}</small></> : <><small>{ch}</small><small>{sub}</small></>}
    </span></span></>;
  return c ? <div className={"yt " + kind + " me"}>{body}</div>
    : <button type="button" className={"yt " + kind} title="Đặt bìa của mình vào vị trí này" onClick={() => onPut(at)}>{body}</button>;
});

// Khung iPhone giống Video ngắn (màn hình 393×852 pt, vẽ đúng cỡ rồi thu cả khối bằng --k)
function Phones({ theme, items }) {
  const ref = useRef(null), [k, setK] = useState(.75);
  useLayoutEffect(() => { const el = ref.current.closest(".xs-tb"); if (!el) return;
    // thu vừa cả 3 máy nếu còn đủ to (≥ .62), không thì theo chiều cao rồi cuộn ngang
    const f = () => { const h = Math.max(.55, Math.min(1, (el.clientHeight - 62) / 876)), w = (el.clientWidth - 90) / 1251; setK(w >= .62 ? Math.min(h, w) : h); }; f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect(); }, []);
  const time = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return <div className="phs" ref={ref} style={{ "--k": k }}>{items.map(([n, head, body]) => <figure key={n}>
    <figcaption>{n}</figcaption>
    <div className="phone"><div className="bz"><div className={"scrn " + theme}>
      <div className="sb"><b>{time}</b><span className="isl" /><span className="sbr">5G <i className="bat" /></span></div>
      {head}
      <div className="mfeed">{body}</div>
      <div className="nb"><span><IC.homef /></span><span><IC.reel /></span><span><IC.plus /></span><span><IC.bell /></span><span className="me2" /></div><div className="hb" />
    </div></div></div></figure>)}</div>;
}

function Feed({ view, mine, faces, base, chan, rivals, found, q, title, order, pos, onPut, Live, theme, squint, show }) {
  const ranked = useMemo(() => {
    let seed = order * 9301 + 49297; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const mix = rivals.map(v => [rnd(), v]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const rel = s => { const k = new Set(toks(s)); return l => [...l].map(v => [toks(v.title).filter(w => k.has(w)).length, v]).sort((a, b) => b[0] - a[0]).map(x => x[1]); };
    const near = rel(title)(mix);   // gần chủ đề nhất trước
    const play = near[order % Math.min(3, Math.max(1, near.length))];
    return { home: mix, row: found && found.length ? found : rel(q)(mix), side: near.filter(v => v !== play), play };
  }, [rivals, found, q, title, order]);
  const list = (kind, n, as) => {
    const m = mine.slice(0, Math.max(1, Math.min(mine.some(x => x.oldImg) ? 4 : 3, Math.floor(n / 2)))), rs = ranked[kind].slice(0, Math.max(0, n - m.length)), out = rs.map((v, i) => ({ v, i }));
    m.forEach((c, j) => out.splice(Math.min(out.length, pos[kind] % n + j * 2), 0, { c }));
    return out.map((x, i) => x.c ? <Tile key={"me" + x.c.id} kind={as || kind} c={x.c} chan={chan} Live={Live} faces={faces} base={base} />
      : <Tile key={x.v.id} kind={as || kind} v={x.v} at={i} onPut={onPut[kind]} />);
  };
  const home = n => <div className="yh">{list("home", n)}</div>;
  const row = n => <div className="yr">{list("row", n)}</div>;
  const side = n => <div className="ys">{list("side", n)}</div>;
  const play = ranked.play && <div className="yp"><div className="im"><img src={thumb(ranked.play, 1)} alt="" /><span className="tri" /></div>
    <b className="tt">{ranked.play.title}</b><div className="chr"><Av n={ranked.play.channel} s={32} /><span>{ranked.play.channel}<small>{views(ranked.play)}</small></span></div></div>;
  if (view === "phone") return <div className={`ytb ${theme}${squint ? " squint" : ""}${show ? " show" : ""} v-phone`}><Phones theme={theme} items={[
    ["Trang chủ", <div className="mh"><b>{chan}</b><span className="sp" /><IC.bell /><IC.search /></div>, list("home", 7, "home")],
    ["Tìm kiếm", <div className="mh"><IC.back /><span className="mq">{q}</span><IC.dots /></div>, list("row", 7, "home")],
    ["Xem video", ranked.play ? <div className="mp"><img src={thumb(ranked.play, 1)} alt="" /><span className="tri" /></div> : null,
      <>{ranked.play && <div className="mt"><b className="tt">{ranked.play.title}</b><div className="chr"><Av n={ranked.play.channel} s={30} /><span>{ranked.play.channel}<small>{views(ranked.play)}</small></span></div></div>}{list("side", 6, "home")}</>],
  ]} /></div>;
  return <div className={`ytb ${theme}${squint ? " squint" : ""}${show ? " show" : ""} v-${view}`}>
    {view === "home" ? home(15) : view === "search" ? row(8) : view === "watch" ? <div className="yw">{play}{side(9)}</div>
      : <><h3>Trang chủ</h3>{home(mine.length > 1 ? 6 : 3)}<div className="y2"><div><h3>Tìm kiếm</h3>{row(mine.length > 1 ? 6 : 5)}</div><div><h3>Gợi ý khi xem video</h3>{side(mine.length > 1 ? 6 : 5)}</div></div></>}
  </div>;
}
export default memo(Feed);
