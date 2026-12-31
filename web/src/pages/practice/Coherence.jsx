// Bảng "Mạch lạc" ở màn xem lại (09/12/2026): máy chủ (practice.judge) nhờ Claude so lời anh nói với dàn ý lúc quay
// theo luật 4 thông tin · Mạch lạc. Hiện: điểm, câu chốt, dải cụm theo thời gian (bấm để nghe lại), chỗ lan man, 3 việc sửa.
import { api, usePoll } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";

const MUC = { du: ["Đủ", "#7BE495"], thieu: ["Thiếu", "#FFB84D"], bo: ["Bỏ", "#FF7A70"], ngoai: ["Ngoài dàn ý", "#8a8f99"] };
const mmss = s => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;
const lvl = x => x >= 80 ? "ok" : x >= 60 ? "mid" : "bad";

export default function Coherence({ m, dur, onSeek, onUpdate }) {
  const j = m.mach_lac || {};
  const reload = () => api(`/api/practice?id=${m.id}`).then(r => !r.error && onUpdate(r));
  usePoll(reload, 4000, !j.status || j.status === "dang");
  const rerun = async () => { const r = await api("/api/practice_update", { id: m.id, judge: 1 }); if (r.error) return toast(r.error, { err: 1 }); onUpdate(r); };
  if (!j.status || j.status === "dang") return <section className="coh"><p className="wait"><span className="spin" />Đang chấm mạch lạc: so lời bạn nói với {m.plan ? "dàn ý" : "đề"}…</p></section>;
  if (j.status === "loi") return <section className="coh"><p className="err">Chưa chấm được mạch lạc: {j.err} <button type="button" onClick={rerun}>Chấm lại</button></p></section>;
  const cum = j.cum || [], lm = j.lan_man || [];
  const lmSec = lm.reduce((n, x) => n + Math.max(0, (x.t1 || 0) - (x.t0 || 0)), 0);
  return <section className="coh">
    <div className="coh-h">
      <div className={"coh-s " + lvl(j.score)}><b>{j.score}</b><span>mạch lạc</span></div>
      <div className="coh-t">
        <p>{j.tom_tat}</p>
        <p className="sm">
          <span className={j.chot && j.chot.noi ? "ok" : "bad"}>{j.chot && j.chot.noi ? "✓" : "✗"} Câu chốt</span>
          {j.chot && j.chot.cau ? <button type="button" className="lk" onClick={() => j.chot.t != null && onSeek(j.chot.t)}>“{j.chot.cau}”{j.chot.t != null ? ` · ${mmss(j.chot.t)}` : ""}</button> : <span className="mute"> chưa nói thành lời</span>}
          <span className="mute"> · {cum.filter(c => c.muc === "du").length}/{cum.filter(c => c.muc !== "ngoai").length} cụm đủ · lan man {Math.round(lmSec)}s{j.y_moi ? ` · ${j.y_moi} ý ngoài dàn ý` : ""}</span>
        </p>
      </div>
      <button type="button" className="lk" onClick={rerun} title="Chấm lại (vd: sau khi sửa dàn ý)">↻ Chấm lại</button>
    </div>
    {cum.length > 0 && <div className="coh-bar" aria-label="Các cụm theo thời gian">
      {cum.filter(c => c.t1 > c.t0).map((c, i) => <i key={i} style={{ left: `${c.t0 / dur * 100}%`, width: `${Math.max(0.5, (c.t1 - c.t0) / dur * 100)}%`, background: (MUC[c.muc] || MUC.ngoai)[1] }} title={`${mmss(c.t0)} ${c.title} · ${(MUC[c.muc] || MUC.ngoai)[0]}`} onClick={() => onSeek(c.t0)} />)}
      {lm.map((x, i) => <b key={"l" + i} style={{ left: `${x.t0 / dur * 100}%`, width: `${Math.max(0.5, (x.t1 - x.t0) / dur * 100)}%` }} title={`Lan man ${mmss(x.t0)}: ${x.vi_sao}`} onClick={() => onSeek(x.t0)} />)}
    </div>}
    <div className="coh-g">
      <ul className="coh-c">{cum.map((c, i) => { const M = MUC[c.muc] || MUC.ngoai; return <li key={i}>
        <button type="button" onClick={() => c.t0 != null && onSeek(c.t0)} disabled={c.t0 == null}><i style={{ background: M[1] }} />{c.t0 != null ? mmss(c.t0) : "–"}</button>
        <b>{c.title}</b><span className="tag" style={{ color: M[1] }}>{M[0]}</span><small>{c.ghi}</small></li>; })}</ul>
      <div className="coh-r">
        {lm.length > 0 && <><span className="lb">Lan man</span><ul>{lm.map((x, i) => <li key={i}><button type="button" className="lk" onClick={() => onSeek(x.t0)}>{mmss(x.t0)}</button> “{x.noi}” <small>· {x.vi_sao}</small></li>)}</ul></>}
        {(j.sua || []).length > 0 && <><span className="lb">Lần quay sau</span><ol>{j.sua.map((x, i) => <li key={i}>{x}</li>)}</ol></>}
      </div>
    </div>
  </section>;
}
