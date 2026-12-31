// Teleprompter chế độ "Dàn ý" (09/12/2026): mỗi khối = 1 nhịp của 1 cụm thông tin.
// Chỗ phải chuẩn từng chữ (mở bài, câu chốt, chốt + mời) hiện đủ lời; phần giữa chỉ hiện tên nhịp + từ khoá to
// để anh nói bằng lời của mình. Nhịp đang nói nằm đúng vạch đọc (dùng chung prac-rl với chế độ Từng chữ).
// Sang nhịp: ↓ / ↑ hoặc bấm vào nhịp. Studio ghi mốc giờ mỗi lần sang nhịp để máy chấm mạch lạc so lời với dàn ý.
import { useEffect, useRef, useState } from "react";
import { mem } from "../../lib/api.js";

const KIND = { mo: "Mở", chot: "Câu chốt", end: "Chốt + mời", body: "" };

export default function OutlinePrompter({ list, idx, size, onJump, rlx }) {
  const [rl0, setRl] = useState(() => +(mem("prac-rl") || 0.22));
  const rl = rlx ?? rl0;   // màn quay tập trung: dòng đang đọc nằm sát mép trên, gần ống kính
  const [drag, setDrag] = useState(false);
  const wrap = useRef(null), box = useRef(null), refs = useRef([]);
  useEffect(() => {
    const el = refs.current[idx], b = box.current; if (!el || !b) return;
    b.scrollTo({ top: el.offsetTop + Math.min(el.offsetHeight, b.clientHeight * 0.4) / 2 - b.clientHeight * rl, behavior: drag ? "auto" : "smooth" });
  }, [idx, size, rl, list]);   // eslint-disable-line
  const move = e => { const r = wrap.current.getBoundingClientRect(); setRl(Math.round(Math.max(0.08, Math.min(0.75, (e.clientY - r.top) / r.height)) * 100) / 100); };
  if (!list.length) return <div className="pp empty">Chưa có dàn ý. Chọn một bài trong Backlog, hoặc dán lời rồi để trống một dòng giữa các cụm.</div>;
  const nSec = new Set(list.map(b => b.si)).size, curSec = [...new Set(list.slice(0, idx + 1).map(b => b.si))].length;
  return <div className={"ppw ol" + (drag ? " drag" : "")} ref={wrap} style={{ "--pp": size + "px", "--rl": rl * 100 + "%" }}>
    <div className="pp" ref={box}>
      <div className="pp-pad" />
      {list.map((b, n) => {
        const first = n === 0 || list[n - 1].si !== b.si;
        const st = n === idx ? "on" : n < idx ? "past" : n === idx + 1 ? "n1" : n === idx + 2 ? "n2" : "";
        return <div key={n} ref={e => (refs.current[n] = e)} className={"ob " + st + (b.verb ? " verb" : "") + (first ? " first" : "")} onClick={() => onJump(n)}>
          {first && <span className={"osec k-" + b.kind}>{KIND[b.kind] ? KIND[b.kind] + " · " : ""}{b.sec}</span>}
          {b.verb ? <>{b.title && !/^(Một câu|Câu hỏi)$/.test(b.title) && <small className="ot">{b.title}</small>}{b.lines.map((l, i) => <p key={i}>{l}</p>)}</>
            : <><p className="oh">{b.title}</p><div className="ok">{b.keys.map(k => <span key={k}>{k}</span>)}</div></>}
          {b.pause && n === idx && <i className="opz">⏸ ngừng 2 giây, nhìn máy</i>}
        </div>;
      })}
      <div className="pp-pad" />
    </div>
    <div className="rl" title="Kéo vạch đọc lên xuống cho khớp tầm mắt nhìn ống kính"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); move(e); }}
      onPointerMove={e => drag && move(e)}
      onPointerUp={() => { setDrag(false); mem("prac-rl", String(rl)); }}><i /></div>
    <span className="pp-pct">Cụm {curSec}/{nSec} · nhịp {idx + 1}/{list.length}</span>
  </div>;
}
