// Từ điển chữ hiển thị + bản đồ trang của Growth Engine (chuyển từ tools/terms.js, 22/11/2026).
// Mỗi trang React là web/src/pages/<slug>.jsx → /app/<slug>. "file" = tên trang HTML cũ (link cũ, chat, formats.py dùng tên này).
import READY from "../ready.json";

export const APP = "Growth Engine";
// mã → [emoji, tên, slug, nhóm, file cũ]. Nhóm: lam = Làm, y = Tìm ý, cd = Cài đặt.
export const NAV = {
  reels:  ["🎬", "Video ngắn", "videos", "lam", "index.html"],
  long:   ["📺", "Video dài", "long", "lam", "long.html"],
  pod:    ["🎧", "Podcast", "podcast", "lam", "podcast.html"],   // 06/12/2026: Podcast Studio (tools/podcast.py)
  thumb:  ["🧪", "Thử ảnh bìa", "thumbs", "lam", "thumbs.html"],
  posts:  ["🖼", "Bài đăng", "posts", "lam", "posts.html"],
  edu:    ["🎓", "Bài giảng 3 phút", "educate", "lam", "educate.html"],
  script: ["🎙", "Kịch bản quay", "scripts", "lam", "scripts.html"],
  remo:   ["🎞", "Remotion Studio", "remotion", "lam", "remotion.html"],
  vlong:  ["🎬", "Đăng video dài", "longreview", "lam", ""],   // 11/12/2026: bản dài 16:9 đã render, duyệt rồi tự tải lên YouTube (tools/vlong.py)
  cal:    ["🗓", "Lịch", "calendar", "lam", "calendar.html"],   // 07/12/2026: lịch tháng Trang FB (đã đăng + đã hẹn) + mục tiêu + phân tích
  flow:   ["🔀", "Quy trình", "quy-trinh", "lam", "quy-trinh.html"],
  icp:    ["🎯", "Thị trường & ICP", "icp", "y", "icp.html"],   // 09/12/2026: mọi dự án có trang thị trường riêng (projects/<pid>/icp.json)
  mine:   ["📈", "Kênh của mình", "mine", "y", "mine.html"],
  comp:   ["👥", "Đối thủ", "", "y", ""],
  pat:    ["☁", "Công thức viral", "patterns", "y", "patterns.html"],
  tag:    ["#", "Tìm theo hashtag", "hashtag", "y", "hashtag.html"],
  brand:  ["🎨", "Bộ nhận diện", "posts", "cd", "posts.html"],
  assets: ["🧩", "Kho hình vẽ", "assets", "cd", "assets.html"],
  tech:   ["🧰", "Công nghệ", "tech", "cd", "tech.html"],
  conn:   ["🔌", "Kết nối tài khoản", "connect", "cd", "connect.html"],
};
export const GROUPS = { lam: "Làm", y: "Tìm ý", cd: "Cài đặt" };
// Trang không nằm trên thanh bên
export const PAGES = { home: ["Trang chủ", "home.html"], batdau: ["Bắt đầu", "batdau.html"], live: ["Bàn live", "live.html"], livesoan: ["Chuẩn bị buổi live", "livesoan.html"], livebuoi: ["Buổi đã live", "livebuoi.html"], chat: ["Chat với Claude", "chat.html"], khoytuong: ["Kho ý tưởng", "khoytuong.html"], growth: ["Hướng dẫn", "growth.html"], workers: ["Việc đang chạy", "workers.html"], yt: ["Phiên YouTube", "yt.html"], links: ["Link UTM", "links.html"], pinstock: ["Kho stock Pinterest", "pinstock.html"], thucchien: ["Cắt buổi live", "thucchien.html"], duyetnhanh: ["Duyệt nhanh bài đăng", "duyetnhanh.html"] };
// Trang chung của cả app (không thuộc dự án)
export const GLOBAL_PAGES = ["home", "batdau", "chat", "live", "livesoan", "livebuoi", "workers", "connect", "khoytuong", "growth", "links", "voice", "pinstock", "practice", "thucchien", "snap", "duyetnhanh"];

export const WORDS = {
  extract: "Đọc video mẫu", extracted: "Đã đọc mẫu", clone: "Làm theo mẫu", cloned: "Đã dựng", remix: "Biến tấu",
  render: "Xuất video", rendering: "Đang xuất video", rendered: "Đã xuất video", approve: "Duyệt", approved: "Đã duyệt",
  used: "Đã đăng", jobs: "Việc đang chạy", stale: "Dựng theo luật cũ", error: "Có lỗi",
  "Bóc nội dung": "Đọc video mẫu", "Chưa bóc": "Chưa đọc mẫu", "Đã bóc": "Đã đọc mẫu", "Đã clone": "Đã dựng",
  "Clone sát gốc": "Làm theo mẫu", "Remix": "Biến tấu", "Render MP4": "Xuất video", "Bộ vẽ cũ": "Dựng theo luật cũ", "Luật cũ": "Dựng theo luật cũ",
  "Thợ đang làm": "Việc đang chạy", "Hàng chờ": "Việc đang chạy",
};

const SLUG_FILE = Object.fromEntries([...Object.values(NAV).filter(v => v[2]).map(v => [v[2], v[4]]), ...Object.entries(PAGES).map(([k, v]) => [k, v[1]])]);
export const isReady = slug => READY.includes(slug);
export const fileOf = slug => SLUG_FILE[slug] || slug + ".html";
export const slugOfFile = f => { f = String(f || "").split("?")[0].replace(/^\//, "") || "index.html"; return Object.keys(SLUG_FILE).find(k => SLUG_FILE[k] === f) || f.replace(/\.html$/, ""); };
export const labelOf = slug => (Object.values(NAV).find(v => v[2] === slug) || [])[1] || (PAGES[slug] || [])[0] || slug;
export const t = k => WORDS[k] || k;

// Đường dẫn tới 1 trang: trang đã chuyển React → /app/<slug> (đi trong app, không tải lại); chưa → file HTML cũ.
// extra: chuỗi query thêm, vd "stat=review" hoặc "v=brand"
export function pageUrl(slug, pid, extra = "") {
  const qs = [pid && !GLOBAL_PAGES.includes(slug) ? "p=" + encodeURIComponent(pid) : "", extra].filter(Boolean).join("&");
  return (isReady(slug) ? "/app/" + slug : "/" + fileOf(slug)) + (qs ? "?" + qs : "");
}
// Link cũ kiểu "index.html?stat=review" (formats.py, quy-trinh.json) → đường dẫn mới
export function legacyUrl(page, pid) {
  const [f, q] = String(page || "").split("?");
  return pageUrl(slugOfFile(f), pid, q || "");
}
