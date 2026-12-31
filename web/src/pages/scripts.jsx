// Kịch bản quay (02/12/2026): kịch bản video nói trước camera (talking head) của dự án, theo khung 5 bước
// Kết quả → Vấn đề → Giải pháp 1–3 → Payoff → Wrap-up (projects/<pid>/skills/talking-head-5-buoc.md).
// File: projects/<pid>/talking-head/*.md, danh sách ở talking-head/README.md (dòng "- [Tiêu đề](file.md)").
// Nối (02/12): mỗi kịch bản ↔ tập ở project.json → vlog.episodes[].script ↔ món ở Kênh đăng (dải Kịch bản · Quay · Dựng + duyệt · Đăng).
// Đọc / ghi qua /api/project_file (chỉ file .md trong thư mục dự án). Chế độ quay: chữ to, nền tối, phím ↑ ↓ nhảy đoạn.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, usePid } from "../lib/api.js";
import { useTitle, useChatCtx, useKeys } from "../lib/app.jsx";
import { openChat, sendChat } from "../shell/Chat.jsx";
import { toast } from "../lib/toast.js";
import { pageUrl } from "../lib/terms.js";
import Go from "../shell/Go.jsx";
import Backlog, { BACKLOG, SC, Dots, parseBacklog, serialize, pinRows, sum as blSum } from "./scripts/Backlog.jsx";
import RecSide from "./scripts/RecSide.jsx";
import "./scripts.css";

const DIR = "talking-head/", INDEX = DIR + "README.md", KHUNG = "skills/talking-head-5-buoc.md";
const read = (pid, f) => api(`/api/project_file?p=${encodeURIComponent(pid)}&f=${encodeURIComponent(f)}`);
const write = (pid, f, text) => api(`/api/project_file?p=${encodeURIComponent(pid)}&f=${encodeURIComponent(f)}`, text);
const slugify = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

const TEMPLATE = t => `# ${t}

**Dạng:** Video talking head · khoảng [ĐIỀN: số] phút · chờ viết lời
**Câu chốt:** [ĐIỀN: một câu ≤15 chữ]
**Khuôn:** [ĐIỀN: định dạng, xem skill write-script]
**Vì sao khuôn này:** 

---

## A. Mở bài · quay 3 bản, chọn 1
### A1 · Con số
> 
[Tiêu đề khớp: … · Bìa: …]

### A2 · Lật niềm tin
> 
[Tiêu đề khớp: … · Bìa: …]

### A3 · Lời hứa
> 
[Tiêu đề khớp: … · Bìa: …]

### Câu nối
> 

## B. Ý 1
### Bước 1
> 

## C. Câu chốt
### Một câu
> 

## D. Chốt + mời
### Gom lại
> 

### Lời mời
> [ĐIỀN: mời người xem về một nơi]

---

## Ghi chú sản xuất
- Hệ số các bản mở: 
- Nguồn số liệu: 

## Chuẩn bị trước khi quay
- [ ] Quay A1
- [ ] Quay A2
- [ ] Quay A3
- [ ] Quay Câu nối và thân bài một lần
- [ ] Chọn bản mở, đặt tiêu đề và làm bìa theo bản đó
`;

// Chỗ anh còn phải điền (07/12): [..] nằm trong lời nói, hoặc dòng ghi chú kiểu "[anh chốt …]", "[số …]".
const FILL_CUE = /anh (chốt|điền|kiểm|gửi|sửa|chọn)|cần anh|chờ số|^(số|tổng)\b/i;
function fillsOf(text) {
  const out = [];
  (text || "").split("\n").forEach((ln, n) => { const s = ln.trim();
    if (s.startsWith(">") && /\[[^\]\n]{1,90}\]/.test(s)) out.push({ n, s: s.replace(/^>\s*/, "").replace(/\*\*|⏸/g, "").trim() });
    else if (/^\[[^\]]{2,}\]$/.test(s) && FILL_CUE.test(s.slice(1, -1))) out.push({ n, s: s.slice(1, -1) }); });
  return out;
}

// Markdown gọn: # ## ###, gạch đầu dòng (lùi 2 dấu cách = cấp 2), - [ ] ô đánh dấu, ---, **đậm**, *nghiêng*, "trích lời"
function inline(s) {
  const out = []; let i = 0, k = 0;
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|"([^"]+)"|\[([^\]]+)\]\((https?:[^)\s]+)\)|`([^`]+)`/g; let m;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push(s.slice(i, m.index));
    if (m[1] != null) out.push(<b key={k++}>{m[1]}</b>);
    else if (m[2] != null) out.push(<em key={k++}>{m[2]}</em>);
    else if (m[3] != null) out.push(<q key={k++}>{m[3]}</q>);
    else if (m[4] != null) out.push(<a key={k++} href={m[5]} target="_blank" rel="noreferrer">{m[4]}</a>);
    else out.push(<code key={k++}>{m[6]}</code>);
    i = re.lastIndex;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}
function parse(text) {
  const lines = text.split("\n"), blocks = [];
  let title = "", list = null;
  const end = () => { if (list) { blocks.push(list); list = null; } };
  lines.forEach((ln, n) => {
    const s = ln.trim();
    if (!s) { end(); return; }
    let m;
    if ((m = s.match(/^#\s+(.+)/))) { end(); title = title || m[1]; if (title !== m[1]) blocks.push({ t: "h1", s: m[1] }); return; }
    if ((m = s.match(/^##\s+(.+)/))) { end(); blocks.push({ t: "h2", s: m[1], n }); return; }
    if ((m = s.match(/^###\s+(.+)/))) { end(); blocks.push({ t: "h3", s: m[1], n }); return; }
    if (/^-{3,}$/.test(s)) { end(); blocks.push({ t: "hr" }); return; }
    // Bảng (05/12): dòng "| a | b |", dòng "|---|" bỏ qua, dòng đầu là tiêu đề
    if (s.startsWith("|")) {
      if (/^\|[\s:|-]+\|$/.test(s)) return;
      const cells = s.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      if (!list || list.t !== "tbl") { end(); list = { t: "tbl", head: cells, rows: [] }; } else list.rows.push(cells);
      return;
    }
    // Lời nói: mỗi dòng "> " là một hơi, "> " trống = ngừng dài. "[...]" một mình = ghi chú hình, không đọc.
    if ((m = s.match(/^>\s?(.*)/))) {
      if (!list || list.t !== "say") { end(); list = { t: "say", lines: [] }; }
      list.lines.push(m[1].trim() ? { s: m[1].trim() } : { gap: true });
      return;
    }
    if (/^\[[^\]]{3,}\]$/.test(s)) { end(); blocks.push({ t: "cue", s: s.slice(1, -1) }); return; }
    // Góp ý tô chữ (05/12): dòng "💬 «đoạn được tô» — góp ý" trong cụm; Xong = xoá dòng
    if ((m = s.match(/^💬\s*«([^»]*)»\s*[—-]\s*(.*)/))) { end(); blocks.push({ t: "cmt", q: m[1], s: m[2], n }); return; }
    // Key gợi ý (05/12): dòng "🔑 ý 1 · ý 2" ngay trong cụm, anh nhìn key mà nói. Thêm bằng chat Claude ở Chế độ quay.
    if ((m = s.match(/^🔑\s*(.+)/))) { end(); blocks.push({ t: "key", items: m[1].split(/\s+·\s+/).filter(Boolean) }); return; }
    if ((m = ln.match(/^(\s*)[-*]\s+(.*)/))) {
      if (list && list.t !== "ul") end();
      list = list || { t: "ul", items: [] };
      const lv = m[1].length >= 2 ? 1 : 0, c = m[2].match(/^\[( |x|X)\]\s*(.*)/);
      list.items.push(c ? { lv, s: c[2], box: c[1] !== " ", n } : { lv, s: m[2] });
      return;
    }
    end(); blocks.push({ t: "p", s });
  });
  end();
  // Cụm ý (03/12, anh muốn lướt là đọc được): "### nhãn" + các khối lời / ghi chú hình ngay sau nó gom thành 1 cụm, nhãn nằm cột trái
  const out = []; let cum = null;
  blocks.forEach(b => {
    if (b.t === "h3") { cum = { t: "cum", s: b.s, n: b.n, kids: [] }; out.push(cum); return; }
    if (cum && (b.t === "say" || b.t === "cue" || b.t === "key" || b.t === "cmt")) { cum.kids.push(b); return; }
    cum = null; out.push(b);
  });
  return { title, blocks: out };
}

const QUICK = ["Rút gọn lại", "Nói tự nhiên hơn", "Thêm ví dụ cụ thể", "Bỏ đoạn này"];
const plain = x => x.replace(/\*\*|⏸/g, "").replace(/\s+/g, " ").trim();
function Doc({ blocks, onBox, big, onCmt, marks }) {
  return <div className={"sc-doc" + (big ? " big" : "")}>
    {blocks.map((b, i) => {
      if (b.t === "cum") return <div key={i} className="cum" data-cum={b.s} data-n={b.n}><div className="cum-l">{inline(b.s)}</div><div className="cum-r">{b.kids.length ? <Doc blocks={b.kids} big={big} onCmt={onCmt} marks={b.kids.filter(k => k.t === "cmt").map(k => plain(k.q)).filter(q => q.length > 1)} /> : null}</div></div>;
      if (b.t === "h2") return <h2 key={i} id={"sec-" + b.n} data-sec data-n={b.n}>{inline(b.s)}</h2>;
      if (b.t === "h3") return <h3 key={i}>{inline(b.s)}</h3>;
      if (b.t === "h1") return <h2 key={i}>{inline(b.s)}</h2>;
      if (b.t === "hr") return <hr key={i} />;
      if (b.t === "p") return <p key={i}>{inline(b.s)}</p>;
      if (b.t === "cmt") return <div key={i} className="cmt"><div className="cq">«{b.q}»</div><div className="cs">💬 {b.s}</div>
        {onCmt && <div className="ca"><button type="button" onClick={() => onCmt("fix", b)}>Nhờ Claude sửa</button><button type="button" onClick={() => onCmt("done", b)}>✓ Xong</button></div>}</div>;
      if (b.t === "key") return <div key={i} className="keys">{b.items.map((x, j) => <span key={j}>🔑 {inline(x)}</span>)}</div>;
      if (b.t === "cue") return <div key={i} className="cue">🎬 {b.s}</div>;
      if (b.t === "tbl") return <div key={i} className="tbl"><table><thead><tr>{b.head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table></div>;
      if (b.t === "say") return <div key={i} className="say">{b.lines.map((x, j) => x.gap ? <div key={j} className="gap" /> : <div key={j} className={"ln" + ((marks || []).some(q => { const p = plain(x.s); return p.length > 1 && (q.includes(p) || p.includes(q)); }) ? " hl" : "")}>{inline(x.s)}</div>)}</div>;
      return <ul key={i}>{b.items.map((x, j) => <li key={j} className={(x.lv ? "l2" : "") + (x.box != null ? " box" + (x.box ? " done" : "") : "")}>
        {x.box != null ? <label><input type="checkbox" checked={x.box} onChange={() => onBox && onBox(x.n)} /><span>{inline(x.s)}</span></label> : inline(x.s)}
      </li>)}</ul>;
    })}
  </div>;
}

export default function Scripts() {
  const pid = usePid();
  useTitle("Kịch bản quay");
  const [sp, setSp] = useSearchParams();
  const [list, setList] = useState(null);       // [{t, f}]
  const [text, setText] = useState("");
  const [edit, setEdit] = useState(null);       // chuỗi đang sửa
  const [rec, setRec] = useState(false);        // chế độ quay
  const [stats, setStats] = useState({});       // f → {done, all}
  const [flow, setFlow] = useState({});         // f → trạng thái nối Kịch bản → Tập → Kênh đăng
  const recRef = useRef(null);
  const cur = sp.get("f") || (list && list[0] && list[0].f) || "";

  const loadList = useCallback(async () => {
    const r = await read(pid, INDEX);
    const items = [...(r.text || "").matchAll(/^-\s*\[(.+?)\]\(([^)]+\.md)\)/gm)].map(m => ({ t: m[1], f: m[2].startsWith(DIR) || m[2].startsWith("skills/") || m[2].startsWith("educate/") ? m[2] : DIR + m[2] }));
    // 27/12/2026: README thiếu dòng nào thì vẫn hiện tệp đó
    const D = ((await api("/api/chat_takes?kbds=1&p=" + encodeURIComponent(pid))).list || []), nhom = {};
    D.forEach(b => (nhom[b.f] = nhom[b.f] || []).push(b));
    const them = Object.entries(nhom).filter(([f]) => !items.some(x => x.f === f)).map(([f, L]) => ({ t: L[0].bo, f, cho: L.some(b => b.tt !== "xong") }));
    items.push(...them.sort((a, b) => b.cho - a.cho));
    items.forEach(x => { const L = (nhom[x.f] || []).filter(b => b.ma); if (L.length) { const n = L.filter(b => b.tt === "xong").length; x.tt = n === L.length ? { s: "edit", l: "Đã dựng xong" } : n || L.some(b => b.tt === "do") ? { s: "edit", l: `Quay dở · xong ${n}/${L.length} tập` } : { s: "todo", l: L.length > 1 ? `Chưa quay · ${L.length} tập` : "Chưa quay" }; } });
    setList(items);
    const st = {};
    await Promise.all(items.map(async x => { const t = (await read(pid, x.f)).text || ""; st[x.f] = { done: (t.match(/^\s*-\s*\[[xX]\]/gm) || []).length, all: (t.match(/^\s*-\s*\[[ xX]\]/gm) || []).length, fill: fillsOf(t).length }; }));
    setStats(st);
  }, [pid]);
  useEffect(() => { setList(null); loadList(); }, [loadList]);
  // Nối Kịch bản → Tập (project.json → vlog.episodes[].script) → /api/dist (món của tập đã lên nền tảng nào)
  useEffect(() => { if (!list || !pid) return; let dead = false;
    Promise.all([api("/api/remotion?p=" + encodeURIComponent(pid)), api("/api/dist?p=" + encodeURIComponent(pid))]).then(([R, B]) => {
      if (dead) return;
      const eps = ((R.project || {}).episodes) || [], items = (B && B.items) || [], out = {};
      list.forEach(x => { const ep = eps.find(e => (e.script || "").endsWith(x.f));
        if (!ep) { out[x.f] = x.tt || { s: "todo", l: "Chưa quay" }; return; }
        const its = items.filter(i => i.ep === ep.id);
        const done = its.filter(i => Object.values(i.cells || {}).some(c => ["posted", "manual"].includes(c.state))).length;
        out[x.f] = !its.length ? { s: "edit", l: "Đang dựng · chờ duyệt", ep } : done === its.length ? { s: "ok", l: `Đã đăng ${done}/${its.length}`, ep } : { s: "post", l: done ? `Đã đăng ${done}/${its.length}` : `Có ${its.length} món · chờ đăng`, ep };
      });
      setFlow(out); });
    return () => { dead = true; }; }, [list, pid]);
  useEffect(() => { if (!cur) { setText(""); return; } setEdit(null); read(pid, cur).then(r => setText(r.text || "")); }, [pid, cur]);

  // Đang ở cụm nào (cụm sát mép trên khung đang cuộn) → gửi kèm câu chat để Claude sửa đúng chỗ
  const where = () => {
    const box = rec ? recRef.current : null, top = box ? box.getBoundingClientRect().top + 90 : 120;
    let c = ""; document.querySelectorAll((rec ? ".sc-rec " : ".sc-paper ") + "[data-cum]").forEach(el => { if (el.getBoundingClientRect().top <= top + 40) c = el.dataset.cum; });
    return c;
  };
  useChatCtx(() => cur ? { script: { file: cur, cum: where(), rec } } : null);
  // Cập nhật trực tiếp (05/12): Claude sửa file thì trang tự đổi theo, không cần tải lại. Đang ở ô Sửa thì không đè.
  const textRef = useRef(text); textRef.current = text;
  useEffect(() => { if (!cur || edit != null) return;
    const t = setInterval(async () => { if (document.hidden) return; const r = await read(pid, cur);
      if (r && typeof r.text === "string" && r.text !== textRef.current) { setText(r.text); toast("Kịch bản vừa cập nhật"); } }, 2000);
    return () => clearInterval(t); }, [pid, cur, edit]);

  const doc = useMemo(() => parse(text), [text]);
  const [blText, setBlText] = useState("");
  useEffect(() => { if (cur === BACKLOG) setBlText(text); }, [cur, text]);
  useEffect(() => { read(pid, BACKLOG).then(r => setBlText(r.text || "")); }, [pid]);
  const blFocus = useMemo(() => parseBacklog(blText).rows.find(r => r.thu === "1"), [blText]);
  const secs = doc.blocks.filter(b => b.t === "h2");
  const pick = f => { const n = new URLSearchParams(sp); n.set("f", f); setSp(n); };

  const save = async t => {
    const r = await write(pid, cur, t);
    if (r.error) return toast(r.error, { err: true });
    setText(t); setEdit(null); toast("Đã lưu");
    if (cur !== BACKLOG) setStats(s => ({ ...s, [cur]: { done: (t.match(/^\s*-\s*\[[xX]\]/gm) || []).length, all: (t.match(/^\s*-\s*\[[ xX]\]/gm) || []).length, fill: fillsOf(t).length } }));
    else setBlText(t);
  };
  const toggle = n => { const L = text.split("\n"); L[n] = L[n].replace(/\[( |x|X)\]/, (_, c) => c === " " ? "[x]" : "[ ]"); save(L.join("\n")); };

  const create = async () => {
    const t = prompt("Tên video (câu hỏi hoặc lời hứa chính):");
    if (!t || !t.trim()) return;
    const num = String((list || []).filter(x => x.f.startsWith(DIR)).length + 1).padStart(2, "0");
    const f = `${DIR}${num}-${slugify(t) || "kich-ban"}.md`;
    const r1 = await write(pid, f, TEMPLATE(t.trim()));
    if (r1.error) return toast(r1.error, { err: true });
    const idx = (await read(pid, INDEX)).text || "# Kịch bản quay · Talking head\n\n";
    await write(pid, INDEX, idx.replace(/\s*$/, "\n") + `- [${t.trim()}](${f.slice(DIR.length)})\n`);
    await loadList(); pick(f); toast("Đã tạo kịch bản từ khung 5 bước");
  };

  // Tô để góp ý (05/12): bôi đen chữ trong một cụm → ô góp ý bám theo đoạn tô (cuộn vẫn đi theo); lưu thành dòng 💬 dưới nhãn cụm.
  // Phím: Enter lưu · ⌘Enter lưu + nhờ Claude sửa · ⌥1–4 góp ý nhanh · Esc huỷ. Đoạn tô giữ màu vàng khi con trỏ đã vào ô (CSS Highlight API).
  const [pop, setPop] = useState(null);   // {x, y, q, cum, n, up}
  const [cmt, setCmt] = useState("");
  const rangeRef = useRef(null), popRef = useRef(null);
  const place = useCallback(() => { const rg = rangeRef.current; if (!rg) return;
    const r = rg.getBoundingClientRect(), h = (popRef.current && popRef.current.offsetHeight) || 190, below = r.bottom + 10 + h < innerHeight;
    setPop(p => p && { ...p, x: Math.min(innerWidth - 390, Math.max(12, r.left)), y: below ? r.bottom + 10 : Math.max(8, r.top - h - 10), up: !below, off: r.bottom < 0 || r.top > innerHeight }); }, []);
  const closePop = useCallback(() => { setPop(null); rangeRef.current = null; try { CSS.highlights && CSS.highlights.delete("sc-sel"); } catch {} }, []);
  useEffect(() => {
    const up = e => { if (e.target.closest && e.target.closest(".sc-pop")) return;
      setTimeout(() => { const sel = getSelection(), q = sel ? sel.toString().replace(/\s+/g, " ").trim() : "";
        if (!q || q.length < 2 || !sel.rangeCount) return;
        const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement), c = node && node.closest("[data-cum]");
        if (!c || !c.closest(".sc-paper, .sc-rec")) return;
        const rg = sel.getRangeAt(0).cloneRange(); rangeRef.current = rg;
        try { CSS.highlights && CSS.highlights.set("sc-sel", new Highlight(rg)); } catch {}
        setCmt(""); setPop({ x: 0, y: 0, q: q.replace(/[«»]/g, "").slice(0, 160), cum: c.dataset.cum, n: +c.dataset.n });
        requestAnimationFrame(place); }, 10); };
    const down = e => { if (rangeRef.current && !(e.target.closest && e.target.closest(".sc-pop"))) setPop(p => { if (p && !document.querySelector(".sc-pop textarea")?.value.trim()) { rangeRef.current = null; try { CSS.highlights && CSS.highlights.delete("sc-sel"); } catch {} return null; } return p; }); };
    let raf = 0; const sc = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
    addEventListener("mouseup", up); addEventListener("mousedown", down, true); addEventListener("scroll", sc, true); addEventListener("resize", sc);
    return () => { removeEventListener("mouseup", up); removeEventListener("mousedown", down, true); removeEventListener("scroll", sc, true); removeEventListener("resize", sc); };
  }, [place]);
  useEffect(() => { if (pop) requestAnimationFrame(place); }, [!!pop]);
  const addCmt = async fix => { if (!pop || !cmt.trim()) return;
    const L = text.split("\n"); if (!/^###\s/.test(L[pop.n] || "")) return toast("Không tìm thấy cụm, tải lại trang rồi thử lại", { err: true });
    L.splice(pop.n + 1, 0, `💬 «${pop.q}» — ${cmt.trim().replace(/\n/g, " ")}`);
    await save(L.join("\n")); getSelection().removeAllRanges();
    if (fix) sendChat(`Sửa theo góp ý ở cụm "${pop.cum}": đoạn «${pop.q}» — ${cmt.trim()}. Sửa xong thì xoá dòng 💬 đó.`);
    toast(fix ? "Đã lưu góp ý · Claude đang sửa" : "Đã lưu góp ý"); closePop(); };
  const onCmt = async (a, b) => {
    if (a === "fix") return sendChat(`Sửa theo góp ý: đoạn «${b.q}» — ${b.s}. Sửa xong thì xoá dòng 💬 đó.`);
    const L = text.split("\n"); if (!(L[b.n] || "").trim().startsWith("💬")) return toast("Dòng góp ý đã đổi, tải lại trang", { err: true });
    L.splice(b.n, 1); save(L.join("\n")); };

  // Chế độ quay: ↑ ↓ / PageUp PageDown nhảy theo đoạn ##, Esc thoát
  useEffect(() => {
    if (!rec) return;
    const k = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "")) return;
      if (e.key === "Escape") { setRec(false); return; }
      if (!["ArrowDown", "ArrowUp", "PageDown", "PageUp", " "].includes(e.key)) return;
      e.preventDefault();
      const box = recRef.current; if (!box) return;
      const hs = [...box.querySelectorAll("[data-sec]")].map(h => h.offsetTop - 72);
      const y = box.scrollTop, down = e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ";
      const to = down ? hs.find(t => t > y + 4) : [...hs].reverse().find(t => t < y - 4);
      box.scrollTo({ top: to ?? (down ? box.scrollHeight : 0), behavior: "smooth" });
    };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [rec]);

  // ---- 07/12: bố cục studio 3 cột. Trái: tìm + lọc + danh sách theo thứ tự backlog. Giữa: kịch bản / backlog. Phải: việc cần làm của bài.
  const [q, setQ] = useState(""), [filt, setFilt] = useState(() => { try { return localStorage.getItem("rr-scripts-filt") || ""; } catch { return ""; } });
  const [act, setAct] = useState(null), qRef = useRef(null);
  const BL = useMemo(() => parseBacklog(blText), [blText]);
  const rank = useMemo(() => Object.fromEntries(BL.rows.map(r => [r.f, r.thu])), [BL]);
  const rk = f => { const t = rank[f]; return /^\d+$/.test(t || "") ? +t : t === "✓" ? 900 : t === "-" ? 950 : 990; };
  const norm = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
  const shown = useMemo(() => (list || []).map((x, i) => ({ ...x, i })).filter(x => (!q || norm(x.t).includes(norm(q))) && (!filt || (flow[x.f]?.s || "todo") === filt))
    .sort((a, b) => rk(a.f) - rk(b.f) || a.i - b.i), [list, q, filt, flow, rank]);
  const setF = v => { setFilt(v); try { localStorage.setItem("rr-scripts-filt", v); } catch {} };
  const FL = [["", "Tất cả"], ["todo", "Chưa quay"], ["edit", "Đang dựng"], ["post", "Chờ đăng"], ["ok", "Đã đăng"]];
  const isDoc = cur && cur !== BACKLOG && edit == null;
  const fills = useMemo(() => isDoc ? fillsOf(text) : [], [text, isDoc]);
  const boxes = useMemo(() => isDoc ? doc.blocks.concat(...doc.blocks.filter(b => b.t === "cum").map(b => b.kids)).filter(b => b.t === "ul").flatMap(b => b.items.filter(x => x.box != null)) : [], [doc, isDoc]);
  const opens = useMemo(() => isDoc ? doc.blocks.filter(b => b.t === "cum" && /^A\d\b/.test(b.s)) : [], [doc, isDoc]);
  const row = BL.rows.find(r => r.f === cur);
  const saveBl = async rows => { const t = serialize(BL, rows); const r = await write(pid, BACKLOG, t); if (r.error) return toast(r.error, { err: true }); setBlText(t); };
  // Nhảy tới dòng n của file: tìm cụm / chặng gần nhất phía trên, cuộn tới giữa màn hình và nháy sáng.
  const jump = n => { const els = [...document.querySelectorAll(".sc-paper [data-n]")].filter(e => +e.dataset.n <= n); const el = els[els.length - 1];
    if (!el) return; el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); };
  // Chế độ quay: bấm CTA / tài nguyên ở cột trái → cuộn chữ nhắc tới cụm đó, đưa lên 1/3 trên
  const recJump = n => { const box = recRef.current; if (!box) return; const els = [...box.querySelectorAll("[data-n]")].filter(e => +e.dataset.n <= n), el = els[els.length - 1];
    if (!el) return; box.scrollTo({ top: el.offsetTop - box.clientHeight / 4, behavior: "smooth" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); };
  // Đang ở chặng nào (mục lục bên phải sáng theo)
  useEffect(() => { if (!isDoc) return; const f = () => { let c = null; document.querySelectorAll(".sc-paper [data-sec]").forEach(h => { if (h.getBoundingClientRect().top < 140) c = +h.dataset.n; }); setAct(c); };
    f(); addEventListener("scroll", f, true); return () => removeEventListener("scroll", f, true); }, [isDoc, text]);
  const step = d => { const i = shown.findIndex(x => x.f === cur), nx = shown[i < 0 ? 0 : Math.max(0, Math.min(shown.length - 1, i + d))]; if (nx) { pick(nx.f); scrollTo(0, 0); } };
  useKeys("Kịch bản quay", [["J / K", "Kịch bản kế / trước"], ["/", "Tìm kịch bản"], ["B", "Mở Backlog"], ["E", "Sửa kịch bản"], ["R", "Chế độ quay"], ["N", "Kịch bản mới"]]);
  useEffect(() => { const k = e => {
      const a = document.activeElement; if (rec || pop || e.metaKey || e.ctrlKey || e.altKey || (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))) return;
      const K = e.key.toLowerCase();
      if (K === "j") { e.preventDefault(); step(1); } else if (K === "k") { e.preventDefault(); step(-1); }
      else if (e.key === "/") { e.preventDefault(); qRef.current?.focus(); } else if (K === "b") pick(BACKLOG);
      else if (K === "e" && cur && edit == null) { e.preventDefault(); setEdit(text); } else if (K === "r" && isDoc) setRec(true); else if (K === "n") create(); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k); });

  if (!pid) return null;
  const st = stats[cur];
  const lv = flow[cur] ? { todo: 1, edit: 2, post: 3, ok: 4 }[flow[cur].s] : 0;
  return <div className="pg-scripts">
    <div className={"sc-ws" + (isDoc ? " has-r" : "")}>
      <aside className="sc-left" aria-label="Danh sách kịch bản">
        <div className="sl-hd"><h1>Kịch bản quay</h1><button type="button" className="pri xs" onClick={create} title="Kịch bản mới (N)">＋ Mới</button></div>
        <input ref={qRef} className="sl-q" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { setQ(""); e.currentTarget.blur(); } if (e.key === "Enter" && shown[0]) pick(shown[0].f); }} placeholder="Tìm kịch bản  ( / )" aria-label="Tìm kịch bản" />
        <div className="sl-f" role="group" aria-label="Lọc theo trạng thái">{FL.map(([k, l]) => <button type="button" key={k} className={filt === k ? "on" : ""} aria-pressed={filt === k} onClick={() => setF(k)}>{l}</button>)}</div>
        <button type="button" className={"sc-it sc-bl" + (cur === BACKLOG ? " on" : "")} onClick={() => pick(BACKLOG)}>
          <span className="t1"><b>Backlog</b><kbd>B</kbd></span>
          <span className="t2">{BL.rows.find(r => r.thu === "1") ? "Tập trung: " + BL.rows.find(r => r.thu === "1").t : "Chọn bài để tập trung"}</span>
        </button>
        <div className="sl-list">
          {list === null ? <p className="mute pad">Đang tải…</p> : !shown.length ? <p className="mute pad">{list.length ? "Không có kịch bản khớp." : "Chưa có kịch bản. Bấm ＋ Mới."}</p> :
            shown.map(x => { const s = stats[x.f], f = flow[x.f], t = rank[x.f]; return <button type="button" key={x.f} className={"sc-it" + (x.f === cur ? " on" : "") + (t === "1" ? " focus" : "")} onClick={() => pick(x.f)}>
              <span className="t1">{/^\d+$/.test(t || "") ? <i className="rk" title="Thứ tự trong backlog">{t === "0" ? "!" : t}</i> : t === "✓" ? <i className="rk ok">✓</i> : null}<b>{x.t}</b></span>
              <span className="t2">{f ? <em className={"fl " + f.s}>{f.l}</em> : null}{s && s.fill ? <span className="need">{s.fill} chỗ cần điền</span> : null}</span>
              {s && s.all > 0 && <span className="bar" title={`Chuẩn bị ${s.done}/${s.all}`}><i style={{ width: (s.done / s.all * 100) + "%" }} /></span>}
            </button>; })}
        </div>
        <button type="button" className="lnk sl-foot" onClick={() => pick(KHUNG)}>Khung 5 bước (bản cũ)</button>
      </aside>

      <section className="sc-main">
        {cur === BACKLOG && edit == null ? <>
          <div className="sc-bar"><b className="bt">Backlog kịch bản</b><span className="sp" /><button type="button" className="ghost sm" onClick={() => setEdit(text)} title="Sửa bảng (E)">Sửa bảng</button></div>
          <div className="sc-paper bl-paper"><Backlog pid={pid} text={text} flow={flow} fills={Object.fromEntries(Object.entries(stats).map(([f, v]) => [f, v.fill]))} onSave={save} onOpen={pick} onRec={f => { pick(f); setRec(true); }} /></div>
        </> : !cur ? null : edit != null ? <div className="sc-edit">
          <div className="sc-bar"><b className="bt">Đang sửa</b><span className="mute sm-t">⌘S lưu · Esc huỷ</span><span className="sp" /><button type="button" className="ghost sm" onClick={() => setEdit(null)}>Huỷ</button><button type="button" className="pri sm" onClick={() => save(edit)}>Lưu</button></div>
          <textarea autoFocus value={edit} onChange={e => setEdit(e.target.value)} spellCheck={false} onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(edit); } if (e.key === "Escape") { e.preventDefault(); setEdit(null); } }} />
        </div> : <>
          <div className="sc-bar">
            {flow[cur] ? <nav className="sc-flow" aria-label="Tiến độ">{["Kịch bản", "Quay", "Dựng + duyệt", "Đăng"].map((t, i) => <span key={t} className={i < lv ? "done" : i === lv ? "now" : ""}>{i < lv ? "✓ " : ""}{t}</span>)}</nav> : <span className="mute sm-t">Tài liệu</span>}
            <span className="sp" />
            {flow[cur] && flow[cur].ep && <Go className="ghost lkb sm" to={pageUrl("remotion", pid)}>Bản dựng</Go>}
            <button type="button" className="ghost sm" onClick={() => setEdit(text)} title="Sửa (E)">Sửa</button>
            <button type="button" className="pri sm" onClick={() => setRec(true)} title="Chữ to, nền tối. ↑ ↓ nhảy đoạn, Esc thoát (R)">▶ Chế độ quay</button>
          </div>
          <article className="sc-paper">
            {flow[cur]?.s === "todo" && <p className="sc-hint">Quay xong: đưa video vào phiên chat rồi nhắn Claude “dựng kịch bản này”.</p>}
            <h1 className="sc-title">{doc.title}</h1>
            {(() => { const cut = doc.blocks.findIndex(b => b.t === "h2" || b.t === "hr"), pre = cut < 0 ? [] : doc.blocks.slice(0, cut), rest = cut < 0 ? doc.blocks : doc.blocks.slice(doc.blocks[cut].t === "hr" ? cut + 1 : cut);
              const top = pre.slice(0, 3), more = pre.slice(3), box = cur.startsWith(DIR) ? toggle : null;
              return <>{pre.length > 0 && <div className="sc-meta"><Doc blocks={top} onBox={box} />
                {more.length > 0 && <details><summary>Thêm thông tin bài · tiêu đề gợi ý, cách đọc, ghi chú</summary><Doc blocks={more} onBox={box} /></details>}</div>}
                <Doc blocks={rest} onBox={box} onCmt={onCmt} /></>; })()}
          </article>
        </>}
      </section>

      {isDoc && <aside className="sc-right" aria-label="Việc cần làm của kịch bản">
        <section><h4>Mục lục</h4>
          <nav className="toc">{secs.map(h => <button type="button" key={h.n} className={act === h.n ? "on" : ""} onClick={() => jump(h.n)}>{h.s.replace(/\s*\(.*\)$/, "")}</button>)}</nav></section>
        {opens.length > 0 && <section><h4>Bản mở <small>{opens.length} bản · quay hết rồi chọn 1</small></h4>
          <div className="opens">{opens.map(o => { const done = boxes.find(x => x.s.startsWith("Quay " + o.s.split(/\s/)[0])); return <button type="button" key={o.n} onClick={() => jump(o.n)} className={done && done.box ? "ok" : ""}>
            <b>{o.s.split(" · ")[0]}</b><span>{o.s.split(" · ").slice(1).join(" · ").replace(/\s*\(.*?\)/g, "")}</span>{done && done.box ? <i>✓</i> : null}</button>; })}</div></section>}
        <section><h4>Cần điền {fills.length ? <small className="need">{fills.length} chỗ</small> : <small className="ok">đủ rồi</small>}</h4>
          {fills.length > 0 && <ul className="fills">{fills.map((x, i) => <li key={i}><button type="button" onClick={() => jump(x.n)} title="Nhảy tới chỗ này">{x.s.split(/(\[[^\]]+\])/).map((p, j) => p.startsWith("[") ? <mark key={j}>{p}</mark> : p)}</button></li>)}</ul>}
          {fills.length > 0 && <button type="button" className="ghost xs" onClick={() => sendChat(`Kịch bản ${cur} còn ${fills.length} chỗ [..] cần điền. Hỏi mình từng chỗ một cách ngắn gọn rồi điền vào file.`)}>Nhờ Claude hỏi từng chỗ</button>}</section>
        {boxes.length > 0 && <section><h4>Chuẩn bị <small>{boxes.filter(x => x.box).length}/{boxes.length}</small></h4>
          <ul className="boxes">{boxes.map(x => <li key={x.n} className={x.box ? "done" : ""}><label><input type="checkbox" checked={x.box} onChange={() => toggle(x.n)} /><span>{x.s}</span></label></li>)}</ul></section>}
        {row ? <section><h4>Trong backlog <small>{row.thu === "1" ? "đang tập trung" : /^\d+$/.test(row.thu) ? "thứ " + row.thu : row.thu === "✓" ? "đã xong" : "ngoài hàng chờ"}</small></h4>
          <div className="scs">{SC.map(([k, l]) => <div key={k}><span>{l}</span><Dots v={row[k]} label={l} on={v => saveBl(BL.rows.map(x => x === row ? { ...x, [k]: v } : x))} /></div>)}<div><span>Tổng</span><b>{blSum(row)}</b></div></div>
          {row.thu !== "1" && <button type="button" className="ghost xs" onClick={() => saveBl(pinRows(BL.rows, row))}>Tập trung bài này</button>}</section>
          : cur.startsWith(DIR) && <section><h4>Trong backlog</h4><p className="mute sm-t">Chưa có trong backlog.</p>
            <button type="button" className="ghost xs" onClick={() => saveBl([...BL.rows, { thu: String(Math.max(0, ...BL.rows.filter(r => /^\d+$/.test(r.thu)).map(r => +r.thu)) + 1), t: doc.title, loai: "Kịch bản quay", tt: "Chưa quay", khach: 3, brand: 3, edu: 3, loi: "", thieu: "", vi: "", f: cur }])}>＋ Thêm vào backlog</button></section>}
      </aside>}
    </div>

    {rec && <div className="sc-rec2">
    <RecSide pid={pid} file={cur} title={doc.title} cumNow={where} blocks={doc.blocks} boxes={boxes} onBox={toggle} onJump={recJump} />
    <div className="sc-rec" ref={recRef}>
      <div className="sc-rec-top"><span>↑ ↓ nhảy đoạn · Esc thoát</span><span className="sp" />
        <button type="button" className="chat" onClick={openChat} title="Nhắn Claude thêm key, sửa lời. Kịch bản bên trái tự cập nhật.">💬 Nhờ Claude sửa</button>
        <button type="button" onClick={() => setRec(false)}>× Thoát</button></div>
      <h1 className="sc-title">{doc.title}</h1>
      <Doc blocks={doc.blocks} big onCmt={onCmt} />
      <div style={{ height: "60vh" }} />
    </div></div>}
    {pop && <div ref={popRef} className={"sc-pop" + (pop.up ? " up" : "") + (pop.off ? " off" : "")} style={{ left: pop.x, top: pop.y }} role="dialog" aria-label="Góp ý cho đoạn đã tô">
      <div className="ph"><span className="pq" title={pop.q}>«{pop.q}»</span><button type="button" className="px" onClick={closePop} title="Huỷ (Esc)">esc</button></div>
      <textarea autoFocus rows={2} value={cmt} placeholder="Góp ý cho đoạn này…" onChange={e => setCmt(e.target.value)}
        onKeyDown={e => { e.stopPropagation();
          if (e.key === "Escape") { e.preventDefault(); closePop(); return; }
          if (e.altKey && /^Digit[1-4]$/.test(e.code)) { e.preventDefault(); setCmt(QUICK[+e.code.slice(5) - 1]); return; }
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); addCmt(e.metaKey || e.ctrlKey); } }} />
      <div className="pk">{QUICK.map((t, k) => <button type="button" key={t} onClick={() => setCmt(c => c.trim() ? c : t)}><kbd>⌥{k + 1}</kbd>{t}</button>)}</div>
      <div className="pa">
        <button type="button" disabled={!cmt.trim()} onClick={() => addCmt(false)}>Lưu <kbd>↵</kbd></button>
        <button type="button" className="pri" disabled={!cmt.trim()} onClick={() => addCmt(true)}>Lưu + nhờ Claude sửa <kbd>⌘↵</kbd></button></div>
    </div>}
  </div>;
}
