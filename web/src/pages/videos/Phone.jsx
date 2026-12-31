// Khung "Xem như điện thoại": cột trái (số thứ tự, Facebook↔YouTube, vùng an toàn, ẩn giao diện, tiếng, khung SO VỚI) ·
// giữa là iPhone giả lướt dọc như Reels/Shorts · phải là bảng làm việc 5 bước (Làm bài · Duyệt & sửa · Đăng · Phân tích · Tệp).
// Danh sách lướt chụp lúc mở; đổi "Bản của mình ↔ Video mẫu" = mở lại khung (như bản cũ).
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, mem } from "../../lib/api.js";
import { useChatCtx } from "../../lib/app.jsx";
import { errText, eta, restartServer, toast } from "../../lib/toast.js";
import { askV } from "./Ask.jsx";
import { useV } from "./ctx.js";
import { IC, ICO, Kbd } from "./icons.jsx";
import { LABEL, KEYMEAN, PLANK, accName, audioLabel, cl, date, fmt, gateOpen, hookFrameKeys, isPlan, isTyping, stageKeys, isEp, named } from "./util.js";
import { ActPane, AnaPane, FilesPane } from "./Panes.jsx";
import RevPane from "./RevPane.jsx";
import PubPane from "./PubPane.jsx";
import { PIC, PNAME } from "../../lib/platIcons.jsx";
import { esc } from "../../lib/api.js";

const clip = (key, s, vers) => cl(key, `${key}_clone.mp4?v=${(s || {}).cur_md5 || ""}-${(vers || []).length}`);
const film = (key, s) => cl(key, `film.html?v=${(s || {}).cur_md5 || ""}`);
const slugName = nm => nm.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
const memOn = k => !!mem(k);

export default function Phone({ phone }) {
  const V = useV();
  const { DATA, STATE, LIVE, STAT, pid, projects, PH, refreshState, oops, act, poll, reelUsed, reelDel, openPhone, closePhone, refresh, SR } = V;
  const { keys, src, mine } = phone;
  const root = useRef(null), feed = useRef(null), vids = useRef({}), secs = useRef({});
  const [ai, setAi] = useState(phone.start);
  const [loadedSet, setLoadedSet] = useState(() => new Set());
  const [stamps, setStamps] = useState({});
  const [muted, setMuted] = useState(PH.current.muted);
  const [ear, setEar] = useState(false);
  const [skin, setSkinS] = useState(() => mem("rr-pkp") || "fb");
  const [clean, setClean] = useState(() => memOn("rr-clean"));
  const [safe, setSafe] = useState(() => memOn("rr-safe"));
  const [dtab, setDtabS] = useState(() => sessionStorage.getItem("rr-dtab") || "act");
  const [verOf, setVerOf] = useState({});
  const [cmp, setCmpS] = useState(PH.current.cmp);
  const [pk, setPk] = useState(null);
  const [caps, setCaps] = useState({});
  const [content, setContent] = useState({});
  const [fit, setFit] = useState({ k: 1, narrow: false });
  const revApi = useRef({}), kitApi = useRef(null), kitLater = useRef("");
  const setDtab = t => { setDtabS(t); try { sessionStorage.setItem("rr-dtab", t); } catch {} };
  const setSkin = p => { setSkinS(p); mem("rr-pkp", p); };
  const setCmp = c => { PH.current.cmp = c; setCmpS(c); };
  // 03/12: tra theo bảng (trước tìm tuần tự 11k video cho từng reel → bấm D xoá đứng hình ~1 giây)
  const vMap = useMemo(() => new Map(DATA.videos.map(x => [x.key, x])), [DATA.videos]);
  const vByKey = k => vMap.get(k);
  const list = keys.map(vByKey).filter(Boolean);
  const key = keys[ai], v = vByKey(key);
  const s = LIVE ? (STATE[key] || {}) : {};
  const getVid = useCallback(() => vids.current[PH.current.key], []);

  // ---------- cỡ iPhone: vẽ đúng 393×852 pt rồi scale cả khối (--k); hẹp (vd đang mở chat): ẩn cột trái
  useLayoutEffect(() => {
    const f = () => { const P = root.current, W = (P && P.clientWidth) || innerWidth, narrow = W < 1320 && W >= 900;
      const k = Math.min((innerHeight - 32) / 876, 1.05, W < 900 ? (W - 8) / 417 : 9, narrow ? Math.max(0.5, (W - Math.min(470, W * 0.45) - 32 - 48) / 417) : 9);
      setFit({ k: +k.toFixed(4), narrow }); };
    f(); addEventListener("resize", f); return () => removeEventListener("resize", f);
  }, []);
  useLayoutEffect(() => { if (feed.current) feed.current.scrollTop = phone.start * feed.current.clientHeight; }, []);
  // reel hiện ≥70% trong feed = reel đang xem
  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setAi(+e.target.dataset.i); }), { root: feed.current, threshold: .7 });
    Object.values(secs.current).forEach(x => x && io.observe(x));
    secs.io = io;   // 03/12: reel đổi khung rỗng ↔ đầy đủ là thẻ mới → tự đăng ký lại (thiếu cái này lướt xong bị kẹt reel cũ)
    return () => { io.disconnect(); secs.io = null; };
  }, []);
  // ---------- sang reel khác: nạp video ±1, dừng các reel khác, phát từ đầu, ghi #p=<key> trên URL, hỏi trạng thái mới
  useEffect(() => {
    if (!key) return;
    setLoadedSet(o => { const n = new Set(o); [ai - 1, ai, ai + 1].forEach(j => keys[j] && n.add(keys[j])); return n; });
    setStamps(o => { const n = {}; [ai - 1, ai, ai + 1].forEach(j => { const k2 = keys[j]; if (k2) n[k2] = j === ai || !o[k2] ? Date.now() + j : o[k2]; }); return n; });
    PH.current.key = key; setEar(false);
    history.replaceState(history.state, "", location.pathname + location.search + "#p=" + encodeURIComponent(key));
    if (LIVE) refreshState([key]).then(() => poll());
    // sang reel khác: tự mở đúng bước reel đó đang ở
    if (LIVE && PH.current.stageKey !== key) { PH.current.stageKey = key; const s0 = SR.current[key] || {};
      if (!["ana", "files"].includes(dtab)) setDtab(new URLSearchParams(location.search).get("tab") || (!s0.rendered ? "act" : s0.used || s0.approved ? "pub" : "rev")); }
  }, [ai]);
  useEffect(() => {   // phát reel đang xem (sau khi src đã gắn)
    Object.entries(vids.current).forEach(([k2, x]) => { if (x && k2 !== key) x.pause(); });
    const x = vids.current[key]; if (!x) return;
    x.muted = muted || ear; x.currentTime = 0; x.playbackRate = PH.current.rate || 1; x.play().catch(e => { if (e && e.name === "NotAllowedError" && !x.muted) { x.muted = true; setMuted(true); x.play().catch(() => {}); } });   // trình duyệt chặn phát có tiếng (chưa bấm gì) → tắt tiếng để vẫn chạy, anh bấm M
    const o = root.current && root.current.querySelector("#phother"); if (o) { o.currentTime = 0; o.play().catch(() => {}); }
  }, [ai, loadedSet.has(key)]);
  useEffect(() => { Object.entries(vids.current).forEach(([k2, x]) => { if (x) x.muted = muted || (ear && k2 === key); }); PH.current.muted = muted; localStorage.setItem("rr-ph-muted", muted ? "1" : "0"); }, [muted, ear]);
  useEffect(() => { PH.current.ear = ear; }, [ear]);
  // caption trên máy: bản của mình lấy caption.txt / mô tả gợi ý, video mẫu lấy caption gốc
  useEffect(() => { if (!v || caps[key] !== undefined) return; (async () => { let t = "";
    if (mine[key]) { try { const r = await fetch(cl(key, "caption.txt")); if (r.ok) t = (await r.text()).trim(); } catch {}
      if (!t) { try { const c = await fetch(cl(key, "content.json")).then(r => r.json()); t = (c.story || {}).mo_ta || ""; } catch {} } }
    setCaps(o => ({ ...o, [key]: t || v.caption || "" })); })(); }, [key]);
  useEffect(() => { if (LIVE && s.extracted && content[key] === undefined) fetch(cl(key, `content.json?ts=${Date.now()}`)).then(r => r.json()).then(c => setContent(o => ({ ...o, [key]: c }))).catch(() => setContent(o => ({ ...o, [key]: null }))); }, [key, s.extracted]);
  // video vừa dựng xong / bị huỷ: mở lại khung đúng bản
  useEffect(() => { if (v && LIVE && !!mine[key] !== (src === "clone" && !!s.cloned)) openPhone(key, src); }, [s.cloned]);
  useEffect(() => { if (s.running) poll(); }, [s.running]);
  useChatCtx(() => key ? { key, tab: dtab } : null);   // khung chat biết anh đang mở video nào

  const mineOn = k2 => !!mine[k2];
  const vers = s.versions || [];
  const curN = Math.max(0, ...vers.filter(x => x.film_md5 === s.cur_md5).map(x => x.n));
  const busy = !!s.running, err = s.step === "error", pct = Math.round((s.pct || 0) * 100);
  const goNext = () => feed.current && feed.current.scrollBy({ top: feed.current.clientHeight, behavior: "smooth" });

  // ---------- thao tác riêng của khung điện thoại
  const phSwap = to => {   // đổi bản trên điện thoại (nút "Trên điện thoại" hoặc phím S), giữ nguyên video đang xem
    to = to || (src === "clone" ? "goc" : "clone"); if (to === src || !v) return;
    if (to === "clone" && !(SR.current[key] || {}).cloned) return toast("Video này chưa có bản của mình · bấm ⏎ để dựng");
    if (to === "goc" && !v.file) return toast("Bài này không có video mẫu");
    openPhone(key, to);
  };
  const see = n => { const m = vers.find(x => x.n === n); if (!m || !m.mp4) return; setVerOf(o => ({ ...o, [key]: n })); setTimeout(() => { const x = vids.current[key]; x && x.play().catch(() => {}); }, 30); };
  const cmpVer = n => { if (n == null) return setCmp(null); setCmp({ key, n }); if (src !== "clone") return openPhone(key, "clone"); toast(`Khung bên trái đang phát v${n} · bấm R để phát cả hai từ đầu`); };
  const reelOk = async function ok(k2, on, quiet) {
    if (on && !quiet) { const s2 = SR.current[k2] || {}, left = gateOpen(k2, s2);
      if (left.length && !(await askV({ title: `Còn ${left.length} điểm máy soát chưa xem, vẫn duyệt?`, yes: "Vẫn duyệt", keys: ["a"],
        html: `<ul>${left.slice(0, 5).map(i => `<li>${esc(s2.gate.issues[i].text)}</li>`).join("")}${left.length > 5 ? `<li>… và ${left.length - 5} điểm nữa</li>` : ""}</ul>`,
        note: "Bấm Huỷ để quay lại xem từng điểm (bấm vào điểm là tua tới chỗ đó, tick khi đã xem)." }))) return; }
    const r = await api(`/api/approve?key=${encodeURIComponent(k2)}&v=${on ? 1 : 0}`, true);
    if (r.error) return oops(r.error);
    await refreshState([k2]); refresh();
    const undo = quiet ? {} : { action: ["Hoàn tác", () => ok(k2, !on, true)], ms: 10000 };
    const i = keys.indexOf(k2);
    if (on && STAT === "review" && i >= 0 && i < keys.length - 1) { toast("Đã duyệt · sang video kế", undo); return goNext(); }   // đang duyệt cả hàng: sang video kế
    if (!quiet) toast(on ? "Đã duyệt · video sang Chờ đăng" : "Đã bỏ duyệt · video về Chờ duyệt", undo);
    if (on) setDtab("pub");
  };
  const retry = async b => { b.disabled = true; const r = await api(`/api/retry?key=${encodeURIComponent(key)}`, true);
    if (r.error) { b.disabled = false; return oops(r.error); } toast("Đã chạy lại"); await refreshState([key]); poll(); };

  // ---------- phím tắt khung điện thoại (bố cục theo tay anh chốt): A S D F quyết định · Q W E R T xem · J K lướt · M N tiếng · P đăng
  const KR = useRef(); KR.current = { key, s, dtab, LIVE, phSwap, reelDel, reelUsed, closePhone, setDtab, setMuted, setSkin, skin };
  // T / P / C làm ở Bộ đăng: đang ở bước khác thì sang bước Đăng rồi làm tiếp khi chữ đã mở
  const kitDo = f => { if (KR.current.dtab === "pub" && kitApi.current) return kitApi.current[f](); kitLater.current = f === "mark" ? "" : f; setDtab("pub"); };
  KR.current.kitDo = kitDo;
  useEffect(() => { const f = kitLater.current; if (f && dtab === "pub" && kitApi.current) { kitLater.current = ""; kitApi.current.later(f); } });
  useEffect(() => {
    const h = e => {
      const R = KR.current, F = feed.current, P = root.current; if (!F || !P) return;
      if (isTyping(document.activeElement)) { if (e.key === "Escape") document.activeElement.blur(); return; }
      if (document.activeElement && document.activeElement.type === "range" && /^Arrow/.test(e.key)) return;   // ← → trên thanh tua vẫn để tua
      if (e.metaKey || e.ctrlKey || e.altKey) return;   // ⌘K… để lớp phím chung lo
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const tabTo = t => { if (R.dtab !== t) R.setDtab(t); };
      const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (k === "ArrowDown" || k === "j") { stop(); F.scrollBy({ top: F.clientHeight, behavior: "smooth" }); return; }
      if (k === "ArrowUp" || k === "k") { stop(); F.scrollBy({ top: -F.clientHeight, behavior: "smooth" }); return; }
      if (k === "m") R.setMuted(m => !m);
      if (/^[1-5]$/.test(k)) { const b = P.querySelectorAll("#ptabs button")[+k - 1]; if (b) { e.preventDefault(); b.click(); } return; }
      const S = R.LIVE && R.key ? (R.s || {}) : {}, G = stageKeys(S, R.LIVE), can = x => G.keys.includes(x) || (x === "p" && G.keys.includes("u"));
      const clickId = sel => { const b = P.querySelector(sel); if (b && !b.disabled) { stop(); b.click(); return true; } return false; };
      if (k === "q") { stop(); const o = Object.keys(PNAME); R.setSkin(o[(o.indexOf(R.skin) + 1) % o.length]); return; }
      if (k === "w" && clickId("#phsafe")) return;
      if (k === "e" && clickId("#phclean")) return;
      if (k === "n" && clickId("#phear")) return;
      if (k === "r" && clickId("#phsync")) return;
      if (k === "s" && R.key) { e.preventDefault(); R.phSwap(); return; }
      if (k === "d" && R.key && R.LIVE) { stop(); R.reelDel(R.key); return; }
      if (k === "a" && can("a")) { e.preventDefault(); const ok = P.querySelector("#ppane #b-ok"); if (R.dtab === "rev" && ok && !ok.disabled) ok.click(); else tabTo("rev"); return; }
      if (k === "f" && can("f")) { e.preventDefault(); tabTo("rev"); setTimeout(() => { const b = P.querySelector("#ppane #b-no"); if (b && !b.disabled) b.click(); else revApi.current.focus && revApi.current.focus(); }, 30); return; }
      if (k === "t" && can("t")) { e.preventDefault(); R.kitDo("get"); return; }
      if (k === "c" && can("t")) { e.preventDefault(); R.kitDo("copy"); return; }
      if (k === "p" && can("p")) { e.preventDefault(); S.used ? R.reelUsed(R.key, false) : R.kitDo("mark"); return; }
      if (e.key === "Enter" && !e.shiftKey && !/BUTTON|A|SUMMARY/.test(document.activeElement.tagName) && G.enter && !S.running) {
        const w = G.enter[1]; stop();
        if (w === "rev") tabTo("rev"); else if (w === "t") R.kitDo("get"); else { tabTo("act"); setTimeout(() => { const b = P.querySelector("#ppane .hero .btn.go:not([disabled])"); if (!b) return; b.click();
          // 03/12 (anh): Enter = dựng → việc chạy nền, tự lướt sang reel kế (không có hộp hỏi lại nào đang mở)
          setTimeout(() => { if (!document.querySelector(".ask-ov, .rr-ask, [role=dialog]")) F.scrollBy({ top: F.clientHeight, behavior: "smooth" }); }, 400); }, 30); }
        return; }
      if (e.key === "Escape") { e.stopImmediatePropagation(); R.closePhone(); }
    };
    document.addEventListener("keydown", h, true); return () => document.removeEventListener("keydown", h, true);
  }, []);

  if (!v) return null;
  const a = DATA.accounts[v.account] || {};
  const channel = ((projects || []).find(p => p.id === pid) || {}).channel || "Minh và Kẻ Thì Thầm";
  const tabs = LIVE ? [["act", "Làm bài"], ["rev", "Duyệt & sửa"], ["pub", "Đăng"], ["ana", "Phân tích"], ["files", "Tệp"]] : [["ana", "Thông tin"]];
  const DT = tabs.some(t => t[0] === dtab) ? dtab : tabs[0][0];
  const stg = { act: [s.rendered, busy && !/fix/.test(s.step || "")], rev: [!!(s.approved || s.used), busy && /fix/.test(s.step || "")], pub: [!!s.used, false] };
  const G = stageKeys(s, LIVE);
  const hint = [G.enter && !s.running ? <><kbd>⏎</kbd> {G.enter[0]}</> : null, ...G.keys.map(k => <><kbd>{k === "u" ? "P" : k.toUpperCase()}</kbd> {KEYMEAN[k]}</>), s.cloned ? <><kbd>S</kbd> đổi mẫu ↔ của mình</> : null, <><kbd>J</kbd><kbd>K</kbd> lướt</>, <><kbd>?</kbd> mọi phím</>].filter(Boolean);
  const ver = verOf[key] || 0;
  const pkP = DT === "pub" && pk && pk.has && pk.plats ? pk.plats[skin] : null, pkT = pkP ? pkP.fields[0].text : "";
  const pubCap = pkT ? { head: pkT.split("\n")[0], body: skin === "yt" ? "" : pkT.split("\n").slice(1).join("\n").trim() } : null;
  const E = err ? errText(s.msg) : null;

  return (
    <div id="phone" ref={root} className={"open" + (fit.narrow ? " narrow" : "")}>
      <div className="phwrap">
        <div className="phside">
          <div id="phinfo" className="phinfo"><b>{ai + 1} / {list.length}</b><div className="meta">Tim / bình luận / chia sẻ trên máy là số của video mẫu</div></div>
          <div className="phctl">
            <div className="pk-sw sm">{Object.keys(PNAME).map(p => { const I = PIC[p]; return <button key={p} data-skin={p} className={skin === p ? "on" : ""} title={`Xem chữ như trên ${PNAME[p]} (phím Q đổi vòng)${p === "ig" || p === "tt" ? " · khung máy vẽ gần đúng theo Reels" : ""}`} onClick={() => setSkin(p)}><I />{PNAME[p]}{p === "fb" && <Kbd k="Q" />}</button>; })}</div>
            <div className="phtools">
              <button id="phsafe" className={safe ? "act" : ""} title="Tô đỏ chỗ bị nút, caption của app che và phần mép bị cắt (W)" onClick={() => { setSafe(!safe); mem("rr-safe", !safe ? "1" : ""); }}><ICO.safe /><span>Vùng an toàn</span><Kbd k="W" /></button>
              <button id="phclean" className={clean ? "act" : ""} title="Ẩn nút và chữ của app, xem trọn khung 9:16 (E)" onClick={() => { setClean(!clean); mem("rr-clean", !clean ? "1" : ""); }}><ICO.eye /><span>Ẩn giao diện</span><Kbd k="E" /></button>
              <button id="phsnd" className={!muted ? "act" : ""} title="Bật / tắt tiếng (M)" onClick={() => setMuted(!muted)}>{muted ? <ICO.mute /> : <ICO.snd />}<span>{muted ? "Tiếng tắt" : "Tiếng bật"}</span><Kbd k="M" /></button>
            </div>
          </div>
          <Compare key={key + "|" + JSON.stringify([s.cur_md5, vers.length, src, busy, s.cloned, s.rendered, cmp && cmp.key === key && cmp.n])} {...{ v, s, vers, busy, mine: mineOn(key), cmp, setCmp, muted, setMuted, ear, setEar, vids, secs, setStamps, k: key }} />
          <div className="meta phkeys" id="phkeys">{hint.map((x, i) => <span key={i}>{i > 0 && " · "}{x}</span>)}</div>
        </div>
        <div className="phone" id="phdev" style={{ "--k": fit.k }}><div className="bz"><div className={["scrn", skin === "yt" ? "yt" : "fb", clean ? "clean" : "", safe ? "sz" : ""].join(" ")}>
          <div className="sb"><b>{new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</b><span className="isl" /><span className="sbr">▂▄▆ 5G <i className="bat" /></span></div>
          <div className="tb fbo">{skin === "tt" ? <b>Dành cho bạn</b> : <IC.back />}<span className="sp" /><IC.search /><IC.dotc /></div>   {/* 11/12: Facebook bỏ chữ "Reels", chỉ còn nút quay lại (ảnh máy anh) */}
          <div className="tb yto"><IC.back /><span className="sp" /><IC.search /><IC.dots /></div>
          <div className="feed" id="feed" ref={feed}>{list.map((x, i) => <Reel key={x.key} i={i} far={Math.abs(i - ai) > 2} v={x} s={STATE[x.key] || NOS} mine={mineOn(x.key)} near={Math.abs(i - ai) <= 1} active={i === ai}
            loaded={loadedSet.has(x.key)} stamp={stamps[x.key]} ver={verOf[x.key]} cap={caps[x.key]} pubCap={i === ai ? pubCap : null} skin={skin} muted={muted}
            who={mineOn(x.key) ? channel : accName(DATA.accounts[x.account] || { handle: x.handle })} vids={vids} secs={secs} />)}</div>
          {skin === "fb" ? <div className="cbar fbo"><span>Bình luận</span><i>☺</i><i className="gif">GIF</i></div>
            : <div className="nb fbo"><span><IC.home /></span><span className="on"><IC.reel /></span><span><IC.heart /></span><span><IC.user /></span><span><IC.bell /></span><span className="me" /></div>}
          <div className="nb yto"><span className="on"><IC.homef /></span><span><IC.reel /></span><span><IC.plus /></span><span className="me" /></div>
          <div className="hb" />
        </div></div></div>
        <div className="phwork">
          <div className="pwh"><span className="pslab">Trên điện thoại</span>
            <div className="seg big2" id="phsrc"><button className={mineOn(key) ? "on" : ""} disabled={!(LIVE && s.cloned)} title={LIVE && s.cloned ? "" : "Video này chưa dựng bản của mình"} onClick={() => phSwap("clone")}>Bản của mình</button>
              <button className={!mineOn(key) ? "on" : ""} disabled={!v.file} title={v.file ? "" : "Bài này không có video mẫu"} onClick={() => phSwap("goc")}>Video mẫu</button></div>
            <kbd className="pskb" title="Phím S đổi qua lại">S</kbd><span className="sp" /><button className="ib x3" id="phclose" title="Thoát (Esc)" onClick={closePhone}>×</button></div>
          <div id="phhead" className="phhead">
            <div className="ttl"><b>{named(v) ? <span title={s.title || v.caption || v.key}>{s.title || v.caption || v.key}</span> : <>@{v.handle}</>}</b> <span className="meta">{isEp(v) ? "Reel từ bản dựng Remotion" : <>{LABEL[v.platform] || ""}{isPlan(v) ? "" : " · " + accName(a)}</>}{a.followers ? ` · ${fmt(a.followers)} fl` : ""}</span>
              <div className="kpi">{!isPlan(v) && <><span>👁 <b>{fmt(v.views)}</b></span><span><b>{(v.outlier || 0).toFixed(1)}x</b> viral</span></>}<span>{date(v.ts) || ""}</span><a href={v.url} target="_blank" rel="noopener">bài gốc ↗</a>
                {LIVE && <> <a href="#" style={{ color: "var(--muted)" }} title="Xoá sạch video này · 6 giây hoàn tác · lần quét sau không lấy lại" onClick={e => { e.preventDefault(); reelDel(key); }}>🗑 xoá <kbd>D</kbd></a></>}</div></div>
            {ver > 0 && <div className="meta">Trên máy đang phát <b style={{ color: "var(--accent)" }}>v{ver}</b> · <a href="#" onClick={e => { e.preventDefault(); setVerOf(o => { const n = { ...o }; delete n[key]; return n; }); setTimeout(() => { const x = vids.current[key]; x && x.play().catch(() => {}); }, 30); }}>về bản đang dùng</a></div>}
            {busy ? <div className="prog"><div className="bar"><div style={{ width: pct + "%" }} /></div><span className="smsg">{s.msg || ""}{s.eta != null && <> · <b>{eta(s.eta)}</b></>}</span></div>
              : E ? <div className="errbox"><b>⚠️ {E.say}</b>{E.hint && <small>{E.hint}</small>}<div className="eb-r"><button className="btn" type="button" onClick={e => retry(e.currentTarget)}>↻ Thử lại</button>{E.fix === "restart" && <button className="btn ghost" type="button" onClick={restartServer}>Khởi động lại</button>}</div>
                {E.tech && E.tech !== E.say && <details><summary>Chi tiết kỹ thuật</summary><pre>{E.tech}</pre></details>}</div> : null}
          </div>
          <div className="dtabs" id="ptabs">{tabs.map(([k, l], i) => stg[k]
            ? <button key={k} className={["sg", DT === k ? "on" : "", stg[k][0] ? "dn" : "", stg[k][1] ? "rn" : ""].join(" ")} onClick={() => setDtab(k)}><i>{stg[k][0] ? "✓" : i + 1}</i>{l}{k === "rev" && vers.length > 0 && <> <em>{vers.length}</em></>}</button>
            : <button key={k} className={"sc" + (DT === k ? " on" : "")} onClick={() => setDtab(k)}>{l}</button>)}</div>
          <div className="dpane" id="ppane">
            {DT === "act" ? <ActPane key={key} k={key} s={s} busy={busy} goTab={setDtab} />
              : DT === "rev" ? <RevPane key={key} k={key} s={s} busy={busy} curN={curN} getVid={getVid} goTab={setDtab} reelOk={reelOk} see={see} cmpVer={cmpVer} revApi={revApi} />
              : DT === "pub" ? <PubPane key={key} k={key} s={s} busy={busy} goTab={setDtab} pk={pk} setPk={setPk} pkp={skin} setPkp={setSkin} kitApi={kitApi} onClosed={() => STAT === "mp4" && goNext()} />
              : DT === "ana" ? <AnaPane v={v} c={content[key]} />
              : <FilesPane k={key} s={s} c={content[key]} />}
          </div>
        </div>
      </div>
    </div>
  );
}

// 1 reel trên feed: video (hoặc bản xem trước film.html khi chưa xuất video), chạm 1 lần = dừng/phát, chạm 2 lần = tim
const NOS = {};
// 03/12: reel xa reel đang xem chỉ vẽ khung rỗng cùng cỡ (giữ đúng thẻ <section> để cuộn + IntersectionObserver vẫn chạy);
// memo: reel không đổi gì thì không vẽ lại (trước mỗi lần xoá vẽ lại cả 1000+ reel)
const Reel = memo(function Reel(props) {
  const { i, v, far, secs } = props;
  if (far) return <section className="rl far" data-i={i} data-key={v.key} ref={el => { secs.current[v.key] = el; if (el && secs.io) secs.io.observe(el); }} style={v.thumb ? { backgroundImage: `url('${v.thumb}')` } : undefined} />;
  return <ReelFull {...props} />;
}, (a, b) => a.far && b.far ? a.i === b.i && a.v === b.v : Object.keys(b).every(k => a[k] === b[k]));
function ReelFull({ i, v, s, mine, near, active, loaded, stamp, ver, cap, pubCap, skin, muted, who, vids, secs }) {
  const [ps, setPs] = useState(false), [liked, setLiked] = useState(false), [pop, setPop] = useState(0), [open, setOpen] = useState(false);
  const [land, setLand] = useState(false);   // 10/12: video ngang (16:9, 4:3) → hiện như app thật: nằm giữa, viền đen trên dưới, không cắt hai bên
  const bar = useRef(null), tap = useRef({ last: 0, t: null });
  const vers = s.versions || [], m = ver ? vers.find(x => x.n === ver) : null;
  const want = m && m.mp4 ? cl(v.key, m.mp4) : (mine || !v.file) && s.rendered ? clip(v.key, s, vers) : v.file || "";   // không có video mẫu thì luôn phát bản của mình
  const hf = mine && !s.rendered;
  const vEl = () => vids.current[v.key];
  const onTap = () => { const now = Date.now(), T = tap.current;
    if (now - T.last < 300) { clearTimeout(T.t); setLiked(true); setPop(p => p + 1); }
    else T.t = setTimeout(() => { const x = vEl(), o = document.querySelector("#phone #phother"); if (!x) return; if (x.paused) { x.play().catch(() => {}); o && o.play().catch(() => {}); } else { x.pause(); o && o.pause(); } }, 300);
    T.last = now; };
  const capTxt = cap || "";
  const handle = slugName(who);
  return (
    <section className={"rl" + (ps ? " ps" : "") + (land ? " land" : "")} data-i={i} data-key={v.key} data-mine={mine ? 1 : 0} ref={el => { secs.current[v.key] = el; if (el && secs.io) secs.io.observe(el); }}>
      <video ref={el => { vids.current[v.key] = el; }} src={loaded ? want : undefined} playsInline loop muted={muted} preload={loaded ? "auto" : "none"} poster={!mine || !s.rendered ? v.thumb || "" : undefined}
        onTimeUpdate={e => { const x = e.currentTarget; if (x.duration && bar.current) bar.current.style.width = (100 * x.currentTime / x.duration) + "%"; }}
        onLoadedMetadata={e => { const x = e.currentTarget; setLand(x.videoWidth > x.videoHeight * 1.05); }}
        onPlay={() => setPs(false)} onPause={() => setPs(true)} />
      {hf && <div className="hf">{near && stamp && <iframe key={stamp} src={`${film(v.key, s)}&r=${stamp}`} scrolling="no" tabIndex={-1} onLoad={e => hookFrameKeys(e.currentTarget)} />}</div>}
      {mine ? <span className="srctag mine">BẢN CỦA MÌNH{s.rendered ? "" : " · xem trước, chưa có tiếng"}</span> : <span className="srctag mau">VIDEO MẪU · @{v.handle || ""}</span>}
      <div className="tap" onClick={onTap} /><div key={pop} className={"heart" + (pop ? " pop" : "")}>♥</div><div className="paused">▶</div>
      <div className="safe"><i className="z1" /><i className="z2" /><i className="z3" /><i className="z4" /><i className="z5" /><em>vùng an toàn</em></div>
      <div className="rail">
        <button className={"ra lk" + (liked ? " on" : "")} onClick={() => setLiked(!liked)}><span className="fbo"><IC.like /></span><span className="yto"><IC.heart /></span><b>{fmt(v.likes)}</b></button>
        <button className="ra"><span><IC.cmt /></span><b>{v.comments != null ? fmt(v.comments) : "0"}</b></button>
        <button className="ra fbo"><span><IC.share /></span><b>{v.shares != null ? fmt(v.shares) : "0"}</b></button>
        <button className="ra"><span><IC.save /></span><b className="fbo">0</b><b className="yto">Lưu</b></button>
        <button className="ra yto"><span><IC.share /></span><b>Chia sẻ</b></button>
        <button className="ra yto"><span><IC.remix /></span><b>Phối lại</b></button>
        <button className="ra fbo"><IC.dots /></button>
        <div className="sq yto">M</div>
      </div>
      <div className="bot">
        <div className="who"><span className="av2">{who.slice(0, 1).toUpperCase()}</span>
          <div className="nm"><b className="fbo">{who}</b><b className="yto">@{handle}</b>
            <div className="mu fbo"><span className="note">♫</span><span className="mq"><span>{mine ? audioLabel(v, s) : "Âm thanh gốc · " + v.handle}</span></span></div></div>
          <span className="fl fbo">Theo dõi</span><span className="fl yto">Đăng ký</span></div>
        {/* tab Đăng: điện thoại hiện đúng nội dung sẽ đăng của nơi đang chọn */}
        <div className={"cp" + (open ? " open" : "")} onClick={() => setOpen(!open)}>{pubCap
          ? <><span className="tx"><b>{pubCap.head}</b>{pubCap.body ? <><br />{pubCap.body}</> : null}</span><b className="more">xem thêm</b></>
          : cap != null && <><span className="tx">{capTxt}</span>{capTxt.length > 70 && <b className="more">Xem thêm</b>}</>}</div>
        {skin !== "fb" && <div className="cm fbo"><i />Viết bình luận…</div>}
      </div>
      <div className="pg"><i ref={bar} /></div>
    </section>
  );
}

// Khung nhỏ "SO VỚI" bản còn lại: máy đang phát bản của mình → so với video mẫu (hoặc 1 phiên bản), máy đang phát mẫu → so với bản của mình.
// Chưa có bản còn lại thì KHÔNG vẽ khung đen: chỉ 1 thẻ nói rõ vì sao + làm gì tiếp.
function Compare({ k, v, s, vers, busy, mine, cmp, setCmp, muted, setMuted, ear, setEar, vids, setStamps }) {
  const mini = useRef(null), oth = useRef(null), ofr = useRef(null);
  const [sc, setSc] = useState(0);
  const cmpV = mine && cmp && cmp.key === k ? vers.find(x => x.n === cmp.n && x.mp4) : null;   // anh bấm "⇆ So với bản đang dùng" ở Phiên bản
  const otherSrc = cmpV ? cl(k, cmpV.mp4) : mine ? (v.file || "") : (s.rendered ? clip(k, s, vers) : "");
  const otherHtml = !mine && !s.rendered && s.cloned && !busy ? film(k, s) : "";
  useEffect(() => { const o = oth.current, m = vids.current[k]; if (o && m) { o.currentTime = m.currentTime || 0; if (!m.paused) o.play().catch(() => {}); }
    if (mini.current) setSc(mini.current.clientHeight / 1920); setEar(false); }, []);
  useEffect(() => { if (oth.current) oth.current.muted = !ear; }, [ear]);
  if (!otherSrc && !otherHtml) {
    const why = mine ? ["Không có video mẫu để so", PLANK(k) ? "Bài này từ Kế hoạch nội dung, không làm theo video nào." : String(k).startsWith("lyric_") ? "Clip karaoke cắt từ MV ở Video dài, không làm theo video mẫu." : "Video mẫu chưa tải về được."]
      : busy && !s.cloned ? ["Đang dựng bản của mình…", "Xong máy tự hiện ở đây để so 1:1 với video mẫu."]
      : s.cloned ? ["Bản của mình đang cập nhật…", "Đợi việc đang chạy xong."]
      : ["Chưa có bản của mình", "Bấm ⏎ (hoặc nút Dựng bên phải) để dựng. Xong sẽ so 1:1 ở đây."];
    return <div id="phcmp" className="phcmp"><div className="nocmp"><b>{why[0]}</b><span>{why[1]}</span></div></div>;
  }
  const lab = cmpV ? `v${cmpV.n}` : mine ? "bản mẫu" : "bản của mình";
  const toggleEar = () => { const o = oth.current, m = vids.current[k]; if (!o || !m) return; const on = !ear; setEar(on);
    if (on && muted) setMuted(false);   // đang tắt tiếng thì bật
    o.muted = !on; m.muted = on || (muted && !on); if (on) { o.currentTime = 0; o.play().catch(() => {}); } };
  const sync = () => { const m = vids.current[k];
    if (m && m.src) { m.currentTime = 0; m.play().catch(() => {}); }
    setStamps(o => ({ ...o, [k]: Date.now() }));
    if (oth.current) { oth.current.currentTime = 0; oth.current.play().catch(() => {}); } if (ofr.current) ofr.current.src = ofr.current.src; };
  return <div id="phcmp" className="phcmp">
    <div className="ch"><span className="meta">SO VỚI</span> <b className={mine && !cmpV ? "" : "cl"}>{cmpV ? `PHIÊN BẢN v${cmpV.n}` : mine ? "VIDEO MẪU" : otherHtml ? "BẢN CỦA MÌNH · XEM TRƯỚC" : "BẢN CỦA MÌNH"}</b>
      {cmpV && <a href="#" id="phcmpx" className="meta" title="Quay lại so với video mẫu" onClick={e => { e.preventDefault(); setCmp(null); }}>× bỏ so</a>}<span className="meta" id="photh-st">{ear ? "đang nghe tiếng khung này" : "so 1:1 · tắt tiếng"}</span></div>
    <div className="mini" ref={mini}>{otherHtml ? <div className="hf mfit"><iframe ref={ofr} id="photherf" src={otherHtml} scrolling="no" tabIndex={-1} style={{ transform: `scale(${sc})` }} onLoad={e => hookFrameKeys(e.currentTarget)} /></div>
      : <video ref={oth} id="phother" src={otherSrc} muted playsInline loop preload="auto" poster={mine ? v.thumb || "" : undefined} />}</div>
    <div className="cmpb">{otherSrc && <button className={"btn ghost" + (ear ? " act" : "")} id="phear" title="Đổi tiếng đang nghe giữa điện thoại và khung nhỏ này" onClick={toggleEar}><ICO.snd /><span>{ear ? "Về tiếng điện thoại" : `Nghe ${lab}`}</span><Kbd k="N" /></button>}
      <button className="btn ghost" id="phsync" title="Phát lại điện thoại và khung so sánh cùng lúc từ giây 0 (R)" onClick={sync}>▶ Phát cả hai từ đầu<Kbd k="R" /></button></div>
    <div className="meta" id="phear-st">{ear ? `🔊 Tiếng đang nghe: khung nhỏ · ${mine ? "âm thanh video mẫu" : "bản của mình"}` : `🔊 Tiếng đang nghe: điện thoại · ${mine ? audioLabel(v, s) : "âm thanh video mẫu"}`}</div>
  </div>;
}
