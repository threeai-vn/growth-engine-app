// Chuẩn bị buổi live (22/12/2026): tên, chương trình, thẻ, nơi phát. Soạn trước được, không cần mở OBS. Cùng dữ liệu với Bàn live (tools/live_show.py).
import { useCallback, useState } from "react";
import { useTitle } from "../lib/app.jsx";
import { api, usePoll } from "../lib/api.js";
import { toast } from "../lib/toast.js";
import { pageUrl } from "../lib/terms.js";
import Go from "../shell/Go.jsx";
import { ChuongTrinh, Dest, TheBuoi } from "./live/Panels.jsx";
import "./live.css";

const THE = [["cho", "Chờ"], ["nghi", "Nghỉ"], ["ket", "Kết"]];
export default function LiveSoan() {
  useTitle("Chuẩn bị buổi live", { noProject: true });
  const [s, setS] = useState(null), [the, setThe] = useState("cho"), [busy, setBusy] = useState(false);
  usePoll(async () => { const r = await api("/api/live_status"); if (!r.error) setS(r); }, 2000);
  const act = useCallback(async (a, b = {}) => { setBusy(true); const r = await api("/api/" + a, b); setBusy(false); if (r.error) { toast(r.error, { err: true }); return null; }
    if (r.dests) setS(r); else if (r.beats) setS(x => x && { ...x, show: r }); return r; }, []);
  if (!s) return <div className="pg-live"><p className="load">Đang mở…</p></div>;
  const now = Date.now() / 1000;
  return <div className="pg-live truoc soan">
    <header><h1>Chuẩn bị buổi live</h1><Go className="pri nut" to={pageUrl("live", "")}>{s.live ? "Về bàn, đang phát" : s.obs ? "Về bàn" : "Sang bàn live"}</Go></header>
    <div className="s2">
      <div><div className="im lon"><iframe key={the} src={`/api/live_card?c=${the}`} title="Xem trước thẻ" tabIndex="-1" /></div>
        <div className="seg" role="group" aria-label="Xem thẻ nào">{THE.map(([k, l]) => <button key={k} type="button" aria-pressed={the === k} onClick={() => setThe(k)}>{l}</button>)}</div>
        <TheBuoi s={s} act={act} /></div>
      <div><div className="khoi"><ChuongTrinh soan show={s.show} live={s.live} now={now} act={act} step={i => act("live_step", { i })} /></div>
        <section className="khoi"><h2>Nơi phát</h2>{s.dests.map(d => <Dest key={d.id} d={d} live={s.live} ready={s.ready} busy={busy || s.live} act={act} setOn={(x, v) => act("live_key", { id: x.id, on: v })} />)}</section></div>
    </div></div>;
}
