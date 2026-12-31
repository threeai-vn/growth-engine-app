// Lưới tháng / tuần: mỗi ô 1 ngày, kèm bài đăng
import { D2, FMT, WD, WDL, dow, hhmm, num } from "./util.js";

export default function Grid({ view, cells, t, sel, M, lay, pickDay }) {
  return (
    <div className={"c-grid " + (view === "week" ? "c-week" : "c-month")}>
      {WD.map((w, i) => <div key={w} className="c-wd">{view === "week" ? `${w} ${D2(cells[i])}` : w}</div>)}
      {cells.map((d, i) => {
        if (!d) return <div key={"x" + i} className="c-cell c-off" />;
        const it = ((M && M.by[d]) || []).filter(x => x.sched ? lay.sch : lay.pub), dd = (M && M.daily[d]) || {};
        const cap = view === "week" ? 99 : 2;
        return (
          <button type="button" key={d} className={"c-cell" + (d === t ? " c-today" : "") + (d === sel ? " c-sel" : "") + (d < t ? " c-past" : "") + (dow(d) > 4 ? " c-we" : "")} onClick={() => pickDay(d)} aria-label={`${WDL[dow(d)]} ${D2(d)}`}>
            <span className="c-top"><span className="c-dn">{+d.slice(8)}</span>
              {dd.page_daily_follows_unique ? <span className="c-fol" title="follow mới">+{num(dd.page_daily_follows_unique)}</span> : null}</span>
            {it.slice(0, cap).map((x, j) => <span key={j} className={"c-p" + (x.sched ? " sch" : "")} title={`${hhmm(x.ts)} ${x.title || ""}`}>
              <i style={x.sched ? { borderColor: FMT[x.f][2] } : { background: FMT[x.f][2] }} /><span className="c-pt">{hhmm(x.ts)}</span><span className="c-pn">{x.title || "(không tiêu đề)"}</span></span>)}
            {it.length > cap ? <span className="c-more">+{it.length - cap} bài</span> : null}
            {view === "week" && dd.page_media_view ? <span className="c-vw">{num(dd.page_media_view)} xem</span> : null}
          </button>
        );
      })}
    </div>
  );
}
