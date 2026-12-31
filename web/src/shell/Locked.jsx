// App khoá: chưa kết nối AI nào. Thanh bên chỉ còn Trang chủ + trạng thái từng AI. Địa chỉ trên URL giữ nguyên, nối xong là vào đúng trang đó.
import logoGE from "../assets/growth-engine.svg";
import { useEffect } from "react";
import { useAi } from "../lib/ai.jsx";
import { LOGO } from "./AiCards.jsx";
import { Cai } from "../pages/batdau.jsx";
import Icon from "./icons.jsx";

export default function Locked() {
  const { ai, lost } = useAi();
  const lock = !!ai;   // lúc mới mở app chưa biết trạng thái: để trống, không đổi tên tab
  useEffect(() => { if (!lock) return; document.title = "Kết nối AI · Growth Engine"; document.body.classList.remove("rr-mini", "rr-chat"); }, [lock]);
  if (!ai) return <div className="ai-load" role="status">{lost ? "Đang chờ máy chủ Growth Engine…" : ""}</div>;
  return <>
    <aside id="rr-side">
      <div className="rr-top"><span className="rr-av img" aria-hidden="true"><img src={logoGE} alt="" /></span><span className="rr-nm"><b className="rr-name">Growth Engine</b></span></div>
      <nav className="rr-flow" aria-label="Điều hướng"><a className="rr-i on" href="/app/home" aria-current="page" onClick={e => e.preventDefault()}><Icon k="home" /><span className="t">Trang chủ</span></a></nav>
      <div className="rr-sec"><div className="rr-h static">AI</div>
        {ai.list.map(x => <div key={x.id} className="rr-btn ai-row"><img src={LOGO[x.id]} alt="" /><span className="t">{x.name}</span><i>{x.step ? "đang nối" : "chưa nối"}</i></div>)}</div>
    </aside>
    <Cai khoa />
  </>;
}
