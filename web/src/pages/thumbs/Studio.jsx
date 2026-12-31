// Xưởng ảnh bìa (23/11/2026, sửa trực tiếp trên ảnh từ 24/11/2026): bìa ghép từ mặt thật trong video + chữ (tools/thumb_studio.py).
// Trình duyệt LÀ bộ vẽ: khung lớn, 3 thẻ concept, các cỡ thử và bản PNG chụp để đăng đều vẽ bằng một file tools/xuong_draw.js,
// nên kéo chữ / kéo mặt / đổi màu là thấy ngay, không chờ ghép. Kiểm bố cục chạy ngay trong trình duyệt ("kiểm ngay");
// kiểm chậm (đọc chữ ở 168/120 px, điểm nhìn) tự chạy ở hàng chờ khoảng 1,5 giây sau lần sửa cuối, chỉ cho concept đang sửa.
// Kết quả kiểm chậm gắn với đúng bản concept đã chụp (gate.json → ver): sửa tiếp là kết quả cũ hết hiệu lực, không chốt nhầm.
import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, mem, usePoll } from "../../lib/api.js";
import { useChatCtx, useKeys } from "../../lib/app.jsx";
import { ask, toast } from "../../lib/toast.js";
import { openComp } from "../../shell/Competitors.jsx";
import { SIZES, dur } from "./util.js";
import Feed from "./Feed.jsx";
import AbSets from "./AbSets.jsx";
import ReelGrid, { REEL_VIEWS, reelNote } from "./ReelGrid.jsx";
import Go from "../../shell/Go.jsx";
import { pageUrl } from "../../lib/terms.js";
import "./Studio.css";

// màu 1 chữ: "box" = chữ navy trong hộp chanh nghiêng (khuôn v3)
const COLORS = [["", "trắng", "#ffffff"], ["lime", "xanh chanh", "#D4FF4F"], ["pink", "hồng", "#FE86A9"], ["box", "hộp chanh", "linear-gradient(135deg,#D4FF4F 0 60%,#14112B 60%)"], ["or", "cam", "#FF5000"]];
// 28/11/2026: khuôn "thp" (nền đen, 1 màu cam, viền cam; "box" = khối cam chữ trắng)
const THP = [["thp", "Đen viền cam", "radial-gradient(circle at 65% 45%,#2a2522,#090909)", "inset 0 0 0 3px #FF5000"], ["thp-tron", "Đen (không viền)", "radial-gradient(circle at 65% 45%,#2a2522,#090909)"]];
// 25/11/2026: 2 phông studio (khuôn "st"): mặt thật đã đánh đèn, chữ + logo, không thẻ UI
const ST = [["st-tim", "Tím nổi", "radial-gradient(circle at 65% 45%,#6446F2,#4327D9)"], ["st-den", "Đen", "radial-gradient(circle at 65% 45%,#34373a,#0a0b0c)"], ["st-trang", "Trắng", "radial-gradient(circle at 65% 45%,#f4f5f6,#aeb1b5)"]];
const BGS = [["purple-r", "Tím toả", "radial-gradient(circle at 70% 45%,#6A4DF0,#4327D9 45%,#2A178F)"], ["purple", "Tím", "#4327D9"], ["navy", "Xanh đêm", "#14112B"], ["lav", "Tím nhạt", "#F6F4FB"], ["room", "Ảnh phòng", "linear-gradient(135deg,#2a2350,#5b4a9a)"]];
const LIGHTS = [["#6446F2", "tím"], ["#A087FF", "tím nhạt"], ["#FFFFFF", "trắng"], ["#D4FF4F", "xanh chanh"], ["#FE86A9", "hồng"], ["#FFB45C", "vàng ấm"], ["#4FA3FF", "xanh dương"]];
const VIEWS = [["all", "Cả 3"], ["home", "Trang chủ"], ["search", "Tìm kiếm"], ["watch", "Xem video"], ["phone", "Điện thoại"], ["size", "Cỡ nhỏ"], ["gate", "Kiểm"], ["ab", "Bộ A/B"]];
// các ô quyết định hình của bìa (khớp VER trong tools/thumb_make.py)
const VER = ["title", "lines", "face", "faceX", "faceY", "faceH", "bg", "tiles", "auto", "tx", "ty", "fs", "pin", "tpl", "faceStyle", "flip", "obj", "bgImg", "shade", "logos", "vien", "light", "txt", "arrow", "accent", "accentInk", "fmt", "align", "theme", "anh"];   // khớp VER của tools/thumb_make.py (thiếu fmt → bìa 9:16 không bao giờ "đã kiểm")
// 03/12/2026: khung theo bìa đang mở: bìa reel (khuôn frame, fmt 9:16) 1080×1920, còn lại 1280×720
let FW = 1280, FH = 720, TALL = false; const M = 56;
const isTall = c => !!c && c.tpl === "frame" && c.fmt === "9:16";
const RVIEWS = [...REEL_VIEWS, ["size", "Cỡ nhỏ"], ["gate", "Kiểm"]];
const RSIZES = [[110, "ô lưới hồ sơ"], [130, "ô Reels Facebook trên điện thoại"], [220, "máy tính"]];
// gõ nhanh tiêu đề: "/" xuống dòng, [chữ] = khối chanh; dấu câu đứng riêng thì dính vào chữ trước (giống tools/vcover.py parse_title)
const parseTitle = s => String(s || "").toUpperCase().split("/").map(l => { const out = [];
  l.split(/(\[[^\]]*\])/).forEach(p => { const box = /^\[.*\]$/.test(p), t = (box ? p.slice(1, -1) : p).trim(); if (!t) return;
    if (!/[\p{L}\p{N}]/u.test(t) && out.length) out[out.length - 1][0] += t; else out.push([t, box ? "box" : ""]); });
  return out; }).filter(l => l.length).slice(0, 4);
const titleStr = ls => (ls || []).map(l => l.map(([w, c]) => c === "box" ? `[${w}]` : w).join(" ")).join(" / ");
const L = i => String.fromCharCode(65 + i);   // a b c → A B C
const words = c => (c.lines || []).reduce((n, l) => n + l.filter(w => (w[0] || "").trim()).length, 0);
const say = c => (c.lines || []).map(l => l.map(w => w[0]).join(" ")).join(" / ");
// so bản concept với bản máy đã chụp: khoá xếp thứ tự, {} / [] / null coi như nhau
const canon = v => v === undefined || v === null || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).some(k => v[k] != null)) ? "null"
  : Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : typeof v === "object" ? "{" + Object.keys(v).filter(k => v[k] != null).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v);
const verOf = c => canon(Object.fromEntries(VER.map(k => [k, c[k]])));
// kiểu test YouTube của 1 bộ: so hình (bỏ tiêu đề) và tiêu đề giữa các bản
const imgOf = c => canon(Object.fromEntries(VER.filter(k => k !== "title" && k !== "pin").map(k => [k, c[k]])));
const abMode = ls => { const im = new Set(ls.map(imgOf)).size > 1, tt = new Set(ls.map(c => (c.title || "").trim())).size > 1;
  return { im, tt, name: im && tt ? "tiêu đề + ảnh" : tt ? "tiêu đề" : im ? "ảnh" : "giống hệt nhau" }; };
const normW = s => String(s || "").normalize("NFC").toUpperCase().replace(/[.?!]/g, " ").split(/\s+/).filter(Boolean);
const area = b => Math.max(0, b[2]) * Math.max(0, b[3]);
const cross = (a, b) => { const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]); return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null; };
const inside = (p, b, pad = 0) => b && p[0] >= b[0] - pad && p[0] <= b[0] + b[2] + pad && p[1] >= b[1] - pad && p[1] <= b[1] + b[3] + pad;

// nạp bộ vẽ chung (tools/xuong_draw.js, phát ở gốc, sửa là có ngay) + chờ font Lexend để đo chữ đúng
let lib = null;
const loadLib = () => lib || (lib = new Promise((ok, no) => {
  const done = () => document.fonts.load("900 100px XuongLexend").catch(() => {}).then(ok);
  if (window.mountXuong) return done();
  const s = document.createElement("script"); s.src = "/xuong_draw.js?v=" + Date.now(); s.onload = done; s.onerror = () => { lib = null; no(); }; document.head.appendChild(s);
}));
// bộ vẽ sửa xong thì trang đang mở tự nạp lại (25/11: trang giữ bộ vẽ cũ nên bấm nền mới không ăn)
let drawTag = "", drawV = 0; const drawSubs = new Set();
const checkDraw = () => document.hidden || fetch("/xuong_draw.js", { cache: "no-store" }).then(r => r.ok ? r.text() : "").then(g => {
  if (!g) return; if (!drawTag || g === drawTag) { drawTag = g; return; }
  drawTag = g; const s = document.createElement("script"); s.src = "/xuong_draw.js?v=" + Date.now(); s.onload = () => { drawV++; drawSubs.forEach(f => f(drawV)); }; document.head.appendChild(s); }).catch(() => {});
if (typeof window !== "undefined" && !window.__xuongWatch) { window.__xuongWatch = 1; checkDraw(); setInterval(checkDraw, 30000); addEventListener("focus", checkDraw); }
function useLib() { const [, setV] = useState(0); useEffect(() => { drawSubs.add(setV); return () => drawSubs.delete(setV); }, []);
  const [ok, setOk] = useState(!!window.mountXuong && document.fonts.check("900 100px XuongLexend")); useEffect(() => { if (!ok) loadLib().then(() => setOk(true), () => {}); }, [ok]); return ok; }

// 1 khung bìa vẽ trực tiếp. w cố định hoặc theo bề rộng khung cha. onBox nhận hộp đo được (để kiểm ngay).
// 25/11: chỉ vẽ lại khi đúng concept đó đổi (trước đây kéo 1 px là cả 13 thẻ + 5 cỡ thử đo và vẽ lại)
const Live = memo(Live0, (a, b) => a.w === b.w && a.base === b.base && a.faces === b.faces && a.className === b.className && (a.c === b.c || (a.c && b.c && a.c.id === b.c.id && verOf(a.c) === verOf(b.c))));
function Live0({ c, faces, base, w, onBox, className, style }) {
  const ref = useRef(null), ok = useLib(), [pw, setPw] = useState(0);
  useLayoutEffect(() => { if (w) return; const p = ref.current && ref.current.parentElement; if (!p) return; const ro = new ResizeObserver(() => setPw(p.clientWidth)); ro.observe(p); setPw(p.clientWidth); return () => ro.disconnect(); }, [w]);
  const W = w || pw;
  useLayoutEffect(() => { if (!ok || !W || !c) return; if (ref.current._dv !== drawV) { ref.current._dv = drawV; ref.current._xk = ""; } window.mountXuong(ref.current, c, faces, base, W); if (onBox) onBox(window.xuongBoxes(c, faces, ref.current)); }, [ok, W, c, faces, base, drawV]);
  return <div ref={ref} className={"xu " + (className || "")} style={style} />;
}

// Ô mặt: cắt quanh khuôn mặt (box = [x, y, rộng, cao] theo tỉ lệ khung 16:9) để 8 ô nhỏ vẫn nhìn rõ biểu cảm
function FaceImg({ src, box, ar = 9 / 16 }) {   // ar = cao / rộng của ảnh nguồn (ảnh chụp khác khung video)
  const [x, y, w, h] = box || [0.35, 0.3, 0.25, 0.4], z = 0.5 / Math.max(w, 0.08);
  return <span className="fimg"><img loading="lazy" src={src} alt="" style={{ width: z * 100 + "%", left: (50 - (x + w / 2) * z * 100) + "%", top: (50 - (y + h / 2) * z * 100 * ar) + "%" }} /></span>;
}

// Kiểm ngay trong trình duyệt từ hộp đo được: [đạt?, tên, lý do]; kèm các vùng chữ chạm mặt để tô đỏ trên khung
function liveChecks(c, b, rules) {
  const out = [], add = (ok, n, why) => out.push([ok, n, why]);
  if (!b) return { list: out, hits: [] };
  const items = [...b.words.map(w => ({ n: (c.lines[+w.k.split("-")[0]] || [])[+w.k.split("-")[1]], b: w.b })).map(x => ({ n: x.n ? x.n[0] : "", b: x.b })),
    ...(b.tiles ? [{ n: "ô hình", b: b.tiles }] : [])];
  const F = b.face, pad = F && [F[0] - 13, F[1] - 7, F[2] + 26, F[3] + 14];
  const hits = F ? items.map(x => ({ n: x.n, r: cross(x.b, pad) })).filter(x => x.r) : [];
  add(F ? !hits.length : null, "Chữ không đè mặt", !F ? "chưa có khung mặt" : hits.length ? "chạm mặt: " + hits.map(x => x.n).join(", ") : "mặt rõ, không có chữ nào chạm");
  const O = b.obj;   // vật chính (khuôn v3): không được che mặt, không nằm ở góc thời lượng
  if (O) { const r = F && cross(O, pad); add(F ? !(r && area(r) / Math.max(area(F), 1) > 0.08) : null, "Vật không che mặt", !F ? "chưa có khung mặt" : r && area(r) / area(F) > 0.08 ? `vật che ${Math.round(area(r) / area(F) * 100)}% khuôn mặt` : "mặt rõ, vật nằm ngoài mặt"); }
  const LG = (b.logos || []).map((x, i) => ({ n: "logo " + (((c.logos || [])[i] || {}).ten || i + 1), b: x }));
  if (LG.length && F) { const bad = LG.filter(x => { const r = cross(x.b, F); return r && area(r) / Math.max(area(F), 1) > 0.06; }); add(!bad.length, "Logo không che mặt", bad.length ? "che mặt: " + bad.map(x => x.n).join(", ") : "logo nằm ngoài mặt"); }
  if (LG.length) { const bad = LG.filter(x => items.some(t => { const r = cross(x.b, t.b); return r && area(r) / Math.max(area(x.b), 1) > 0.12; })); add(!bad.length, "Logo không đè chữ", bad.length ? "đè chữ: " + bad.map(x => x.n).join(", ") : "logo và chữ tách nhau"); }
  const out_ = items.filter(x => x.b[0] < 0 || x.b[1] < 0 || x.b[0] + x.b[2] > FW || x.b[1] + x.b[3] > FH);
  add(!out_.length, "Chữ trọn trong khung", out_.length ? "bị mép cắt: " + out_.map(x => x.n).join(", ") : "không chữ nào ra ngoài mép");
  if (TALL) {   // bìa reel: lưới hồ sơ IG / TikTok cắt ô 3:4 (mất 240 px trên + dưới), thanh trên app che ≈ 200 px
    const bad = items.filter(x => x.b[1] < 300 || x.b[1] + x.b[3] > 1680);
    add(!bad.length, "Chữ trong vùng 3:4", bad.length ? "bị xén ở lưới hồ sơ: " + bad.map(x => x.n).join(", ") : "cả tiêu đề nằm trong y 300–1680");
  } else {
    const dz0 = rules.dur_zone || [0.82, 0.86, 0.18, 0.14], dz = [dz0[0] * FW, dz0[1] * FH, dz0[2] * FW, dz0[3] * FH];
    const inDz = [...items, ...(F ? [{ n: "mặt", b: F }] : []), ...(O ? [{ n: "vật chính", b: O }] : []), ...LG].filter(x => { const r = cross(x.b, dz); return r && area(r) / Math.max(area(x.b), 1) > 0.05; });
    add(!inDz.length, "Góc thời lượng trống", inDz.length ? "bị che: " + inDz.map(x => x.n).join(", ") : "góc dưới phải không có chữ / mặt");
  }
  const th = Math.round(b.fs * 1.05), need = TALL ? 90 : 100;
  add(th >= need, "Chữ đủ to", `chữ tiêu đề cao ≈ ${th} px (cần ≥ ${need} px trên khung ${FH}; chỉ tính dòng chữ chính, không tính chữ trong vật)`);
  if (F) add(F[0] >= FW * 0.015 && F[0] + F[2] <= FW * 0.985 && F[1] >= 0, "Mặt trọn trong khung", F[0] + F[2] > FW * 0.985 ? "mép phải cắt mặt" : F[0] < FW * 0.015 ? "mép trái cắt mặt" : F[1] < 0 ? "mép trên cắt đầu" : "mặt nằm trọn trong khung");
  const mx = rules.words_max || 4, n = words(c);
  add(n <= mx, "Số chữ trên bìa", `${n} chữ (tối đa ${mx})`);
  const tt = new Set(normW(c.title)), dup = normW(c.lines.map(l => l.map(w => w[0]).join(" ")).join(" ")).filter(w => tt.has(w)), lim = rules.title_overlap_max ?? 1;
  add(dup.length <= lim, "Bìa không lặp tiêu đề", (dup.length ? "trùng: " + dup.join(", ") : "không trùng chữ nào") + ` (tối đa ${lim})`);
  const oh = O && F && cross(O, pad);
  return { list: out, hits: [...hits.map(x => x.r), ...(oh && area(oh) / Math.max(area(F), 1) > 0.08 ? [oh] : [])] };
}
const sortG = g => [...g].sort((a, b) => (a[0] === false ? 0 : a[0] ? 1 : 2) - (b[0] === false ? 0 : b[0] ? 1 : 2));

export default function Studio({ pid, slug, rivals, chan, onChanged, onOpen }) {
  const P = "p=" + encodeURIComponent(pid);
  const [d, setD] = useState(null), [err, setErr] = useState("");
  const [cs, setCs] = useState([]);   // concept đang sửa (bản trên màn hình)
  const [sel, setSel] = useState("");
  const [part, setPart] = useState("");   // phần đang chọn trên khung: text | face
  const [saveSt, setSaveSt] = useState("");   // "" | dirty | saving | saved
  const [tab, setTab_] = useState(() => VIEWS.some(v => v[0] === mem("xs.view")) ? mem("xs.view") : "all"), [theme, setTheme] = useState(() => mem("xs.theme") || "dark"), [all3, setAll3] = useState(false), [show, setShow] = useState(false), [squint, setSquint] = useState(false), [order, setOrder] = useState(0);
  const [pos, setPos] = useState({ home: 1, row: 1, side: 1 });   // bìa mình đứng thứ mấy ở từng màn
  const [q, setQ] = useState(() => mem("xs.q." + slug) || ""), [found, setFound] = useState(null), [finding, setFinding] = useState(false), [lgOrd, setLgOrd] = useState([]);
  const [logoQ, setLogoQ] = useState("");
  const [showAn, setShowAn] = useState(false);
  const [bx, setBx] = useState({}), [snap, setSnap] = useState(null), [, tick] = useState(0);
  const setTab = k => { setTab_(k); mem("xs.view", k); };   // nhớ tab thử đang xem giữa các lần mở
  // dirty: ô đã sửa chưa gửi; flight: ô đang gửi. Dữ liệu máy chủ về (hỏi định kỳ) không được đè lên những ô này.
  const R = useRef({ dirty: {}, flight: {}, t: 0, cs: [], busy: [], hist: [], last: 0, edited: 0, asked: {}, drag: null, k: 1 });
  R.current.cs = cs;

  const merge = useCallback(srv => srv.map(c => {
    const loc = R.current.cs.find(x => x.id === c.id), ks = new Set([...(R.current.dirty[c.id] || []), ...(R.current.flight[c.id] || [])]);
    if (!loc || !ks.size) return c;
    const o = { ...c }; ks.forEach(k => { o[k] = loc[k]; }); return o;
  }), []);
  const take = useCallback(r => {
    setD({ busy: R.current.busy, ...r }); setErr("");   // lưu giữa lúc máy đang chạy: giữ trạng thái bận, đừng ngừng hỏi
    const list = merge((r.concepts && r.concepts.concepts) || []);
    setCs(list); R.current.cs = list;
    setSel(s => list.some(c => c.id === s) ? s : (r.concepts.pick || (list[0] || {}).id || ""));
  }, [merge]);

  const load = useCallback(async () => {
    const r = await api(`/api/thumbstudio?${P}&e=${encodeURIComponent(slug)}`);
    if (r.error) { setErr(r.error); return; }
    const was = R.current.busy, now = r.busy || [];
    R.current.busy = now;
    take(r);
    if (was.length && !now.length) {   // việc vừa xong: cột trái cập nhật bước; cho phép hỏi kiểm lại nếu bản đã đổi tiếp
      R.current.asked = Object.fromEntries(Object.entries(R.current.asked).map(([k, v]) => [k, { ...v, wait: false }]));
      if (was.includes("ab")) { const s0 = (r.sets || [])[0]; s0 && s0.st === "xong" ? toast(`Đã lưu bộ ${s0.n}: ${s0.v.length} ảnh 4K + tiêu đề`, { action: ["Mở thư mục", () => api("/api/thumbstudio_ab?" + P, { slug, do: "mo", id: s0.id })] }) : toast("Chụp bộ A/B bị lỗi, vào tab Bộ A/B bấm Chụp lại", { err: true }); }
      if (was.includes("faces")) toast("Đã quét lại mặt trong video");
      onChanged && onChanged();
    }
  }, [P, slug, take, onChanged]);
  useEffect(() => { load(); }, [load]);
  const busy = (d && d.busy) || [];
  usePoll(load, 2000, busy.length > 0);

  // ---- lưu ----
  const flush = useCallback(async () => {
    clearTimeout(R.current.t); R.current.t = 0;
    const dirty = R.current.dirty;
    if (!Object.keys(dirty).length) return true;
    R.current.flight = dirty; R.current.dirty = {}; setSaveSt("saving");
    // ô bị bỏ (Tự căn lại) gửi null để máy chủ xoá giá trị cũ
    const body = { slug, concepts: R.current.cs.map(c => { const o = { id: c.id }; (dirty[c.id] || []).forEach(k => { o[k] = c[k] === undefined ? null : c[k]; }); return o; }) };
    const r = await api("/api/thumbstudio_save?" + P, body);
    const fl = R.current.flight; R.current.flight = {};
    if (r.error) {   // trả các ô chưa lưu về hàng chờ để lần sau gửi lại
      Object.entries(fl).forEach(([id, s]) => { R.current.dirty[id] = new Set([...s, ...(R.current.dirty[id] || [])]); });
      setSaveSt("dirty"); toast(r.error, { err: true, retry: () => flush() }); return false;
    }
    take(r); setSaveSt(Object.keys(R.current.dirty).length ? "dirty" : "saved");
    return true;
  }, [P, slug, take]);
  useEffect(() => () => { if (R.current.t) flush(); }, [flush]);   // rời bìa khi còn sửa dở: lưu ngay

  // ---- sửa + hoàn tác ----
  const remember = (id, force) => {   // chụp lại concept trước khi sửa (gộp các lần sửa liên tiếp trong 0,6 giây)
    const now = Date.now(), c = R.current.cs.find(x => x.id === id);
    if (c && (force || now - R.current.last > 600)) { R.current.hist.push({ id, c: JSON.parse(JSON.stringify(c)) }); if (R.current.hist.length > 30) R.current.hist.shift(); }
    R.current.last = now;
  };
  const edit = (id, patch, opt = {}) => {
    if (!opt.noHist) remember(id, opt.force);
    const list = R.current.cs.map(c => c.id === id ? { ...c, ...patch } : c);
    setCs(list); R.current.cs = list; R.current.edited = Date.now();
    const s = R.current.dirty[id] || (R.current.dirty[id] = new Set()); Object.keys(patch).forEach(k => s.add(k));
    setSaveSt("dirty"); clearTimeout(R.current.t); R.current.t = setTimeout(flush, 700);
  };
  const undo = () => {
    const h = R.current.hist.pop(); if (!h) return toast("Không còn bước nào để hoàn tác");
    edit(h.id, Object.fromEntries(VER.map(k => [k, h.c[k]])), { noHist: true }); setSel(h.id);
  };
  // đặt tay chữ / mặt: ghi vào ô của anh, bỏ phần máy tự căn của phần đó, đánh dấu "pin" để vòng tự sửa không dời lại
  const placeText = (c, v, o) => { const a = { ...(c.auto || {}) }; delete a.fs; delete a.tx; delete a.ty;
    edit(c.id, { ...v, auto: a, pin: [...new Set([...(c.pin || []), "text"])] }, o); };
  const placeFace = (c, v, o) => { const a = { ...(c.auto || {}) }; delete a.faceX; delete a.faceY; delete a.faceH; delete a.fs;
    edit(c.id, { ...v, auto: a, pin: [...new Set([...(c.pin || []), "face"])] }, o); };

  // vật chính: gộp vào obj hiện có (lấy vị trí đang hiện nếu concept chưa ghi)
  const setObj = (c, v, o) => { const Lo = (R.current.bx && R.current.bx[c.id] || {}).L, cur_ = (Lo && Lo.obj) || {};
    edit(c.id, { obj: { kind: cur_.kind || "chat", x: cur_.x, y: cur_.y, rot: cur_.rot, scale: cur_.scale, ...(c.obj || {}), ...v } }, o); };

  // đèn nền (25/11/2026): gộp vào đèn hiện có; chưa đặt thì lấy đúng đèn đang thấy. x để trống = đèn đi theo mặt
  const setLight = (c, v, o) => { const l = (R.current.bx && R.current.bx[c.id] || {}).light; if (!l) return;
    edit(c.id, { light: { on: l.on, y: l.y, color: l.color, p: l.p, s: l.s, ...(l.follow ? {} : { x: l.x }), ...v } }, o); };
  // đổi nền chỉ đổi nền: giữ nguyên viền, bóng chữ đang thấy
  const setBg = (c, k) => { const b = (R.current.bx && R.current.bx[c.id]) || {}, st = /^st-/.test(k), jump = st && c.tpl !== "st";
    if (/^thp/.test(k)) return edit(c.id, { bg: k, tpl: "thp" }, { force: true });
    edit(c.id, { bg: k, ...(c.tpl === "thp" && !st ? { tpl: null } : {}), ...(k === "room" ? { bgImg: c.bgImg || roomImg } : {}), ...(jump ? { tpl: "st" } : {}), vien: c.vien || b.vien || null, ...(jump && b.txt === "hard" ? { txt: "hard" } : {}) }, { force: true }); };

  // logo AI (25/11/2026): danh sách logo trên bìa, kéo thả từng cái
  const setLogo = (c, i, v, o) => edit(c.id, { logos: (c.logos || []).map((g, j) => j === i ? { ...g, ...v } : g) }, o);
  const addLogo = (c, g) => { const ls = c.logos || [];
    if (ls.some(x => x.id === g.id)) { setPart(""); return edit(c.id, { logos: ls.filter(x => x.id !== g.id) }, { force: true }); }
    const b = bx[c.id], y = b ? Math.min(540, Math.round(b.text[1] + b.text[3] + 34)) : 470;
    edit(c.id, { logos: [...ls, { id: g.id, ten: g.ten, den: g.den, trang: g.trang, x: (b ? Math.round(b.text[0]) : 60) + ls.length * 168, y, s: 140, rot: 0 }] }, { force: true }); };

  // ---- chạy việc ----
  const run = async (step, ids, quiet) => {
    if (R.current.busy.length) return false;
    if (!(await flush())) return false;
    const r = await api("/api/thumbstudio_run?" + P, { slug, step, ids: ids || [] });
    if (r.error) { toast(r.error, { err: true }); return false; }
    R.current.busy = [step]; setD(x => ({ ...x, busy: [step] }));
    if (!quiet) toast(step === "make" ? "Đang kiểm lại trên ảnh thật (vài giây)" : "Đang quét mặt trong video (vài phút)");
    onChanged && onChanged();
    return true;
  };

  // ---- trạng thái từng concept ----
  const gate = (d && d.gate) || {};
  const rules = (d && d.concepts.rules) || {};
  const fr = useRef({ k: "", v: [] }), fk = JSON.stringify((d && d.faces) || []); if (fr.current.k !== fk) fr.current = { k: fk, v: (d && d.faces) || [] };
  const faces = fr.current.v;
  const base = d ? "/" + d.base : "";
  const cur = x => !!(gate[x.id] && gate[x.id].ver && canon(gate[x.id].ver) === verOf(x));   // kết quả kiểm chậm còn đúng bản này
  const live = x => liveChecks(x, bx[x.id], rules);
  const liveOk = x => { const l = live(x).list; return l.length > 0 && l.every(i => i[0] !== false); };
  const canPick = x => !!x && liveOk(x) && cur(x) && gate[x.id].pass && !busy.length;
  const pickId = d && d.concepts.pick;
  const c = cs.find(x => x.id === sel) || cs[0];
  const ci = c ? cs.indexOf(c) : 0;
  const san = !!c && c.tpl === "anh";   // 28/12/2026: ảnh làm sẵn, không có lớp để kéo sửa
  const tall = isTall(c), frame = !!c && c.tpl === "frame";
  TALL = tall; [FW, FH] = tall ? [1080, 1920] : [1280, 720];
  const [rfeed, setRfeed] = useState(null), [ttl, setTtl] = useState("");
  // điện thoại xem thử của bìa reel: phóng theo chiều cao màn hình (03/12, anh: xem thử mobile là quan trọng nhất)
  const pzOf = () => Math.max(.9, Math.min(1.45, (innerHeight - 270) / 805)), [pz, setPz] = useState(pzOf);   // vừa trọn màn hình, không phải cuộn
  useEffect(() => { const f = () => setPz(pzOf()); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  useEffect(() => { if (tall && !rfeed) api(`/api/vcover?${P}&feed=1`).then(r => setRfeed(r.list || [])); }, [tall]);
  const cTtl = c ? titleStr(c.lines) : "";
  useEffect(() => { setTtl(t => titleStr(parseTitle(t)) === cTtl ? t : cTtl); }, [cTtl, c && c.id]);   // gõ dở ("DÙNG AI /") không bị đè
  const dc0 = useDeferredValue(c), dc = dc0 && c && dc0.id === c.id ? dc0 : c;   // các cỡ thử vẽ sau, kéo thả không phải chờ
  R.current.bx = bx;
  const setBox = useCallback((id, b) => setBx(o => JSON.stringify(o[id]) === JSON.stringify(b) ? o : { ...o, [id]: b }), []);

  // 25/11: bỏ tự kiểm sau mỗi lần sửa (mỗi lần bật 1 Chrome ẩn, lag máy) → nút "Kiểm" rồi mới chốt

  // 03/12/2026 (anh: "thử ảnh bìa không có chỗ duyệt để đưa vào video à"): bìa reel không mặt = 1 nút "Duyệt bìa":
  // máy kiểm, đạt thì chốt + dán vào khung đầu video luôn, không hỏi lại
  const [autoPick, setAutoPick] = useState(null);
  const approve = async x => {
    if (!x) return;
    if (cur(x)) return pickNow(x);
    if (await run("make", [x.id], true)) { setAutoPick(x.id); toast("Đang kiểm bìa, đạt là tự dán vào video"); }
  };
  const picking = useRef(false);   // 03/12: chặn bấm / effect gọi chốt 2 lần cùng lúc (2 lần dán chồng nhau làm hỏng MP4)
  const pickNow = async x => {
    if (picking.current) return;
    if (!canPick(x)) return toast(gate[x.id] && !gate[x.id].pass ? "Bìa còn trượt cổng kiểm (mục đỏ phía trên), sửa rồi bấm Duyệt lại" : "Đợi máy kiểm xong đã", { err: true });
    if (!(await flush())) return;
    picking.current = true;
    const r = await api("/api/thumbstudio_pick?" + P, { slug, id: x.id }).finally(() => { picking.current = false; });
    if (r.error) return toast(r.error, { err: true });
    take(r); toast("Đã duyệt bìa · đã dán vào khung đầu video, sẵn sàng hẹn giờ đăng"); onChanged && onChanged();
  };
  useEffect(() => {
    if (!autoPick || busy.length) return;
    const x = cs.find(y => y.id === autoPick);
    if (!x || !cur(x)) return;
    setAutoPick(null); pickNow(x);
  });

  const choose = async id => {
    const x = cs.find(y => y.id === id);
    if (!x) return;
    const i = cs.indexOf(x);
    if (!canPick(x)) return toast(busy.length ? "Đợi máy kiểm xong đã" : !liveOk(x) ? `Concept ${L(i)} còn lỗi bố cục (mục đỏ ở Kiểm ngay)` : !cur(x) ? `Concept ${L(i)} chưa kiểm bản mới` : `Concept ${L(i)} còn trượt cổng kiểm, chưa chốt được`);
    if (pickId === id && !stalePick) return toast(`Concept ${L(i)} đã là ảnh bìa`);
    if (!(await ask({ title: `Chốt concept ${L(i)} làm ảnh bìa?`, html: `“${say(x)}” · ${x.title || ""}<br><small>Ảnh máy đã chụp và kiểm được chép ra cover.png để đăng.</small>`, yes: "Chọn bìa này" }))) return;
    if (!(await flush())) return;
    const r = await api("/api/thumbstudio_pick?" + P, { slug, id });
    if (r.error) return toast(r.error, { err: true });
    take(r); toast(`Đã chốt concept ${L(i)} làm ảnh bìa`); onChanged && onChanged();
  };

  // ---- kéo thả trên khung lớn ----
  const B = c && bx[c.id];
  const toCv = e => { const r = R.current.cv.getBoundingClientRect(), k = r.width / FW; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
  const down = e => {
    if (!c || !B || c.tpl === "anh" || e.button > 0) return;
    const p = toCv(e), h = e.target.dataset.h, Lo = B.L;
    // ưu tiên theo lớp trên cùng: chữ → khuôn mặt → vật chính → thân người
    const li = (B.logos || []).findLastIndex(b => inside(p, b, 4));
    const mode = h === "light" ? "light" : h || (li >= 0 ? "logo-" + li : inside(p, B.text, 6) ? "text" : inside(p, B.face, 10) ? "face" : inside(p, B.obj) ? "obj" : inside(p, B.body) ? "face" : "");
    setPart(mode.replace("size-", "")); if (!mode) return;
    remember(c.id, true);
    const lm = /logo-(\d+)$/.exec(mode), lg = lm && { i: +lm[1], ...(c.logos || [])[+lm[1]] };
    R.current.drag = { lg, lt: B.light, mode, p, moved: false, id: c.id, tx: Lo.tx, ty: Lo.ty, fs: Lo.fs, fx: Lo.faceX, fy: Lo.faceY, fh: Lo.faceH, tw: B.text[2], bh: (B.body || B.img)[3], ob: Lo.obj, ow: B.obj && B.obj[2] };
    e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault();
  };
  const move = e => {
    const g = R.current.drag; if (!g) return;
    const p = toCv(e), dx = p[0] - g.p[0], dy = p[1] - g.p[1];
    if (!g.moved && Math.hypot(dx, dy) < 3) return;
    g.moved = true;
    const x = R.current.cs.find(y => y.id === g.id), o = { noHist: true };
    if (g.mode === "text") {   // hít vào lề 56 px (trái / trên / phải)
      let tx = Math.round(g.tx + dx), ty = Math.round(g.ty + dy); const s = [];
      if (Math.abs(tx - M) < 10) { tx = M; s.push("x"); } else if (Math.abs(tx + g.tw - (FW - M)) < 10) { tx = FW - M - g.tw; s.push("r"); }
      if (Math.abs(ty - M) < 10) { ty = M; s.push("y"); }
      setSnap(s); placeText(x, { tx, ty, fs: g.fs }, o);
    } else if (g.mode === "size-text") placeText(x, { tx: g.tx, ty: g.ty, fs: Math.max(30, Math.min(260, Math.round(g.fs * (g.tw + dx) / Math.max(g.tw, 1)))) }, o);
    else if (g.mode === "face") { let fy = Math.round(g.fy + dy); if (Math.abs(fy) < 10) fy = 0; placeFace(x, { faceX: +(g.fx + dx / FW).toFixed(4), faceY: fy, faceH: g.fh }, o); }
    else if (g.mode === "obj" && g.ob) setObj(x, { x: Math.round(g.ob.x + dx), y: Math.round(g.ob.y + dy) }, o);
    else if (g.mode === "size-obj" && g.ob) setObj(x, { scale: +Math.max(0.4, Math.min(1.8, g.ob.scale * (g.ow + dx) / Math.max(g.ow, 1))).toFixed(3) }, o);
    else if (g.mode === "light") setLight(x, { on: true, x: +Math.max(-.1, Math.min(1.1, g.lt.x + dx / FW)).toFixed(4), y: +Math.max(-.1, Math.min(1.1, g.lt.y + dy / FH)).toFixed(4) }, o);
    else if (g.mode.startsWith("size-logo")) setLogo(x, g.lg.i, { s: Math.max(40, Math.min(520, Math.round(g.lg.s + Math.max(dx, dy)))) }, o);
    else if (g.mode.startsWith("logo") && g.lg) setLogo(x, g.lg.i, { x: Math.round(g.lg.x + dx), y: Math.round(g.lg.y + dy) }, o);
    else if (g.mode === "size-face") placeFace(x, { faceX: g.fx, faceY: g.fy, faceH: +Math.max(0.5, Math.min(2.2, g.fh * (g.bh - dy) / Math.max(g.bh, 1))).toFixed(3) }, o);
  };
  const up = e => {
    const g = R.current.drag; R.current.drag = null; setSnap(null);
    if (!g || g.moved) return;
    R.current.hist.pop();   // chỉ bấm, không kéo: không tính là 1 bước
    if (g.mode !== "text" || !B) return;
    const p = toCv(e), w = B.words.find(w => inside(p, w.b, 4));   // bấm vào 1 chữ: đổi màu trắng → xanh chanh → hồng
    if (!w) return;
    const [li, wi] = w.k.split("-").map(Number), x = R.current.cs.find(y => y.id === g.id), cur_ = (x.lines[li][wi] || [])[1] || "";
    const nx = COLORS[(COLORS.findIndex(q => q[0] === cur_) + 1) % COLORS.length][0];
    edit(x.id, { lines: x.lines.map((l, i) => i !== li ? l : l.map((ww, j) => j !== wi ? ww : [ww[0], nx])) }, { force: true });
  };
  // lăn chuột trên chữ = đổi cỡ chữ, trên mặt = đổi cỡ người (listener thường không chặn được cuộn trang nên gắn tay)
  useEffect(() => {
    const el = R.current.cv; if (!el) return;
    const wh = e => {
      const x = R.current.cs.find(y => y.id === sel), b = x && bx[x.id]; if (!b || x.tpl === "anh") return;
      const p = toCv(e), Lo = b.L, up_ = e.deltaY < 0;
      const li = (b.logos || []).findLastIndex(q => inside(p, q, 4));
      if (b.light && b.light.on && (e.target.dataset || {}).h === "light") { e.preventDefault(); setPart("light"); setLight(x, { s: +Math.max(.3, Math.min(2, b.light.s + (up_ ? .04 : -.04))).toFixed(2) }); }
      else if (li >= 0) { const g = x.logos[li]; e.preventDefault(); setPart("logo-" + li);
        setLogo(x, li, e.shiftKey ? { rot: Math.round(((g.rot || 0) + ((e.deltaY || e.deltaX) < 0 ? 2 : -2))) } : { s: Math.max(40, Math.min(520, g.s + (up_ ? 5 : -5))), x: g.x - (up_ ? 2.5 : -2.5), y: g.y - (up_ ? 2.5 : -2.5) }); }
      else if (inside(p, b.text, 6)) { e.preventDefault(); setPart("text"); placeText(x, { tx: Lo.tx, ty: Lo.ty, fs: Math.max(30, Math.min(260, Lo.fs + (up_ ? 4 : -4))) }); }
      else if (b.obj && Lo.obj && inside(p, b.obj) && !inside(p, b.face, 10)) { e.preventDefault(); setPart("obj");   // lăn = cỡ, Shift + lăn = xoay
        setObj(x, e.shiftKey ? { rot: Math.round((Lo.obj.rot + ((e.deltaY || e.deltaX) < 0 ? 1 : -1)) * 10) / 10 } : { scale: +Math.max(0.4, Math.min(1.8, Lo.obj.scale + (up_ ? 0.02 : -0.02))).toFixed(3) }); }
      else if (inside(p, b.body) || inside(p, b.face, 10)) { e.preventDefault(); setPart("face"); placeFace(x, { faceX: Lo.faceX, faceY: Lo.faceY, faceH: +Math.max(0.5, Math.min(2.2, Lo.faceH + (up_ ? 0.02 : -0.02))).toFixed(3) }); }
    };
    el.addEventListener("wheel", wh, { passive: false }); return () => el.removeEventListener("wheel", wh);
  });

  // ---- feed đối thủ ----
  const onPut = useMemo(() => Object.fromEntries(["home", "row", "side"].map(k => [k, i => setPos(p => ({ ...p, [k]: i }))])), []);
  const mine0 = useMemo(() => !dc ? [] : all3 ? [dc, ...cs.filter(x => x.id !== dc.id)].slice(0, 3).sort((a, b) => cs.findIndex(x => x.id === a.id) - cs.findIndex(x => x.id === b.id)) : [dc], [all3, dc, all3 ? cs : null]);
  // 28/11/2026: bìa đang dùng trên YouTube (concepts.json → old) đứng cạnh bản mới trong feed, nhãn "Cũ"
  const mine = useMemo(() => d && d.old && dc ? [...mine0, { id: "_old", title: dc.title, oldImg: "/" + d.old }] : mine0, [mine0, d && d.old, dc && dc.title]);
  const find = async (text, cached) => {
    const t = text.trim(), n = R.current.fq = (R.current.fq || 0) + 1; mem("xs.q." + slug, t);
    if (!t) { setFound(null); return; }
    if (!cached) setFinding(true);
    const r = await api(`/api/thumb_search?${P}&q=${encodeURIComponent(t)}${cached ? "&cached=1" : ""}`);
    if (n !== R.current.fq) return;   // đã gõ từ khoá khác
    setFinding(false);
    if (r.error) return toast("Chưa lấy được kết quả YouTube: " + r.error, { err: true, retry: () => find(t) });
    setFound(r.list && r.list.length ? r.list : null);
    if (!cached && !(r.list || []).length) toast("YouTube không trả kết quả nào cho từ khoá này");
  };
  useEffect(() => { if (q) find(q, true); }, []);
  // hai cột cao đúng phần còn lại của màn hình, mỗi cột tự cuộn: khung sửa và feed luôn cùng trong tầm mắt
  const twoRef = useRef(null), [topY, setTopY] = useState(120), ready = !!d;
  useLayoutEffect(() => { const el = twoRef.current; if (!el) return;
    const f = () => setTopY(Math.round(el.getBoundingClientRect().top - el.closest(".pg-thumbs").getBoundingClientRect().top)); f();
    const ro = new ResizeObserver(f); ro.observe(el.parentElement.firstElementChild); addEventListener("resize", f); return () => { ro.disconnect(); removeEventListener("resize", f); }; }, [ready]);
  useEffect(() => { const el = document.querySelector(".pg-thumbs .xs-ct.on"); if (el) el.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [sel, ready]);

  const pc = pickId && cs.find(x => x.id === pickId);
  const pab = d && d.concepts.pick_ab, pset = pab && (d.sets || []).find(x => x.id === pab.id), psn = pset && pset.v.find(v => v.k === pab.k);   // bìa lấy từ bộ A/B
  const stalePick = !!(pc && (psn ? verOf(pc) !== verOf(psn.c) : !cur(pc)));

  // ---- phím tắt ----
  const K = useRef(); K.current = { cs, sel, choose, undo, part, c, B, placeText, placeFace, setObj, setLogo, addLogo, setLight };
  useEffect(() => {
    const k = e => {
      const t = e.target, s = K.current;
      if (e.altKey || e.defaultPrevented || document.querySelector(".rr-ask")) return;
      const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { if (!typing) { e.preventDefault(); s.undo(); } return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && !e.shiftKey) { e.preventDefault(); s.saveSet && s.saveSet(); return; }
      if (e.metaKey || e.ctrlKey || typing) return;
      if (e.shiftKey && /^Digit[123]$/.test(e.code)) { e.preventDefault(); s.c && s.swap && s.swap(s.c.id, +e.code.slice(5) - 1); return; }
      if (e.key === "Enter" && t && t.closest && t.closest("button,a")) return;   // Enter trên nút đang focus là bấm nút đó
      if (/^[1-9]$/.test(e.key) && s.cs[+e.key - 1]) { e.preventDefault(); setSel(s.cs[+e.key - 1].id); }
      else if (e.key === "Enter" && s.sel) { e.preventDefault(); s.choose(s.sel); }
      else if (e.key === "Escape") setPart("");
      else if ((e.key === "Backspace" || e.key === "Delete") && s.c && /^logo-/.test(s.part)) { const g = (s.c.logos || [])[+s.part.slice(5)]; if (g) { e.preventDefault(); s.addLogo(s.c, g); } }
      else if ((e.key === "Backspace" || e.key === "Delete") && s.c && s.part === "light") { e.preventDefault(); s.setLight(s.c, { on: false }, { force: true }); setPart(""); }
      else if ((e.key === "Backspace" || e.key === "Delete") && s.c && s.part === "obj") { e.preventDefault(); s.setObj(s.c, { kind: "none" }, { force: true }); setPart(""); }   // ô Đồ vật đã bỏ (25/11): vật cũ còn trên bìa thì chọn rồi Delete
      else if (/^Arrow/.test(e.key) && s.part && s.c && s.B) {   // nhích phần đang chọn 1 px, Shift = 10 px
        e.preventDefault();
        const n = e.shiftKey ? 10 : 1, dx = e.key === "ArrowLeft" ? -n : e.key === "ArrowRight" ? n : 0, dy = e.key === "ArrowUp" ? -n : e.key === "ArrowDown" ? n : 0, Lo = s.B.L;
        if (/^logo-/.test(s.part)) { const i = +s.part.slice(5), g = (s.c.logos || [])[i]; if (g) s.setLogo(s.c, i, { x: g.x + dx, y: g.y + dy }); }
        else if (s.part === "light") { const l = s.B.light; if (l && l.on) s.setLight(s.c, { x: +(l.x + dx / FW).toFixed(4), y: +(l.y + dy / FH).toFixed(4) }); }
        else if (s.part === "text") s.placeText(s.c, { tx: Lo.tx + dx, ty: Lo.ty + dy, fs: Lo.fs });
        else if (s.part === "obj") { if (Lo.obj) s.setObj(s.c, { x: Lo.obj.x + dx, y: Lo.obj.y + dy }); }
        else s.placeFace(s.c, { faceX: +(Lo.faceX + dx / FW).toFixed(4), faceY: Lo.faceY + dy, faceH: Lo.faceH });
      }
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);
  useKeys("Xưởng ảnh bìa", [["1 / 2 / 3", "Chọn concept A / B / C"], ["Kéo trên ảnh", "Dời chữ hoặc mặt; góc vàng / lăn chuột để đổi cỡ"], ["Bấm vào 1 chữ", "Đổi màu chữ đó"],
["← ↑ → ↓", "Nhích phần đang chọn 1 px (Shift: 10 px)"], ["⌘Z", "Hoàn tác (30 bước)"], ["⌘S", "Lưu bộ A/B (3 bản đầu dải)"], ["⇧1 / ⇧2 / ⇧3", "Đưa bản đang chọn vào ô A / B / C"], ["Enter", "Chốt concept đang chọn làm ảnh bìa"]]);
  useChatCtx(() => d ? { thumb: { slug, video: d.concepts.video, concept: c && { id: c.id, words: say(c), title: c.title, face: c.face, layout: bx[c.id] && { tx: bx[c.id].L.tx, ty: bx[c.id].L.ty, fs: bx[c.id].L.fs, faceX: bx[c.id].L.faceX, faceY: bx[c.id].L.faceY, faceH: bx[c.id].L.faceH },
    live_fails: live(c).list.filter(x => x[0] === false).map(x => x[1]), checked: cur(c), pass: cur(c) && gate[c.id].pass }, pick: pickId, file: `data/${d.base}concepts.json`, drawer: "tools/xuong_draw.js" } } : null);

  if (err) return <div className="empty">{err}</div>;
  if (!d) return <div className="empty">Đang tải…</div>;

  const checking = busy.includes("make");
  // ---- thẻ trạng thái của 1 concept ----
  const badge = x => {
    const lv = live(x).list, lbad = lv.filter(i => i[0] === false).length;
    if (lbad) return <span className="xb no">Lỗi bố cục {lbad}</span>;
    if (!cur(x)) return checking ? <span className="xb run"><i className="spin" />đang kiểm</span> : <span className="xb old">chờ kiểm</span>;
    const g = gate[x.id], ms = g.gate.filter(i => i[0] !== null), bad = ms.filter(i => i[0] === false).length;
    return g.pass ? <span className="xb ok">✓ {ms.length - bad}/{ms.length}</span> : <span className="xb no">Trượt {bad}</span>;
  };

  // 23/11/2026 (anh duyệt): bỏ thanh bước, brief, 3 thẻ concept to và mục Chốt riêng → 1 thanh trên cùng (concept nhỏ + lưu + chốt),
  // dưới là khung sửa + bảng bên phải; Cỡ nhỏ / Feed đối thủ / Nheo mắt / Kiểm thành tab ngay dưới khung. Tạm bỏ vật SVG (thẻ chat…):
  // bìa chỉ còn hình mặt + chữ + tiêu đề.
  const lv = c ? live(c) : { list: [], hits: [] };
  const pct = (v, of) => (v / of * 100) + "%";
  const boxSt = b => b && { left: pct(b[0], FW), top: pct(b[1], FH), width: pct(b[2], FW), height: pct(b[3], FH) };
  const dz0 = rules.dur_zone || [0.82, 0.86, 0.18, 0.14];
  const coverV = encodeURIComponent(d.concepts.picked_at || d.v);
  const g = c && gate[c.id], gc = c && cur(c);
  const why = !c ? "" : busy.length ? "Đợi máy kiểm xong" : !liveOk(c) ? "Còn mục đỏ ở tab Kiểm" : !cur(c) ? "Bấm Kiểm trước" : g && !g.pass ? "Còn trượt cổng: sửa rồi máy tự kiểm lại" : "Phím Enter";

  // ---- xoá / lấy lại 1 bản ----
  const bin = d.concepts.xoa || [];
  const delCon = async (id, on) => {
    const i = cs.findIndex(x => x.id === id);
    if (!(await flush())) return;
    const r = await api("/api/thumbstudio_concept?" + P, { slug, id, on });
    if (r.error) return toast(r.error, { err: true });
    delete R.current.dirty[id]; R.current.hist = R.current.hist.filter(h => h.id !== id);
    take(r);
    if (on) { if (id === sel) { const ls = r.concepts.concepts; setSel((ls[Math.min(i, ls.length - 1)] || {}).id); }
      toast(`Đã xoá bản ${L(i)}`, { action: ["Hoàn tác", () => delCon(id, false)] }); }
    else setSel(id);
    onChanged && onChanged();
  };

  // ---- bộ A/B: 3 bản đầu dải = A, B, C ----
  const con = async (body, pickNew) => {
    if (!(await flush())) return;
    const was = new Set(cs.map(x => x.id)), r = await api("/api/thumbstudio_concept?" + P, { slug, ...body });
    if (r.error) return toast(r.error, { err: true });
    take(r);
    if (pickNew) { const n = r.concepts.concepts.find(x => !was.has(x.id)); if (n) setSel(n.id); }
  };
  const dup = () => c && con({ do: "dup", id: c.id, to: cs.length }, true);
  const swap = (id, to) => { if (to < cs.length && cs.findIndex(x => x.id === id) !== to) con({ do: "swap", id, to }); };
  const saveSet = async () => {
    const ls = cs.slice(0, 3), m = abMode(ls);
    if (busy.length) return toast("Máy đang bận, đợi vài giây");
    if (ls.length < 2) return toast("Cần ít nhất 2 bản. Bấm ô + để nhân bản rồi sửa khác đi", { err: true });
    const same = []; ls.forEach((x, i) => ls.forEach((y, j) => { if (j > i && imgOf(x) === imgOf(y) && (x.title || "").trim() === (y.title || "").trim()) same.push(L(i) + " và " + L(j)); }));
    if (same.length) return toast(`${same.join(", ")} giống hệt nhau, test sẽ vô nghĩa. Sửa khác đi rồi lưu`, { err: true });
    if (!(await flush())) return;
    const r = await api("/api/thumbstudio_ab?" + P, { slug, do: "luu", ids: ls.map(x => x.id) });
    if (r.error) return toast(r.error, { err: true });
    R.current.busy = r.busy || []; take(r); setTab("ab"); toast(`Đang chụp ${ls.length} ảnh 4K (test ${m.name})`);
  };
  const abAct = async (do_, id, x = {}) => {
    if (do_ === "sua") { if (!(await flush())) return; }
    const was = new Set(cs.map(y => y.id)), r = await api("/api/thumbstudio_ab?" + P, { slug, do: do_, id, ...x });
    if (r.error) return toast(r.error, { err: true });
    if (do_ === "lai") R.current.busy = r.busy || [];
    take(r);
    if (do_ === "xoa") toast("Đã xoá bộ, cả ảnh trong thư mục thành phẩm", { action: ["Hoàn tác", () => abAct("lay", id)] });
    if (do_ === "bia") { toast(`Đã đặt bản ${x.k} làm bìa chính`); onChanged && onChanged(); }
    if (do_ === "sua") { const n = r.concepts.concepts.find(y => !was.has(y.id)); if (n) { setSel(n.id); toast("Đã chép thành bản nháp " + L(r.concepts.concepts.indexOf(n))); } }
  };
  K.current.saveSet = saveSet; K.current.swap = swap;

  // ---- thanh trên: chọn bản + trạng thái + chốt ----
  const dot = x => { const bad = live(x).list.some(i => i[0] === false), g = gate[x.id]; return bad ? ["no", "lỗi bố cục"] : !cur(x) ? ["old", "chờ kiểm"] : g.pass ? ["ok", "đã qua kiểm"] : ["no", "trượt kiểm"]; };
  const bar = <div className="xs-bar">
    <div className="xs-tabs" role="tablist" aria-label="Các bản bìa">
      {!cs.length && <span className="meta">Chưa có concept nào. Nhờ Claude ở trang Chat viết 3 concept vào concepts.json.</span>}
      {cs.map((x, i) => { const dt = dot(x); return <span key={x.id} className={"xs-fw" + (i < 3 ? " ab" : "") + (i === 3 ? " n1" : "")} draggable onDragStart={e => { e.dataTransfer.setData("text/xs", x.id); e.dataTransfer.effectAllowed = "move"; }}
        onDragOver={e => { if (e.dataTransfer.types.includes("text/xs")) { e.preventDefault(); e.currentTarget.classList.add("dz-on"); } }} onDragLeave={e => e.currentTarget.classList.remove("dz-on")}
        onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove("dz-on"); const id = e.dataTransfer.getData("text/xs"); if (id) swap(id, i); }}><button type="button" role="tab" aria-selected={x.id === (c && c.id)} title={`${i < 3 ? "Bộ A/B · " : "Nháp · "}${L(i)}${x.kieu ? " (" + x.kieu + ")" : ""} · ${say(x)} · ${dt[1]} · kéo thả để đổi chỗ${i < 9 ? " · phím " + (i + 1) : ""}`}
        className={"xs-ct" + (c && x.id === c.id ? " on" : "")} onClick={() => setSel(x.id)}>
        <span className="xs-ci"><Live c={x} faces={faces} base={base} w={tall ? 43 : 76} onBox={b => setBox(x.id, b)} /><b className="xs-lt">{pickId === x.id ? "✓ " : ""}{L(i)}</b><i className={"xs-dot " + dt[0]} /></span>
      </button>{cs.length > 1 && <button type="button" className="xs-del" title={`Xoá bản ${L(i)}`} aria-label={`Xoá bản ${L(i)}`} onClick={() => delCon(x.id, true)}>×</button>}</span>; })}
      {c && <button type="button" className="xs-new" title={cs.length < 3 ? `Nhân bản ${L(ci)} vào ô ${L(cs.length)}` : `Nhân bản ${L(ci)} thành nháp`} aria-label="Nhân bản bản đang chọn" onClick={dup}>+{cs.length < 3 ? " " + L(cs.length) : ""}</button>}
      {bin.length > 0 && <button type="button" className="btn sm xs-bin" title={"Lấy lại bản vừa xoá: " + say(bin[bin.length - 1])} onClick={() => delCon(bin[bin.length - 1].id, false)}>↩ {bin.length}</button>}
    </div>
    <div className="xs-tools">
      <span className={"xs-save " + saveSt}>{saveSt === "saving" ? "đang lưu…" : saveSt === "dirty" ? "chưa lưu" : saveSt === "saved" ? "✓ đã lưu" : ""}</span>
      <button className="btn sm" onClick={undo} title="Hoàn tác (⌘Z)" aria-label="Hoàn tác">↶</button>
      {c && !san && <button className="btn sm" title="Bỏ mọi vị trí đặt tay + phần máy tự chỉnh, về bố cục tự căn" onClick={() => edit(c.id, { auto: null, pin: null, tx: null, ty: null, fs: null, faceY: null }, { force: true })}>Tự căn</button>}
      {!frame && !san && <button className="btn sm" disabled={!!busy.length} onClick={() => run("faces")} title="Quét lại video để chọn 8 khung mặt đẹp nhất">{busy.includes("faces") ? <><i className="spin" />Đang quét…</> : "Quét mặt"}</button>}
      {pc && <a className="xs-cov" href={`${base}cover.png?v=${coverV}`} target="_blank" rel="noopener" title={`Bìa đã chốt: concept ${L(cs.indexOf(pc))}${d.concepts.picked_at ? " · " + d.concepts.picked_at : ""}`}>
        <img src={`${base}cover.png?v=${coverV}`} alt="Bìa đã chốt" /></a>}
      {c && !cur(c) && <button className="btn sm" disabled={!!busy.length || !liveOk(c)} onClick={() => run("make", [c.id])} title="Máy chụp bản này và kiểm (vài giây), đạt thì hiện nút Chốt">{checking ? <><i className="spin" />Đang kiểm</> : `Kiểm ${L(ci)}`}</button>}
      {c && cur(c) && <button className="btn sm" disabled={!canPick(c) || (pickId === c.id && !stalePick)} onClick={() => choose(c.id)} title={why}>
        {pickId === c.id && !stalePick ? `✓ ${L(ci)} là bìa` : `Chốt ${L(ci)}`}</button>}
      {c && !tall && <button className="btn sm p" disabled={!!busy.length || cs.length < 2} onClick={saveSet} title={cs.length < 2 ? "Cần ít nhất 2 bản: bấm ô + để nhân bản" : `Chụp ${cs.slice(0, 3).map((x, i) => L(i)).join(", ")} một lần, test ${abMode(cs.slice(0, 3)).name} · ⌘S`}>{busy.includes("ab") ? <><i className="spin" />Đang lưu</> : "Lưu bộ A/B"}</button>}
    </div>
  </div>;

  // ---- khung sửa trực tiếp ----
  const canvas = c && <div className="xs-cvw">
    <div className={"xs-cv" + (part ? " sel-" + part : "")} style={tall ? { width: "min(100%, 400px)", margin: "0 auto" } : undefined} ref={el => { R.current.cv = el; }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Live c={c} faces={faces} base={base} onBox={b => setBox(c.id, b)} />
      <div className="xs-ov" aria-hidden="true">
        <i className="gd l" style={{ left: pct(M, FW) }} /><i className="gd l" style={{ left: pct(FW - M, FW) }} /><i className="gd t" style={{ top: pct(M, FH) }} />
        {snap && snap.includes("x") && <i className="gd l on" style={{ left: pct(M, FW) }} />}{snap && snap.includes("r") && <i className="gd l on" style={{ left: pct(FW - M, FW) }} />}{snap && snap.includes("y") && <i className="gd t on" style={{ top: pct(M, FH) }} />}
        {tall ? <><i className="dz" style={boxSt([0, 0, FW, 240])}><span>lưới 3:4 xén</span></i><i className="dz" style={boxSt([0, 1680, FW, 240])}><span>lưới 3:4 xén</span></i></>
          : <i className="dz" style={boxSt([dz0[0] * FW, dz0[1] * FH, dz0[2] * FW, dz0[3] * FH])}><span>thời lượng</span></i>}
        {B && !san && <i className={"bx tx" + (part === "text" ? " on" : "")} style={boxSt(B.text)}><b data-h="size-text" title="Kéo để đổi cỡ chữ" /></i>}
        {B && B.obj && <i className={"bx ob" + (part === "obj" ? " on" : "")} style={boxSt(B.obj)}><b data-h="size-obj" title="Kéo để đổi cỡ đồ vật · Shift + lăn chuột để xoay · Delete để bỏ" /></i>}
        {B && (B.logos || []).map((b, i) => <i key={i} className={"bx ob" + (part === "logo-" + i ? " on" : "")} style={boxSt(b)}><b data-h={"size-logo-" + i} title="Kéo để đổi cỡ logo · Shift + lăn để xoay · Delete để bỏ" /></i>)}
        {B && B.face && <i className={"bx fc" + (part === "face" ? " on" : "")} style={boxSt(B.face)}><b data-h="size-face" title="Kéo lên / xuống để đổi cỡ người" /></i>}
        {B && B.light && B.light.on && <i className={"lamp" + (part === "light" ? " on" : "")} data-h="light" title="Kéo để dời đèn · lăn chuột đổi cỡ · Delete để tắt" style={{ left: pct(B.light.x * FW, FW), top: pct(B.light.y * FH, FH), background: B.light.color }} />}
        {lv.hits.map((h, i) => <i key={i} className="hit" style={boxSt(h)} />)}
      </div>
    </div>
    <div className="xs-cvb meta">
      {lv.list.filter(x => x[0] === false).length ? lv.list.filter(x => x[0] === false).map(x => <button key={x[1]} type="button" className="xs-er" title={x[2]} onClick={() => setTab("gate")}>✗ {x[1]}</button>)
        : san ? <span>Ảnh làm sẵn · muốn sửa chữ hay màu thì nhắn Claude ở Chat</span> : <span title="Kéo chữ / mặt / đèn / logo · lăn chuột đổi cỡ · bấm 1 chữ đổi màu · ←↑→↓ nhích">Kéo để dời · lăn để đổi cỡ · bấm chữ để đổi màu</span>}<span className="sp" />
      {B && !san && <span className="num">chữ {B.L.fs} · mặt ×{B.L.faceH.toFixed(2)}</span>}
    </div>
    {stalePick && pickId === c.id && <div className="xs-warn">Concept này đã sửa sau khi chốt: bấm Kiểm rồi chốt lại để cover.png là bản mới.</div>}
  </div>;

  // ---- xoá mặt + preset bố cục (25/11/2026) ----
  const roomImg = (cs.find(x => x.bgImg) || {}).bgImg || "";
  const anS = new Set(d.an || []);
  const delFace = async (f, on) => {
    const r = await api("/api/thumbstudio_face?" + P, { slug, id: f.id, on });
    if (r.error) return toast(r.error, { err: true });
    take(r);
    if (on) { const n = cs.filter(x => x.face === f.id).length; toast(`Đã xoá mặt “${f.label || f.id}” khỏi danh sách${n ? ` (${n} bìa đang dùng vẫn giữ ảnh)` : ""}`, { action: ["Hoàn tác", () => delFace(f, false)] }); }
  };
  const tEst = ls => Math.max(1, ...(ls || []).map(l => l.reduce((n, w) => n + String(w[0] || "").length * 0.7, 0) + (l.length - 1) * 0.155));   // bề rộng chữ ước lượng (em)
  const savePreset = async () => {
    const F = B && B.face, o = B && B.L; if (!F) return;
    const ps = d.presets || [], name = await ask({ title: "Lưu preset", html: "<small>Lưu vị trí + cỡ ảnh, lật gương, nền, viền, đèn, vị trí + cỡ chữ. Dùng được cho mọi video của dự án; chữ, ảnh mặt và logo của bìa kia giữ nguyên. Trùng tên thì ghi đè.</small>", input: "Preset " + (ps.length + 1), placeholder: "Tên preset", yes: "Lưu" });
    if (name == null || !name.trim()) return;
    const old = ps.find(x => x.name.toLowerCase() === name.trim().toLowerCase());
    if (old && !(await ask({ title: `Ghi đè preset “${old.name}”?`, yes: "Ghi đè" }))) return;
    const r1 = n => Math.round(n * 10) / 10;
    const fr = c.tpl === "frame" ? { tpl: "frame", fmt: c.fmt || "16:9", faceX: o.faceX, faceY: o.faceY, faceH: o.faceH, pinText: (c.pin || []).includes("text") } : null;   // khuôn frame: nhớ thẳng vị trí + độ phóng
    if (fr) { const r = await api("/api/thumbstudio_preset?" + P, { slug, preset: { name, fx: r1(F[0] + F[2] / 2), fy: r1(F[1] + F[3] / 2), fh: r1(F[3]), tx: o.tx, ty: o.ty, fs: o.fs, te: +tEst(c.lines).toFixed(3), ...fr } });
      if (r.error) return toast(r.error, { err: true }); take(r); return toast(`Đã lưu preset “${name.trim()}”`); }
    const r = await api("/api/thumbstudio_preset?" + P, { slug, preset: { name, fx: r1(F[0] + F[2] / 2), fy: r1(F[1] + F[3] / 2), fh: r1(F[3]), flip: !!c.flip, tpl: c.tpl || null, bg: c.bg || null, faceStyle: c.faceStyle || null, vien: c.vien || null, light: c.light || null, txt: c.txt || null, tx: o.tx, ty: o.ty, fs: o.fs, te: +tEst(c.lines).toFixed(3) } });
    if (r.error) return toast(r.error, { err: true });
    take(r); toast(`Đã lưu preset “${name.trim()}”`);
  };
  // áp theo KHUÔN MẶT trên khung (tâm + chiều cao), không theo số của ảnh cũ: đổi ảnh khác mặt vẫn nằm đúng chỗ
  const presetPatch = (x, p) => {
    // reel: chữ luôn căn giữa (tiêu đề mỗi bìa dài ngắn khác nhau) → chỉ nhớ độ cao + cỡ chữ, không nhớ vị trí ngang
    if (p.tpl === "frame") { const ctr = p.fmt === "9:16";
      return { faceX: p.faceX, faceY: p.faceY, faceH: p.faceH, auto: {}, ...(p.pinText ? { tx: ctr ? null : p.tx, ty: p.ty, fs: p.fs, pin: ["text", "face"] } : { tx: null, ty: null, fs: p.fs, pin: ["face"] }) }; }
    if (!window.xuongBoxes) return null;
    const bgOk = p.bg !== "room" || x.bgImg || roomImg;
    const o = { tpl: p.tpl, faceStyle: p.faceStyle, vien: p.vien || null, light: p.light || null, txt: p.txt || null, flip: !!p.flip, ...(bgOk ? { bg: p.bg, ...(p.bg === "room" ? { bgImg: x.bgImg || roomImg } : {}) } : {}), auto: {}, pin: ["text", "face"] };
    const e = tEst(x.lines), y = { ...x, ...o, tx: p.tx, ty: p.ty, fs: p.fs, faceX: 0.7, faceY: 0, faceH: 1 }, at = () => window.xuongBoxes(y, faces);
    let b = at(); if (!b.face) return null;
    y.faceH = +Math.max(0.3, Math.min(3.5, p.fh / b.face[3])).toFixed(3); b = at();
    y.faceX = +(0.7 + (p.fx - b.face[0] - b.face[2] / 2) / FW).toFixed(4);
    y.faceY = Math.round(p.fy - b.face[1] - b.face[3] / 2); b = at();
    if (b.body) { const gap = FH - (b.body[1] + b.body[3]); if (gap > 0) y.faceY += Math.ceil(gap); }   // không để hở đáy thân
    return { ...o, tx: p.tx, ty: p.ty, fs: e > p.te ? Math.max(40, Math.round(p.fs * p.te / e)) : p.fs, faceX: y.faceX, faceY: y.faceY, faceH: y.faceH };
  };
  const delPreset = async p => {
    if (!(await ask({ title: `Xoá preset “${p.name}”?`, html: "Các bìa đã áp preset này không bị ảnh hưởng.", yes: "Xoá", danger: true }))) return;
    const r = await api("/api/thumbstudio_preset?" + P, { slug, del: p.id });
    if (r.error) return toast(r.error, { err: true });
    take(r);
  };
  const presetBlk = c && <div className="xs-r">
    <span className="xs-kk">Preset</span>
    <div className="xs-row">{(d.presets || []).filter(p => frame ? p.tpl === "frame" && (p.fmt || "16:9") === (c.fmt || "16:9") : p.tpl !== "frame").map(p => { const pp = presetPatch(dc, p); return <span key={p.id} className="xs-fw">
      <button type="button" className="xs-pre" disabled={!pp} title={"Áp preset " + p.name + " · ⌘Z hoàn tác"} onClick={() => { const q = presetPatch(c, p); if (q) { edit(c.id, q, { force: true }); toast(`Đã áp preset “${p.name}” cho bản ${L(ci)}`, { action: ["Hoàn tác", () => undo()] }); } }}>
        {pp && <Live c={{ ...dc, ...pp }} faces={faces} base={base} w={tall ? 54 : 84} />}<span className="fi">{p.name}</span></button>
      <button type="button" className="xs-del" title="Xoá preset" aria-label={"Xoá preset " + p.name} onClick={() => delPreset(p)}>×</button></span>; })}
      <button type="button" className="xs-psave" disabled={!B || !B.face} onClick={savePreset} title="Lưu vị trí + cỡ ảnh, nền, viền, đèn, vị trí + cỡ chữ để dùng cho bìa khác">+ Lưu</button></div>
  </div>;

  // ---- logo AI (resources/ai-logos): bấm để thêm / bỏ, tự đổi bản sáng tối theo phông ----
  // 25/11: hàng chỉ còn logo đang nằm trên bìa + nút mở ô tìm (popover nổi trên cùng, bấm ngoài / Esc là đóng)
  const lq = normW(logoQ).join(" "), allLg = d.logos || [], onLs = (c && c.logos) || [], onLg = new Set(onLs.map(g => g.id)), used = new Set(cs.flatMap(x => (x.logos || []).map(g => g.id)));
  const rk = g => onLg.has(g.id) ? 0 : used.has(g.id) ? 1 : 2, hitLg = allLg.filter(g => !lq || normW(g.ten + " " + g.id + " " + g.nhom).join(" ").includes(lq)), ltBg = c && (c.bg === "st-trang" || (c.tpl === "st" && c.bg === "lav"));
  const listLg = lq ? hitLg : lgOrd.length ? [...hitLg].sort((a, b) => lgOrd.indexOf(a.id) - lgOrd.indexOf(b.id)) : hitLg;
  const lgSrc = g => { const s = (ltBg ? g.trang : g.den) || ""; return s.startsWith("/") ? s : "/ai-logos/nho/" + s.replace(".png", ".webp"); };
  const openLg = e => {   // đặt ô tìm sát nút, đủ chỗ thì lên trên; thứ tự (đang dùng trước) chốt lúc mở để bấm không bị nhảy chỗ
    const p = R.current.lgp, r = e.currentTarget.getBoundingClientRect(), w = Math.min(340, innerWidth - 16), h = 320;
    Object.assign(p.style, { width: w + "px", left: Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px", ...(r.top > h + 16 ? { top: "auto", bottom: innerHeight - r.top + 6 + "px" } : { bottom: "auto", top: Math.max(8, Math.min(r.bottom + 6, innerHeight - h - 8)) + "px" }) });
    setLogoQ(""); setLgOrd([...allLg].sort((a, b) => rk(a) - rk(b)).map(g => g.id));
    p.togglePopover(); if (p.matches(":popover-open")) p.querySelector("input").focus();
  };
  const logoBlk = c && allLg.length > 0 && <div className="xs-r">
    <span className="xs-kk">Logo</span>
    <div className="xs-bgs">{onLs.map(g => <span key={g.id} className={"xs-chip" + (ltBg ? " lt" : "")}><img src={lgSrc(g)} alt="" />{g.ten}<button type="button" title={"Bỏ logo " + g.ten} aria-label={"Bỏ logo " + g.ten} onClick={() => addLogo(c, g)}>×</button></span>)}
      <button type="button" className="xs-bg" aria-haspopup="dialog" onPointerDown={e => { R.current.lgWas = R.current.lgp.matches(":popover-open"); }} onClick={e => { if (R.current.lgWas) { R.current.lgWas = false; return; } openLg(e); }}>+ Logo</button></div>
    <div className="xs-pop" popover="auto" role="dialog" aria-label="Chọn logo" ref={el => { R.current.lgp = el; }}>
      <input className="xs-lq" type="text" value={logoQ} placeholder={`Tìm trong ${allLg.length} logo: claude, cursor…`} onChange={e => setLogoQ(e.target.value)} aria-label="Tìm logo" onKeyDown={e => { if (e.key === "Enter" && listLg[0]) { e.preventDefault(); addLogo(c, listLg[0]); } }} />
      <div className={"xs-logos" + (ltBg ? " lt" : "")}>{listLg.map(g => <button key={g.id} type="button" title={`${g.ten} · ${g.nhom}`} aria-label={g.ten} aria-pressed={onLg.has(g.id)}
        className={"xs-lg" + (onLg.has(g.id) ? " on" : "")} onClick={() => addLogo(c, g)}><img loading="lazy" decoding="async" src={lgSrc(g)} alt="" /><span>{g.ten}</span></button>)}
        {!listLg.length && <span className="meta">Không có logo này</span>}</div>
    </div>
  </div>;

  // ---- bảng sửa bên phải: chữ, tiêu đề, nền, mặt ----
  const lines = (c && c.lines) || [], nW = c ? words(c) : 0, maxW = rules.words_max || 4;
  const setLines = ls => { const a = { ...(c.auto || {}) }; delete a.fs; edit(c.id, { lines: ls, auto: a }); };   // chữ đổi → cỡ chữ máy đã căn không còn đúng
  const setWord = (li, wi, val) => setLines(lines.map((l, i) => i !== li ? l : l.map((w, j) => j !== wi ? w : [val, w[1]])));
  const setCol = (li, wi, col) => setLines(lines.map((l, i) => i !== li ? l : l.map((w, j) => j !== wi ? w : [w[0], col])));
  const addWord = li => nW < maxW && setLines(lines.map((l, i) => i !== li ? l : [...l, ["", ""]]));
  const delWord = (li, wi) => setLines(lines.map((l, i) => i !== li ? l : l.filter((_, j) => j !== wi)).filter(l => l.length));
  const addLine = () => nW < maxW && lines.length < 3 && setLines([...lines, [["", ""]]]);
  const Lo = B && B.L;
  const tl = (c && c.title || "").length;
  const sw = (k, n, hex, on, off) => <button key={k} type="button" title={on ? n + " · bấm lại để bỏ" : n} aria-label={n} aria-pressed={on} className={"xs-sw" + (on ? " on" : "")} style={{ background: hex }} onClick={off} disabled={k === "room" && !c.bgImg && !roomImg} />;
  const sl = (n, key, val, lo, hi, st, set, p) => <label key={key} className="xs-s2"><span>{n}</span><input type="range" min={lo} max={hi} step={st} value={val} aria-label={key} onPointerDown={() => { remember(c.id, true); if (p) setPart(p); }} onChange={e => set(+e.target.value)} /></label>;
  const shown = [...faces].filter(f => showAn || !anS.has(f.id)).sort((a, b) => (b.kind === "studio") - (a.kind === "studio") || (b.kind === "photo") - (a.kind === "photo"));
  const panel = c && <div className="xs-edit">
    <div className="xs-r">
      <span className="xs-kk">Tiêu đề<small className={tl > 70 ? "bad" : ""}>{tl}/70</small></span>
      <textarea rows={2} value={c.title || ""} onChange={e => edit(c.id, { title: e.target.value })} aria-label="Tiêu đề video" />
    </div>
    {!san && <>{frame ? <div className="xs-r">
      <span className="xs-kk">Chữ</span>
      <div className="xs-wl"><input type="text" className="xs-tt" value={ttl} aria-label="Chữ trên bìa" placeholder="DÙNG AI / CÓ CẦN [HỌC?]"
        onChange={e => { setTtl(e.target.value); const ls = parseTitle(e.target.value); if (ls.length) setLines(ls); }} />
        <small className="meta">/ để xuống dòng · [chữ] = khối chanh · 1 tiêu đề duy nhất, lời của người xem{c.kieu ? " · bản này: " + c.kieu : ""}</small></div>
    </div> : <div className="xs-r top">
      <span className="xs-kk">Chữ<small>{nW}/{maxW}</small></span>
      <div className="xs-wl">
        {lines.map((l, li) => <div key={li} className="xs-line">
          {l.map((w, wi) => <span key={wi} className="xs-w">
            <input type="text" value={w[0]} placeholder="CHỮ" size={Math.max(3, (w[0] || "").length + 1)} style={w[1] === "box" ? { color: "#14112B", background: "#D4FF4F" } : { color: (COLORS.find(x => x[0] === (w[1] || "")) || COLORS[0])[2] }}
              onChange={e => setWord(li, wi, e.target.value.replace(/\s+/g, "").toUpperCase())} aria-label={`Chữ ${wi + 1} dòng ${li + 1}`} />
            <span className="xs-dots">{COLORS.map(([k, n, hex]) => <button key={k || "w"} type="button" title={"Màu " + n} aria-label={"Màu " + n} className={(w[1] || "") === k ? "on" : ""} style={{ background: hex }} onClick={() => setCol(li, wi, k)} />)}
              <button type="button" className="x" title="Bỏ chữ này" aria-label="Bỏ chữ này" onClick={() => delWord(li, wi)}>×</button></span>
          </span>)}
          <button type="button" className="xs-plus" disabled={nW >= maxW} title={nW >= maxW ? `Đã đủ ${maxW} chữ (luật dự án)` : "Thêm chữ vào dòng này"} aria-label="Thêm chữ" onClick={() => addWord(li)}>+</button>
        </div>)}
        {lines.length < 3 && nW < maxW && <button type="button" className="lnk" onClick={addLine}>+ dòng</button>}
      </div>
    </div>}
    {Lo && <div className="xs-r"><span className="xs-kk">Cỡ</span><div className="xs-s3">
      {sl("Chữ", "Cỡ chữ", Lo.fs, 40, 260, 1, v => placeText(c, { tx: Lo.tx, ty: Lo.ty, fs: v }, { noHist: true }))}
      {sl("Người", "Cỡ người", Lo.faceH, frame ? .9 : .5, frame ? 1.25 : 2.2, .01, v => placeFace(c, { faceX: Lo.faceX, faceY: Lo.faceY, faceH: v }, { noHist: true }))}</div>
      {frame && !tall && <label className="meta" style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, cursor: "pointer" }} title="Tắt: ảnh luôn phủ kín khung nên mặt chỉ nhích được chút xíu. Bật: kéo mặt qua lại thoải mái, mép trái mờ dần vào nền tối.">
        <input type="checkbox" checked={c.free !== false} onChange={() => edit(c.id, { free: c.free === false })} />Dời mặt tự do</label>}</div>}
    <div className="xs-r">
      <span className="xs-kk">Mặt{anS.size > 0 && <button type="button" className="lnk" title={showAn ? "Ẩn lại mặt đã xoá" : `Xem lại ${anS.size} mặt đã xoá`} onClick={() => setShowAn(x => !x)}>{showAn ? "ẩn" : "+" + anS.size}</button>}</span>
      {shown.length ? <div className="xs-row xs-faces">{(frame ? shown.filter(f => f.kind === "frame") : shown).map(f => { const stu = f.kind === "studio", ph = f.kind === "photo", an = anS.has(f.id), nm = stu ? f.label : ph ? "Ảnh chụp" : (f.dang_dung ? "Đang dùng · " : "") + (f.nguon ? f.nguon + " · " : "") + "Giây " + dur(Math.round(f.at));
        return <span key={f.id} className={"xs-fw" + (an ? " an" : "")}><button type="button" aria-pressed={c.face === f.id} aria-label={"Mặt " + nm} className={"xs-face" + (c.face === f.id ? " on" : "") + (ph ? " ph" : "") + (stu ? " stu" : "")} title={stu ? f.label : ph ? "Ảnh chụp: " + (f.src || "").split("/").pop() : `${nm} trong video · điểm ${Math.round(f.score * 100)}/100`}
          onClick={() => c.face !== f.id && edit(c.id, { face: f.id, auto: null, ...(stu && c.tpl !== "st" && c.tpl !== "thp" ? { tpl: "st", bg: "st-tim" } : {}) }, { force: true })}>
          <FaceImg src={base + "faces/" + f.img} box={f.box} ar={f.w && f.h ? f.h / f.w : 9 / 16} /></button>
          <button type="button" className="xs-del" title={an ? "Khôi phục mặt này" : "Xoá mặt này khỏi danh sách"} aria-label={(an ? "Khôi phục mặt " : "Xoá mặt ") + nm} onClick={() => delFace(f, !an)}>{an ? "↩" : "×"}</button></span>; })}</div>
        : <span className="meta">Chưa có khung mặt, bấm “Quét mặt” ở trên.</span>}
    </div>
    {!frame && <><div className="xs-r">
      <span className="xs-kk">Nền</span>
      {/* 25/11/2026: nền · viền · đèn · bóng chữ độc lập; bấm lại nút đang chọn = bỏ chọn */}
      <div className="xs-bgs">{THP.map(([k, n, hex, sh]) => { const on = c.tpl === "thp" && (c.bg || "thp") === k; return <span key={k} style={sh ? { borderRadius: 8, boxShadow: sh } : undefined}>{sw(k, n, hex, on, () => setBg(c, on ? "thp-tron" : k))}</span>; })}<i className="xs-gap" />{ST.map(([k, n, hex]) => { const on = c.tpl === "st" && c.bg === k; return sw(k, n, hex, on, () => setBg(c, on ? "purple" : k)); })}<i className="xs-gap" />
        {BGS.map(([k, n, hex]) => { const on = c.bg === k; return sw(k, n, hex, on, () => !on ? setBg(c, k) : k !== "purple" && setBg(c, "purple")); })}</div>
    </div>
    <div className="xs-r">
      <span className="xs-kk">Kiểu</span>
      <div className="xs-bgs">{[["sticker", "Viền trắng"], ["glow", "Viền chanh"]].map(([k, n]) => { const on = !!B && B.vien === k; return <button key={k} type="button" aria-pressed={on} className={"xs-bg" + (on ? " on" : "")} onClick={() => edit(c.id, { vien: on ? "none" : k }, { force: true })}>{n}</button>; })}
        <button type="button" aria-pressed={!!B && B.txt === "hard"} className={"xs-bg" + (B && B.txt === "hard" ? " on" : "")} onClick={() => B && edit(c.id, { txt: B.txt === "hard" ? "clean" : "hard" }, { force: true })}>Bóng chữ</button>
        <button type="button" aria-pressed={!!c.flip} aria-label="Lật gương" className={"xs-bg" + (c.flip ? " on" : "")} onClick={() => edit(c.id, { flip: !c.flip }, { force: true })} title="Lật gương">⇋ Lật</button></div>
    </div>
    {B && B.light && <div className="xs-r top">
      <span className="xs-kk">Đèn</span>
      <div className="xs-lgt"><div className="xs-bgs"><button type="button" role="switch" aria-checked={B.light.on} aria-label="Bật tắt đèn" className={"xs-tg" + (B.light.on ? " on" : "")} onClick={() => setLight(c, { on: !B.light.on }, { force: true })}><i /></button>
        {B.light.on && <>{LIGHTS.map(([hex, n]) => { const on = B.light.color.toUpperCase() === hex; return <button key={hex} type="button" title={"Đèn " + n} aria-label={"Đèn " + n} aria-pressed={on} className={"xs-sw rd" + (on ? " on" : "")} style={{ background: hex }} onClick={() => !on && setLight(c, { color: hex }, { force: true })} />; })}
          <label className="xs-pick" title="Màu khác"><input type="color" value={B.light.color} onPointerDown={() => remember(c.id, true)} onChange={e => setLight(c, { color: e.target.value }, { noHist: true })} aria-label="Màu đèn khác" /></label>
          {!B.light.follow && <button type="button" className="xs-bg" title="Đèn bám theo mặt" onClick={() => setLight(c, { x: null }, { force: true })}>Theo mặt</button>}
          {B.light.own && <button type="button" className="xs-bg" title="Về đèn ban đầu" aria-label="Đèn về ban đầu" onClick={() => edit(c.id, { light: null }, { force: true })}>⟲</button>}</>}</div>
        {B.light.on && <div className="xs-s3">{[["Ngang", "x", 0, 1, .005], ["Dọc", "y", 0, 1, .005], ["Cỡ", "s", .3, 2, .01], ["Đậm", "p", .1, 1, .01]].map(([n, k, lo, hi, st]) => sl(n, "Đèn: " + n, B.light[k], lo, hi, st, v => setLight(c, { [k]: v }, { noHist: true }), "light"))}</div>}</div>
    </div>}
    {logoBlk}</>}
    {presetBlk}</>}
  </div>;

  // ---- kiểm: ngay (trình duyệt) + kỹ (ảnh thật, hàng chờ) ----
  const row = (x, i) => <div key={i} className={"xs-g " + (x[0] === false ? "no" : x[0] ? "ok" : "na")}><i>{x[0] === false ? "✗" : x[0] ? "✓" : "·"}</i><div><b>{x[1]}</b><span>{x[2]}</span></div></div>;
  const liveNames = new Set(lv.list.map(x => x[1]));
  const gateBody = c && <>
    <div className="xs-gh">Kiểm ngay <span className="meta">trong trình duyệt · luật: tối đa {maxW} chữ, đọc được ở {rules.min_px || 168}px, trùng tiêu đề ≤ {rules.title_overlap_max ?? 1}</span></div>
    <div className="xs-gl">{sortG(lv.list).map(row)}</div>
    <div className="xs-gh">Máy kiểm kỹ trên ảnh thật <span className="meta">đọc chữ ở {rules.min_px || 168} / 120 px, điểm nhìn</span>
      <span className="sp" />{!checking && <button type="button" className="lnk" onClick={() => run("make", [c.id])}>Kiểm lại</button>}</div>
    {gc ? <div className="xs-gl">{sortG(g.gate.filter(x => !liveNames.has(x[1]))).map(row)}</div>
      : <div className="xs-empty sm">{checking ? <><i className="spin" />Đang kiểm chữ ở cỡ nhỏ…</> : liveOk(c) ? "Bản này chưa kiểm: bấm nút Kiểm ở góc trên." : "Sửa các mục đỏ ở trên trước rồi bấm Kiểm."}</div>}
    {gc && g.fixes && g.fixes.length > 0 && <p className="meta xs-note">Máy đã tự sửa: {g.fixes.join(" · ")}</p>}
  </>;

  // ---- xem trong feed đối thủ / cỡ nhỏ / kiểm (vẽ trực tiếp, đúng bản đang sửa) ----
  const noRivals = <div className="xs-empty sm">
    Dự án này chưa có kênh YouTube đối thủ để đặt bìa vào giữa so. Thêm link kênh ở <b>Đối thủ</b> rồi quay lại.
    <button className="btn sm" style={{ marginLeft: 10 }} onClick={() => openComp()}>👥 Mở Đối thủ</button></div>;
  let tests;
  const views = tall ? RVIEWS : VIEWS, vt = views.some(v => v[0] === tab) ? tab : views[0][0];
  const bo = d.bo, reelsOf = () => ((bo && bo.list) || [{ slug, piece: "r1", l: "Bìa này" }]).filter(x => x.piece !== "long").map(x => x.slug === slug
    ? { key: x.slug, l: x.l, on: true, node: <Live c={dc} faces={faces} base={base} /> }
    : { key: x.slug, l: x.l, img: x.img && "/" + x.img, node: !x.img && x.c ? <Live c={x.c} faces={x.faces} base={"/" + x.base} /> : null });
  if (!c) tests = null;
  else if (tall && REEL_VIEWS.some(v => v[0] === vt)) tests = <div className="xs-rg"><ReelGrid view={vt} mine={reelsOf()} feed={rfeed || []} mark={show} squint={squint} chan={chan} zoom={pz} onPick={k => onOpen && onOpen(k)} /><p className="meta">{reelNote(vt, (rfeed || []).length)}</p></div>;
  else if (tall && vt === "size") tests = <div className="sizes">{RSIZES.map(([w, n]) => <div key={w} className="sz"><div style={{ width: w }}><Live className="t" c={dc} faces={faces} base={base} /></div><p>{w}px · {n}</p></div>)}</div>;
  else if (vt === "gate") tests = gateBody;
  else if (vt === "ab") tests = <AbSets sets={d.sets || []} base={base} busy={busy} act={abAct} mode={abMode} />;
  else if (vt === "size") tests = <div className="sizes">{SIZES.map(([w, n]) => <div key={w} className="sz"><div style={{ width: w, maxWidth: "100%" }}><Live className="t" c={dc} faces={faces} base={base} /></div>
      <p className="ti" style={{ maxWidth: Math.max(w, 160) }}>{w >= 168 ? c.title : ""}</p><p>{w}px · {n}</p></div>)}</div>;
  else if (rivals === null) tests = <div className="xs-empty sm">Đang lấy thumbnail đối thủ (lần đầu mất chừng 20 giây)…</div>;
  else if (!rivals.length && !((vt === "search" || vt === "phone") && found)) tests = noRivals;
  else tests = <Feed view={vt} mine={mine} faces={faces} base={base} chan={chan} rivals={rivals} found={found} q={q || c.title} title={dc.title || ""} order={order} pos={pos} onPut={onPut} Live={Live} theme={theme} squint={squint} show={show} />;
  const inFeed = !["size", "gate", "ab"].includes(vt);
  const tg = (on, set, n, t) => <button type="button" className={"btn sm" + (on ? " on" : "")} aria-pressed={on} title={t} onClick={set}>{n}</button>;
  const testSec = c && <section className="xs-test">
    <div className="xs-th">
      <div className="tabs" role="tablist" aria-label="Màn xem thử">{views.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={vt === k} className={"tab " + (vt === k ? "on" : "")} onClick={() => setTab(k)}>{n}{k === "gate" && <> {badge(c)}</>}{k === "ab" && (d.sets || []).length > 0 && <span className="xb run">{d.sets.length}</span>}</button>)}</div>
      {inFeed && tall && <div className="xs-ft">
        {tg(show, () => setShow(x => !x), "Khoanh", "Khoanh bìa của mình")}
        {tg(squint, () => setSquint(x => !x), "Nheo mắt", "Mờ đi: bìa nào vẫn nhận ra chữ và mặt là bìa nổi")}</div>}
      {inFeed && !tall && <div className="xs-ft">
        <form className="xs-q" role="search" onSubmit={e => { e.preventDefault(); find(q); }}>
          <input type="search" value={q} placeholder="Từ khoá khán giả gõ, Enter lấy kết quả YouTube thật" aria-label="Từ khoá tìm kiếm YouTube" onChange={e => { setQ(e.target.value); if (found) setFound(null); R.current.fq = (R.current.fq || 0) + 1; setFinding(false); }} />
          <button type="submit" className="btn sm" disabled={!q.trim() || finding}>{finding ? <i className="spin" /> : "Tìm"}</button></form>
        {tg(show, () => setShow(x => !x), "Khoanh", "Khoanh vàng bìa của mình")}
        {tg(squint, () => setSquint(x => !x), "Nheo mắt", "Mờ + xám: ảnh nào còn một khối chính rõ ràng là ảnh thắng")}
        {tg(all3, () => setAll3(x => !x), "So 3 bản", "Đặt 3 bản cùng lúc vào feed")}
        <button type="button" className="btn sm" title="Đổi nền sáng / tối" aria-label="Đổi nền sáng tối" onClick={() => setTheme(x => { const t = x === "dark" ? "light" : "dark"; mem("xs.theme", t); return t; })}>{theme === "dark" ? "☀" : "🌙"}</button>
        <button type="button" className="btn sm" title="Trộn video khác + đổi chỗ bìa mình" aria-label="Trộn lại" onClick={() => { setOrder(o => o + 1); setPos({ home: Math.floor(Math.random() * 6), row: Math.floor(Math.random() * 4), side: Math.floor(Math.random() * 5) }); }}>🔀</button>
      </div>}
    </div>
    <div className="xs-tb">{tests}</div>
  </section>;

  // ---- 03/12/2026 (anh: "UIUX tù túng"): bộ bìa của tập có bố cục riêng, rộng rãi ----
  //   trên: các bìa trong bộ (thẻ to, trạng thái) · dưới 3 cột: khung sửa | 3 bản A/B/C + chữ + cỡ + lưới mặt + kiểm/chốt | điện thoại xem thử
  const fdot = x => { const dt = dot(x); return <span className={"xb-st " + dt[0]}><i className={"xs-dot " + dt[0]} />{pickId === x.id ? "đã chốt" : dt[1]}</span>; };
  const boHead = bo && <div className="xb-head">
    <div className="xb-ht"><b>{bo.rc ? "Bìa reel" : "Bộ bìa tập " + bo.ep.toUpperCase()}</b><span className="meta" title="Chốt 1 bản (Enter): ảnh tự chép ra thư mục thành phẩm trong thư mục thành phẩm và thành khung đầu của reel. Luật: projects/{pid}/cover/luat.md">{bo.list.filter(x => x.pick).length}/{bo.list.length} bìa đã chốt</span>
      <span className="sp" />{bo.rc ? <Go className="btn sm" to={pageUrl("videos", pid, "stat=mp4")} title="Bìa chốt xong được dán vào khung đầu video, tải hàng loạt lên Facebook / IG / TikTok là đúng bìa">Về Chờ đăng</Go> : <Go className="btn sm" to={pageUrl("remotion", pid)}>Duyệt bản dựng</Go>}</div>
    <nav className="xb-set" aria-label="Các bìa trong bộ">{bo.list.map(x => <button key={x.slug} type="button" aria-current={x.slug === slug ? "true" : undefined} className={"xb-p" + (x.slug === slug ? " on" : "") + (x.fmt === "9:16" ? " t" : "")} onClick={() => x.slug !== slug && onOpen && onOpen(x.slug)}>
      <span className="im">{x.slug === slug && dc ? <Live c={dc} faces={faces} base={base} /> : x.img ? <img src={"/" + x.img} alt="" /> : x.c ? <Live c={x.c} faces={x.faces} base={"/" + x.base} /> : null}</span>
      <span className="tx"><b>{x.l}</b><small>{x.pick ? "✓ đã chốt" : "chưa chốt"}</small><em>{x.hoi}</em></span></button>)}</nav>
  </div>;
  // 14/12: mặt của chính tập này luôn đứng trước, mặt dùng chung từ video khác (global) xếp sau, gom theo video
  const frShown = shown.filter(f => f.kind === "frame" || (!f.kind && f.at != null)).sort((a, b) => (a.global ? 1 : 0) - (b.global ? 1 : 0) || (b.dang_dung ? 1 : 0) - (a.dang_dung ? 1 : 0) || (a.global ? (a.nguon || "").localeCompare(b.nguon || "") : 0) || a.at - b.at);
  const fctl = frame && c && <div className="xb-ctl">
    {!tall && <section><h3>Bản <small>chọn 1 trong 3, kiểm rồi chốt</small></h3>
      <div className={"xb-vs" + (tall ? " t" : "")}>{cs.map((x, i) => <button key={x.id} type="button" className={"xb-v" + (x.id === c.id ? " on" : "")} onClick={() => setSel(x.id)} title={i < 9 ? "Phím " + (i + 1) : ""}>
        <span className="im"><Live c={x} faces={faces} base={base} w={tall ? 112 : 190} onBox={b => setBox(x.id, b)} /></span>
        <span className="tx"><b>{L(i)} · {x.kieu || "Nháp"}</b><small>{say(x)}</small>{fdot(x)}</span>
        {cs.length > 1 && <span role="button" tabIndex={-1} className="xs-del" title={`Xoá bản ${L(i)}`} onClick={e => { e.stopPropagation(); delCon(x.id, true); }}>×</span>}</button>)}
        <button type="button" className="xb-add" onClick={dup} title={`Nhân bản ${L(ci)} để thử biến thể khác`}>+ Nhân bản {L(ci)}</button></div>
      {bin.length > 0 && <button type="button" className="lnk" onClick={() => delCon(bin[bin.length - 1].id, false)}>↩ Lấy lại bản vừa xoá</button>}
    </section>}   {/* 03/12 (anh): bìa reel chỉ 1 bản, không A/B */}
    {tall ? <section className="xb-one">
      <div className="xb-ed"><div className="xb-cvs">{canvas}</div><div className="xb-edr">
      <div className="xb-row"><label>Chữ</label><div><input type="text" className="xs-tt" value={ttl} aria-label="Chữ trên bìa" placeholder="DÙNG AI / CÓ CẦN / [HỌC?]" onChange={e => { setTtl(e.target.value); const ls = parseTitle(e.target.value); if (ls.length) setLines(ls); }} />
        <small className="meta">/ xuống dòng · [chữ] = khối chanh</small></div></div>
      {Lo && <div className="xb-row"><label>Cỡ</label><div className="xb-sl2">
        <span>Chữ <b>{Lo.fs}</b></span><input type="range" min={40} max={160} step={1} value={Lo.fs} aria-label="Cỡ chữ" onPointerDown={() => remember(c.id, true)} onChange={e => placeText(c, { tx: Lo.tx, ty: Lo.ty, fs: +e.target.value }, { noHist: true })} />
        <span>{c.theme ? "Cỡ hình" : "Phóng mặt"} <b>×{Lo.faceH.toFixed(2)}</b></span><input type="range" min={c.theme ? .7 : .9} max={c.theme ? 1.1 : 1.25} step={.01} value={Lo.faceH} aria-label={c.theme ? "Cỡ hình" : "Phóng mặt"} onPointerDown={() => remember(c.id, true)} onChange={e => placeFace(c, { faceX: Lo.faceX, faceY: Lo.faceY, faceH: +e.target.value }, { noHist: true })} /></div></div>}
      </div></div>
      {c.theme && window.RC_THEMES && <div className="xb-row"><label>Màu</label><div><div className="xb-th">{Object.entries(window.RC_THEMES).map(([k, t]) => <button key={k} type="button" aria-pressed={c.theme === k} className={"xb-tc" + (c.theme === k ? " on" : "")} title={`${t.n}: nền ${t.bg} (60%) · chữ ${t.fg} (30%) · khối nhấn ${t.hb} (10%)`} style={{ background: t.bg, color: t.fg }}
          onClick={() => c.theme !== k && edit(c.id, { theme: k }, { force: true })}>Aa<i style={{ background: t.hb }} /></button>)}</div>
        <small className="meta">60 nền · 30 chữ + hình · 10 khối nhấn. 2 reel cạnh nhau trên lưới nên khác màu.</small></div></div>}
      <div className="xb-row"><label>{c.theme ? "Hình" : "Mặt"}</label><div className="xb-faces sm">{frShown.map(f => <button key={f.id} type="button" aria-pressed={c.face === f.id} className={"xb-f" + (c.face === f.id ? " on" : "")} title={f.global ? `Mặt dùng chung · ${f.nguon} · giây ${dur(Math.round(f.at))}` : `Giây ${dur(Math.round(f.at))} trong video${f.dang_dung ? " · đang dùng" : ""}`}
        onClick={() => c.face !== f.id && edit(c.id, { face: f.id, auto: null }, { force: true })}><FaceImg src={base + "faces/" + f.img} box={f.box} ar={f.h / f.w} /><small>{f.dang_dung ? "★" : f.global ? "↗" : ""}{dur(Math.round(f.at))}</small></button>)}</div></div>
      <div className="xb-row"><label>Preset</label><div className="xb-pre sm">{presetBlk}</div></div>
    </section> : <>
    <section><h3>Chữ trên bìa <small>{!tall && c.kieu ? "bản " + L(ci) + ": " + c.kieu : ""}</small></h3>
      <input type="text" className="xs-tt" value={ttl} aria-label="Chữ trên bìa" placeholder="DÙNG AI / CÓ CẦN / [HỌC?]" onChange={e => { setTtl(e.target.value); const ls = parseTitle(e.target.value); if (ls.length) setLines(ls); }} />
      <p className="meta">/ để xuống dòng · [chữ] = khối chanh · 1 tiêu đề, lời của người xem</p>
      {Lo && <div className="xb-sl">{sl("Cỡ chữ", "Cỡ chữ", Lo.fs, 40, tall ? 160 : 180, 1, v => placeText(c, { tx: Lo.tx, ty: Lo.ty, fs: v }, { noHist: true }))}
        {sl("Phóng mặt", "Cỡ người", Lo.faceH, .9, 1.25, .01, v => placeFace(c, { faceX: Lo.faceX, faceY: Lo.faceY, faceH: v }, { noHist: true }))}</div>}
    </section>
    <section><h3>Mặt trong video <small>{frShown.length} khung đang nói · bấm để đổi</small></h3>
      {frShown.length ? <div className="xb-faces">{frShown.map(f => <button key={f.id} type="button" aria-pressed={c.face === f.id} className={"xb-f" + (c.face === f.id ? " on" : "")} title={`Giây ${dur(Math.round(f.at))} trong video`}
        onClick={() => c.face !== f.id && edit(c.id, { face: f.id, auto: null }, { force: true })}>
        <FaceImg src={base + "faces/" + f.img} box={f.box} ar={f.h / f.w} /><small>{f.dang_dung ? "★ " : ""}{dur(Math.round(f.at))}</small></button>)}</div>
        : <p className="meta">Chưa có khung mặt: chạy python3 tools/thumb_bo.py init {pid} {bo ? bo.ep : "<tập>"}</p>}
    </section>
    <section className="xb-pre"><h3>Preset <small>vị trí mặt + độ phóng + chữ, dùng lại cho mọi bìa {tall ? "reel" : "16:9"} của dự án</small></h3>{presetBlk}</section>
    </>}
    <section className="xb-act">
      {lv.list.some(x => x[0] === false) && <div className="xb-errs">{lv.list.filter(x => x[0] === false).map(x => <span key={x[1]} title={x[2]}>✗ {x[1]}</span>)}</div>}
      <div className="xb-btns">
        <button className="btn sm" onClick={undo} title="Hoàn tác (⌘Z)">↶ Hoàn tác</button>
        <button className="btn sm" title="Bỏ vị trí đặt tay, về bố cục tự căn" onClick={() => edit(c.id, { auto: null, pin: null, tx: null, ty: null, fs: null, faceY: null }, { force: true })}>Tự căn</button>
        <span className={"xs-save " + saveSt}>{saveSt === "saving" ? "đang lưu…" : saveSt === "dirty" ? "chưa lưu" : saveSt === "saved" ? "✓ đã lưu" : ""}</span><span className="sp" />
        {bo && bo.rc ? <button className="btn p" disabled={!!busy.length || !liveOk(c) || (pickId === c.id && !stalePick && cur(c))} onClick={() => approve(c)} title="Máy kiểm bìa (vài giây), đạt thì dán vào khung đầu video luôn (không render lại)">
            {checking || autoPick ? <><i className="spin" />Đang kiểm + dán</> : pickId === c.id && !stalePick && cur(c) ? "✓ Đã duyệt · đã dán vào video" : "Duyệt bìa → đưa vào video"}</button>
        : !cur(c) ? <button className="btn p" disabled={!!busy.length || !liveOk(c)} onClick={() => run("make", [c.id])} title="Máy chụp ảnh thật và kiểm (vài giây)">{checking ? <><i className="spin" />Đang kiểm</> : tall ? "Kiểm bìa" : `Kiểm bản ${L(ci)}`}</button>
          : <button className="btn p" disabled={!canPick(c) || (pickId === c.id && !stalePick)} onClick={() => choose(c.id)} title={why}>{pickId === c.id && !stalePick ? (tall ? "✓ Đã chốt bìa" : `✓ Bản ${L(ci)} đã chốt`) : tall ? "Chốt bìa" : `Chốt bản ${L(ci)}`}</button>}
      </div>
    </section>
  </div>;
  // 03/12 (anh): bìa 16:9 dùng đúng giao diện Xưởng như bài giảng #12 (đã tối ưu cho YouTube), chỉ bìa reel 9:16 có bố cục riêng
  if (frame && tall) return <div className="xs xb">
    {boHead}
    <div className={"xb-grid" + (tall ? " t" : "")}>
      {testSec}{fctl}
    </div>
  </div>;

  return <div className="xs">
    {boHead}
    {bar}
    {c && <div className="xs-two" ref={twoRef} style={{ "--top": topY + "px" }}>
      <div className="xs-main">{canvas}{panel}</div>
      {testSec}
    </div>}
  </div>;
}
