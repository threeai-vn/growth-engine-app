// Xem thử bìa reel 9:16 như người xem lướt (03/12/2026, gộp vào Xưởng ảnh bìa): tab Reels của trang Facebook (3 cột, bài mới nhất góc trên trái),
// lẫn giữa reel đối thủ, lưới hồ sơ Instagram / TikTok (ô 3:4 cắt 240 px trên + dưới). Ô của mình là bìa vẽ trực tiếp (it.node) hoặc ảnh đã chốt.
import "./ReelGrid.css";

export const REEL_VIEWS = [["fb", "Facebook"], ["mix", "Giữa đối thủ"], ["ig", "Instagram"], ["tt", "TikTok"]];
const kfmt = n => !n ? "" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " Tr" : n >= 1e3 ? Math.round(n / 1e3) + "K" : String(n);
const Play = () => <svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>;

function Tile({ it, ar, pf, mark, onPick }) {
  const me = it.me, go = me && !it.on && onPick ? () => onPick(it.key) : null;   // bấm 1 reel của mình = mở bìa đó để sửa
  return <div className={"rc-ti" + (me ? " me" : "") + (me && mark ? " mark" : "") + (it.on ? " now" : "") + (go ? " go" : "")} style={{ aspectRatio: ar }}
    onClick={go || undefined} role={go ? "button" : undefined} tabIndex={go ? 0 : undefined} title={go ? "Sửa " + it.l : undefined} onKeyDown={go ? e => { if (e.key === "Enter") go(); } : undefined}>
    {it.node ? <div className={"nd" + (ar === "3/4" ? " c34" : "")}>{it.node}</div> : it.img ? <img src={it.img} alt="" loading="lazy" /> : <span className="old">{me ? it.l : "bài cũ"}</span>}
    {(it.img || it.node || me) && <span className={"vw " + pf}>{pf === "ig" ? null : <Play />}{me ? "Mới" : kfmt(it.views)}</span>}
    {me && it.l && <span className="no">{it.l}</span>}
  </div>;
}

function Phone({ children, head, zoom }) {
  return <div className="rc-ph" style={zoom ? { zoom } : undefined}><div className="scr">
    <div className="sb"><b>9:41</b><span className="isl" /><span>5G ▮</span></div>
    {head}
    <div className="bd">{children}</div>
  </div></div>;
}

// mine: các reel của bộ theo thứ tự đăng (Reel 1 → n), mỗi cái { key, l, img | node, on }
export default function ReelGrid({ view, mine, feed, mark, squint, chan, zoom, onPick }) {
  const reels = mine.map(x => ({ ...x, me: 1 })).reverse();   // đăng Reel 1 → 4: bài mới nhất (Reel 4) nằm góc trên trái
  const old = n => Array.from({ length: n }, (_, i) => ({ key: "o" + i }));
  if (view === "mix") {
    const out = feed.slice(0, 12 - reels.length).map((v, i) => ({ ...v, key: "f" + i, img: "/" + v.img }));
    [1, 5, 6, 10].forEach((p, j) => reels[j] && out.splice(Math.min(p, out.length), 0, reels[j]));
    return <Phone zoom={zoom} head={<div className="hd fb"><b>Reels</b><small>đề xuất · lẫn {feed.length} reel đối thủ</small></div>}>
      <div className={"rc-gr" + (squint ? " sq" : "")}>{out.map(x => <Tile key={x.key} it={x} ar="9/16" pf="fb" mark={mark} onPick={onPick} />)}</div>
    </Phone>;
  }
  const ar = view === "fb" ? "9/16" : "3/4";
  const items = [...reels, ...old(Math.max(0, 9 - reels.length))];
  const av = <i className="av">{String(chan || "?").trim().charAt(0).toUpperCase()}</i>;
  const head = view === "fb" ? <div className="hd fb pg">{av}<div><b>{chan}</b><small>Trang</small></div>
      <nav><span>Bài viết</span><span>Giới thiệu</span><span className="on">Reels</span><span>Ảnh</span></nav></div>
    : view === "ig" ? <div className="hd ig">{av}<b>{chan}</b><nav><span className="on">▦</span><span>▶</span><span>☺</span></nav></div>
    : <div className="hd tt">{av}<b>{chan}</b><nav><span className="on">Video</span><span>Yêu thích</span></nav></div>;
  return <Phone zoom={zoom} head={head}><div className={"rc-gr" + (squint ? " sq" : "")}>{items.map((x, i) => <Tile key={x.key || i} it={x} ar={ar} pf={view} mark={mark} onPick={onPick} />)}</div></Phone>;
}

export const reelNote = (view, n) => view === "fb" ? "Tab Reels của trang Facebook xếp 3 reel một hàng, bài mới nhất ở góc trên trái. Các bìa trong bộ nên nhìn như một bộ: cùng vị trí chữ, cùng cỡ chữ."
  : view === "mix" ? `Bìa của mình đặt lẫn giữa ${n} reel nhiều view nhất của đối thủ. Bật Nheo mắt: bìa nào vẫn nhận ra chữ và mặt là bìa nổi.`
  : `Lưới hồ sơ ${view === "ig" ? "Instagram" : "TikTok"} cắt ô 3:4, mất 240 px trên và 240 px dưới của bìa 1080×1920. Chữ phải nằm trong y 300–1680.`;
