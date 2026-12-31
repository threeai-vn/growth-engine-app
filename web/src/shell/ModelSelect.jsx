// Ô chọn AI + model của khung chat. AI chưa kết nối thì mờ đi. Danh sách model lấy từ máy chủ (tools/chatai.py).
import { useAi } from "../lib/ai.jsx";
import { LOGO } from "./AiCards.jsx";
import Pick from "./Pick.jsx";

export const aiOf = m => /^gpt/.test(m || "") ? "gpt" : /^gemini/.test(m || "") ? "gemini" : "claude";
export const NAME = { claude: "Claude", gpt: "GPT", gemini: "Gemini" };

export default function ModelSelect({ value, onChange }) {
  const { ai } = useAi(), L = ai.list, cur = L.find(x => x.id === aiOf(value));
  const first = L.find(x => x.on), v = cur && cur.on ? (cur.models.find(m => m[0] === value) || cur.models.find(m => value && m[0].includes(`-${value}-`)) || cur.models[0])[0] : first ? first.models[0][0] : value;   // AI đã chọn đang ngắt: hiện AI sẽ thật sự chạy
  const logo = x => <img className="pick-ai" src={LOGO[x.id]} alt="" />;
  // AI chưa kết nối chỉ hiện 1 dòng mờ, không liệt kê model chưa dùng được
  return <Pick label="AI trả lời" title={L.length > 1 ? "AI trả lời. Đổi giữa phiên được, AI mới tự đọc phần trước" : "Model trả lời. Đổi giữa phiên được"} value={v} onChange={onChange} groups={L.map(x => ({ label: x.name,
    items: x.on ? x.models.map(([k, l, note]) => ({ v: k, name: l === "Mặc định" ? x.name : l, note: note || (l === "Mặc định" ? l : ""), icon: logo(x) })) : [{ v: x.models[0][0], name: x.name, note: "Chưa kết nối", icon: logo(x), off: true }] }))} />;
}
