// Ô chọn dự án của khung chat: logo thật của từng dự án, xếp cùng thứ tự với thanh bên
import { useApp } from "../lib/app.jsx";
import Av from "./Av.jsx";
import Icon from "./icons.jsx";
import Pick from "./Pick.jsx";

export default function ProjectSelect({ value, onChange }) {
  const { projects } = useApp();
  return <Pick label="Dự án" value={value} onChange={onChange} groups={[
    { items: (projects || []).map(p => ({ v: p.id, name: p.name, icon: <Av id={p.id} name={p.name} /> })) },
    { items: [{ v: "", name: "Không gắn dự án", icon: <span className="pick-no"><Icon k="folder" /></span> }] },
  ]} />;
}
