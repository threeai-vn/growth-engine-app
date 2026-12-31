// Nghe lại 5 giây đúng tiếng khách nghe (23/12/2026), thay nút Nghe thử phát liên tục.
// Vì sao: Nghe thử phát trong Chrome, mà Tiếng màn hình thu mọi tiếng trong máy → tiếng chạy vòng, khách nghe lặp mãi. Nên máy thu 5 giây
// từ trạm, rồi TẠM TẮT tiếng màn hình trong lúc trang phát lại, xong bật lại. (Đã thử cho OBS phát kiểu chỉ-ra-tai-nghe: OBS 33 không ra tiếng khi nguồn không ở cảnh đang phát.)
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { IPAD, MIC, NHAC, PIP, SCENES, SCR } from "./obs.js";

export const GIAY = 5, cho = ms => new Promise(r => setTimeout(r, ms));
export function useNghe({ obs, prog, live, mute, man, nen, toi }) {   // man = tiếng màn hình đang bật
  const [st, setSt] = useState({ pha: "", con: 0, kq: null, file: "" }), dinh = useRef(null), ban = useRef(false), het = useRef(0);
  useEffect(() => () => clearTimeout(het.current), []);
  const dem = async (pha, giay) => { for (let i = giay; i > 0; i--) { setSt(x => ({ ...x, pha, con: i })); await cho(1000); } };
  const phat = useCallback(async file => {
    const { inputMuted } = await obs.call("GetInputMute", { inputName: SCR }), a = new Audio(file);
    try {
      if (!inputMuted) { await obs.call("SetInputMute", { inputName: SCR, inputMuted: true }); setSt(x => ({ ...x, tam: true })); await cho(250); }
      await a.play(); await Promise.race([Promise.all([new Promise(r => { a.onended = r; }), dem("phat", GIAY)]), cho(9000)]);
    } finally { a.pause(); if (!inputMuted) { await cho(500); await obs.call("SetInputMute", { inputName: SCR, inputMuted: false }); } setSt(x => ({ ...x, tam: false })); }
  }, [obs]);
  const xong = () => { ban.current = false; setSt(x => ({ ...x, pha: "" })); clearTimeout(het.current); het.current = setTimeout(() => setSt(x => ({ ...x, kq: null, file: "" })), 45000); };
  const thu = async () => {
    if (ban.current) return; ban.current = true; clearTimeout(het.current); setSt({ pha: "thu", con: GIAY, kq: null, file: "" });
    let ve = "";
    try {
      let canh = prog;
      // Chưa lên sóng mà đang ở cảnh không có màn hình: sang cảnh có màn hình để nghe được tiếng máy, xong trả về
      if (!live && man && !(SCENES.find(x => x.name === canh) || {}).scr) { ve = canh; canh = PIP; await toi(PIP); await cho(1200); }
      dinh.current = {}; const [r] = await Promise.all([api("/api/live_nghe", { giay: GIAY }), dem("thu", GIAY)]), d = dinh.current; dinh.current = null;
      if (r.error) throw new Error(r.error);
      const cx = SCENES.find(x => x.name === canh) || {}, co = n => (d[n] || 0) > .003;   // −50 dB
      const kq = [["Giọng bạn", cx.mic && co(MIC), mute ? "micro đang tắt" : !cx.mic ? `cảnh ${canh} không lấy micro` : "không có tiếng"],
        ["Tiếng màn hình", cx.scr && man && (co(SCR) || co(IPAD)), !man ? "đang tắt" : !cx.scr ? `cảnh ${canh} không có màn hình` : "máy đang im"],
        ["Nhạc", (cx.nhac || nen) && co(NHAC), cx.nhac || nen ? "đang tắt" : "đang tắt khi nói"]];
      if (ve) { await toi(ve); ve = ""; }
      setSt(x => ({ ...x, kq, file: r.tieng })); await phat(r.tieng);
    } catch (e) { toast(e.message, { err: true }); }
    dinh.current = null; if (ve) toi(ve); xong();
  };
  const lan2 = async () => { if (ban.current || !st.file) return; ban.current = true; clearTimeout(het.current); try { await phat(st.file); } catch (e) { toast(e.message, { err: true }); } xong(); };
  // gọi từ sự kiện InputVolumeMeters: đỉnh sau âm lượng, tắt tiếng thì bằng 0
  const do_ = l => { const d = dinh.current; if (d) for (const i of l) d[i.inputName] = Math.max(d[i.inputName] || 0, ...i.inputLevelsMul.map(x => x[1] || 0)); };
  return { ...st, thu, lan2, do_ };
}
export const NutNghe = ({ n, cls }) => <button type="button" className={"nghe " + (cls || "")} aria-pressed={!!n.pha} disabled={!!n.pha} title="Thu 5 giây đúng tiếng khách nghe rồi phát lại vào tai nghe của bạn. Không lọt vào sóng, đang live vẫn bấm được." onClick={n.thu}>{n.pha === "thu" ? `Đang thu ${n.con}` : n.pha === "phat" ? `Đang phát lại ${n.con}` : "Nghe lại 5 giây"}</button>;
export const KqNghe = ({ n }) => n.pha === "thu" ? <p className="ngkq" role="status">Cứ để video chạy và nói vài câu, máy đang thu.</p> : n.kq && <p className="ngkq" role="status"><b>Khách nghe được:</b>{n.kq.map(([t, ok, vi]) => <span key={t} className={ok ? "ok" : ""}>{ok ? "✓" : "✗"} {t}{ok ? "" : ` (${vi})`}</span>)}{n.pha ? <i>Đang phát lại, tạm dừng video cho dễ nghe</i> : <button type="button" onClick={n.lan2}>Phát lần nữa</button>}</p>;
