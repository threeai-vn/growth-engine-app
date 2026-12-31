// Backlog kịch bản (07/12/2026): chấm mọi kịch bản theo 3 mục tiêu (Ra khách · Thương hiệu · Lan toả), tập trung từng bài một.
// Dữ liệu: bảng markdown talking-head/backlog.md (Claude sửa được như mọi file). Thứ tự: 1 = đang tập trung, 0 = làm ngay, ✓ = xong, - = ngoài hàng chờ.
import { useMemo, useState } from "react";
import { pageUrl } from "../../lib/terms.js";
import Go from "../../shell/Go.jsx";

export const BACKLOG = "talking-head/backlog.md";
export const SC = [["khach", "Ra khách", "Dẫn người xem về lời mời của dự án"], ["brand", "Thương hiệu", "Người xem nhớ và tin kênh"], ["edu", "Lan toả", "Hữu ích cho số đông, dễ chia sẻ"]];
const COLS = ["thu", "t", "loai", "tt", "khach", "brand", "edu", "loi", "thieu", "vi", "f"];
const HEAD = "| Thứ tự | Bài | Loại | Trạng thái | Ra khách | Thương hiệu | Lan toả | Lợi nhất cho | Còn thiếu gì để quay | Vì sao | File |";

export function parseBacklog(text) {
  const L = (text || "").split("\n"), rows = [];
  let head = -1;
  L.forEach((s, n) => {
    if (!s.trim().startsWith("|")) return;
    const c = s.trim().replace(/^\||\|$/g, "").split("|").map(x => x.trim());
    if (head < 0) { head = n; return; }
    if (c.every(x => /^:?-{3,}:?$/.test(x))) return;
    const r = {}; COLS.forEach((k, i) => { r[k] = c[i] ?? ""; });
    ["khach", "brand", "edu"].forEach(k => { r[k] = Math.max(0, Math.min(5, parseInt(r[k], 10) || 0)); });
    rows.push(r);
  });
  return { rows, head, lines: L };
}
export function serialize(B, rows) {
  const L = B.lines.filter(s => !s.trim().startsWith("|"));
  const at = Math.min(B.head < 0 ? L.length : B.head, L.length);
  const tb = [B.lines[B.head] || HEAD, "|" + "---|".repeat(COLS.length), ...rows.map(r => "| " + COLS.map(k => String(r[k] ?? "").replace(/\|/g, "/")).join(" | ") + " |")];
  return [...L.slice(0, at), ...tb, ...L.slice(at)].join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s*$/, "\n");
}
export const sum = r => r.khach + r.brand + r.edu;
const isN = r => /^\d+$/.test(r.thu);
const num = r => isN(r) ? +r.thu : r.thu === "✓" ? 2000 : 1000;
// Đưa 1 bài lên tập trung: bài đó = 1, các bài đang có số ≥ 1 lùi xuống. "0", "✓", "-" giữ nguyên.
export function pinRows(rows, r) {
  const q = rows.filter(x => x !== r && isN(x) && +x.thu >= 1).sort((a, b) => +a.thu - +b.thu), m = new Map(q.map((x, i) => [x, String(i + 2)]));
  return rows.map(x => x === r ? { ...x, thu: "1" } : m.has(x) ? { ...x, thu: m.get(x) } : x);
}
// Xong 1 bài: bài đó = ✓, các bài sau nó lên một bậc (bài số 2 thành bài đang tập trung).
export function doneRows(rows, r) {
  const k = isN(r) ? +r.thu : -1;
  return rows.map(x => x === r ? { ...x, thu: "✓" } : k >= 1 && isN(x) && +x.thu > k ? { ...x, thu: String(+x.thu - 1) } : x);
}
export const sortRows = (rows, by) => [...rows].sort((a, b) => by === "sum" ? (num(a) >= 1000) - (num(b) >= 1000) || sum(b) - sum(a) || num(a) - num(b) : num(a) - num(b) || sum(b) - sum(a));

export function Dots({ v, label, on }) {
  return <span className="dots" role="radiogroup" aria-label={label}>{[1, 2, 3, 4, 5].map(x =>
    <button type="button" key={x} role="radio" aria-checked={v === x} aria-label={`${label} ${x}`} title={`${label} ${x}`} className={x <= v ? "f" : ""} onClick={e => { e.stopPropagation(); on(x); }} />)}</span>;
}

export default function Backlog({ pid, text, flow, fills, onSave, onOpen, onRec }) {
  const B = useMemo(() => parseBacklog(text), [text]);
  const [by, setBy] = useState("thu");
  const rows = useMemo(() => sortRows(B.rows, by), [B, by]);
  const focus = B.rows.find(r => r.thu === "1") || B.rows.find(r => r.thu === "0");
  const save = rs => onSave(serialize(B, rs));
  const set = (r, patch) => save(B.rows.map(x => x === r ? { ...x, ...patch } : x));
  const isEdu = r => r.f.startsWith("educate:");
  const open = r => isEdu(r) ? null : onOpen(r.f);
  const live = r => flow[r.f]?.l || r.tt;
  const need = r => fills[r.f];
  const title = r => isEdu(r) ? <Go to={pageUrl("educate", pid, "i=" + r.f.slice(8))}>{r.t}</Go> : <button type="button" className="lk" onClick={() => open(r)}>{r.t}</button>;

  if (!B.rows.length) return <p className="mute">Chưa có dòng nào trong {BACKLOG}.</p>;
  const counts = { now: B.rows.filter(r => isN(r)).length, done: B.rows.filter(r => r.thu === "✓").length };
  return <div className="bl">
    {focus && <section className="bl-focus">
      <div className="bl-fh"><span className="k">{focus.thu === "0" ? "Làm ngay" : "Đang tập trung"}</span><span className="sp" />
        {SC.map(([k, l]) => <span key={k} className="tag">{l} <b>{focus[k]}</b></span>)}<span className="tag sum">Tổng <b>{sum(focus)}</b></span></div>
      <h2>{title(focus)}</h2>
      <p className="sub">{focus.loai} · {live(focus)}{need(focus) ? ` · còn ${need(focus)} chỗ cần điền` : ""}</p>
      {focus.thieu && <p><span className="lb">Còn thiếu để quay</span>{focus.thieu}</p>}
      {focus.vi && <p className="mute">{focus.vi}</p>}
      <div className="bl-act">
        {!isEdu(focus) && <button type="button" className="pri sm" onClick={() => onRec(focus.f)}>▶ Chế độ quay</button>}
        {!isEdu(focus) ? <button type="button" className="ghost sm" onClick={() => open(focus)}>Mở kịch bản</button> : <Go className="ghost sm lkb" to={pageUrl("educate", pid, "i=" + focus.f.slice(8))}>Mở bài giảng</Go>}
        <span className="sp" />
        <button type="button" className="ghost sm" onClick={() => save(doneRows(B.rows, focus))} title="Đánh dấu xong, bài kế tiếp lên tập trung">✓ Xong, sang bài kế</button>
      </div>
    </section>}

    <div className="bl-bar">
      <b>{B.rows.length} bài</b><span className="mute">· {counts.now} trong hàng chờ · {counts.done} xong</span><span className="sp" />
      <span className="mute">Xếp theo</span>
      <div className="seg">{[["thu", "Thứ tự"], ["sum", "Tổng điểm"]].map(([k, l]) => <button type="button" key={k} className={by === k ? "on" : ""} aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}</div>
    </div>
    <div className="bl-scroll">
      <table className="bl-tb">
        <thead><tr><th className="n">#</th><th>Bài</th>{SC.map(([k, l, d]) => <th key={k} className="sc" title={d}>{l}</th>)}<th className="n">Tổng</th><th>Còn thiếu gì để quay</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.f + i} className={r.thu === "1" ? "on" : r.thu === "✓" ? "done" : r.thu === "-" ? "off" : ""} onDoubleClick={() => open(r)}>
          <td className="n">{r.thu === "0" ? <span className="now">ngay</span> : r.thu === "✓" ? <span className="ok">✓</span> : r.thu === "-" ? "–" : r.thu}</td>
          <td className="t">{title(r)}<small>{r.loai} · {live(r)}{need(r) ? <span className="need"> · {need(r)} chỗ cần điền</span> : null}</small>{r.loi && <small className="loi">Lợi nhất: {r.loi}</small>}</td>
          {SC.map(([k, l]) => <td key={k} className="sc"><Dots v={r[k]} label={l} on={v => set(r, { [k]: v })} /></td>)}
          <td className="n s">{sum(r)}</td>
          <td className="th">{r.thieu}</td>
          <td className="act">{isN(r) && r.thu !== "1" && <button type="button" className="ghost xs" onClick={() => save(pinRows(B.rows, r))}>Tập trung</button>}
            {(r.thu === "✓" || r.thu === "-") && <button type="button" className="ghost xs" onClick={() => save(B.rows.map(x => x === r ? { ...x, thu: String(Math.max(0, ...B.rows.filter(isN).map(y => +y.thu)) + 1) } : x))}>Đưa vào hàng chờ</button>}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="mute bl-foot">Chấm 1–5 theo lợi cho từng mục tiêu: <b>Ra khách</b> dẫn về lời mời · <b>Thương hiệu</b> nhớ và tin kênh · <b>Lan toả</b> hữu ích cho số đông. Bấm đúp một dòng để mở kịch bản. Dữ liệu nằm ở {BACKLOG}.</p>
  </div>;
}
