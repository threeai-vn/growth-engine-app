// Cột ngày đang chọn
import { FMT, WDL, dow, full, hhmm, img, num } from "./util.js";

export default function Day({ t, sel, M, lay }) {
  const sd = (M && M.daily[sel]) || {};
  const selItems = ((M && M.by[sel]) || []).filter(x => x.sched ? lay.sch : lay.pub);
  return (
    <aside className="c-day">
      <div className="c-dh"><span className="c-eye">{sel === t ? "Hôm nay" : WDL[dow(sel)]}</span><h3>{sel.split("-").reverse().join("/")}</h3></div>

      {M && lay.pub && sd.page_media_view != null && <div className="c-dm">
        <span><b>+{full(sd.page_daily_follows_unique)}</b>follow</span><span><b>{num(sd.page_media_view)}</b>lượt xem</span><span><b>{num(sd.page_post_engagements)}</b>tương tác</span>
      </div>}

      {selItems.length > 0 && <ul className="c-list">
        {selItems.map((x, i) => (
          <li key={i}>
            <span className="c-tm">{hhmm(x.ts)}</span>
            {x.thumb ? <i className="c-th" style={{ backgroundImage: `url('${img(x.thumb)}')` }} /> : <i className="c-th c-thx">{FMT[x.f][0]}</i>}
            <div className="c-it">
              {x.url ? <a href={x.url} target="_blank" rel="noopener">{x.title || "(không tiêu đề)"}</a> : <span>{x.title || "(không tiêu đề)"}</span>}
              <small><i style={{ background: FMT[x.f][2] }} />{FMT[x.f][1]}{x.duration ? ` · ${Math.floor(x.duration / 60)}:${String(x.duration % 60).padStart(2, "0")}` : ""}
                {x.sched ? <b className="c-tag">Đã hẹn</b> : <> · {num(x.views)} xem{x.follows != null ? ` · +${full(x.follows)} follow` : ""}</>}</small>
            </div>
          </li>
        ))}
      </ul>}

      {!selItems.length && <p className="c-mu c-none">{sel >= t ? "Ngày này chưa có việc gì." : "Ngày này không có bài nào."}</p>}
    </aside>
  );
}
