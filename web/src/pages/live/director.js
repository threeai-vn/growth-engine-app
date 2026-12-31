// Đạo diễn: nhìn màn hình có động không, anh có đang nói không, máy quay nào còn sống → nên ở cảnh nào.
// Hàm thuần (không đụng OBS, không đụng đồng hồ) nên thử được bằng node.
export const LUAT = { giu: 8, im: 12, tay: 30 };   // giây: giữ cảnh tối thiểu · màn hình im bao lâu thì về mặt · nhường sau khi anh tự bấm
const TRONG = ["Mặt", "Màn hình + mặt", "Màn hình"];   // 22/12/2026: chỉ còn 1 máy quay
// s = { prog, vao (giờ vào cảnh), dong (lần cuối màn hình động), noi (lần cuối có tiếng), tay (lần cuối anh tự bấm), cam1, cam2 (còn hình?), has2 }. Trả [cảnh, lý do] hoặc null = cứ để vậy.
export function nen(s, now) {
  if (!TRONG.includes(s.prog)) return null;   // Chờ, Nghỉ, Kết: chỉ anh mới quyết
  const o = now - s.vao, dung = { "Mặt": s.cam1, "Màn hình + mặt": s.cam1, "Màn hình": true };
  const mat = s.cam1 ? "Mặt" : "";
  // Hỏng hình thì đổi ngay, không chờ. Hết máy quay thì về Nghỉ chứ KHÔNG tự phơi màn hình của anh ra.
  if (!dung[s.prog]) return [s.prog === "Màn hình + mặt" ? "Màn hình" : mat || "Nghỉ", "Máy quay mất hình", true];
  if (now - s.tay < LUAT.tay || o < LUAT.giu) return null;
  const dong = now - s.dong < 4, im = now - s.dong > LUAT.im, noi = now - s.noi < 4;
  if (dong && !/^Màn hình/.test(s.prog)) return [s.cam1 ? "Màn hình + mặt" : "Màn hình", "Màn hình đang có thao tác"];
  if (im && noi && /^Màn hình/.test(s.prog) && mat) return [mat, "Màn hình đứng yên, bạn đang nói"];
  return null;
}
// So 2 khung hình nhỏ (RGBA): phần điểm ảnh đổi rõ. Con trỏ chuột hay đồng hồ nhảy số chỉ chạm vài phần nghìn.
export function doi(a, b) { if (!a || a.length !== b.length) return 0; let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n / (b.length / 4); }
export function sang(a) { let t = 0; for (let i = 0; i < a.length; i += 4) t += a[i] + a[i + 1] + a[i + 2]; return t / (a.length / 4) / 3; }
export function giong(a, b) { if (!a || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
