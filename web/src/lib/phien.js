// Phiên đang cần anh trả lời (24/12/2026): 1 luật dùng chung cho nhóm "Cần anh" ở danh sách phiên và số trên thanh bên. Câu chờ do tools/chatten.py đọc ra.
export const HAN = 2 * 86400;
export const moiDay = s => s.t > Date.now() / 1000 - HAN;
export const canAnh = s => !s.busy && !s.xong && !!s.can && moiDay(s);
