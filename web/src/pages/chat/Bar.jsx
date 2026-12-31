// Thanh làm việc của phiên chat (16/12/2026): 6 chỗ chuyển nhanh, luôn hiện. Ngăn phải đóng thì nằm ở đầu phiên, mở thì nằm trên đầu ngăn.
const P = {
  cam: "M3.5 7.5h11v9h-11zM14.500 10.500l6-3v9l-6-3",
  vid: "M4 5h16v14H4zM8 5v14M16 5v14M4 9.700h4M4 14.300h4M16 9.700h4M16 14.300h4",
  play: "M5 4.500h14v15H5zM10 8.800v6.400l5-3.200z",
  out: "M12 4v10.500M7.500 10.500 12 15l4.500-4.500M4.500 19.500h15",
  bia: "M6 3.500h12v17H6zM12 12.200a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600ZM8 17.500c.5-2.300 2-3.300 4-3.300s3.500 1 4 3.300",
  bai: "M4 4h7v7H4zM13.500 4H20v7h-6.500zM4 13.500h7V20H4zM13.500 13.500H20V20h-6.500z",
  cut: "M6.500 9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM6.500 20a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5ZM8.500 8 20 18M8.500 16 20 6",
  mic: "M12 3.500a2.700 2.700 0 0 0-2.700 2.700v5.600a2.700 2.700 0 0 0 5.400 0V6.200A2.700 2.700 0 0 0 12 3.500ZM5.800 11.500a6.200 6.200 0 0 0 12.400 0M12 17.700v3",
  vo: "M4 10v4M8 6.500v11M12 3.500v17M16 7.500v9M20 10v4",
  thu: "M4.500 14.500v-2a7.500 7.500 0 0 1 15 0v2M4.500 14h3v6h-3zM16.500 14h3v6h-3z",
  down: "M12 5v13.500M6.500 13 12 18.500 17.500 13",
  ten: "M4.500 19.500l1-4.500L16 4.500l3.500 3.500L9 18.500zM13.500 7l3.500 3.500",
  ghim: "M12 21v-6M8 3.500h8l-1 6 3 4.500H6l3-4.500z",
  lenh: "M3.500 5h17v14h-17zM7 9.500l3 2.500-3 2.500M12.500 15H17",
  kho: "M3.500 5h17v4h-17zM5 9v10h14V9M10 13h4",
  dir: "M3.500 6.500h6l2 2.500h9v10h-17z", x: "M6 6l12 12M18 6 6 18", bin: "M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10.200 10.500v5.500M13.800 10.500v5.500",
};
export const Ic = ({ k }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={P[k]} /></svg>;
export const tabOf = p => !p ? "" : p.thu ? "thu" : p.vo ? "vo" : p.bai ? "bai" : p.out ? "out" : p.bia ? "bia" : p.play ? "play" : p.cam ? "cam" : "vid";
export const TABS = [["cam", "Quay", { cam: true }], ["vid", "Video đã quay", { cam: false }], ["play", "Bản dựng", { play: true }], ["bia", "Ảnh bìa", { bia: true }], ["out", "Đã xuất", { out: true }], ["bai", "Bài đăng", { bai: true }], ["vo", "Thu tiếng", { vo: true }], ["thu", "Nghe thử giọng", { thu: true }]];
const NHOM = [[0, 6, 7], [1, 2, 3, 4], [5]];   // thu → dựng → đăng. Phím tắt các tab cũ giữ nguyên
// 21/12/2026: thanh nằm cố định trên đầu trang (top), mở hay đóng ngăn thì nút vẫn đứng yên chỗ cũ. Nút đóng ngăn đặt bên trái để không đẩy các nút. Màn nhỏ (≤ 1000px) ngăn che cả trang nên ngăn có thanh riêng.
export default function Bar({ pane, setPane, cut, has, lock, outs, kit, onStudio, top }) {
  const now = tabOf(pane), R = (outs && outs.render) || {}, n = ((outs && outs.list) || []).length, run = R.st === "run";
  // Nút X chỉ còn ở màn nhỏ, nơi ngăn che cả trang. Máy tính: bấm lại nút đang sáng là đóng.
  const phu = pane && <>{cut && <button type="button" className="ico" aria-label="Cắt chi tiết trong Remotion" data-tip="Cắt chi tiết trong Remotion" disabled={lock} onClick={onStudio}><Ic k="cut" /></button>}
    {!top && <button type="button" className="ico" aria-label="Đóng ngăn" data-tip="Đóng ngăn" disabled={lock} onClick={() => setPane(null)}><Ic k="x" /></button>}</>;
  return <nav className={"wb" + (top ? " top" : pane ? " op" : "")} aria-label="Thanh làm việc">
    {top && pane && cut && <>{phu}<i className="vr" /></>}
    {NHOM.map((g, j) => <div key={j} className="wg">{g.map(i => { const [k, l, v] = TABS[i], need = k === "bia" || k === "bai" || k === "vo" || k === "thu", no = need ? !has : i > 1 && !cut; return <button key={k} type="button" aria-label={l} aria-pressed={now === k} className={no ? "chua" : ""} disabled={lock && now !== k} data-tip={(now === k ? "Bấm lần nữa để đóng (Esc)" : l + ` (⌥${i + 1})`)} onClick={() => { if (!lock) setPane(now === k ? null : v); }}>
      <Ic k={k} /><span>{NGAN[k] || l}</span>{k === "out" && (run ? <em className="run">{R.pct || 0}%</em> : n > 0 && <em>{n}</em>)}{k === "bai" && kit && kit.n > 0 && <em className={kit.cho ? "run" : ""}>{kit.cho || kit.n}</em>}</button>; })}</div>)}
    {!top && pane && <><i className="sp" />{phu}</>}
  </nav>;
}
const NGAN = { vid: "Đã quay", thu: "Nghe thử" };   // chữ ngắn cho vừa thanh, tên đủ nằm ở chú thích khi rê chuột
