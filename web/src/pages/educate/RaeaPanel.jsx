// Ô "Bản dựng" của 1 bài giảng (23/11/2026): video dựng bằng raea (thư mục raea/<slug>/, tools/raea_proj.py).
// Xem bản đăng ngay trong trang, trạng thái dựng, kết quả soát của raea check, các phiên bản, nút Dựng lại (việc "raea" trong hàng chờ).
// Dữ liệu: GET /api/raea?p=&edu=, ghi: POST /api/raea_render {slug, file} | /api/raea_set {slug, keep_master}. Video: /raea/<slug>/<file>.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, usePoll } from "../../lib/api.js";
import { ask, eta, toast } from "../../lib/toast.js";

// Tên dễ hiểu cho các loại soát của raea check (raea viết lời bằng tiếng Anh, để nguyên ở dòng nhỏ khi mở chi tiết)
const CHECK = { contrast: "Chữ khó đọc trên nền", reading: "Chữ hiện quá nhanh, không kịp đọc", blotching: "Vùng tối bị vỡ khối", loudness: "Âm lượng",
  clipped: "Chữ bị cắt mép", safe: "Chữ nằm dưới nút của mạng xã hội", "safe areas": "Chữ nằm dưới nút của mạng xã hội", freeze: "Hình đứng im", flashing: "Nhấp nháy mạnh",
  cues: "Chữ lệch tiếng", exposure: "Sáng quá / tối quá", brand: "Bộ nhận diện còn mẫu" };
const LV = { error: "Lỗi", warn: "Cảnh báo", note: "Ghi chú", known: "Báo nhầm đã biết" };
const mmss = s => s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const gb = b => b == null ? "" : b >= 2 ** 30 ? (b / 2 ** 30).toFixed(1) + " GB" : Math.round(b / 2 ** 20) + " MB";
const when = t => { const d = new Date(t * 1000); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")} ${d.getDate()}/${d.getMonth() + 1}`; };

export default function RaeaPanel({ pid, edu }) {
  const [L, setL] = useState(null);
  const load = useCallback(async () => {
    if (!edu) return setL([]);
    const d = await api(`/api/raea?p=${encodeURIComponent(pid)}&edu=${edu}`);
    if (!d.error) setL(d.list || []);
  }, [pid, edu]);
  useEffect(() => { setL(null); load(); }, [load]);
  const busy = (L || []).some(p => p.comps.some(c => c.job || /queued|running/.test((c.status || {}).state || "")));
  usePoll(load, 3000, busy);
  if (!L || !L.length) return null;
  return L.map(p => p.comps.map(c => <Comp key={p.slug + c.file} p={p} c={c} reload={load} />));
}

function Comp({ p, c, reload }) {
  const vs = c.versions || [];
  const [pick, setPick] = useState(null);
  const [open, setOpen] = useState(false);
  const vid = useRef(null);
  const st = c.status || {};
  const run = !!c.job || /queued|running/.test(st.state || "");
  const v = vs.find(x => x.v === pick) || vs[0];
  const file = v && (v.share || v.master);
  // dựng xong bản mới: tự chuyển sang bản mới nhất
  const top = vs[0] && vs[0].v;
  useEffect(() => { setPick(null); }, [top]);

  const rebuild = async () => {
    const last = st.render_secs ? ` Lần trước raea dựng mất ${mmss(st.render_secs)}.` : " raea dựng khoảng 2 phút.";
    const keep = p.keep_master ? `Bản gốc (~${gb((vs[0] || {}).master_size || 7.3e8)}) được giữ lại.` : "Bản gốc sẽ xoá sau khi có bản đăng.";
    if (!(await ask({ title: "Dựng lại video này?", html: `Ra phiên bản mới v${(top || 0) + 1}: raea dựng trên GPU, rồi làm bản đăng (chuẩn âm lượng -14 LUFS) và soát lại.${last} ${keep} Các bản cũ giữ nguyên. Đĩa còn ${gb(p.free)}.`, yes: "Dựng lại" }))) return;
    const r = await api(`/api/raea_render?p=${encodeURIComponent(p.project || "")}`, { slug: p.slug, file: c.file });
    if (r.error) return toast(r.error, { err: 1 });
    toast("Đã xếp việc dựng, xong tự hiện ở đây"); reload();
  };
  const setKeep = async on => {
    const r = await api(`/api/raea_set?p=${encodeURIComponent(p.project || "")}`, { slug: p.slug, keep_master: on });
    if (r.error) return toast(r.error, { err: 1 });
    reload();
  };
  const seek = f => { const el = vid.current; if (!el || !v || !v.check) return; el.currentTime = f / (v.check.fps || 30); el.play && el.play().catch(() => {}); };
  const ck = v && v.check;

  return (
    <div className="card rb">
      <h3>Bản dựng <span className="meta">raea · {c.shape} · {c.file}</span></h3>
      {file ? <video ref={vid} key={file} className={"rb-vid" + (c.shape === "9:16" ? " tall" : "")} src={`/raea/${p.slug}/${file}`} controls preload="metadata" playsInline /> :
        <div className="rb-none">Chưa có bản dựng nào. Bấm Dựng lại để raea dựng bản đầu.</div>}

      {run ? <div className="rb-st">
        <span className="busy"><i className="pulse" />{st.step || (c.job && c.job.status === "queued" ? "Chờ lượt…" : "Đang dựng…")}</span>
        <div className="rb-bar"><i style={{ width: `${Math.round((st.pct || 0) * 100)}%` }} /></div>
        <span className="meta">{Math.round((st.pct || 0) * 100)}%{st.eta ? " · " + eta(st.eta) : ""}</span>
      </div> : st.state === "error" ? <div className="warn">Lần dựng trước lỗi: {st.error}</div>
        : st.state === "done" && st.finished ? <p className="meta">Dựng xong v{st.v} lúc {when(st.finished)}, mất {mmss(st.secs)}{st.master_dropped ? " · đã xoá bản gốc" : ""}</p> : null}

      {ck && <div className="rb-ck">
        <button className="rb-sum" onClick={() => setOpen(o => !o)} aria-expanded={open}>
          <b>Soát v{v.v}:</b>
          {ck.errors ? <span className="flag">{ck.errors} lỗi</span> : <span className="okk">không lỗi</span>}
          {ck.warns > 0 && <span className="rb-w">{ck.warns} cảnh báo</span>}
          {ck.known > 0 && <span className="meta">{ck.known} báo nhầm đã biết</span>}
          <span className="sp" /><span className="meta">{open ? "Thu gọn" : "Xem"}</span>
        </button>
        {open && <ul className="rb-gs">{ck.groups.map((g, i) => <li key={i} className={"lv-" + g.level}>
          <div><b>{CHECK[g.check] || g.check}</b> <span className="meta">{LV[g.level] || g.level} · {g.n} chỗ</span></div>
          <div className="rb-says">{g.says}</div>
          {g.frames.length > 0 && <div className="rb-fr">{g.frames.map(f => <button key={f} className="chip" onClick={() => seek(f)} title="Tua tới chỗ này">{mmss(f / (ck.fps || 30))}</button>)}</div>}
        </li>)}</ul>}
      </div>}

      {vs.length > 0 && <div className="rb-vs">
        {vs.map(x => <button key={x.v} className={"rb-v" + (v && x.v === v.v ? " on" : "")} onClick={() => setPick(x.v)} title={[x.share, x.master].filter(Boolean).join(" · ")}>
          <b>{x.v ? "v" + x.v : "Bản đầu"}</b>
          <span className="meta">{when(x.t)} · {mmss(x.dur)} · {gb(x.size)}{x.share ? "" : " · chưa có bản đăng"}{x.master ? "" : " · đã xoá bản gốc"}</span>
          {x.check && <span className={x.check.errors ? "flag" : "okk"}>{x.check.errors ? x.check.errors + " lỗi" : "ổn"}</span>}
        </button>)}
      </div>}

      <div className="rb-act">
        <label className="rb-keep" title="Bản gốc nặng gấp ~4–5 lần bản đăng. Tắt thì mỗi lần dựng xong chỉ giữ bản đăng.">
          <input type="checkbox" checked={!!p.keep_master} onChange={e => setKeep(e.target.checked)} disabled={run} /> Giữ bản gốc
        </label>
        <span className="meta">Đĩa còn {gb(p.free)}</span>
        <span className="sp" />
        {file && <a className="tb" href={`/raea/${p.slug}/${file}`} download>Tải về</a>}
        <button className="btn sm" onClick={rebuild} disabled={run}>{run ? "Đang dựng…" : "Dựng lại"}</button>
      </div>
    </div>
  );
}
