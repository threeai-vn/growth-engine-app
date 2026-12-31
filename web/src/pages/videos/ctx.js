// Ngữ cảnh chung của trang Video ngắn: dữ liệu + thao tác do videos.jsx cấp, các phần con (lưới, điện thoại, hộp thoại) đọc qua useV().
import { createContext, useContext } from "react";
export const VCtx = createContext(null);
export const useV = () => useContext(VCtx);
