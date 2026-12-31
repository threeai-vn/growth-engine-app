// Cửa sổ nổi lúc live (22/12/2026): luôn nằm trên mọi ứng dụng, kéo đi đâu cũng được (Document Picture-in-Picture của Chrome).
// Mỗi nút ghi rõ nó làm gì + phím. Bấm cảnh ở đây là lên hình NGAY, không qua ô Sắp lên hình.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "../../lib/toast.js";
import { SCENES } from "./obs.js";
import { hms } from "./Panels.jsx";
import Monitor from "./Monitor.jsx";
import { KqNghe } from "./Nghe.jsx";

export function useNoi() {
  const [w, setW] = useState(null), r = useRef(null);
  const mo = useCallback(async () => {
    if (r.current) return r.current.focus();
    if (!window.documentPictureInPicture) return toast("Trình duyệt này chưa có cửa sổ nổi. Bạn mở bàn bằng Chrome.", { err: true });
    try {
      const x = await window.documentPictureInPicture.requestWindow({ width: 400, height: 920 }), d = x.document;
      // chép thẳng nội dung CSS: thẻ link bê sang cửa sổ mới không phải lúc nào cũng tải
      const css = d.createElement("style"); css.textContent = [...document.styleSheets].map(s => { try { return [...s.cssRules].map(r => r.cssText).join("\n"); } catch { return ""; } }).join("\n"); d.head.appendChild(css);
      for (const a of document.documentElement.attributes) d.documentElement.setAttribute(a.name, a.value);
      d.title = "Bàn live"; d.body.className = "noi-b";
      x.addEventListener("pagehide", () => { r.current = null; setW(null); }); r.current = x; setW(x);
    } catch (e) { if (e.name !== "NotAllowedError") toast(e.message, { err: true }); }
  }, []);
  useEffect(() => () => r.current && r.current.close(), []);
  const dong = useCallback(() => { r.current && r.current.close(); }, []);
  return { w, mo, dong };
}

export default function Noi({ w, s, live, now, prog, thumb, mute, bao, trenManChieu, toi, mic, nhacNen, doiNen, tiengMan: [tm, tmTen, doiTm, tmCanh], nghe, cheGap, step, hay, moi, lich, nguon, chonNguon, doiIp, ghi }) {
  const B = s.show.beats, i = s.show.i, k = B[i + 1], che = prog === "Nghỉ" && mute, cm = s.chat.items.filter(x => !x.me).slice(-3), gan = now - ((s.show.moi || {}).ngay || 0) < 14, ganL = now - ((s.show.lich || {}).ngay || 0) < 14;
  const nut = (chu, y, phim, f, o = {}) => <button type="button" className={o.cls || ""} disabled={o.tat} onClick={f}><span><b>{chu}</b><small>{y}</small></span>{phim && <kbd>{phim}</kbd>}</button>;
  return createPortal(<div className={"pg-live noi" + (live ? " onair" : "")}>
    <header><b className={"tally" + (ghi.on && !live ? " tghi" : "")}>{live ? "ĐANG PHÁT" : ghi.on ? "ĐANG GHI" : "XEM THỬ"}</b><span className="clock">{live ? hms(now - s.since) : ghi.on ? ghi.gio : "Chưa ai xem được"}</span>{live && s.chat.viewers != null && <span className="mo">{s.chat.viewers} người xem</span>}</header>
    <div className="scr"><Monitor on={s.ready} /></div>
    {trenManChieu && <p className="nhac-m">Khách đang thấy cửa sổ này. Kéo nó sang màn hình khác.</p>}
    {bao && <p className={"nhac-m " + bao[0]}><span>{bao[1]}</span>{bao[2] && <button type="button" onClick={bao[2][1]}>{bao[2][0]}</button>}</p>}
    <h3>Khách thấy gì <small>bấm là đổi ngay</small></h3>
    <div className="ncanh">{SCENES.map((x, j) => <button key={x.name} type="button" className={x.name === prog ? "dang" : ""} aria-pressed={x.name === prog} onClick={() => toi(x.name)}>
      <span className="im">{x.card ? <iframe src={"/api/live_card?nho=1&c=" + x.card} title="" tabIndex="-1" /> : thumb[x.name] ? <img src={thumb[x.name]} alt="" /> : null}</span><b>{x.name}<kbd>{j + 1}</kbd></b><small>{x.hint}</small></button>)}</div>
    {nguon.length > 1 && <div className="nng"><small>Đang chiếu</small><div className="seg" role="group" aria-label="Đang chiếu">{nguon.map(([id, ten, on]) => <button key={id} type="button" aria-pressed={on} disabled={doiIp} onClick={() => !on && chonNguon(id)}>{ten}</button>)}</div></div>}
    <div className="nnut">
      {nut(mute ? "Micro đang tắt" : "Micro đang bật", mute ? "Bấm để khách nghe bạn nói" : "Bấm để tắt tiếng", "7", mic, { cls: mute ? "do" : "" })}
      {nut("Che hình, tắt tiếng", "Khi có việc riêng đột xuất", "0", cheGap, { cls: "vien", tat: che })}
      {nut(k ? "Tiếp: " + k.t : "Hết chương trình", i < 0 ? "Bắt đầu phần đầu tiên" : `Đang nói phần ${i + 1}/${B.length}`, "8", () => step(i + 1), { tat: !k, cls: "rong" })}
      {!live && nut(ghi.on ? "Dừng ghi" : "Ghi vào máy", ghi.on ? "Lưu file ra thư mục thành phẩm" : "Không live, chỉ lưu file", "", ghi.bam, { cls: ghi.on ? "do" : "" })}
      {nut("Lưu đoạn hay", live || ghi.on ? "Ghi mốc để cắt clip sau" : "Dùng được khi đang phát hoặc ghi", "9", hay, { tat: !live && !ghi.on })}
      {nut(nghe.pha === "thu" ? `Đang thu ${nghe.con}` : nghe.pha ? `Đang phát lại ${nghe.con}` : "Nghe lại 5 giây", "Đúng tiếng khách nghe", "", nghe.thu, { tat: !!nghe.pha })}
      {nut(gan ? "Đang mời…" : "Hiện lời mời", "Hiện mã QR 14 giây", "", moi, { tat: gan })}
      {nut(ganL ? "Đang hiện lịch…" : "Lịch live", "Hiện lịch thứ Năm 14 giây", "", lich, { tat: ganL })}
      {nhacNen !== null && nut(nhacNen ? "Nhạc nền đang bật" : "Nhạc nền đang tắt", nhacNen ? "Bấm để tắt khi bạn nói" : "Bấm để có nhạc khi bạn nói", "", doiNen)}
      {nut(`Tiếng ${tmTen} ${tm ? "bật" : "tắt"}`, !tm ? "Bấm để khách nghe video" : tmCanh ? "Khách đang nghe" : "Có khi sang cảnh màn hình", "", doiTm, { cls: tm ? "bat" : "" })}</div>
    <KqNghe n={nghe} />
    {cm.length > 0 && <div className="ncm">{cm.map(x => <p key={x.id}><b>{x.n}</b> {x.t}</p>)}</div>}
    <p className="mo chan">Đang ở ứng dụng khác: giữ <kbd>Ctrl</kbd> rồi bấm số ghi trên nút.</p>
  </div>, w.document.body);
}
