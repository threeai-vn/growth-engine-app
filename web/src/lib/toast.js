// Thông báo góc màn hình, lỗi nói tiếng người, khởi động lại máy chủ (chuyển từ tools/terms.js).
// toast("Đã lưu") · toast(msgLỗi, {err: true}) · toast("Đã duyệt", {action: ["Hoàn tác", fn], ms: 10000})
const esc = x => String(x == null ? "" : x).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ERRS = [
  [/Không gọi được (máy chủ|server)|Failed to fetch|NetworkError/i, "Không kết nối được với máy chủ của app", "Bấm Khởi động lại. Nếu vẫn lỗi, tắt máy mở lại.", "restart"],
  [/chưa nạp bản mới|404/i, "Máy chủ đang chạy bản cũ", "Bấm Khởi động lại để nạp bản mới (việc đang chạy không mất).", "restart"],
  [/Timeout|timed out|quá thời gian/i, "Làm quá lâu nên máy dừng giữa chừng", "Bấm Thử lại. Thường lần sau sẽ được."],
  [/rate.?limit|429|overloaded|quota|usage limit/i, "Claude đang quá tải hoặc hết lượt dùng", "Đợi vài phút rồi bấm Thử lại."],
  [/film\.html|chưa dựng xong bản/i, "Claude chưa dựng xong video", "Bấm Thử lại. Nếu lặp lại, ghi góp ý cụ thể hơn."],
  [/Không tải được video gốc|download|yt-dlp|HTTP Error/i, "Không tải được video mẫu từ mạng", "Kiểm tra mạng rồi bấm Thử lại; video có thể đã bị xoá."],
  [/ffmpeg|render|mp4/i, "Xuất video bị lỗi", "Bấm Thử lại. Nếu lặp lại, nhờ Claude trong khung chat xem giúp."],
  [/ngắt giữa chừng|dừng bất thường|mã -?\d+/i, "Việc bị dừng giữa chừng", "Bấm Thử lại."],
  [/đang chạy/i, "Video này đang có việc chạy", "Đợi việc đang chạy xong rồi làm tiếp."],
];
export function errText(msg) {
  const s = String(msg || "").replace(/^Lỗi:\s*/, "").replace(/^[❌⚠️✖\s]+/u, ""), m = ERRS.find(([re]) => re.test(s));
  if (!m) { const tech = s.length > 120 || /Error|Exception|Traceback|\w+\.py/.test(s);
    return { say: tech ? "Có lỗi khi chạy việc này" : s, hint: tech ? "Bấm Thử lại. Nếu lặp lại, nhờ Claude trong khung chat xem giúp." : "", tech: s, fix: "" }; }
  return { say: m[1], hint: m[2], tech: s, fix: m[3] || "" };
}
export const eta = s => s == null ? "" : s < 60 ? "còn chưa tới 1 phút" : `còn khoảng ${Math.round(s / 60)} phút`;

export function toast(msg, o = {}) {
  let box = document.getElementById("rr-toasts");
  if (!box) { box = document.createElement("div"); box.id = "rr-toasts"; document.body.appendChild(box); }
  const e = o.err ? errText(msg) : null, el = document.createElement("div"); el.className = "t" + (o.err ? " err" : "");
  const act = o.action || (e && e.fix === "restart" ? ["Khởi động lại", () => restartServer()] : o.retry ? ["Thử lại", o.retry] : null);
  el.innerHTML = e ? `<b>${esc(e.say)}</b>${e.hint ? `<small>${esc(e.hint)}</small>` : ""}${e.tech && e.tech !== e.say ? `<details><summary>Chi tiết kỹ thuật</summary><pre>${esc(e.tech)}</pre></details>` : ""}` : `<b>${esc(msg)}</b>`;
  const r = document.createElement("div"); r.className = "r";
  if (act) { const b = document.createElement("button"); b.textContent = act[0]; b.onclick = () => { el.remove(); act[1](); }; r.appendChild(b); }
  const x = document.createElement("button"); x.className = "x"; x.textContent = "×"; x.title = "Đóng"; x.onclick = () => el.remove(); r.appendChild(x);
  el.appendChild(r); box.appendChild(el);
  setTimeout(() => el.remove(), o.ms || (o.err ? 15000 : act ? 10000 : 3500));
  return el;
}

export async function restartServer() {
  const el = toast("Đang khởi động lại máy chủ…", { ms: 60000 });
  try { await fetch("/api/restart", { method: "POST" }); } catch {}
  const t0 = Date.now(); await new Promise(r => setTimeout(r, 2500));
  while (Date.now() - t0 < 45000) { try { const r = await fetch("/api/jobs", { cache: "no-store" }); if (r.ok) { el.remove(); location.reload(); return; } } catch {} await new Promise(r => setTimeout(r, 1000)); }
  el.remove(); toast("Máy chủ chưa lên lại sau 45 giây", { ms: 20000 });
}

// Hộp hỏi xác nhận đẹp (thay confirm). ask({title, html, yes, no}) → Promise<boolean>. safe: Enter / phím cách chọn nút "no"
// Có ô gõ (thay prompt): ask({title, input: "giá trị sẵn", placeholder}) → Promise<string | null> (null = huỷ)
export function ask({ title = "Chắc chưa?", html = "", yes = "Đồng ý", no = "Huỷ", danger = false, safe = false, input, placeholder = "" } = {}) {
  const typed = input !== undefined;
  return new Promise(res => {
    const d = document.createElement("div"); d.className = "rr-ask";
    d.innerHTML = `<div class="rr-ask-b" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="rr-ask-c">${html}</div>${typed ? `<input class="rr-ask-i" placeholder="${esc(placeholder)}">` : ""}<div class="rr-ask-a"><button class="n">${esc(no)}</button><button class="y${danger ? " d" : ""}">${esc(yes)}</button></div></div>`;
    const inp = d.querySelector(".rr-ask-i"); if (inp) inp.value = String(input ?? "");
    const done = v => { d.remove(); removeEventListener("keydown", k, true); res(typed ? (v ? inp.value : null) : v); };
    const k = e => { if (e.key === "Escape") { e.stopPropagation(); done(false); } else if (e.key === "Enter") { e.preventDefault(); done(!safe); } };
    d.querySelector(".n").onclick = () => done(false); d.querySelector(".y").onclick = () => done(true); d.onclick = e => { if (e.target === d) done(false); };
    addEventListener("keydown", k, true); document.body.appendChild(d); (inp || d.querySelector(safe ? ".n" : ".y")).focus(); if (inp) inp.select();
  });
}
// Trang HTML cũ và code cũ còn gọi window.rrToast / rrAsk
Object.assign(window, { rrToast: toast, rrErr: errText, rrEta: eta, rrRestart: restartServer, rrAsk: ask });
