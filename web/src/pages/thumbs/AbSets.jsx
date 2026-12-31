// Các bộ A/B đã lưu của 1 bìa (25/11/2026): mỗi bộ = 2–3 ảnh 4K + tiêu đề, mở thư mục để kéo lên YouTube, ghi kết quả khi test xong.
import { useEffect, useState } from "react";
import { toast } from "../../lib/toast.js";

const copy = (t, n) => navigator.clipboard.writeText(t).then(() => toast("Đã chép " + n), () => toast("Trình duyệt không cho chép", { err: true }));
const when = t => new Date(t * 1000).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

function Pct({ v, set }) {
  const [x, setX] = useState(v ?? ""); useEffect(() => setX(v ?? ""), [v]);
  const save = () => { const n = parseFloat(String(x).replace(",", ".")), y = isFinite(n) ? n : null; if (y !== (v ?? null)) set(y); };
  return <label className="ab-pc"><input inputMode="decimal" value={x} placeholder="–" aria-label="Phần trăm thời lượng xem" onChange={e => setX(e.target.value)} onBlur={save} onKeyDown={e => e.key === "Enter" && e.currentTarget.blur()} />%</label>;
}

export default function AbSets({ sets, base, busy, act, mode }) {
  return <div className="ab">
    <details className="ab-how"><summary>Cách đưa lên YouTube</summary>
      <ol><li>Bấm <b>Mở thư mục</b>, vào YouTube Studio trên máy tính → video → phần Hình thu nhỏ → <b>A/B Testing</b>.</li>
        <li>Chọn đúng kiểu ghi trên bộ, kéo A, B, C lên <b>theo thứ tự</b>: nếu không có bản thắng, YouTube dùng bản tải lên đầu tiên (A).</li>
        <li>Đang test thì đừng đổi tiêu đề hay bìa (test sẽ dừng). YouTube chọn theo thời lượng xem, tối đa 2 tuần. Video riêng tư, Short, video cho trẻ em không test được.</li></ol></details>
    {!sets.length && <div className="xs-empty sm">Chưa có bộ nào. Xếp 3 bản vào ô A, B, C trên dải rồi bấm <b>Lưu bộ A/B</b> (⌘S).</div>}
    {sets.map(s => { const run = s.st === "dang" && busy.includes("ab"), bad = s.st === "loi" || (s.st === "dang" && !run), ok = s.st === "xong", m = mode(s.v.map(v => v.c));
      return <section key={s.id} className="ab-s">
        <div className="ab-h"><b>Bộ {s.n}</b><span className="meta">{when(s.t)} · test {m.name}</span>
          {run && <span className="xb run"><i className="spin" />đang chụp</span>}{bad && <span className="xb no" title={s.err || ""}>chụp lỗi</span>}
          <span className="sp" />
          {bad && <button type="button" className="btn sm p" onClick={() => act("lai", s.id)}>Chụp lại</button>}
          {ok && <><button type="button" className="btn sm p" onClick={() => act("mo", s.id)}>Mở thư mục</button>
            <button type="button" className="btn sm" onClick={() => copy(s.v.map(v => v.title).join("\n"), s.v.length + " tiêu đề")}>Chép tiêu đề</button></>}
          <button type="button" className="btn sm" title="Xoá bộ này, cả ảnh trong thư mục thành phẩm" aria-label={"Xoá bộ " + s.n} onClick={() => act("xoa", s.id)}>×</button></div>
        <div className="ab-g">{s.v.map(v => <div key={v.k} className={"ab-v" + (s.win === v.k ? " win" : "")}>
          <a className="im" href={ok ? `${base}ab/${s.id}/${v.k}.png` : undefined} target="_blank" rel="noopener" title="Mở ảnh 4K">{ok && <img loading="lazy" src={`${base}ab/${s.id}/${v.k}.jpg`} alt={"Bản " + v.k} />}<b className="xs-lt">{v.k}</b></a>
          <button type="button" className="ab-t" title="Bấm để chép tiêu đề" onClick={() => copy(v.title, "tiêu đề " + v.k)}>{v.title || "(chưa có tiêu đề)"}</button>
          <div className="ab-b">{ok && (v.bad && v.bad.length ? <span className="xb no" title={v.bad.join("\n")}>{v.bad.length} lỗi kiểm</span> : v.bad ? <span className="xb ok">✓ qua kiểm</span> : null)}<span className="sp" />
            <button type="button" className="lnk" title="Chép thành một bản nháp mới để sửa" onClick={() => act("sua", s.id, { k: v.k })}>Sửa tiếp</button>
            {ok && <button type="button" className="lnk" title="Dùng ảnh này làm bìa chính (cover.png)" onClick={() => act("bia", s.id, { k: v.k })}>Làm bìa</button>}</div>
        </div>)}</div>
        {ok && <div className="ab-r"><span className="meta">Kết quả YouTube</span>
          {[...s.v.map(v => [v.k, v.k + " thắng"]), ["nhau", "Như nhau"], ["chua", "Chưa rõ"]].map(([k, n]) => <button key={k} type="button" aria-pressed={s.win === k} className={"xs-bg" + (s.win === k ? " on" : "")} onClick={() => act("ket", s.id, { win: s.win === k ? null : k, pct: s.pct || {} })}>{n}</button>)}
          <span className="sp" />{s.v.map(v => <span key={v.k} className="ab-p">{v.k}<Pct v={s.pct && s.pct[v.k]} set={x => act("ket", s.id, { win: s.win || null, pct: { ...(s.pct || {}), [v.k]: x } })} /></span>)}</div>}
      </section>; })}
  </div>;
}
