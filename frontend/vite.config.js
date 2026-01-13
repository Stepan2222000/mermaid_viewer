import { defineConfig } from 'vite';

// Поддержка параллельных инстансов:
// BACKEND_PORT=8081 npm run dev -- --port 5174
const backendPort = process.env.BACKEND_PORT || '8080';
const frontendPort = process.env.PORT || '5173';

export default defineConfig({
  server: {
    port: parseInt(frontendPort),
    proxy: {
      // Проксируем API запросы на backend
      '/api': {
        target: `http://127.0.0.1:${backendPort}`,
        changeOrigin: true,
      },
      // Проксируем WebSocket
      '/ws': {
        target: `ws://127.0.0.1:${backendPort}`,
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
