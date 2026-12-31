// Ngăn đang trống (21/12/2026): 1 mẫu chung cho mọi ngăn. Có gì sẽ nằm ở đây, và nút làm bước kế tiếp.
// nut: [[chữ, việc làm], …], nút đầu là nút chính
import { Ic } from "./Bar.jsx";

export default function Trong({ k, h, p, nut = [] }) {
  return <div className="trong"><i><Ic k={k} /></i><h3>{h}</h3>{p && <p>{p}</p>}
    {nut.length > 0 && <div>{nut.map(([l, f], i) => <button key={l} type="button" className={i ? "sec" : "pri"} onClick={f}>{l}</button>)}</div>}</div>;
}
