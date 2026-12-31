// Màn PHÁT: nhận thẳng luồng đã mã hoá từ trạm trung chuyển qua WebRTC (WHEP), đúng cái người xem nhận.
// Chỉ có hình. Tiếng KHÔNG phát trong Chrome: Tiếng màn hình sẽ thu lại rồi chạy vòng (23/12/2026), nghe kiểm tra dùng Nghe.jsx.
import { useEffect, useRef, useState } from "react";

function useWhep(path, kind, on) {
  const URL_ = `http://127.0.0.1:8889/${path}/whep`;
  const v = useRef(null), [st, setSt] = useState("");
  useEffect(() => {
    if (!on) { setSt(""); return; }
    let pc, dead = false, t, sess = "", last = -1, still = 0;
    const drop = () => { if (sess) fetch(sess, { method: "DELETE" }).catch(() => {}); sess = ""; if (pc) pc.close(); pc = null; };
    const again = () => { if (dead) return; drop(); setSt("wait"); clearTimeout(t); t = setTimeout(go, 1200); };
    const go = async () => {
      const p = pc = new RTCPeerConnection(); const ms = new MediaStream();
      p.addTransceiver(kind, { direction: "recvonly" });
      p.ontrack = e => { ms.addTrack(e.track); if (v.current) { v.current.srcObject = ms; v.current.play().catch(() => {}); } };
      p.onconnectionstatechange = () => { if (p === pc && ["failed", "disconnected", "closed"].includes(p.connectionState)) again(); };
      try {
        await p.setLocalDescription(await p.createOffer());
        await new Promise(r => { if (p.iceGatheringState === "complete") return r(); p.onicegatheringstatechange = () => p.iceGatheringState === "complete" && r(); setTimeout(r, 800); });
        const r = await fetch(URL_, { method: "POST", headers: { "Content-Type": "application/sdp" }, body: p.localDescription.sdp });
        if (!r.ok) throw 0;
        const loc = r.headers.get("Location"); if (loc) sess = new URL(loc, URL_).href;
        const sdp = await r.text(); if (dead || p !== pc) return drop();
        await p.setRemoteDescription({ type: "answer", sdp });
      } catch { if (p === pc) again(); }
    };
    // hình đứng (hoặc chỉ có tiếng) quá 6 giây thì nối lại, đừng để anh nhìn khung chết mà tưởng đang chạy
    const w = setInterval(() => { const x = v.current; if (!x || document.hidden) return; if (x.currentTime !== last && (kind === "audio" || x.videoWidth)) { if (last >= 0) setSt("ok"); last = x.currentTime; still = 0; } else if (++still >= 6) { still = 0; again(); } }, 1000);
    setSt("wait"); go();
    return () => { dead = true; clearTimeout(t); clearInterval(w); drop(); };
  }, [on]);
  return [v, st];
}
export default function Monitor({ on }) {
  const [v, st] = useWhep("live", "video", on);
  return <><video ref={v} muted playsInline autoPlay data-st={st} />{on && st !== "ok" && <div className="msg"><p>Đang lấy hình…</p></div>}</>;
}
