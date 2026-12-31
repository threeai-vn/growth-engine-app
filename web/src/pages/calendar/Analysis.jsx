// Phân tích Trang (gập, bấm mới mở): dạng nào, giờ nào, độ dài nào kéo follow
import { useMemo, useState } from "react";
import { mem } from "../../lib/api.js";
import { D2, DAY, FMT, PER, dayOf, dec, full, hhmm, hourOf, med, num } from "./util.js";

function Thanh({ v, max, color }) {
  return <i className="c-bar"><b style={{ width: `${max ? Math.max(2, v / max * 100) : 0}%`, background: color }} /></i>;
}

export default function Analysis({ M }) {
  const [per, setPer] = useState(28), [anOpen, setAnOpen] = useState(() => mem("cal-an") === "1");
  // ---- phân tích (gập) ----
  const A = useMemo(() => {
    const from = per ? Date.now() / 1000 - per * DAY : 0;
    const vs = M.pub.filter(v => v.ts >= from);
    const grp = key => {
      const g = {};
      vs.forEach(v => (g[key(v)] ||= []).push(v));
      return Object.entries(g).map(([k, a]) => {
        // follow/1k chỉ tính trên reel: Facebook không trả số follow kéo về của bài ảnh
        const r = a.filter(v => v.follows != null), rv = r.reduce((s, v) => s + (v.views || 0), 0), fol = r.reduce((s, v) => s + v.follows, 0);
        return { k, n: a.length, med: med(a.map(v => v.views)), fol, fpk: rv ? fol / rv * 1000 : null, sh: a.reduce((s, v) => s + (v.shares || 0), 0) / a.length };
      });
    };
    const byFmt = grp(v => v.f).sort((a, b) => (b.med || 0) - (a.med || 0));
    const byHour = grp(v => String(hourOf(v.ts)).padStart(2, "0")).sort((a, b) => a.k.localeCompare(b.k));
    const LEN = [["≤ 30 giây", 0, 30], ["31–90 giây", 31, 90], ["1,5–10 phút", 91, 600], ["> 10 phút", 601, 1e9]];
    const byLen = LEN.map(([l, a, b]) => { const x = vs.filter(v => v.kind === "reel" && v.duration >= a && v.duration <= b); const views = x.reduce((s, v) => s + v.views, 0), fol = x.reduce((s, v) => s + (v.follows || 0), 0); return { k: l, n: x.length, med: med(x.map(v => v.views)), fpk: views ? fol / views * 1000 : null }; }).filter(x => x.n);
    const top = [...vs].sort((a, b) => (b.follows || 0) - (a.follows || 0) || (b.views || 0) - (a.views || 0)).slice(0, 10);
    return { n: vs.length, byFmt, byHour, byLen, top, maxF: Math.max(1, ...byFmt.map(x => x.med || 0)), maxH: Math.max(1, ...byHour.map(x => x.med || 0)) };
  }, [M, per]);

  return (
    <details className="c-an" open={anOpen} onToggle={e => { setAnOpen(e.currentTarget.open); mem("cal-an", e.currentTarget.open ? "1" : "0"); }}>
      <summary><h2>Phân tích Trang</h2><span className="c-mu">dạng nào, giờ nào, độ dài nào kéo follow</span></summary>
      <div className="c-ah">
        <div className="c-seg">{PER.map(([d, l]) => <button type="button" key={d} className={per === d ? "on" : ""} onClick={() => setPer(d)}>{l}</button>)}</div>
        <span className="c-mu">{A.n} bài đã đăng trong kỳ</span>
      </div>
      <div className="c-ag">
        <div className="c-box">
          <h4>Theo dạng nội dung</h4>
          <p className="c-mu">Lượt xem trung vị mỗi bài, và số follow kéo về trên 1.000 lượt xem.</p>
          <table><thead><tr><th>Dạng</th><th>Bài</th><th>Xem trung vị</th><th></th><th>Follow/1k</th><th>Chia sẻ TB</th></tr></thead>
            <tbody>{A.byFmt.map(r => <tr key={r.k}><td>{FMT[r.k][0]} {FMT[r.k][1]}</td><td>{r.n}</td><td>{num(r.med)}</td><td className="c-bc"><Thanh v={r.med || 0} max={A.maxF} color={FMT[r.k][2]} /></td><td>{dec(r.fpk)}</td><td>{dec(r.sh)}</td></tr>)}</tbody></table>
        </div>
        <div className="c-box">
          <h4>Theo giờ đăng (giờ Việt Nam)</h4>
          <p className="c-mu">Lượt xem trung vị theo giờ bài lên. Ít bài thì đừng kết luận.</p>
          <table><thead><tr><th>Giờ</th><th>Bài</th><th>Xem trung vị</th><th></th><th>Follow/1k</th></tr></thead>
            <tbody>{A.byHour.map(r => <tr key={r.k}><td>{r.k}:00</td><td>{r.n}</td><td>{num(r.med)}</td><td className="c-bc"><Thanh v={r.med || 0} max={A.maxH} color="var(--lime)" /></td><td>{dec(r.fpk)}</td></tr>)}</tbody></table>
        </div>
        <div className="c-box">
          <h4>Theo độ dài reel</h4>
          <table><thead><tr><th>Độ dài</th><th>Reel</th><th>Xem trung vị</th><th>Follow/1k</th></tr></thead>
            <tbody>{A.byLen.map(r => <tr key={r.k}><td>{r.k}</td><td>{r.n}</td><td>{num(r.med)}</td><td>{dec(r.fpk)}</td></tr>)}</tbody></table>
        </div>
        <div className="c-box c-topl">
          <h4>10 bài kéo follow nhiều nhất</h4>
          <ol>{A.top.map(v => <li key={v.id}><a href={v.url} target="_blank" rel="noopener">{v.title || "(không tiêu đề)"}</a><small><i style={{ background: FMT[v.f][2] }} />{FMT[v.f][1]} · {D2(dayOf(v.ts))} {hhmm(v.ts)} · <b>+{full(v.follows || 0)}</b> follow · {num(v.views)} xem</small></li>)}</ol>
        </div>
      </div>
    </details>
  );
}
