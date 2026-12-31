// 3 thẻ kết nối AI, dùng ở trang khoá và Trang chủ
import { useEffect, useState } from "react";
import { useAi } from "../lib/ai.jsx";
import claude from "../assets/ai/claude.svg";
import gpt from "../assets/ai/gpt.svg";
import gemini from "../assets/ai/gemini.svg";
import "./ai.css";

export const LOGO = { claude, gpt, gemini };
const VIA = { claude: "Đăng nhập bằng tài khoản Claude", gpt: "Đăng nhập bằng tài khoản ChatGPT", gemini: "Dùng khoá API của Google AI Studio" };

function Off({ x, last, act }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return <button type="button" className={"ai-b g" + (sure ? " bad" : "")} onClick={() => sure ? act("off", { id: x.id }) : setSure(true)}>{!sure ? "Ngắt" : last ? "Bấm lần nữa, app sẽ khoá" : "Bấm lần nữa để ngắt"}</button>;
}

function Card({ x, last }) {
  const { act } = useAi();
  const [wait, setWait] = useState(false), [err, setErr] = useState(""), [form, setForm] = useState(false), [val, setVal] = useState("");
  const go = async (a, body) => { setErr(""); setWait(true); const r = await act(a, { id: x.id, ...body }); setWait(false); if (r.error) setErr(r.error); return !r.error; };
  const inst = x.step === "install" || x.step === "check", say = err || x.err;
  return <section className={"ai-c" + (x.on ? " on" : "")} aria-label={x.name} data-ai={x.id}>
    <header><img src={LOGO[x.id]} alt="" /><div><h2>{x.name}</h2><small>{x.by}</small></div>{x.on && <span className="ai-st">Đã kết nối</span>}</header>
    {x.on ? <p>{[x.account, x.plan].filter(Boolean).join(" · ") || "Tài khoản trên máy này"}</p>
      : inst ? <p role="status">{x.step === "check" ? "Đang kiểm tra tài khoản…" : `Đang cài ${x.id === "claude" ? "Claude Code" : "Codex"}, công cụ chính thức của ${x.by}. Xong thì trang đăng nhập tự mở.`}</p>
      : x.step ? <p role="status">Đăng nhập ở tab trình duyệt vừa mở.{x.url && <> Không thấy tab thì <a href={x.url} target="_blank" rel="noreferrer">mở trang đăng nhập</a>.</>}</p>
      : x.login ? <p>Máy này đã đăng nhập sẵn {x.account && <span className="nw">{x.account}</span>}</p>
      : x.old ? <p>{x.how === "key" ? "Khoá API cũ không còn dùng được, dán khoá mới." : "Lần đăng nhập trên máy đã hết hạn, đăng nhập lại là dùng được."}</p>
      : <p>{VIA[x.id]}{x.id === "gpt" && x.missing ? ". Lần đầu app tự cài thêm Codex (khoảng 380 MB)." : ""}</p>}
    {say && <p className="ai-err" role="alert">{say}</p>}
    {form && !x.on && <form onSubmit={async e => { e.preventDefault(); if (val.trim() && await go("key", { key: val })) { setVal(""); setForm(false); } }}>
      <input type="password" autoFocus autoComplete="off" aria-label="Khoá API Gemini" placeholder="Dán khoá API" value={val} onChange={e => setVal(e.target.value)} />
      <button className="ai-b" disabled={wait || !val.trim()}>{wait ? "Đang thử…" : "Lưu"}</button></form>}
    {x.step === "login" && x.id === "claude" && <form onSubmit={async e => { e.preventDefault(); if (val.trim() && await go("code", { code: val })) setVal(""); }}>
      <input autoComplete="off" aria-label="Mã đăng nhập Claude" placeholder="Dán mã, nếu trang Claude đưa" value={val} onChange={e => setVal(e.target.value)} />
      <button className="ai-b" disabled={wait || !val.trim()}>Gửi</button></form>}
    <footer>{x.on ? <Off x={x} last={last} act={act} />
      : x.step ? <button type="button" className="ai-b g" onClick={() => go("cancel")}>Huỷ</button>
      : x.login ? <button type="button" className="ai-b" disabled={wait} onClick={() => go("on")}>{wait ? "Đang nối…" : "Dùng tài khoản này"}</button>
      : x.how === "key" ? <>{!form && <button type="button" className="ai-b" onClick={() => setForm(true)}>Nhập khoá API</button>}<a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Lấy khoá ở Google</a></>
      : <button type="button" className="ai-b" disabled={wait} onClick={() => go("on")}>{wait ? "Đang mở…" : "Đăng nhập"}</button>}</footer>
  </section>;
}

export default function AiCards() {
  const { ai } = useAi(), n = ai.list.filter(x => x.on).length;
  return <div className="ai-g">{ai.list.map(x => <Card key={x.id} x={x} last={n === 1} />)}</div>;
}
