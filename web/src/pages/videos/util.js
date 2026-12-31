// Hàm thuần + hằng số dùng chung của trang Video ngắn.
import { mem } from "../../lib/api.js";

export const fmt = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + "K" : String(n);
export const date = ts => ts ? new Date(ts * 1000).toLocaleDateString("vi-VN") : "";
export const dt = ts => new Date(ts * 1000).toLocaleString("vi-VN");
export const LABEL = { instagram: "IG", tiktok: "TikTok", youtube: "YT", facebook: "FB", plan: "Kế hoạch" };
export const PLAT_NAME = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook", plan: "Kế hoạch (tự lên)" };
export const accName = a => ((a.name || "").replace(/\s*\|\s*Facebook\s*$/, "").trim() || "@" + a.handle);
// Trang cũ nằm ở gốc (/index.html) nên "media/…", "clone/…" là đường dẫn tương đối; trang React ở /app/videos → thêm "/" đầu.
export const abs = p => !p ? "" : /^(https?:|data:|blob:|\/)/.test(p) ? p : "/" + p;
export const cl = (key, f) => `/clone/${key}/${f}`;

// Luồng làm việc: Chưa bóc → Đã bóc → Đã clone (có HTML) → Chờ duyệt (có MP4, chưa nghe duyệt) → Chờ đăng (đã duyệt) → Đã đăng
export const schedOn = s => !!(s && s.sched && !["error", "redo"].includes(s.sched.state));   // lỗi / chờ hẹn lại phần lỗi → về Chờ đăng
export const statOfS = s => !s ? "none" : s.used || (schedOn(s) && s.sched.live) ? "used" : schedOn(s) && s.rendered ? "sched" : s.rendered ? (s.approved ? "mp4" : "review") : s.cloned ? "clone" : s.extracted ? "boc" : "none";
export const PLANK = key => String(key).startsWith("plan_");
export const isPlan = v => v.platform === "plan";
// 11/12: reel cắt từ tập Remotion (ep_<dự án>_<tập>_rN, tools/ep_shorts.py) không có kênh gốc → hiện tên reel thay cho @remotion
export const isEp = v => String(v.key || v.id || "").startsWith("ep_");
export const named = v => isPlan(v) || isEp(v);
// 4 chặng người dùng thấy: ① Chọn mẫu (mẫu chưa dựng) → ② Dựng (đã dựng, chưa xuất video) → ③ Duyệt → ④ Đăng. "none"/"boc" cũ gộp vào "mau".
export const STATS = [["all", "Tất cả"], ["mau", "Mẫu"], ["clone", "Đã dựng"], ["review", "Chờ duyệt"], ["mp4", "Chờ đăng"], ["sched", "Đã hẹn"], ["used", "Đã đăng"]];
export const STAT_TIP = { mau: "Video đối thủ làm mẫu, chưa dựng bản của mình", none: "Reel đối thủ chưa bóc nội dung", boc: "Đã bóc, chưa dựng", clone: "Đã dựng bản xem trước, chưa xuất video có tiếng", review: "Đã xuất video có tiếng: nghe, góp ý hoặc duyệt", mp4: "Đã duyệt, chờ đăng", sched: "Đã hẹn giờ: Facebook / YouTube tự đăng đúng giờ", used: "Đã đăng (hoặc đã tới giờ hẹn)" };
export const MINE_TABS = ["used", "mp4", "sched", "review"];

// Tìm: không phân biệt hoa thường / dấu, đủ mọi từ là khớp; tìm trong caption, tiêu đề đăng, câu hỏi trong plan (#số), tên kênh, mã video
export const qnorm = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9#]+/g, " ").trim();
export const qhit = (v, S, q) => { const hay = qnorm([v.caption, S.title, S.plan_q, v.handle, v.key].join(" ")), w = qnorm(q).split(" ").filter(Boolean);
  return w.every(x => x.startsWith("#") ? hay.split(" ").includes(x) : hay.includes(x)); };

export const tfmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
export const mmss = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
export const fmtAt = at => { const d = new Date(at * 1000); return d.toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }); };
export const dmOf = at => new Date(at * 1000).toLocaleDateString("vi-VN", { weekday: "short", day: "2-digit", month: "2-digit" });
export const hm = at => new Date(at * 1000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export function audioLabel(v, s) {
  const au = s.audio || { music: s.music || "code" };
  if (!s.rendered) return "Bản xem trước · chưa có âm thanh";
  if (au.music === "voice") return `Giọng đọc ${(au.voice || {}).speaker || "Qwen3"} + nhạc nền nhỏ`;
  return au.music === "orig" ? `100% âm thanh video mẫu · @${v.handle}` : au.music === "code" ? `Nhạc tạo bằng code${au.bpm ? " " + au.bpm + " BPM" : ""} + SFX` : "Chỉ SFX, không nhạc";
}

// Phím tắt theo chặng của video đang mở. Mỗi phím chữ chỉ có MỘT nghĩa ở mọi nơi (D luôn là Xoá, T luôn là Tải);
// chặng chỉ quyết định phím nào dùng được và Enter làm việc gì. Đây cũng là chữ giải nghĩa ở dòng gợi ý dưới máy + bảng "?".
export const KEYMEAN = { d: "xoá sạch", a: "duyệt", f: "chưa đạt · góp ý", t: "lấy file + chép + mở trang", p: "đã đăng nơi này", u: "bỏ đánh dấu đã đăng" };
export const stageKeys = (s, LIVE) => {
  if (!LIVE) return { enter: null, keys: [] };
  if (s.used) return { enter: null, keys: ["t", "u", "d"] };
  if (s.rendered && s.approved) return { enter: ["lấy file + chép + mở trang", "t"], keys: ["t", "p", "d"] };
  if (s.rendered) return { enter: ["sang Duyệt", "rev"], keys: ["a", "f", "d"] };
  if (s.cloned) return { enter: ["xuất video", "go"], keys: ["d"] };
  return { enter: ["dựng", "go"], keys: ["d"] };
};

// Lựa chọn ở bước "Làm bài": cách dựng + dạng video nhớ theo DỰ ÁN (làm cả lô reel không phải chọn lại), âm thanh nhớ theo reel.
export const LS = { get(k, d) { const v = mem(k); return v || d; }, set(k, v) { mem(k, v); } };
export const PICK = { mode: {}, fmt: {}, mus: {}, open: {} };
export const buildMode = (key, s, pid) => PICK.mode[key] || ((s.ideas || []).length && !s.cloned ? "remix" : LS.get("rr-mode-" + pid, (s.formats || []).length ? "clone" : "remix"));   // reel đang có gợi ý remix chưa dựng → mở sẵn Remix
export const fmtPick = (key, s, pid) => { const f = s.formats || [], want = PICK.fmt[key] || s.format || LS.get("rr-fmt-" + pid, ""); return (f.find(x => x.id === want) || f[0] || {}).id || ""; };
export const musItems = s => (src => [["code", "Nhạc + hiệu ứng", "Nhạc máy tự tạo + hiệu ứng âm thanh"]].concat(src.audio ? [["orig", "Âm thanh mẫu", "100% âm thanh video mẫu (không hiệu ứng)"]] : [], [["none", "Chỉ hiệu ứng", "Chỉ hiệu ứng âm thanh, không nhạc"], ["voice", "Giọng đọc", src.speech ? "Máy đọc lại lời reel gốc" : "Máy viết lời theo nội dung reel"]]))(s.src || {});
export const musPick = (key, s) => { const it = musItems(s), want = PICK.mus[key] || s.music || "code"; return it.some(x => x[0] === want) ? want : it[0][0]; };
export const buildLabel = (s, mode, fmtName) => mode === "remix" ? `🎯 ${(s.ideas || []).length ? "Gợi ý 3 ý tưởng khác" : "Gợi ý 3 ý tưởng biến tấu"}` : `⚡ ${s.cloned ? "Dựng lại theo mẫu" : "Dựng theo mẫu"}${fmtName ? ` · ${fmtName}` : ""}`;
export const autoRender = pid => LS.get("rr-thenrd-" + pid, "1") === "1";

// Điểm máy soát mà anh chưa đánh dấu "đã xem" (lưu theo bản film hiện tại: sửa xong là danh sách mới)
const ackKey = (key, s) => `rr-ack-${key}-${(s || {}).cur_md5 || ""}`;
export const ackGet = (key, s) => { try { return JSON.parse(mem(ackKey(key, s)) || "[]"); } catch { return []; } };
export const ackSet = (key, s, list) => mem(ackKey(key, s), JSON.stringify(list));
export const gateOpen = (key, s) => { const g = s && s.gate; if (!g || !g.issues) return []; const a = ackGet(key, s); return g.issues.map((x, i) => i).filter(i => !a.includes(i)); };

// Nháp góp ý từng video: lưu localStorage nên đóng tab / tải lại không mất
const fbK = key => "rr-fb-" + key;
export const fbGet = key => { try { return localStorage.getItem(fbK(key)) || sessionStorage.getItem(fbK(key)) || ""; } catch { return ""; } };
export const fbSet = (key, v) => { try { v ? localStorage.setItem(fbK(key), v) : (localStorage.removeItem(fbK(key)), sessionStorage.removeItem(fbK(key))); } catch {} };
// Góp ý gõ tay đúng loại lỗi máy soát lẽ ra phải bắt (che chữ, đọc nhanh, sai thanh…) mà máy không báo → nhãn "bỏ sót" cho eval
export const GATE_KIND = /vùng an toàn|bị che|che mất|đè lên|lọt|ép nhanh|đọc nhanh|nói nhanh|trễ|lệch|thanh điệu|sai thanh|pinyin|nghĩa sai|rung|lắc|đọc sai/i;

// "đang gõ chữ" = chỉ ô nhập chữ thật. Thanh tua (range), ô tick, nút… KHÔNG tính, nếu không bấm thanh tua xong là mất hết phím tắt.
export const isTyping = el => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT" ||
  (el.tagName === "INPUT" && !/^(range|checkbox|radio|button|submit|reset|color|file)$/i.test(el.type || "")));
// Bản xem trước (film.html) nằm trong iframe cùng máy chủ: bấm vào nó thì phím rơi vào iframe → chuyển phím ra trang chính.
export function hookFrameKeys(fr) {
  try { const w = fr.contentWindow; if (!w || w.__rrKeys) return; w.__rrKeys = 1;
    w.addEventListener("keydown", ev => { const c = new KeyboardEvent("keydown", { key: ev.key, code: ev.code, shiftKey: ev.shiftKey, metaKey: ev.metaKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey, bubbles: true, cancelable: true });
      document.dispatchEvent(c); if (c.defaultPrevented) ev.preventDefault(); }, true); } catch {}
}
export const copyText = async t => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
export const postJSON = (url, body) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json()).catch(() => ({ error: "Không gọi được máy chủ" }));
