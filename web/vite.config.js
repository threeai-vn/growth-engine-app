// Growth Engine · giao diện React (22/11/2026). Chạy sau máy chủ Python (cổng 8765):
// trình duyệt mở http://127.0.0.1:8765/app/... → máy chủ chuyển tiếp sang Vite (cổng 5173) → HMR, sửa là thấy ngay.
// Vite tắt thì máy chủ phát bản build sẵn ở web/dist (npm run build).
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const at = p => fileURLToPath(new URL(p, import.meta.url));

const API = "http://127.0.0.1:8765";
export default defineConfig({
  base: "/app/",
  plugins: [react()],
  // trình phát bản dựng trong khung chat dùng thẳng mã Remotion (remotion/src), chung 1 bản React
  resolve: { dedupe: ["react", "react-dom"], alias: { "@rm": at("../remotion/src"), "@remotion/player": at("../remotion/node_modules/@remotion/player"), remotion: at("../remotion/node_modules/remotion") } },
  server: {
    host: "127.0.0.1", port: 5173, strictPort: true, fs: { allow: [at("."), at("../remotion")] },
    hmr: { host: "127.0.0.1", clientPort: 5173 },
    // mở thẳng cổng 5173 cũng dùng được: API, media, trang HTML cũ lấy từ máy chủ Python
    proxy: { "^/(api|clone|media|fonts|versions|rpub|posts|chatkit|chatout)/": API, "^/[\\w.-]+\\.(js|html|css)$": API },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
