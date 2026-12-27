import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

const proxy = {
  "/api": { target: "http://127.0.0.1:8000", changeOrigin: false },
};
export default defineConfig({
  plugins: [react()],
  server: {
    proxy,
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/.git/**",
        "**/.work/**",
        "**/input from user/**",
        "**/*.{crt,pem}",
      ],
    },
  },
  preview: { proxy, host: "127.0.0.1", port: 4173, strictPort: true },
  build: {
    rollupOptions: {
      input: {
        main: resolve("index.html"),
        callback: resolve("callback.html"),
      },
    },
  },
});
