// Cảnh kết: lời mời + mã QR của dự án (brand/brand.md: Call to action, Link). Chưa có link thì chỉ hiện chữ, không bịa.
import React, { useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import qrcode from "../../../web/src/lib/qr.js";

export type Moi = { ten?: string; chu?: string; link?: string };
const NAVY = "#14112B", LIME = "#D4FF4F", LAV = "#F1EEFA";
const cl = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const F: React.CSSProperties = { fontFamily: "Lexend", fontWeight: 900, letterSpacing: "-0.04em", color: NAVY };

export const dotsBg = (fr: number): React.CSSProperties => ({ background: LAV, backgroundImage: "radial-gradient(#E6E2F5 3px, transparent 3.5px)", backgroundSize: "56px 56px", backgroundPosition: `0px ${(fr * 0.4) % 56}px` });

const Ma: React.FC<{ link: string; size: number }> = ({ link, size }) => {
  const svg = useMemo(() => { const q = qrcode(0, "M"); q.addData(link); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, [link]);
  return <div style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
};

export const Ket: React.FC<{ moi?: Moi }> = ({ moi = {} }) => {
  const fr = useCurrentFrame(), t = fr / 30, { width, height } = useVideoConfig(), doc = height > width;
  const len = (a: number): React.CSSProperties => { const p = interpolate(t, [a, a + 0.5], [0, 1], { ...cl, easing: Easing.bezier(0.33, 1, 0.68, 1) }); return { opacity: p, transform: `translateY(${(1 - p) * 36}px)` }; };
  const chu = moi.chu || "Cảm ơn bạn đã xem", co = Math.min(doc ? 92 : 100, Math.floor((doc ? 4200 : 5200) / Math.max(24, chu.length)));
  return (
    <AbsoluteFill style={{ ...dotsBg(fr), opacity: interpolate(fr, [0, 8], [0, 1], cl), flexDirection: doc ? "column" : "row", alignItems: "center", justifyContent: "center", gap: doc ? 64 : 110, padding: doc ? "0 104px 300px" : "0 140px", boxSizing: "border-box" }}>
      <div style={{ textAlign: doc ? "center" : "left", maxWidth: doc ? 872 : 980, ...len(0.05) }}>
        <div style={{ ...F, fontSize: co, lineHeight: 1.16, textWrap: "balance" }}>{chu}</div>
        {moi.ten && <div style={{ ...F, fontSize: 48, marginTop: 34 }}><span style={{ display: "inline-block", background: LIME, borderRadius: 14, padding: "4px 20px 12px" }}>{moi.ten}</span></div>}
      </div>
      {moi.link && <div style={{ background: "#fff", border: `6px solid ${NAVY}`, borderRadius: 30, boxShadow: `0 12px 0 ${NAVY}`, padding: 32, ...len(0.3) }}><Ma link={moi.link} size={doc ? 480 : 440} /></div>}
    </AbsoluteFill>
  );
};
