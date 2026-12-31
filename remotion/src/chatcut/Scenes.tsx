// Cảnh giải nghĩa TOÀN MÀN HÌNH cho kiểu "Reel 1 phút" (mặt chỉ ở câu mở, còn lại giải nghĩa hết, không chia đôi).
// Mỗi cảnh chạy tới khi cảnh sau bắt đầu. Vẽ trong vùng an toàn x 104–976, y 280–1330 (khung 1080×1920), phụ đề nằm dưới.
// Dữ liệu do `tools/chatcut.py scene` ghi; các giây trong cảnh đã được đổi sang giây của bản dựng trước khi vào đây.
import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { ArrowDown, Bot, Brain, Briefcase, Calendar, ChartColumn, Check, CircleAlert, Clock, Coins, FileText, Handshake, Heart, House, Lightbulb, ListChecks, Mail, MapPin, MessageCircle, Newspaper, Pause, PenLine, Phone, Repeat, Search, Settings, Shield, ShoppingBag, Star, Store, Target, User, Users, Wallet, X, Zap } from "lucide-react";
import { Ket, Moi } from "./Ket";

export type Pic = { file: string; w: number; h: number; marks?: number[][] };
export type Scene = { img?: Pic; logo?: string; mark?: number; id: string; clip: string; s: number; k: string; title?: string; n?: number; unit?: string; label?: string; sub?: string; src?: string; icon?: string; name?: string; text?: string;
  lines?: { s: number; t: string; k?: string; x?: number }[]; left?: Col; right?: Col; items?: { s: number; t: string; icon?: string; logos?: string[]; ok?: boolean }[] };
type Col = { t: string; icon?: string; logos?: string[]; items: { s: number; t: string }[] };
const NAVY = "#14112B", LIME = "#D4FF4F", PURPLE = "#4327D9", PINK = "#FE86A9";
const cl = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const out = Easing.bezier(0.33, 1, 0.68, 1), io = Easing.inOut(Easing.cubic);
const ramp = (t: number, a: number, d = 0.35) => interpolate(t, [a, a + d], [0, 1], { ...cl, easing: io });
const inn = (t: number, a: number, dy = 36): React.CSSProperties => { const p = interpolate(t, [a, a + 0.5], [0, 1], { ...cl, easing: out }); return { opacity: p, transform: `translateY(${(1 - p) * dy}px)` }; };
const pop = (t: number, a: number): React.CSSProperties => ({ opacity: ramp(t, a, 0.18), transform: `scale(${interpolate(t, [a, a + 0.2, a + 0.38], [0.9, 1.03, 1], cl)})` });
const F: React.CSSProperties = { fontFamily: "Lexend", fontWeight: 900, letterSpacing: "-0.04em", color: NAVY, lineHeight: 1.14 };
const BOX: React.CSSProperties = { background: "#fff", border: `6px solid ${NAVY}`, borderRadius: 30, boxShadow: `0 12px 0 ${NAVY}`, boxSizing: "border-box" };
const ICON: Record<string, typeof Bot> = { bot: Bot, nguoi: User, doi: Users, bat_tay: Handshake, tim: Heart, viet: PenLine, so_lieu: ChartColumn, tai_lieu: FileText, bao: Newspaper, tien: Coins, vi: Wallet, lap: Repeat, danh_sach: ListChecks, y_tuong: Lightbulb, nao: Brain, viec: Briefcase, lich: Calendar, gio: Clock, thu: Mail, dien_thoai: Phone, chat: MessageCircle, tiem: Store, hang: ShoppingBag, nha: House, dia_diem: MapPin, tim_kiem: Search, cai_dat: Settings, khien: Shield, sao: Star, muc_tieu: Target, dung: Pause, nhanh: Zap, canh_bao: CircleAlert };
const Ic: React.FC<{ k?: string; size: number; color?: string }> = ({ k, size, color = NAVY }) => { const C = ICON[k || ""]; return C ? <C size={size} color={color} strokeWidth={2.4} /> : null; };
const Tile: React.FC<{ k?: string; size?: number; bg?: string; color?: string }> = ({ k, size = 130, bg = LIME, color }) => <div style={{ width: size, height: size, borderRadius: size * 0.27, background: bg, border: `6px solid ${NAVY}`, display: "grid", placeItems: "center", flex: "none", boxSizing: "border-box" }}><Ic k={k} size={size * 0.52} color={color} /></div>;
const fit = (s: string, max: number, w = 872) => Math.min(max, Math.floor((w * 2.6) / Math.max(8, s.length) / 0.56));
const Head: React.FC<{ t: number; a: number; s?: string }> = ({ t, a, s }) => s ? <div style={{ ...F, fontSize: fit(s, 78), textAlign: "center", ...inn(t, a), textWrap: "balance" }}>{s}</div> : null;

// ảnh thật: logo, tít báo / đoạn báo có bút tô chạy qua đúng cụm chữ
const Logo: React.FC<{ f?: string; h: number; max?: number }> = ({ f, h, max = 480 }) => f ? <Img src={staticFile(f)} style={{ height: h, maxWidth: max, objectFit: "contain", display: "block" }} /> : null;
const Logos: React.FC<{ l?: string[]; h: number }> = ({ l, h }) => l ? <div style={{ display: "flex", gap: h * 0.4, alignItems: "center" }}>{l.map((f) => <Logo key={f} f={f} h={h} />)}</div> : null;
const Shot: React.FC<{ p: Pic; w: number; t: number; at: number }> = ({ p, w, t, at }) => { const n = p.marks?.length ?? 0; return (
  <div style={{ position: "relative", width: w, height: (w * p.h) / p.w }}><Img src={staticFile(p.file)} style={{ width: "100%", height: "100%", display: "block" }} />
    {(p.marks ?? []).map((m, i) => <div key={i} style={{ position: "absolute", left: `${m[0] * 100 - 0.6}%`, top: `${m[1] * 100}%`, width: `${m[2] * 100 + 1.2}%`, height: `${m[3] * 100}%`, background: LIME, mixBlendMode: "multiply", borderRadius: 6, transform: `scaleX(${interpolate(t, [at + (i * 0.8) / n, at + ((i + 1) * 0.8) / n], [0, 1], cl)})`, transformOrigin: "left" }} />)}</div>); };

const One: React.FC<{ c: Scene; t: number }> = ({ c, t }) => {
  const a = c.s;
  if (c.k === "nguon" && c.img) return <>
    <div style={{ ...BOX, width: 872, overflow: "hidden", ...inn(t, a, 70) }}>
      <div style={{ height: 130, display: "grid", placeItems: "center", borderBottom: `6px solid ${NAVY}` }}>{c.logo ? <Logo f={c.logo} h={62} /> : <div style={{ ...F, fontSize: 60 }}>{c.name}</div>}</div>
      <div style={{ padding: "22px 10px 26px" }}><Shot p={c.img} w={840} t={t} at={c.mark ?? a + 0.9} /></div></div>
    {c.title && <div style={{ ...F, fontSize: fit(c.title, 64), textAlign: "center", textWrap: "balance", ...inn(t, a + 0.5) }}>{c.title}</div>}</>;
  if (c.k === "nguon") return <>
    <div style={{ ...BOX, width: 872, padding: "46px 50px", ...inn(t, a, 70) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 26, paddingBottom: 30, borderBottom: `6px solid ${NAVY}` }}><Tile k="bao" size={104} /><div style={{ ...F, fontSize: 74 }}>{c.name}</div></div>
      <div style={{ ...F, fontSize: fit(c.title || "", 84, 772), marginTop: 36, ...inn(t, a + 0.35) }}>{c.title}</div>
      {[0.94, 0.8, 0.6].map((w, i) => <div key={i} style={{ height: 22, borderRadius: 11, marginTop: i ? 22 : 44, background: "#E6E2F5", width: `${w * 100 * ramp(t, a + 0.6 + i * 0.18, 0.5)}%` }} />)}
    </div></>;
  if (c.k === "so") {
    const p = interpolate(t, [a + 0.2, a + 1.2], [0, 1], { ...cl, easing: out }), n = c.n ?? 0, pct = c.unit === "%", R = 250, sm = c.img ? 0.68 : 1, L = 2 * Math.PI * R;
    const at = c.lines?.[0]?.s ?? a;
    return <>
      {c.logo && <div style={inn(t, a)}><Logo f={c.logo} h={76} /></div>}
      <div style={{ width: 600 * sm, height: 600 * sm, flex: "none" }}><div style={{ position: "relative", width: 600, height: 600, zoom: sm, ...pop(t, a) }}>
        <svg width={600} height={600} style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}><circle cx={300} cy={300} r={R} fill="#fff" stroke={NAVY} strokeWidth={78} /><circle cx={300} cy={300} r={R} fill="none" stroke="#E6E2F5" strokeWidth={64} />
          <circle cx={300} cy={300} r={R} fill="none" stroke={PURPLE} strokeWidth={64} strokeDasharray={L} strokeDashoffset={L * (1 - p * (pct ? n / 100 : 1))} /></svg>
        <div style={{ ...F, position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 168 }}><span>{Math.round(n * p).toLocaleString("vi-VN")}<span style={{ fontSize: 100 }}>{c.unit}</span></span></div>
      </div></div>
      {c.label && <div style={{ ...F, fontSize: fit(c.label, 72), textAlign: "center", textWrap: "balance", ...inn(t, a + 0.4) }}>{c.label}</div>}
      {c.lines?.[0] && <div style={{ ...F, fontSize: 56, background: LIME, borderRadius: 20, padding: "10px 30px 18px", ...pop(t, at) }}>{c.lines[0].t}</div>}
      {c.img && <div style={{ ...BOX, padding: "14px 16px", overflow: "hidden", ...inn(t, a + 0.7) }}><Shot p={c.img} w={820} t={t} at={c.mark ?? a + 1.6} /></div>}
      {c.src && <div style={{ ...F, fontSize: 30, opacity: 0.6 * ramp(t, a + 0.6) }}>{c.src}</div>}</>;
  }
  if (c.k === "trich") return <>
    <div style={{ position: "relative", ...BOX, width: 872, padding: "60px 54px 66px", ...inn(t, a, 60) }}><div style={{ ...F, fontSize: fit(c.text || "", 86, 800), textWrap: "balance" }}>“{c.text}”</div>
      <div style={{ position: "absolute", left: 120, bottom: -42, width: 60, height: 60, background: "#fff", borderRight: `6px solid ${NAVY}`, borderBottom: `6px solid ${NAVY}`, transform: "rotate(45deg)" }} /></div>
    <div style={{ display: "flex", alignItems: "center", gap: 26, alignSelf: "flex-start", marginTop: 34, ...inn(t, a + 0.3) }}>{c.img ? <Img src={staticFile(c.img.file)} style={{ width: 320, height: 320, objectFit: "cover", borderRadius: 160, border: `6px solid ${NAVY}`, boxShadow: `0 10px 0 ${NAVY}`, background: "#E6E2F5", boxSizing: "border-box" }} /> : <Tile k={c.icon || "nguoi"} bg={PINK} />}<div style={{ ...F, fontSize: 54 }}>{c.name}{c.sub && <div style={{ fontSize: 38, opacity: 0.65, marginTop: 6 }}>{c.sub}</div>}{c.logo && <div style={{ marginTop: 22 }}><Logo f={c.logo} h={52} /></div>}</div></div></>;
  if (c.k === "chu") return <><Ico t={t} a={a} k={c.icon} /><Head t={t} a={a} s={c.title} />
    {(c.lines ?? []).map((l, i) => { const cut = l.x ? ramp(t, l.x, 0.4) : 0, big = l.k === "lime"; return (
      <div key={i} style={{ ...(big ? pop(t, l.s) : inn(t, l.s)), maxWidth: 872 }}><div style={{ ...F, position: "relative", display: "inline-block", fontSize: fit(l.t, big ? 96 : 84, 800), textAlign: "center", textWrap: "balance", padding: "20px 34px 28px", ...BOX, background: big ? LIME : "#fff", color: `rgba(20,17,43,${1 - cut * 0.55})` }}>{l.t}
        {cut > 0 && <div style={{ position: "absolute", left: 20, right: 20, top: "50%", height: 14, borderRadius: 7, background: "#FF4D4D", transform: `rotate(-2deg) scaleX(${cut})`, transformOrigin: "left" }} />}</div></div>); })}</>;
  if (c.k === "hai") return <><Head t={t} a={a} s={c.title} />
    {(c.items ?? []).map((x, i) => { const m = ramp(t, x.s + 0.35, 0.25); return (
      <div key={i} style={{ ...BOX, width: 872, padding: "44px 46px", display: "flex", alignItems: "center", gap: 36, ...inn(t, x.s, 60) }}><Tile k={x.icon} size={170} bg={x.ok === false ? PINK : LIME} /><div style={{ ...F, flex: 1, fontSize: fit(x.t, 80, 440) }}>{x.t}</div>
        {x.ok !== undefined && <div style={{ width: 116, height: 116, borderRadius: 58, background: x.ok ? "#2FBF71" : "#FF4D4D", display: "grid", placeItems: "center", flex: "none", opacity: m, transform: `scale(${0.6 + 0.4 * m})` }}>{x.ok ? <Check size={76} color="#fff" strokeWidth={4} /> : <X size={76} color="#fff" strokeWidth={4} />}</div>}</div>); })}</>;
  if (c.k === "cot") return <><Head t={t} a={a} s={c.title} />
    {[c.left, c.right].map((col, i) => col && (
      <div key={i} style={{ ...BOX, width: 872, padding: "34px 40px 40px", background: i ? "#FFF5DA" : "#fff", ...inn(t, Math.min(col.items[0]?.s ?? a, i ? 1e9 : a) - 0.15, 60) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}><Tile k={col.icon} size={96} bg={i ? PINK : LIME} /><div style={{ ...F, fontSize: 58, flex: 1 }}>{col.t}</div><Logos l={col.logos} h={64} /></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 24 }}>{col.items.map((x, j) => <div key={j} style={{ ...F, fontSize: 48, display: "flex", alignItems: "center", gap: 20, ...inn(t, x.s) }}><span style={{ width: 20, height: 20, borderRadius: 10, background: i ? PINK : PURPLE, flex: "none" }} />{x.t}</div>)}</div></div>))}</>;
  if (c.k === "buoc") { const it = c.items ?? [], now = it.reduce((k, x, i) => (t >= x.s - 0.05 ? i : k), -1); return <><Head t={t} a={a} s={c.title} />
    {it.map((x, i) => { const on = i === now ? ramp(t, x.s, 0.3) : 0; return <div key={i} style={{ ...BOX, width: 872, padding: "26px 34px 30px", display: "flex", alignItems: "center", gap: 28, background: on > 0.5 ? LIME : "#fff", ...inn(t, x.s), }}><div style={{ ...F, width: 84, height: 84, borderRadius: 24, background: NAVY, color: "#fff", display: "grid", placeItems: "center", fontSize: 50, flex: "none" }}>{i + 1}</div><div style={{ ...F, fontSize: fit(x.t, 60, 660) }}>{x.t}</div></div>; })}</>; }
  if (c.k === "luoi") { // n ô việc: hiện hết → gạch vài ô → chọn 1 ô
    const n = Math.min(12, c.n ?? 10), L = c.lines ?? [], g = L.find((l) => l.k === "gach"), ch = L.find((l) => l.k === "chon"), now = L.reduce((k, l, i) => (t >= l.s - 0.05 ? i : k), 0);
    return <><div style={{ position: "relative", width: 872, height: 150 }}>{L.map((l, i) => <div key={i} style={{ ...F, position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", textWrap: "balance", fontSize: fit(l.t, 72), opacity: i === now ? ramp(t, i ? l.s : a, 0.25) : 0 }}>{l.t}</div>)}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 22, width: 872 }}>{Array.from({ length: n }, (_, i) => { const x = g && i % 3 === 1 ? ramp(t, g.s + 0.3 + i * 0.07, 0.3) : 0, s = ch && i === (n > 6 ? 6 : 2) ? ramp(t, ch.s + 0.4, 0.3) : 0, dim = ch && !s ? ramp(t, ch.s + 0.4, 0.3) : 0; return (
        <div key={i} style={{ ...BOX, borderRadius: 22, boxShadow: `0 8px 0 ${NAVY}`, height: 112, padding: "0 26px", display: "flex", alignItems: "center", gap: 20, position: "relative", background: s > 0.5 ? LIME : "#fff", ...inn(t, a + 0.1 + i * 0.07), ...(t > a + 1.4 ? { opacity: 1 - 0.55 * Math.max(x, dim), transform: `scale(${1 + 0.05 * s})` } : {}) }}>
          <div style={{ ...F, fontSize: 38, color: s > 0.5 ? NAVY : PURPLE, width: 48 }}>{i + 1}</div>{s > 0.5 ? <Ic k="lap" size={56} /> : <div style={{ height: 18, borderRadius: 9, background: "#D9D4EE", width: `${52 + ((i * 37) % 34)}%` }} />}
          {x > 0 && <div style={{ position: "absolute", left: 16, right: 16, top: "46%", height: 10, borderRadius: 5, background: "#FF4D4D", transform: `scaleX(${x})`, transformOrigin: "left" }} />}</div>); })}</div></>; }
  if (c.k === "noi") return <><Head t={t} a={a} s={c.title} />
    {(c.items ?? []).map((x, i) => <React.Fragment key={i}>{i > 0 && <div style={{ ...inn(t, x.s - 0.2, -20) }}><ArrowDown size={96} color={NAVY} strokeWidth={3.4} /></div>}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22, ...pop(t, x.s) }}><Tile k={x.icon} size={230} bg={i === (c.items ?? []).length - 1 ? LIME : "#fff"} /><div style={{ ...F, fontSize: fit(x.t, 72) }}>{x.t}</div><Logos l={x.logos} h={84} /></div></React.Fragment>)}</>;
  // ảnh có sẵn trong máy (trang bài ảnh, trích văn bản gốc): khung trắng, có thể tô bút lime (img.marks) + 1 dòng dưới
  if (c.k === "anh" && c.img) { const w = Math.min(872, (c.img.w / c.img.h) * (c.title ? 880 : 1000)); return <>
    {c.name && <div style={{ ...F, fontSize: 46, background: LIME, borderRadius: 16, padding: "6px 22px 12px", ...inn(t, a) }}>{c.name}</div>}
    <div style={{ ...BOX, padding: 10, overflow: "hidden", ...inn(t, a, 70) }}><Shot p={c.img} w={w - 20} t={t} at={c.mark ?? a + 0.9} /></div>
    {c.title && <div style={{ ...F, fontSize: fit(c.title, 60), textAlign: "center", textWrap: "balance", ...inn(t, a + 0.4) }}>{c.title}</div>}</>; }
  return null;
};
const Ico: React.FC<{ t: number; a: number; k?: string }> = ({ t, a, k }) => k ? <div style={pop(t, a)}><Tile k={k} size={200} /></div> : null;

export const Scenes: React.FC<{ list: Scene[]; end: number; doc: boolean; moi?: Moi }> = ({ list, end, doc, moi }) => {
  const fr = useCurrentFrame(), t = fr / 30;
  return <>{list.map((c, i) => {
    const b = list[i + 1]?.s ?? end;
    if (t < c.s - 0.02 || t > b + 0.22) return null;
    if (c.k === "moi") return <Sequence key={c.id} from={Math.round(c.s * 30)} durationInFrames={Math.round((b - c.s) * 30) + 8}><Ket moi={moi} /></Sequence>;
    const o = i < list.length - 1 ? interpolate(t, [b - 0.05, b + 0.2], [1, 0], cl) : 1;
    return <AbsoluteFill key={c.id} style={{ opacity: o }}>
      <div style={{ position: "absolute", width: 1080, height: 1920, left: doc ? 0 : 420, top: doc ? 0 : -270, transform: doc ? `translateY(${-(1 - o) * 40}px)` : "scale(0.8)", transformOrigin: "50% 805px" }}>
        <div style={{ position: "absolute", left: 104, width: 872, top: 280, height: 1050, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 36 }}><One c={c} t={t} /></div></div></AbsoluteFill>;
  })}</>;
};
