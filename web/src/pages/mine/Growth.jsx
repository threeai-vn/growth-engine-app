// Tăng trưởng Trang Facebook (số Insights thật qua Composio, tools/mine.py → _fb_page).
// 23/11/2026 anh yêu cầu refactor: mỗi khối nói rõ CÁCH ĐỌC + VIỆC CẦN LÀM, phần phụ thu gọn ("Xem thêm").
// Thứ tự: Việc cần làm (gom từ mọi khối) → Mục tiêu → Chỉ số kỳ → Follow theo ngày → Nội dung kéo follow → Người xem nói gì → Lịch 14 ngày.
import { useMemo, useState } from "react";
import { askChat } from "../../shell/Chat.jsx";
import { useApp, useChatCtx } from "../../lib/app.jsx";

const DAY = 86400;
const num = n => n == null || Number.isNaN(n) ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " tr" : n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(".0", "").replace(".", ",") + "k" : String(Math.round(n));
const full = n => n == null ? "–" : Math.round(n).toLocaleString("vi-VN");
const pct = (n, d = 1) => n == null || !Number.isFinite(n) ? "–" : (n * 100).toFixed(d).replace(".", ",") + "%";
const dec = (n, d = 1) => n == null || !Number.isFinite(n) ? "–" : n.toFixed(d).replace(".", ",");
const ymd = d => d.toISOString().slice(0, 10);
const D2 = s => { const [y, m, d] = s.split("-"); return `${d}/${m}`; };
const D3 = s => { const [y, m, d] = s.split("-"); return `${d}/${m}/${y}`; };
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const wd = s => WD[new Date(s + "T12:00:00").getDay()];
const dayOf = ts => ymd(new Date(ts * 1000 + 7 * 3600 * 1000));   // ngày theo giờ Việt Nam
const dur = s => !s ? "" : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const img = p => p ? (/^https?:/.test(p) ? p : "/" + p.replace(/^\//, "")) : "";
const FMT = { video: "🎬 Video", song: "🎵 Bài hát", podcast: "🎧 Podcast", photo: "🖼 Bài ảnh" };
const fmtName = f => FMT[f] || f;   // dạng tự khai trong video_formats.json của dự án thì hiện nguyên mã
const LEN = [["≤ 30 giây", v => v.duration <= 30], ["31–90 giây", v => v.duration > 30 && v.duration <= 90], ["1,5–10 phút", v => v.duration > 90 && v.duration <= 600], ["> 10 phút", v => v.duration > 600]];
const PER = [[0, "Từ ngày đầu"], [7, "7 ngày"], [28, "28 ngày"], [90, "90 ngày"]];
const PLAN = { reel: 3, post: 2 };   // nhịp đăng gợi ý mỗi ngày

// Đường giữ chân Facebook: reel ngắn ~1 điểm / giây (3 giây đầu luôn 100%), reel dài chia 40 đoạn.
// Nên so theo % độ dài video (f = 0..1), không theo giây cố định.
const retAt = (v, f) => { const r = v.ret || []; if (r.length < 2) return null; const x = Math.min(1, f) * (r.length - 1), i = Math.floor(x), k = x - i; return r[i] + ((r[i + 1] ?? r[i]) - r[i]) * k; };
const RX = { like: "👍", love: "❤️", haha: "😆", wow: "😮", sorry: "😢", anger: "😡", care: "🤗", sad: "😢", angry: "😡" };

function Retention({ v }) {
  const r = v.ret || [], W = 600, H = 150, n = r.length;
  if (n < 2) return <div className="g-mu">Facebook chưa có đường giữ chân cho bài này.</div>;
  const x = i => i / (n - 1) * W, y = p => H - 16 - p * (H - 26);
  const marks = [[.25, "còn xem ở 1/4 video"], [.5, "còn xem tới giữa video"], [.75, "còn xem ở 3/4 video"], [1, "xem tới cuối"]].map(([f, l]) => [f, retAt(v, f), l]);
  const half = r.findIndex(p => p < .5), halfT = half > 0 ? half / (n - 1) * v.duration : null;
  return (
    <div className="g-ret">
      <div className="g-rp"><svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[1, .5].map(p => <line key={p} x1="0" x2={W} y1={y(p)} y2={y(p)} className="g-grid" vectorEffect="non-scaling-stroke" />)}
        <polygon className="g-area" points={`0,${y(0)} ${r.map((p, i) => `${x(i)},${y(p)}`).join(" ")} ${W},${y(0)}`} />
        <polyline className="g-line" vectorEffect="non-scaling-stroke" points={r.map((p, i) => `${x(i)},${y(p)}`).join(" ")} />
      </svg><div className="g-yl"><span style={{ top: `${y(1) / H * 100}%` }}>100%</span><span style={{ top: `${y(.5) / H * 100}%` }}>50%</span></div>
        <div className="g-rx"><span>0:00</span><span>{dur(v.duration / 2)}</span><span>{dur(v.duration)}</span></div></div>
      <div className="g-rs">
        {marks.map(([f, p, l]) => <div key={f}><b>{pct(p, 0)}</b><span>{l} ({dur(f * v.duration)})</span></div>)}
        <div><b>{halfT == null ? "–" : dur(halfT)}</b><span>một nửa người xem đã rời đi</span></div>
        <div><b>{pct(v.duration ? v.avg_watch / v.duration : null, 0)}</b><span>thời gian xem TB / độ dài ({dec(v.avg_watch)}s / {dur(v.duration)})</span></div>
        <div><b>{pct(v.views ? v.replays / v.views : null, 1)}</b><span>lượt phát là xem lại ({full(v.replays)})</span></div>
        <div><b>{num(v.view_time / 3600)} giờ</b><span>tổng thời gian được xem</span></div>
        {v.reac_types && <div><b>{Object.entries(v.reac_types).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${RX[k] || k} ${full(n)}`).join("  ")}</b><span>cảm xúc</span></div>}
      </div>
    </div>
  );
}

// Thay đổi so với kỳ trước: mũi tên + chữ, không dùng màu một mình
function Chg({ a, b, inv }) {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (b === 0) return a > 0 ? <em className="g-up">▲ mới</em> : null;
  const r = (a - b) / Math.abs(b); if (Math.abs(r) < 0.005) return <em className="g-mu">= kỳ trước</em>;
  const good = inv ? r < 0 : r > 0;
  return <em className={good ? "g-up" : "g-dn"} title="So với kỳ trước cùng độ dài">{r > 0 ? "▲" : "▼"} {pct(Math.abs(r), Math.abs(r) >= 10 ? 0 : 1)}</em>;
}

// Biểu đồ 1 chuỗi theo ngày (cột hoặc vùng), rê chuột từng ngày ra bảng chi tiết. Mỗi số đo 1 biểu đồ riêng (không 2 trục).
function DayChart({ rows, field, kind, label, tip, sel, setSel }) {
  const W = 1000, H = 170, P = 8, vals = rows.map(r => r[field] || 0), mx = Math.max(1, ...vals);
  const n = rows.length, bw = W / n, y = v => H - 18 - (v / mx) * (H - 36);
  const nice = [mx, mx / 2].map(v => Math.round(v));
  const step = Math.max(1, Math.ceil(n / 10));
  return (
    <div className="g-ch">
      <div className="g-cht"><b>{label}</b><span className="g-mu">cao nhất {full(mx)} · {D3(rows[vals.indexOf(mx)].date)}</span></div>
      <div className="g-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label={label}>
          {nice.map((v, i) => <line key={i} x1="0" x2={W} y1={y(v)} y2={y(v)} className="g-grid" vectorEffect="non-scaling-stroke" />)}
          <line x1="0" x2={W} y1={H - 18} y2={H - 18} className="g-base" vectorEffect="non-scaling-stroke" />
          {kind === "bar" ? rows.map((r, i) => { const v = r[field] || 0, h = Math.max(v ? 2 : 0, H - 18 - y(v)), x = i * bw + Math.min(2, bw * .15);
            return <rect key={r.date} x={x} y={H - 18 - h} width={Math.max(1, bw - Math.min(4, bw * .3))} height={h} rx={Math.min(4, bw / 4)} className={"g-bar" + (sel === i ? " on" : "")} />; })
            : <>
              <polygon className="g-area" points={`${.5 * bw},${H - 18} ${rows.map((r, i) => `${(i + .5) * bw},${y(r[field] || 0)}`).join(" ")} ${(n - .5) * bw},${H - 18}`} />
              <polyline className="g-line" vectorEffect="non-scaling-stroke" points={rows.map((r, i) => `${(i + .5) * bw},${y(r[field] || 0)}`).join(" ")} />
              {sel != null && rows[sel] && <line className="g-cross" x1={(sel + .5) * bw} x2={(sel + .5) * bw} y1="0" y2={H - 18} vectorEffect="non-scaling-stroke" />}
            </>}
        </svg>
        <div className="g-yl">{nice.map((v, i) => <span key={i} style={{ top: `${y(v) / H * 100}%` }}>{num(v)}</span>)}</div>
        {kind !== "bar" && sel != null && rows[sel] && <i className="g-dot" style={{ left: `${(sel + .5) / n * 100}%`, top: `${y(rows[sel][field] || 0) / H * 100}%` }} />}
        <div className="g-hit" onMouseLeave={() => setSel(null)}>{rows.map((r, i) => <span key={r.date} onMouseEnter={() => setSel(i)} />)}</div>
        {sel != null && rows[sel] && <div className="g-tip" style={(sel + .5) / n > .5 ? { right: `${Math.max(0, 100 - (sel + .5) / n * 100 + 2)}%` } : { left: `${(sel + .5) / n * 100 + 2}%` }}>{tip(rows[sel])}</div>}
      </div>
      <div className="g-xl">{rows.map((r, i) => <span key={r.date}>{i % step === 0 || i === n - 1 ? D2(r.date) : ""}</span>)}</div>
      <div className="g-pl" title="Số bài lên Trang mỗi ngày">{rows.map(r => <span key={r.date} className={r.posts.length ? "on" : ""}>{r.posts.length || ""}</span>)}</div>
    </div>
  );
}


function Tbl({ head, rows, empty = "Chưa có số liệu." }) {
  return <div className="g-tw"><table className="g-t"><thead><tr>{head.map((h, i) => <th key={i} className={h[1] || ""} title={h[2] || ""}>{h[0]}</th>)}</tr></thead>
    <tbody>{rows.length ? rows : <tr><td colSpan={head.length} className="g-mu">{empty}</td></tr>}</tbody></table></div>;
}

// Mức của một việc: bad = gấp, warn = nên làm, info = gợi ý, good = đang ổn. Luôn có icon + chữ, không chỉ màu.
const LV = { bad: ["▼", "Gấp"], warn: ["!", "Nên làm"], info: ["→", "Gợi ý"], good: ["✓", "Ổn"] };
const Ask = ({ q }) => q ? <button className="g-ask" title="Mở khung chat với câu hỏi soạn sẵn, bạn sửa rồi bấm Gửi" onClick={e => { e.stopPropagation(); askChat(q); }}>💬 Hỏi Claude</button> : null;
const Act = ({ a }) => a ? <div className={"g-act g-" + a.lv}><i>{LV[a.lv][0]}</i><span>{a.t}</span><Ask q={a.ask} /></div> : null;

// Khung chung mỗi khối: tiêu đề · cách đọc (1 dòng) · việc cần làm · nội dung chính · phần phụ thu gọn
function Block({ id, title, side, read, act, children, more, moreLabel = "Xem thêm" }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card g-blk" id={id}>
      <div className="g-hd"><h3>{title}</h3>{side}</div>
      {read && <p className="g-read">{read}</p>}
      <Act a={act} />
      {children}
      {more && <>
        <button className="g-more" onClick={() => setOpen(!open)}>{open ? "▴ Thu gọn" : "▾ " + moreLabel}</button>
        {open && <div className="g-mr">{more}</div>}
      </>}
    </section>
  );
}

// Chủ đề lặp lại trong bình luận → việc làm được ngay
const THEMES = [
  [/font|size|bigger|small text|chữ (to|nhỏ|bé)/i, "Xin chữ to hơn", "Tăng cỡ chữ trong khuôn video"],
  [/longer|more video|part 2|phần (2|tiếp)|thêm video|ra tiếp|làm tiếp/i, "Xin thêm video", "Làm phần tiếp theo của bài được xin nhiều nhất"],
  [/song name|what song|name of (the )?song|tên bài|nhạc gì|bài gì/i, "Hỏi tên bài hát", "Ghi tên bài ở dòng đầu caption"],
  [/giá|bao nhiêu|mua ở đâu|link|how much|where (can|to)/i, "Hỏi link, giá, chỗ mua", "Ghi sẵn câu trả lời ở bình luận đầu"],
  [/how (do|to)|làm (sao|thế nào)|cách (làm|nào)|hướng dẫn/i, "Hỏi cách làm", "Lấy câu hỏi làm chủ đề bài tiếp theo"],
];
const cut = (t, n) => (t || "").length > n ? t.slice(0, n).trim() + "…" : (t || "");
const isQ = m => /\?|？|how|what|why|can you|please|pls|không ạ|sao |吗/i.test(m);

export default function Growth({ c, form, onField }) {
  const { pid } = useApp();
  const [q, setQ] = useState("");
  const [per, setPer] = useState(() => { try { const v = localStorage.getItem("rr-mine-per"); return v == null ? 0 : +v; } catch { return 0; } });
  const [sel, setSel] = useState(null), [sel2, setSel2] = useState(null);
  const [sort, setSort] = useState("follows"), [ff, setFf] = useState("all"), [all, setAll] = useState(false);
  const [open, setOpen] = useState(null), [full_, setFull] = useState(false), [editGoal, setEditGoal] = useState(false);
  const setP = p => { setPer(p); try { localStorage.setItem("rr-mine-per", p); } catch {} };

  const M = useMemo(() => {
    const daily = c.daily || {}, ds = Object.keys(daily).sort(), last = ds[ds.length - 1];
    const byDay = {};
    for (const v of c.videos) if (v.ts) (byDay[dayOf(v.ts)] = byDay[dayOf(v.ts)] || []).push(v);
    const row = s => { const x = daily[s] || {}; const f = x.page_daily_follows_unique || 0, u = x.page_daily_unfollows_unique || 0;
      return { date: s, follows: f, unf: u, net: f - u, views: x.page_media_view || 0, reach: x.page_total_media_view_unique, eng: x.page_post_engagements || 0, total: x.page_follows, posts: byDay[s] || [] }; };
    const span = (n, off = 0) => { if (!last) return []; const out = [], e = new Date(last + "T12:00:00Z"); for (let i = n - 1 + off; i >= off; i--) out.push(row(ymd(new Date(e - i * DAY * 1000)))); return out; };
    const first = ds.find(s => (daily[s].page_daily_follows_unique || 0) + (daily[s].page_media_view || 0) > 0) || last;
    return { last, span, first, sinceFirst: Math.round((new Date(last) - new Date(first)) / DAY / 1000) + 1 };
  }, [c]);
  if (!M.last) return <div className="card empty">Chưa có số liệu Insights. Bấm "↻ Cập nhật số liệu".</div>;

  const P0 = `[Trang Kênh của mình · Facebook "${c.name}" · số Insights ở data/mine/${pid}.json (channels.${c.key}: daily, videos, comments, upcoming)] `;
  // ---- kỳ đang xem ----
  const n0 = per || M.sinceFirst, rows = M.span(n0), prev = M.span(n0, n0);
  const sum = (R, k) => R.reduce((a, r) => a + (r[k] || 0), 0);
  const K = R => { const views = sum(R, "views"), eng = sum(R, "eng"), net = sum(R, "net"), n = R.reduce((a, r) => a + r.posts.length, 0);
    return { net, follows: sum(R, "follows"), unf: sum(R, "unf"), views, reach: sum(R, "reach"), eng, rate: views ? eng / views : null, f1k: views ? net / views * 1000 : null, n, perDay: net / R.length, vDay: views / R.length, pDay: n / R.length }; };
  const A = K(rows), B = K(prev), L7 = M.span(7), pace7 = K(L7).perDay;
  const from = rows[0].date, to = rows[rows.length - 1].date, t0 = new Date(from + "T00:00:00+07:00") / 1000;

  // ---- mục tiêu ----
  const goal = parseInt(String(form.goal_n || "").replace(/\D/g, "")) || 0, end = form.goal_date || "", cur = c.followers || 0;
  const left = end ? Math.ceil((new Date(end + "T23:59:59+07:00") - Date.now()) / 1000 / DAY) : null;
  const need = goal && left > 0 ? Math.max(0, goal - cur) / left : null, ratio = need ? pace7 / need : null;
  const eta = pace7 > 0 && goal > cur ? new Date(Date.now() + (goal - cur) / pace7 * DAY * 1000) : null;
  const gAct = !goal ? { lv: "warn", t: "Chưa đặt mục tiêu: điền số người theo dõi cần đạt và hạn." }
    : cur >= goal ? { lv: "good", t: "Đã đạt mục tiêu. Đặt mục tiêu mới." }
    : ratio == null ? { lv: "warn", t: "Thêm hạn để biết mỗi ngày cần bao nhiêu follow." }
    : ratio >= 1 ? { lv: "good", t: `Đúng tiến độ: đang đạt ${full(pace7)} / ngày, cần ${full(need)}.` }
    : { lv: ratio >= .6 ? "warn" : "bad", t: `Thiếu ${full(need - pace7)} follow mỗi ngày. Tốc độ hiện tại bằng ${pct(ratio, 0)} mức cần, phải tăng gấp ${dec(1 / ratio)} lần.` };
  if (goal && ratio != null && ratio < 1) gAct.ask = P0 + `Mục tiêu ${full(goal)} follow trước ${D3(end)}: đang đạt ${full(pace7)} follow/ngày, cần ${full(need)}. Dựa trên follow / 1.000 lượt xem và lượt xem trung bình của từng dạng video, lập kế hoạch đăng mỗi ngày (mấy bài mỗi dạng, giờ nào) để đạt mức cần. Nói rõ phần nào là ước tính.`;

  // ---- theo ngày: ngày đăng nhiều có kéo follow hơn không, xu hướng 3 ngày ----
  const act = rows.filter(r => r.views > 0), hi = act.filter(r => r.posts.length >= PLAN.reel), lo = act.filter(r => r.posts.length < PLAN.reel);
  const avg = (R, k) => R.length ? sum(R, k) / R.length : null;
  const hiF = avg(hi, "net"), loF = avg(lo, "net");
  const r3 = avg(L7.slice(-3), "net"), r4 = avg(L7.slice(0, 4), "net");
  const dAct = hi.length && lo.length && hiF > loF * 1.2 ? { lv: "info", t: `Ngày lên ≥ ${PLAN.reel} bài: trung bình +${full(hiF)} follow, ngày ít hơn: +${full(loF)}. Giữ tối thiểu ${PLAN.reel} bài mỗi ngày.` }
    : r4 && r3 < r4 * .8 ? { lv: "warn", t: `3 ngày gần nhất trung bình +${full(r3)} follow / ngày, giảm ${pct(1 - r3 / r4, 0)} so với 4 ngày trước đó.` }
    : r4 && r3 > r4 * 1.2 ? { lv: "good", t: `Đang tăng tốc: 3 ngày gần nhất +${full(r3)} / ngày, hơn 4 ngày trước ${pct(r3 / r4 - 1, 0)}.` } : null;

  // ---- nội dung ----
  const pool = c.videos.filter(v => all || (v.ts && v.ts >= t0)).map(v => ({ ...v, f1k: v.follows != null && v.views ? v.follows / v.views * 1000 : null, rate: v.views ? v.eng / v.views : null }));
  const S = { follows: v => v.follows ?? -1, views: v => v.views || 0, eng: v => v.eng || 0, rate: v => v.rate ?? -1, f1k: v => v.f1k ?? -1, new: v => v.ts || 0, shares: v => v.shares || 0, hook: v => retAt(v, .5) ?? -1, replay: v => v.views ? v.replays / v.views : -1 };
  const items = pool.filter(v => ff === "all" || v.fmt === ff).sort((a, b) => S[sort](b) - S[sort](a));
  const fmts = [...new Set(c.videos.map(v => v.fmt).filter(Boolean))];
  const grp = (list, key) => { const views = list.reduce((a, v) => a + (v.views || 0), 0), eng = list.reduce((a, v) => a + (v.eng || 0), 0), rl = list.filter(v => v.follows != null), fo = rl.reduce((a, v) => a + v.follows, 0), rv = rl.reduce((a, v) => a + (v.views || 0), 0);
    return { key, n: list.length, views, avg: list.length ? views / list.length : 0, fo: rl.length ? fo : null, f1k: rv ? fo / rv * 1000 : null, rate: views ? eng / views : null }; };
  const byF = fmts.map(f => grp(pool.filter(v => v.fmt === f), fmtName(f))).filter(g => g.n);
  const byL = LEN.map(([n, f]) => grp(pool.filter(v => v.kind === "reel" && v.duration && f(v)), n)).filter(g => g.n);
  const rk = byF.filter(g => g.f1k != null && g.n >= 2).sort((a, b) => b.f1k - a.f1k), bestF = rk[0], worstF = rk[rk.length - 1];
  const bestV = [...byF].sort((a, b) => b.avg - a.avg)[0];
  const topR = pool.filter(v => v.kind === "reel" && v.follows).sort((a, b) => b.follows - a.follows)[0];
  const leak = pool.filter(v => v.kind === "reel" && v.views >= 5000 && v.f1k != null && v.f1k < (A.f1k || 0) * .8).sort((a, b) => b.views - a.views)[0];
  const cAct = bestF && worstF && bestF !== worstF ? { lv: "info", t: `Làm thêm ${bestF.key}: ${dec(bestF.f1k)} follow / 1.000 lượt xem, gấp ${dec(bestF.f1k / Math.max(.1, worstF.f1k))} lần ${worstF.key}.${bestV && bestV !== bestF ? ` ${bestV.key} kéo lượt xem nhiều nhất (${num(bestV.avg)} / bài): dùng để mở rộng tầm với.` : ""}` } : null;
  if (cAct) cAct.ask = P0 + `${bestF.key} đang kéo ${dec(bestF.f1k)} follow / 1.000 lượt xem, cao nhất các dạng. Xem các bài dạng này trong số liệu (bài nào kéo follow tốt nhất, độ dài, xem tới giữa) rồi đề xuất 5 chủ đề tiếp theo cho dạng này. Hợp người xem ghi trong brand/brand.md của dự án.`;
  const half = topR && (topR.ret || []).findIndex(p => p < .5), halfT = topR && half > 0 ? half / (topR.ret.length - 1) * topR.duration : null;

  // ---- bình luận ----
  const cm = (c.comments || []).filter(x => x.ts && x.ts >= t0), qs = cm.filter(x => isQ(x.msg));
  const th = THEMES.map(([re, name, todo]) => ({ name, todo, list: cm.filter(x => re.test(x.msg)) })).filter(t => t.list.length).sort((a, b) => b.list.length - a.list.length);
  const ib = Object.entries(c.inbox || {}).filter(([d]) => d >= from && d <= to).reduce((a, [, n]) => a + n, 0);
  const rx = {}; rows.forEach(r => Object.entries((c.daily[r.date] || {}).page_actions_post_reactions_total || {}).forEach(([k, n]) => rx[k] = (rx[k] || 0) + n));
  const vAct = th[0] ? { lv: "info", t: `${th[0].todo} (${th[0].list.length} bình luận "${th[0].name.toLowerCase()}").` } : qs.length ? { lv: "info", t: `Trả lời ${qs.length} câu hỏi để kéo tương tác.` } : null;
  if (vAct) vAct.ask = P0 + `Đọc toàn bộ bình luận người xem (comments) và gom thành chủ đề: người xem đang xin gì, hỏi gì, khen chê gì. Với mỗi chủ đề, đề xuất 1 việc cụ thể (sửa khuôn video, chủ đề tập mới, caption) và soạn sẵn câu trả lời ngắn cho các câu hỏi, cùng ngôn ngữ người hỏi.`;

  // ---- lịch 14 ngày ----
  const up = c.upcoming || [], today = ymd(new Date(Date.now() + 7 * 3600 * 1000));
  const next = Array.from({ length: 14 }, (_, i) => { const d = ymd(new Date(new Date(today + "T12:00:00Z").getTime() + i * DAY * 1000)); const L = up.filter(x => x.ts && dayOf(x.ts) === d);
    return { d, reel: L.filter(x => x.kind === "reel").length, post: L.filter(x => x.kind !== "reel").length, L }; });
  const miss7 = next.slice(0, 7).reduce((a, x) => a + Math.max(0, PLAN.reel - x.reel), 0), empty = next.find(x => !x.reel);
  const sAct = empty && next.indexOf(empty) < 3 ? { lv: "bad", t: `${empty === next[0] ? "Hôm nay" : wd(empty.d) + " " + D2(empty.d)} chưa có reel nào được hẹn. Thiếu ${miss7} reel cho 7 ngày tới.` }
    : miss7 ? { lv: "warn", t: `Thiếu ${miss7} reel cho 7 ngày tới (nhịp ${PLAN.reel} reel / ngày)${empty ? `, từ ${D2(empty.d)} trống hẳn` : ""}.` }
    : { lv: "good", t: `7 ngày tới đủ ${PLAN.reel} reel / ngày.` };
  if (sAct.lv !== "good") sAct.ask = P0 + `Lịch 7 ngày tới thiếu ${miss7} reel (nhịp ${PLAN.reel} reel/ngày). Liệt kê các clip đã duyệt mà chưa hẹn giờ, đề xuất xếp vào ô trống nào. CHƯA hẹn giờ thật, chờ mình duyệt danh sách.`;
  if (dAct) dAct.ask = P0 + `Phân tích follow theo ngày: ngày nào tăng mạnh/giảm, ngày đó đăng bài gì, số bài mỗi ngày ảnh hưởng thế nào. Rút ra nhịp đăng nên giữ.`;

  // ---- việc cần làm: gom từ các khối, gấp trước ----
  const order = { bad: 0, warn: 1, info: 2, good: 3 };
  const todo = [[gAct, "goal", "Mục tiêu"], [sAct, "sched", "Lịch đăng"], [dAct, "days", "Theo ngày"], [cAct, "content", "Nội dung"],
    [halfT ? { lv: "info", ask: P0 + `Reel kéo nhiều follow nhất "${topR.title}" (${dur(topR.duration)}) có một nửa người xem rời đi ở ${dur(halfT)}. Xem đường giữ chân (ret) của các reel dài, so 30 giây đầu của bài giữ tốt và bài rơi nhanh, đề xuất cách mở đầu cho video tiếp theo.`, t: `“${cut(topR.title, 48)}” kéo nhiều follow nhất nhưng một nửa người xem rời đi ở ${dur(halfT)}: 30 giây đầu của video dài là chỗ quyết định.` } : null, "content", "Giữ chân"],
    [leak && leak !== topR ? { lv: "info", ask: P0 + `"${leak.title}" có ${num(leak.views)} lượt xem nhưng chỉ ${dec(leak.f1k)} follow / 1.000. Viết 3 phương án lời mời follow ở cuối video (≤ 8 từ, đúng giọng kênh, hợp dạng ${fmtName(leak.fmt)}) và 3 dòng kêu gọi follow cho caption.`, t: `“${cut(leak.title, 48)}” có ${num(leak.views)} lượt xem mà chỉ ${dec(leak.f1k)} follow / 1.000: thêm lời mời follow ở cuối video và caption cho dạng này.` } : null, "content", "Chuyển đổi"],
    [vAct, "voice", "Người xem"]].filter(x => x[0]).sort((a, b) => order[a[0].lv] - order[b[0].lv]);
  useChatCtx(() => ({ mine: { channel: c.name, period: `${from}→${to}`, followers: cur, goal, goal_date: end, need_per_day: need && Math.round(need), pace7: Math.round(pace7), todo: todo.map(x => x[0].t) } }));
  const go = id => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const tip = r => <><b>{wd(r.date)} {D3(r.date)}</b>
    <div><span>Follow mới</span><b>+{full(r.follows)}</b></div><div><span>Bỏ theo dõi</span><b>−{full(r.unf)}</b></div>
    <div><span>Lượt xem</span><b>{full(r.views)}</b></div><div><span>Tương tác</span><b>{full(r.eng)}</b></div>
    <div><span>Tổng người theo dõi</span><b>{full(r.total)}</b></div>
    {r.posts.length ? <ul>{r.posts.slice(0, 4).map(v => <li key={v.id}>{v.kind === "reel" ? "▶" : "🖼"} {(v.title || "").slice(0, 46)}</li>)}{r.posts.length > 4 && <li>… +{r.posts.length - 4}</li>}</ul> : <small>Không có bài lên Trang</small>}</>;

  const kpi = (l, v, a, b, s) => <div key={l} className="tile"><span className="g-kl">{l}</span><b>{v}</b><Chg a={a} b={b} />{s && <small>{s}</small>}</div>;
  const ctRow = (v, wide) => [<tr key={v.id} className={"g-row" + (open === v.id ? " on" : "")} onClick={e => { if (!e.target.closest("a")) setOpen(open === v.id ? null : v.id); }}>
    {wide && <td className="nw">{v.ts ? <>{wd(dayOf(v.ts))} {D3(dayOf(v.ts))}</> : "–"}</td>}
    <td><a className="g-it" href={v.url} target="_blank" rel="noopener"><i style={v.thumb ? { backgroundImage: `url('${img(v.thumb)}')` } : undefined} />
      <span><b>{v.title || (v.kind === "reel" ? "Reel không có tiêu đề" : "Bài ảnh không có chữ")}</b><small>{v.fmt ? fmtName(v.fmt) : ""}{v.duration ? " · " + dur(v.duration) : ""}{!wide && v.ts ? " · " + D2(dayOf(v.ts)) : ""}</small></span></a></td>
    <td className="r">{full(v.views)}</td><td className="r">{v.follows == null ? <span className="g-mu">–</span> : <b className="g-up">+{full(v.follows)}</b>}</td>
    <td className="r">{dec(v.f1k)}</td><td className="r">{v.kind === "reel" ? pct(retAt(v, .5), 0) : <span className="g-mu">–</span>}</td>
    {wide && <><td className="r">{v.kind === "reel" && v.views ? pct(v.replays / v.views, 1) : <span className="g-mu">–</span>}</td>
      <td className="r">{full(v.eng)}</td><td className="r">{pct(v.rate)}</td><td className="r">{full(v.comments)}</td><td className="r">{full(v.shares)}</td></>}</tr>,
    open === v.id && <tr key={v.id + "x"} className="g-xr"><td colSpan={wide ? 11 : 5}>
      {v.kind === "reel" ? <Retention v={v} /> : <div className="g-mu">Bài ảnh: {full(v.reach)} người xem · {full(v.clicks)} lượt bấm · 👍 {full(v.reactions)}</div>}
      {(c.comments || []).some(x => x.on === v.id) && <div className="g-cl"><b>Bình luận</b>{c.comments.filter(x => x.on === v.id).slice(0, 20).map((x, i) => <p key={i}>{x.msg}{x.likes ? <small> · 👍 {x.likes}</small> : null}</p>)}</div>}
    </td></tr>];
  const H5 = [["Nội dung"], ["Lượt xem", "r"], ["Follow kéo về", "r", "Facebook chỉ đo follow từng bài cho reel"], ["Follow / 1k xem", "r"], ["Xem tới giữa", "r", "% người xem còn ở lại tới giữa video"]];
  const H11 = [["Ngày lên"], ...H5, ["Xem lại", "r"], ["Tương tác", "r"], ["Tỉ lệ TT", "r"], ["Bình luận", "r"], ["Chia sẻ", "r"]];

  return (
    <div className="g">
      <div className="g-bar0">
        <div className="seg">{PER.map(([p, l]) => <button key={p} className={per === p ? "on" : ""} onClick={() => setP(p)}>{l}</button>)}</div>
        <span className="g-rng">{D3(from)} → {D3(to)}</span>
        <span className="g-mu">{n0} ngày · Facebook chậm ~1 ngày</span>
      </div>

      {/* 1. Việc cần làm */}
      <section className="card g-todo">
        <div className="g-hd"><h3>Việc cần làm</h3><span className="g-mu">gom từ các khối bên dưới, việc gấp lên trước</span></div>
        {todo.map(([a, id, src], i) => <div key={i} className={"g-td g-" + a.lv} onClick={() => go(id)}><i>{LV[a.lv][0]}</i><span>{a.t}</span><Ask q={a.ask} /><small>{src} ↓</small></div>)}
        <form className="g-q" onSubmit={e => { e.preventDefault(); if (q.trim()) { askChat(P0 + q.trim()); setQ(""); } }}>
          <input className="in" value={q} onChange={e => setQ(e.target.value)} placeholder="Hỏi Claude về số liệu kênh… (vd: tuần này reel nào nên làm lại?)" />
          <button className="btn" disabled={!q.trim()}>💬 Hỏi</button></form>
        <div className="g-chips">{["Tuần này nên làm gì để tăng follow nhanh nhất?", "So 7 ngày gần nhất với 7 ngày trước: điều gì thay đổi?", "Reel nào nên làm phiên bản 2?", "Giờ đăng nào đang kéo nhiều lượt xem nhất?"].map(x =>
          <button key={x} className="chip" onClick={() => askChat(P0 + x)}>{x}</button>)}</div>
      </section>

      {/* 2. Mục tiêu */}
      <Block id="goal" title="Mục tiêu" side={goal && !editGoal ? <span className="g-gt">{full(goal)} người theo dõi{end ? ` trước ${D3(end)}` : ""} <button className="g-lk" onClick={() => setEditGoal(true)}>sửa</button></span> : null}
        read="So follow mỗi ngày đang đạt (trung bình 7 ngày) với follow mỗi ngày cần có để kịp hạn." act={gAct}>
        {!goal || editGoal ? <div className="g-ge">
          <label>Số người theo dõi cần đạt<input className="in" inputMode="numeric" placeholder="100000" value={form.goal_n} onChange={e => onField("goal_n", e.target.value)} /></label>
          <label>Hạn<input className="in" type="date" value={form.goal_date} onChange={e => onField("goal_date", e.target.value)} /></label>
          <button className="btn" disabled={!goal} onClick={() => setEditGoal(false)}>Xong</button><span className="g-mu">Tự lưu khi gõ.</span></div> : <>
          <div className="g-gbar"><div className="bar"><i style={{ width: Math.min(100, cur / goal * 100).toFixed(2) + "%" }} /></div><b>{pct(cur / goal, cur / goal < .1 ? 1 : 0)}</b></div>
          <div className="g-gs">
            <div><b>{full(cur)}</b><span>đang có · còn thiếu {full(Math.max(0, goal - cur))}</span></div>
            <div className="g-em"><b>{need == null ? "–" : full(need)}</b><span>follow cần mỗi ngày ({left > 0 ? left : 0} ngày còn lại)</span></div>
            <div className="g-em"><b>{full(pace7)}</b><span>follow / ngày đang đạt (TB 7 ngày)</span></div>
            <div><b>{eta ? eta.toLocaleDateString("vi-VN") : "–"}</b><span>ngày đạt nếu giữ tốc độ này</span></div>
          </div></>}
      </Block>

      {/* 3. Chỉ số kỳ này */}
      <Block id="kpi" title={`Chỉ số ${n0} ngày`} read={`Mũi tên so với ${n0} ngày trước đó (${D2(prev[0].date)} → ${D2(prev[prev.length - 1].date)}). Follow = lượt xem × tỉ lệ chuyển: xem 2 số giữa để biết nên đẩy vế nào.`}
        act={A.f1k != null && B.f1k ? (A.f1k < B.f1k * .85 ? { lv: "warn", t: `Tỉ lệ chuyển giảm (${dec(A.f1k)} so với ${dec(B.f1k)} follow / 1.000 lượt xem): lượt xem đang đến từ bài ít kéo follow.` } : null) : null}
        more={<><div className="g-kpi">{[kpi("Tương tác", num(A.eng), A.eng, B.eng, "cảm xúc + bình luận + chia sẻ + bấm"), kpi("Tỉ lệ tương tác", pct(A.rate), A.rate, B.rate, "tương tác / lượt xem"),
          kpi("Người xem", num(A.reach), A.reach, B.reach, "cộng theo ngày"), kpi("Bỏ theo dõi", full(A.unf), A.unf, B.unf, `${pct(A.follows ? A.unf / A.follows : null)} số follow mới`)]}</div>
          <Funnel A={A} n0={n0} /></>} moreLabel="Tương tác, người xem, phễu">
        <div className="g-kpi">
          {kpi("Follow mới / ngày", full(A.perDay), A.perDay, B.perDay, `+${full(A.net)} cả kỳ`)}
          {kpi("Lượt xem / ngày", num(A.vDay), A.vDay, B.vDay, `${num(A.views)} cả kỳ`)}
          {kpi("Follow / 1.000 lượt xem", dec(A.f1k), A.f1k, B.f1k, "tỉ lệ chuyển")}
          {kpi("Bài / ngày", dec(A.pDay), A.pDay, B.pDay, `${full(A.n)} bài cả kỳ`)}
        </div>
      </Block>

      {/* 4. Theo ngày */}
      <Block id="days" title="Theo ngày" read="Trái: follow mới (ròng) mỗi ngày. Phải: lượt xem mỗi ngày. Hàng số nhỏ = số bài lên Trang ngày đó. Rê chuột để xem ngày đó đăng gì." act={dAct}
        more={<><Tbl head={[["Ngày"], ["Bài lên Trang"], ["Follow mới", "r"], ["Bỏ", "r"], ["Tổng follow", "r"], ["Lượt xem", "r"], ["Tương tác", "r"]]}
            rows={[...rows].reverse().map(r => <tr key={r.date}><td className="nw">{wd(r.date)} {D3(r.date)}</td>
              <td className="g-ps">{r.posts.length ? r.posts.map(v => <span key={v.id} title={v.title}>{v.kind === "reel" ? "▶" : "🖼"} {(v.title || "").slice(0, 34)}</span>) : <span className="g-mu">—</span>}</td>
              <td className="r g-up">+{full(r.follows)}</td><td className="r g-mu">−{full(r.unf)}</td><td className="r">{full(r.total)}</td><td className="r">{full(r.views)}</td><td className="r">{full(r.eng)}</td></tr>)} /></>}
        moreLabel="Bảng từng ngày">
        <div className="g-two">
          <DayChart rows={rows} field="net" kind="bar" label="Follow mới mỗi ngày (ròng)" tip={tip} sel={sel} setSel={setSel} />
          <DayChart rows={rows} field="views" kind="area" label="Lượt xem nội dung mỗi ngày" tip={tip} sel={sel2} setSel={setSel2} />
        </div>
      </Block>

      {/* 5. Nội dung */}
      <Block id="content" title="Nội dung kéo follow" side={<span className="g-mu">top 5 theo follow · bấm một dòng để xem người xem rời đi ở đâu</span>}
        read="Follow / 1k xem cao = dạng biến người xem thành người theo dõi. Lượt xem cao mà follow / 1k thấp = bài kéo tầm với, cần thêm lời mời follow." act={cAct}
        more={<>
          <div className="g-hd"><div className="g-chips"><button className={"chip " + (ff === "all" ? "on" : "")} onClick={() => setFf("all")}>Tất cả</button>
            {fmts.map(f => <button key={f} className={"chip " + (ff === f ? "on" : "")} onClick={() => setFf(f)}>{fmtName(f)}<b>{c.videos.filter(v => v.fmt === f).length}</b></button>)}</div>
            <span style={{ flex: 1 }} /><label className="g-ck"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> mọi thời gian</label>
            <select value={sort} onChange={e => setSort(e.target.value)}>{[["follows", "Follow kéo về"], ["f1k", "Follow / 1.000 lượt xem"], ["views", "Lượt xem"], ["hook", "Xem tới giữa"], ["replay", "Tỉ lệ xem lại"], ["eng", "Tương tác"], ["rate", "Tỉ lệ tương tác"], ["shares", "Chia sẻ"], ["new", "Mới nhất"]].map(x => <option key={x[0]} value={x[0]}>Xếp: {x[1]}</option>)}</select></div>
          <Tbl head={H11} empty="Không có bài nào." rows={items.slice(0, full_ ? 200 : 40).flatMap(v => ctRow(v, true))} />
          {items.length > 40 && !full_ && <button className="g-more" onClick={() => setFull(true)}>Hiện cả {items.length} bài</button>}
          <div className="g-two" style={{ marginTop: 14 }}>
            <div><h4>Theo dạng video</h4><Tbl head={[["Dạng"], ["Bài", "r"], ["TB xem / bài", "r"], ["Follow", "r"], ["Follow / 1k", "r"], ["Tỉ lệ TT", "r"]]}
              rows={byF.map(g => <tr key={g.key}><td>{g.key}</td><td className="r">{g.n}</td><td className="r">{full(g.avg)}</td><td className="r">{g.fo == null ? "–" : "+" + full(g.fo)}</td><td className="r">{dec(g.f1k)}</td><td className="r">{pct(g.rate)}</td></tr>)} /></div>
            <div><h4>Reel theo độ dài</h4><Tbl head={[["Độ dài"], ["Reel", "r"], ["TB xem / reel", "r"], ["Follow", "r"], ["Follow / 1k", "r"], ["Tỉ lệ TT", "r"]]}
              rows={byL.map(g => <tr key={g.key}><td>{g.key}</td><td className="r">{g.n}</td><td className="r">{full(g.avg)}</td><td className="r">+{full(g.fo || 0)}</td><td className="r">{dec(g.f1k)}</td><td className="r">{pct(g.rate)}</td></tr>)} /></div>
          </div></>}
        moreLabel={`Tất cả ${pool.length} bài · lọc theo dạng · bảng theo dạng và độ dài`}>
        <Tbl head={H5} rows={[...pool].sort((a, b) => (b.follows ?? -1) - (a.follows ?? -1)).slice(0, 5).flatMap(v => ctRow(v, false))} />
      </Block>

      {/* 6. Người xem */}
      <Block id="voice" title="Người xem đang nói gì" side={<span className="g-mu">{full(cm.length)} bình luận · {full(qs.length)} câu hỏi · {full(ib)} cuộc trò chuyện tin nhắn mới</span>}
        read="Gom bình luận thành chủ đề lặp lại. Chủ đề nhiều người nhắc = ý tưởng tập tiếp theo hoặc chỗ cần sửa khuôn video." act={vAct}
        more={<>
          <div className="g-vs">
            <div><b>{full(c.talking)}</b><span>người đang nhắc tới Trang (7 ngày, số Facebook)</span></div>
            <div><b>{Object.entries(rx).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${RX[k] || k} ${num(n)}`).join("  ") || "–"}</b><span>cảm xúc trong kỳ</span></div>
            <div><b>{full(ib)}</b><span>cuộc trò chuyện tin nhắn có tin mới (chỉ đếm, không đọc nội dung)</span></div>
          </div>
          <div className="g-cms">{cm.length ? cm.slice(0, 60).map((x, i) => <div key={i} className="g-cm"><p>{x.msg}</p><small>{x.ts ? D3(dayOf(x.ts)) : ""}{x.likes ? ` · 👍 ${x.likes}` : ""} · trên “{(x.on_title || "bài").slice(0, 60)}”</small></div>) : <div className="g-mu">Chưa có bình luận.</div>}</div>
          <div className="g-mu g-foot">Không lưu tên người bình luận.</div></>}
        moreLabel={`Tất cả ${cm.length} bình luận, cảm xúc, tin nhắn`}>
        {th.length ? <div className="g-th">{th.map(t => <div key={t.name}><b>{t.name} <em>{t.list.length}</em></b><span>→ {t.todo}</span><small>“{t.list[0].msg.slice(0, 90)}”</small></div>)}</div>
          : <div className="g-mu">Chưa có chủ đề nào lặp lại.</div>}
        {qs.length > 0 && <div className="g-qs"><h4>Câu hỏi chưa chắc đã trả lời</h4>{qs.slice(0, 5).map((x, i) => <p key={i}>{x.msg.slice(0, 160)} <small>· trên “{(x.on_title || "bài").slice(0, 40)}”</small></p>)}</div>}
      </Block>

      {/* 7. Lịch */}
      <Block id="sched" title="Lịch sắp đăng · 14 ngày" side={<span className="g-mu">{up.length} bài đã hẹn · nhịp {PLAN.reel} reel + {PLAN.post} bài ảnh / ngày</span>}
        read="Ô viền vàng = ngày chưa đủ reel. Rê chuột vào ô để xem giờ và bài đã hẹn." act={sAct}>
        <div className="g-cal">{next.map(x => <div key={x.d} className={"g-cd" + (x.reel < PLAN.reel ? " low" : "")} title={x.L.map(y => `${new Date(y.ts * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ${y.kind === "reel" ? "▶" : "🖼"} ${y.title}`).join("\n") || "Chưa có bài hẹn"}>
          <span>{wd(x.d)}</span><b>{D2(x.d)}</b><em>▶ {x.reel}<small>/{PLAN.reel}</small></em><em>🖼 {x.post}</em></div>)}</div>
      </Block>
    </div>
  );
}

// Phễu (trong phần phụ của Chỉ số): mọi bậc tính theo % lượt xem
function Funnel({ A, n0 }) {
  const st = [["Lượt xem nội dung", A.views], ["Người xem", A.reach], ["Tương tác", A.eng], ["Follow mới (ròng)", A.net]], top = st[0][1] || 1;
  return (
    <div className="g-fn" style={{ marginTop: 14 }}><h4>Phễu {n0} ngày</h4>
      {st.map(([l, v], i) => <div key={l} className="g-fr"><span className="g-fl">{l}</span><div className="g-fb"><i style={{ width: Math.max(.6, (v || 0) / top * 100) + "%" }} /></div>
        <b>{full(v)}</b><span className="g-fc">{i ? <>{pct(v / top, v / top < .01 ? 2 : 1)} <small>lượt xem</small></> : <small>100%</small>}</span></div>)}
      <div className="g-mu">Cứ {full(A.net ? A.views / A.net : null)} lượt xem có 1 follow · {full(A.eng ? A.views / A.eng : null)} lượt xem có 1 tương tác.</div>
    </div>
  );
}
