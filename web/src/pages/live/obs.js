// Nói chuyện với OBS qua obs-websocket 5 (có sẵn trong OBS). Không dùng thư viện: giao thức chỉ có Hello → Identify → Request / Event.
// Mật khẩu ở máy chủ, trang chỉ chuyển câu đố sang (auth) rồi nhận lời giải.
export const NAME = "Growth Engine Live";
const EV = 0x7ff | (1 << 16);   // mọi sự kiện thường + mức âm thanh (50 ms 1 lần)

export function connect(port, auth, on) {
  return new Promise((ok, bad) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`), wait = new Map(); let n = 0, ready = false;
    const call = (requestType, requestData = {}) => new Promise((res, rej) => {
      if (ws.readyState !== 1) return rej(new Error("Mất kết nối OBS"));
      const requestId = String(++n), t = setTimeout(() => { wait.delete(requestId); rej(new Error(`OBS không trả lời (${requestType})`)); }, 12000);
      wait.set(requestId, { res, rej, t, requestType }); ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
    ws.onmessage = async e => {
      const { op, d } = JSON.parse(e.data);
      if (op === 0) {
        try { const a = d.authentication ? await auth(d.authentication) : null; ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: EV, ...(a ? { authentication: a } : {}) } })); }
        catch (x) { bad(x); ws.close(); }
      } else if (op === 2) { ready = true; ok({ call, close: () => { ws.onclose = null; ws.close(); } }); }
      else if (op === 5) on(d.eventType, d.eventData || {});
      else if (op === 7) { const w = wait.get(d.requestId); if (!w) return; wait.delete(d.requestId); clearTimeout(w.t);
        d.requestStatus.result ? w.res(d.responseData || {}) : w.rej(Object.assign(new Error(d.requestStatus.comment || `OBS từ chối ${w.requestType}`), { code: d.requestStatus.code })); }
    };
    ws.onclose = () => { for (const w of wait.values()) { clearTimeout(w.t); w.rej(new Error("Mất kết nối OBS")); } wait.clear(); ready ? on("Closed", {}) : bad(new Error("OBS chưa sẵn sàng")); };
  });
}

export const CAM = "Máy quay", CAM2 = "Máy quay 2", PHU = "Lớp phủ", NEN = "Nền", KM = "Khung mặt", VIEN = "Khung viền", PIP = "Màn hình + mặt", NHAC = "Nhạc chờ", MIC = "Micro", SCR = "Màn hình live", IPAD = "iPad live";
export const SCENES = [
  { name: "Chờ", hint: "Đếm ngược, micro tắt", card: "cho", nhac: 1 },
  { name: "Mặt", hint: "Máy quay đầy khung", cam: "full", mic: 1, bar: 1, phu: 1 },
  { name: "Màn hình + mặt", hint: "Màn hình, mặt ở góc", nen: 1, scr: 1, cam: "pip", mic: 1, phu: 1 },
  { name: "Màn hình", hint: "Chỉ màn hình", nen: 1, scr: 1, mic: 1, phu: 1 },
  { name: "Nghỉ", hint: "Micro và máy quay tắt", card: "nghi", nhac: 1 },
  { name: "Kết", hint: "Mã QR lời mời", card: "ket", nhac: 1 },
];
// 22/12/2026: bỏ máy quay thứ hai (cảnh Góc 2, Hai góc). Bộ cảnh cũ còn 2 cảnh này thì setup tự gỡ
const CU2 = ["Góc 2", "Hai góc"];
export const hop = () => SCENES;
const W = 1920, H = 1080;
const BOX = { full: [0, 0, W, H], pip: [W - 480 - 40, H - 270 - 40, 480, 270] };
// Bố cục cảnh Màn hình + mặt kiểu streamer (22/12/2026): nội dung kín khung, mặt nhỏ ở 1 trong 4 góc, 3 cỡ; hoặc "cot" = mặt đứng cột bên phải.
// Chữ phủ tự né góc có mặt: lớp .g-* trong tools/live_card.html. Buổi cũ chỉ có bo (nho / lon / tren) thì đổi sang góc + cỡ tương ứng.
export const GOC = { tt: "Góc trên trái", pt: "Góc trên phải", td: "Góc dưới trái", pd: "Góc dưới phải" };
export const CO = { nho: ["Nhỏ", 384, 216], vua: ["Vừa", 480, 270], lon: ["Lớn", 720, 405] };
export const goc = k => k.goc in GOC ? k.goc : k.bo === "tren" ? "pt" : "pd";
export const co = k => k.co in CO ? k.co : k.bo === "lon" ? "lon" : "vua";
// 8 : 2 (22/12/2026, kiểu Riverside "Picture-in-Picture Side"): màn hình 8 phần, mặt có cột riêng 2 phần nên không che gì; mặt trái / phải × trên / giữa / dưới
export const VT = { tt: "Trái, trên", tg: "Trái, giữa", td: "Trái, dưới", pt: "Phải, trên", pg: "Phải, giữa", pd: "Phải, dưới" };
export const KIEU = { vien: "Viền sáng", bo: "Bo góc", tron: "Tròn" };
export const vt = k => k.vt in VT ? k.vt : "pg";
export const kieu = k => { const x = k.kieu in KIEU ? k.kieu : "vien"; return x === "tron" && k.doc ? "vien" : x; };
const TRON = { nho: 230, vua: 290, lon: 420 };
// Lề nền quanh màn hình và mặt (24/12/2026): đúng 3 mức, không cho kéo số. Lề mỏng đi thì màn hình to ra; khổ hình giữ nguyên nên màn hình Mac còn dải trống trên dưới.
// [lề, rộng màn, cao màn, rộng mặt, cao mặt]. 3 lề + màn + mặt = 1920. CÙNG SỐ với LUOI trong tools/live_show.py. Thêm cỡ mặt mới thì thêm vào O của tools/live_mat.py rồi chạy lại file đó.
export const DEM = { rong: "Rộng", vua: "Vừa", sat: "Sát" };
export const dem = k => k.dem in DEM ? k.dem : "rong";
const LUOI = {
  ip: { rong: [40, 1456, 1012, 344, 430], vua: [20, 1496, 1040, 364, 456], sat: [8, 1532, 1064, 364, 456] },
  may: { rong: [24, 1504, 846, 344, 430], vua: [14, 1566, 880, 312, 390], sat: [8, 1616, 910, 280, 350] },
  cot: { rong: [32, 1376, 774, 448, 774], vua: [18, 1446, 814, 420, 814], sat: [8, 1504, 846, 392, 846] },
  docip: { rong: [57, 709, 1020, 1040, 585], vua: [32, 723, 1040, 1101, 619], sat: [16, 739, 1064, 1133, 637] },
  docmay: { rong: [64, 602, 1020, 1126, 633], vua: [36, 585, 1040, 1227, 690], sat: [16, 598, 1064, 1274, 717] },
};
const LE_GOC = { rong: 40, vua: 24, sat: 12 };
// Khung màn hình + khung mặt. Cùng luật với _mat() trong tools/live_show.py (viền và chữ né vẽ theo đó): sửa 1 bên thì sửa cả 2.
export function matBo(k) {
  const tron = kieu(k) === "tron";
  const [m, sw, sh, fw, fh] = LUOI[k.doc ? k.ip ? "docip" : "docmay" : k.bo === "cot" ? "cot" : k.ip ? "ip" : "may"][dem(k)], sy = (H - sh) / 2;
  if (k.doc) return { scr: [2 * m + fw, sy, sw, sh], hop: [m, m, fw, fh] };   // iPad dựng đứng mập hơn màn hình dọc
  if (k.bo === "cot") return { scr: [m, sy, sw, sh], hop: tron ? [2 * m + sw + 14, (H - fw + 28) / 2, fw - 28, fw - 28] : [2 * m + sw, sy, fw, fh] };
  if (k.bo === "82") {
    const v = vt(k), [w, h] = tron ? [fw - 14, fw - 14] : [fw, fh], trai = v[0] === "t";
    // iPad ngang (1,44 : 1) gần kín chiều cao nên tên phần xuống cột mặt (lớp .ip trong live_card.html)
    return { scr: [trai ? 2 * m + fw : m, sy, sw, sh], hop: [(trai ? m : 2 * m + sw) + (fw - w) / 2, v[1] === "t" ? sy : v[1] === "g" ? (H - h) / 2 : H - sy - h, w, h] };
  }
  const L = LE_GOC[dem(k)], g = goc(k), [, w, h] = tron ? ["", TRON[co(k)], TRON[co(k)]] : CO[co(k)];
  return { scr: BOX.full, hop: [g[0] === "t" ? L : W - w - L, g[1] === "t" ? L : H - h - L, w, h] };
}
const fit = ([x, y, w, h], type) => ({ positionX: x, positionY: y, boundsType: type, boundsAlignment: 0, boundsWidth: w, boundsHeight: h, alignment: 5, cropToBounds: true });

const LOC = "Bo góc", LE = 60;   // LE = lề ảnh viền quanh ô mặt, trùng M trong tools/live_mat.py
const items = async (c, inputName, propertyName) => { try { return (await c.call("GetInputPropertiesListPropertyItems", { inputName, propertyName })).propertyItems.filter(x => x.itemEnabled && x.itemValue !== "" && x.itemValue != null); } catch { return []; } };
let MAT = "";   // thư mục mặt nạ bo góc trên máy (resources/live/mat), máy chủ đưa
// Dựng bộ cảnh riêng nếu chưa có. Chạy lại an toàn: cái gì có rồi thì để nguyên, anh chỉnh tay trong OBS không bị đè.
// hide_obs phải là false: bật lên thì OBS 33 cho hình đen.
export async function setup(c, base, screens, nhac = "", say = () => {}, mat = "", cam = {}) {
  MAT = mat; khoaBo = {};
  // Không tự đổi hồ sơ / bộ cảnh trong OBS đang mở: đổi qua lại giữa khung 1440p và 1080p là OBS co bố cục cảnh quay của anh rồi lưu đè.
  const prof = await c.call("GetProfileList"), col = await c.call("GetSceneCollectionList");
  if (prof.currentProfileName !== NAME || col.currentSceneCollectionName !== NAME) throw new Error("OBS đang mở bằng bộ cảnh quay của bạn. Bạn tắt OBS rồi bấm Mở bàn lại.");
  say("Đang dựng cảnh…");
  const has = new Set((await c.call("GetSceneList")).scenes.map(s => s.sceneName));
  const kinds = (await c.call("GetInputKindList")).inputKinds, inputs = async () => new Set((await c.call("GetInputList")).inputs.map(i => i.inputName));
  const kind = (...k) => k.find(x => kinds.includes(x));
  const K = { cam: kind("macos-avcapture", "av_capture_input_v2", "av_capture_input"), scr: kind("screen_capture", "display_capture"), mic: kind("coreaudio_input_capture"), web: kind("browser_source"), nhac: kind("ffmpeg_source"), anh: kind("image_source") };
  if (!K.cam || !K.mic || !K.web) throw new Error("OBS thiếu nguồn máy quay, micro hoặc Browser");
  let have = await inputs(); const newScr = !have.has(SCR);
  const add = async (sceneName, inputName, inputKind, inputSettings, tf) => {
    let id;
    if (have.has(inputName)) id = (await c.call("CreateSceneItem", { sceneName, sourceName: inputName })).sceneItemId;
    else { id = (await c.call("CreateInput", { sceneName, inputName, inputKind, inputSettings })).sceneItemId; have.add(inputName); }
    if (tf) await c.call("SetSceneItemTransform", { sceneName, sceneItemId: id, sceneItemTransform: tf });
    return id;
  };
  const web = q => ({ url: `${base}/api/live_card?c=${q}`, width: W, height: H, reroute_audio: false, shutdown: false, restart_when_active: false });
  // Gỡ cảnh 2 máy quay của bản trước (trừ khi đang lên hình bằng nó)
  const dang = (await c.call("GetSceneList")).currentProgramSceneName;
  if (CU2.some(n => has.has(n)) && !CU2.includes(dang)) {
    for (const n of CU2) if (has.has(n)) { await c.call("RemoveScene", { sceneName: n }).catch(() => {}); has.delete(n); }
    await c.call("RemoveInput", { inputName: CAM2 }).catch(() => {});
  }
  for (const s of SCENES) {
    if (has.has(s.name)) continue;
    await c.call("CreateScene", { sceneName: s.name });
    if (s.card) await add(s.name, "Thẻ " + s.name, K.web, web(s.card));
    if (s.scr) await add(s.name, SCR, K.scr, K.scr === "screen_capture" ? { type: 0, show_cursor: true, hide_obs: false } : {}, fit([0, 0, W, H], "OBS_BOUNDS_SCALE_INNER"));
    if (s.cam) await add(s.name, CAM, K.cam, {}, fit(BOX[s.cam], "OBS_BOUNDS_SCALE_OUTER"));
    if (s.bar) await add(s.name, "Thanh tên buổi", K.web, web("thanh"));
    if (s.mic) await add(s.name, MIC, K.mic, {});
  }
  // Thêm vào cả bộ cảnh đã có từ bản trước; bố cục anh chỉnh tay vẫn nguyên
  for (const s of SCENES) {
    const co = new Set((await c.call("GetSceneItemList", { sceneName: s.name })).sceneItems.map(x => x.sourceName));
    if (s.nen && !co.has(NEN)) await c.call("SetSceneItemIndex", { sceneName: s.name, sceneItemId: await add(s.name, NEN, K.web, web("nen")), sceneItemIndex: 0 });
    if (s.phu && !co.has(PHU)) await add(s.name, PHU, K.web, web("phu"));
    if (s.nhac && nhac && K.nhac && !co.has(NHAC)) { const moi = !have.has(NHAC); await add(s.name, NHAC, K.nhac, { local_file: nhac, is_local_file: true, looping: true, restart_on_activate: false });
      if (moi) await c.call("SetInputVolume", { inputName: NHAC, inputVolumeDb: -5 }); }
  }
  if (nhac && have.has(NHAC)) await dungNen(c, add);
  // iPad cắm dây (22/12/2026): OBS đọc thẳng hình iPad như 1 máy quay (có cả tiếng: tắt sẵn, bật ở nút Tiếng iPad). Nằm chồng đúng chỗ màn hình, bật cái này thì tắt cái kia
  for (const s of SCENES.filter(x => x.scr)) {
    const l = (await c.call("GetSceneItemList", { sceneName: s.name })).sceneItems; if (l.some(x => x.sourceName === IPAD)) continue;
    const moi = !have.has(IPAD), id = await add(s.name, IPAD, K.cam, {}, fit([0, 0, W, H], "OBS_BOUNDS_SCALE_INNER"));
    await c.call("SetSceneItemEnabled", { sceneName: s.name, sceneItemId: id, sceneItemEnabled: false });
    if (moi) await c.call("SetInputMute", { inputName: IPAD, inputMuted: true });
    await c.call("SetSceneItemIndex", { sceneName: s.name, sceneItemId: id, sceneItemIndex: l.find(x => x.sourceName === SCR).sceneItemIndex + 1 });
  }
  if (!cam.ip) { await batNguon(c, false); await c.call("SetInputSettings", { inputName: IPAD, inputSettings: { device: "" } }); }   // không chiếu iPad thì đừng đọc hình của nó
  // Khung mặt (22/12/2026): máy quay nằm trong cảnh lồng riêng để bo góc / tròn mà cảnh Mặt toàn khung không bị bo theo. Bộ cảnh cũ có máy quay đặt thẳng thì đổi sang.
  const ds = async () => (await c.call("GetSceneItemList", { sceneName: PIP })).sceneItems;
  if (!(await c.call("GetSceneList")).scenes.some(s => s.sceneName === KM)) await c.call("CreateScene", { sceneName: KM });
  if (!(await c.call("GetSceneItemList", { sceneName: KM })).sceneItems.length) await add(KM, CAM, K.cam, {}, fit(BOX.full, "OBS_BOUNDS_SCALE_OUTER"));
  if (MAT && !(await c.call("GetSourceFilterList", { sourceName: KM })).filters.some(f => f.filterName === LOC)) {
    const l = (await c.call("GetSourceFilterKindList")).sourceFilterKinds;
    await c.call("CreateSourceFilter", { sourceName: KM, filterName: LOC, filterKind: l.includes("mask_filter_v2") ? "mask_filter_v2" : "mask_filter", filterSettings: { type: "mask_alpha_filter.effect", image_path: MAT + "/344x430.png", stretch: true } });
  }
  let doi = false;
  for (const [n, sau] of [[KM, CAM], [VIEN, KM]]) { const l = await ds(); if (l.some(x => x.sourceName === n)) continue;
    const id = n === KM ? (await c.call("CreateSceneItem", { sceneName: PIP, sourceName: KM })).sceneItemId : await add(PIP, VIEN, K.anh, {});
    await c.call("SetSceneItemIndex", { sceneName: PIP, sceneItemId: id, sceneItemIndex: (l.find(x => x.sourceName === sau) || l.find(x => x.sourceName === SCR)).sceneItemIndex + 1 }); doi = true; }
  if (have.has("Viền mặt")) await c.call("RemoveInput", { inputName: "Viền mặt" }).catch(() => {});   // bản trước vẽ viền bằng trang web, lên trễ hơn mặt
  const cu = (await ds()).find(x => x.sourceName === CAM); if (cu) { await c.call("RemoveSceneItem", { sceneName: PIP, sceneItemId: cu.sceneItemId }); doi = true; }
  // Đài gộp lại (thêm bài) hoặc bộ cảnh còn trỏ vào bài lẻ của bản trước: đổi sang đài mới
  if (nhac && have.has(NHAC)) { const st = (await c.call("GetInputSettings", { inputName: NHAC })).inputSettings;
    if (st.local_file !== nhac) { const cu = !/\/dai-[0-9a-f]+\.m4a$/.test(st.local_file || ""); await c.call("SetInputSettings", { inputName: NHAC, inputSettings: { local_file: nhac, looping: true, restart_on_activate: false, close_when_inactive: false } });
      if (cu) await c.call("SetInputVolume", { inputName: NHAC, inputVolumeDb: -5 }); } }
  // OBS tự thêm 1 cảnh trống và micro / tiếng máy dùng chung cho bộ cảnh mới: bỏ đi để cảnh Chờ, Nghỉ thật sự im
  for (const n of has) if (!SCENES.some(s => s.name === n) && !(await c.call("GetSceneItemList", { sceneName: n })).sceneItems.length) await c.call("RemoveScene", { sceneName: n }).catch(() => {});
  if (has.has("Cảnh nghe lại")) { await c.call("RemoveInput", { inputName: "Nghe lại" }).catch(() => {}); await c.call("RemoveScene", { sceneName: "Cảnh nghe lại" }).catch(() => {}); }   // bản chiều 23/12 phát lại bằng OBS, không ra tiếng
  const sp = await c.call("GetSpecialInputs");
  for (const n of Object.values(sp)) if (n && n !== MIC) await c.call("RemoveInput", { inputName: n }).catch(() => c.call("SetInputMute", { inputName: n, inputMuted: true }));
  // Nguồn màn hình kéo theo tiếng máy (chuông tin nhắn, Discord…): tắt sẵn, anh tự bật ở nút Tiếng máy
  if (newScr && have.has(SCR)) await c.call("SetInputMute", { inputName: SCR, inputMuted: true });
  // Chưa chọn máy quay / micro / màn hình thì chọn sẵn: ưu tiên webcam rời (iPhone tự bật máy nên để cuối)
  const pick = async (name, prop, rank) => { const st = (await c.call("GetInputSettings", { inputName: name })).inputSettings; if (st[prop]) return;
    const l = (await items(c, name, prop)).filter(x => !/^default$/.test(x.itemValue) && !laIpad(x.itemName)).sort((a, b) => rank(a.itemName) - rank(b.itemName)); if (l[0]) await c.call("SetInputSettings", { inputName: name, inputSettings: { [prop]: l[0].itemValue } }); };
  await pick(CAM, "device", n => /iphone|ipad/i.test(n) ? 9 : /obs virtual/i.test(n) ? 8 : 0);
  await pick(MIC, "device_id", n => /iphone|ipad/i.test(n) ? 9 : /usb|dji|wireless/i.test(n) ? 0 : /c922|webcam/i.test(n) ? 2 : 1);
  // Màn hình: danh sách lấy từ macOS (tools/live.py). ĐỪNG gọi GetInputPropertiesListPropertyItems cho nguồn màn hình, OBS 33.0.3 sập.
  if (have.has(SCR)) { const st = (await c.call("GetInputSettings", { inputName: SCR })).inputSettings;
    if (!st.display_uuid && screens[0]) await c.call("SetInputSettings", { inputName: SCR, inputSettings: { display_uuid: (screens.find(x => /chính/.test(x[1])) || screens[0])[0] } }); }
  if (!(await c.call("GetStudioModeEnabled")).studioModeEnabled) await c.call("SetStudioModeEnabled", { studioModeEnabled: true });
  if (!(await c.call("GetSourceFilterList", { sourceName: SCR })).filters.some(f => f.filterName === BM)) doi = true;   // bộ cảnh từ trước khi có bo màn
  if (doi || cam.ip) await khung(c, cam);
  // Vừa mở bàn (chưa gửi hình) thì luôn đứng ở Chờ; đang chạy mà tải lại trang thì giữ nguyên cảnh
  if (!(await c.call("GetStreamStatus")).outputActive) { await c.call("SetCurrentProgramScene", { sceneName: SCENES[0].name }); say("Đang làm nóng cảnh…"); await nong(c, SCENES.filter(s => !s.card).map(s => s.name)); }
}
// OBS chỉ bật thẻ chữ và màn hình chiếu khi cảnh được mở lần đầu: không làm nóng thì lần chuyển cảnh đầu tiên giữa buổi live nháy đen (đo 20/12/2026: dưới 0,5 giây).
async function nong(c, ds) { for (const n of [...ds].reverse()) { await c.call("SetCurrentPreviewScene", { sceneName: n }); await new Promise(r => setTimeout(r, 350)); } }
// Đẩy hình vào trạm trên máy. CHỈ gọi khi luồng trỏ về 127.0.0.1: lỡ OBS đang ở hồ sơ cũ thì StartStream sẽ phát thẳng lên kênh thật.
let dangFeed = null;
export function feed(c, manh = false) { return dangFeed ||= feed0(c, manh).finally(() => { dangFeed = null; }); }   // gom các lệnh gọi trùng
async function feed0(c, manh) {
  const s = await c.call("GetStreamServiceSettings");
  if (s.streamServiceType !== "rtmp_custom" || !/^rtmp:\/\/127\.0\.0\.1:1935\b/.test(s.streamServiceSettings.server || "")) throw new Error("Luồng của OBS không trỏ vào bàn live nên máy không bật, để tránh phát nhầm lên kênh thật. Bạn tắt OBS rồi mở bàn lại.");
  const st = await c.call("GetStreamStatus");
  if (st.outputActive && !manh) return;
  // manh: luồng kẹt (đang "nối lại" mà trạm không nhận hình) → dừng hẳn rồi phát lại. 22/12/2026: 2 lệnh phát sát nhau làm OBS tự dừng luồng
  if (st.outputActive) { await c.call("StopStream").catch(() => {}); for (let i = 0; i < 30 && (await c.call("GetStreamStatus")).outputActive; i++) await new Promise(r => setTimeout(r, 100)); }
  await c.call("StartStream");
}
// ---------- iPad cắm dây ----------
export const laIpad = ten => /ipad|iphone/i.test(ten) && !/camera|desk view/i.test(ten);   // "iPad (8)" là hình trên iPad; "Camera iPhone của…" là máy quay
export const ipadList = c => items(c, IPAD, "device").then(l => l.filter(x => laIpad(x.itemName)).map(x => [x.itemValue, x.itemName]));
async function batNguon(c, ip) {
  for (const { name: sceneName } of SCENES.filter(x => x.scr)) for (const [sourceName, sceneItemEnabled] of ip ? [[IPAD, true], [SCR, false]] : [[SCR, true], [IPAD, false]])
    await c.call("SetSceneItemEnabled", { sceneName, sceneItemId: (await c.call("GetSceneItemId", { sceneName, sourceName })).sceneItemId, sceneItemEnabled });
}
export async function coIpad(c) {   // [rộng, cao] hình iPad đang gửi, null = chưa có hình
  const { sceneItemId } = await c.call("GetSceneItemId", { sceneName: PIP, sourceName: IPAD }), t = (await c.call("GetSceneItemTransform", { sceneName: PIP, sceneItemId })).sceneItemTransform;
  return t.sourceWidth > 0 && t.sourceHeight > 0 ? [t.sourceWidth, t.sourceHeight] : null;
}
// Chờ iPad có hình rồi mới đổi, để người xem không thấy khung đen. lai = mở lại từ đầu dù đang có hình.
// 22/12/2026: OBS mở nguồn sớm hơn lúc macOS nhận iPad 0,2 giây thì nguồn chết hẳn, cắm lại cũng không tự sống (deviceUUID trong mac-avcapture còn trống),
// gán lại ĐÚNG mã đó OBS cũng bỏ qua. Nên hễ chưa có hình là phải nhả về "" rồi gán lại.
let dangIpad = null;
export function chieuIpad(c, id, lai) { return dangIpad ||= chieuIpad0(c, id, lai).finally(() => { dangIpad = null; }); }
async function chieuIpad0(c, id, lai) {
  const dat = device => c.call("SetInputSettings", { inputName: IPAD, inputSettings: { device } }), cho = ms => new Promise(r => setTimeout(r, ms));
  const cur = (await c.call("GetInputSettings", { inputName: IPAD })).inputSettings.device; let k = cur === id && !lai ? await coIpad(c) : null;
  for (let lan = 0; !k && lan < 3; lan++) {
    if (!(await ipadList(c)).some(x => x[0] === id)) { await cho(1500); if (!(await ipadList(c)).some(x => x[0] === id)) throw new Error("Máy chưa thấy iPad qua dây. Bạn mở khoá iPad, cắm lại dây rồi chọn lại."); }
    await dat(""); await cho(500); await dat(id);
    for (let i = 0; !k && i < 25; i++) { await cho(200); k = await coIpad(c); }
  }
  if (!k) throw new Error("Máy thấy iPad nhưng chưa nhận được hình, máy đã mở lại 3 lần. Bạn mở khoá iPad, rút dây cắm lại rồi chọn lại.");
  await batNguon(c, true); return k;
}
export const chieuMan = c => batNguon(c, false);
export const PROP = { [CAM]: "device", [MIC]: "device_id", [SCR]: "display_uuid" };
export async function devices(c, screens) {
  const r = {};
  for (const [n, p] of Object.entries(PROP)) { const l = n === SCR ? null : await items(c, n, p); let cur = ""; try { cur = (await c.call("GetInputSettings", { inputName: n })).inputSettings[p] || ""; } catch {} r[n] = { list: l ? l.map(x => [x.itemValue, x.itemName]) : screens, cur }; }
  r[CAM].list = r[CAM].list.filter(x => !laIpad(x[1]));
  try { r[IPAD] = { cur: (await c.call("GetInputSettings", { inputName: IPAD })).inputSettings.device || "" }; } catch { r[IPAD] = { cur: "" }; }
  return r;
}

// ---------- nhạc nền khi nói (23/12/2026) ----------
// Cùng 1 đài với cảnh Chờ / Nghỉ / Kết nên đổi cảnh nhạc không đứt. 1 mức âm lượng cho mọi cảnh, anh tự kéo; KHÔNG tự to nhỏ theo giọng (anh chốt 23/12/2026).
// Bật / tắt ở cảnh có micro nằm trong bộ cảnh OBS: đóng mở bàn vẫn nhớ.
const NOI = SCENES.filter(s => s.mic);
async function dungNen(c, add) {
  for (const { name: sceneName } of NOI) {
    if ((await c.call("GetSceneItemList", { sceneName })).sceneItems.some(x => x.sourceName === NHAC)) continue;
    await c.call("SetSceneItemEnabled", { sceneName, sceneItemId: await add(sceneName, NHAC), sceneItemEnabled: false });   // tắt sẵn, anh bật mới có
  }
  for (const filterName of ["Nhỏ khi nói", "Nhường giọng"]) await c.call("RemoveSourceFilter", { sourceName: NHAC, filterName }).catch(() => {});   // bản sáng 23/12 tự to nhỏ, đã bỏ
  // Rãnh 1 = người xem nghe. Rãnh 2 = file ghi vào máy (RecTracks=2 trong tools/live.py): không có nhạc, để cắt clip không bị giật nhạc và máy chép lời rõ
  await c.call("SetInputAudioTracks", { inputName: NHAC, inputAudioTracks: { 2: false } });
}
export async function docNen(c) {
  const { sceneItemId } = await c.call("GetSceneItemId", { sceneName: "Mặt", sourceName: NHAC });
  return (await c.call("GetSceneItemEnabled", { sceneName: "Mặt", sceneItemId })).sceneItemEnabled;
}
export async function batNen(c, on) {
  for (const { name: sceneName } of NOI) await c.call("SetSceneItemEnabled", { sceneName, sceneItemId: (await c.call("GetSceneItemId", { sceneName, sourceName: NHAC })).sceneItemId, sceneItemEnabled: on });
  if (on) await c.call("SetInputMute", { inputName: NHAC, inputMuted: false });
  await dayCanh(c);
}

// ---------- máy quay, micro ----------
export const camList = c => items(c, CAM, "device").then(l => l.filter(x => !laIpad(x.itemName)).map(x => [x.itemValue, x.itemName]));
export const micList = c => items(c, MIC, "device_id").then(l => l.map(x => [x.itemValue, x.itemName]));
// Làm mới micro (22/12/2026): cắm mic giữa buổi mà OBS vẫn bám thiết bị cũ / im lặng → nhả ra rồi mở lại đúng thiết bị
export async function moLaiMic(c, device) {
  await c.call("SetInputSettings", { inputName: MIC, inputSettings: { device_id: "default" } }).catch(() => {});
  await new Promise(r => setTimeout(r, 500));
  // bỏ ghép kênh tạm của suaHaiTai: ghép theo tên thiết bị, đổi sang mic khác mà còn giữ là câm hẳn
  await c.call("SetInputSettings", { inputName: MIC, inputSettings: { device_id: device || "default", enable_downmix: true } });
}
// Micro chỉ ra 1 tai (22/12/2026: bộ thu DJI để Stereo, đeo 1 máy phát → kênh kia câm): lấy kênh đang có tiếng (1 hoặc 2) cho cả 2 tai.
// Bình thường cờ mono do tools/live.py (_mic_mono) bật sẵn lúc mở bàn; đây là đường sửa giữa buổi. Tên khoá theo sanitize_device_name của OBS (64 byte cuối).
export const khoaKenh = id => "output-" + [...new TextEncoder().encode(id)].slice(-64).map(b => String.fromCharCode(b)).join("").replace(/[- _:]/g, "_").replace(/[^A-Za-z0-9_]/g, "");
export async function suaHaiTai(c, kenh) {
  const id = (await c.call("GetInputSettings", { inputName: MIC })).inputSettings.device_id || "default", k = khoaKenh(id);
  await c.call("SetInputSettings", { inputName: MIC, inputSettings: { device_id: id, enable_downmix: false, [k + "-1"]: kenh, [k + "-2"]: kenh } });
}
// Kênh nào đang gánh một mình: 1 / 2, 0 = đều 2 tai, null = chưa đủ to để biết
export function lechTai(levels) {
  if (!levels || levels.length < 2) return null;
  const [a, b] = levels.map(x => x[1] > 0 ? 20 * Math.log10(x[1]) : -120), to = Math.max(a, b), nho = Math.min(a, b);
  return to < -35 ? null : to - nho > 30 ? (a > b ? 1 : 2) : 0;
}
const tinh = async (c, sceneName, sourceName, o) => { const { sceneItemId } = await c.call("GetSceneItemId", { sceneName, sourceName }); await c.call("SetSceneItemTransform", { sceneName, sceneItemId, sceneItemTransform: o }); };
// Gán máy rồi chờ OBS mở THẬT: nó chỉ ghi device_name sau khi mở được máy. Hai lệnh sát nhau thì OBS lặng lẽ bỏ lệnh sau (gặp 20/12/2026).
async function gan(c, inputName, device, l) {
  const ten = (l.find(x => x[0] === device) || [])[1], set = d => c.call("SetInputSettings", { inputName, inputSettings: { device: d } });
  if (!device) { await set(""); await new Promise(r => setTimeout(r, 400)); return true; }
  for (let lan = 0; lan < 3; lan++) {
    await set(device);
    for (let i = 0; i < 25; i++) { await new Promise(r => setTimeout(r, 120)); const st = (await c.call("GetInputSettings", { inputName })).inputSettings; if (st.device === device && (!ten || st.device_name === ten)) return true; }
    await set(""); await new Promise(r => setTimeout(r, 400));
  }
  throw new Error(`OBS chưa mở được ${ten || "máy quay này"}. Rút ra cắm lại, hoặc tắt ứng dụng đang dùng nó.`);
}
// Đổi máy quay (chỉ còn 1 máy từ 22/12/2026)
export async function setCam(c, device, devs) { await gan(c, CAM, device, devs[CAM].list); }
// Làm mới máy quay: tắt rồi mở lại đúng máy đang chọn (hình đen, hình đứng sau khi rút cắm)
export async function moLaiCam(c, devs) { const l = devs[CAM].list, cur = devs[CAM].cur; await gan(c, CAM, "", l); await gan(c, CAM, cur, l); }
// Phóng và lật gương áp cho mọi cảnh có máy đó; bố cục (bo) chỉ áp cho Màn hình + mặt.
// Màn hình dọc: chiếu nhỏ giữa khung thì hai bên trống, nên đặt màn hình bên phải, mặt lớn bên trái (chữ phủ nằm dưới mặt)
// Màn hình Mac và iPad cũng bo góc như khung mặt (22/12/2026 anh dặn "không được vuông"). Mặt nạ gắn thẳng vào nguồn nên cảnh nào cũng bo; nguồn đổi cỡ (xoay iPad, đổi màn) thì vẽ lại.
const BM = "Bo màn", RONG = { rong: [40, 34, 1840, 1012], vua: [20, 20, 1880, 1040], sat: [8, 8, 1904, 1064] };   // RONG: cảnh Màn hình chừa viền nền đều quanh, theo mức lề
let khoaBo = {};
export async function boMan(c, k) {
  const [, , bw, bh] = matBo(k).scr;
  for (const sourceName of [SCR, IPAD]) {
    const { sceneItemId } = await c.call("GetSceneItemId", { sceneName: PIP, sourceName }), { sourceWidth: w, sourceHeight: h } = (await c.call("GetSceneItemTransform", { sceneName: PIP, sceneItemId })).sceneItemTransform;
    if (!(w > 99 && h > 99)) continue;   // chưa có hình
    const r = Math.round(26 / Math.min(bw / w, bh / h)), key = [w, h, r].join(); if (khoaBo[sourceName] === key) continue;
    const j = await (await fetch("/api/live_boman", { method: "POST", body: JSON.stringify({ w: Math.round(w), h: Math.round(h), r }) })).json(); if (j.error) throw new Error(j.error);
    const filterSettings = { type: "mask_alpha_filter.effect", image_path: j.file, stretch: true };
    if ((await c.call("GetSourceFilterList", { sourceName })).filters.some(f => f.filterName === BM)) await c.call("SetSourceFilterSettings", { sourceName, filterName: BM, filterSettings });
    else { const l = (await c.call("GetSourceFilterKindList")).sourceFilterKinds; await c.call("CreateSourceFilter", { sourceName, filterName: BM, filterKind: l.includes("mask_filter_v2") ? "mask_filter_v2" : "mask_filter", filterSettings }); }
    khoaBo[sourceName] = key;
  }
}
export async function khung(c, k) {
  const { scr, hop } = matBo(k), [x0, y0, w0, h0] = hop;
  const anh = await (await fetch("/api/live_vien", { method: "POST", body: JSON.stringify({ w: w0, h: h0, kieu: kieu(k), ten: k.ten || "" }) })).json(); if (anh.error) throw new Error(anh.error);
  const m = Math.max(1, Math.min(2, +k.z1 || 1));
  for (const sceneName of [...SCENES.filter(s => s.cam === "full").map(s => s.name), KM]) {
    const { sceneItemId } = await c.call("GetSceneItemId", { sceneName, sourceName: CAM }), t = (await c.call("GetSceneItemTransform", { sceneName, sceneItemId })).sceneItemTransform;
    const x = Math.round(t.sourceWidth * (1 - 1 / m) / 2), y = Math.round(t.sourceHeight * (1 - 1 / m) / 2);
    await c.call("SetSceneItemTransform", { sceneName, sceneItemId, sceneItemTransform: { scaleX: Math.abs(t.scaleX || 1) * (k.g1 ? -1 : 1), cropLeft: x, cropRight: x, cropTop: y, cropBottom: y } });
  }
  await tinh(c, PIP, KM, fit(hop, "OBS_BOUNDS_SCALE_OUTER"));
  await tinh(c, PIP, VIEN, fit([x0 - LE, y0 - LE, w0 + 2 * LE, h0 + 2 * LE], "OBS_BOUNDS_STRETCH"));
  await tinh(c, PIP, SCR, fit(scr, "OBS_BOUNDS_SCALE_INNER")); await tinh(c, PIP, IPAD, fit(scr, "OBS_BOUNDS_SCALE_INNER"));
  for (const n of [SCR, IPAD]) await tinh(c, "Màn hình", n, fit(RONG[dem(k)], "OBS_BOUNDS_SCALE_INNER"));
  await boMan(c, k).catch(e => console.error("boMan", e));
  await c.call("SetInputAudioSyncOffset", { inputName: MIC, inputAudioSyncOffset: Math.max(0, Math.min(1000, +k.tre || 0)) });
  dayLai(c, { hop, kieu: kieu(k), anh: anh.file });
}
// Chế độ Studio: hình đang phát là BẢN SAO của cảnh, sửa bố cục xong mà không chuyển cảnh thì người xem không thấy đổi (đo 22/12/2026).
// Đẩy lại đúng cảnh đang phát, rồi trả ô Kế tiếp về cảnh anh đã chọn. Chờ tay dừng kéo mới đẩy để khỏi mờ chuyển liên tục.
let henDay = 0;
function dayLai(c, mat) {
  clearTimeout(henDay);
  henDay = setTimeout(async () => { try {
    // đọc sẵn mọi thứ rồi mới đổi, để các lệnh đổi hình nằm sát nhau
    if (!MAT) MAT = ((await c.call("GetSourceFilter", { sourceName: KM, filterName: LOC })).filterSettings.image_path || "").replace(/\/[^/]*$/, "");   // trang vừa nạp nóng, chưa dựng lại cảnh
    const na = `${MAT}/${mat.kieu === "tron" ? "tron" : mat.hop[2] + "x" + mat.hop[3]}.png`, vienCu = (await c.call("GetInputSettings", { inputName: VIEN })).inputSettings.file;
    const naCu = MAT && (await c.call("GetSourceFilter", { sourceName: KM, filterName: LOC })).filterSettings.image_path;
    await dayCanh(c, async () => { if (MAT && na !== naCu) await c.call("SetSourceFilterSettings", { sourceName: KM, filterName: LOC, filterSettings: { image_path: na } }); if (mat.anh !== vienCu) await c.call("SetInputSettings", { inputName: VIEN, inputSettings: { file: mat.anh } }); });
  } catch (e) { console.error("dayLai", e); } }, 250);
}
async function dayCanh(c, doi = async () => {}) {
    // Cắt thẳng, không mờ chuyển: mặt nạ + ảnh viền dùng chung với hình đang phát nên đổi ngay, vị trí mà mờ 300 ms thì viền và mặt rời nhau
    const tr = await c.call("GetSceneTransitionList"), cat = tr.transitions.find(x => x.transitionKind === "cut_transition"), l = await c.call("GetSceneList");
    const n = l.currentProgramSceneName, ke = l.currentPreviewSceneName;
    if (!SCENES.some(s => s.name === n && (s.cam || s.scr))) return doi();
    try { if (cat) await c.call("SetCurrentSceneTransition", { transitionName: cat.transitionName }); await doi(); await c.call("SetCurrentProgramScene", { sceneName: n }); await new Promise(r => setTimeout(r, 150)); }
    finally { if (cat && tr.currentSceneTransitionName) await c.call("SetCurrentSceneTransition", { transitionName: tr.currentSceneTransitionName }); }
    if (ke && ke !== n) { await new Promise(r => setTimeout(r, 600)); if ((await c.call("GetCurrentPreviewScene")).currentPreviewSceneName === n) await c.call("SetCurrentPreviewScene", { sceneName: ke }); }
}
