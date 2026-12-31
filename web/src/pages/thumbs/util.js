// Số và cỡ dùng chung của máy thử ảnh bìa
export const num = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1e3 ? Math.round(n / 1e3) + "K" : n;
export const dur = s => s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "";
export const SIZES = [[390, "Trang chủ trên điện thoại"], [246, "Gợi ý bên phải (máy tính)"], [168, "Kết quả tìm kiếm"], [120, "Màn hình kết thúc / thông báo"]];
