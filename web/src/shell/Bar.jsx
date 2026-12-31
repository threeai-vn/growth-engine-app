// Thanh công cụ 1 dòng dùng chung cho Video ngắn, Video dài, Bài đăng (25/12/2026), theo kiểu trang Duyệt bài đăng:
// bên trái chọn chặng, bên phải tìm · lọc · việc của trang. Thứ ít đổi (kênh, sắp xếp, kiểu xem) nằm trong Lọc, đang lọc gì thì hiện chip bấm để bỏ.
import { useEffect, useRef, useState } from "react";
import Icon from "./icons.jsx";
import "./bar.css";

export function Bar({ children, chips = [], strip }) {
  const on = chips.filter(Boolean);
  return <header className="gb">
    <div className="gb-t">{children}</div>
    {(on.length > 0 || strip) && <div className="gb-s">
      {on.map(c => <button key={c.label} type="button" className="gb-chip" title="Bỏ lọc này" onClick={c.clear}>{c.label}<span aria-hidden="true">×</span></button>)}
      {strip}</div>}
  </header>;
}

// items: [[mã, chữ, số, cần làm?]]
export function Seg({ label, items, value, onChange }) {
  const box = useRef(null);
  useEffect(() => { const b = box.current && box.current.querySelector("[aria-pressed=true]"); if (b) box.current.scrollLeft = b.offsetLeft - 40; }, [value]);
  return <div className="gb-seg" role="group" aria-label={label} ref={box}>
    {items.map(([k, l, n, todo]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{l}{n != null && <i className={todo && n ? "todo" : ""}>{n}</i>}</button>)}
  </div>;
}

export function Find({ value, onChange, placeholder }) {
  return <label className="gb-q"><Icon k="search" /><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} /></label>;
}

export function Loc({ children, on, onReset }) {
  const [open, setOpen] = useState(false), btn = useRef(null);
  useEffect(() => {
    if (!open) return;
    const k = e => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); btn.current && btn.current.focus(); } };
    document.addEventListener("keydown", k, true); return () => document.removeEventListener("keydown", k, true);
  }, [open]);
  return <div className="gb-loc">
    <button ref={btn} type="button" className="gb-b" aria-expanded={open} onClick={() => setOpen(o => !o)}>Lọc<Icon k="chev" /></button>
    {open && <><div className="gb-x" onClick={() => setOpen(false)} />
      <div className="gb-p">{children}{on && <button type="button" className="gb-re" onClick={onReset}>Bỏ hết lọc</button>}</div></>}
  </div>;
}
// options: [[mã, chữ]]
export function Sel({ label, value, options, onChange }) {
  return <label className="gb-r"><span>{label}</span><select value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
}
export function Tick({ label, on, onChange }) {
  return <label className="gb-k"><input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} />{label}</label>;
}
export function Btn({ main, k, children, ...p }) {
  return <button type="button" className={"gb-b" + (main ? " main" : "")} {...p}>{k && <Icon k={k} />}{children}</button>;
}

// Tên kênh cho dễ đọc: Facebook nhiều Trang chỉ có mã số, máy quét không lấy được tên ("| Facebook")
export const chanName = c => {
  const n = String(c.name || "").replace(/\s*\|\s*Facebook\s*$/, "").trim() || String(c.post_title || "").replace(/\s*\|\s*Facebook\s*$/, "").trim();
  if (n && !/^@?\d{8,}$/.test(n)) return n;
  return /^\d{8,}$/.test(c.handle || "") ? "Trang Facebook …" + c.handle.slice(-5) : "@" + (c.handle || "");
};
