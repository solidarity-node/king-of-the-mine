import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the app talks to the local game server and node through
// same-origin proxies, so no CORS setup is needed. It talks to the chain
// only to connect a wallet; the server records the results.
//
// WEB_PORT and API_PORT run a second copy beside the first, on its own game
// server: WEB_PORT=5183 API_PORT=8797, with the server started on PORT=8797.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(env.WEB_PORT ?? 5173),
    proxy: {
      "/rpc": { target: "http://127.0.0.1:26657", changeOrigin: true, rewrite: (p) => p.replace(/^\/rpc/, "") },
      "/api": {
        target: `http://127.0.0.1:${env.API_PORT ?? 8787}`,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ""),
      },
    },
  },
});
