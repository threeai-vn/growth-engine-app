// Đo giọng trực tiếp trên máy (07/12/2026), không gửi âm thanh đi đâu.
// Tiếng Việt là tiếng đơn âm tiết: mỗi tiếng ≈ 1 đỉnh năng lượng giọng. Lọc dải giọng nói (250–3500 Hz),
// lấy đường bao năng lượng ~60 lần/giây, đếm đỉnh → số tiếng → tiếng/phút. Sai số vài %, sau mỗi lần quay
// máy so với Whisper đếm thật rồi tự chỉnh hệ số (mem "prac-cal").
import { useEffect, useRef, useState } from "react";
import { mem } from "../../lib/api.js";

export const db = x => 20 * Math.log10(Math.max(1e-6, x));

export function useMic(stream) {
  const S = useRef(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!stream || !stream.getAudioTracks().length) return;
    const ac = new AudioContext();
    const src = ac.createMediaStreamSource(stream);
    const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 250;
    const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3500;
    const an = ac.createAnalyser(); an.fftSize = 1024;            // dải giọng: đếm tiếng
    const raw = ac.createAnalyser(); raw.fftSize = 2048;          // tín hiệu gốc: đồng hồ mức
    src.connect(hp); hp.connect(lp); lp.connect(an); src.connect(raw);
    const b1 = new Float32Array(an.fftSize), b2 = new Float32Array(raw.fftSize);
    const st = S.current = {
      lvl: -90, peak: -90, hold: -90, holdT: 0, clip: 0,           // dBFS
      env: [], floor: -60, sylT: [], syl: 0, last: 0, prev: -90, rising: false, top: -90,
      silent: 0, silentFrom: performance.now(), onFrom: 0, counting: false, t0: 0,   // onFrom: giọng liền mạch từ lúc nào (0 = đang im)
    };
    let raf, lastTick = 0;
    const loop = now => {
      raf = requestAnimationFrame(loop);
      an.getFloatTimeDomainData(b1); raw.getFloatTimeDomainData(b2);
      let e = 0; for (const x of b1) e += x * x; const ev = db(Math.sqrt(e / b1.length));
      let r = 0, pk = 0; for (const x of b2) { r += x * x; pk = Math.max(pk, Math.abs(x)); }
      st.lvl = db(Math.sqrt(r / b2.length)); st.peak = db(pk);
      if (st.peak > st.hold || now - st.holdT > 1500) { st.hold = st.peak; st.holdT = now; }
      if (st.peak > -1) st.clip = now;
      // nền ồn tự dò: tụt nhanh, lên chậm
      st.floor = ev < st.floor ? ev : st.floor + 0.02;
      const on = ev > Math.max(st.floor + 9, -55);
      if (on) { if (st.silent) st.silent = 0; st.silentFrom = now; if (!st.onFrom) st.onFrom = now; } else { st.silent = (now - st.silentFrom) / 1000; st.onFrom = 0; }
      // đếm đỉnh: lên ≥ 3 dB rồi tụt ≥ 3 dB, cách đỉnh trước ≥ 110 ms (tối đa ~9 tiếng/giây)
      if (on && ev > st.prev) { st.rising = true; st.top = Math.max(st.top, ev); }
      if (st.rising && ev < st.top - 3 && now - st.last > 110) {
        st.rising = false; st.last = now; st.top = -90;
        if (st.counting) { st.syl++; st.sylT.push(now); }
      }
      if (!on) { st.rising = false; st.top = -90; }
      st.prev = ev;
      st.env.push({ t: now, v: ev, on, s: st.last === now }); if (st.env.length > 600) st.env.shift();   // ~10 giây cho sóng
      while (st.sylT.length && now - st.sylT[0] > 15000) st.sylT.shift();
      if (now - lastTick > 100) { lastTick = now; setTick(x => x + 1); }
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ac.close(); S.current = null; };
  }, [stream]);
  const cal = +(mem("prac-cal") || 1) || 1;
  const st = S.current;
  const now = performance.now();
  const win = st && st.counting ? Math.min(15, (now - st.t0) / 1000) : 15;
  return {
    st, tick, cal,
    start: () => { if (st) { st.counting = true; st.t0 = performance.now(); st.syl = 0; st.sylT = []; } },
    stop: () => { if (st) st.counting = false; return st ? st.syl : 0; },
    tempo: st && win > 3 ? Math.round(st.sylT.length / win * 60 * cal) : 0,                 // 15 giây gần nhất
    avg: st && st.counting && (now - st.t0) > 5000 ? Math.round(st.syl / ((now - st.t0) / 60000) * cal) : 0,
    syl: st ? Math.round(st.syl * cal) : 0,
  };
}

// Sóng giọng chạy từ phải sang trái ~10 giây, vạch nhỏ = 1 tiếng máy đếm được
export function Wave({ st, h = 96 }) {
  const cv = useRef(null);
  useEffect(() => {
    let raf;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = cv.current; if (!c || !st) return;
      const W = c.clientWidth * devicePixelRatio, H = c.clientHeight * devicePixelRatio;
      if (c.width !== W) c.width = W; if (c.height !== H) c.height = H;
      const x = c.getContext("2d"); x.clearRect(0, 0, W, H);
      const E = st.env, n = 600, bw = W / n, mid = H / 2;
      x.strokeStyle = "#ffffff14"; x.beginPath(); x.moveTo(0, mid); x.lineTo(W, mid); x.stroke();
      for (let i = 0; i < E.length; i++) {
        const p = E[i], a = Math.max(0, Math.min(1, (p.v + 60) / 54)), hh = a * (H * 0.46);
        x.fillStyle = p.on ? "#d4ff3a" : "#ffffff30";
        x.fillRect(W - (E.length - i) * bw, mid - hh, Math.max(1, bw - 0.5), hh * 2);
        if (p.s && st.counting) { x.fillStyle = "#ffffffaa"; x.fillRect(W - (E.length - i) * bw, 0, Math.max(1, bw), H * 0.08); }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [st]);
  return <canvas ref={cv} className="wave" style={{ height: h }} aria-label="Sóng giọng trực tiếp" />;
}

// Đồng hồ mức micro dọc (dBFS): xanh −30…−12 là vừa, vàng −12…−3, đỏ là sắp vỡ tiếng
export function Meter({ st }) {
  if (!st) return <div className="meter" />;
  const p = v => Math.max(0, Math.min(100, (v + 60) / 60 * 100));
  const hot = performance.now() - st.clip < 2000;
  return <div className={"meter" + (hot ? " clip" : "")} title={`Mức ${st.lvl.toFixed(0)} dBFS · đỉnh ${st.hold.toFixed(0)}`}>
    <i style={{ height: (100 - p(st.peak)) + "%" }} /><b style={{ bottom: p(st.hold) + "%" }} />
    <span className="z" style={{ bottom: p(-12) + "%" }} /><span className="z r" style={{ bottom: p(-3) + "%" }} />
  </div>;
}
