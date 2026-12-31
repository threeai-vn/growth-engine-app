// Cầu nối: trang Growth Engine ⇄ tiện ích. Chỉ nhận link pinterest.com.
window.addEventListener("message", e => {
  if (e.source !== window || !e.data || e.data.__pin !== "req") return;
  const { id, url } = e.data;
  if (url === "ping") { window.postMessage({ __pin: "res", id, status: 200, body: "pong" }, location.origin); return; }
  chrome.runtime.sendMessage({ url }, r => window.postMessage({ __pin: "res", id, ...(r || { status: 0, body: chrome.runtime.lastError ? chrome.runtime.lastError.message : "" }) }, location.origin));
});
window.postMessage({ __pin: "hello" }, location.origin);
