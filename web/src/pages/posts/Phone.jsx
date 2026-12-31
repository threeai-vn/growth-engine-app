// Xem trước trên điện thoại (08/12/2026): duyệt bài như người xem lướt Trang, không đọc chữ trơn.
// Facebook: bảng tin của Trang (bài đang xem + các bài kế trong danh sách), lưới album đúng kiểu FB (5+ ảnh: 2 trên 3 dưới, "+N"),
// caption cắt 3 dòng + "Xem thêm", chạm ảnh mở trình xem vuốt ngang. Instagram: carousel 4:5 có chấm. TikTok: chế độ ảnh 9:16.
// Tên Trang + logo lấy từ bộ nhận diện (brand/identity.json → page_info() trong tools/posts.py).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./phone.css";

const abs = u => !u || /^(https?:|\/|data:|blob:)/.test(u) ? u || "" : "/" + u;
const W = 390, H = 844;
const imgsOf = p => (p.images && p.images.length ? p.images : [p.image || (p.source || {}).image]).filter(Boolean);

// hashtag + link tô xanh như app thật
function Rich({ text }) {
  const parts = String(text || "").split(/(#[\p{L}\p{N}_]+|https?:\/\/\S+)/u);
  return parts.map((s, i) => i % 2 ? <span key={i} className="fp-tag">{s}</span> : s);
}

function Clamp({ text, lines, more, lead }) {
  const [open, setOpen] = useState(false), [cut, setCut] = useState(false), ref = useRef();
  useLayoutEffect(() => { setOpen(false); }, [text]);
  useLayoutEffect(() => { const el = ref.current; if (el && !open) setCut(el.scrollHeight > el.clientHeight + 2); }, [text, open, lines]);
  return <div className="fp-cap">
    <div ref={ref} className="fp-capt" style={open ? undefined : { WebkitLineClamp: lines }}>{lead}<Rich text={text} /></div>
    {cut && !open && <button className="fp-more" onClick={e => { e.stopPropagation(); setOpen(true); }}>{more}</button>}
  </div>;
}

// Lưới ảnh kiểu bảng tin Facebook trên điện thoại
function FbGrid({ imgs, onOpen }) {
  const n = imgs.length;
  const cell = (u, i, cls, extra) => <button key={i} className={"fp-c " + (cls || "")} onClick={() => onOpen(i)}><img src={abs(u)} alt="" loading="lazy" />{extra ? <span className="fp-plus">+{extra}</span> : null}</button>;
  if (n === 1) return <div className="fp-g1">{cell(imgs[0], 0)}</div>;
  if (n === 2) return <div className="fp-g fp-g2">{imgs.map((u, i) => cell(u, i))}</div>;
  if (n === 3) return <div className="fp-g fp-g3">{cell(imgs[0], 0, "big")}{cell(imgs[1], 1)}{cell(imgs[2], 2)}</div>;
  if (n === 4) return <div className="fp-g fp-g4">{cell(imgs[0], 0, "big")}{imgs.slice(1).map((u, i) => cell(u, i + 1))}</div>;
  return <div className="fp-g fp-g5">{imgs.slice(0, 5).map((u, i) => cell(u, i, i < 2 ? "top" : "", i === 4 && n > 5 ? n - 5 : 0))}</div>;
}

function FbPost({ p, page, text, on, onPick, onOpen }) {
  const imgs = imgsOf(p);
  return <article className={"fp-post" + (on ? " on" : "")} onClick={on ? undefined : onPick}>
    <div className="fp-hd"><Av page={page} /><div><b>{page.name}</b><span>{p.posted ? "Đã đăng" : "Vừa xong"} · 🌐</span></div><i>···</i></div>
    <Clamp text={text} lines={3} more="Xem thêm" />
    <FbGrid imgs={imgs} onOpen={i => on ? onOpen(i) : onPick()} />
    <div className="fp-act"><span>👍 Thích</span><span>💬 Bình luận</span><span>↗ Chia sẻ</span></div>
  </article>;
}

const Av = ({ page, s }) => page.avatar ? <img className="fp-av" style={s ? { width: s, height: s } : undefined} src={abs(page.avatar)} alt="" /> : <span className="fp-av fp-av0" style={s ? { width: s, height: s } : undefined}>{(page.name || "?")[0]}</span>;

// Trình xem ảnh toàn màn hình (chạm vào ảnh trong bảng tin): vuốt ngang bằng trackpad / kéo thanh cuộn / phím ←→ ở trang
function Viewer({ imgs, pg, setPg, onClose, page, text }) {
  const ref = useRef(), lock = useRef(false);
  useEffect(() => { const el = ref.current; if (!el) return; const x = pg * el.clientWidth; if (Math.abs(el.scrollLeft - x) > 4) { lock.current = true; el.scrollTo({ left: x, behavior: "smooth" }); setTimeout(() => { lock.current = false; }, 400); } }, [pg]);
  const onScroll = () => { const el = ref.current; if (lock.current || !el) return; const i = Math.round(el.scrollLeft / el.clientWidth); if (i !== pg) setPg(i); };
  return <div className="fp-vw">
    <div className="fp-vtop"><button onClick={onClose}>✕</button><span>{pg + 1}/{imgs.length}</span></div>
    <div className="fp-vstrip" ref={ref} onScroll={onScroll}>{imgs.map((u, i) => <div key={i} className="fp-vs"><img src={abs(u)} alt="" /></div>)}</div>
    <div className="fp-vcap"><b>{page.name}</b><Clamp text={text} lines={2} more="Xem thêm" /></div>
  </div>;
}

function Carousel({ imgs, pg, setPg, ratio }) {
  const ref = useRef();
  useEffect(() => { const el = ref.current; if (el) el.scrollTo({ left: pg * el.clientWidth, behavior: "smooth" }); }, [pg]);
  const onScroll = () => { const el = ref.current; const i = Math.round(el.scrollLeft / el.clientWidth); if (i !== pg) setPg(i); };
  return <div className="fp-car" style={{ aspectRatio: ratio }}>
    <div className="fp-cstrip" ref={ref} onScroll={onScroll}>{imgs.map((u, i) => <div key={i} className="fp-cs"><img src={abs(u)} alt="" /></div>)}</div>
    {imgs.length > 1 && <span className="fp-cnt">{pg + 1}/{imgs.length}</span>}
  </div>;
}
const Dots = ({ n, k }) => n > 1 ? <div className="fp-dots">{Array.from({ length: n }, (_, i) => <i key={i} className={i === k ? "on" : ""} />)}</div> : null;

// Soát bảng tin (08/12/2026): album ≥ 5 ảnh hiện thành 2 ô vuông to + 3 ô nhỏ, mỗi ô chỉ hiện
// y 135–1215 của ảnh 1080×1350. Cột này vẽ ô 1–2 nguyên khổ, tô đỏ phần bị cắt, khung nét đứt = phần hiện ra, rồi chấm ✓/✗.
// Có p.grid (máy vẽ bài đo từng phần tử lúc render) thì dùng; không có thì máy đo điểm ảnh ở 2 mép bị cắt (chỉ cảnh báo ⚠).
const CUT = 135 / 1350;
function edgeInk(url) {   // tỉ lệ điểm ảnh khác nền ở mép trên / dưới (phần bị cắt), so với màu chủ đạo của chính dải đó
  return new Promise(res => {
    const im = new Image(); im.crossOrigin = "anonymous";
    im.onload = () => {
      const w = 108, h = 135, c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
      const band = (y0, y1) => {
        const d = g.getImageData(0, y0, w, y1 - y0).data, cnt = new Map();
        for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) + "," + (d[i + 1] >> 4) + "," + (d[i + 2] >> 4); cnt.set(k, (cnt.get(k) || 0) + 1); }
        const top = [...cnt.values()].sort((a, b) => b - a)[0] || 0;
        return 1 - top / (d.length / 4);
      };
      const e = Math.round(h * CUT);
      res({ top: band(0, e), bot: band(h - e, h) });
    };
    im.onerror = () => res(null);
    im.src = abs(url);
  });
}
// Cột duyệt (08/12 tối): danh sách soát nằm trong khung duyệt, không trôi cạnh điện thoại. Mỗi dòng 1 kết luận ✓/✗/⚠,
// bấm dòng bảng tin để mở ảnh ô đó nguyên khổ (đỏ = phần bị cắt trên bảng tin). extra = dòng soát khác do trang truyền vào.
export function Checks({ p, extra = [] }) {
  const imgs = imgsOf(p);
  const [ink, setInk] = useState({}), [open, setOpen] = useState(-1);
  const n = imgs.length, grid = Array.isArray(p.grid) && p.grid.length ? p.grid : null;
  useEffect(() => { setOpen(-1); }, [p.id]);
  useEffect(() => {
    if (grid || n < 5) return; let dead = false; setInk({});
    Promise.all(imgs.slice(0, 2).map(edgeInk)).then(r => { if (!dead) setInk({ id: p.id, r }); });
    return () => { dead = true; };
  }, [p.id, n, grid ? 1 : 0]);   // eslint-disable-line
  const rows = n >= 5 ? [0, 1].map(k => {
    const t = `Bảng tin · ô ${k + 1} ${k ? "hook" : "bìa"}`;
    if (grid) { const g = grid.find(x => x.o === k + 1) || { ok: true, why: [] }; return { k, t, lv: g.ok ? "ok" : "bad", why: g.ok ? "Nằm trọn vùng vuông, chữ chính ≥ 60 px" + (k ? ", có mời bình luận" : "") : g.why.join("; ") }; }
    const r = ink.id === p.id ? ink.r[k] : undefined;
    if (r === undefined) return { k, t, lv: "wait", why: "Đang đo…" };
    if (!r) return { k, t, lv: "warn", why: "Không đọc được ảnh" };
    const side = [r.top > .06 && "mép trên", r.bot > .06 && "mép dưới"].filter(Boolean);
    return { k, t, lv: side.length ? "warn" : "ok", why: side.length ? `Có chữ/hình ở ${side.join(" và ")} (bị cắt): chỉ được là thứ phụ` : "Mép bị cắt trống" };
  }) : n ? [{ t: "Bảng tin", lv: "ok", why: n === 1 ? "Ảnh đơn hiện nguyên khổ" : `${n} ảnh: chưa ra lưới cắt vuông` }] : [];
  const all = rows.concat(extra);
  const ic = { ok: "✓", bad: "✗", warn: "⚠", wait: "…" };
  return <div className="ck">
    {all.map((r, i) => <div key={i} className={"ck-r " + r.lv + (r.k !== undefined ? " can" : "")} onClick={r.k !== undefined ? () => setOpen(o => o === r.k ? -1 : r.k) : undefined}>
      <b>{ic[r.lv]}</b><span><em>{r.t}</em><i>{r.why}</i></span>
    </div>)}
    {open >= 0 && <div className="fp-chk-im ck-im"><img src={abs(imgs[open])} alt="" /><i className="t" /><i className="b" /><em /></div>}
  </div>;
}

export default function Phone({ p, list, page, plat, texts, pg, setPg, onPick }) {
  const box = useRef(), feed = useRef();
  const [sc, setSc] = useState(1), [view, setView] = useState(false);
  useLayoutEffect(() => {   // khung 390×844 thu nhỏ vừa chỗ trống, chữ và ảnh giữ đúng cỡ điện thoại thật
    const el = box.current; if (!el) return;
    const f = () => setSc(Math.min(1.2, (el.clientHeight - 8) / (H + 24), (el.clientWidth - 8) / (W + 24)));
    f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect();
  }, [plat, p.id]);   // cột Soát bảng tin hiện / ẩn theo bài + nền tảng → đo lại chỗ trống
  useEffect(() => { setView(false); if (feed.current) feed.current.scrollTop = 0; }, [p.id, plat]);
  const imgs = imgsOf(p), k = Math.max(0, Math.min(pg, imgs.length - 1));
  const txt = q => (q.id === p.id && texts[plat]) || q.caption || "";
  const i0 = Math.max(0, list.findIndex(x => x.id === p.id));
  const after = list.slice(i0 + 1, i0 + 4).filter(q => imgsOf(q).length);

  let screen;
  if (plat === "ig") screen = <div className="fp-ig">
    <div className="fp-bar"><b>Bài viết</b></div>
    <div className="fp-scroll" ref={feed}>
      <div className="fp-hd ig"><Av page={page} s={32} /><div><b>{page.handle}</b></div><i>···</i></div>
      <Carousel imgs={imgs} pg={k} setPg={setPg} ratio="4 / 5" />
      <div className="fp-igact"><span>♡</span><span>💬</span><span>➤</span><Dots n={imgs.length} k={k} /><span className="fp-r">🔖</span></div>
      <Clamp text={txt(p)} lines={2} more="thêm" lead={<b>{page.handle} </b>} />
      <div className="fp-sm">Vừa xong</div>
    </div></div>;
  else if (plat === "tt") screen = <div className="fp-tt">
    <Carousel imgs={imgs} pg={k} setPg={setPg} ratio="9 / 19.5" />
    <div className="fp-ttside"><Av page={page} s={44} /><span>♥<em>0</em></span><span>💬<em>0</em></span><span>🔖<em>0</em></span><span>↗<em>0</em></span></div>
    <div className="fp-ttcap"><b>@{page.handle}</b><Clamp text={txt(p)} lines={2} more="thêm" /><Dots n={imgs.length} k={k} /></div>
  </div>;
  else screen = <div className="fp-fb">
    <div className="fp-bar"><span>‹</span><b>{page.name}</b><span>🔍</span></div>
    <div className="fp-scroll" ref={feed}>
      <FbPost p={p} page={page} text={txt(p)} on onOpen={i => { setPg(i); setView(true); }} />
      {after.map(q => <FbPost key={q.id} p={q} page={page} text={txt(q)} onPick={() => onPick(q.id)} />)}
      {!after.length && <div className="fp-end">Hết bài trong danh sách đang lọc</div>}
    </div>
    {view && <Viewer imgs={imgs} pg={k} setPg={setPg} page={page} text={txt(p)} onClose={() => setView(false)} />}
  </div>;

  return <div className="fp-box" ref={box}>
    <div className="fp-fit" style={{ width: (W + 24) * sc, height: (H + 24) * sc }}>
      <div className={"fp-phone" + (plat === "tt" || (plat === "fb" && view) ? " dark" : "")} style={{ transform: `scale(${sc})` }}>
        <div className="fp-status"><b>9:41</b><span>▂▄▆ ◔ ▮</span></div>
        <div className="fp-screen">{screen}</div>
      </div>
    </div>
  </div>;
}
