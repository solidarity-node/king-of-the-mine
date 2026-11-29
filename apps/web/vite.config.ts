import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the app talks to the local game server and node through
// same-origin proxies, so no CORS setup is needed. It talks to the chain
// only to connect a wallet; the server records the results.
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
