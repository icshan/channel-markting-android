import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Vite config for the admin web app.
// API requests under /api/* are proxied to the Node server during dev so the
// app can use relative URLs and avoid CORS during local development.
export default defineConfig({
  base: process.env.VITE_APP_BASE_PATH ?? "/",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        // 使用 127.0.0.1 而非 localhost，避免 Node 18+ 将 localhost 解析为 IPv6 (::1)
        // 而后端只监听 IPv4 时出现 ECONNREFUSED。
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
