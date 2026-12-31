// Trang Kết nối tài khoản (trang chung): tài khoản Composio của Growth Engine, Trang Facebook / kênh YouTube đăng được.
// Chuyển từ tools/connect.html (22/11/2026). Tự đọc lại 20 giây một lần (tab ẩn 60 giây, đang chờ cấp quyền 4 giây).
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useApp, useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import { NoiCong, useCong } from "../shell/kenh.jsx";
import "../shell/ai.css";
import Noi from "./connect/Noi.jsx";
import "./connect.css";

const ST = { ACTIVE: ["Dùng được", "ok"], INITIATED: ["Chờ bạn cấp quyền", "wait"], INITIALIZING: ["Chờ bạn cấp quyền", "wait"], EXPIRED: ["Hết hạn", "bad"], FAILED: ["Lỗi", "bad"], INACTIVE: ["Đã tắt", "bad"] };
const stOf = a => ST[a.status] || [a.status || "?", ""];
const accName = a => a.alias || a.name || a.word_id || a.id;
function appState(app) {
  const ac = app.accounts || [];
  if (ac.some(a => a.status === "ACTIVE")) return ["Đã kết nối", "ok"];
  if (ac.some(a => stOf(a)[1] === "wait")) return ["Chờ bạn cấp quyền", "wait"];
  if (ac.some(a => stOf(a)[1] === "bad")) return ["Cần kết nối lại", "bad"];
  return ["Chưa kết nối", ""];
}
// Tin nhắn dưới thẻ: chữ thường hoặc kèm link cấp quyền
const Msg = ({ m, id }) => <div className={"msg" + (m && m.bad ? " bad" : "")} id={id}>{m && m.text}{m && m.url && <> Tab không bật thì <a href={m.url} target="_blank" rel="noreferrer">mở link này</a>.</>}</div>;

// Ngắt kết nối: bấm 2 lần (lần đầu nút đổi thành "Bấm lần nữa để ngắt", tự trở lại sau 4 giây)
function OffBtn({ a, onOff }) {
  const [st, setSt] = useState("");   // "" | sure | busy
  useEffect(() => { if (st !== "sure") return; const t = setTimeout(() => setSt(""), 4000); return () => clearTimeout(t); }, [st]);
  return <button className={"off" + (st ? " sure" : "")} disabled={st === "busy"} title="Ngắt kết nối tài khoản này với Growth Engine"
    onClick={async () => { if (!st) return setSt("sure"); if (st !== "sure") return; setSt("busy"); if (!(await onOff(a.id, accName(a)))) setSt(""); }}>
    {st === "sure" ? "Bấm lần nữa để ngắt" : st === "busy" ? "Đang ngắt…" : "Ngắt kết nối"}</button>;
}

// Tài khoản Instagram / TikTok (tools/dist.py). TikTok: nói rõ ứng dụng có được đăng công khai không.
function DistAcc({ slug }) {
  const [A, setA] = useState(null), ig = slug === "instagram";
  useEffect(() => { let dead = false; api("/api/dist_accounts").then(r => { if (!dead) setA(r.error ? { errors: [r.error] } : r); }); return () => { dead = true; }; }, []);
  if (!A) return <div className="pages"><div className="meta">Đang đọc tài khoản…</div></div>;
  const L = A[ig ? "ig" : "tt"] || [], err = (A.errors || []).filter(e => e.toLowerCase().startsWith(slug));
  return <div className="pages"><div className="ph">{L.length} tài khoản</div>
    {L.map(x => <div className="pg" key={x.account}><span>{x.name}</span><em>{ig ? x.kind : (x.privacy || []).includes("PUBLIC_TO_EVERYONE") ? "đăng công khai được" : "chưa được đăng công khai"}</em></div>)}
    {err.length > 0 && <div className="meta" style={{ color: "var(--v-bad)" }}>{err.join(" · ").slice(0, 220)}</div>}
  </div>;
}

function Pages({ slug, TG, reload }) {
  if (slug === "instagram" || slug === "tiktok") return <DistAcc slug={slug} />;
  const fb = slug === "facebook";
  if (!TG) return <div className="pages"><div className="meta">Đang đọc {fb ? "các Trang" : "kênh"} đã kết nối…</div></div>;
  const L = fb ? TG.fb || [] : TG.yt || [], use = (TG.use || {})[fb ? "fb" : "yt"] || {};
  const err = (TG.errors || []).filter(e => e.toLowerCase().startsWith(fb ? "facebook" : "youtube"));
  return <div className="pages"><div className="ph">{fb ? `${L.length} Trang đăng được` : `${L.length} kênh`} <a href="#" className="relo" title="Đọc lại" onClick={e => { e.preventDefault(); reload(); }}>↻</a></div>
    {L.map(x => { const id = fb ? x.id : x.account, u = use[id] || [];
      return <div className="pg" key={id + x.name}><span>{fb ? "📄" : "▶"} {x.name}</span>{u.length ? <em className="u">dự án: {u.join(", ")}</em> : <em>chưa gán dự án</em>}</div>; })}
    {err.length > 0 && <div className="meta" style={{ color: "var(--v-bad)" }}>{err.join(" · ").slice(0, 220)}</div>}
  </div>;
}

export default function Connect() {
  useTitle("Kết nối tài khoản", { noProject: true });
  const { projects } = useApp();
  const [D, setD] = useState(null);
  const [lost, setLost] = useState(false);
  const [at, setAt] = useState("");
  const [busyNote, setBusyNote] = useState("");
  const [MSG, setMSG] = useState({});        // slug → {text, url, bad, alias}
  const [TG, setTG] = useState(null);
  const [other, setOther] = useState("");
  const [otherMsg, setOtherMsg] = useState(null);
  const WAIT = useRef(new Set()), timer = useRef(0), tgBusy = useRef(false), alive = useRef(true), otherRef = useRef(null);

  const load = useCallback(async fresh => {
    const d = await api("/api/connect" + (fresh ? "?fresh=1" : ""));
    if (!alive.current) return;
    if (d.error) { setLost(true); } else {
      setLost(false); setD(d); setAt(new Date().toLocaleTimeString("vi-VN")); setBusyNote("");
      // app vừa xin link mà đã ACTIVE thì thôi chờ
      const all = [...(d.apps || []), ...(d.other || [])];
      for (const s of [...WAIT.current]) { const a = all.find(x => x.slug === s); if (a && a.accounts.some(x => x.status === "ACTIVE")) { WAIT.current.delete(s); setMSG(m => ({ ...m, [s]: { text: "Đã kết nối xong." } })); } }
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => load(WAIT.current.size > 0), WAIT.current.size ? 4000 : document.hidden ? 60000 : 20000);
  }, []);
  // Trang Facebook / kênh YouTube mà tài khoản đã kết nối quản lý (đọc qua /api/sched_targets, chậm vài giây nên tải riêng)
  const loadTG = useCallback(async fresh => {
    if (tgBusy.current) return; tgBusy.current = true;
    const t = await api("/api/sched_targets" + (fresh ? "?fresh=1" : ""));
    tgBusy.current = false; if (!alive.current) return;
    setTG(t.error ? { fb: [], yt: [], errors: [t.error] } : t);
  }, []);
  useEffect(() => {
    alive.current = true; load(true); loadTG(true);
    const vis = () => { if (!document.hidden) load(true); };
    document.addEventListener("visibilitychange", vis);
    return () => { alive.current = false; clearTimeout(timer.current); document.removeEventListener("visibilitychange", vis); };
  }, [load, loadTG]);

  const setM = (slug, v) => setMSG(m => ({ ...m, [slug]: { ...(m[slug] || {}), ...v } }));
  // set: ghi tin vào thẻ app hoặc vào ô "App khác"
  async function link(slug, alias, toOther) {
    const set = v => toOther ? setOtherMsg(v) : setM(slug, { url: "", bad: false, ...v });
    const tab = window.open("about:blank", "_blank");   // mở tab ngay trong lúc bấm để trình duyệt không chặn popup
    set({ text: "Đang xin link cấp quyền…" });
    const r = await api(`/api/connect_link?toolkit=${encodeURIComponent(slug)}${alias ? "&alias=" + encodeURIComponent(alias) : ""}`, true);
    if (r.error) { if (tab) tab.close(); return set({ text: r.error === "Không gọi được máy chủ" ? "Không gọi được máy chủ." : r.error, bad: true }); }
    if (tab) tab.location = r.url;
    WAIT.current.add(r.toolkit);
    set({ text: "Cấp quyền trên tab vừa mở.", url: r.url });
    load(toOther);
  }
  async function disconnect(id, nm) {
    clearTimeout(timer.current);
    const r = await api("/api/connect_remove?id=" + encodeURIComponent(id), true);
    if (r.error) { toast(r.error, { err: true }); load(true); return false; }
    const msg = `Đã ngắt ${nm}.` + (r.used && r.used.length ? ` Hẹn giờ đăng của ${r.used.join(", ")} sẽ không chạy cho tới khi kết nối lại (bài đã hẹn trên ${r.toolkit === "youtube" ? "YouTube" : "Facebook"} vẫn giữ).` : "");
    setMSG(m => ({ ...m, [r.toolkit]: { text: msg } })); toast(msg, { ms: 8000 });
    load(true); return true;
  }
  async function clean(q) {
    setBusyNote("Đang dọn…");
    await api("/api/connect_clean" + (q ? "?" + q : ""), true);
    WAIT.current.clear(); setMSG({}); load(true);
  }
  const cong = useCong(() => load(true), null, !D || !!D.logged_in);
  const goOther = () => { const s = other.trim().toLowerCase(); if (!s) return otherRef.current && otherRef.current.focus(); link(s, "", true); };

  let head, groups = null;
  if (!D) head = <div className="note" id="head">Đang đọc trạng thái Composio…</div>;
  else if (!D.logged_in) head = <div id="head"><NoiCong cong={cong} /></div>;
  else {
    const all = [...D.apps, ...D.other], n = all.filter(a => a.accounts.some(x => x.status === "ACTIVE")).length, nPend = all.reduce((s, a) => s + a.accounts.filter(x => x.status !== "ACTIVE").length, 0);
    head = <div className="note" id="head"><b>{n} app đã kết nối</b> qua Composio, tổ chức <b>{D.org || ""}</b>. Bấm Kết nối ở app cần dùng, cấp quyền trên tab mới mở, trang này tự cập nhật. Muốn gỡ một tài khoản thì bấm <b>Ngắt kết nối</b> cạnh tài khoản đó.
      {nPend > 0 && <> Có {nPend} kết nối dở chưa cấp quyền xong: <button className="linkbtn" id="cleanall" onClick={() => clean("")}>dọn hết</button>.</>}</div>;
    const G = {};
    for (const a of all) (G[a.group] ??= []).push(a);
    groups = Object.entries(G).map(([g, as]) => <section key={g} style={{ marginBottom: 24 }}><h2>{g} <span>{as.filter(a => a.accounts.some(x => x.status === "ACTIVE")).length}/{as.length} đã kết nối</span></h2>
      <div className="grid">{as.map(app => <Card key={app.slug} app={app} m={MSG[app.slug] || {}} TG={TG}
        onAlias={v => setM(app.slug, { alias: v })} onGo={alias => link(app.slug, alias)} onRm={id => clean("id=" + encodeURIComponent(id))} onOff={disconnect}
        reloadTG={() => { setTG(null); load(); loadTG(true); }} />)}</div></section>);
  }
  return (
    <div className="pg-connect">
      <header><h1>Growth <b>Engine</b> · Kết nối tài khoản</h1>
        <span className="live"><i className={"dot" + (lost ? " off" : "")} id="dot" /><span id="live">{busyNote || (lost ? "Mất kết nối máy chủ (cổng 8765)" : at ? "Cập nhật " + at : "Đang tải…")}</span></span></header>
      <main>
        {head}
        {D && D.logged_in && <Noi projects={projects} TG={TG} onSaved={() => loadTG()} />}
        <div id="groups">{groups}</div>
        <section>
          <h2>App khác <span>bất kỳ app nào Composio hỗ trợ</span></h2>
          <div className="note">
            <div className="row">
              <input id="o-slug" ref={otherRef} value={other} onChange={e => setOther(e.target.value)} onKeyDown={e => { if (e.key === "Enter") goOther(); }}
                placeholder="Tên app trong Composio, vd: slack, supabase, github" style={{ flex: 1, minWidth: 220 }} />
              <button className="btn ghost" id="o-go" onClick={goOther}>Kết nối</button>
            </div>
            <Msg m={otherMsg} id="o-msg" />
          </div>
        </section>
      </main>
    </div>
  );
}

function Card({ app, m, TG, onAlias, onGo, onRm, onOff, reloadTG }) {
  const [lb, c] = appState(app), ac = app.accounts || [], has = ac.some(a => a.status === "ACTIVE");
  return <div className={"app" + (c === "ok" ? " on" : "")} data-slug={app.slug}>
    <div className="top"><span className="name">{app.name}</span><span className={"st " + c}>{lb}</span></div>
    <div className="use">{app.use}</div>
    {ac.length > 0 && <div className="accs">{ac.map(a => <div className="acc" key={a.id}><b>{accName(a)}</b><span className={"st " + stOf(a)[1]}>{stOf(a)[0]}</span>
      {a.status !== "ACTIVE" ? <button className="x" title="Gỡ kết nối dở này" onClick={() => onRm(a.id)}>×</button> : <OffBtn a={a} onOff={onOff} />}</div>)}</div>}
    {has && ["facebook", "youtube", "instagram", "tiktok"].includes(app.slug) && <Pages slug={app.slug} TG={TG} reload={reloadTG} />}
    <div className="acts">
      {has && <input className="alias" placeholder="Tên gợi nhớ cho tài khoản thứ hai" value={m.alias || ""} onChange={e => onAlias(e.target.value)} />}
      <button className={"btn " + (has ? "ghost" : "")} onClick={() => onGo(has ? (m.alias || "").trim() : "")}>{has ? "+ Thêm tài khoản" : c === "wait" ? "Mở lại trang cấp quyền" : c === "bad" ? "Kết nối lại" : "Kết nối"}</button>
    </div>
    <Msg m={m} />
  </div>;
}
