// Teleprompter (07/12/2026; làm lại 09/12 theo cách các studio làm: Elgato, Riverside, Descript):
// - Vạch đọc: mũi tên lime ở mép trái, kéo lên xuống cho khớp tầm mắt nhìn ống kính (mem prac-rl). Cụm đang đọc luôn nằm đúng vạch.
// - Ngắt cụm ngắn 4–7 tiếng ở dấu câu (mắt chỉ đi xuống, không lia ngang), cách dòng rộng, mỗi dòng kịch bản (1 hơi) cách xa hơn.
// - Cuộn từng cụm: nói tới tiếng cuối của cụm thì cả khung lướt êm sang cụm sau, không trượt từng tiếng.
// Hai cách chạy: "Theo giọng" = mỗi tiếng anh nói (máy đếm theo sóng, audio.jsx) đẩy chữ đi 1 tiếng;
// "Tự chạy" = chạy đều theo tốc độ đặt sẵn (tiếng/phút). Phím ↑ ↓ lùi / tới 1 dòng, khi lệch thì kéo lại.
import { useEffect, useMemo, useRef, useState } from "react";
import { mem } from "../../lib/api.js";

// Kịch bản quay (talking-head/*.md): chỉ lấy dòng lời nói "> …", bỏ chú thích [..] và **đậm**
export function spoken(md) {
  const L = String(md || "").split("\n");
  const said = L.filter(s => /^\s*>\s?/.test(s)).map(s => s.replace(/^\s*>\s?/, ""));
  const src = said.length ? said : L.filter(s => s.trim() && !/^\s*(#|\||- \[|\[)/.test(s));
  return src.map(s => s.replace(/\[[^\]]*\]/g, "").replace(/\*\*|__/g, "").trim()).filter(Boolean).join("\n");
}

const PUNCT = /[,.;:!?…»”)]$/;
const low = t => t.toLowerCase().replace(/[^\p{L}]/gu, "");
// chữ nối hay mở đầu một ý → ngắt NGAY TRƯỚC nó là tự nhiên
const BEFORE = new Set("mà nhưng và để thì là khi nếu vì rồi còn hay hoặc với cho của rằng nên bởi tại sau trước giống như có trong".split(" "));
// chữ dính với chữ sau ("có bao", "mỗi ngày", "những câu") → không ngắt ngay sau nó
const GLUE = new Set("có bao mỗi những các một hai ba cái con rất đang đã sẽ không chưa được bị cả này anh em mình bạn tôi chúng các người trả nói làm đi tin của bằng".split(" "));
// Chia 1 dòng (1 hơi) thành cụm 3–8 tiếng (đẹp nhất 6) bằng quy hoạch động: chấm điểm mọi cách chia, lấy cách ít điểm phạt nhất
function chunk(w) {
  const n = w.length; if (n <= 8) return [w];
  const cost = (i, j) => {   // cụm w[i..j)
    const len = j - i; let c = (len - 6) ** 2 * 0.6;
    if (j < n) {
      if (PUNCT.test(w[j - 1].t)) c -= 5;
      else { if (BEFORE.has(low(w[j].t))) c -= 2.5; if (GLUE.has(low(w[j - 1].t))) c += 4; }
    }
    return c;
  };
  const best = Array(n + 1).fill(Infinity), from = Array(n + 1).fill(0); best[0] = 0;
  for (let j = 3; j <= n; j++) for (let len = 3; len <= 8 && len <= j; len++) {
    const v = best[j - len] + cost(j - len, j); if (v < best[j]) { best[j] = v; from[j] = j - len; }
  }
  if (!isFinite(best[n])) return [w];
  const out = []; for (let j = n; j > 0; j = from[j]) out.unshift(w.slice(from[j], j));
  return out;
}

export default function Prompter({ text, pos, size, onJump, live, rlx }) {
  const rows = useMemo(() => {   // mỗi hàng = 1 cụm; đánh số tiếng liên tục (khớp cách Studio đếm) để biết đang ở đâu
    let k = 0; const R = [];
    String(text || "").split("\n").filter(s => s.trim()).forEach((s, li) => {
      const w = s.trim().split(/\s+/).map(t => ({ t, i: k++ }));
      chunk(w).forEach((c, ci) => R.push({ w: c, a: c[0].i, b: c[c.length - 1].i + 1, br: ci === 0 && li > 0 }));
    });
    return R;
  }, [text]);
  const total = rows.length ? rows[rows.length - 1].b : 0;
  const cur = Math.max(0, rows.findIndex(r => pos < r.b - 0.6));   // tới tiếng cuối của cụm là sang cụm sau
  const [rl0, setRl] = useState(() => +(mem("prac-rl") || 0.22));
  const rl = rlx ?? rl0;   // màn quay tập trung: dòng đang đọc nằm sát mép trên, gần ống kính
  const [drag, setDrag] = useState(false);
  const wrap = useRef(null), box = useRef(null), refs = useRef([]);
  useEffect(() => {   // đặt giữa cụm đang đọc đúng vạch đọc
    const el = refs.current[cur], b = box.current; if (!el || !b) return;
    b.scrollTo({ top: el.offsetTop + el.offsetHeight / 2 - b.clientHeight * rl, behavior: drag ? "auto" : "smooth" });
  }, [cur, size, rl, rows]);   // eslint-disable-line
  const move = e => {
    const r = wrap.current.getBoundingClientRect();
    setRl(Math.round(Math.max(0.08, Math.min(0.75, (e.clientY - r.top) / r.height)) * 100) / 100);
  };
  if (!total) return <div className="pp empty">Chưa có kịch bản. Chọn một bài trong Backlog ở trên, hoặc bấm “Sửa kịch bản” để dán lời vào.</div>;
  return <div className={"ppw" + (drag ? " drag" : "")} ref={wrap} style={{ "--pp": size + "px", "--rl": rl * 100 + "%" }}>
    <div className={"pp" + (live ? " live" : "")} ref={box}>
      <div className="pp-pad" />
      {rows.map((r, n) => <p key={n} ref={e => (refs.current[n] = e)} onClick={() => onJump(r.a)}
        className={(n === cur ? "on" : n < cur ? "past" : n === cur + 1 ? "n1" : n === cur + 2 ? "n2" : "") + (r.br ? " br" : "")}>
        {r.w.map(w => <span key={w.i} className={w.i < pos ? "said" : ""}>{w.t} </span>)}
      </p>)}
      <div className="pp-pad" />
    </div>
    <div className="rl" title="Kéo vạch đọc lên xuống cho khớp tầm mắt nhìn ống kính"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag(true); move(e); }}
      onPointerMove={e => drag && move(e)}
      onPointerUp={() => { setDrag(false); mem("prac-rl", String(rl)); }}><i /></div>
    <span className="pp-pct">{Math.min(100, Math.round(pos / total * 100))}%</span>
  </div>;
}
