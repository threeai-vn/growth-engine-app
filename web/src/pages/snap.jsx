// Chụp hình (19/12/2026): trang riêng, khung camera chiếm hết màn. Bản đầu là ngăn bên phải, anh muốn tách hẳn ra.
// Ảnh lưu thẳng vào thư mục thành phẩm/Ảnh chụp (tools/chuphinh.py). Khung xem soi gương cho dễ canh; ảnh lưu đúng chiều thật để chữ không bị ngược.
// Bấm 1 ảnh = xem ảnh ngay chỗ khung camera. Rời trang là tắt camera.
import { useEffect, useRef, useState } from "react";
import { useKeys, useTitle } from "../lib/app.jsx";
import { api, mem } from "../lib/api.js";
import { toast } from "../lib/toast.js";
import "./snap.css";

const RATIO = [["16:9", 16 / 9, "Ngang"], ["1:1", 1, "Vuông"], ["4:5", 4 / 5, "Bài đăng"], ["9:16", 9 / 16, "Dọc"]];
const WAIT = [0, 3, 10];
const short = l => (l || "Camera").replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "");
const isPhone = d => /iphone|ipad/i.test(d.label);   // chọn iPhone là điện thoại tự bật camera, nên xếp cuối
const src = p => `/api/snap_img?f=${encodeURIComponent(p.name)}&t=${Math.round(p.t)}`;
const stopAll = s => s && s.getTracks().forEach(t => t.stop());

export default function Snap() {
  useTitle("Chụp hình");
  useKeys("Chụp hình", [["Phím cách", "Chụp / huỷ đếm giờ"], ["← / →", "Xem ảnh mới hơn / cũ hơn"], ["Esc", "Quay lại camera"]]);
  const [devs, setDevs] = useState([]), [dev, setDev] = useState(null), [live, setLive] = useState(false), [bad, setBad] = useState(""), [again, setAgain] = useState(0);
  const [ra, setRa] = useState(() => RATIO.some(r => r[0] === mem("rr-snap-ratio")) ? mem("rr-snap-ratio") : "16:9");
  const [wait, setWait] = useState(() => WAIT.includes(+mem("rr-snap-wait")) ? +mem("rr-snap-wait") : 3);
  const [left, setLeft] = useState(0), [busy, setBusy] = useState(false), [flash, setFlash] = useState(0), [l, setL] = useState(null), [sel, setSel] = useState("");
  const v = useRef(null), R = RATIO.find(r => r[0] === ra)[1];
  const load = async () => { const r = await api("/api/snaps"); if (r.error || !r.list) { setL([]); return toast(r.error || "Chưa đọc được ảnh đã chụp", { err: true }); } setL(r.list); };

  useEffect(() => { load(); }, []);
  // dev null = lần đầu, chưa được phép nên chưa biết tên máy: mở máy bất kỳ để xin quyền rồi chọn lại máy đã nhớ
  useEffect(() => {
    let dead = false, mine = null; setLive(false); setBad("");
    const ls = async () => { const d = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === "videoinput" && x.deviceId).sort((a, b) => isPhone(a) - isPhone(b)); if (!dead) setDevs(d); return d; };
    const get = d => navigator.mediaDevices.getUserMedia({ video: { ...(d ? { deviceId: { exact: d } } : {}), width: { ideal: 3840 }, height: { ideal: 2160 }, resizeMode: "none" } });
    (async () => {
      try {
        if (dev === null) {
          let d = await ls();
          if (!d.some(x => x.label)) { stopAll(await get("")); d = await ls(); }
          if (dead) return;
          if (!d.length) throw Object.assign(new Error(), { name: "NotFoundError" });
          const m = mem("rr-snap-cam"); return setDev((d.find(x => x.deviceId === m) || d[0]).deviceId);
        }
        const s = await get(dev); if (dead) return stopAll(s);
        mine = s; v.current.srcObject = s; s.getVideoTracks()[0].onended = () => { if (!dead) { setLive(false); setBad("Camera bị ngắt kết nối."); } };
      } catch (e) {
        if (!dead) setBad(e.name === "NotAllowedError" ? "Chrome chưa được phép dùng camera. Bấm biểu tượng camera trên thanh địa chỉ để cho phép."
          : e.name === "NotFoundError" ? "Không thấy camera nào. Cắm camera rồi bấm Mở lại."
          : "Không mở được camera này, có thể app khác đang dùng.");
      }
    })();
    navigator.mediaDevices.addEventListener("devicechange", ls);
    return () => { dead = true; stopAll(mine); navigator.mediaDevices.removeEventListener("devicechange", ls); };
  }, [dev, again]);

  const shoot = async () => {
    const e = v.current; if (!e || !e.videoWidth) return; setBusy(true);
    try {
      const W = e.videoWidth, H = e.videoHeight, w = Math.round(Math.min(W, H * R)), h = Math.round(Math.min(H, W / R));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      c.getContext("2d").drawImage(e, (W - w) / 2, (H - h) / 2, w, h, 0, 0, w, h); setFlash(x => x + 1);
      const b = await new Promise(z => c.toBlob(z, "image/jpeg", .95));
      const r = b ? await api("/api/snap_save", b) : { error: "Không lấy được khung hình" };
      if (r.error) toast(r.error, { err: true }); else { setL(x => [r, ...(x || [])]); }
    } finally { setBusy(false); }
  };
  useEffect(() => { if (!left) return; const t = setTimeout(() => { if (left === 1) shoot(); setLeft(left - 1); }, 1000); return () => clearTimeout(t); }, [left]);
  useEffect(() => { if (!live) setLeft(0); }, [live]);
  const go = () => left ? setLeft(0) : wait ? setLeft(wait) : shoot();

  const copy = async p => {
    try {   // Chrome chỉ chép được PNG vào bộ nhớ tạm
      const png = (async () => { const im = await createImageBitmap(await (await fetch(src(p))).blob()), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d").drawImage(im, 0, 0); return new Promise(z => c.toBlob(z, "image/png")); })();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]); toast("Đã chép ảnh, bạn dán vào đâu cũng được");
    } catch { toast("Không chép được ảnh", { err: true }); }
  };
  const del = async p => { const r = await api("/api/snap_del", { name: p.name }); if (r.error) return toast(r.error, { err: true }); const i = l.findIndex(y => y.name === p.name), con = l.filter(y => y.name !== p.name); setL(con); setSel((con[Math.min(i, con.length - 1)] || {}).name || ""); toast("Đã chuyển ảnh vào Thùng rác"); };
  const reveal = async p => { const r = await api("/api/snap_reveal", { name: p.name }); if (r.error) toast(r.error, { err: true }); };
  const cur = (l || []).find(p => p.name === sel);

  const K = useRef(null); K.current = e => {
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest("input,textarea,select,[contenteditable],#rk,.rr-ask"))) return;
    if (e.code === "Space") { if (e.target.closest && e.target.closest("button,a")) return;   // nút đang chọn tự nhận phím cách
      e.preventDefault(); if (!e.repeat && !cur && live && !busy) go(); }
    else if (e.key === "Escape") { if (left) setLeft(0); else if (cur) setSel(""); }
    else if (cur && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { const n = l[l.indexOf(cur) + (e.key === "ArrowLeft" ? -1 : 1)]; if (n) { e.preventDefault(); setSel(n.name); } }
  };
  useEffect(() => { const f = e => K.current(e); addEventListener("keydown", f); return () => removeEventListener("keydown", f); }, []);

  return <div className="pg-snap">
    <main className="stage">
      <div className="vf" style={{ aspectRatio: R, width: `min(100cqw, calc(100cqh * ${R}))` }} hidden={!!cur}>
        <video ref={v} autoPlay muted playsInline onLoadedData={() => setLive(true)} hidden={!live} />
        {!live && <div className="msg"><p>{bad || "Đang mở camera…"}</p>{bad && <button type="button" onClick={() => { setDev(null); setAgain(x => x + 1); }}>Mở lại</button>}</div>}
        {left > 0 && <strong aria-live="assertive">{left}</strong>}{flash > 0 && <i key={flash} className="fl" />}
      </div>
      {cur && <img className="big" src={src(cur)} alt={cur.name} />}
    </main>
    {cur ? <div className="bar view"><button type="button" className="back" onClick={() => setSel("")}>Quay lại camera</button>
      <div><button type="button" onClick={() => copy(cur)}>Chép ảnh</button><button type="button" onClick={() => reveal(cur)}>Mở trong Finder</button><button type="button" className="del" onClick={() => del(cur)}>Xoá</button></div></div>
    : <div className="bar">
      <div className="opt">
        <select aria-label="Camera" value={dev || ""} disabled={left > 0 || !devs.length} onChange={e => { mem("rr-snap-cam", e.target.value); setDev(e.target.value); }}>{!devs.length && <option value="">Chưa có camera</option>}{devs.map(d => <option key={d.deviceId} value={d.deviceId}>{short(d.label)}</option>)}</select>
        <select aria-label="Hẹn giờ" value={wait} disabled={left > 0} onChange={e => { setWait(+e.target.value); mem("rr-snap-wait", e.target.value); }}>{WAIT.map(n => <option key={n} value={n}>{n ? `Đếm ${n} giây` : "Chụp ngay"}</option>)}</select>
      </div>
      <button type="button" className={"go" + (left ? " stop" : "")} disabled={!live || busy} aria-label={left ? "Huỷ đếm giờ" : "Chụp"} title={(left ? "Huỷ" : "Chụp") + " (phím cách)"} onClick={go}><i /></button>
      <div className="seg" role="group" aria-label="Khổ ảnh">{RATIO.map(([k, , t]) => <button key={k} type="button" aria-pressed={ra === k} disabled={left > 0} onClick={() => { setRa(k); mem("rr-snap-ratio", k); }}>{t}<small>{k}</small></button>)}</div>
    </div>}
    <div className="strip" aria-label="Ảnh đã chụp">{l && (l.length ? l.map(p => <button key={p.name} type="button" aria-pressed={sel === p.name} aria-label={p.name} title={p.name} disabled={left > 0} onClick={() => setSel(sel === p.name ? "" : p.name)}><img src={src(p)} alt="" loading="lazy" /></button>)
      : <p>Ảnh chụp xong sẽ nằm ở đây và trong thư mục thành phẩm/Ảnh chụp.</p>)}</div>
  </div>;
}
