import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      // Проксируем API запросы на backend
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
      // Проксируем WebSocket
      '/ws': {
        target: 'ws://127.0.0.1:8080',
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
