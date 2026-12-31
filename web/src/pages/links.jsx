// Link UTM (27/11/2026): tạo link gắn UTM đúng quy ước GA4, QR, thư viện link.
// Discord: không gắn UTM (Discord bỏ), dùng lời mời riêng từng kênh để Discord đếm người VÀO.
// Trang chung cả app. Máy chủ: tools/links.py (GET /api/links, POST /api/links_create|links_update).
// Sau này Bộ đăng gọi cùng /api/links_create để mỗi bài có link riêng.
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";
import { useTitle } from "../lib/app.jsx";
import { toast } from "../lib/toast.js";
import qrcode from "../lib/qr.js";
import "./links.css";

// Nguồn: nền tảng. Medium mặc định "social" (GA4 xếp vào Organic Social); bật Quảng cáo → paid_social (Paid Social).
const SOURCES = [
  ["facebook", "Facebook"], ["instagram", "Instagram"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"],
  ["threads", "Threads"], ["x", "X"], ["discord", "Discord"], ["zalo", "Zalo"], ["newsletter", "Email", "email"], ["qr", "QR in / sự kiện", "offline"],
];
const PLACES = [["bio", "Link ở bio"], ["caption", "Caption bài"], ["comment", "Bình luận ghim"], ["story", "Story"], ["desc", "Mô tả video"], ["dm", "Tin nhắn"], ["qr", "Mã QR"], ["pin", "Bài ghim"]];
const AUTO = ["caption", "comment", "desc", "qr", "dm", "story"];   // vị trí tự rút gọn Bitly (khớp tools/links.py)
const slug = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id"];

const isDiscord = u => /^(https?:\/\/)?(www\.)?(discord\.gg\/|discord\.com\/invite\/)/i.test(String(u || "").trim());
function buildUrl(dest, utm) {
  if (isDiscord(dest)) return /^https?:\/\//.test(dest.trim()) ? dest.trim() : "";
  let u;
  try { u = new URL(dest.trim()); } catch { return ""; }
  if (!/^https?:$/.test(u.protocol)) return "";
  [...u.searchParams.keys()].filter(k => k.startsWith("utm_")).forEach(k => u.searchParams.delete(k));
  KEYS.forEach(k => { const v = k === "utm_id" ? String(utm[k] || "").trim() : slug(utm[k]); if (v) u.searchParams.set(k, v); });
  return u.toString();
}

function QR({ text, size = 168 }) {
  const svg = useMemo(() => {
    if (!text) return "";
    const q = qrcode(0, "M"); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [text]);
  return <div className="qr" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
const downloadQR = (text, name) => {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), cell = 16, m = 4, c = document.createElement("canvas"); c.width = c.height = (n + m * 2) * cell;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#14112B";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + m) * cell, (r + m) * cell, cell, cell);
  const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = "QR · " + name + ".png"; a.click();
};
const copy = (t, what = "link") => navigator.clipboard.writeText(t).then(() => toast("Đã chép " + what));

export default function Links() {
  useTitle("Link UTM");
  const [D, setD] = useState(null);
  const [f, setF] = useState({ dest: "", src: "tiktok", paid: false, utm_campaign: "ra-mat", place: "bio", post: "", utm_term: "", utm_id: "", label: "", key: "" });
  const [adv, setAdv] = useState(false);
  const [busy, setBusy] = useState("");
  const [qf, setQf] = useState({ c: "", s: "", q: "" });
  const [rule, setRule] = useState(false);
  const [inv, setInv] = useState(false);
  const load = () => api("/api/links").then(r => r.error ? toast(r.error, { err: true }) : setD(r));
  useEffect(() => { load(); }, []);

  const S = SOURCES.find(x => x[0] === f.src) || SOURCES[0];
  const utm = {
    utm_source: f.src, utm_medium: f.paid ? "paid_social" : (S[2] || "social"), utm_campaign: f.utm_campaign,
    utm_content: [f.place, f.post].map(slug).filter(Boolean).join("-"), utm_term: f.paid ? f.utm_term : "", utm_id: f.utm_id,
  };
  const invites = (D && D.invites) || {};
  const dest = f.dest === "discord" ? (invites[f.src] || invites.chung || "") : f.dest;
  const long = buildUrl(dest, utm);
  const links = D ? D.links : [], dests = [...((D && D.dests) || []), ["discord", "Discord"]];
  const q = (D && D.quota) || { used: 0, max: 5 };
  const camps = [...new Set(["ra-mat", ...links.map(l => l.utm_campaign).filter(Boolean)])];
  const warn = [
    !long && f.dest !== "discord" && "Link đích chưa hợp lệ (cần https://…).",
    /utm_/.test(dest) && "Link đích đã có UTM cũ, sẽ được thay bằng UTM mới.",
    !slug(f.utm_campaign) && "Thiếu tên chiến dịch.",
    f.dest === "discord" && !invites[f.src] && (invites.chung ? `Chưa có lời mời Discord riêng cho ${S[1]}: đang dùng lời mời chung, nên không biết người vào từ đâu.` : "Chưa có lời mời Discord nào, dán ở \"Lời mời Discord theo kênh\"."),
  ].filter(Boolean);
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));

  const create = async () => {
    if (!long) return;
    setBusy("save");
    const r = await api("/api/links_create", { dest, ...utm, label: f.label || [S[1], f.place, f.post].filter(Boolean).join(" · ") });
    setBusy("");
    if (r.error) return toast(r.error, { err: true });
    if (r.short_error) toast("Chưa rút gọn được: " + r.short_error, { err: true });
    copy(r.link.short || r.link.long, r.link.short ? "link Bitly" : "link");
    if (r.dup) toast("Link này đã có trong thư viện, dùng lại link cũ");
    load();
  };
  const act = async (path, body, msg) => { setBusy(path + (body.id || "")); const r = await api("/api/" + path, body); setBusy(""); if (r.error) toast(r.error, { err: true }); else if (msg) toast(msg); load(); };

  const shown = links.filter(l => (!qf.c || l.utm_campaign === qf.c) && (!qf.s || l.utm_source === qf.s) &&
    (!qf.q || (l.label + l.long + (l.short || "")).toLowerCase().includes(qf.q.toLowerCase())));

  return <div className="pg-links">
    <header className="hd">
      <div><span className="eye">Theo dõi nguồn khách · GA4 · Bitly · lời mời Discord</span><h1>Link UTM</h1></div>
      <div className="hd-b"><button type="button" className="ghost" onClick={() => setInv(v => !v)}>Lời mời Discord theo kênh</button>
      <button type="button" className="ghost" onClick={() => setRule(r => !r)}>{rule ? "Ẩn quy ước" : "Quy ước đặt tên"}</button></div>
    </header>

    {rule && <section className="rule">
      <div><b>utm_source</b><span>Nền tảng, chữ thường: facebook, tiktok, youtube, instagram, linkedin, discord, zalo, newsletter.</span></div>
      <div><b>utm_medium</b><span><code>social</code> cho bài tự nhiên, <code>paid_social</code> cho quảng cáo (GA4 tự xếp đúng kênh), <code>email</code>, <code>offline</code> cho QR in.</span></div>
      <div><b>utm_campaign</b><span>Tên chương trình, đặt 1 lần rồi dùng lại: <code>ra-mat</code>, <code>live-thu-nam</code>. Không đổi tên giữa chừng.</span></div>
      <div><b>utm_content</b><span>Vị trí + bài: <code>bio</code>, <code>caption-ai-agent-la-gi</code>, <code>comment-…</code>. Mỗi vị trí 1 link để biết chỗ nào kéo khách.</span></div>
      <div><b>utm_term</b><span>Chỉ dùng cho quảng cáo: từ khoá hoặc tệp người xem.</span></div>
      <div><b>Luật chung</b><span>Chữ thường, gạch nối, không dấu (trang tự chuyển). Không gắn UTM cho link nội bộ trong website. Không rút gọn: ô Liên kết của trang chỉ hiện tên miền, nên để link thật cho người xem tin.</span></div>
      <div><b>Discord</b><span>Discord bỏ UTM khi mở lời mời. Muốn biết người vào từ kênh nào: trong Discord tạo 1 lời mời riêng cho mỗi kênh (không hết hạn), dán vào "Lời mời Discord theo kênh". Discord → Cài đặt máy chủ → Lời mời sẽ đếm số người vào theo từng lời mời.</span></div>
    </section>}

    {inv && <section className="rule inv">
      <p>Dán lời mời Discord riêng của từng kênh (Discord → chuột phải tên máy chủ → Mời mọi người → Chỉnh sửa link: Không bao giờ hết hạn). Để trống thì dùng lời mời chung.</p>
      {[["chung", "Dùng chung"], ...SOURCES.filter(x => !["discord", "qr"].includes(x[0]))].map(([k, l]) => <label key={k}><b>{l}</b>
        <input defaultValue={invites[k] || ""} placeholder="https://discord.gg/…" onBlur={e => { const v = e.target.value.trim(); if (v === (invites[k] || "")) return;
          if (v && !isDiscord(v)) return toast("Cần link dạng https://discord.gg/…", { err: true });
          const n = { ...invites, [k]: v }; if (!v) delete n[k]; act("links_update", { invites: n }, "Đã lưu lời mời " + l); }} /></label>)}
    </section>}

    <section className="mk">
      <div className="form">
        <label className="w"><span>Link đích</span>
          <input value={f.dest === "discord" ? dest : f.dest} onChange={e => set("dest", e.target.value)} placeholder="https://…" readOnly={f.dest === "discord"} />
          <div className="chips">{dests.map(([u, l]) => <button type="button" key={u} className={f.dest === u ? "on" : ""} onClick={() => set("dest", u)}>{l}</button>)}</div>
        </label>
        <div className="w"><span className="lb">Nguồn (utm_source)</span>
          <div className="chips">{SOURCES.map(([k, l]) => <button type="button" key={k} className={f.src === k ? "on" : ""} onClick={() => set("src", k)}>{l}</button>)}</div></div>
        <label><span>Chiến dịch (utm_campaign)</span>
          <input list="camps" value={f.utm_campaign} onChange={e => set("utm_campaign", e.target.value)} onBlur={e => set("utm_campaign", slug(e.target.value))} />
          <datalist id="camps">{camps.map(c => <option key={c} value={c} />)}</datalist></label>
        <label><span>Vị trí đặt link</span>
          <select value={f.place} onChange={e => set("place", e.target.value)}>{PLACES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label><span>Bài / nội dung (không bắt buộc)</span>
          <input value={f.post} onChange={e => set("post", e.target.value)} placeholder="vd: AI Agent là gì" /></label>
        <label className="tg"><input type="checkbox" checked={f.paid} onChange={e => set("paid", e.target.checked)} /><span>Đây là link quảng cáo (paid_social)</span></label>
        <button type="button" className="adv" onClick={() => setAdv(a => !a)}>{adv ? "▾" : "▸"} Nâng cao</button>
        {adv && <>
          {f.paid && <label><span>Từ khoá / tệp (utm_term)</span><input value={f.utm_term} onChange={e => set("utm_term", e.target.value)} /></label>}
          <label><span>Mã chiến dịch GA4 (utm_id)</span><input value={f.utm_id} onChange={e => set("utm_id", e.target.value)} placeholder="không bắt buộc" /></label>
          <label><span>Đuôi link rút gọn tự đặt</span><input value={f.key} onChange={e => set("key", e.target.value)} placeholder="vd: ra-mat-tiktok (để trống = ngẫu nhiên)" /></label>
          <label><span>Tên gợi nhớ</span><input value={f.label} onChange={e => set("label", e.target.value)} placeholder="tự đặt nếu để trống" /></label>
        </>}
      </div>

      <div className="pv">
        <div className="tags">{KEYS.map(k => { const v = k === "utm_id" ? utm[k] : slug(utm[k]); return v ? <span key={k}><i>{k.replace("utm_", "")}</i>{v}</span> : null; })}</div>
        <div className="long" title={long}>{long || "—"}</div>
        {warn.map(w => <p key={w} className="warn">{w}</p>)}
        <div className="pv-row">
          <QR text={long} />
          <div className="btns">
            <button type="button" className="pri" disabled={!long || !!busy} onClick={create}>Lưu vào thư viện + chép</button>
            <button type="button" className="ghost" disabled={!long} onClick={() => copy(long, "link")}>Chỉ chép, không lưu</button>
            <small>{!isDiscord(dest) && AUTO.includes(f.place) ? `Vị trí này người xem thấy cả đường link: tự rút gọn bằng Bitly (${q.used}/${q.max} link miễn phí tháng này). ` : ""}{isDiscord(dest) ? "Link Discord giữ nguyên, không gắn UTM. Đo bằng số người vào theo lời mời trong Discord." : "Link website có UTM: GA4 ghi nhận nguồn, chiến dịch, vị trí. Ô Liên kết trên trang chỉ hiện tên miền."}</small>
          </div>
        </div>
      </div>
    </section>

    <section className="lib">
      <div className="lib-h">
        <h2>Thư viện link <span>{shown.length} link · Bitly {q.used}/{q.max} tháng này</span></h2>
        <div className="flt">
          <input placeholder="Tìm…" value={qf.q} onChange={e => setQf({ ...qf, q: e.target.value })} />
          <select value={qf.c} onChange={e => setQf({ ...qf, c: e.target.value })}><option value="">Mọi chiến dịch</option>{camps.map(c => <option key={c}>{c}</option>)}</select>
          <select value={qf.s} onChange={e => setQf({ ...qf, s: e.target.value })}><option value="">Mọi nguồn</option>{SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
      </div>
      <div className="tbl">
        <div className="tr th"><span>Link</span><span>Nguồn · medium</span><span>Chiến dịch · vị trí</span><span className="r">Ngày tạo</span><span /></div>
        {shown.map(l => <div className="tr" key={l.id}>
          <div className="lk"><b>{l.label || l.utm_content || l.dest}</b>
            {l.short && <button type="button" className="sh" onClick={() => copy(l.short, "link Bitly")} title="Chép link Bitly">{l.short.replace(/^https?:\/\//, "")}</button>}
            <button type="button" className={l.short ? "ln" : "sh"} onClick={() => copy(l.long, "link")} title={"Chép " + l.long}>{l.long.replace(/^https?:\/\//, "")}</button></div>
          <span>{l.utm_source}<em>{l.utm_medium}</em></span>
          <span>{l.utm_campaign}<em>{l.utm_content || "—"}</em></span>
          <span className="r mut">{new Date(l.t * 1000).toLocaleDateString("vi-VN")}</span>
          <div className="act">
            {!l.short && !isDiscord(l.long) && <button type="button" disabled={!!busy || q.used >= q.max} title={q.used >= q.max ? "Hết lượt Bitly tháng này" : "Rút gọn bằng Bitly"} onClick={() => act("links_shorten", { id: l.id }, "Đã rút gọn")}>Rút gọn</button>}
            <button type="button" onClick={() => downloadQR(l.short || l.long, l.label || l.id)}>QR</button>
            <button type="button" className="del" onClick={() => confirm("Xoá link này khỏi thư viện?") && act("links_update", { id: l.id, delete: true })}>✕</button>
          </div>
        </div>)}
        {!shown.length && <p className="empty">{links.length ? "Không có link khớp bộ lọc." : "Chưa có link nào. Tạo link đầu tiên ở trên."}</p>}
      </div>
    </section>
  </div>;
}
