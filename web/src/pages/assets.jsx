// Kho hình vẽ: sổ hình vẽ bằng code dùng lại theo dự án (projects/<pid>/assets.json), mỗi ô chạy thật bằng bộ vẽ của dự án.
// Chuyển từ tools/assets.html (22/11/2026).
// Bộ vẽ (lib.js, lib-xc.js…) khai báo const toàn cục (C, X…) và vẽ lên canvas #c, nên nạp lại lần 2 trong cùng trang sẽ lỗi.
// Vì vậy mỗi lần mở trang / đổi dự án, bộ vẽ chạy trong một iframe ẩn riêng (giống trang cũ tải lại cả trang), rồi chép hình sang ô xem.
import { useEffect, useRef, useState } from "react";
import { api, esc } from "../lib/api.js";
import { useApp, useTitle, useKeys } from "../lib/app.jsx";
import { ask, toast } from "../lib/toast.js";
import "./assets.css";

const BLANK = { id: "", name: "", group: "Khác", call: "", code: "// t = giây. Vẽ quanh tâm (0,0), ô 400×400.\n", bg: "#f4f4f0", note: "" };
const SANDBOX = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:LEX;src:url(/fonts/Lexend.ttf);font-weight:100 900}
@font-face{font-family:BVP;src:url(/fonts/BeVietnamPro-Black.ttf);font-weight:900}
@font-face{font-family:BVPX;src:url(/fonts/BeVietnamPro-ExtraBold.ttf);font-weight:800}</style><canvas id="c" width="1080" height="1920"></canvas>`;

export default function Assets() {
  const { pid } = useApp();
  useTitle("Kho hình vẽ");
  useKeys("Kho hình vẽ", [["Esc", "Đóng bảng chi tiết"]]);
  const [S, setS] = useState(null);
  const [fail, setFail] = useState("");
  const [cur, setCur] = useState(null);          // asset đang mở ở bảng bên phải (null = đóng)
  const [f, setF] = useState(BLANK);             // các ô nhập của bảng
  const [msg, setMsg] = useState(["", ""]);      // [chữ, lớp]
  const frame = useRef(null), env = useRef({ win: null, FN: {}, ERR: {}, ready: false });
  const cvs = useRef({}), errs = useRef({}), dcv = useRef(null), live = useRef({});
  live.current = { S, cur, f, setMsg };

  const compile = (id, code) => { const E = env.current; if (!E.win) return;
    try { E.FN[id] = new E.win.Function("t", code); delete E.ERR[id]; } catch (e) { delete E.FN[id]; E.ERR[id] = "Lỗi cú pháp: " + e.message; } };
  const load = async () => {
    const d = await api(`/api/assets?p=${encodeURIComponent(pid)}`);
    if (d.error || !d.items) throw new Error(d.error || "Không đọc được sổ hình vẽ");
    d.items.forEach(i => compile(i.id, i.code)); setS(d); return d;
  };

  // Mở trang / đổi dự án: iframe mới → nạp sổ → nạp bộ vẽ theo thứ tự → chờ font → chạy vòng vẽ
  useEffect(() => {
    let dead = false, raf = 0; const E = env.current = { win: null, FN: {}, ERR: {}, ready: false };
    setS(null); setFail(""); setCur(null);
    const ifr = document.createElement("iframe"); ifr.className = "rr-sandbox"; ifr.setAttribute("aria-hidden", "true"); ifr.tabIndex = -1; ifr.srcdoc = SANDBOX;
    frame.current.appendChild(ifr);
    const T0 = performance.now();
    // vẽ 1 asset vào canvas của bộ vẽ (X) rồi chép sang ô xem
    const paint = (id, bg, cv, t) => {
      const X = E.X, g = cv.getContext("2d");
      X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.clearRect(0, 0, 400, 400); X.fillStyle = bg || "#f4f4f0"; X.fillRect(0, 0, 400, 400);
      X.save(); X.beginPath(); X.rect(0, 0, 400, 400); X.clip(); X.translate(200, 200);
      try { if (E.FN[id]) E.FN[id](t); if (E.FN[id] && E.ERR[id] && E.ERR[id].startsWith("Lỗi chạy")) delete E.ERR[id]; } catch (e) { E.ERR[id] = "Lỗi chạy: " + e.message; }
      X.restore(); X.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingQuality = "high"; g.drawImage(X.canvas, 0, 0, 400, 400, 0, 0, cv.width, cv.height);
    };
    const loop = () => {
      const { S, cur, f, setMsg } = live.current;
      if (E.ready && S) { const t = (performance.now() - T0) / 1000;
        for (const it of S.items) { const cv = cvs.current[it.id]; if (!cv) continue; const r = cv.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue; paint(it.id, it.bg, cv, t);
          const e = errs.current[it.id]; if (e) e.textContent = E.ERR[it.id] || ""; }
        if (cur && dcv.current) { paint("__edit", f.bg, dcv.current, t);
          setMsg(m => E.ERR.__edit ? (m[0] === E.ERR.__edit && m[1] === "bad" ? m : [E.ERR.__edit, "bad"]) : m[1] === "bad" ? ["", ""] : m); } }
      raf = requestAnimationFrame(loop);
    };
    (async () => {
      try {
        await new Promise(ok => { if (ifr.contentDocument && ifr.contentDocument.readyState === "complete" && ifr.contentDocument.getElementById("c")) ok(); else ifr.onload = ok; });
        if (dead) return;
        const win = ifr.contentWindow, doc = ifr.contentDocument; E.win = win;
        const d = await load(); if (dead) return;
        for (const l of d.libs) {   // lấy bản mới nhất của bộ vẽ (không cache) rồi chạy trong iframe
          const r = await fetch("/" + l, { cache: "no-store" }).catch(() => null);
          if (!r || !r.ok) throw new Error("Không nạp được " + l);
          const s = doc.createElement("script"); s.textContent = await r.text() + "\n//# sourceURL=/" + l; doc.body.appendChild(s);
          if (dead) return;
        }
        if (doc.fonts) await Promise.all(["900 40px LEX", "900 40px BVP", "800 40px BVPX"].map(x => doc.fonts.load(x).catch(() => 0)));
        if (dead) return;
        E.X = win.Function("return typeof X !== 'undefined' ? X : null")() || doc.getElementById("c").getContext("2d");
        d.items.forEach(i => compile(i.id, i.code)); compile("__edit", live.current.f.code);   // biên dịch lại trong iframe sau khi bộ vẽ đã có
        E.ready = true; loop();
      } catch (e) { if (!dead) setFail(e.message || String(e)); }
    })();
    return () => { dead = true; cancelAnimationFrame(raf); ifr.remove(); };
  }, [pid]);

  const open = it => {
    const c = it || BLANK; setCur(it || { ...BLANK });
    setF({ name: c.name, group: c.group, bg: /^#[0-9a-f]{6}$/i.test(c.bg) ? c.bg : "#f4f4f0", call: c.call || "", code: c.code, note: c.note || "" });
    setMsg(["", ""]); compile("__edit", c.code);
  };
  const close = () => setCur(null);
  useEffect(() => {
    const k = e => { if (e.key === "Escape" && live.current.cur && !/TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName)) setCur(null); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, []);

  const save = async () => {
    const r = await api(`/api/asset_save?p=${encodeURIComponent(pid)}`, { id: cur.id, name: f.name, group: f.group, bg: f.bg, call: f.call, code: f.code, note: f.note });
    if (r.error) return setMsg([r.error, "bad"]);
    const d = await load().catch(() => null); open(d ? d.items.find(i => i.id === r.item.id) : null); setMsg(["✓ đã lưu vào assets.json", ""]);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(f.call); setMsg(["✓ đã chép", ""]); } catch { setMsg(["Không chép được, bạn bôi đen ô Mẫu gọi", ""]); } };
  const del = async () => {
    if (!await ask({ title: "Gỡ khỏi sổ?", html: `Gỡ “${esc(cur.name)}” khỏi sổ đăng ký? Hàm trong bộ vẽ vẫn còn; bản sổ cũ được giữ trong data/.trash.`, yes: "Gỡ", danger: true })) return;
    const r = await api(`/api/asset_del?p=${encodeURIComponent(pid)}`, { id: cur.id }); if (r.error) return toast(r.error, { err: true });
    close(); load().catch(() => {});
  };
  const set = k => e => { const v = e.target.value; setF(x => ({ ...x, [k]: v })); if (k === "code") compile("__edit", v); };

  let list;
  if (fail) list = <div className="empty">{fail}</div>;
  else if (!S) list = <div className="empty">Đang tải…</div>;
  else if (!S.items.length) list = <div className="empty">Dự án chưa đăng ký asset nào. Bấm “＋ Đăng ký asset”, hoặc nhờ Claude gom các hình hay dùng trong bộ vẽ vào đây.</div>;
  else list = S.groups.map(g => { const its = S.items.filter(i => i.group === g); if (!its.length) return null;
    return <div key={g}><h2>{g} · {its.length}</h2><div className="grid">{its.map(i =>
      <button key={i.id} className={"tile" + (cur && cur.id === i.id ? " on" : "")} aria-label={"Mở asset " + i.name} onClick={() => open(i)}>
        <canvas ref={el => { if (el) cvs.current[i.id] = el; else delete cvs.current[i.id]; }} width="400" height="400" />
        <span className="tx"><b>{i.name}</b><code>{i.call || ""}</code><span className="err" ref={el => { if (el) errs.current[i.id] = el; else delete errs.current[i.id]; }} /></span>
      </button>)}</div></div>; });

  return (
    <div className={"pg-assets" + (cur ? " side" : "")} ref={frame}>
      <header><h1>🧩 Kho hình vẽ</h1><span className="meta">{S ? `${S.items.length} asset · bộ vẽ: ${S.libs.filter(l => l !== "lib.js").join(", ") || "lib.js"}` : ""}</span><span style={{ flex: 1 }} />
        <button className="btn" onClick={() => open(null)}>＋ Thêm hình vẽ</button></header>
      <main>
        <p className="lead">Hình vẽ bằng code dùng chung cho mọi bài của dự án: nhân vật, bàn tay, thẻ, nhãn. Mỗi ô đang chạy thật bằng bộ vẽ của dự án. Máy dựng được dặn gọi đúng các hàm đã đăng ký ở đây thay vì tự vẽ lại mỗi bài một kiểu.</p>
        <div id="list">{list}</div>
      </main>
      <aside id="pane" aria-label="Chi tiết asset">
        <div className="hrow"><h3>{cur && cur.id ? cur.name : "Đăng ký asset mới"}</h3><button className="btn ghost sm" aria-label="Đóng" onClick={close}>✕</button></div>
        <canvas ref={dcv} width="800" height="800" />
        <div className="two"><label>Tên<input value={f.name} onChange={set("name")} /></label>
          <label>Nhóm<select value={f.group} onChange={set("group")}>{(S ? S.groups : []).map(g => <option key={g}>{g}</option>)}</select></label>
          <label>Nền<input type="color" value={f.bg} onChange={set("bg")} /></label></div>
        <label>Mẫu gọi (một dòng · đưa vào prompt dựng)<input value={f.call} onChange={set("call")} placeholder={'tay("wave", x, y, 160, 1, {t})'} /></label>
        <label>Code xem thử (biến t = giây · vẽ quanh tâm 0,0 trong ô 400×400)<textarea spellCheck="false" value={f.code} onChange={set("code")} /></label>
        <label>Ghi chú dùng khi nào<input value={f.note} onChange={set("note")} /></label>
        <div id="msg" className={msg[1]}>{msg[0]}</div>
        <div className="hrow"><button className="btn" onClick={save}>Lưu</button><button className="btn ghost" onClick={copy}>Chép lệnh gọi</button><span style={{ flex: 1 }} />
          <button className="btn danger" hidden={!(cur && cur.id)} onClick={del}>Gỡ khỏi sổ</button></div>
      </aside>
    </div>
  );
}
