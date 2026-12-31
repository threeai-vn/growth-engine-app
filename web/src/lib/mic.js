// Micro không dây luôn được ưu tiên (26/12/2026: trang Quay rơi về "Micro mặc định" và mất tiếng)
import { mem } from "./api.js";
export const khongDay = d => /wireless|mic rx|dji/i.test((d && d.label) || "");
export const locMic = ds => ds.filter(x => x.kind === "audioinput" && x.deviceId && !["default", "communications"].includes(x.deviceId));
// Mã micro nên dùng: không dây nếu đang cắm, rồi tới cái đã nhớ
export const micNen = m => { const k = m.find(khongDay); if (k) return k.deviceId; const n = [mem("rr-take-mic"), mem("prac-mic")].find(x => x && m.some(y => y.deviceId === x)); return n || ""; };
export const micId = async () => { try { return micNen(locMic(await navigator.mediaDevices.enumerateDevices())); } catch { return ""; } };
