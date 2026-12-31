// Sổ bản quyền bài hát (23/11/2026): anh đăng clip lên Facebook / YouTube / TikTok, hãng nhạc claim thì đánh dấu ở đây,
// theo từng MV + từng nền tảng. Nhãn hiện trên Bàn cắt và lưới MV; xuất clip từ bài đã bị chặn / gỡ thì hỏi lại.
// Máy chủ: /api/rights, /api/rights_save (tools/rights.py), dữ liệu data/rights/<pid>.json.
import { useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import "./Rights.css";

export const STATUS = {
  ok: { t: "An toàn", d: "Đã đăng, không bị gì", c: "ok" },
  claim: { t: "Bị claim", d: "Vẫn phát, có thể mất tiền quảng cáo", c: "y" },
  mute: { t: "Tắt tiếng vài nước", d: "Bị tắt tiếng ở một số lãnh thổ", c: "o" },
  block: { t: "Bị chặn", d: "Chặn hoặc tắt tiếng toàn cầu", c: "r" },
  down: { t: "Bị gỡ / gậy", d: "Video bị gỡ hoặc dính gậy bản quyền", c: "r" },
};
const ORDER = ["ok", "claim", "mute", "block", "down"];
export const PLATFORMS = { facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };
const OWNERS = ["UMG", "Sony Music", "Warner Music", "Tencent Music", "NetEase", "Rock Records"];

export const worst = e => {
  const ss = Object.values((e && e.marks) || {}).map(m => m.status).filter(s => STATUS[s]);
  return ss.length ? ss.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a)) : "";
};
export const risky = e => ["block", "down"].includes(worst(e));

// nhãn gọn: "© UMG · Tắt tiếng vài nước"
export function RightsBadge({ e, small }) {
  const w = worst(e); if (!w) return null;
  const m = Object.values(e.marks).find(x => x.status === w) || {};
  const tip = Object.entries(e.marks).map(([p, x]) => `${PLATFORMS[p] || p}: ${STATUS[x.status]?.t}${x.owner ? " · " + x.owner : ""}${x.places ? " · " + x.places : ""}`).join("\n");
  return <span className={"rt-b " + STATUS[w].c + (small ? " sm" : "")} title={tip}>{w === "ok" ? "✓" : "©"} {m.owner && w !== "ok" ? m.owner + " · " : ""}{STATUS[w].t}</span>;
}

// khung đánh dấu trong Bàn cắt: mỗi nền tảng 1 dòng, bấm để sửa
export function RightsBox({ pid, yt, title, e, onSaved }) {
  const [edit, setEdit] = useState(null);   // {platform, status, owner, places, note, at}
  const marks = (e && e.marks) || {};
  const open = p => setEdit({ platform: p, status: "mute", owner: "", places: "", note: "", at: new Date().toISOString().slice(0, 10), ...(marks[p] || {}) });
  const save = async mark => {
    const r = await api("/api/rights_save?p=" + encodeURIComponent(pid), { yt, title, platform: edit.platform, mark });
    if (r.error) return toast(r.error, { err: true });
    onSaved(r.rights || {}); setEdit(null); toast(mark ? "Đã ghi bản quyền" : "Đã bỏ dấu");
  };
  const free = Object.keys(PLATFORMS).filter(p => !marks[p]);
  return (
    <div className="rt">
      <div className="rt-h"><span className="lf-mu">Bản quyền bài hát</span><RightsBadge e={e} /></div>
      {Object.entries(marks).map(([p, m]) => (
        <button key={p} className="rt-row" onClick={() => open(p)} title="Bấm để sửa">
          <b>{PLATFORMS[p] || p}</b><span className={"rt-dot " + STATUS[m.status]?.c} />{STATUS[m.status]?.t}
          {m.owner && <i>{m.owner}</i>}{m.places && <i>{m.places}</i>}<em>{m.at}</em>
          {m.note && <span className="rt-note">{m.note}</span>}
        </button>))}
      {!edit && free.length > 0 && <div className="rt-add">{free.map(p => <button key={p} onClick={() => open(p)}>＋ {PLATFORMS[p]}</button>)}</div>}
      {edit && (
        <div className="rt-ed">
          <div className="rt-l">{PLATFORMS[edit.platform]}</div>
          <div className="rt-st">{ORDER.map(s => <button key={s} className={(edit.status === s ? "on " : "") + STATUS[s].c} title={STATUS[s].d} onClick={() => setEdit({ ...edit, status: s })}>{STATUS[s].t}</button>)}</div>
          {edit.status !== "ok" && <>
            <label>Hãng claim<input list="rt-owners" value={edit.owner} placeholder="vd UMG" onChange={x => setEdit({ ...edit, owner: x.target.value })} /></label>
            <datalist id="rt-owners">{OWNERS.map(o => <option key={o} value={o} />)}</datalist>
            {edit.status === "mute" && <label>Lãnh thổ<input value={edit.places} placeholder="vd Nga" onChange={x => setEdit({ ...edit, places: x.target.value })} /></label>}
          </>}
          <label>Ngày<input type="date" value={edit.at} onChange={x => setEdit({ ...edit, at: x.target.value })} /></label>
          <label>Ghi chú<input value={edit.note} placeholder="vd đoạn 00:00–03:03, bài đăng ngày…" onChange={x => setEdit({ ...edit, note: x.target.value })} /></label>
          <div className="rt-act">
            {marks[edit.platform] && <button className="lf-g sm" onClick={() => save(null)}>Bỏ dấu</button>}
            <span style={{ flex: 1 }} />
            <button className="lf-g sm" onClick={() => setEdit(null)}>Huỷ</button>
            <button className="lf-go sm" onClick={() => save({ status: edit.status, owner: edit.owner, places: edit.places, note: edit.note, at: edit.at })}>Lưu</button>
          </div>
        </div>)}
    </div>
  );
}
