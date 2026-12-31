// Hình đại diện dự án: logo thật (projects/<mã>/brand/logo.png), chưa có thì chữ cái đầu trên nền màu
import { useState } from "react";
import { useApp } from "../lib/app.jsx";

const HUE = id => [...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
export default function Av({ id, name }) {
  const { projects } = useApp(), [bad, setBad] = useState("");
  const src = id && ((projects || []).find(p => p.id === id) || {}).logo;
  if (src && bad !== src) return <span className="rr-av img" aria-hidden="true"><img src={src} alt="" onError={() => setBad(src)} /></span>;
  return <span className="rr-av" style={id ? { background: `hsl(${HUE(id)} 52% 34%)` } : undefined} aria-hidden="true">{(name || "G").trim()[0].toUpperCase()}</span>;
}
