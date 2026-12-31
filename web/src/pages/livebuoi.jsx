// Buổi đã live (22/12/2026): mọi buổi từ Bàn live, chép chương, xem đoạn hay, đưa bản ghi sang Cắt clip. Dữ liệu: data/live/buoi (tools/live_show.py buoi).
import { useEffect, useState } from "react";
import { useTitle } from "../lib/app.jsx";
import { api } from "../lib/api.js";
import { pageUrl } from "../lib/terms.js";
import Go from "../shell/Go.jsx";
import { copy, hms, num } from "./live/Panels.jsx";
import "./live.css";

const ngay = t => new Date(t * 1000).toLocaleString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export default function LiveBuoi() {
  useTitle("Buổi đã live", { noProject: true });
  const [D, setD] = useState(null), [thu, setThu] = useState(false);
  useEffect(() => { api("/api/live_buoi", {}).then(r => setD(r.error ? { ds: [], err: r.error } : r)); }, []);
  if (!D) return <div className="pg-live"><p className="load">Đang mở…</p></div>;
  const that = D.ds.filter(x => x.dur >= 300), ngan = D.ds.length - that.length, ds = thu ? D.ds : that;
  return <div className="pg-live truoc soan">
    <header><h1>Buổi đã live</h1>{ngan > 0 && <button type="button" aria-pressed={thu} onClick={() => setThu(!thu)}>{thu ? "Ẩn" : "Hiện"} {ngan} buổi thử dưới 5 phút</button>}</header>
    {D.err && <p className="warn">{D.err}</p>}
    {!ds.length && <p className="mo">Chưa có buổi nào từ 5 phút trở lên.</p>}
    <ul className="buoi">{ds.map(x => <li key={x.id}>
      <div className="dau"><h2>{x.title}</h2><span className="mo">{ngay(x.since)}</span></div>
      <p className="so-l"><b>{hms(x.dur)}</b> · {x.dests.join(" + ")}{x.peak > 0 && ` · đông nhất ${x.peak} người`}{x.hoi > 0 && ` · trả lời ${x.hoi} câu`}</p>
      {x.hay.length > 0 && <ol className="hay">{x.hay.map(([t, l], i) => <li key={i}><b>{t}</b> {l}</li>)}</ol>}
      {x.gb > 0 && x.ghi > 0 && x.ghi < x.dur * .9 && <p className="thieu">Bản ghi chỉ dài {hms(x.ghi)}, thiếu so với buổi live. Tải bản đủ từ YouTube Studio nếu cần cắt.</p>}
      <p className="mo">{x.gb ? `Bản ghi ${x.rec} · ${num(x.gb)} GB` : x.rec ? "Bản ghi đã dời hoặc xoá" : "Buổi này không ghi vào máy"}{!x.hay.length && " · chưa đánh dấu đoạn hay"}</p>
      <div className="hang">{x.gb > 0 && <Go className="nut" to={pageUrl("thucchien", "", "b=" + encodeURIComponent(x.rec.replace(/\.\w+$/, "").replace(" ", "_")))}>Cắt clip</Go>}{x.chapters && <button type="button" onClick={() => copy(x.chapters, "chương")}>Chép chương</button>}{x.video && <a className="nut" href={`https://studio.youtube.com/video/${x.video}/edit`} target="_blank" rel="noopener noreferrer">Mở YouTube Studio</a>}</div></li>)}</ul></div>;
}
