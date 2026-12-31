// Tin nhắn dùng chung: trang Chat lớn (pages/chat.jsx) và khung chat nhanh (shell/ChatBody.jsx). Tách ra 22/12/2026 để 2 khung trông và chạy như nhau.
import { createContext, memo, useContext, useState } from "react";
import { toast } from "../../lib/toast.js";
import { md } from "../../lib/md.js";
import { NAME } from "../../shell/ModelSelect.jsx";
import Icon from "../../shell/icons.jsx";
import { mmss } from "./Rec.jsx";

export const fileUrl = id => "/api/chat_file?f=" + encodeURIComponent(id);
export const size = n => n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB";
export const secs = x => x >= 90 ? Math.round(x / 60) + " phút" : x + " giây";
export const day = t => { const d = new Date(t * 1000), a = new Date(); a.setHours(0, 0, 0, 0); const k = (a - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5; return k <= 0 ? "Hôm nay" : k < 2 ? "Hôm qua" : k < 7 ? "7 ngày qua" : "Cũ hơn"; };
export const clean = t => String(t || "").replace(/\[\[LÀM:[^\]]*\]\]/g, "").trim();
export const copy = (t, msg = "Đã chép") => navigator.clipboard.writeText(t).then(() => toast(msg), () => toast("Không chép được", { err: true }));

// Khối trích dẫn (caption, kịch bản) và khối lệnh có nút Chép riêng: anh chép đúng phần cần, không phải bôi đen
const CP = '<button type="button" class="cpq">Chép</button>';
const onMd = e => { const b = e.target.closest(".cpq"); if (!b) return; const c = b.parentElement.cloneNode(true); c.querySelector(".cpq").remove(); c.querySelectorAll("br").forEach(x => x.replaceWith("\n"));
  const p = [...c.querySelectorAll("p")]; copy((p.length ? p.map(x => x.textContent).join("\n\n") : c.textContent).trim()); };
export const Md = memo(({ s }) => <div className="md" onClick={onMd} dangerouslySetInnerHTML={{ __html: md(clean(s)).replace(/<(blockquote|pre)>/g, "<$1>" + CP) }} />);
export const Steps = ({ list, live }) => <details className="steps">
  <summary>{live ? <span className="spin" /> : <Icon k="chev" />}<span>{live || list.length === 1 ? list[list.length - 1] : `${list.length} bước`}</span>{live && list.length > 1 && <i>{list.length} bước</i>}</summary>
  <div>{list.map((s, i) => <p key={i}>{s}</p>)}</div></details>;
// Chữ và bước xen kẽ đúng thứ tự; các bước liền nhau gom 1 dòng
export function Blocks({ blocks, partial, live }) {
  const g = [];
  for (const b of blocks) { const l = g[g.length - 1]; if (b.k === "tool" && l && l.tools) l.tools.push(b.s); else g.push(b.k === "tool" ? { tools: [b.s] } : { text: b.s }); }
  return <>{g.map((x, i) => x.tools ? <Steps key={i} list={x.tools} live={live && !partial && i === g.length - 1} /> : <Md key={i} s={x.text} />)}{partial && <Md s={partial} />}</>;
}
export const OpenTake = createContext(() => {});
export const Files = ({ list, onDel }) => { const openTake = useContext(OpenTake); return <div className="files">{list.map((f, i) => <div key={f.id || f.key || i} className={"file" + (f.img ? " img" : "") + (f.up ? " up" : "")} title={f.name}>
  {f.take ? <button type="button" className="doc" onClick={() => openTake(f.take)}><Icon k="reels" /><span><b>{f.name}</b><small>{[f.dur ? mmss(f.dur) : "", f.cams.length + " máy"].filter(Boolean).join(" · ")}</small></span></button>
    : f.img && f.id ? <a href={fileUrl(f.id)} target="_blank" rel="noopener"><img src={fileUrl(f.id)} alt={f.name} /></a>
    : <a className="doc" href={f.id ? fileUrl(f.id) : undefined} target="_blank" rel="noopener"><Icon k="phase" /><span><b>{f.name}</b><small>{f.up ? "đang tải…" : size(f.size)}</small></span></a>}
  {onDel && <button type="button" aria-label={"Bỏ " + f.name} className="rm" onClick={() => onDel(f)}>×</button>}</div>)}</div>; };

export const Again = createContext(() => {});
// Khung chat nhanh vẽ thêm thẻ "Làm luôn" ([[LÀM: …]]) dưới lời Claude
export const Acts = createContext(null);
export const hhmm = t => { const d = new Date(t * 1000), h = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? h : `${d.getDate()}/${d.getMonth() + 1} ${h}`; };
// Tin của anh: dài quá thì gập lại (đề bài dựng video dài cả màn hình), rê vào có Chép / Dùng lại
function Me({ m }) {
  const t = (m.text || "").replace(/^\[Bối cảnh[^\]]*\]\s*/, ""), long = t.length > 700 || t.split("\n").length > 11, [all, setAll] = useState(false), again = useContext(Again);
  return <div className="msg me">{m.files && <Files list={m.files} />}{t && <><div className={"bub" + (long && !all ? " cut" : "")}>{t}</div>
    <div className="meta">{long && <button type="button" className="more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Thu gọn" : "Xem hết"}</button>}<span className="hv">{m.t ? <span>{hhmm(m.t)}</span> : null}<button type="button" onClick={() => copy(t)}>Chép</button><button type="button" title="Đưa tin này vào ô soạn để sửa rồi gửi lại" onClick={() => again(t)}>Dùng lại</button></span></div></>}</div>;
}
export const Msg = memo(function Msg({ m }) {
  if (m.role === "user") return <Me m={m} />;
  const bl = m.blocks, acts = useContext(Acts);
  return <div className={"msg ai" + (m.role === "error" ? " err" : "")}>
    {bl ? <Blocks blocks={bl} /> : <>{(m.steps || []).length > 0 && <Steps list={m.steps} />}{m.role !== "error" && <Md s={m.text} />}</>}
    {acts && m.role === "assistant" && acts(m)}
    {m.role === "error" && <div className={"note" + (/^Anh đã dừng/.test(m.text) ? " soft" : "")}>{m.text}</div>}
    <div className="meta">{m.role !== "error" && <button type="button" onClick={() => copy(clean(m.text))}>Chép cả tin</button>}{m.t ? <span>{hhmm(m.t)}</span> : null}{m.role !== "error" && m.ai ? <span>{NAME[m.ai]}</span> : null}{m.secs ? <span>làm {secs(m.secs)}</span> : null}</div>
  </div>;
});

