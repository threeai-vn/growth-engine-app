// Việc dựng của bản video trong phiên chat: dùng ở lúc gửi (Rec.jsx) và ở bảng cắt (Cut.jsx). Nghĩa từng mục: tools/chatcut.py
import { useState } from "react";
import { api } from "../../lib/api.js";

export const MUSIC = [["", "Không nhạc"], ["piano", "Piano trầm"], ["piano-sang", "Piano sáng"], ["lofi", "Lofi"]];
export const ASK = [["lap", "Lọc câu nói lặp"], ["chu", "Soát phụ đề, đặt tiêu đề"], ["the", "Thẻ / cảnh minh hoạ"], ["bia", "Viết caption, làm 3 ảnh bìa"]];
export const STYLE = { phim: { style: "phim", cap: true, music: "piano", grade: true, end: false }, r1p: { style: "r1p", cap: true, music: "lofi", grade: true, end: true }, khoi: { style: "khoi", cap: true, music: "lofi", grade: true, end: true } };

export function Look({ v, set }) {
  const ck = (k, l) => <label><input type="checkbox" checked={!!v[k]} onChange={e => set({ [k]: e.target.checked })} />{l}</label>;
  return <div className="lookf">
    <div className="seg" role="group" aria-label="Kiểu dựng">{[["phim", "Kể chuyện"], ["khoi", "Bài dạy"], ["r1p", "Reel 1 phút"]].map(([k, l]) => <button key={k} type="button" aria-pressed={v.style === k} onClick={() => set(STYLE[k])}>{l}</button>)}</div>
    {v.style === "r1p" && <p className="hint">Mặt bạn ở câu mở, sau đó giải nghĩa toàn màn hình.</p>}
    {ck("cap", "Phụ đề chạy chữ")}{ck("grade", "Chỉnh màu nhẹ")}{ck("end", "Màn kết có lời mời")}
    <label>Nhạc nền <select value={v.music || ""} onChange={e => set({ music: e.target.value })}>{MUSIC.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
  </div>;
}
export function Todo({ v, set }) {
  return <div className="lookf">{ASK.map(([k, l]) => <label key={k}><input type="checkbox" checked={v.includes(k)} onChange={e => set(e.target.checked ? [...v, k] : v.filter(x => x !== k))} />{l}</label>)}</div>;
}

// Ô đề bài: anh gõ concept + đầu ra, Pydantic AI (tools/cutbrief.py) đọc kèm lời quay rồi điền sẵn các mục bên dưới. Đọc lỗi thì chữ anh gõ vẫn đi kèm cho Claude.
export function useBrief(cid, takes, fill) {
  const [text, setText] = useState(""), [r, setR] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const read = async () => { if (!text.trim() || busy) return; setBusy(true); setErr(""); const b = await api("/api/cut_brief", { cid, text, takes: takes() }); setBusy(false); if (b.error) return setErr(b.error); setR(b); fill(b); };
  const ok = r && r.text === text.trim();
  return { text, setText, r: ok ? r : null, busy, err, read, brief: ok ? r : text.trim() ? { text: text.trim() } : null, reset: () => { setText(""); setR(null); setErr(""); } };
}
export function Brief({ B }) {
  const r = B.r;
  return <div className="brief">
    <label htmlFor="cutbrief">Bạn muốn dựng thành video gì?</label>
    <textarea id="cutbrief" rows={3} maxLength={4000} value={B.text} placeholder="Ví dụ: reel dọc 60 giây kể chuyện nghỉ việc, giọng thật, mở bằng câu đắt nhất, để đăng kênh cá nhân" onChange={e => B.setText(e.target.value)}
      onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); B.read(); } }} />
    {!r && B.text.trim() && <button type="button" className="rd" disabled={B.busy} onClick={B.read}>{B.busy ? "Đang đọc đề bài và lời quay…" : "Đọc đề bài, chọn sẵn việc"}</button>}
    {B.err && <p className="er" role="alert">{B.err}. Bạn vẫn gửi được, Claude sẽ đọc thẳng chữ bạn gõ.</p>}
    {r && <dl>
      <dt>Concept</dt><dd>{r.concept}</dd><dt>Người xem</dt><dd>{r.nguoi_xem}</dd>
      <dt>Đầu ra</dt><dd>{{ doc: "Dọc 9:16", ngang: "Ngang 16:9", "ca-hai": "Cả ngang và dọc" }[r.khung]}{r.dai_giay ? ` · khoảng ${r.dai_giay} giây` : ""}</dd>
      {r.mo_bang && <><dt>Mở bằng</dt><dd>“{r.mo_bang}”</dd></>}
      {r.giu.length > 0 && <><dt>Giữ</dt><dd>{r.giu.join(" · ")}</dd></>}{r.bo.length > 0 && <><dt>Bỏ</dt><dd>{r.bo.join(" · ")}</dd></>}
      {r.tieu_de && <><dt>Tiêu đề</dt><dd>{r.tieu_de}</dd></>}
      {r.chua_co.length > 0 && <><dt className="wn">Chưa có</dt><dd className="wn">{r.chua_co.join(" · ")}</dd></>}</dl>}
  </div>;
}
