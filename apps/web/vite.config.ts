import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During development the website runs on http://localhost:5173 and the game
// server (wrangler) on http://localhost:8787. The proxy forwards /api requests
// (including WebSockets) so the browser only ever talks to one address,
// exactly like in production.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8787', ws: true, changeOrigin: true },
    },
  },
});
