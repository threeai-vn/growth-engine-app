// Lịch: giờ Việt Nam, định dạng số, dạng nội dung. Dùng chung cho các file trong pages/calendar/.
export const DAY = 86400, TZ = 7 * 3600;
export const num = n => n == null || Number.isNaN(n) ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "").replace(".", ",") + " tr" : n >= 1e4 ? Math.round(n / 1e3) + "k" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(".0", "").replace(".", ",") + "k" : String(Math.round(n));
export const full = n => n == null || !Number.isFinite(n) ? "–" : Math.round(n).toLocaleString("vi-VN");
export const dec = (n, d = 1) => n == null || !Number.isFinite(n) ? "–" : n.toFixed(d).replace(".", ",");
export const pct = (n, d = 0) => n == null || !Number.isFinite(n) ? "–" : (n * 100).toFixed(d).replace(".", ",") + "%";
export const ymd = d => d.toISOString().slice(0, 10);
export const dayOf = ts => ymd(new Date((ts + TZ) * 1000));            // ngày theo giờ Việt Nam
export const hhmm = ts => new Date((ts + TZ) * 1000).toISOString().slice(11, 16);
export const hourOf = ts => new Date((ts + TZ) * 1000).getUTCHours();
export const todayVN = () => dayOf(Date.now() / 1000);
export const D2 = s => +s.slice(8, 10) + "/" + +s.slice(5, 7);
export const addDays = (s, n) => ymd(new Date(Date.parse(s + "T00:00:00Z") + n * DAY * 1000));
export const dow = s => (new Date(s + "T00:00:00Z").getUTCDay() + 6) % 7;   // 0 = thứ Hai
export const med = a => { const b = a.filter(x => x != null && Number.isFinite(x)).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
export const img = p => p ? (/^https?:/.test(p) ? p : "/" + p.replace(/^\//, "")) : "";
export const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export const lvl = x => x == null ? "" : x >= 80 ? "ok" : x >= 60 ? "mid" : "bad";

// Dạng nội dung: cùng mã với tools/mine.py → _fmt_guess (bài hẹn chưa có dạng thì đoán theo tiêu đề)
export const FMT = {
  podcast: ["🎧", "Podcast", "#7c8cff"], song: ["🎵", "Bài hát", "#ff8a5c"], video: ["🎬", "Video", "#4fd1a5"], photo: ["🖼", "Bài ảnh", "#8b909c"],
};
export const guess = t => {
  t = String(t || "").toLowerCase();
  if (/podcast/.test(t)) return "podcast";
  if (/songs?|sing[- ]along|lyrics|karaoke|bài hát/.test(t)) return "song";
  return "video";
};
export const fmtOf = x => FMT[x.fmt] ? x.fmt : x.kind === "post" && !x.sched ? "photo" : guess(x.title);
export const PER = [[7, "7 ngày"], [28, "28 ngày"], [90, "90 ngày"], [0, "Từ đầu"]];
export const WD = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
export const WDL = ["Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy", "Chủ nhật"];
export const LAYERS = [["pub", "Đã đăng"], ["sch", "Đã hẹn"]];
