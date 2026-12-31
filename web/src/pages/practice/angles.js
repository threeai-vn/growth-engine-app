// Cấu trúc góc máy chuẩn studio podcast (09/12/2026). Cỡ mặt khớp tools/practice.py SIZE.
// Mỗi góc: cỡ mặt chuẩn (chiều cao mặt / chiều cao khung), lúc nào dùng, giữ bao lâu, đặt máy thế nào,
// và vị trí trên sơ đồ nhìn từ trên xuống (pos: độ lệch so với trục chính diện, dist: xa / gần).
export const ANGLES = {
  A: { name: "Toàn", en: "Wide", c: "#5FB4FF", face: [0.10, 0.20], hold: [4, 8], deg: -18, dist: 1.0,
    use: "Mở đầu, chuyển sang ý mới, kết bài. Thấy cả bàn, micro và nền phòng.",
    tip: "Máy đặt chính diện hoặc lệch nhẹ, ống 16–24 mm, cao ngang ngực, lùi xa nhất." },
  B: { name: "Trung", en: "Medium", c: "#d4ff3a", face: [0.22, 0.38], hold: [6, 15], deg: 0, dist: 0.72,
    use: "Góc chính, chiếm phần lớn thời lượng. Nói giảng giải, nhìn thẳng ống kính.",
    tip: "Thấy từ ngực trở lên, mắt ở 1/3 trên khung, ống 35–50 mm, máy ngang tầm mắt." },
  C: { name: "Cận", en: "Close-up", c: "#FF7A70", face: [0.40, 0.60], hold: [2, 5], deg: 8, dist: 0.5,
    use: "Câu chốt, cảm xúc, nhấn ý. Dùng ít để còn sức nặng.",
    tip: "Mặt chiếm khoảng nửa khung, cắt nhẹ đỉnh đầu được. Cắt ảo từ máy 4K góc Trung cũng đẹp." },
  D: { name: "Nghiêng 45°", en: "Side", c: "#C58BFF", face: [0.18, 0.34], hold: [3, 8], deg: 45, dist: 0.7,
    use: "Đổi nhịp khi kể chuyện, cảm giác đang trò chuyện với ai đó.",
    tip: "Máy lệch 30–45° về phía đèn chính, mặt ở đường 1/3, chừa khoảng trống phía trước mặt. Mọi máy cùng một phía trục." },
  E: { name: "Chi tiết", en: "Insert", c: "#FFB84D", face: null, hold: [1, 3], deg: -55, dist: 0.45,
    use: "Tay, màn hình, micro, sổ tay. Chèn ngắn để che chỗ cắt.",
    tip: "Từ trên xuống hoặc ngang mặt bàn, không cần thấy mặt." },
};
export const ORDER = ["A", "B", "C", "D", "E"];

// Luật đổi góc (hiện trong bảng Sơ đồ góc máy, và là luật của chế độ Tự cắt)
export const RULES = [
  "Đổi góc ở chỗ ngắt câu, không đổi giữa chữ.",
  "Góc chính (Trung) là nhà: đi sang góc phụ nào cũng quay về Trung.",
  "Không cắt giữa hai góc cùng cỡ (Trung → Trung) vì hình nhảy.",
  "Mọi máy đặt cùng một phía đường trục mặt → máy (luật 180°).",
  "Cảnh trung bình 4–8 giây là nhịp podcast dễ xem.",
];

// Sơ đồ mặc định: 1 máy thật (Trung) + 1 góc Cận cắt ảo từ chính máy đó
export const DEFAULT_SLOTS = [
  { k: "1", dev: "", src: "", angle: "B", z: 1, cx: 0.5, cy: 0.5 },
  { k: "2", dev: "", src: "1", angle: "C", z: 1.7, cx: 0.5, cy: 0.42 },
];
