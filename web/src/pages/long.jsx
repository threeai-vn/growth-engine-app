// Trang Video dài: top video + video mới nhất của các kênh YouTube đối thủ (GET /api/long?p=). Chuyển từ tools/long.html (22/11/2026).
// Bật Long form theo dự án (longform.py); tải về + mổ xẻ chạy qua hàng chờ, xong hiện nút tím "Mổ xẻ + bản nháp".
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import LyricDesk from "./long/LyricDesk.jsx";
import { RightsBadge } from "./long/Rights.jsx";
import { api, esc, mem } from "../lib/api.js";
import { useApp, useKeys, useTitle } from "../lib/app.jsx";
import { ask, toast } from "../lib/toast.js";
import { openComp } from "../shell/Competitors.jsx";
import Icon from "../shell/icons.jsx";
import { Bar, Btn, Find, Loc, Sel, Seg, chanName } from "../shell/Bar.jsx";
import "./long.css";

const pq = pid => "p=" + encodeURIComponent(pid);
// Đường dẫn máy chủ trả về là tương đối ("media/x.jpg"); trang nằm dưới /app/ nên phải thêm "/" đầu
const abs = u => !u || /^(https?:|\/|data:|blob:)/.test(u) ? u || "" : "/" + u;
const num = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(".0", "").replace(".", ",") + " tr" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n);
const dur = s => { if (!s) return ""; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
const x1 = n => String(Math.round(n * 10) / 10).replace(".", ",");
const day = t => t ? new Date(t * 1000).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
const ago = t => { if (!t) return "chưa quét"; const h = (Date.now() / 1000 - t) / 3600; return h < 1 ? "vừa quét" : h < 48 ? Math.round(h) + " giờ trước" : Math.round(h / 24) + " ngày trước"; };
const typing = x => x && (x.isContentEditable || /TEXTAREA|SELECT/.test(x.tagName) || (x.tagName === "INPUT" && !/^(range|checkbox|radio|button)$/i.test(x.type || "")));
const tdUrl = id => `/long/teardown/${encodeURIComponent(id)}/index.html`;
const KINDS = [["top", "Nhiều xem"], ["latest", "Mới nhất"], ["link", "Tự thêm"], ["file", "Đã tải"], ["all", "Tất cả"]];
const SORTS = [["auto", "Theo mục đang xem"], ["views", "Nhiều lượt xem"], ["outlier", "Vượt trội nhất"], ["new", "Mới đăng"], ["long", "Dài nhất"], ["short", "Ngắn nhất"]];

function filtered(D, UI) {
  const q = UI.q.trim().toLowerCase();
  const l = D.videos.filter(v => (!UI.chan || v.handle === UI.chan) && (UI.kind === "all" || (UI.kind === "file" ? v.file : v[UI.kind])) && (!q || (v.title || "").toLowerCase().includes(q)));
  const s = UI.sort === "auto" ? (UI.kind === "latest" ? "new" : "views") : UI.sort;
  const f = { views: (a, b) => (b.views || 0) - (a.views || 0), outlier: (a, b) => (b.outlier || 0) - (a.outlier || 0), new: (a, b) => (b.ts || 0) - (a.ts || 0) || a.pos - b.pos,
    long: (a, b) => (b.duration || 0) - (a.duration || 0), short: (a, b) => (a.duration || 1e9) - (b.duration || 1e9) }[s];
  return l.sort(f);
}

// Khung xem 1 video: trình phát chỉ đổi khi mở / chuyển video (dữ liệu cập nhật nền không làm video đang xem tải lại)
function Preview({ v, media, onClose, act }) {
  return (
    <div id="pv" className="open" onClick={e => { if (e.target.id === "pv") onClose(); }}>
      <div className="box"><button className="x" aria-label="Đóng" onClick={onClose}>×</button>
        <div className="l" id="pv-l">{media && (media.file
          ? <video key={media.id + "f"} src={abs(media.file)} controls poster={abs(media.thumb)} />
          : <iframe key={media.id} src={"https://www.youtube.com/embed/" + encodeURIComponent(media.id)} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen title={media.id} />)}</div>
        <div className="r" id="pv-r">
          <h2>{v.title}</h2>
          <div className="meta">@{v.handle} · {day(v.ts)} · {dur(v.duration)}{v.rank ? ` · top #${v.rank} của kênh` : ""}{v.latest ? " · mới nhất" : ""}</div>
          <div className="stats">
            <div className="stat"><b>{num(v.views)}</b><span>lượt xem</span></div>
            <div className="stat"><b>{v.outlier || "–"}x</b><span>so với trung vị kênh</span></div>
            <div className="stat"><b>{num(v.likes)}</b><span>thích · {num(v.comments)} bình luận</span></div>
          </div>
          <div className="row">
            <a className="btn" style={{ textDecoration: "none" }} href={v.url} target="_blank" rel="noopener">Mở trên YouTube ↗</a>
            {v.dl ? <button className="btn ghost" disabled>{v.dl === "running" ? (v.td_step || "Đang tải về…") : "Chờ tới lượt"}</button>
              : v.teardown ? null : <button className="btn" style={{ background: "var(--v-vi2)", color: "#fff" }} onClick={() => act("dl", v)}>{v.file ? "Phân tích video này" : "Tải về + phân tích"}</button>}
            {v.file && !v.dl && <a className="btn ghost" style={{ textDecoration: "none" }} href={abs(v.file)} download>Lưu MP4{v.size ? ` (${Math.round(v.size / 1e6)} MB)` : ""}</a>}
            {v.teardown && <a className="btn" style={{ textDecoration: "none", background: "var(--v-vi2)", color: "#fff" }} href={tdUrl(v.id)} target="_blank" rel="noopener">Xem bản mổ xẻ</a>}
            <button className="btn ghost" title="Cắt 1 đoạn video này thành clip dọc 9:16 kèm lời karaoke" onClick={() => act("lyric", v)}>Clip karaoke</button><button className="btn ghost" onClick={() => act("copy", v)}>Chép tiêu đề</button><button className="btn ghost" onClick={() => act("del", v)}>Xoá</button>
          </div>
          {v.td_error && !v.dl && !v.teardown && <div className="meta" style={{ color: "var(--v-bad)" }}>Lần phân tích trước lỗi: {v.td_error}</div>}
          {v.dl_error && !v.file && !v.dl && <div className="meta" style={{ color: "var(--v-bad)" }}>Lần tải trước lỗi: {v.dl_error}</div>}
          {v.desc && <div className="desc">{v.desc}</div>}
          <div className="keys"><kbd>↑</kbd><kbd>↓</kbd> video trước / sau · <kbd>T</kbd> tải + phân tích · <kbd>C</kbd> chép tiêu đề · <kbd>Esc</kbd> đóng</div>
        </div>
      </div>
    </div>
  );
}

export default function Long() {
  const { pid, refresh, project } = useApp(), karaoke = !!((project || {}).stats || {}).karaoke;
  useTitle("Video dài");
  useKeys("Khung video dài (bấm vào 1 video)", [["J / ↓", "Video kế tiếp"], ["K / ↑", "Video trước"], ["T", "Tải về + phân tích"], ["C", "Chép tiêu đề"], ["Esc", "Đóng"]]);
  const KEY = "rr-longui-" + pid;
  const [D, setD] = useState({ on: false, videos: [], channels: [] });
  const [loaded, setLoaded] = useState(false);
  const [UI, setUI] = useState(() => { try { return { kind: "top", sort: "auto", chan: "", ...JSON.parse(mem(KEY) || "{}"), q: "" }; } catch { return { kind: "top", sort: "auto", chan: "", q: "" }; } });
  const [pvId, setPvId] = useState(null);
  const [media, setMedia] = useState(null);
  const [ideas, setIdeas] = useState(null);
  // Clip karaoke 9:16 (22/11/2026): bật chế độ chọn → bấm thẻ để chọn nhiều video → Mở bàn cắt
  const [pickOn, setPickOn] = useState(false), [picked, setPicked] = useState([]);
  const [rights, setRights] = useState({});   // sổ bản quyền bài hát (23/11/2026): nhãn © trên thẻ MV
  // Bàn cắt có đường dẫn riêng (?desk=1): F5 vẫn ở bàn cắt, nút Back của trình duyệt đóng bàn cắt. Danh sách video lưu ở máy chủ nên tải lại không mất.
  const [sp, setSp] = useSearchParams(), desk = sp.get("desk") === "1";
  const setDesk = on => setSp(q => { const n = new URLSearchParams(q); if (on) n.set("desk", "1"); else n.delete("desk"); return n; });
  const sig = useRef(""), timer = useRef(0);

  // đổi dự án: nạp lại lựa chọn đã nhớ
  useEffect(() => { try { setUI({ kind: "top", sort: "auto", chan: "", ...JSON.parse(mem("rr-longui-" + pid) || "{}"), q: "" }); } catch {} setPvId(null); sig.current = ""; setLoaded(false); }, [pid]);
  const upd = patch => setUI(u => { const n = { ...u, ...patch }; const { q, ...keep } = n; mem(KEY, JSON.stringify(keep)); return n; });

  // Hỏi lại máy chủ: 3 giây khi đang quét / tải, 30 giây khi rảnh
  const load = useCallback(async () => {
    const d = await api("/api/long?" + pq(pid));
    if (!d || d.error || !d.videos) return;
    const s = JSON.stringify(d); if (s !== sig.current) { sig.current = s; setD(d); }
    setLoaded(true);
    api("/api/rights?" + pq(pid)).then(r => { if (r && r.rights) setRights(r.rights); });
    const busy = d.channels.some(c => c.scan && (c.scan.state === "running" || c.scan.state === "queued")) || d.videos.some(v => v.dl);
    clearTimeout(timer.current); timer.current = setTimeout(load, busy ? 3000 : 30000);
  }, [pid]);
  useEffect(() => { load(); return () => clearTimeout(timer.current); }, [load]);
  useEffect(() => { const f = () => load(); addEventListener("rr-changed", f); return () => removeEventListener("rr-changed", f); }, [load]);
  const apply = d => { if (d && d.videos) { sig.current = JSON.stringify(d); setD(d); } };

  useEffect(() => {
    setIdeas(null);
    api("/api/ideas_note?" + pq(pid)).then(d => { if ((d.items || []).length) setIdeas(d); });
  }, [pid]);

  const chan = UI.chan && !D.channels.some(c => c.handle === UI.chan) ? "" : UI.chan;
  const LIST = useMemo(() => D.on ? filtered(D, { ...UI, chan }) : [], [D, UI, chan]);
  const pvI = pvId == null ? -1 : LIST.findIndex(v => v.id === pvId);
  const pv = pvI >= 0 ? LIST[pvI] : null;
  useEffect(() => { if (pvId != null && !pv) { setPvId(null); setMedia(null); } }, [pvId, pv]);

  const open = v => { setPvId(v.id); setMedia({ id: v.id, file: v.file, thumb: v.thumb }); };
  const close = () => { setPvId(null); setMedia(null); };

  const del = async v => {
    if (!await ask({ title: "Xoá video này khỏi trang?", html: "<p>Lần quét sau sẽ không đưa lại." + (v.file ? " File MP4 đã tải được dời vào data/.trash." : "") + "</p>", yes: "Xoá", danger: true })) return;
    const r = await api(`/api/long_del?${pq(pid)}&h=${encodeURIComponent(v.handle)}&id=${encodeURIComponent(v.id)}`, true); if (r.error) return toast(r.error, { err: true });
    // đang mở video vừa xoá thì sang video kế (giữ vị trí như bản cũ)
    if (pvId === v.id) {
      const nl = filtered(r, { ...UI, chan }), i = Math.min(pvI, nl.length - 1);
      if (i >= 0 && nl[i]) open(nl[i]); else close();
    }
    apply(r); toast("Đã xoá · lần quét sau không đưa lại");
  };
  const act = async (a, v) => {
    if (!v) return;
    if (a === "lyric") { close(); setPicked([v]); setDesk(true); return; }   // nút trong khung xem: đưa thẳng video này vào Bàn cắt
    if (a === "copy") { try { await navigator.clipboard.writeText(v.title); toast("Đã chép tiêu đề"); } catch { toast("Trình duyệt không cho chép"); } }
    if (a === "dl") {
      const r = await api(`/api/long_dl?${pq(pid)}&td=1&h=${encodeURIComponent(v.handle)}&id=${encodeURIComponent(v.id)}`, true);
      if (r.error) return toast(r.error, { err: true });
      toast("Đã xếp việc tải + phân tích · khoảng 5 phút, xong sẽ hiện nút “Xem bản mổ xẻ”"); apply(r);
      clearTimeout(timer.current); timer.current = setTimeout(load, 3000);
    }
    if (a === "del") del(v);
  };

  // Phím trong khung xem video
  const st = useRef(); st.current = { pv, pvI, LIST, act };
  useEffect(() => {
    const k = e => {
      const { pv, pvI, LIST, act } = st.current;
      if (!pv || typing(document.activeElement)) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") { e.preventDefault(); if (pvI < LIST.length - 1) open(LIST[pvI + 1]); }
      else if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") { e.preventDefault(); if (pvI > 0) open(LIST[pvI - 1]); }
      else if (e.metaKey || e.ctrlKey || e.altKey) return;
      else if (e.key.toLowerCase() === "t") { if (!pv.teardown && !pv.dl) act("dl", pv); }
      else if (e.key.toLowerCase() === "c") act("copy", pv);
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);

  const turnOn = async e => {
    const b = e.currentTarget; b.disabled = true;
    const r = await api(`/api/long_opt?${pq(pid)}&on=1`, true); if (r.error) { b.disabled = false; return toast(r.error, { err: true }); }
    toast(r.queued ? `Đã bật · đang quét ${r.queued} kênh YouTube` : "Đã bật video dài"); load(); refresh();
  };
  // 03/12 (anh): 2 cách lấy video dài: quét kênh đối thủ, hoặc dán link từng video (1:1)
  const addLinks = async () => {
    const t = await ask({ title: "Thêm video dài", html: "<p>Dán 1 hoặc nhiều link YouTube. Máy lấy tiêu đề, lượt xem rồi tải video về.</p>", input: "", placeholder: "https://www.youtube.com/watch?v=…  https://youtu.be/…", yes: "Thêm" });
    if (!t || !t.trim()) return;
    const r = await api(`/api/long_add?${pq(pid)}`, { text: t });
    if (r.error) return toast(r.error, { err: true });
    toast(`Đang thêm ${r.n} video · xong hiện ở mục Tự thêm`); upd({ kind: "link" }); setTimeout(load, 4000); setTimeout(load, 15000);
  };
  const has = D.on && (D.channels.length > 0 || D.videos.length > 0);
  const inChan = D.videos.filter(v => !chan || v.handle === chan);
  const cnt = { top: inChan.filter(v => v.top).length, latest: inChan.filter(v => v.latest).length, link: inChan.filter(v => v.link).length, file: inChan.filter(v => v.file).length, all: inChan.length };
  const busy = D.channels.filter(c => c.scan && (c.scan.state === "running" || c.scan.state === "queued")).length, dl = D.videos.filter(v => v.dl).length;
  const nm = c => c ? chanName(c) : "", byH = Object.fromEntries(D.channels.map(c => [c.handle, nm(c)]));
  const strip = [busy ? <button key="b" type="button" className="gb-chip" onClick={openComp}>Đang quét {busy} kênh</button> : null, dl ? <span key="d">Đang tải {dl} video</span> : null].filter(Boolean);
  const md = x => esc(x).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const openIdeas = ideas ? ideas.items.filter(x => x.status !== "xong") : [];

  return (
    <div className="pg-long">
      <Bar strip={strip.length ? strip : null} chips={!has ? [] : [chan && { label: nm(D.channels.find(c => c.handle === chan)), clear: () => upd({ chan: "" }) }, UI.sort !== "auto" && { label: (SORTS.find(x => x[0] === UI.sort) || [])[1], clear: () => upd({ sort: "auto" }) }]}>
        {has ? <Seg label="Loại video" value={UI.kind} onChange={k => upd({ kind: k })} items={KINDS.map(([v, l]) => [v, l, cnt[v]])} /> : <span style={{ flex: 1 }} />}
        {has && <Find value={UI.q} onChange={q => upd({ q })} placeholder="Tìm video" />}
        {has && <Loc on={!!chan || UI.sort !== "auto"} onReset={() => upd({ chan: "", sort: "auto" })}>
          <Sel label="Kênh" value={chan} onChange={v => upd({ chan: v })} options={[["", `Tất cả (${D.channels.length})`], ...D.channels.map(c => [c.handle, `${nm(c)} · ${D.videos.filter(v => v.handle === c.handle).length} video`])]} />
          <Sel label="Sắp xếp" value={UI.sort} onChange={v => upd({ sort: v })} options={SORTS} />
        </Loc>}
        {has && karaoke && <Btn title="Chọn nhiều video để cắt clip dọc kèm lời karaoke" onClick={() => { setPickOn(o => !o); setPicked([]); }}>{pickOn ? "Thôi chọn" : "Chọn để cắt"}</Btn>}
        <Btn k="comp" onClick={openComp}>Đối thủ <i>{D.on ? D.channels.length : ""}</i></Btn>
        <Btn main k="plus" title="Dán link từng video YouTube, không cần thêm cả kênh" onClick={addLinks}>Thêm video</Btn>
      </Bar>
      {ideas && <details id="ideas"><summary>Ý tưởng chưa làm <i>{openIdeas.length}</i></summary>
        <div>{ideas.items.map((x, i) => <div key={i} className="it"><b>{x.title}</b><span className="st">{x.status}</span>{x.date && <span className="meta"> · ghi {x.date}</span>}
          <ul>{x.lines.map((l, j) => <li key={j} dangerouslySetInnerHTML={{ __html: md(l.replace(/^- /, "")) }} />)}</ul></div>)}</div></details>}
      <main>
        <div className="grid">{LIST.map(v => (
          <div key={v.handle + "/" + v.id} className={"card" + (pickOn && picked.some(x => x.id === v.id) ? " picked" : "")} onClick={() => pickOn ? setPicked(P => P.some(x => x.id === v.id) ? P.filter(x => x.id !== v.id) : [...P, v]) : open(v)}>
            {pickOn && <span className="pick">{picked.some(x => x.id === v.id) ? "✓" : ""}</span>}
            <div className="ph">{v.thumb && <img loading="lazy" src={abs(v.thumb)} alt="" />}
              {chan && UI.kind === "top" && v.rank ? <span className="bdg r">#{v.rank}</span> : v.outlier >= 2 ? <span className="bdg r" title="Lượt xem so với mức thường thấy của kênh">{x1(v.outlier)}x</span> : null}
              {v.dl ? <span className="bdg f run">{v.dl === "running" ? "Đang tải" : "Chờ tải"}</span> : v.file ? UI.kind === "file" ? null : <span className="bdg f">Đã tải</span> : v.dl_error ? <span className="bdg f err">Tải lỗi</span> : null}
              {v.teardown && <a className="bdg td" href={tdUrl(v.id)} target="_blank" rel="noopener" onClick={e => e.stopPropagation()}>Xem bản mổ xẻ</a>}
              <span className="bdg d">{dur(v.duration)}</span>
              <button className="trash" aria-label="Xoá video" title="Xoá video này · lần quét sau không đưa lại" onClick={e => { e.stopPropagation(); del(v); }}><Icon k="trash" /></button></div>
            <div className="cb"><div className="tt">{v.title}</div>
              <div className="sm"><span className="kn1">{v.link ? v.chan_name || "Tự thêm" : byH[v.handle] || "@" + v.handle}</span><span><b>{num(v.views)}</b> xem</span><span>{day(v.ts)}</span>{rights[v.id] && <RightsBadge e={rights[v.id]} small />}</div></div>
          </div>))}
        </div>
        {loaded && (!D.on ? <div className="empty"><h2>Chưa lấy video dài cho dự án này</h2>Bật lên thì máy lấy video nhiều xem và mới nhất của các kênh YouTube đối thủ.<br /><br /><button className="btn" onClick={turnOn}>Bật video dài</button></div>
          : !D.channels.length ? <div className="empty"><h2>Chưa có kênh YouTube nào</h2>Thêm kênh để máy tự lấy video, hoặc dán link từng video.<br /><br /><button className="btn" type="button" onClick={openComp}>Thêm kênh</button> <button className="btn ghost" type="button" onClick={addLinks}>Thêm video</button></div>
          : !LIST.length ? <div className="empty">{busy ? "Đang quét, video sẽ hiện ở đây sau ít phút…" : "Không có video nào khớp bộ lọc."}</div> : null)}
      </main>
      {pv && <Preview v={pv} media={media} onClose={close} act={act} />}
      {pickOn && <div className="pickbar"><b>Đã chọn {picked.length} video</b><span>bấm thẻ để chọn / bỏ</span>
        <button className="btn" disabled={!picked.length} onClick={() => setDesk(true)}>Mở bàn cắt</button></div>}
      {desk && <LyricDesk pid={pid} videos={D.videos} pick={picked} onClose={() => { setDesk(false); setPickOn(false); setPicked([]); load(); }} />}
    </div>
  );
}
