// Markdown gọn dùng chung cho khung chat nhanh và trang Chat lớn (chuyển từ shell/Chat.jsx 22/12/2026)
import { esc } from "./api.js";

// Markdown gọn cho khung chat (23/11/2026): đoạn, danh sách -/1., **đậm**, `mã`, ```khối mã```, [link](url), bảng | a | b |, tiêu đề → chữ đậm.
const inl = t => t.replace(/`([^`\n]+)`/g, "<code>$1</code>").replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>")
  .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
export function md(src) {
  return esc(src).split(/```/).map((part, i) => {
    if (i % 2) return `<pre>${part.replace(/^[a-z]*\n/, "")}</pre>`;
    const out = [], L = part.split("\n"); let k = 0;
    while (k < L.length) {
      const l = L[k];
      if (/^\s*\|.*\|\s*$/.test(l)) {   // bảng
        const rows = []; while (k < L.length && /^\s*\|.*\|\s*$/.test(L[k])) { if (!/^\s*\|[\s:|-]+\|\s*$/.test(L[k])) rows.push(L[k].trim().slice(1, -1).split("|").map(c => inl(c.trim()))); k++; }
        out.push(`<div class="rk-tw"><table>${rows.map((r, j) => `<tr>${r.map(c => j ? `<td>${c}</td>` : `<th>${c}</th>`).join("")}</tr>`).join("")}</table></div>`); continue;
      }
      if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {   // danh sách
        const ol = /^\s*\d/.test(l), it = [];
        while (k < L.length && /^\s*([-*•]|\d+[.)])\s+/.test(L[k])) { it.push(inl(L[k].replace(/^\s*([-*•]|\d+[.)])\s+/, ""))); k++; }
        out.push(`<${ol ? "ol" : "ul"}>${it.map(x => `<li>${x}</li>`).join("")}</${ol ? "ol" : "ul"}>`); continue;
      }
      if (/^\s*&gt; ?/.test(l)) {   // trích dẫn
        const q = []; while (k < L.length && /^\s*&gt; ?/.test(L[k])) q.push(L[k++].replace(/^\s*&gt; ?/, ""));
        out.push(`<blockquote>${q.join("\n").split(/\n\s*\n/).map(x => `<p>${x.split("\n").map(inl).join("<br>")}</p>`).join("")}</blockquote>`); continue;
      }
      if (/^#{1,4} /.test(l)) { out.push(`<p class="rk-hh">${inl(l.replace(/^#+ /, ""))}</p>`); k++; continue; }
      if (!l.trim()) { k++; continue; }
      // Luôn ăn ít nhất 1 dòng: bảng đang gõ dở ("| a | b") không khớp luật nào, không ăn thì lặp vô tận, treo cả tab (16/12/2026)
      const para = [inl(L[k++])]; while (k < L.length && L[k].trim() && !/^\s*([-*•]|\d+[.)])\s+|^#{1,4} |^\s*\||^\s*&gt;/.test(L[k])) { para.push(inl(L[k])); k++; }
      out.push(`<p>${para.join("<br>")}</p>`);
    }
    return out.join("");
  }).join("");
}
