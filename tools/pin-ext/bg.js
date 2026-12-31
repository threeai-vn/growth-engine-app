// Gọi API tìm kiếm của Pinterest bằng phiên đăng nhập trong Chrome. Chặn mọi link không phải pinterest.com.
chrome.runtime.onMessage.addListener((m, sender, send) => {
  const ok = typeof m.url === "string" && m.url.startsWith("https://www.pinterest.com/resource/") && sender.url && /^http:\/\/(127\.0\.0\.1|localhost):8765\//.test(sender.url);
  if (!ok) { send({ status: 0, body: "Link không hợp lệ" }); return; }
  fetch(m.url, { credentials: "include", headers: { "Accept": "application/json", "X-Requested-With": "XMLHttpRequest", "X-Pinterest-PWS-Handler": m.url.includes("/BaseSearchResource/") ? "www/search/[scope].js" : "www/pin/[id].js" } })
    .then(r => r.text().then(t => send({ status: r.status, body: t })))
    .catch(e => send({ status: 0, body: String(e) }));
  return true;
});
