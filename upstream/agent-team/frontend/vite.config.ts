import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  // 经典模式挂在 /classic/；资源必须带同一前缀，否则和新界面的 /assets 串包。
  base: '/classic/',
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  build: {
    outDir: '../wda/web_next',
    emptyOutDir: true,
  },
  server: {
    port: 5199,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8848', changeOrigin: true },
      '/ws': { target: 'ws://127.0.0.1:8848', ws: true },
    },
  },
});
