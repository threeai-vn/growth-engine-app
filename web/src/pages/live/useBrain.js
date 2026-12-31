// Mắt và tai của bàn live: mỗi giây nhìn 3 khung nhỏ (màn hình, 2 máy quay), nghe micro, rồi hỏi director.js nên ở cảnh nào.
// Chạy cả khi tab bị che: anh thao tác ở màn hình khác thì đạo diễn mới có ích.
import { useEffect, useRef, useState } from "react";
import { CAM, camList, IPAD, ipadList, micList, SCR } from "./obs.js";
import { doi, giong, nen, sang } from "./director.js";

export default function useBrain({ obs, prog, mode, noi, tay, onCut, ip }) {
  const has2 = false;   // 22/12/2026: chỉ còn 1 máy quay
  const [cams, setCams] = useState({}), [goi, setGoi] = useState(null), [moi, setMoi] = useState([]), [list, setList] = useState([]), [mics, setMics] = useState([]), [moiMic, setMoiMic] = useState([]), [ipads, setIpads] = useState(null);
  const r = useRef({}), p = useRef({}); p.current = { prog, has2, mode, onCut, ip };
  useEffect(() => { r.current.vao = performance.now() / 1000; setGoi(null); }, [prog]);
  useEffect(() => {
    if (!obs) return; let on = true, t; const cv = document.createElement("canvas"); cv.width = 96; cv.height = 54; const x = cv.getContext("2d", { willReadFrequently: true });
    const s = r.current = { vao: performance.now() / 1000, dong: -99, cam: {}, dem: 0 };
    // Chụp đúng tỉ lệ thật của nguồn (22/12/2026: máy quay không phải 16:9 thì ảnh xem trước bị bẹp). Tỉ lệ đọc từ cảnh Mặt, nhớ 20 giây
    const ti = {}, tile = async n => { const k = ti[n]; if (k && performance.now() - k.at < 20000) return k.r;
      let r = 16 / 9; try { const { sceneItemId } = await obs.call("GetSceneItemId", { sceneName: "Mặt", sourceName: n }), t = (await obs.call("GetSceneItemTransform", { sceneName: "Mặt", sceneItemId })).sceneItemTransform; if (t.sourceWidth && t.sourceHeight) r = t.sourceWidth / t.sourceHeight; } catch { /* không có trong cảnh Mặt: giữ 16:9 */ }
      ti[n] = { r, at: performance.now() }; return r; };
    const chup = async (n, w) => { const r = n === SCR ? 16 / 9 : await tile(n), { imageData } = await obs.call("GetSourceScreenshot", { sourceName: n, imageFormat: "jpg", imageWidth: w, imageHeight: Math.max(8, Math.round(w / r)), imageCompressionQuality: 70 }); const b = await createImageBitmap(await (await fetch(imageData)).blob()); x.drawImage(b, 0, 0, 96, 54); b.close(); return [x.getImageData(0, 0, 96, 54).data, imageData]; };
    const soi = async n => {   // máy quay: ok · den (rút dây, nắp che, iPhone khoá) · dung (hình đứng yên: hình thật lúc nào cũng có nhiễu)
      const c = s.cam[n] ||= { den: 0, yen: 0 };
      try { const [a, im] = await chup(n, 256); c.den = sang(a) < 5 ? c.den + 1 : 0; c.yen = giong(c.a, a) ? c.yen + 1 : 0; c.a = a; c.im = im; } catch { c.den++; c.im = ""; }
      return { st: c.den >= 4 ? "den" : c.yen >= 8 ? "dung" : "ok", im: c.im };
    };
    const vong = async () => {
      const now = performance.now() / 1000;
      try {
        const q = p.current;
        try { const [a] = await chup(q.ip ? IPAD : SCR, 96); if (doi(s.man, a) > .006) { if (now - s.truoc < 3) s.dong = now; s.truoc = now; } s.man = a; } catch {}   // phải động 2 lần trong 3 giây: thông báo nhảy ra 1 cái không tính
        const c1 = await soi(CAM), c2 = null; if (!on) return;
        setCams({ [CAM]: c1,  });
        const g = nen({ prog: q.prog, vao: s.vao, dong: s.dong, noi: noi.current, tay: tay.current, cam1: c1.st === "ok", cam2: !!c2 && c2.st === "ok", has2: q.has2 }, now);
        if (g && q.mode === "tu") { s.vao = now; q.onCut(g); } else setGoi(q.mode === "tay" && !(g && g[2]) ? null : g);
        if (s.dem++ % 4 === 0) { const l = await camList(obs); if (!on) return; setList(l); const id = l.map(y => y[0]);
          if (s.biet) { const m = l.filter(y => !s.biet.includes(y[0]) && !/Desk View/i.test(y[1])); if (m.length) setMoi(o => [...o, ...m]); setMoi(o => o.every(y => id.includes(y[0])) ? o : o.filter(y => id.includes(y[0]))); }
          s.biet = id;
          const pl = await ipadList(obs); if (!on) return; setIpads(pl);
          // micro: cắm thêm giữa buổi thì báo để anh bấm dùng luôn
          const ml = await micList(obs); if (!on) return; setMics(ml); const mid = ml.map(y => y[0]);
          if (s.bietMic) { const m = ml.filter(y => !s.bietMic.includes(y[0])); if (m.length) setMoiMic(o => [...o, ...m]); setMoiMic(o => o.filter(y => mid.includes(y[0]))); }
          s.bietMic = mid; }
      } catch {}
      if (on) t = setTimeout(vong, 1000);
    };
    vong(); return () => { on = false; clearTimeout(t); setCams({}); setGoi(null); setMoi([]); setMoiMic([]); };
  }, [obs]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { ipads: ipads || [], ipadXem: ipads !== null, cams, goi, moi, list, boQua: () => setMoi([]), mics, moiMic, boQuaMic: () => setMoiMic([]) };
}
