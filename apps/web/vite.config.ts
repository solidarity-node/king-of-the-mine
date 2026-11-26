import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the app talks to a local gnodev node and the local server
// through same-origin proxies, so no CORS setup is needed.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/rpc": { target: "http://127.0.0.1:26657", changeOrigin: true, rewrite: (p) => p.replace(/^\/rpc/, "") },
      "/api": { target: "http://127.0.0.1:8787", changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, "") },
    },
  },
});
