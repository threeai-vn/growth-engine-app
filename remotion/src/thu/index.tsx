// Phim giới thiệu Growth Engine 22 giây. Trang Bắt đầu cho máy người dùng TỰ DỰNG phim này để chạy thử Remotion (tools/caidat.py).
// Đứng riêng: mọi hình, chữ, nhạc nằm trong ./media, không đụng public/ (nặng, không đi theo bản phát hành). Nhạc: nhac.py, 15 khung = 1 nhịp.
import { ReactNode } from "react";
import { AbsoluteFill, Audio, Composition, Easing, Img, Sequence, continueRender, delayRender, interpolate, random, registerRoot, spring, useCurrentFrame, useVideoConfig } from "remotion";
import font from "./media/Lexend.woff2";
import nhac from "./media/nhac.m4a";
import threeai from "./media/threeai.svg";

// @ts-expect-error rspack có require.context, kiểu của Remotion không khai
const anh = require.context("./media", false, /\.webp$/);
const A = (n: string) => { const m = anh(`./${n}.webp`); return (m.default || m) as string; };
const cho = delayRender("font");
new FontFace("Lexend", `url(${font})`, { weight: "100 900" }).load().then(f => { document.fonts.add(f); continueRender(cho); });

const INK = "#14112B", VI = "#4327D9", LIME = "#D4FF4F", DEN = "#0E0F12", FONT = "Lexend, sans-serif";
const K = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const DOI: [string, string, string, string][] = [["thu", "Thu", "Growth Engineer", "#FFE2D4"], ["linh", "Linh", "Content Strategist", "#EDE2FF"], ["lan", "Lan", "Copywriter", "#DCE4FF"], ["khoa", "Khoa", "Voice Engineer", "#D6F3E3"],
  ["minh", "Minh", "Motion Engineer", "#FFF0C7"], ["mai", "Mai", "Thumbnail Designer", "#FFD9E8"], ["vy", "Vy", "Publishing Manager", "#E6F5C8"], ["huy", "Huy", "Data Analyst", "#D4F1FF"]];

const useNay = (tre = 0, damping = 13, stiffness = 150) => { const f = useCurrentFrame(), { fps } = useVideoConfig(); return spring({ frame: f - tre, fps, config: { damping, stiffness, mass: .7 } }); };
// Cảnh sau đè lên cảnh trước: trượt lên, trượt ngang, hoặc mở tròn từ 1 điểm
const Canh = ({ nen, children, dau, kieu = "len", tam = "50% 50%" }: { nen: string; children: ReactNode; dau?: boolean; kieu?: "len" | "ngang" | "tron"; tam?: string }) => {
  const f = useCurrentFrame(), k = dau ? 1 : interpolate(f, [0, 13], [0, 1], { ...K, easing: kieu === "tron" ? Easing.in(Easing.quad) : Easing.out(Easing.cubic) });
  const st = k >= 1 ? {} : kieu === "tron" ? { clipPath: `circle(${k * 105}% at ${tam})` } : { transform: kieu === "len" ? `translateY(${(1 - k) * 1080}px)` : `translateX(${(1 - k) * 1920}px)`, borderRadius: 70 };
  return <AbsoluteFill style={{ background: nen, overflow: "hidden", fontFamily: FONT, letterSpacing: "-.04em", ...st }}>{children}</AbsoluteFill>;
};
const Tua = ({ children, tre = 6, top = 84, mau = "#fff", co = 104 }: { children: ReactNode; tre?: number; top?: number; mau?: string; co?: number }) => {
  const s = useNay(tre);
  return <div style={{ position: "absolute", top, left: 0, right: 0, textAlign: "center", fontWeight: 900, fontSize: co, lineHeight: 1.12, color: mau, opacity: Math.min(1, s * 1.4), transform: `translateY(${(1 - s) * 50}px)` }}>{children}</div>;
};
const Mat = ({ id, nen, size, r = .24 }: { id: string; nen: string; size: number; r?: number }) =>
  <div style={{ width: size, height: size, borderRadius: size * r, background: nen, display: "flex", alignItems: "flex-end", justifyContent: "center", overflow: "hidden", flex: "none" }}><Img src={A("av-" + id)} style={{ width: size * .8, height: size * .8, objectFit: "contain", objectPosition: "bottom" }} /></div>;
const Logo = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="0 0 160 160" style={{ flex: "none" }}><rect width="160" height="160" rx="36" fill={VI} /><g transform="translate(24 24) scale(1.12)"><path fillRule="evenodd" transform="translate(0 0)" d="M0 0H46V10H14V36H32V28H22V18H46V46H0Z" fill="#fff"/><path fillRule="evenodd" transform="translate(54 0)" d="M0 0H46V10H14V18H40V28H14V36H46V46H0Z" fill="#fff"/><path fillRule="evenodd" transform="translate(0 54)" d="M0 46L23 0L46 46ZM23 23L30.5 37H15.5Z" fill="#D4FF4F"/><path fillRule="evenodd" transform="translate(54 54)" d="M0 0H46V10H30V36H46V46H0V36H16V10H0Z" fill="#D4FF4F"/></g></svg>;

const Chu = ({ children, tre = 0 }: { children: ReactNode; tre?: number }) => { const s = useNay(tre, 11, 210); return <span style={{ display: "inline-block", marginRight: ".24em", transform: `translateY(${(1 - s) * 90}px) rotate(${(1 - s) * 7}deg)`, opacity: Math.min(1, s * 1.7) }}>{children}</span>; };
const CAU = "Làm cho mình 1 tuần nội dung về giữ khách quen";
const Giao = () => {
  const f = useCurrentFrame(), n = Math.floor(interpolate(f, [9, 50], [0, CAU.length], K)), gui = interpolate(f, [55, 59, 63, 76], [1, .8, 1.25, 1.5], K), s = useNay(0), day = interpolate(f, [0, 60], [1, 1.07], K), hut = interpolate(f, [57, 68], [0, 1], { ...K, easing: Easing.in(Easing.cubic) });
  return <Canh nen={DEN} dau>
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(900px 520px at 50% 62%, ${VI}66, transparent)` }} />
    <AbsoluteFill style={{ transform: `scale(${day})` }}>
    <Tua top={250} tre={0} co={124}>{"Bạn giao 1 câu.".split(" ").map((t, i) => <Chu key={i} tre={i * 4}>{t}</Chu>)}</Tua>
    <div style={{ position: "absolute", left: 260, right: 260, top: 520, height: 210, borderRadius: 44, background: "#17191E", border: "3px solid #3E424D", display: "flex", alignItems: "center", gap: 34, padding: "0 40px 0 48px", transform: `scale(${.94 + s * .06})` }}>
      <div style={{ flex: 1, transformOrigin: "100% 50%", transform: `translateX(${hut * 420}px) scale(${1 - hut * .9})`, opacity: 1 - hut, color: "#ECEEF2", fontSize: 48, fontWeight: 600, letterSpacing: "-.025em", lineHeight: 1.25 }}>{CAU.slice(0, n)}<span style={{ display: "inline-block", width: 5, height: 54, marginLeft: 6, verticalAlign: -10, background: LIME, opacity: n < CAU.length || Math.floor(f / 8) % 2 ? 1 : 0 }} /></div>
      <div style={{ width: 122, height: 122, borderRadius: 36, background: f > 57 ? LIME : VI, transform: `scale(${gui})`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="58" height="58" viewBox="0 0 24 24" fill="none" stroke={f > 57 ? INK : "#fff"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20V4M5 11l7-7 7 7" /></svg></div>
    </div></AbsoluteFill>
  </Canh>;
};

const The = ({ i }: { i: number }) => {
  const f = useCurrentFrame(), [id, ten, nghe, nen] = DOI[i], s = useNay(9 + i * 3.75, 11, 170), lam = interpolate(f, [50 + i * 3, 56 + i * 3], [0, 1], K), nhun = Math.sin((f + i * 9) / 7) * 4 * Math.min(1, Math.max(0, (f - 50) / 15));
  return <div style={{ width: 404, height: 348, borderRadius: 40, background: "#fff", transform: `perspective(1400px) translateY(${(1 - s) * 240}px) rotateY(${(1 - s) * -75}deg) scale(${.7 + s * .3})`, opacity: Math.min(1, s * 1.6), boxShadow: `0 14px 0 ${INK}`, border: `5px solid ${INK}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", position: "relative" }}>
    <div style={{ transform: `translateY(${nhun}px)` }}><Mat id={id} nen={nen} size={176} /></div>
    <div style={{ marginTop: 18, fontSize: 46, fontWeight: 900, color: INK, lineHeight: 1.1 }}>{ten}</div>
    <div style={{ marginTop: 5, fontSize: 31, fontWeight: 700, color: VI, letterSpacing: "-.02em" }}>{nghe}</div>
    <div style={{ position: "absolute", right: -16, top: -18, width: 62, height: 62, borderRadius: 31, background: LIME, border: `5px solid ${INK}`, transform: `scale(${lam})`, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 13l5 5L20 6" /></svg></div>
  </div>;
};
const Doi = () => <Canh nen={VI} kieu="tron" tam="81.4% 58%"><Tua>Cả đội AI <span style={{ color: LIME }}>vào việc.</span></Tua>
  <div style={{ position: "absolute", left: 107, top: 258, width: 1706, display: "flex", flexWrap: "wrap", gap: "40px 30px" }}>{DOI.map((_, i) => <The key={i} i={i} />)}</div></Canh>;

// Cả đội làm việc: máy quay chạy ngang qua 7 bàn, mỗi bàn 30 khung (2 nhịp). Hòn bi lime = việc được chuyền từ người này sang người kia.
const o = (f: number, a: number, b: number, tu = 0, den = 1) => interpolate(f, [a, b], [tu, den], { ...K, easing: Easing.out(Easing.cubic) });
const nay = (t: number, d = 11, st = 210) => spring({ frame: t, fps: 30, config: { damping: d, stiffness: st, mass: .7 } });
const NGAY = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"], TO = [VI, "#FE86A9", "#FFC15C", "#1FAE68"];
const Viec: ((t: number) => ReactNode)[] = [
  t => <div style={{ display: "flex", alignItems: "flex-end", gap: 34, height: 430, width: "100%" }}>{[.3, .42, .34, .55, .5, 1].map((h, i) => <div key={i} style={{ flex: 1, height: `${h * 100 * nay(t - 1 - i * 1.5)}%`, borderRadius: 22, background: i === 5 ? LIME : "#DCD5F8", border: i === 5 ? `5px solid ${INK}` : 0 }} />)}</div>,
  t => <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 16, width: "100%" }}>{NGAY.map((n, i) => <div key={n} style={{ textAlign: "center", fontSize: 34, fontWeight: 800, color: INK }}>{n}{[0, 1].map(k => { const s = nay(t - 1 - i * 1.4 - k * 2); return <div key={k} style={{ marginTop: 16, height: 168, borderRadius: 22, background: TO[(i + k * 2) % 4], transform: `scale(${s}) rotate(${(1 - s) * 25}deg)` }} />; })}</div>)}</div>,
  t => { const C = ["Khách quen quay lại", "vì 3 việc nhỏ"], n = o(t, 0, 15, 0, 34); return <div style={{ width: "100%", fontSize: 88, fontWeight: 900, color: INK, lineHeight: 1.3 }}><div>{C[0].slice(0, n)}</div><div style={{ position: "relative", display: "inline-block", height: 120, padding: "0 18px", marginLeft: -18 }}><span style={{ position: "absolute", inset: "4px 0 0", borderRadius: 20, background: LIME, transform: `scaleX(${o(t, 14, 21)})`, transformOrigin: "0 50%" }} /><span style={{ position: "relative" }}>{C[1].slice(0, Math.max(0, n - 19))}</span></div>
    {[.92, .7, .8].map((w, i) => <div key={i} style={{ height: 24, borderRadius: 12, marginTop: 24, background: "#DCD5F8", width: `${w * 100 * o(t, 5 + i * 4, 14 + i * 4)}%` }} />)}</div>; },
  t => <div style={{ display: "flex", alignItems: "center", gap: 9, height: 420, width: "100%" }}>{[...Array(44)].map((_, i) => { const h = .12 + .88 * Math.abs(Math.sin(i * .55 + t * .32) * Math.cos(i * .21 - t * .17)), qua = i / 44 < o(t, 2, 34); return <div key={i} style={{ flex: 1, height: `${h * 100 * Math.min(1, nay(t - i * .12))}%`, borderRadius: 9, background: qua ? VI : "#DCD5F8" }} />; })}</div>,
  t => <div style={{ width: "100%", position: "relative" }}>{[[0, 34, 0, 1], [36, 30, 1, 3], [68, 32, 2, 2], [6, 44, 3, 4], [54, 40, 1, 5]].map(([x, w, m, d], i) => { const s = nay(t - d * 1.6), h = i > 2; return <div key={i} style={{ position: "absolute", left: x + "%", width: w - 1 + "%", top: h ? 230 : 0, height: h ? 104 : 206, borderRadius: 24, background: TO[m], transform: `translateX(${(1 - s) * 700}px)`, overflow: "hidden" }}>{!h && <Img src={A("bia" + i)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />}</div>; })}
    <div style={{ position: "absolute", left: 0, width: "93%", top: 360, height: 62, display: "flex", gap: 7, alignItems: "center" }}>{[...Array(56)].map((_, i) => <div key={i} style={{ flex: 1, height: 14 + 44 * random("w" + i), borderRadius: 4, background: "#BDB2EE" }} />)}</div>
    <div style={{ position: "absolute", left: `${o(t, 3, 36, 0, 92)}%`, top: -22, width: 10, height: 460, borderRadius: 5, background: INK }}><div style={{ position: "absolute", left: -17, top: -14, width: 44, height: 36, borderRadius: 12, background: LIME, border: `5px solid ${INK}` }} /></div><div style={{ height: 420 }} /></div>,
  t => { const s = nay(t - 1, 10), k = nay(t - 8, 10, 240); return <div style={{ position: "relative", width: 764, height: 430 }}><Img src={A("bia0")} style={{ width: 764, height: 430, objectFit: "cover", borderRadius: 28, transform: `scale(${.4 + s * .6}) rotate(${(1 - s) * -14}deg)`, display: "block" }} />{[[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y], i) => <div key={i} style={{ position: "absolute", left: x * 764 - 17, top: y * 430 - 17, width: 34, height: 34, borderRadius: 9, background: "#fff", border: `6px solid ${VI}`, transform: `scale(${k})` }} />)}<div style={{ position: "absolute", inset: -3, border: `6px solid ${VI}`, borderRadius: 6, opacity: k }} /></div>; },
  t => <div style={{ width: "100%", display: "grid", gap: 22 }}>{[["Thứ 2 · 11:30", "bai6"], ["Thứ 3 · 19:00", "bia1"], ["Thứ 4 · 11:30", "bai4"]].map(([g, a], i) => { const s = nay(t - 1 - i * 4), v = nay(t - 10 - i * 4, 10, 260); return <div key={g} style={{ display: "flex", alignItems: "center", gap: 28, padding: "14px 30px 14px 14px", borderRadius: 30, background: "#F1EDFF", transform: `translateX(${(1 - s) * 900}px)` }}><Img src={A(a)} style={{ width: 160, height: 104, objectFit: "cover", objectPosition: "top", borderRadius: 18 }} /><div style={{ flex: 1, fontSize: 52, fontWeight: 800, color: INK }}>{g}</div><div style={{ width: 76, height: 76, borderRadius: 38, background: LIME, border: `5px solid ${INK}`, transform: `scale(${v})`, display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 13l5 5L20 6" /></svg></div></div>; })}</div>,
];
const BUOC = ["Tìm ý", "Lên lịch", "Viết", "Lồng tiếng", "Dựng video", "Làm ảnh bìa", "Hẹn giờ"], NB = 30, R = 1500;
const Lam = () => {
  const f = useCurrentFrame(), g = f - 13, cam = BUOC.slice(1).reduce((a, _, i) => a + spring({ frame: g - (i + 1) * NB + 8, fps: 30, config: { damping: 19, stiffness: 170, mass: .7 } }), 0);
  const toc = Math.abs(cam - BUOC.slice(1).reduce((a, _, i) => a + spring({ frame: g - 1 - (i + 1) * NB + 8, fps: 30, config: { damping: 19, stiffness: 170, mass: .7 } }), 0)), lan = cam * R / 62;
  return <Canh nen={DEN} kieu="ngang">
    <div style={{ position: "absolute", inset: -60, backgroundImage: "radial-gradient(#2A2D36 5px,transparent 5.5px)", backgroundSize: "60px 60px", backgroundPositionX: -cam * R * .35 }} />
    <div style={{ position: "absolute", left: 0, right: 0, top: 962, height: 12, background: "#2A2D36" }} /><div style={{ position: "absolute", left: 0, width: 960, top: 962, height: 12, background: LIME }} />
    {BUOC.map((b, i) => { if (Math.abs(i - cam) > 1.4) return null; const t = g - i * NB + (i ? 6 : 8), [id, ten, nghe, nen] = DOI[i], e = i - cam, s = nay(t - 1, 9, 240);
      return <div key={b} style={{ position: "absolute", left: 960 - 700 + e * R, top: 96, width: 1400, height: 800, borderRadius: 60, background: "#fff", border: `6px solid ${INK}`, boxShadow: `0 18px 0 ${VI}`, transform: `perspective(2400px) rotateY(${e * -26}deg) scale(${1 - Math.min(1, Math.abs(e)) * .14})`, padding: "44px 60px", boxSizing: "border-box", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 32, height: 190 }}><div style={{ transform: `translateY(${-Math.abs(Math.sin(t / 5)) * 16}px) rotate(${Math.sin(t / 5) * 5}deg)` }}><Mat id={id} nen={nen} size={176} /></div><div><div style={{ fontSize: 104, fontWeight: 900, color: INK, lineHeight: 1.12, transform: `translateY(${(1 - s) * 40}px)`, opacity: Math.min(1, s * 1.5) }}>{b}</div><div style={{ fontSize: 42, fontWeight: 700, color: VI, letterSpacing: "-.02em" }}>{ten} · {nghe}</div></div></div>
        <div style={{ marginTop: 34, height: 440, display: "flex", alignItems: "center", justifyContent: "center" }}>{Viec[i](t)}</div></div>; })}
    <div style={{ position: "absolute", left: 960 - 40, top: 928 - Math.min(26, toc * 160), width: 80, height: 80, borderRadius: 40, background: LIME, border: `6px solid ${INK}`, boxSizing: "border-box", transform: `rotate(${lan}rad) scale(${1 + toc * .8}, ${1 - toc * .5})`, display: "flex", alignItems: "center", justifyContent: "center" }}><div style={{ width: 34, height: 8, borderRadius: 4, background: INK }} /></div>
  </Canh>;
};

const COT: [string[], number, number][] = [[["bai0", "bia1", "bai4", "bai6"], 330, 1], [["reel1", "bai2", "reel2"], 330, -1], [["bia0", "bai6", "bia4", "bai3", "bia2"], 440, 1], [["reel3", "bai7", "reel0"], 330, -1], [["bai8", "bia5", "bai1", "bia3"], 330, 1], [["reel4", "bai9", "reel5"], 330, -1]];
const Tuong = () => {
  const f = useCurrentFrame(), z = interpolate(f, [0, 34, 134], [2.7, 1.12, 1], { ...K, easing: Easing.out(Easing.cubic) });
  return <Canh nen={DEN}>
    <div style={{ position: "absolute", left: -190, top: -420, display: "flex", gap: 26, transform: `rotate(${-7 - (z - 1) * 3}deg) scale(${z})`, transformOrigin: "50% 45%" }}>{COT.map(([L, w, h], i) => {
      const s = interpolate(f, [4 + i * 2, 24 + i * 2], [0, 1], { ...K, easing: Easing.out(Easing.cubic) });
      return <div key={i} style={{ width: w, display: "flex", flexDirection: "column", gap: 26, transform: `translateY(${h * (f * 3.1 - 210) + (1 - s) * 900 * h}px)` }}>{[...L, ...L, ...L].map((n, k) => <Img key={k} src={A(n)} style={{ width: w, borderRadius: 26, display: "block" }} />)}</div>;
    })}</div>
    <AbsoluteFill style={{ background: "linear-gradient(180deg,transparent 48%,#0E0F12E6 82%)" }} />
    <div style={{ position: "absolute", left: 100, right: 100, bottom: 92, display: "flex", justifyContent: "center", gap: 28 }}>{["Reel", "Ảnh bìa", "Bài đăng"].map((t, i) => <Nhan key={t} t={t} tre={20 + i * 15} lime={i === 2} />)}</div>
  </Canh>;
};
const Nhan = ({ t, tre, lime }: { t: string; tre: number; lime?: boolean }) => { const s = useNay(tre, 11, 190); return <div style={{ padding: "18px 46px 24px", borderRadius: 32, background: lime ? LIME : "#fff", color: INK, fontWeight: 900, fontSize: 92, lineHeight: 1.1, opacity: Math.min(1, s * 1.6), transform: `translateY(${(1 - s) * 90}px) rotate(${(1 - s) * -6}deg)`, boxShadow: `0 12px 0 ${VI}` }}>{t}</div>; };

// Duyệt 3 bài liền, mỗi bài đúng 1 nhịp: bấm → xanh → bay lên lịch, bài sau nhích ra
const BAI: [string, string][] = [["bai6", "Bài thứ 2 xong rồi ạ"], ["bai4", "Bài thứ 3 xong rồi ạ"], ["bai0", "Bài thứ 4 xong rồi ạ"]], BAM = [43, 58, 73];
const Duyet = () => {
  const f = useCurrentFrame(), s = useNay(5), tay = interpolate(f, [16, 36], [0, 1], { ...K, easing: Easing.inOut(Easing.cubic) }), nhan = BAM.reduce((a, b) => a * interpolate(f, [b - 4, b, b + 5], [1, .82, 1], K), 1), da = BAM.filter(b => f >= b).length;
  return <Canh nen={LIME}>
    <div style={{ position: "absolute", left: 130, top: 300, fontWeight: 900, fontSize: 150, lineHeight: 1.24, color: INK }}><Chu tre={4}>Bạn</Chu><Chu tre={7}>chỉ</Chu><br /><Chu tre={11}>bấm</Chu><Chu tre={14}>duyệt.</Chu></div>
    <div style={{ position: "absolute", left: 136, top: 730, display: "flex", gap: 18 }}>{BAM.map((b, i) => { const k = nay(f - b, 9, 260); return <div key={b} style={{ width: 92, height: 92, borderRadius: 30, border: `6px solid ${INK}`, background: i < da ? VI : "transparent", transform: `scale(${i < da ? .7 + k * .3 : 1})`, display: "flex", alignItems: "center", justifyContent: "center" }}>{i < da && <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M4 13l5 5L20 6" /></svg>}</div>; })}</div>
    {[2, 1, 0].map(i => { const b = BAM[i], d = i === 2 ? 0 : interpolate(f, [b + 5, b + 14], [0, 1], { ...K, easing: Easing.in(Easing.cubic) }), sau = i ? 1 - nay(f - BAM[i - 1] - 6, 14, 220) : 0, lop = i === 2 ? sau + 1 - nay(f - BAM[0] - 6, 14, 220) : sau, xong = f >= b;
      return <div key={i} style={{ position: "absolute", right: 200, top: 70, width: 640, height: 940, boxSizing: "border-box", borderRadius: 58, background: "#fff", border: `6px solid ${INK}`, boxShadow: `0 20px 0 ${INK}`, padding: 34, transform: `translate(${d * 500 + lop * 34}px, ${(1 - s) * 700 - d * 1300 - lop * 22}px) rotate(${(1 - s) * 9 + d * 22 + lop * 4}deg) scale(${1 - lop * .04})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 24 }}><Mat id="mai" nen="#FFD9E8" size={76} /><div style={{ fontSize: 33, fontWeight: 800, color: INK, letterSpacing: "-.03em", lineHeight: 1.2 }}>Mai<div style={{ fontSize: 25, fontWeight: 600, color: "#6B6585", letterSpacing: "-.01em" }}>{BAI[i][1]}</div></div></div>
        <Img src={A(BAI[i][0])} style={{ width: 460, height: 575, objectFit: "cover", borderRadius: 24, display: "block", margin: "0 auto" }} />
        <div style={{ marginTop: 32, height: 118, borderRadius: 34, background: xong ? "#1FAE68" : VI, color: "#fff", fontWeight: 900, fontSize: 50, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${interpolate(f, [b - 4, b, b + 6], [1, .88, 1], K)})` }}>{xong ? "✓ Đã duyệt" : "Duyệt"}</div></div>; })}
    {BAM.map(b => f >= b && [...Array(14)].map((_, i) => { const g = random("g" + i + b) * 6.28, r = nay(f - b, 10, 200) * (200 + random("r" + i + b) * 280); return <div key={b + "-" + i} style={{ position: "absolute", left: 1400 + Math.cos(g) * r, top: 890 + Math.sin(g) * r * .8, width: 24, height: 24, borderRadius: i % 2 ? 12 : 5, background: [VI, "#FE86A9", "#FFC15C", INK][i % 4], opacity: interpolate(f, [b + 8, b + 18], [1, 0], K) }} />; }))}
    <svg width="104" height="104" viewBox="0 0 24 24" style={{ position: "absolute", left: 1760 - tay * 260, top: 1130 - tay * 230, transform: `scale(${nhan})` }}><path d="M4 2l15 11-7 1.2L8.6 21z" fill={INK} stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" /></svg>
  </Canh>;
};

const Ket = () => {
  const f = useCurrentFrame(), s = useNay(4, 12, 130), b = useNay(24);
  return <Canh nen={INK}>
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(1000px 620px at 50% 42%, ${VI}, transparent)` }} />
    <div style={{ position: "absolute", top: 300, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 44, transform: `scale(${.8 + s * .2})`, opacity: Math.min(1, s * 1.5) }}><Logo size={190} /><div style={{ fontWeight: 900, fontSize: 172, color: "#fff", lineHeight: 1, letterSpacing: "-.05em" }}>Growth Engine</div></div>
    <div style={{ position: "absolute", top: 566, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 22 }}>{DOI.map(([id, , , nen], i) => { const k = spring({ frame: f - 14 - i * 2, fps: 30, config: { damping: 11, stiffness: 190 } }); return <div key={id} style={{ transform: `translateY(${(1 - k) * 70 + Math.sin((f + i * 8) / 8) * 4}px)`, opacity: Math.min(1, k * 1.6) }}><Mat id={id} nen={nen} size={118} /></div>; })}</div>
    <div style={{ position: "absolute", bottom: 150, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 26, opacity: b }}><span style={{ color: "#C9C3E6", fontWeight: 600, fontSize: 44, letterSpacing: "-.02em" }}>Built by</span><Img src={threeai} style={{ height: 48 }} /></div>
  </Canh>;
};

// [bắt đầu, dài, cảnh]. Mốc cảnh "đáp xuống" (bắt đầu + 13) nằm đúng nhịp 15 khung; đổi thì sửa cả nhac.py
const S: [number, number, () => ReactNode][] = [[0, 80, Giao], [64, 104, Doi], [152, 225, Lam], [362, 150, Tuong], [497, 90, Duyet], [572, 103, Ket]];
const Phim = () => <AbsoluteFill style={{ background: DEN }}>{S.map(([t, d, C], i) => <Sequence key={i} from={t} durationInFrames={d}><C /></Sequence>)}<Audio src={nhac} /></AbsoluteFill>;
registerRoot(() => <Composition id="Thu" component={Phim} durationInFrames={675} fps={30} width={1920} height={1080} />);
