// Bàn live (20/12/2026): phát YouTube + Facebook cùng lúc, 1 bàn để xem trước. Máy chủ: tools/live.py (đường đi của luồng), tools/live_show.py (nội dung buổi).
// 22/12/2026 gọn lại: trái = hình đang phát + dải cảnh + tiếng; phải = 1 ngăn có thẻ (kéo rộng hẹp, cất đi được). Chỉ còn 1 máy quay.
// 3 giai đoạn, mỗi giai đoạn chỉ hiện thứ cần: chuẩn bị (kiểm, máy quay, nơi phát) · đang phát (bình luận, chương trình) · vừa xong (chương, đoạn hay).
// Bấm cảnh chỉ đưa vào ô Kế tiếp; phải bấm Chuyển (Enter) mới lên hình. Đạo diễn (useBrain + director.js) gợi ý hoặc tự chuyển.
import { useCallback, useEffect, useRef, useState } from "react";
import { useKeys, useTitle } from "../lib/app.jsx";
import { api, mem, usePoll } from "../lib/api.js";
import { ask, toast } from "../lib/toast.js";
import Monitor from "./live/Monitor.jsx";
import Muc from "./live/Muc.jsx";
import { KqNghe, NutNghe, useNghe } from "./live/Nghe.jsx";
import { batNen, boMan, CAM, chieuIpad, chieuMan, coIpad, connect, devices, docNen, feed, IPAD, khung, MIC, moLaiCam, moLaiMic, suaHaiTai, lechTai, NAME, NHAC, PROP, SCENES, SCR, setCam, setup } from "./live/obs.js";
import { BinhLuan, Chen, ChuongTrinh, Dest, hms, ManHinh, MayQuay, num, PhanNay, TheBuoi, ThietBi, VuaXong } from "./live/Panels.jsx";
import BatDau from "./live/BatDau.jsx";
import Noi, { useNoi } from "./live/Noi.jsx";
import Dai from "./live/Dai.jsx";
import useBrain from "./live/useBrain.js";
import "./live.css";

const VIEW = [["full", "Đầy đủ"], ["safe", "Vùng an toàn"], ["phone", "Cỡ điện thoại"]];
const MODE = [["tay", "Tự bấm", "Bạn tự chọn mọi cảnh"], ["goi", "Gợi ý", "Máy nhắc lúc nào nên đổi cảnh, bạn bấm mới đổi"], ["tu", "Tự chuyển", "Máy tự đổi giữa mặt và màn hình. Bạn bấm tay thì máy nhường 30 giây"]];
// Chạy ngoài trình duyệt: tools/live_phim.swift
// Anh dùng bàn phím Windows gắn vào Mac: Ctrl = ⌃, Alt = ⌥ (phím Windows là ⌘)
const PHIM = [...SCENES.map((x, i) => ["Ctrl + " + (i + 1), `Lên hình cảnh ${x.name}`]), ["Ctrl + 7", "Tắt / bật micro"], ["Ctrl + 8", "Sang phần tiếp theo"], ["Ctrl + 9", "Lưu đoạn hay để cắt clip"], ["Ctrl + 0", "Che hình, tắt tiếng"], ["Ctrl + Alt + D", "Hiện lời mời 14 giây"]];
const typing = e => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
const gb = h => h * .45;   // 1 Mbps chạy 1 giờ = 0,45 GB
const giay = () => performance.now() / 1000;

export default function Live() {
  useTitle("Bàn live");
  useKeys("Bàn live", [["1 … 6", "Đưa cảnh vào ô Sắp lên hình"], ["Enter", "Đưa cảnh đó lên hình"], ["7", "Tắt / bật micro"], ["8", "Sang phần tiếp theo"], ["9", "Lưu đoạn hay"]]);
  useKeys("Bàn live, bấm ở ứng dụng nào cũng ăn", PHIM);
  const [s, setS] = useState(null), [busy, setBusy] = useState(""), [fail, setFail] = useState("");
  const [obs, setObs] = useState(null), [prog, setProg] = useState(""), [next, setNext] = useState(""), [mute, setMute] = useState(false), [sysMute, setSysMute] = useState(true), [ipMute, setIpMute] = useState(true), [vol, setVol] = useState(0), [devs, setDevs] = useState(null), [scr, setScr] = useState([]);
  const [stat, setStat] = useState({}), [rec, setRec] = useState(false), [pic, setPic] = useState(""), [thumb, setThumb] = useState({}), [micSeen, setMicSeen] = useState(false), [lech, setLech] = useState(0), [nhac, setNhac] = useState(null), [nen, setNen] = useState(false), [mayKeu, setMayKeu] = useState(false), [boQuaKeu, setBoQuaKeu] = useState(false);
  const [view, setView] = useState(() => VIEW.some(x => x[0] === mem("rr-live-view")) ? mem("rr-live-view") : "full"), [q, setQ] = useState("");
  const [mode, setMode] = useState(() => MODE.some(x => x[0] === mem("rr-live-mode")) ? mem("rr-live-mode") : "goi"), [tuGhi, setTuGhi] = useState(() => mem("rr-live-ghi") !== "0");
  const [thuOn, setThuOn] = useState(false), [boQuaTrung, setBoQuaTrung] = useState(() => mem("rr-live-trung") === "1");   // anh cố ý để bàn trên màn được chiếu thì cho tắt nhắc
  const than = useRef(null), dau = () => than.current && than.current.scrollTo({ top: 0, behavior: "smooth" });   // ngăn bên là 1 cột, không chia tab (anh chốt 22/12/2026)
  const [dock, setDock0] = useState(() => mem("rr-live-dock") !== "0"), setDock = v => { setDock0(v); mem("rr-live-dock", v ? "1" : "0"); };
  const [rong, setRong] = useState(() => Math.min(640, Math.max(300, +mem("rr-live-rong") || 380)));
  const meter = useRef(null), meter2 = useRef(null), meterM = useRef(null), dinhM = useRef({ db: -60, keu: 0, im: 0 }), doNghe = useRef(null), ipOnR = useRef(false), thu = useRef(null), peak = useRef({ db: -60, hold: -60, at: 0, seen: 0, lech: 0 }), trying = useRef(false), closing = useRef(false), c = useRef(null), noi = useRef(-99), tay = useRef(-99), hen = useRef(0);
  const skew = useRef(0), hist = useRef([]);
  const take = r => { if (r && !r.error) { if (r.now) skew.current = r.now - Date.now() / 1000; setS(r); } };
  const noiCs = useNoi();   // cửa sổ nổi
  usePoll(async () => take(await api("/api/live_status")), 1000, true, !!noiCs.w);
  const act = useCallback(async (a, b = {}) => {
    const nhe = /^live_(step|over|mark|show|rec|seen)$/.test(a); if (!nhe) setBusy(a);   // việc nội dung không khoá nút Dừng phát
    const r = await api("/api/" + a, b); if (!nhe) setBusy(""); if (r.error) { toast(r.error, { err: true }); return null; }
    if (r.dests) take(r); else if (r.beats) setS(x => x && { ...x, show: r, last: r.last ? x.last : null }); return r; }, []);
  const obsDo = useCallback(async (t, d) => { try { return await c.current.call(t, d); } catch (e) { toast(e.message, { err: true }); return null; } }, []);

  const sync = async (k, sc) => {
    const l = await k.call("GetSceneList"); setProg(l.currentProgramSceneName); setNext(l.currentPreviewSceneName || "");
    setMute((await k.call("GetInputMute", { inputName: MIC })).inputMuted); setSysMute((await k.call("GetInputMute", { inputName: SCR })).inputMuted); setVol((await k.call("GetInputVolume", { inputName: MIC })).inputVolumeDb);
    k.call("GetInputMute", { inputName: IPAD }).then(r => setIpMute(r.inputMuted), () => {});
    k.call("GetInputMute", { inputName: NHAC }).then(r => setNhac(!r.inputMuted), () => setNhac(null));
    setRec((await k.call("GetRecordStatus")).outputActive); setScr(sc); setDevs(await devices(k, sc));
  };
  const onEv = useCallback((t, d) => {
    if (t === "CurrentProgramSceneChanged") setProg(d.sceneName);
    else if (t === "CustomEvent" && d.phim) tay.current = giay();   // bấm phím ⌃⌥ thì đạo diễn cũng nhường như bấm tay
    else if (t === "CurrentPreviewSceneChanged") setNext(d.sceneName);
    else if (t === "InputMuteStateChanged" && d.inputName === MIC) setMute(d.inputMuted);
    else if (t === "InputMuteStateChanged" && d.inputName === SCR) setSysMute(d.inputMuted);
    else if (t === "InputMuteStateChanged" && d.inputName === IPAD) setIpMute(d.inputMuted);
    else if (t === "InputMuteStateChanged" && d.inputName === NHAC) setNhac(!d.inputMuted);
    else if (t === "InputVolumeChanged" && d.inputName === MIC) setVol(d.inputVolumeDb);
    else if (t === "RecordStateChanged") { setRec(d.outputActive); if (d.outputState === "OBS_WEBSOCKET_OUTPUT_STARTED") api("/api/live_ghi", {}); if (d.outputState === "OBS_WEBSOCKET_OUTPUT_STOPPED" && d.outputPath) { api("/api/live_rec", { path: d.outputPath }); toast("Đã lưu bản ghi: " + d.outputPath.split("/").pop(), { ms: 8000 }); } }
    else if (t === "InputVolumeMeters") {
      doNghe.current && doNghe.current(d.inputs || []);
      // Tiếng màn hình đo TRƯỚC nút tắt: tắt rồi vẫn thấy máy đang kêu, để biết khách đang lỡ gì
      const mm = (d.inputs || []).find(x => x.inputName === (ipOnR.current ? IPAD : SCR)), pm = mm ? Math.max(0, ...mm.inputLevelsMul.map(x => x[2] || 0)) : 0, dm = dinhM.current; dm.db = Math.max(pm > 0 ? Math.max(-60, 20 * Math.log10(pm)) : -60, dm.db - 1.5);
      if (meterM.current) { meterM.current.style.setProperty("--v", (dm.db + 60) / 60); meterM.current.style.setProperty("--h", (dm.db + 60) / 60); meterM.current.dataset.z = dm.db < -50 ? "low" : "ok"; }
      if (dm.db > -45) { dm.im = 0; if (++dm.keu === 60) setMayKeu(true); } else if (++dm.im === 100) { dm.keu = 0; setMayKeu(false); }
      const m = (d.inputs || []).find(x => x.inputName === MIC), lv = m && m.inputLevelsMul.length ? Math.max(...m.inputLevelsMul.map(x => x[1] || 0)) : 0;
      const db = lv > 0 ? Math.max(-60, 20 * Math.log10(lv)) : -60, p = peak.current, now = performance.now();
      p.db = Math.max(db, p.db - 1.5); if (db > p.hold || now - p.at > 1500) { p.hold = db; p.at = now; }
      const lt = m ? lechTai(m.inputLevelsMul) : null;   // đủ khoảng 1 giây có tiếng mà vẫn 1 tai thì mới báo
      if (lt === 0) { p.lech = 0; setLech(0); } else if (lt && ++p.lech === 20) setLech(lt);
      if (db > -35) { noi.current = now / 1000; if (++p.seen === 6) setMicSeen(true); }
      for (const e of [meter.current, meter2.current]) if (e) { e.style.setProperty("--v", (p.db + 60) / 60); e.style.setProperty("--h", (p.hold + 60) / 60); const z = p.hold > -3 ? "hot" : p.hold < -30 ? "low" : "ok"; if (e.dataset.z !== z) e.dataset.z = z; }
    } else if (t === "Closed") { c.current = null; setObs(null); setPic(""); setThumb({}); setMicSeen(false); setLech(0); peak.current.seen = peak.current.lech = 0; }
  }, []);

  // Nối OBS: khi bàn đã mở mà trang chưa nối (kể cả sau khi tải lại trang, đang live cũng nối lại được)
  const want = !!(s && s.relay && s.obs), tep = s && s.nhac ? s.nhac.file : "";
  useEffect(() => {
    if (!want || obs || trying.current || closing.current || fail) return;
    let off = false; trying.current = true;
    (async () => {
      let k, err;
      for (let i = 0; i < (s.moi ? 300 : 30) && !off; i++) { try { k = await connect(s.ws_port, async a => { const r = await api("/api/live_auth", a); if (r.error) throw new Error(r.error); return r.auth; }, onEv); break; } catch (e) { err = e; await new Promise(r => setTimeout(r, 1000)); } }
      try {
        if (!k) throw err || new Error("Không nối được OBS");
        const sc = (await api("/api/live_screens", {})).list || [];
        for (let i = 0; ; i++) { try { await k.call("GetVersion"); await setup(k, "http://127.0.0.1:8765", sc, tep, setBusy, s.mat, s.show.cam); break; } catch (e) { if (e.code !== 207 || i > 20) throw e; await new Promise(r => setTimeout(r, 500)); } }   // 207 = OBS đang khởi động
        await feed(k); await sync(k, sc); c.current = k; api("/api/live_obs", { hide: 1 }); setObs(k); setBusy("");
      } catch (e) { if (k) k.close(); setBusy(""); if (!off) setFail(e.message); }
      trying.current = false;
    })();
    return () => { off = true; };
  }, [want, obs, fail]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => c.current && c.current.close(), []);

  const canh = SCENES, liveNow = !!(s && s.live);
  // Đổi thẳng 1 cảnh lên hình (đạo diễn, nút trên dải nhắc). Không đụng ô Kế tiếp: anh có thể đang chọn sẵn cảnh khác ở đó.
  const toi = useCallback(async n => { await obsDo("SetCurrentProgramScene", { sceneName: n }); }, [obsDo]);
  const ipOn = !!(s && s.show.cam.ip), [doiIp, setDoiIp] = useState(false), [ipBoQua, setIpBoQua] = useState(false), tiengMay = ipOn ? ipMute : sysMute;   // đang chiếu iPad cắm dây
  const brain = useBrain({ obs, prog, mode, noi, tay, onCut: g => toi(g[0]), ip: ipOn });

  // Tiếng màn hình (23/12/2026)
  const [volMan, setVolMan] = useState(0), tiengMan = () => obsDo("ToggleInputMute", { inputName: ipOn ? IPAD : SCR });
  useEffect(() => { if (obs) obs.call("GetInputVolume", { inputName: ipOn ? IPAD : SCR }).then(r => setVolMan(r.inputVolumeDb), () => {}); }, [obs, ipOn]);
  const nghe = useNghe({ obs, prog, live: liveNow, mute, man: !tiengMay, nen: !!nen, toi }); doNghe.current = nghe.do_; ipOnR.current = ipOn;
  // Nhạc nền khi nói (23/12/2026)
  useEffect(() => { if (obs && nhac !== null) docNen(obs).then(setNen, () => {}); }, [obs, nhac !== null]);   // eslint-disable-line react-hooks/exhaustive-deps
  const doiNen = async () => { const v = !(nhac && nen); setNen(v); try { await batNen(c.current, v); } catch (e) { setNen(!v); toast(e.message, { err: true }); } };

  // Ô Kế tiếp ~8 hình/giây, dải cảnh 3 giây 1 vòng. Tab ẩn thì nghỉ cho nhẹ máy.
  useEffect(() => { if (!obs || !next) return; let on = true;
    (async () => { while (on) { if (!document.hidden) try { const r = await obs.call("GetSourceScreenshot", { sourceName: next, imageFormat: "jpg", imageWidth: 640, imageHeight: 360, imageCompressionQuality: 75 }); on && setPic(r.imageData); } catch {} await new Promise(r => setTimeout(r, 110)); } })();
    return () => { on = false; }; }, [obs, next]);
  useEffect(() => { if (!obs) return; let on = true;
    (async () => { while (on) { for (const x of SCENES.filter(y => !y.card)) { if (!on || (document.hidden && !noiCs.w)) break; try { const r = await obs.call("GetSourceScreenshot", { sourceName: x.name, imageFormat: "jpg", imageWidth: 240, imageHeight: 135, imageCompressionQuality: 60 }); on && setThumb(t => ({ ...t, [x.name]: r.imageData })); } catch {} } await new Promise(r => setTimeout(r, 3000)); } })();
    return () => { on = false; }; }, [obs, noiCs.w]);
  usePoll(async () => { if (!c.current) return; try { const [a, b] = await Promise.all([c.current.call("GetStats"), c.current.call("GetStreamStatus")]); const h = hist.current, n = [b.outputSkippedFrames + a.renderSkippedFrames, b.outputTotalFrames]; if (h.length && n[1] < h[h.length - 1][1]) h.length = 0; h.push(n); if (h.length > 60) h.shift(); setStat({ cpu: a.cpuUsage, fps: a.activeFps, skip: n[0] - h[0][0], total: n[1] - h[0][1] }); } catch {} }, 1000, !!obs);
  // Tự gửi lại hình (22/12/2026): bàn mở mà trạm không có hình quá 8 giây thì phát lại luồng vào trạm, 20 giây thử 1 lần
  const ready = !!(s && s.ready), chuaHinh = useRef(0);
  useEffect(() => { if (!obs || ready) { chuaHinh.current = 0; return; } chuaHinh.current = Date.now(); const t = setInterval(() => { if (Date.now() - chuaHinh.current > 8000 && c.current) { chuaHinh.current = Date.now() + 12000; feed(c.current, true).catch(() => {}); } }, 2000); return () => clearInterval(t); }, [obs, ready]);
  // Ổ sắp đầy thì tự dừng GHI, buổi phát vẫn chạy: đầy ổ là cả máy đứng
  const free = s ? s.free_gb : 99;
  useEffect(() => { if (rec && free < 2.5 && c.current) { c.current.call("StopRecord").catch(() => {}); toast("Ổ còn dưới 2,5 GB nên máy đã dừng ghi, file đã lưu. Đang live thì vẫn phát bình thường.", { ms: 15000 }); } }, [rec, free]);

  // Sổ buổi ghi phải khớp với OBS: bấm ghi / dừng thẳng trong OBS, hoặc OBS tắt giữa chừng, thì 6 giây sau tự chỉnh lại
  const ghiTu = s ? s.show.ghi : 0;
  useEffect(() => { if (!obs || !s || s.live || rec === !!ghiTu) return; const t = setTimeout(() => api(rec ? "/api/live_ghi" : "/api/live_rec", {}), 6000); return () => clearTimeout(t); }, [obs, rec, ghiTu, !!(s && s.live)]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Cắm / rút màn hình lúc bàn đang mở
  usePoll(async () => { const l = (await api("/api/live_screens", {})).list; if (l && JSON.stringify(l) !== JSON.stringify(scr)) { setScr(l); setDevs(x => x && { ...x, [SCR]: { ...x[SCR], list: l } }); } }, 5000, !!obs);
  // Đổi giữa màn hình ngang và dọc thì xếp lại cảnh Màn hình + mặt đúng 1 lần; anh kéo tay trong OBS sau đó vẫn giữ nguyên
  const manCur = devs ? scr.find(x => x[0] === devs[SCR].cur) : null, [ipDoc, setIpDoc] = useState(null), doc = ipOn ? ipDoc : manCur && manCur[2] ? manCur[2][3] > manCur[2][2] : null, docCu = s ? !!s.show.cam.doc : null;
  useEffect(() => { if (!obs || doc === null || docCu === null || doc === docCu) return; const cam = { ...s.show.cam, doc }; khung(obs, cam).then(() => act("live_show", { cam }), e => toast(e.message, { err: true })); }, [obs, doc, docCu]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Màn hình đổi cỡ, vừa có hình: mặt nạ bo góc vẽ lại theo cỡ mới (không đổi thì không làm gì)
  usePoll(async () => { try { await boMan(c.current, s.show.cam); } catch {} }, 1000, !!(obs && s), true);
  // Xoay iPad giữa buổi: hình đổi khổ thì bố cục tự xếp lại
  // Đang chọn iPad mà không có hình (mở bàn sớm hơn lúc máy nhận iPad, vừa cắm lại dây): tự mở lại
  const ipMat0 = useRef(0);
  usePoll(async () => { try { const k = await coIpad(c.current); if (k) { ipMat0.current = 0; return setIpDoc(k[1] > k[0]); }
    if (++ipMat0.current < 2 || !brain.ipads[0]) return; ipMat0.current = -8; const cu = devs && devs[IPAD].cur, id = (brain.ipads.find(y => y[0] === cu) || brain.ipads[0])[0];
    const h = await chieuIpad(c.current, id); await khung(c.current, { ...s.show.cam, doc: h[1] > h[0] });   // hình đang phát là bản sao của cảnh: không đẩy lại thì khách vẫn thấy màn hình cũ
    setDevs(y => y && ({ ...y, [IPAD]: { cur: id } })); } catch {} }, 1200, !!obs && ipOn, true);

  const pick = useCallback(n => { tay.current = giay(); return obsDo("SetCurrentPreviewScene", { sceneName: n }); }, [obsDo]);
  const cut = useCallback(() => { tay.current = giay(); return obsDo("TriggerStudioModeTransition"); }, [obsDo]);
  const mic = useCallback(() => obsDo("ToggleInputMute", { inputName: MIC }), [obsDo]);
  const cheGap = useCallback(async () => { tay.current = giay(); await obsDo("SetInputMute", { inputName: MIC, inputMuted: true }); await obsDo("SetCurrentProgramScene", { sceneName: "Nghỉ" }); }, [obsDo]);
  const step = useCallback(i => act("live_step", { i }), [act]);
  const hay = useCallback(async () => { if (await act("live_mark")) toast("Đã đánh dấu đoạn hay", { action: ["Bỏ", () => act("live_mark", { undo: 1 })], ms: 4000 }); }, [act]);
  const i = s ? s.show.i : -1, nB = s ? s.show.beats.length : 0;
  useEffect(() => { if (!obs) return; const k = e => { if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector("[role=dialog],dialog[open]")) return;
    const n = +e.key, z = e.key.toLowerCase(), l = SCENES; if (n >= 1 && n <= l.length) { e.preventDefault(); pick(l[n - 1].name); } else if (e.key === "Enter" && (e.target.closest(".scenes") || !e.target.closest("button,a,summary"))) { e.preventDefault(); cut(); }
    else if (z === "m" || z === "7") mic(); else if ((z === "n" || z === "8") && i + 1 < nB) step(i + 1); else if ((z === "k" || z === "9") && (liveNow || rec)) hay(); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [obs, pick, cut, mic, step, hay, i, nB, liveNow, rec]);
  useEffect(() => { if (!liveNow && !rec) return; const b = e => { e.preventDefault(); }; addEventListener("beforeunload", b); return () => removeEventListener("beforeunload", b); }, [liveNow, rec]);

  if (!s) return <div className="pg-live"><p className="load">Đang mở bàn live…</p></div>;

  const openDesk = async () => { setFail(""); closing.current = false; await act("live_open", { quality: q || s.quality }); };
  if (!obs || !devs) return <><BatDau s={s} fail={fail} mid={want && !fail} busy={busy} mo={openDesk} act={act} liveNow={liveNow}>
    {!s.obs && <div className="seg" role="group" aria-label="Chất lượng">{[["1080", "1080p · 6 Mbps"], ["720", "720p · 4 Mbps"]].map(([k, l]) => <button key={k} type="button" aria-pressed={(q || s.quality) === k} onClick={() => setQ(k)}>{l}</button>)}</div>}
    <p className="mo">OBS chạy ngầm với bộ cảnh riêng “{NAME}”. Cảnh bạn đang dùng để quay không bị đụng tới.</p>
  </BatDau>{s.last && <div className="pg-live truoc sau"><VuaXong x={s.last} act={act} /></div>}</>;

  const now = Date.now() / 1000 + skew.current, show = s.show, on = s.dests.filter(d => d.on && d.key), need = s.need * Math.max(1, on.length), up = s.net.up;
  const ghiDuoc = Math.max(0, (s.free_gb - 3.5) / gb(s.need)), lost = stat.total ? stat.skip / stat.total * 100 : 0;
  // Ghi vào máy, có live hay không đều được (24/12/2026). Còn ghi được bao lâu: tới lúc ổ còn 2,5 GB là tự dừng
  const chiGhi = rec && !liveNow, conGhi = Math.max(0, (s.free_gb - 2.5) / gb(s.need)) * 60, chuCon = conGhi < 90 ? ` · ổ đủ ${Math.floor(conGhi)} phút nữa` : "";
  const bamGhi = () => { if (!rec && s.free_gb < 4) return toast(`Ổ chỉ còn ${num(s.free_gb)} GB, không đủ để ghi an toàn`, { err: true }); obsDo(rec ? "StopRecord" : "StartRecord"); };
  const setOn = async (d, v) => { if (!liveNow) return act("live_key", { id: d.id, on: v });
    const ids = s.dests.filter(x => x.id === d.id ? v : x.live).map(x => x.id);
    if (!ids.length) return goStop();
    if (await ask({ title: v ? `Phát thêm sang ${d.name}?` : `Ngừng phát ${d.name}?`, html: "Nơi phát còn lại vẫn chạy bình thường.", yes: v ? "Phát thêm" : "Ngừng", no: "Huỷ", danger: !v })) act("live_go", { ids }); };
  const setDev = async (n, v) => { if (await obsDo("SetInputSettings", { inputName: n, inputSettings: { [PROP[n]]: v } })) setDevs(x => ({ ...x, [n]: { ...x[n], cur: v } })); };
  const doiCam = async cam => { setS(x => ({ ...x, show: { ...x.show, cam } })); await act("live_show", { cam }); await khung(c.current, cam); };
  const ipCur = ipOn ? devs[IPAD].cur : "", ipMat = ipOn && brain.ipadXem && !brain.ipads.some(x => x[0] === ipCur);
  const chonIp = async id => { setDoiIp(true); try { const k = await chieuIpad(c.current, id, id === ipCur), d = k[1] > k[0]; setDevs(x => ({ ...x, [IPAD]: { cur: id } })); setIpDoc(d); await doiCam({ ...show.cam, ip: true, doc: d }); } catch (e) { toast(e.message, { err: true, ms: 9000 }); } setDoiIp(false); };
  const chonMan = async v => { if (v !== devs[SCR].cur) await setDev(SCR, v); if (!ipOn) return; const m = (scr.find(x => x[0] === v) || [])[2]; try { await chieuMan(c.current); await doiCam({ ...show.cam, ip: false, doc: !!m && m[3] > m[2] }); } catch (e) { toast(e.message, { err: true }); } };
  const chonMay = async v => { try { await setCam(c.current, v, devs); setDevs(await devices(c.current, scr)); if (Object.keys(show.cam).length) setTimeout(() => c.current && khung(c.current, show.cam).catch(() => {}), 1500); } catch (e) { toast(e.message, { err: true }); } };
  // Kiểm tra thiết bị (22/12/2026): làm mới micro / máy quay khi cắm giữa buổi, phát tiếng thử cho tai nghe
  const micDs = brain.mics.length ? brain.mics : devs[MIC].list, micCur = devs[MIC].cur, micTen = (micDs.find(x => x[0] === micCur) || [])[1];
  const lamMoiMic = async v => { const d = v ?? micCur; try { await moLaiMic(c.current, d); setDevs(x => ({ ...x, [MIC]: { ...x[MIC], cur: d } })); setMicSeen(false); setLech(0); peak.current.seen = peak.current.lech = 0; if (mute) await obsDo("SetInputMute", { inputName: MIC, inputMuted: false }); toast(`Đã mở lại micro${(micDs.find(x => x[0] === d) || [])[1] ? ": " + micDs.find(x => x[0] === d)[1] : ""}. Nói thử, thanh tiếng phải nhảy.`); } catch (e) { toast(e.message, { err: true }); } };
  const haiTai = async () => { try { await suaHaiTai(c.current, lech); setLech(0); peak.current.lech = 0; toast("Đã đưa tiếng ra cả 2 tai. Giữ nguyên máy phát mic đang đeo; nếu đổi thì bấm Làm mới micro.", { ms: 8000 }); } catch (e) { toast(e.message, { err: true }); } };
  const lamMoiCam = async () => { try { toast("Đang mở lại máy quay…"); await moLaiCam(c.current, devs); toast("Đã mở lại máy quay"); } catch (e) { toast(e.message, { err: true }); } };
  // Nghe thử micro bằng trình duyệt: OBS chỉ đo tiếng khi cảnh đang phát có micro (Chờ, Nghỉ, Kết thì không), nên đo thẳng thiết bị cùng tên
  const thuMic = async () => {
    if (thu.current) { thu.current(); return; }
    try {
      const tim = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audioinput");
      let ds = await tim(); if (!ds.some(d => d.label)) { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); ds = await tim(); }
      const ten = (micTen || "").toLowerCase(), d = ds.find(x => ten && x.label.toLowerCase().includes(ten)) || ds.find(x => x.deviceId === "default");
      const st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: d ? { exact: d.deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const a = new AudioContext(), an = a.createAnalyser(); an.fftSize = 1024; a.createMediaStreamSource(st).connect(an); const buf = new Float32Array(an.fftSize); let on = true, hold = -60, at = 0;
      const ve = () => { if (!on) return; an.getFloatTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v)); const db = m > 0 ? Math.max(-60, 20 * Math.log10(m)) : -60, now = performance.now(); if (db > hold || now - at > 1500) { hold = db; at = now; }
        const e = meter2.current; if (e) { e.style.setProperty("--v", (db + 60) / 60); e.style.setProperty("--h", (hold + 60) / 60); e.dataset.z = hold > -3 ? "hot" : hold < -30 ? "low" : "ok"; } if (db > -35) setMicSeen(true); requestAnimationFrame(ve); };
      const tat = () => { on = false; st.getTracks().forEach(t => t.stop()); a.close(); thu.current = null; setThuOn(false); clearTimeout(hh); };
      const hh = setTimeout(tat, 30000); thu.current = tat; setThuOn(d ? d.label : "micro mặc định"); ve();
    } catch (e) { toast("Trình duyệt chưa được dùng micro: " + e.message, { err: true }); }
  };
  const phatThu = () => { try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 660; g.gain.setValueAtTime(0, a.currentTime); g.gain.linearRampToValueAtTime(.25, a.currentTime + .05);
    for (const [t, f] of [[0, 660], [.35, 880], [.7, 990]]) o.frequency.setValueAtTime(f, a.currentTime + t); g.gain.linearRampToValueAtTime(0, a.currentTime + 1.1); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 1.15); o.onended = () => a.close(); } catch { toast("Trình duyệt chặn phát tiếng", { err: true }); } };
  const chinh = k => { const cam = { ...show.cam, ...k }; setS(x => ({ ...x, show: { ...x.show, cam } })); clearTimeout(hen.current); hen.current = setTimeout(() => { act("live_show", { cam }); c.current && khung(c.current, cam).catch(e => toast(e.message, { err: true })); }, 120); };

  // Bàn nằm trên đúng màn hình đang chiếu → người xem thấy bàn live lồng vào nhau
  const man = ipOn ? null : scr.find(x => x[0] === devs[SCR].cur), gx = window.screenX + window.outerWidth / 2, gy = window.screenY + window.outerHeight / 2;
  const trung = man && man[2] && gx >= man[2][0] && gx < man[2][0] + man[2][2] && gy >= man[2][1] && gy < man[2][1] + man[2][3], khac = scr.filter(x => man && x[0] !== man[0]);
  const cx = SCENES.find(x => x.name === prog) || {}, hongLive = s.dests.filter(d => d.live && d.state !== "forwarding"), yeu = s.dests.find(d => d.live && d.state === "forwarding" && now - s.since > 20 && d.mbps < s.need * .7);
  // Chỉ nói chuyện quan trọng nhất trước; xử lý xong thì tới chuyện sau. [mức, câu, [nút, việc]…]
  const bao = [
    hongLive.length && ["do", `${hongLive.map(d => d.name).join(" và ")} đang mất kết nối, máy tự nối lại. Lặp lại mãi thì kiểm tra khoá.`],
    brain.goi && brain.goi[2] && ["do", `Máy quay đang lên hình bị mất hình.`, [`Sang ${brain.goi[0]}`, () => toi(brain.goi[0])]],
    chiGhi && cx.card && ["vang", `Đang ghi cảnh ${prog}, micro tắt, chưa có mặt bạn trong hình.`, ["Sang Màn hình + mặt", () => toi("Màn hình + mặt")], ["Sang Mặt", () => toi("Mặt")]],
    (liveNow || rec) && cx.mic && mute && ["vang", liveNow ? "Micro đang tắt, người xem không nghe bạn nói." : "Micro đang tắt, bản ghi không có tiếng bạn.", ["Bật micro", mic]],
    lech > 0 && !mute && ["do", `Người xem chỉ nghe được tai ${lech === 1 ? "trái" : "phải"}.`, ["Sửa ra 2 tai", haiTai]],
    micCur && micCur !== "default" && brain.mics.length > 0 && !brain.mics.some(x => x[0] === micCur) && ["do", "Micro đang chọn đã rút ra.", ...brain.mics.slice(0, 2).map(x => [`Dùng ${x[1]}`, () => lamMoiMic(x[0])])],
    brain.moiMic.length && ["xanh", `Vừa cắm micro ${brain.moiMic[0][1]}.`, ["Dùng micro này", () => { lamMoiMic(brain.moiMic[0][0]); brain.boQuaMic(); }], ["Bỏ qua", brain.boQuaMic]],
    (liveNow || rec) && cx.mic && !mute && giay() - Math.max(noi.current, 0) > 30 && now - (liveNow ? s.since : show.ghi || now) > 30 && ["vang", "30 giây rồi micro không có tiếng.", ["Làm mới micro", () => lamMoiMic()], ["Kiểm tra", () => { setDock(true); setTimeout(dau, 50); }]],
    yeu && ["vang", `Đường lên ${yeu.name} chỉ còn ${num(yeu.mbps.toFixed(1))} Mbps. Tắt bớt tải xuống, tải lên trong nhà.`],
    liveNow && lost > 1 && ["vang", `Đang rớt ${num(lost.toFixed(1))}% hình. Đóng bớt ứng dụng nặng; buổi sau chọn 720p.`],
    liveNow && cx.scr && tiengMay && !nghe.tam && mayKeu && !boQuaKeu && ["xanh", `${ipOn ? "iPad" : "Máy"} đang phát tiếng mà khách không nghe.`, ["Cho khách nghe", tiengMan], ["Không cần", () => setBoQuaKeu(true)]],
    ipMat && ["do", "iPad đã rút dây, khách không thấy gì mới. Cắm lại, hoặc:", scr[0] && [`Chiếu ${scr[0][1].split(" · ")[0]}`, () => chonMan(scr[0][0])]],
    !ipOn && !ipBoQua && brain.ipads.length > 0 && ["xanh", doiIp ? "Đang mở hình iPad…" : `${brain.ipads[0][1]} đang cắm dây.`, ["Chiếu iPad", () => chonIp(brain.ipads[0][0])], ["Bỏ qua", () => setIpBoQua(true)]],
    brain.moi.length && ["xanh", `Vừa cắm ${brain.moi[0][1]}.`, ["Dùng máy này", () => { chonMay(brain.moi[0][0]); brain.boQua(); }], ["Bỏ qua", brain.boQua]],
    trung && (cx.scr || !liveNow) && !boQuaTrung && ["vang", "Bàn live đang nằm trên màn hình được chiếu, người xem sẽ thấy bàn lồng vào nhau. Kéo cửa sổ này sang màn hình khác" + (khac.length ? ", hoặc:" : "."), khac[0] && [`Chiếu ${khac[0][1].split(" · ")[0]}`, () => chonMan(khac[0][0])], ["Ẩn nhắc này", () => { setBoQuaTrung(true); mem("rr-live-trung", "1"); }]],
    liveNow && tuGhi && !rec && ghiDuoc >= .5 && now - s.since > 15 && ["vang", "Buổi live đang không được ghi vào máy.", ["Ghi tiếp", () => obsDo("StartRecord")], ["Không cần ghi", () => { setTuGhi(false); mem("rr-live-ghi", "0"); }]],
    rec && s.free_gb < 4 && ["vang", `Ổ còn ${num(s.free_gb)} GB, còn 2,5 GB máy sẽ tự dừng ghi.`],
  ].filter(Boolean);
  const checks = [
    [s.ready && s.h, s.ready ? `Hình ${s.h}p · ${num(s.mbps.toFixed(1))} Mbps` : "Chưa có hình từ OBS", 1],
    [!Object.values(brain.cams).some(x => x.st !== "ok"), Object.values(brain.cams).some(x => x.st !== "ok") ? "Máy quay không lên hình" : "Máy quay có hình"],
    [micSeen && !mute && !lech, mute ? "Micro đang tắt" : lech ? "Micro chỉ ra 1 tai" : micSeen ? "Micro có tiếng" : "Nói thử vài câu ở cảnh có micro", 0, lech > 0 && !mute && ["Sửa", haiTai]],
    [on.length, on.length ? `Sẽ phát: ${on.map(d => d.name).join(" + ")}` : "Chưa có nơi phát nào có khoá", 1],
    [s.net.state === "done" && up >= need * 1.3, s.net.state === "run" ? "Đang đo mạng…" : s.net.state === "done" ? `Tải lên ${num(up)} Mbps, cần ${num((need * 1.3).toFixed(0))}` : s.net.state === "err" ? "Không đo được mạng" : "Chưa đo mạng", 0, s.net.state !== "run" && ["Đo", () => act("live_net")]],
    [tuGhi && ghiDuoc >= .5, !tuGhi ? "Không ghi vào máy, sau live sẽ không tự cắt clip" : ghiDuoc < .5 ? `Ổ còn ${num(s.free_gb)} GB, không đủ để ghi` : `Tự ghi khi lên sóng, đủ khoảng ${hms(ghiDuoc * 3600).replace(/:\d\d$/, "").replace(":", " giờ ")}${ghiDuoc < 1 ? " phút" : ""}`, 0, [tuGhi ? "Không ghi" : "Tự ghi", () => { setTuGhi(!tuGhi); mem("rr-live-ghi", tuGhi ? "0" : "1"); }]],
  ];
  const thieu = checks.filter(x => !x[0]);
  const goLive = async () => { const bad = checks.slice(0, 5).filter(x => !x[0] && !x[2]).map(x => x[1]);
    const names = on.map(d => d.name).join(" và "), div = document.createElement("i"); div.textContent = prog;
    if (!await ask({ title: `Lên sóng ${names}?`, html: `Cảnh lên đầu tiên: <b>${div.innerHTML}</b>.${bad.length ? `<br><br>Chưa ổn: ${bad.join("; ")}.` : ""}${on.some(d => d.id === "facebook") ? "<br><br>Facebook có thể chờ bạn bấm thêm nút Phát trực tiếp trong Live Producer." : ""}`, yes: "Lên sóng", no: "Chưa" })) return;
    noiCs.mo();   // phải mở ngay trong cú bấm, chờ thêm là Chrome chặn
    if (!await act("live_go", { ids: on.map(d => d.id) })) return noiCs.dong(); dau(); hist.current.length = 0;
    if (tuGhi && ghiDuoc >= .5 && !rec) obsDo("StartRecord"); };
  const goStop = async () => { if (!await ask({ title: "Dừng phát ở mọi nơi?", html: "Người xem sẽ thấy buổi live kết thúc. Bàn vẫn mở để bạn xem hình.", yes: "Dừng phát", no: "Phát tiếp", danger: true })) return;
    if (await act("live_stop")) { noiCs.dong(); if (rec) obsDo("StopRecord"); } };
  const close = async () => { if (rec) return toast("Đang ghi vào máy, bạn dừng ghi trước đã"); closing.current = true; const k = c.current;
    try { await k.call("StopStream"); } catch {}
    // Luồng còn chạy mà tắt thì OBS hiện hộp hỏi lại ở cửa sổ đang ẩn rồi đứng chờ (gặp 21/12/2026)
    for (let n = 0; n < 50; n++) { try { if (!(await k.call("GetStreamStatus")).outputActive) break; } catch { break; } await new Promise(r => setTimeout(r, 100)); }
    if (!await act("live_close")) { closing.current = false; return; }
    noiCs.dong(); k.close(); onEv("Closed"); toast("Đã đóng bàn. OBS trở lại bộ cảnh cũ của bạn.", { ms: 5000 }); };
  const b0 = bao[0], goi = brain.goi && !brain.goi[2] ? brain.goi : null;
  const noiPhat = <section><h2>Nơi phát</h2>{s.dests.map(d => <Dest key={d.id} d={d} live={liveNow} ready={s.ready} busy={!!busy} act={act} setOn={setOn} />)}</section>;

  const noiX = noiCs.w && noiCs.w.screenX + noiCs.w.outerWidth / 2, noiY = noiCs.w && noiCs.w.screenY + noiCs.w.outerHeight / 2;
  const noiTrung = !!(noiCs.w && cx.scr && man && man[2] && noiX >= man[2][0] && noiX < man[2][0] + man[2][2] && noiY >= man[2][1] && noiY < man[2][1] + man[2][3]);
  return <div className={"pg-live desk" + (liveNow ? " onair" : chiGhi ? " dghi" : "")}>
    {noiCs.w && <Noi w={noiCs.w} s={s} live={liveNow} now={now} prog={prog} thumb={thumb} mute={mute} bao={b0} trenManChieu={noiTrung} toi={n => { tay.current = giay(); toi(n); }} mic={mic} nhacNen={nhac === null ? null : nhac && nen} doiNen={doiNen} tiengMan={[!tiengMay, ipOn ? "iPad" : "màn hình", tiengMan, !!cx.scr]} nghe={nghe} cheGap={cheGap} step={step} hay={hay} moi={() => act("live_over", { moi: { ngay: 1 } })} lich={() => act("live_over", { lich: { ngay: 1 } })} nguon={[...scr.map(x => [x[0], x[1].split(/ [·(]/)[0], !ipOn && x[0] === devs[SCR].cur]), ...brain.ipads.map(x => [x[0], "iPad", x[0] === ipCur])]} ghi={{ on: rec, gio: hms(now - (show.ghi || now)) + chuCon, bam: bamGhi }} chonNguon={id => brain.ipads.some(x => x[0] === id) ? chonIp(id) : chonMan(id)} doiIp={doiIp} />}
    <header>
      <b className={"tally" + (chiGhi ? " tghi" : "")}>{liveNow ? "ĐANG PHÁT" : chiGhi ? "ĐANG GHI" : "XEM THỬ"}</b><span className="clock">{liveNow ? hms(now - s.since) : chiGhi ? <><b>{hms(now - (show.ghi || now))}</b> không live{chuCon}</> : "Chưa ai xem được"}</span>
      {liveNow && s.chat.viewers != null && <span className="nguoi">{s.chat.viewers} người xem</span>}
      <span className="meta" title={stat.fps ? `Rớt ${num(lost.toFixed(1))}% hình · OBS dùng ${Math.round(stat.cpu)}% CPU` : ""}>{s.viec.nhuong && s.viec.cho > 0 ? `${s.viec.cho} việc nặng đang chờ live xong` : stat.fps ? `${Math.round(stat.fps)} hình/giây · CPU ${Math.round(stat.cpu)}%` : ""}</span>
      {(liveNow || rec) && <button type="button" className="danh" title="Ghi mốc để cắt clip sau" onClick={hay}>Lưu đoạn hay <kbd>9</kbd>{show.marks.some(x => x.k === "hay") && <b>{show.marks.filter(x => x.k === "hay").length}</b>}</button>}
      <button type="button" aria-pressed={!!noiCs.w} title="Cửa sổ nhỏ nằm trên mọi ứng dụng, kéo đi đâu cũng được" onClick={noiCs.mo}>Cửa sổ nổi</button>
      <button type="button" className="ghi" aria-pressed={rec} title={`Khoảng ${num(gb(s.need).toFixed(1))} GB mỗi giờ, ổ còn ${num(s.free_gb)} GB`} onClick={bamGhi}>{rec ? "Dừng ghi" : liveNow ? "Ghi" : "Ghi, không live"}</button>
      {liveNow && <button type="button" className="che" disabled={prog === "Nghỉ" && mute} title="Sang cảnh Nghỉ và tắt micro ngay. Phím: Ctrl + 0" onClick={cheGap}>Che hình, tắt tiếng</button>}
      {!liveNow && !rec && <button type="button" onClick={close}>Đóng bàn</button>}
      {liveNow ? <button type="button" className="stop" disabled={!!busy} onClick={goStop}>Dừng phát</button> : <button type="button" className="pri" disabled={!!busy || checks.some(x => x[2] && !x[0])} onClick={goLive}>Lên sóng</button>}
    </header>
    {b0 && <div className={"bao " + b0[0]} role="status"><span>{b0[1]}</span>{b0.slice(2).filter(Boolean).map(([l, f]) => <button key={l} type="button" onClick={f}>{l}</button>)}{bao.length > 1 && <small>còn {bao.length - 1} nhắc nữa</small>}</div>}
    {!liveNow && s.last && <VuaXong x={s.last} act={act} />}
    <main style={{ "--rong": rong + "px" }} className={dock ? "" : "kin"}>
      <section className="left">
        <div className={"prog " + view}><div className="scr"><Monitor on={s.ready} />{view === "safe" && <i className="safe" />}{!s.ready && <div className="msg"><p>OBS chưa gửi hình.</p><button type="button" onClick={() => feed(c.current, true).catch(e => toast(e.message, { err: true }))}>Gửi lại</button></div>}</div></div>
        <div className="under"><b>{prog}</b><div className="seg" role="group" aria-label="Cách xem">{VIEW.map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { setView(k); mem("rr-live-view", k); }}>{l}</button>)}</div>
          <NutNghe n={nghe} />
          {/* màn dọc: Kế tiếp + Chuyển + Ai đổi cảnh dồn lên hàng này, hình to hơn */}
          <span className="knext"><select aria-label="Ai đổi cảnh" value={mode} onChange={e => { setMode(e.target.value); mem("rr-live-mode", e.target.value); }}>{MODE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            {goi && <button type="button" className="goi" onClick={() => { tay.current = giay(); toi(goi[0]); }}>Sang {goi[0]}</button>}
            <small>Sắp lên hình</small><b>{next}</b><button type="button" className="take" disabled={!next || next === prog} onClick={cut}>Đưa lên hình <kbd>↵</kbd></button></span>
          <button type="button" className="mo-dock" title={dock ? "Hình to hết cỡ" : ""} onClick={() => setDock(!dock)}>{dock ? "Cất ngăn bên" : "Mở ngăn bên"}</button></div>
        <div className="scenes" style={{ "--n": canh.length }}>{canh.map((x, j) => <button key={x.name} type="button" title={x.hint} className={(x.name === prog ? "pg " : "") + (x.name === next ? "nx " : "") + (goi && goi[0] === x.name ? "gy" : "")} aria-pressed={x.name === next} onClick={() => pick(x.name)} onDoubleClick={cut}>
          <span className="im">{x.card ? <iframe src={"/api/live_card?nho=1&c=" + x.card} title="" tabIndex="-1" loading="lazy" /> : thumb[x.name] ? <img src={thumb[x.name]} alt="" /> : null}</span><span><kbd>{j + 1}</kbd>{x.name}<small>{x.hint}</small></span></button>)}</div>
        <div className="am">
          <KqNghe n={nghe} />
          <div className="mix"><button type="button" className={mute ? "stop" : ""} aria-pressed={!mute} onClick={mic}>{mute ? "Micro tắt" : "Micro bật"}</button>
            <div className="vu" ref={meter} data-z="low" role="img" aria-label="Mức tiếng micro"><i /><em />{!cx.mic && <span>Cảnh {prog} tắt micro</span>}</div>
            <Muc k="mic" ten="micro" db={vol} dat={v => { setVol(v); obsDo("SetInputVolume", { inputName: MIC, inputVolumeDb: v }); }} /></div>
          <div className="mix"><button type="button" className="tman" aria-pressed={!tiengMay} title={ipOn ? "Tiếng phát ra từ iPad, kể cả chuông thông báo" : "Mọi tiếng trong máy Mac: video, Discord, chuông tin nhắn"} disabled={!!nghe.tam} onClick={tiengMan}>{nghe.tam ? "Tạm tắt để phát lại" : (ipOn ? "Tiếng iPad " : "Tiếng màn hình ") + (tiengMay ? "tắt" : "bật")}</button>
            <div className={"vu" + (tiengMay ? " im" : "")} ref={meterM} data-z="low" role="img" aria-label="Mức tiếng màn hình"><i /><em />{tiengMay ? <span>Khách không nghe</span> : !cx.scr && <span>Cảnh {prog} không có màn hình</span>}</div>
            <Muc k="man" ten="tiếng màn hình" db={volMan} dat={v => { setVolMan(v); obsDo("SetInputVolume", { inputName: ipOn ? IPAD : SCR, inputVolumeDb: v }); }} /></div>
          {nhac !== null && s.nhac && <Dai obs={obs} dai={s.nhac} on={nhac} noi={!!cx.mic} nen={nen} doiNen={doiNen} />}</div>
      </section>
      {dock && <aside className="dock">
        <div className="keo-dock" role="separator" aria-orientation="vertical" aria-label="Kéo để đổi độ rộng ngăn bên" title="Kéo để đổi độ rộng"
          onPointerDown={e => { e.preventDefault(); const x0 = e.clientX, r0 = rong, mv = ev => setRong(Math.min(640, Math.max(300, r0 + x0 - ev.clientX))), up = ev => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); mem("rr-live-rong", String(Math.min(640, Math.max(300, r0 + x0 - ev.clientX)))); }; addEventListener("pointermove", mv); addEventListener("pointerup", up); }} />
        <div className="next"><div className="scr">{pic && <img src={pic} alt={"Xem trước cảnh " + next} />}</div><div><span><small>Sắp lên hình</small><b>{next}</b></span><button type="button" className="take" disabled={!next || next === prog} onClick={cut}>Đưa lên hình <kbd>↵</kbd></button>
          {liveNow && <select aria-label="Ai đổi cảnh" value={mode} onChange={e => { setMode(e.target.value); mem("rr-live-mode", e.target.value); }}>{MODE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}</div></div>
        {(liveNow || rec) && <PhanNay show={show} now={now} step={step} act={act} />}
        {goi && <div className="dd"><button type="button" className="goi" onClick={() => { tay.current = giay(); toi(goi[0]); }}><span>{goi[1]}</span><b>Sang {goi[0]}</b></button></div>}
        {!liveNow && !rec && thieu.length > 0 && <button type="button" className="con" title="Xem đủ danh sách" onClick={() => document.getElementById("lv-ss").scrollIntoView({ behavior: "smooth" })}><b>Còn {thieu.length} việc trước khi lên sóng</b><span>{thieu.map(x => x[1]).join(" · ")}</span></button>}
        <div className="than cot1" ref={than}>
          <ThietBi gon={liveNow} micro={{ cur: micCur, list: micDs, chon: lamMoiMic, moi: () => lamMoiMic(), goi: "Mở lại micro khi vừa cắm, hoặc thanh tiếng đứng im", trong: micCur === "default" ? "Theo máy Mac" : "Micro đã rút ra", nghe: thuMic, thu: !!thuOn,
                vu: <div className="vu" ref={meter2} data-z="low" role="img" aria-label="Mức tiếng micro"><i /><em />{!mute && !thuOn && !cx.mic && <span>Cảnh {prog} tắt micro, bấm Thử micro</span>}</div>,
                loi: mute ? ["Micro đang tắt.", ["Bật micro", mic]] : lech > 0 ? ["Tiếng chỉ ra 1 tai.", ["Sửa ra 2 tai", haiTai]] : null }}
              cam={{ cur: devs[CAM].cur, list: brain.list.length ? brain.list : devs[CAM].list, chon: chonMay, moi: lamMoiCam, goi: "Mở lại máy quay khi hình đen hoặc đứng yên", trong: devs[CAM].cur ? "Máy đã rút ra" : "Chọn máy quay", st: (brain.cams[CAM] || {}).st }}
              tai={{ phat: phatThu, nghe }}>
              <ManHinh list={scr} cur={devs[SCR].cur} ipads={brain.ipads} ipCur={ipCur} chonIp={chonIp} doiIp={doiIp} ban={[gx, gy]} chon={chonMan} tieng={[!tiengMay, tiengMan]} len={liveNow && !!cx.scr} />
              {!liveNow && <div className="tb"><b>Đổi cảnh</b><div className="seg" role="group" aria-label="Ai đổi cảnh">{MODE.map(([k, l, h]) => <button key={k} type="button" title={h} aria-pressed={mode === k} onClick={() => { setMode(k); mem("rr-live-mode", k); if (k === "tu") toast("Máy sẽ tự đổi giữa mặt và màn hình. Màn hình đang chiếu có thể lên sóng bất cứ lúc nào.", { ms: 8000 }); }}>{l}</button>)}</div></div>}</ThietBi>
          {liveNow && <BinhLuan chat={s.chat} show={show} now={now} act={act} yt={s.dests.some(d => d.id === "youtube" && d.live)} />}
          {liveNow && <Chen show={show} now={now} act={act} />}
          {liveNow && <ChuongTrinh show={show} live={liveNow} now={now} act={act} step={step} />}
          <MayQuay cam={show.cam} chinh={chinh} />
          {!liveNow && <section id="lv-ss"><h2>Trước khi lên sóng</h2><ul className="chk">{checks.map(([ok, l, , b], j) => <li key={j} className={ok ? "ok" : ""}><span>{l}</span>{b && <button type="button" onClick={b[1]}>{b[0]}</button>}</li>)}</ul></section>}
          {noiPhat}
          {!liveNow && <ChuongTrinh show={show} live={liveNow} now={now} act={act} step={step} />}
          <TheBuoi s={s} act={act} doiHieu={() => c.current && khung(c.current, show.cam).catch(e => toast(e.message, { err: true }))} />
          {!liveNow && <Chen show={show} now={now} act={act} />}
          <section className="khac"><h2>Phím tắt</h2>
              <p className="mo">{s.phim ? "Bấm ở ứng dụng nào cũng ăn, kể cả khi bàn live bị che." : "Chưa bật. Lúc này chỉ bấm được phím khi đang ở trang này."}</p>
              {s.phim ? <dl className="phim">{PHIM.map(([k, l]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{l}</dd></div>)}</dl> : <button type="button" onClick={async () => { const r = await act("live_phim"); if (r && !r.ok) toast("Chưa bật được. Máy cần bộ công cụ Xcode của Apple.", { err: true }); }}>Bật phím tắt</button>}</section>
          <section className="khac"><h2>Máy</h2>
              <label className="tick"><input type="checkbox" checked={show.yen} onChange={e => act("live_show", { yen: e.target.checked })} /> Dừng việc nặng của Growth Engine lúc live</label>
              <button type="button" onClick={() => act("live_obs")}>Mở OBS để chỉnh bố cục</button></section>
        </div>
      </aside>}
    </main>
  </div>;
}
