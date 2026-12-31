// AI đã kết nối (21/12/2026, tools/aiconnect.py). Cả app nằm trong AiProvider: chưa nối AI nào thì Layout chỉ vẽ trang khoá.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, usePoll } from "./api.js";
import { toast } from "./toast.js";

const Ctx = createContext(null);
export const useAi = () => useContext(Ctx);

export function AiProvider({ children }) {
  const [ai, setAi] = useState(null), [lost, setLost] = useState(false);
  const seq = useRef(0), was = useRef(null);
  const put = useCallback((r, n) => {
    if (n < seq.current) return;   // trả lời cũ về muộn, đã có thao tác mới hơn
    if (!r.list) return setLost(true);   // máy chủ đang khởi động lại: giữ nguyên trạng thái đang có
    seq.current = n; setLost(false); setAi(r);
  }, []);
  const load = useCallback(async fresh => { const n = ++seq.current; put(await api("/api/ai" + (fresh ? "?fresh=1" : "")), n); }, [put]);
  const act = useCallback(async (a, body) => { const n = ++seq.current, r = await api("/api/ai_" + a, body); if (r.list) put(r, n); return r; }, [put]);
  const busy = !!ai && ai.list.some(x => x.step);
  usePoll(() => load(), busy ? 1200 : ai ? 30000 : 1500);
  // Đăng nhập xong ở tab khác thì báo, vì lúc đó anh đang không nhìn trang này
  useEffect(() => { if (!ai) return; const on = ai.list.filter(x => x.on).map(x => x.id);
    if (was.current) for (const x of ai.list) if (x.on && !was.current.includes(x.id)) toast(`Đã kết nối ${x.name}`);
    was.current = on; }, [ai]);
  return <Ctx.Provider value={{ ai, lost, load, act }}>{children}</Ctx.Provider>;
}
