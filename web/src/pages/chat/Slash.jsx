// Gõ / ở đầu tin để chọn skill, chia nhóm Ý tưởng, Script, Hình, Edit… (29/12/2026). Dùng chung cho trang Chat và khung chat nhanh.
// Danh sách và nhóm nằm ở tools/chatskill.json, không sửa ở đây. Chưa gõ gì sau / thì xem từng nhóm (← → đổi nhóm), gõ chữ thì tìm trong mọi nhóm.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { api } from "../../lib/api.js";
import { pageUrl } from "../../lib/terms.js";
import Go from "../../shell/Go.jsx";

const bo = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");   // "chon de" vẫn ra "Chọn đề"
let SAN = [];

export function useSlash(text, type, ta) {
  const [list, setList] = useState(SAN), [i, setI] = useState(0), [off, setOff] = useState(null), [foc, setFoc] = useState(false), [ep, setEp] = useState(null), [nh, setNh] = useState(""), uid = useId();
  const co = text.startsWith("/"), mo = ep !== null && ep === text;   // mo: bấm nút / khi đã có chữ, hiện đủ danh sách, gõ thêm thì thôi
  useEffect(() => { let on = true; api("/api/chat_skills").then(d => { SAN = d.list || SAN; on && setList(SAN); }).catch(() => {}); return () => { on = false; }; }, [co || mo]);   // nạp sẵn lúc mở trang, gõ / là hiện liền
  const q = co && !text.includes("\n") ? bo(text.slice(1).replace("growth-engine:", "")).trim() : null;
  const cur = co ? list.find(x => new RegExp(`^/(growth-engine:)?${x.name}\\s`).test(text)) : null;   // đã chọn xong, đang gõ việc
  const G = [...new Set(list.map(x => x.nhom))], nhom = mo || q === "" ? (G.includes(nh) ? nh : G[0]) : null;
  const L = nhom ? list.filter(x => x.nhom === nhom) : q === null || cur ? [] : list.filter(x => { const k = bo(x.name + " " + x.name.replace(/-/g, " ") + " " + x.vi + " " + x.nhom); return q.split(/\s+/).every(w => k.includes(w)); });
  const show = foc && off !== text && L.length > 0, at = Math.min(i, L.length - 1);
  useEffect(() => setI(0), [q, mo, nhom]);
  const put = v => { type(v); setTimeout(() => { const t = ta.current; if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }); };
  const chon = x => { setEp(null); put(`/${x.name} ` + (cur ? text.replace(/^\S+\s*/, "") : mo ? text : "")); };   // đổi skill hay chọn sau khi gõ: chữ của anh còn nguyên
  return {
    show, L, at, G, nhom, setNh, setI, chon, uid, goi: foc && cur && !mo && !text.slice(1 + text.slice(1).indexOf(cur.name) + cur.name.length).trim() ? cur : null,
    blur: () => { setFoc(false); setEp(null); }, focus: () => setFoc(true),
    open: () => { setOff(null); if (mo) return setEp(null); if (!text.trim() || (co && !cur)) put(text.trim() || "/"); else { setEp(text); ta.current && ta.current.focus(); } },
    aria: { "aria-autocomplete": "list", "aria-controls": show ? uid : undefined, "aria-activedescendant": show ? uid + at : undefined },
    key: e => {
      if (!show || e.nativeEvent.isComposing) return false;
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      const n = nhom && { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (n) setNh(G[(G.indexOf(nhom) + n + G.length) % G.length]);
      else if (d) setI((at + d + L.length) % L.length);
      else if ((e.key === "Enter" && !e.shiftKey) || (e.key === "Tab" && !e.shiftKey)) chon(L[at]);
      else if (e.key === "Escape") { setOff(text); setEp(null); }
      else return false;
      e.preventDefault(); e.stopPropagation();
      return true;
    },
  };
}

export function SlashMenu({ s }) {
  const box = useRef(null), ls = useRef(null), [at, setAt] = useState({});
  useLayoutEffect(() => {   // mở về phía còn nhiều chỗ hơn; hàng nhóm luôn nằm sát ô gõ nên đổi nhóm không bị nhảy
    if (!s.show) return;
    const r = box.current.parentElement.getBoundingClientRect(), tren = r.top - 64, duoi = innerHeight - r.bottom - (innerWidth <= 1000 ? 84 : 16), down = tren < 300 && duoi > tren;
    setAt({ down, h: Math.min(400, Math.max(160, down ? duoi : tren)) });
  }, [s.show]);
  useLayoutEffect(() => { const b = s.show && ls.current.children[s.at]; if (b) b.scrollIntoView({ block: "nearest" }); }, [s.show, s.at, s.nhom]);
  if (s.goi && s.goi.hint) return <div className="sl-g"><b>{s.goi.vi}</b>{s.goi.hint}</div>;
  if (!s.show) return null;
  const giu = e => e.preventDefault();   // bấm trong menu không làm ô gõ mất con trỏ
  return <div ref={box} className={"sl-m" + (at.down ? " down" : "")} style={{ maxHeight: at.h }} onMouseDown={giu}>
    {s.nhom && <div className="sl-n" role="group" aria-label="Nhóm skill">{s.G.map(g => <button key={g} type="button" tabIndex={-1} aria-pressed={g === s.nhom} onClick={() => s.setNh(g)}>{g}</button>)}<Go to={pageUrl("growth", "")} tabIndex={-1}>Cách chạy</Go></div>}
    <div ref={ls} id={s.uid} className="sl-l" role="menu" aria-label="Skill">
      {s.L.map((x, k) => <button key={x.name} id={s.uid + k} type="button" role="menuitem" tabIndex={-1} className={k === s.at ? "on" : ""}
        onMouseMove={() => k !== s.at && s.setI(k)} onClick={() => s.chon(x)}><b>{x.vi}</b><small>{s.nhom ? "/" + x.name : x.nhom}</small></button>)}
    </div>
  </div>;
}
