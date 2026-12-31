// Nút chọn có icon của khung chat (21/12/2026), thay <select> của trình duyệt vì ô đó không hiện được logo và luôn rộng bằng dòng dài nhất.
// groups: [{ label?, items: [{ v, name, icon?, note?, off? }] }]
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./icons.jsx";
import "./pick.css";

export default function Pick({ label, title, value, groups, onChange }) {
  const [at, setAt] = useState(null), btn = useRef(null), box = useRef(null);
  const all = groups.flatMap(g => g.items), cur = all.find(x => x.v === value) || all[0] || { name: "…" };
  const close = back => { setAt(null); if (back && btn.current) btn.current.focus(); };
  const show = () => {
    const r = btn.current.getBoundingClientRect(), up = r.top > innerHeight - r.bottom;   // mở về phía còn nhiều chỗ hơn
    setAt({ left: r.left, maxHeight: (up ? r.top : innerHeight - r.bottom) - 14, ...(up ? { bottom: innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  };
  useLayoutEffect(() => {
    if (!at) return;
    const b = box.current, over = b.getBoundingClientRect().right - innerWidth + 8;
    if (over > 0) b.style.left = Math.max(8, at.left - over) + "px";
    const f = b.querySelector("[aria-checked=true]:not(:disabled)") || b.querySelector("button:not(:disabled)"); if (f) f.focus();
  }, [at]);
  useEffect(() => {
    if (!at) return;
    const k = e => {
      if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); close(true); }
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return;
      e.preventDefault(); const L = [...box.current.querySelectorAll("button:not(:disabled)")]; L[(L.indexOf(document.activeElement) + d + L.length) % L.length].focus();
    };
    const rs = () => close();
    document.addEventListener("keydown", k, true); addEventListener("resize", rs);
    return () => { document.removeEventListener("keydown", k, true); removeEventListener("resize", rs); };
  }, [at]);
  return <>
    <button ref={btn} type="button" className="pick" aria-haspopup="menu" aria-expanded={!!at} aria-label={label + ": " + cur.name} title={title || label} onClick={() => at ? close() : show()}>
      {cur.icon}<span>{cur.name}</span><Icon k="chev" /></button>
    {at && createPortal(<><div className="pick-x" onClick={() => close(true)} />
      <div ref={box} className="pick-m" role="menu" aria-label={label} style={at}>
        {groups.map((g, i) => <div key={i} role="group" aria-label={g.label}>
          {g.items.map(x => <button key={x.v} type="button" role="menuitemradio" aria-checked={x.v === cur.v} disabled={x.off} onClick={() => { close(true); if (x.v !== value) onChange(x.v); }}>
            {x.icon}<span>{x.name}</span>{x.note && <small>{x.note}</small>}{x.v === cur.v && <svg className="ok" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.500 4.500 4.500L19 7.500" /></svg>}</button>)}
        </div>)}
      </div></>, document.body)}
  </>;
}
