// Hộp hỏi lại riêng của trang Video ngắn (rrAsk cũ): askV({title, html, note, yes: "Xoá sạch", keys: ["d"], danger: true}) → Promise<bool>.
// Enter hoặc phím trong keys = đồng ý · Esc / bấm ra ngoài = huỷ. Bắt phím ở window (capture) để không lọt xuống khung điện thoại.
// Vẽ bên trong .pg-videos để ăn CSS của trang (.delm). html là chuỗi do trang tự dựng (đã esc).
import { useEffect, useRef, useState } from "react";

let push = null;
export const askV = o => new Promise(res => { if (!push) return res(window.confirm(o.title)); push({ ...o, res }); });

export default function AskHost() {
  const [q, setQ] = useState(null);
  const yes = useRef(null);
  useEffect(() => { push = setQ; return () => { push = null; }; }, []);
  useEffect(() => {
    if (!q) return;
    const done = v => { setQ(null); q.res(v); };
    const kd = e => { e.stopImmediatePropagation(); e.preventDefault();
      if (e.key === "Escape") done(false); else if (e.key === "Enter" || (q.keys || []).includes(e.key.toLowerCase())) done(true); };
    addEventListener("keydown", kd, true);
    yes.current && yes.current.focus();
    q.done = done;
    return () => removeEventListener("keydown", kd, true);
  }, [q]);
  if (!q) return null;
  const done = v => { setQ(null); q.res(v); };
  return (
    <div className={"delm" + (q.danger ? "" : " ok")} onClick={e => { if (e.target === e.currentTarget) done(false); }}>
      <div className="bx" role="dialog" aria-modal="true">
        <h3>{q.title}</h3>
        {q.html && <div dangerouslySetInnerHTML={{ __html: q.html }} />}
        {q.note && <p className="meta">{q.note}</p>}
        <div className="r">
          <button className="btn ghost" onClick={() => done(false)}>{q.no || "Huỷ"} <kbd>Esc</kbd></button>
          <button ref={yes} className={"btn " + (q.danger ? "del" : "go")} onClick={() => done(true)}>{q.yes} {(q.keys || []).map(k => <kbd key={k}>{k.toUpperCase()}</kbd>)} <kbd>⏎</kbd></button>
        </div>
      </div>
    </div>
  );
}
