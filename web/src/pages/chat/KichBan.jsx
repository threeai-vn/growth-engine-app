// Quay theo kịch bản (22/12/2026): kịch bản .md của phiên nằm ngay trên camera, chia từng đoạn.
// Quay xong 1 đoạn là tự sang đoạn kế (quay mở bài rồi đọc tiếp kịch bản không phải bấm gì thêm). ← → đổi đoạn, phím cách quay / dừng.
// Máy chủ: tools/chattake.py kich_ban (tự lấy kịch bản talking-head mới nhất trong khay, hoặc bản anh chọn ở khay).
import { useEffect, useMemo, useRef, useState } from "react";
import { api, mem } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { fromMd } from "../practice/outline.js";

const gon = t => (t || "").replace(/\s*·\s*khoảng.*$/i, "").trim();
const ma = t => { const m = /^([A-ZĐ]\d*[a-z]?)\s*[·.]/.exec(t); return m ? m[1] : t.split(/\s+/).slice(0, 2).join(" "); };

// kịch bản → danh sách đoạn quay theo thứ tự: bản mở A1, A2… rồi câu nối, rồi từng phần
function doanCua(md) {
  const o = fromMd(md, true), L = [];
  for (const s of o.sections) {
    for (const u of s.alts || []) L.push({ nhan: u.title, lines: u.lines, cues: u.cues || [], mo: true, phan: s.title });
    for (const u of s.subs) L.push({ nhan: u.title || gon(s.title), lines: u.lines, cues: u.cues || [], mo: /^T?\d+\.A\d/.test(u.title), phan: s.title });
  }
  const dem = {}; return L.map(d => { dem[d.nhan] = (dem[d.nhan] || 0) + 1; return dem[d.nhan] > 1 ? { ...d, nhan: d.nhan + " (" + dem[d.nhan] + ")" } : d; });
}

// Mã tập của đoạn: "21.A1 · …" → 21, "T1.2 · …" → T1; đoạn chung (câu kết) và kịch bản 1 bài thì rỗng
const maTap = x => (/^(T?\d+)\./.exec(x.nhan) || [])[1] || "";
const tenDoan = x => x.nhan.replace(/^(T?\d+\.)?[A-ZĐ]?\d*[a-z]?\s*·\s*/, "") || x.nhan;
const tenTap = m => m[0] === "T" ? "Thử " + m.slice(1) : "Tập " + m;
const TT = [["chua", "Chưa quay"], ["do", "Quay dở"], ["xong", "Đã dựng"]];

export function useKichBan(cid) {
  const [kb, setKb] = useState(null), [i, setI0] = useState(0), key = kb && kb.src ? "rr-kb-" + cid + "-" + kb.src : "";
  const tai = async () => { const r = await api("/api/chat_takes?kb=1&c=" + cid); if (!r.error) setKb(r); };
  useEffect(() => { setKb(null); if (cid) tai(); }, [cid]);
  useEffect(() => { const f = () => tai(); addEventListener("rr-kb", f); return () => removeEventListener("rr-kb", f); }, [cid]);
  const ds = useMemo(() => kb && kb.md ? doanCua(kb.md) : [], [kb && kb.md]);
  const toi = useRef("");   // tập vừa chọn ở tệp khác: tải xong tệp thì nhảy tới đoạn đầu của tập đó
  useEffect(() => { if (!key || !ds.length) return; const j = toi.current ? ds.findIndex(x => maTap(x) === toi.current) : -1; toi.current = ""; j >= 0 ? setI(j) : setI0(Math.min(+mem(key) || 0, ds.length - 1)); }, [key, ds.length]);
  const setI = n => { const m = Math.max(0, Math.min(ds.length - 1, n)); setI0(m); if (key) mem(key, String(m)); };
  const tat = async () => { const r = await api("/api/take_kichban", { cid }); if (r.error) toast(r.error, { err: true }); else setKb(r); };
  const chon = async b => {
    if (kb && kb.src === b.src) return setI(Math.max(0, ds.findIndex(x => maTap(x) === b.ma)));
    toi.current = b.ma; const r = await api("/api/take_kichban", { cid, src: b.src }); if (r.error) { toi.current = ""; toast(r.error, { err: true }); } else setKb(r);
  };
  return { cid, kb, ds, i, setI, chon, doan: ds.length ? ds[i].nhan : "", sau: () => setI(i + 1), tat, tai, co: ds.length > 0 };
}

// Chọn tập: tên to, chia Chưa quay / Quay dở / Đã dựng, tập cùng 1 buổi quay nằm cạnh nhau
function ChonTap({ K, ten, phu, on }) {
  const [mo, setMo] = useState(false), [L, setL] = useState(null), [loc, setLoc] = useState("chua"), o = useRef(null), src = K.kb && K.kb.src, ma = K.ds.length ? maTap(K.ds[K.i]) : "";
  const bat = async () => { if (mo) return setMo(false); setMo(true); const r = await api("/api/chat_takes?kbds=1&c=" + K.cid), l = r.list || []; setL(l); if (!l.some(b => b.tt === "chua")) setLoc("do"); };
  useEffect(() => { if (!mo) return; const f = e => { if (e.type === "keydown" ? e.key === "Escape" : !o.current.contains(e.target)) { e.type === "keydown" && e.stopPropagation(); setMo(false); } };
    document.addEventListener("pointerdown", f); document.addEventListener("keydown", f, true); return () => { document.removeEventListener("pointerdown", f); document.removeEventListener("keydown", f, true); }; }, [mo]);
  const xem = (L || []).filter(b => b.tt === loc);
  return <div className="ctap" ref={o}>
    <button type="button" className="ctn" disabled={on} aria-expanded={mo} onClick={bat}><b>{ten}</b><small>{phu}</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
    {mo && <div className="ktmo" role="dialog" aria-label="Chọn tập để quay">
      <div className="ktloc">{TT.map(([k, t]) => <button key={k} type="button" aria-pressed={loc === k} onClick={() => setLoc(k)}>{t} <i>{(L || []).filter(b => b.tt === k).length}</i></button>)}</div>
      <div className="ktds">{!L ? <p>Đang tải…</p> : !xem.length ? <p>Không có tập nào.</p> : xem.map((b, j) => <div key={b.src + b.ma}>
        {b.ma && (!j || xem[j - 1].src !== b.src) && <h5>{b.bo}</h5>}
        <button type="button" aria-current={b.src === src && b.ma === ma || undefined} onClick={() => { setMo(false); K.chon(b); }}><b>{b.ten}</b><small>{b.ma ? tenTap(b.ma) : ""}</small></button></div>)}</div>
    </div>}
  </div>;
}

export default function KichBan({ K, takes, on, cam, root }) {
  const { kb, ds, i, setI } = K, chu = useRef(null);
  const da = useMemo(() => { const m = {}; for (const t of takes || []) if (t.doan) m[t.doan] = (m[t.doan] || 0) | (t.star ? 2 : 1); return m; }, [takes]);
  const R = useRef(null); R.current = e => {
    if (on || e.metaKey || e.ctrlKey || e.altKey || !root.current || !root.current.contains(e.target) || (e.target.closest && e.target.closest("input,textarea,select,[contenteditable]"))) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setI(i + 1); } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setI(i - 1); }
  };
  useEffect(() => { const f = e => R.current(e); document.addEventListener("keydown", f, true); return () => document.removeEventListener("keydown", f, true); }, []);
  useEffect(() => { if (chu.current) chu.current.scrollTop = 0; const c = root.current && root.current.querySelector(".kbc .on"); c && c.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [i]);
  if (!kb) return null;
  if (!ds.length) return kb.tat && (kb.co || []).length ? <p className="kbt">Đang quay tự do. <button type="button" className="txt" onClick={() => api("/api/take_kichban", { cid: K.cid, src: kb.co[kb.co.length - 1] }).then(() => K.tai())}>Quay theo kịch bản</button></p> : null;
  const d = ds[i], tiep = ds[i + 1], coMa = ds.some(maTap);
  // chỉ các đoạn của tập đang quay + câu kết chung; kịch bản 1 bài thì hiện hết
  const m = maTap(d) || (coMa ? maTap([...ds.slice(0, i)].reverse().find(maTap) || ds.find(maTap)) : ""), tap = ds.map((x, j) => [x, j]).filter(([x]) => !coMa || maTap(x) === m || !maTap(x));
  const nay = tap.filter(([x]) => !coMa || maTap(x)), quay = nay.filter(([x]) => da[x.nhan]).length, stt = tap.findIndex(([, j]) => j === i) + 1;
  const ten = coMa ? (nay[0][0].phan || "").replace(/^(Tập|Thử)\s+\d+\s*·\s*/, "") : kb.ten;
  const nhom = [["Mở, chọn 1", tap.filter(([x]) => x.mo)], ["Thân bài", tap.filter(([x]) => !x.mo && (!coMa || maTap(x)))], ["Câu kết", coMa ? tap.filter(([x]) => !maTap(x)) : []]].filter(g => g[1].length);
  return <div className={"kbq" + (cam ? "" : " gon")} aria-label="Kịch bản đang quay">
    <div className="kbh"><ChonTap K={K} on={on} ten={ten} phu={(coMa ? tenTap(m) + " · " : "") + (quay ? `đã quay ${quay}/${nay.length} đoạn` : "chưa quay")} />
      <button type="button" className="txt" disabled={on} onClick={K.tat} title="Quay tự do, không theo kịch bản">Quay tự do</button></div>
    {cam && <div className={"kbd" + (on ? " rec" : "")}>
      <div className="kbn"><em>{stt}. {tenDoan(d)}</em>
        <button type="button" aria-label="Đoạn trước" disabled={on || !i} onClick={() => { setI(i - 1); root.current.focus(); }}>←</button>
        <button type="button" aria-label="Đoạn sau" disabled={on || i >= ds.length - 1} onClick={() => { setI(i + 1); root.current.focus(); }}>→</button></div>
      <div className="kbl" ref={chu}>{d.lines.map((x, j) => <p key={j}>{x}</p>)}{d.cues.map((x, j) => <p key={"c" + j} className="kcue">{d.lines.length ? "" : "Diễn: "}{x}</p>)}</div>
      <small className="kbs">{on ? "Đang quay. Phím cách để dừng, xong tự sang đoạn kế" : tiep ? <>Tiếp: {maTap(tiep) !== maTap(d) && maTap(tiep) ? <b>{tenTap(maTap(tiep))} · </b> : ""}{tenDoan(tiep)}</> : "Đoạn cuối"}</small>
    </div>}
    <div className="kbc" role="group" aria-label="Các đoạn của tập này">{nhom.map(([t, g]) => <div key={t} className="dnh" style={{ flexGrow: g.length }}><small>{t}</small>
      <div>{g.map(([x, j]) => { const tt = da[x.nhan] & 2 ? "đã chọn bản" : da[x.nhan] ? "đã quay, chưa chọn" : "chưa quay";
        return <button key={j} type="button" disabled={on} aria-current={j === i || undefined} aria-label={tenDoan(x) + ", " + tt} title={tenDoan(x) + " · " + tt} className={(j === i ? "on " : "") + (da[x.nhan] & 2 ? "ok" : da[x.nhan] ? "co" : "")} onClick={() => { setI(j); root.current.focus(); }}>{tap.findIndex(y => y[1] === j) + 1}</button>; })}</div></div>)}</div>
  </div>;
}
