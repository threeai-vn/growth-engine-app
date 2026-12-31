// Bản dựng từ video quay trong phiên chat của Growth Engine. Dữ liệu cuts.json do tools/chatcut.py ghi, đừng sửa tay `segs`.
// look: style phim (Be Vietnam Pro, chữ trắng, vàng) | khoi (Lexend 900, khối mực + lime) | r1p (khoi + cảnh giải nghĩa toàn màn hình) · cap · music · grade · end · title
import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Composition, continueRender, delayRender, Easing, Img, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import fontVua from "../../../resources/fonts-studio/BeVietnamPro-Bold.ttf";
import fontDam from "../../../resources/fonts-studio/BeVietnamPro-Black.ttf";
import lexend from "../thu/media/Lexend.woff2";
import { dotsBg, Ket, Moi } from "./Ket";
import lofi from "./media/lofi.m4a";
import piano from "./media/piano.m4a";
import pianoSang from "./media/piano-sang.m4a";
import whoosh from "./media/whoosh.m4a";
import raw from "./cuts.json";
import { Scene, Scenes } from "./Scenes";

const NHAC: Record<string, string> = { lofi, piano, "piano-sang": pianoSang };
const FPS = 30, END = 4 * FPS;
type Clip = { id: string; take: string; k: string; src?: string /* chỉ trình phát trong chat đặt: bản nhẹ để xem, lúc xuất luôn là file gốc */; au?: string /* file tiếng riêng, có thì tắt tiếng của hình */; fx?: Record<string, number>; segs: number[][]; w?: [string, number, number][] };
type Card = { id: string; clip: string; a: number; b: number; title: string; items: [number, string][] };
type Look = { style?: "phim" | "khoi" | "r1p"; cap?: boolean; music?: string; grade?: boolean; end?: boolean; title?: string; gamma?: number; vuong?: boolean /* bản dọc: khung vuông quanh mặt trên nền mờ (yapping) */ };
type Cut = { name: string; moi?: Moi; clips: Clip[]; look?: Look; cards?: Card[]; scenes?: Scene[]; pics?: PicT[] };
// ảnh thật hiện cạnh mặt lúc anh nhắc tới (không chữ): s–e = giây file gốc, o = ô 0 trái / 1 phải, ảnh 4:5
type PicT = { id: string; clip: string; s: number; e: number; file: string; o: 0 | 1 };
const CUTS = { ...(raw as unknown as Record<string, Cut>) };
// trình phát trong khung chat (web/src/pages/chat/Player.jsx) đưa dữ liệu mới nhất vào đây, khỏi chờ đóng gói lại
export type { Cut };
export const setCut = (cid: string, c: Cut) => { CUTS[cid] = c; return Math.max(1, total(cid) + tail(cid)); };
const cl = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const ease = Easing.bezier(0.33, 1, 0.68, 1), inOut = Easing.inOut(Easing.cubic);
const NAVY = "#14112B", LIME = "#D4FF4F", GOLD = "#F2C46B";

// mặt ở fx (0–1) trên khung 16:9 → vị trí cắt ngang để mặt vào giữa khung rộng/cao = r
const pos = (fx: number, r: number) => { const v = r / (16 / 9); return v >= 0.999 ? 50 : Math.max(0, Math.min(1, (fx - v / 2) / (1 - v))) * 100; };

const timeline = (cid: string) => {
  let at = 0;
  return (CUTS[cid]?.clips ?? []).flatMap((c) =>
    c.segs.map(([a, b], i) => {
      const s = { key: `${c.id}-${i}`, clip: c, src: `chatcut/${c.take}/${c.src ?? `${c.k}.mp4`}`, from: at, len: Math.max(1, Math.round((b - a) * FPS)), start: Math.round(a * FPS), a, b };
      at += s.len;
      return s;
    }),
  );
};
type Seg = ReturnType<typeof timeline>[number];
// phần chạy thêm sau lời: màn kết 4 giây; cảnh mời đã phủ lúc đang nói thì giữ thêm 2,5 giây cho kịp quét QR
const tail = (cid: string) => { const c = CUTS[cid]; return !total(cid) ? 0 : c.look?.style === "r1p" && (c.scenes ?? []).some((s) => s.k === "moi") ? 2.5 * FPS : c.look?.end ? END : 0; };
const total = (cid: string) => timeline(cid).reduce((x, s) => x + s.len, 0);

// giây trong file gốc của clip → giây trong bản dựng (rơi vào chỗ đã cắt thì dời tới đoạn giữ kế tiếp)
const toT = (T: Seg[], clip: string, s: number) => {
  const L = T.filter((x) => x.clip.id === clip);
  const h = L.find((x) => s < x.b) ?? L[L.length - 1];
  return h ? (h.from + Math.max(0, Math.min(h.b - h.a, s - h.a)) * FPS) / FPS : -1;
};

type W = { t: string; a: number; b: number };
const captions = (T: Seg[], max: number) => {
  const out: W[][] = [];
  let cur: W[] = [];
  const flush = () => { if (cur.length === 1 && out.length && cur[0].a - out[out.length - 1].slice(-1)[0].b < 0.4 && !/[.?!…]$/.test(out[out.length - 1].slice(-1)[0].t)) out[out.length - 1].push(...cur); else if (cur.length) out.push(cur); cur = []; };
  T.forEach((s) => {
    (s.clip.w ?? []).filter(([t, a, b]) => t && (a + b) / 2 >= s.a && (a + b) / 2 < s.b).forEach(([t, a, b]) => {
      const w = { t, a: s.from / FPS + Math.max(0, a - s.a), b: s.from / FPS + Math.min(s.b, b) - s.a };
      if (cur.length && w.a - cur[cur.length - 1].b > 0.5) flush();
      cur.push(w);
      if (/[.?!…]$/.test(t) || (cur.length >= max - 2 && /[,;:]$/.test(t)) || cur.length >= max) flush();
    });
    if (s.clip !== T[T.indexOf(s) + 1]?.clip) flush();
  });
  flush();
  return out.map((w, i) => ({ w, a: w[0].a, b: Math.min(w[w.length - 1].b + 0.25, out[i + 1]?.[0].a ?? 1e9) }));
};

const useFonts = () => {
  const [h] = useState(() => delayRender("font"));
  useEffect(() => {
    Promise.all([
      new FontFace("CutVN", `url(${fontVua})`, { weight: "700" }).load(),
      new FontFace("CutVN", `url(${fontDam})`, { weight: "900" }).load(),
      new FontFace("Lexend", `url(${lexend})`, { weight: "100 900" }).load(),
    ]).then((l) => l.forEach((f) => document.fonts.add(f))).catch(() => undefined).finally(() => continueRender(h));
  }, [h]);
};

const CardBox: React.FC<{ c: Card; its: { t: number; s: string }[]; from: number; to: number; vp: boolean; doc: boolean }> = ({ c, its, from, to, vp, doc }) => {
  const t = useCurrentFrame() / FPS;
  const o = interpolate(t, [from, from + 0.5, to - 0.4, to], [0, 1, 1, 0], { ...cl, easing: inOut });
  if (o <= 0) return null;
  const now = its.reduce((k, x, i) => (t >= x.t - 0.05 ? i : k), -1);
  const F: React.CSSProperties = vp ? { fontFamily: "Lexend", fontWeight: 900, letterSpacing: "-0.04em" } : { fontFamily: "CutVN", fontWeight: 700, letterSpacing: "-0.02em" };
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: doc ? 1080 : 1300, height: doc ? 960 : 1080, opacity: o, boxSizing: "border-box", padding: doc ? "250px 104px 40px" : "0 110px", display: "flex", flexDirection: "column", justifyContent: "center", gap: doc ? 18 : 26 }}>
      <div style={{ ...F, fontWeight: 900, fontSize: doc ? 58 : 72, lineHeight: 1.15, color: vp ? NAVY : "#fff", marginBottom: 10 }}>{c.title}</div>
      {its.map((x, i) => {
        const p = interpolate(t, [x.t, x.t + 0.6], [0, 1], { ...cl, easing: ease });
        const k = interpolate(t, [x.t, x.t + 0.35, (its[i + 1]?.t ?? 1e6), (its[i + 1]?.t ?? 1e6) + 0.35], [0, 1, 1, 0], { ...cl, easing: inOut });
        return (
          <div key={i} style={{ ...F, opacity: p * (i < now ? 0.4 + 0.6 * k : 1), transform: `translateY(${(1 - p) * 28}px)`, fontSize: doc ? 44 : 54, lineHeight: 1.25, padding: doc ? "16px 26px" : "20px 32px", borderRadius: 20,
            color: vp ? NAVY : k > 0.5 ? "#15130F" : "#fff", background: vp ? `color-mix(in srgb, ${LIME} ${k * 100}%, #fff)` : `color-mix(in srgb, ${GOLD} ${k * 100}%, #2A261F)`, ...(vp ? { border: `5px solid ${NAVY}`, boxShadow: `0 9px 0 ${NAVY}` } : {}) }}>{x.s}</div>
        );
      })}
    </div>
  );
};

export const ChatCut: React.FC<{ cid: string }> = ({ cid }) => {
  useFonts();
  const fr = useCurrentFrame(), t = fr / FPS, { width, height, durationInFrames } = useVideoConfig();
  const doc = height > width, L = CUTS[cid]?.look ?? {}, vp = L.style !== "phim", r1p = L.style === "r1p";
  const T = React.useMemo(() => timeline(cid), [cid]), talk = T.reduce((x, s) => x + s.len, 0);
  const caps = React.useMemo(() => (L.cap ? captions(T, doc ? 6 : 9) : []), [T, doc, L.cap]);
  const cards = React.useMemo(() => (r1p ? [] : CUTS[cid]?.cards ?? []).map((c) => ({ c, from: toT(T, c.clip, c.a), to: toT(T, c.clip, c.b), its: c.items.map(([s, x]) => ({ t: toT(T, c.clip, s), s: x })) })).filter((x) => x.from >= 0 && x.to - x.from > 1), [T, cid]);
  // kiểu Reel 1 phút: hết câu mở là cảnh giải nghĩa toàn màn hình, tới hết lời
  const scenes = React.useMemo(() => {
    if (!r1p) return [];
    const z = (c: Scene) => (s: number) => toT(T, c.clip, s), it = <X extends { s: number; x?: number }>(c: Scene, l?: X[]) => l?.map((x) => ({ ...x, s: z(c)(x.s), ...(x.x ? { x: z(c)(x.x) } : {}) }));
    return (CUTS[cid]?.scenes ?? []).filter((c) => T.some((s) => s.clip.id === c.clip)).map((c) => ({ ...c, s: z(c)(c.s), ...(c.mark ? { mark: z(c)(c.mark) } : {}), lines: it(c, c.lines), items: it(c, c.items), left: c.left && { ...c.left, items: it(c, c.left.items)! }, right: c.right && { ...c.right, items: it(c, c.right.items)! } })).sort((a, b) => a.s - b.s);
  }, [T, cid, r1p]);
  const s0 = scenes[0]?.s ?? 1e6, full = interpolate(t, [s0 - 0.05, s0 + 0.3], [0, 1], { ...cl, easing: inOut }), dc = scenes[scenes.length - 1]?.k === "moi" ? scenes[scenes.length - 1].s : 1e6;
  // có thẻ: mặt thu vào khung bên phải (ngang) hoặc nửa dưới (dọc)
  const p = cards.reduce((m, x) => Math.max(m, interpolate(t, [x.from, x.from + 0.5, x.to - 0.5, x.to], [0, 1, 1, 0], { ...cl, easing: inOut })), 0);
  const mix = (a: number, b: number) => a + (b - a) * p;
  const R = doc ? { x: 0, y: mix(0, 960), w: 1080, h: mix(1920, 960), r: 0 } : { x: mix(0, 1340), y: mix(0, 90), w: mix(1920, 506), h: mix(1080, 900), r: mix(0, 28) };
  const cap = caps.find((c) => t >= c.a - 0.02 && t < c.b), cur = cap ? cap.w.reduce((k, w, i) => (t >= w.a - 0.03 ? i : k), -1) : -1;
  const vg = doc && !!L.vuong && p === 0, fil = [L.gamma ? "url(#cutgm)" : "", L.grade ? "contrast(1.06) saturate(1.06) brightness(1.02)" : ""].join(" ").trim() || undefined;
  const mep = "linear-gradient(to bottom, transparent, #000 90px, #000 calc(100% - 90px), transparent)";
  const pics = (CUTS[cid]?.pics ?? []).map((c) => ({ ...c, a: toT(T, c.clip, c.s), b: toT(T, c.clip, c.e) })).filter((c) => c.a >= 0 && c.b - c.a > 0.8);
  // bản dọc: khung mặt trượt xuống nhường chỗ cho ảnh, hết ảnh thì về chỗ cũ
  const q = pics.reduce((m, c) => Math.max(m, interpolate(t, [c.a - 0.35, c.a + 0.25, c.b - 0.1, c.b + 0.5], [0, 1, 1, 0], { ...cl, easing: inOut })), 0);
  const titleO = L.title ? interpolate(t, [0, 0.4, Math.min(3.6, s0 - 0.4), Math.min(4.2, s0)], [doc ? 1 : 0, 1, 1, 0], cl) * (1 - p) : 0;
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      {p > 0 && <AbsoluteFill style={{ opacity: p, ...(vp ? dotsBg(fr) : { background: "#15130F" }) }} />}
      {L.gamma && <svg width={0} height={0} style={{ position: "absolute" }}><filter id="cutgm" colorInterpolationFilters="sRGB"><feComponentTransfer>{[0, 1, 2].map((i) => React.createElement(["feFuncR", "feFuncG", "feFuncB"][i], { key: i, type: "gamma", exponent: 1 / L.gamma! }))}</feComponentTransfer></filter></svg>}
      {vg && <div style={{ position: "absolute", left: 0, top: 0, width: 270, height: 480, transform: "scale(4)", transformOrigin: "0 0", overflow: "hidden", filter: "blur(18px) brightness(.78)" }}>
        {T.map((s) => <Sequence key={s.key} from={s.from} durationInFrames={s.len} premountFor={30}><OffthreadVideo muted src={staticFile(s.src)} startFrom={s.start} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: `${pos(s.clip.fx?.[s.clip.k] ?? 0.5, 9 / 16)}% 25%` }} /></Sequence>)}
      </div>}
      <div style={{ position: "absolute", left: R.x, top: vg ? 390 + 440 * q : R.y, width: R.w, height: vg ? 1080 : R.h, overflow: "hidden", borderRadius: R.r, ...(vg ? { maskImage: mep, WebkitMaskImage: mep } : {}) }}>
        {T.map((s) => (
          <Sequence key={s.key} from={s.from} durationInFrames={s.len} premountFor={30}>
            {/* nhỏ dần 2 khung ở 2 đầu nhát cắt cho khỏi nghe tiếng tách */}
            {s.clip.au && <Audio src={staticFile(`chatcut/${s.clip.take}/${s.clip.au}`)} startFrom={s.start} volume={(f) => Math.min(1, (f + 1) / 3, (s.len - f) / 3)} />}
            <OffthreadVideo muted={!!s.clip.au} src={staticFile(s.src)} startFrom={s.start} volume={(f) => Math.min(1, (f + 1) / 3, (s.len - f) / 3)}
              style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: `${pos(s.clip.fx?.[s.clip.k] ?? 0.5, vg ? 1 : R.w / R.h)}% 25%`, filter: fil }} />
          </Sequence>
        ))}
      </div>
      {pics.map((c) => {
        const k = interpolate(t, [c.a, c.a + 0.5, c.b, c.b + 0.4], [0, 1, 1, 0], { ...cl, easing: inOut });
        if (k <= 0) return null;
        const w = doc ? 424 : 430, z = interpolate(t, [c.a, c.b], [1, 1.05], cl);
        return <div key={c.id} style={{ position: "absolute", left: doc ? (c.o ? 552 : 104) : c.o ? 1920 - 70 - w : 70, top: doc ? 290 : 150, width: w, height: w * 1.25, borderRadius: 22, overflow: "hidden", boxShadow: "0 18px 50px rgba(0,0,0,.45)", opacity: k, transform: `translateY(${(1 - k) * 30}px)` }}>
          <Img src={staticFile(c.file)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${z})` }} /></div>;
      })}
      {full > 0 && <AbsoluteFill style={{ ...dotsBg(fr), opacity: full }} />}
      <Scenes list={scenes} end={durationInFrames / FPS} doc={doc} moi={CUTS[cid]?.moi} />
      {scenes.map((c) => <Sequence key={"w" + c.id} from={Math.max(0, Math.round(c.s * FPS) - 4)} durationInFrames={40} layout="none"><Audio src={whoosh} volume={0.12} /></Sequence>)}
      {cards.map((x) => <CardBox key={x.c.id} c={x.c} its={x.its} from={x.from} to={x.to} vp={vp} doc={doc} />)}
      {titleO > 0 && (
        <div style={{ position: "absolute", left: doc ? 104 : 80, right: doc ? 104 : 80, top: doc ? 250 : 70, textAlign: doc ? "center" : "left", opacity: titleO }}>
          <span style={{ display: "inline-block", fontFamily: vp ? "Lexend" : "CutVN", fontWeight: 900, letterSpacing: vp ? "-0.04em" : "-0.02em", fontSize: doc ? 62 : 52, lineHeight: 1.2, borderRadius: 16, padding: "10px 26px 14px", color: "#14112B", background: vp ? LIME : GOLD }}>{L.title}</span>
        </div>
      )}
      {cap && p < 0.5 && t < talk / FPS && t < dc && (
        <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: doc ? 430 : 80 }}>
          <div style={{ maxWidth: doc ? 860 : 1500, textAlign: "center", textWrap: "balance", lineHeight: 1.3, opacity: 1 - p * 2, ...(vp ? { fontFamily: "Lexend", fontWeight: 900, letterSpacing: "-0.04em", fontSize: doc ? 54 : 46, color: "#fff", background: "rgba(20,17,43,.88)", borderRadius: 14, padding: "8px 14px" }
            : { fontFamily: "CutVN", fontWeight: 700, fontSize: doc ? 58 : 48, color: "#fff", textShadow: "0 2px 18px rgba(0,0,0,.85), 0 1px 3px rgba(0,0,0,.9)" }) }}>
            {cap.w.map((w, i) => vp
              ? <span key={i} style={{ display: "inline-block", padding: "2px 8px", margin: "0 1px", borderRadius: 8, background: i === cur ? LIME : "transparent", color: i === cur ? NAVY : "#fff" }}>{w.t}</span>
              : <span key={i} style={{ opacity: i <= cur ? 1 : 0.55 }}>{w.t}{" "}</span>)}
          </div>
        </AbsoluteFill>
      )}
      {L.end && dc > 1e5 && <Sequence from={talk} durationInFrames={END}><Ket moi={CUTS[cid]?.moi} /></Sequence>}
      {L.music && NHAC[L.music] && <Audio src={NHAC[L.music]} loop volume={(f) => interpolate(f, [talk - 10, talk + 10], [0.1, L.end ? 0.25 : 0.1], cl) * interpolate(f, [0, 20, durationInFrames - 30, durationInFrames], [0, 1, 1, 0], cl)} />}
    </AbsoluteFill>
  );
};

export const ChatCutComps: React.FC = () => (
  <>
    {Object.keys(CUTS).map((cid) => {
      const d = Math.max(1, total(cid) + tail(cid));
      return (
        <React.Fragment key={cid}>
          <Composition id={`ChatCut-${cid}`} component={ChatCut} durationInFrames={d} fps={FPS} width={1920} height={1080} defaultProps={{ cid }} />
          <Composition id={`ChatCut-${cid}-Doc`} component={ChatCut} durationInFrames={d} fps={FPS} width={1080} height={1920} defaultProps={{ cid }} />
        </React.Fragment>
      );
    })}
  </>
);
