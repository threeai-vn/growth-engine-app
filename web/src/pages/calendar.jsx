// Lịch của 1 dự án (gọn lại 25/12/2026): 1 thanh công cụ, lưới tháng / tuần, cột ngày đang chọn, phân tích gập ở cuối.
// Dữ liệu ở calendar/useLich.js, từng phần hiển thị ở calendar/*.jsx.
import { useEffect, useMemo, useState } from "react";
import { mem } from "../lib/api.js";
import { useApp, useChatCtx, useKeys, useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import { Bar, Btn, Seg } from "../shell/Bar.jsx";
import Go from "../shell/Go.jsx";
import Analysis from "./calendar/Analysis.jsx";
import Day from "./calendar/Day.jsx";
import Grid from "./calendar/Grid.jsx";
import { useLich } from "./calendar/useLich.js";
import { D2, FMT, LAYERS, addDays, dow, todayVN, ymd } from "./calendar/util.js";
import "./calendar.css";

const ALL = { pub: 1, sch: 1 };

export default function Calendar() {
  const { pid, name } = useApp();
  useTitle("Lịch");
  const t = todayVN();
  const { ready, c, M, O, scan, busy } = useLich(pid, t);
  const [view, setView] = useState(() => mem("cal-view") === "week" ? "week" : "month");
  const [anchor, setAnchor] = useState(t), [sel, setSel] = useState(t);
  const [lay, setLay] = useState(() => { try { return { ...ALL, ...JSON.parse(mem("cal-layers") || "{}") }; } catch { return ALL; } });
  const pickView = v => { setView(v); mem("cal-view", v); };
  const toggle = k => { const n = { ...lay, [k]: lay[k] ? 0 : 1 }; setLay(n); mem("cal-layers", JSON.stringify(n)); };

  useChatCtx(() => ({ lich: {
    du_an: name, ngay_chon: sel,
    trang: O && { kenh: c.name, follow: c.followers, da_hen_toi: O.lastSched, ngay_trong_30_ngay_toi: O.empty.length },
  } }));

  // ---- khung thời gian đang xem ----
  const [yy, mm] = anchor.slice(0, 7).split("-").map(Number);
  const cells = useMemo(() => {
    if (view === "week") { const s = addDays(anchor, -dow(anchor)); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); }
    const first = anchor.slice(0, 8) + "01", nDays = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const a = [...Array(dow(first)).fill(null), ...Array.from({ length: nDays }, (_, i) => addDays(first, i))];
    while (a.length % 7) a.push(null);
    return a;
  }, [view, anchor, yy, mm]);
  const move = n => {   // ‹ › : sang tháng / tuần
    if (view === "week") { const a = addDays(anchor, 7 * n); setAnchor(a); setSel(addDays(sel, 7 * n)); return; }
    const a = ymd(new Date(Date.UTC(yy, mm - 1 + n, 1))); setAnchor(a); setSel(a.slice(0, 7) === t.slice(0, 7) ? t : a);
  };
  const goToday = () => { setAnchor(t); setSel(t); };
  const pickDay = d => { setSel(d); if (view === "month" && d.slice(0, 7) !== anchor.slice(0, 7)) setAnchor(d); if (view === "week" && (d < cells[0] || d > cells[6])) setAnchor(d); };

  // Phím: ← → ngày, ↑ ↓ tuần, [ ] tháng/tuần trước sau, T hôm nay, W/M đổi chế độ, Enter quay bài ngày đang chọn
  useKeys("Lịch", [["← → / ↑ ↓", "Ngày / tuần trước sau"], ["[ ]", "Tháng (tuần) trước / sau"], ["T", "Về hôm nay"], ["M / W", "Xem tháng / tuần"]]);
  useEffect(() => {
    const h = e => {
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const k = e.key, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
      if (step) { e.preventDefault(); pickDay(addDays(sel, step)); }
      else if (k === "[" || k === "]") move(k === "[" ? -1 : 1);
      else if (k === "t" || k === "T") goToday();
      else if (k === "m" || k === "M") pickView("month");
      else if (k === "w" || k === "W") pickView("week");
    };
    addEventListener("keydown", h); return () => removeEventListener("keydown", h);
  });

  if (!ready) return <div className="pg-calendar"><div className="c-empty">Đang tải lịch…</div></div>;

  const cnt = { pub: M ? M.pub.length : 0, sch: M ? M.sch.length : 0 };
  const has = { pub: !!M, sch: !!(M && M.sch.length) };
  const upd = c && c.updated ? new Date(c.updated * 1000).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : null;
  const range = view === "week" ? `${D2(cells[0])} – ${D2(cells[6])}/${cells[6].slice(0, 4)}` : `Tháng ${mm}/${yy}`;
  const wk = view === "week";
  const noi = <Go to={pageUrl("connect", "")}>Kết nối tài khoản</Go>;

  if (!M) return <div className="pg-calendar"><div className="c-blank">
    <h2>Dự án này chưa có gì để xếp lịch</h2>
    <p>Chọn Trang Facebook cho dự án ở {noi} thì bài đã đăng, đã hẹn hiện lên đây.</p>
  </div></div>;

  return (
    <div className="pg-calendar">
      <Bar>
        <div className="c-navg">
          <button type="button" onClick={() => move(-1)} aria-label={wk ? "Tuần trước" : "Tháng trước"} title="Phím [">‹</button>
          <h1>{range}</h1>
          <button type="button" onClick={() => move(1)} aria-label={wk ? "Tuần sau" : "Tháng sau"} title="Phím ]">›</button>
        </div>
        <Btn onClick={goToday} title="Phím T">Hôm nay</Btn>
        <p className="c-tt">{O ? <><b className={O.empty.length ? "bad" : "ok"}>{O.empty.length ? `${O.empty.length} ngày trống` : "Đủ bài"}</b> trong 30 ngày tới, {O.lastSched ? `đã hẹn tới ${D2(O.lastSched)}` : "chưa hẹn bài nào"}</>
          : <>Chưa có Trang Facebook, chọn ở {noi}</>}</p>
        <Seg label="Chế độ xem" value={view} onChange={pickView} items={[["month", "Tháng"], ["week", "Tuần"]]} />
        {M && <Btn k="redo" className="gb-b c-up" disabled={busy} onClick={scan} title={upd ? `Số liệu lúc ${upd}. Bấm để lấy lại từ Facebook, khoảng 2 phút` : "Lấy số liệu từ Facebook, khoảng 2 phút"}>{busy ? "Đang lấy…" : "Cập nhật"}</Btn>}
      </Bar>

      <main className="c-main">
        <section className="c-cal">
          <div className="c-board">
            <div className="c-bh">
              <div className="c-layers" role="group" aria-label="Lớp hiện trên lịch">
                {LAYERS.filter(([k]) => has[k]).map(([k, l]) => <button type="button" key={k} className={"c-lay c-lay-" + k + (lay[k] ? " on" : "")} aria-pressed={!!lay[k]} onClick={() => toggle(k)}>
                  <i />{l}<em>{cnt[k]}</em></button>)}
              </div>
              <span className="c-legend">
                {M && lay.pub ? Object.entries(FMT).filter(([k]) => M.pub.some(v => v.f === k) || M.sch.some(v => v.f === k)).map(([k, [, l, col]]) => <span key={k}><i style={{ background: col }} />{l}</span>) : null}
              </span>
            </div>
            <Grid {...{ view, cells, t, sel, M, lay, pickDay }} />
          </div>
          <Day {...{ t, sel, M, lay }} />
        </section>
        {M && <Analysis M={M} />}
      </main>
    </div>
  );
}
