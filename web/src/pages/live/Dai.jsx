// Đài nhạc: cảnh Chờ, Nghỉ, Kết luôn có; cảnh có mặt / màn hình thì theo công tắc "Khi anh nói". OBS phát 1 file gộp mọi bài (tools/live_nhac.py); chuyển bài = tua tới đầu bài đó.
// Trang đọc vị trí trong OBS rồi báo máy chủ, nhờ vậy tên bài và sóng trên thẻ khớp tiếng đang phát.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { NHAC } from "./obs.js";
import Muc from "./Muc.jsx";

const ms = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
export default function Dai({ obs, dai, on, noi, nen, doiNen }) {
  const [cur, setCur] = useState(0), [vol, setVol] = useState(-5), bao = useRef({ cur: -9, at: 0, on: null });
  const doc = useCallback(async () => {
    try {
      const r = await obs.call("GetMediaInputStatus", { inputName: NHAC }), x = (r.mediaCursor || 0) / 1000, now = performance.now() / 1000, b = bao.current, choi = on && r.mediaState === "OBS_MEDIA_STATE_PLAYING"; setCur(x);
      if (b.on !== choi || Math.abs(b.cur + now - b.at - x) > .2 || now - b.at > 30) { bao.current = { cur: x, at: now, on: choi }; api("/api/live_nhac", { cur: x, on: choi }); }
    } catch {}
  }, [obs, on]);
  useEffect(() => { doc(); const t = setInterval(doc, 1000); return () => clearInterval(t); }, [doc]);
  useEffect(() => { obs.call("GetInputVolume", { inputName: NHAC }).then(r => setVol(r.inputVolumeDb), () => {}); }, [obs]);
  const l = dai.tracks, i = Math.max(0, l.findIndex(x => cur < x.b)), b = l[i] || l[0];
  const toi = async j => { try { await obs.call("SetMediaInputCursor", { inputName: NHAC, mediaCursor: Math.round(l[(j + l.length) % l.length].a * 1000) + 20 }); setTimeout(doc, 150); } catch (e) { toast(e.message, { err: true }); } };
  const coNhac = !noi || nen;
  return <div className="dai" data-nhac={on}>
    <button type="button" aria-pressed={on} title="Tắt hết nhạc ở mọi cảnh" onClick={() => obs.call("ToggleInputMute", { inputName: NHAC }).catch(e => toast(e.message, { err: true }))}>{on ? "Nhạc bật" : "Nhạc tắt"}</button>
    <button type="button" aria-pressed={on && nen} title="Phát nhạc ở cả cảnh Mặt, Màn hình + mặt, Màn hình." onClick={doiNen}>{on && nen ? "Khi nói: có nhạc" : "Khi nói: không nhạc"}</button>
    <select value={i} aria-label="Bài đang phát" onChange={e => toi(+e.target.value)}>{l.map((x, j) => <option key={j} value={j}>{x.t}</option>)}</select>
    <button type="button" aria-label="Bài tiếp theo" title="Bài tiếp theo" onClick={() => toi(i + 1)}>Bài sau</button>
    <div className="tien" style={{ "--p": (cur - b.a) / (b.b - b.a) }}><i /></div><span className="db">{ms(Math.max(0, cur - b.a))} / {ms(b.b - b.a)}</span>
    <small>{!on ? "" : coNhac ? "Người xem đang nghe" : "Cảnh này không phát nhạc"}</small>
    <Muc k={NHAC} ten="nhạc" db={vol} dat={v => { setVol(v); obs.call("SetInputVolume", { inputName: NHAC, inputVolumeDb: v }).catch(e => toast(e.message, { err: true })); }} />
  </div>;
}
