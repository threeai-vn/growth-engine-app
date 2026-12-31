// Trang Video ngắn. Bản cũ nhúng DATA lúc máy chủ phát; bản này lấy qua GET /api/videos_data.
// Trang = thanh trên (tab trạng thái, bộ lọc, kiểu xem) + lưới video + khung điện thoại (1 chỗ làm việc duy nhất: dựng, duyệt, đăng).
// Khung "chi tiết" (modal Gốc ↔ Clone) cũ đã không dùng từ khi openVideo() chuyển thẳng sang điện thoại, nên không chuyển.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, mem } from "../lib/api.js";
import { useApp, useKeys, useKeySource, useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import { VCtx } from "./videos/ctx.js";
import { abs, qhit, statOfS } from "./videos/util.js";
import AskHost, { askV } from "./videos/Ask.jsx";
import Header from "./videos/Header.jsx";
import Views from "./videos/Views.jsx";
import Phone from "./videos/Phone.jsx";
import AddDialog from "./videos/AddDialog.jsx";
import SchedDialog from "./videos/Sched.jsx";
import { esc } from "../lib/api.js";
import "./videos.css";

const loadSaved = () => { try { return JSON.parse(mem("rr-state") || "{}"); } catch { return {}; } };
const DELQ = {};   // xoá chờ 6 giây (Hoàn tác được), hết giờ mới xoá sạch ở máy chủ
const delNow = key => api(`/api/reel_del?key=${encodeURIComponent(key)}`, true);

export default function Videos() {
  const { pid, projects, refresh, setFlowState } = useApp();
  useTitle("Video ngắn");
  const [sp, setSp] = useSearchParams();
  const saved = useRef(loadSaved()).current;

  // ---------- dữ liệu: DATA (video + kênh) và STATE (tiến độ dựng từng video). Ref = bản mới nhất cho các thao tác bất đồng bộ.
  const [DATA, setDATAs] = useState({ accounts: {}, videos: [], generated: "" });
  const [STATE, setSTATEs] = useState({});
  const DR = useRef(DATA), SR = useRef(STATE);
  const setDATA = d => { DR.current = d; setDATAs(d); };
  const setSTATE = s => { SR.current = s; setSTATEs(s); };
  const [LIVE, setLIVE] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [GOT, setGOT] = useState({});
  const [getting, setGetting] = useState({});

  const refreshState = useCallback(async keys => {
    const q = keys ? keys.map(k => "key=" + encodeURIComponent(k)).join("&") : "";
    const r = await api("/api/state" + (q ? "?" + q : ""));
    if (r && !r.error) setSTATE({ ...SR.current, ...r });
  }, []);
  const loadAll = useCallback(async () => {
    const [ping, d, st] = await Promise.all([api("/api/ping"), api("/api/videos_data"), api("/api/state")]);
    const live = !!ping.ok; setLIVE(live);
    if (d && d.videos) setDATA({ ...d, videos: d.videos.filter(v => !DELQ[v.key]).map(v => ({ ...v, thumb: abs(v.thumb), file: abs(v.file) })) });
    if (st && !st.error) { const s = { ...st }; Object.keys(DELQ).forEach(k => delete s[k]); setSTATE(s); }
    setLoaded(true);
  }, []);
  useEffect(() => { loadAll(); }, [loadAll]);
  // Hộp Đối thủ quét xong / chat chạy lệnh → tải lại dữ liệu
  useEffect(() => { const f = () => loadAll(); addEventListener("rr-changed", f); return () => removeEventListener("rr-changed", f); }, [loadAll]);
  // Rời trang khi còn video chờ xoá: xoá luôn (như cũ)
  useEffect(() => { const f = () => Object.keys(DELQ).forEach(k => { clearTimeout(DELQ[k].t); navigator.sendBeacon(`/api/reel_del?key=${encodeURIComponent(k)}`); delete DELQ[k]; });
    addEventListener("pagehide", f); return () => removeEventListener("pagehide", f); }, []);

  // ---------- dự án: reel thuộc dự án theo project của reel hoặc danh sách đối thủ của dự án
  const AMAP = useMemo(() => { const m = {}; (projects || []).forEach(p => (p.accounts || []).forEach(a => { m[a] = p.id; })); return m; }, [projects]);
  const ready = loaded && projects != null;   // chờ biết reel nào thuộc dự án nào rồi mới vẽ lưới (tránh hiện reel dự án khác vài giây đầu)
  const inProj = useCallback(v => !projects || ((STATE[v.key] || {}).project || AMAP[v.account] || "") === pid, [projects, STATE, AMAP, pid]);
  const statOf = useCallback(key => statOfS(STATE[key]), [STATE]);
  // 03/12/2026 (anh: "video nào chưa có thì bỏ đi, mắc gì đưa lên"): bài của Kế hoạch nội dung chưa dựng (chưa có film / MP4)
  // không hiện ở "Tất cả" (thẻ đen); vẫn nằm ở tab "Mẫu chưa dựng" để dựng
  const unbuilt = useCallback(v => v.key && v.key.startsWith("plan_") && ["none", "boc"].includes(statOfS(STATE[v.key])), [STATE]);
  const mine = useMemo(() => DATA.videos.filter(inProj), [DATA, inProj]);

  // ---------- bộ lọc (sort/view/acc nhớ ở localStorage rr-state; tab trạng thái nằm trên URL ?stat=)
  const [sort, setSort] = useState(saved.sort || "outlier");
  const [view, setView] = useState(saved.view || "grid");
  const [acc, setAcc] = useState(saved.acc || "");
  const [plat, setPlat] = useState("");
  const [minx, setMinx] = useState("0");
  const [q, setQ] = useState("");
  const [all, setAll] = useState(false);
  let STAT = sp.get("stat") || "all"; if (STAT === "none" || STAT === "boc") STAT = "mau";   // tên cũ (link, localStorage)
  const setStat = useCallback(k => setSp(p => { const n = new URLSearchParams(p); if (k === "all") n.delete("stat"); else n.set("stat", k); return n; }, { replace: true }), [setSp]);
  // Tab trạng thái chỉ theo URL: bấm "Video ngắn" trên thanh bên (không ?stat=) là về Tất cả; tải lại trang vẫn giữ tab vì ?stat= nằm trên URL.
  useEffect(() => { mem("rr-state", JSON.stringify({ sort, view, stat: STAT, acc })); }, [sort, view, STAT, acc]);
  const VIEW = view === "pair" && !LIVE ? "grid" : view;

  const baseList = useCallback(deep => {
    if (deep === undefined) deep = STAT !== "all" && STAT !== "none" && STAT !== "mau";   // đã bóc/clone/MP4: hiện cả video ngoài top
    const mx = +minx, qq = q.toLowerCase().trim();
    return mine.filter(v => (all || v.top || deep) && (!plat || v.platform === plat) && (!acc || v.account === acc) && (v.outlier || 0) >= mx && (!qq || qhit(v, STATE[v.key] || {}, qq)))
      .sort((a, b) => (b[sort] || 0) - (a[sort] || 0));
  }, [mine, STAT, minx, q, all, plat, acc, sort, STATE]);
  const filtered = useMemo(() => {
    if (STAT === "mau" && LIVE) { const top = new Set(baseList(false).map(v => v.key)); return baseList(true).filter(v => { const k = statOf(v.key); return k === "boc" || (k === "none" && top.has(v.key)); }); }
    const l = baseList(); return STAT === "all" ? l.filter(v => !unbuilt(v)) : !LIVE ? l : l.filter(v => statOf(v.key) === STAT);
  }, [baseList, STAT, LIVE, statOf, unbuilt]);
  const NOCOMP = LIVE && ready && !mine.some(v => v.platform !== "plan");   // dự án chỉ có bài tự lên kế hoạch: ẩn mọi thứ nói về đối thủ

  // Số đếm từng tab + báo thanh Quy trình
  const cnt = useMemo(() => {
    if (!LIVE) return {};
    const top = baseList(false), c = { all: top.filter(v => !unbuilt(v)).length, none: top.filter(v => statOf(v.key) === "none").length };
    baseList(true).forEach(v => { const k = statOf(v.key); if (k !== "none") c[k] = (c[k] || 0) + 1; }); c.mau = (c.none || 0) + (c.boc || 0);
    return c;
  }, [baseList, statOf, LIVE, unbuilt]);
  const fsig = JSON.stringify([cnt.mau, cnt.clone, cnt.review, cnt.mp4, STAT]);
  useEffect(() => { if (!LIVE || !ready) return;
    setFlowState({ note: { pick: `${cnt.mau || 0} mẫu`, build: `${cnt.clone || 0} chưa xuất`, review: `${cnt.review || 0} chờ`, publish: `${cnt.mp4 || 0} chờ` }, next: cnt.review ? "review" : cnt.mp4 ? "publish" : cnt.clone ? "build" : "pick", stat: STAT });
  }, [fsig, ready, LIVE]);

  // ---------- hỏi định kỳ khi có việc đang chạy (giống poll() cũ: 1 giây/lần, hết việc thì thôi)
  const PH = useRef({ key: null, src: "clone", muted: localStorage.getItem("rr-ph-muted") === "1",   // 05/12/2026: mặc định BẬT tiếng, nhớ lựa chọn của anh
    ear: false, rate: 1, cmp: null, stageKey: null, keys: [] });
  const pollT = useRef(null);
  const poll = useCallback(() => {
    clearTimeout(pollT.current);
    pollT.current = setTimeout(async () => {
      const S = SR.current, keys = [...new Set(Object.keys(S).filter(k => S[k].running).concat(PH.current.key ? [PH.current.key] : []))];
      const was = keys.some(k => (S[k] || {}).running);
      if (keys.length) await refreshState(keys);
      if (Object.values(SR.current).some(x => x.running)) poll();
      if (was && !keys.some(k => (SR.current[k] || {}).running)) refresh();   // việc vừa xong: số đếm thanh bên cập nhật
    }, 1000);
  }, [refreshState, refresh]);
  useEffect(() => { if (loaded) poll(); return () => clearTimeout(pollT.current); }, [loaded, poll]);

  const oops = useCallback(m => toast(m, { err: true }), []);
  const act = useCallback(async (action, key, fb, v) => {
    const r = await api(`/api/${action}?key=${encodeURIComponent(key)}${fb ? "&fb=" + encodeURIComponent(fb) : ""}${v ? "&v=" + v : ""}`, true);
    if (r.error) oops(r.error);
    poll(); refresh();
  }, [poll, oops, refresh]);

  // ---------- khung điện thoại: phone = ảnh chụp danh sách lướt lúc mở (danh sách KHÔNG đổi theo bộ lọc khi đang lướt)
  const [phone, setPhone] = useState(null);
  const gen = useRef(0);
  const L = useRef({}); L.current = { filtered, LIVE };
  const openPhone = useCallback((startKey, src) => {
    const S = SR.current, D = DR.current, list = L.current.filtered.filter(v => !DELQ[v.key] && (v.file || (S[v.key] || {}).cloned));   // bỏ video đang chờ xoá (03/12: thiếu → số thứ tự lệch 1, màn hình hiện reel khác bảng bên phải)
    const sv = D.videos.find(x => x.key === startKey);
    if (sv && !list.some(x => x.key === startKey)) list.unshift(sv);   // reel được bấm luôn có trong feed
    if (!list.length) return toast("Chưa có video nào để lướt.");
    let s2 = L.current.LIVE ? (src || PH.current.src || "clone") : "goc";
    if (s2 === "goc" && sv && !sv.file && (S[sv.key] || {}).cloned) s2 = "clone";   // 05/12/2026: bài dựng (Remotion…) không có video mẫu → mở thẳng Bản của mình (trước đó phát video rỗng, không tiếng)
    PH.current.src = s2; PH.current.key = null; PH.current.keys = list.map(v => v.key);
    setPhone({ gen: ++gen.current, keys: list.map(v => v.key), src: s2, start: Math.max(0, list.findIndex(v => v.key === startKey)),
      // video không có bản mẫu (clip karaoke, bài từ Kế hoạch…) thì luôn hiện bản của mình, dù đang chọn "Video mẫu" (anh dặn 23/11/2026)
      mine: Object.fromEntries(list.map(v => [v.key, L.current.LIVE && !!(S[v.key] || {}).cloned && (s2 === "clone" || !v.file)])) });
  }, []);
  const closePhone = useCallback(() => {
    setPhone(null); PH.current.key = null;
    if (location.hash.startsWith("#p=")) history.replaceState(history.state, "", location.pathname + location.search);
  }, []);
  useEffect(() => { if (!phone) return; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, [!!phone]);
  // Mở thẳng 1 video: #p=<key> (link cũ), #v=<key> (chi tiết cũ = điện thoại)
  const booted = useRef(false);
  useEffect(() => { if (!ready || booted.current) return; booted.current = true;
    // trang khác (Kế hoạch, Công thức viral, Thêm reel…) đặt sessionStorage rr-open rồi chuyển sang đây → mở đúng video đó
    let k = null; try { k = sessionStorage.getItem("rr-open"); if (k) sessionStorage.removeItem("rr-open"); } catch {}
    if (k) return openPhone(k);
    const m = location.hash.match(/^#[pv]=(.+)$/); if (m) openPhone(decodeURIComponent(m[1])); }, [ready, openPhone]);

  // ---------- thao tác trên 1 video
  const reelGet = useCallback(async key => {
    setGetting(g => ({ ...g, [key]: true }));
    if (!(SR.current[key] || {}).pubkit) toast("Đang chuẩn bị (reel chưa có Bộ đăng thì máy viết khoảng 30 giây)…");
    const r = await api(`/api/reel_export?key=${encodeURIComponent(key)}`, true);
    setGetting(g => ({ ...g, [key]: false }));
    if (r.error) return toast("Lỗi: " + r.error, { err: true });
    let ok = true; try { await navigator.clipboard.writeText(r.fb || ""); } catch { ok = false; }
    setGOT(g => ({ ...g, [key]: true }));
    toast(`Đã lưu MP4 vào Downloads${ok ? " · caption Facebook đã chép" : " · chưa chép được caption (bấm vào trang rồi thử lại)"}`);
  }, []);
  const reelUsed = useCallback(async function used(key, on, quiet) {
    const r = await api(`/api/used?key=${encodeURIComponent(key)}&v=${on ? 1 : 0}`, true);
    if (r.error) return oops(/404/.test(r.error) ? "Server chưa nạp bản mới" : r.error);
    if (!quiet) toast(on ? "Đã đánh dấu đã đăng" : "Đã bỏ đánh dấu · video về lại Chờ đăng", { action: ["Hoàn tác", () => used(key, !on, true)], ms: 10000 });
    await refreshState([key]); refresh();
  }, [oops, refreshState, refresh]);
  // Xoá video ĐÃ CÓ bản của mình (Đã dựng / Chờ duyệt / Chờ đăng / Đã đăng) thì hỏi lại; Mẫu chưa dựng thì xoá luôn.
  // Xoá: biến mất ngay, 6 giây Hoàn tác, hết giờ mới XOÁ SẠCH ở máy chủ (file mẫu + bản dựng + phiên bản xoá hẳn, ghi sổ chặn: lần quét sau không lấy lại)
  const reelDel = useCallback(async function del(key, sure) {
    const s = SR.current[key] || {}, D = DR.current;
    if (s.running) return oops("Video này đang có việc chạy, chờ xong rồi xoá");
    if (!sure && L.current.LIVE && s.cloned) {
      const v = D.videos.find(x => x.key === key) || {}, vers = (s.versions || []).length;
      const what = s.used ? "đã đăng" : s.rendered ? (s.approved ? "chờ đăng" : "chờ duyệt") : "đã dựng";
      const ok = await askV({ title: `Xoá sạch video ${what}?`, danger: true, yes: "Xoá sạch", keys: ["d"],
        html: `<p>Video mẫu của <b>@${esc(v.handle || "")}</b>${s.title ? ` · <b>${esc(s.title)}</b>` : ""} sẽ bị xoá cùng <b>bản của mình${s.rendered ? " đã xuất" : ""}${vers ? ` và ${vers} phiên bản` : ""}</b>.</p>`,
        note: "Xoá hẳn, không có thùng rác. Lần quét sau không lấy lại video này. Sau khi bấm vẫn còn 6 giây để Hoàn tác." });
      return ok && del(key, true);
    }
    const i = D.videos.findIndex(v => v.key === key); if (i < 0) return;
    const P = PH.current, inPhone = P.key === key, li = inPhone ? P.keys.indexOf(key) : -1, psrc = P.src;
    const nextKey = inPhone ? (P.keys[li + 1] || P.keys[li - 1] || null) : null;
    const v = D.videos[i], st = SR.current[key];
    setDATA({ ...D, videos: D.videos.filter(x => x.key !== key) });
    { const n = { ...SR.current }; delete n[key]; setSTATE(n); }
    DELQ[key] = {};   // đánh dấu trước khi mở lại điện thoại (openPhone bỏ qua video trong DELQ)
    if (inPhone) { nextKey ? openPhone(nextKey, psrc) : closePhone(); }
    const restore = () => { clearTimeout((DELQ[key] || {}).t); delete DELQ[key]; const D2 = DR.current, arr = D2.videos.slice(); arr.splice(Math.min(i, arr.length), 0, v);
      setDATA({ ...D2, videos: arr }); if (st) setSTATE({ ...SR.current, [key]: st }); if (inPhone) setTimeout(() => openPhone(key, psrc)); };
    DELQ[key] = { t: setTimeout(async () => { delete DELQ[key]; const r = await delNow(key); if (r.error) { restore(); oops(r.error); } }, 6000) };   // 03/12: xoá xong không tải lại cả 10 MB danh sách (trang đã gỡ sẵn) → hết khựng sau 6 giây
    toast("Đã xoá · lần quét sau không lấy lại", { action: ["Hoàn tác", restore], ms: 6000 });
  }, [oops, openPhone, closePhone, refresh]);

  // ---------- Đối thủ: số kênh + báo đang quét (hộp Đối thủ dùng chung nằm ở khung app)
  const [comp, setComp] = useState({ n: 0, busy: 0 });
  const scanWas = useRef(false), compT = useRef(null);
  const loadComp = useCallback(async () => {
    const r = await api("/api/competitors?p=" + encodeURIComponent(pid)); if (!r.list) return;
    const sc = r.scan || {}, busy = (sc.running || 0) + (sc.queued || 0);
    setComp({ n: r.list.length, busy });
    clearTimeout(compT.current);
    if (busy) { scanWas.current = true; compT.current = setTimeout(loadComp, 2000); }
    else if (scanWas.current) { scanWas.current = false; if (!document.querySelector("#rc.open")) setTimeout(loadAll, 1200); }   // quét xong: tải lại dữ liệu (bản cũ tải lại cả trang)
  }, [pid, loadAll]);
  useEffect(() => { loadComp(); return () => clearTimeout(compT.current); }, [loadComp]);

  // ---------- đọc trước mọi video mẫu đang hiện / xuất lại bản dựng bộ vẽ cũ
  const [bulkMsg, setBulkMsg] = useState("");
  const bulkRun = useCallback(async () => {
    const list = baseList().filter(v => !(SR.current[v.key] || {}).extracted && !(SR.current[v.key] || {}).running);
    if (list.length > 5 && !window.confirm(`Đọc trước ${list.length} video mẫu? Máy đọc 3 video cùng lúc, mỗi video khoảng 1 phút.`)) return;
    // gửi hết vào hàng chờ một lượt: thợ tự chạy 3 video cùng lúc, đóng trang hay tải lại trang vẫn chạy tiếp
    for (const v of list) await api(`/api/extract?key=${encodeURIComponent(v.key)}`, true);
    const keys = list.map(v => v.key);
    for (;;) {
      await new Promise(r => setTimeout(r, 2000)); await refreshState(keys);
      const left = keys.filter(k => (SR.current[k] || {}).running).length;
      setBulkMsg(left ? `Đang đọc mẫu: xong ${keys.length - left}/${keys.length}…` : (keys.length ? `Xong ${keys.length} video` : "Tất cả đã đọc rồi"));
      if (!left) break;
    }
  }, [baseList, refreshState]);
  const staleRun = useCallback(async () => {
    const r = await api("/api/rerender_stale?p=" + encodeURIComponent(pid), true);
    if (r.error) oops(r.error); else { await refreshState(); poll(); }
  }, [pid, oops, refreshState, poll]);

  // ---------- hộp thoại
  const [dlg, setDlg] = useState("");
  const bulkKeys = useMemo(() => mine.filter(v => statOf(v.key) === "mp4").map(v => v.key), [mine, statOf]);
  useEffect(() => { const k = e => { if (e.key === "Escape" && dlg && !phone) setDlg(""); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [dlg, phone]);

  // ---------- Slider: ← / → (khi không mở điện thoại)
  // (gắn trong Views.jsx)

  // ---------- phím tắt / ô lệnh ⌘K
  useKeys("Bố cục phím khung video", [["A S D F", "Tay trái, hàng giữa: Duyệt · Đổi mẫu↔của mình · Xoá · Góp ý"], ["Q W E R T", "Tay trái, hàng trên: Facebook↔YouTube · Vùng an toàn · Ẩn giao diện · Phát cả hai từ đầu · Tải về"], ["J K · M N · P", "Tay phải: lướt · tiếng điện thoại / nghe bản so · đã đăng"]]);
  useKeys("Khung video (bấm vào 1 video)", [["J / ↓", "Video kế tiếp"], ["K / ↑", "Video trước"], ["1 / 2 / 3 / 4 / 5", "Làm bài · Duyệt & sửa · Đăng · Phân tích · Tệp"],
    ["Enter", "Việc kế tiếp của video: Dựng → Xuất video → sang Duyệt → Tải về"], ["D", "Xoá sạch video (6 giây hoàn tác · lần quét sau không lấy lại). Video đã có bản của mình thì hỏi lại: D / Enter xoá, Esc huỷ"],
    ["A", "Duyệt (khi Chờ duyệt)"], ["F", "Góp ý (khi Chờ duyệt)"], ["T", "Lấy file + chép chữ + mở trang đăng của nền tảng đang chọn"], ["C", "Chép ô kế (tiêu đề → mô tả → tag)"], ["P", "Đã đăng nền tảng này, tự sang nền tảng kế"], ["S", "Đổi bản trên điện thoại: video mẫu ↔ bản của mình (khi đã dựng)"], ["M", "Bật / tắt tiếng"],
    ["Q", "Đổi nền tảng: Facebook → YouTube → Instagram → TikTok"], ["W", "Bật / tắt vùng an toàn"], ["E", "Ẩn / hiện giao diện app"], ["N", "Nghe bản đang so (khung bên trái) ↔ điện thoại"], ["R", "Phát cả hai từ đầu"], ["Esc", "Đóng khung video"]]);
  useKeys("Phím dùng được theo chặng", [["① Mẫu chưa dựng", "⏎ Dựng · D xoá"], ["② Đã dựng", "⏎ Xuất video · D xoá"], ["③ Chờ duyệt", "⏎ sang Duyệt · A duyệt · F góp ý · D xoá"], ["④ Chờ đăng", "⏎ / T tải về · P đã đăng · D xoá"], ["Đã đăng", "T tải · P bỏ đánh dấu · D xoá"]]);
  useKeys("Chế độ Slider", [["← / →", "Trang trước / sau"]]);
  const K = useRef({}); K.current = { mine, STATE, openPhone };
  useKeySource((qq, norm) => K.current.mine.filter(v => norm(((K.current.STATE[v.key] || {}).title || "") + " " + (v.caption || "") + " @" + (v.handle || "")).includes(qq)).slice(0, 12)
    .map(v => ({ icon: (K.current.STATE[v.key] || {}).rendered ? "🎞" : "🎬", label: ((K.current.STATE[v.key] || {}).title || v.caption || "(không có caption)").slice(0, 70), sub: "Video · @" + (v.handle || ""), run: () => K.current.openPhone(v.key) })));

  const V = { pid, projects, DATA, STATE, LIVE, ready, STAT, setStat, VIEW, setView, sort, setSort, acc, setAcc, plat, setPlat, minx, setMinx, q, setQ, all, setAll,
    mine, baseList, filtered, cnt, NOCOMP, statOf, refreshState, poll, act, oops, reelGet, reelUsed, reelDel, openPhone, closePhone, phone, PH, GOT, getting,
    comp, bulkMsg, bulkRun, staleRun, bulkKeys, setDlg, loadAll, refresh, SR, DR };
  const mineTab = LIVE && ["used", "mp4", "sched", "review"].includes(STAT);   // tab bài của mình: ô tìm lên đầu, tìm theo tiêu đề video
  return (
    <VCtx.Provider value={V}>
      <div className={"pg-videos" + (LIVE ? " live" : "") + (NOCOMP ? " nocomp" : "") + (mineTab ? " mineTab" : "")}>
        <Header />
        <main><Views /></main>
        {dlg === "add" && <AddDialog onClose={() => setDlg("")} />}
        {dlg === "bulk" && <SchedDialog onClose={() => setDlg("")} />}
        {phone && <Phone key={phone.gen} phone={phone} />}
        <AskHost />
      </div>
    </VCtx.Provider>
  );
}
