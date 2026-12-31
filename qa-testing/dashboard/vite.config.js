import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4000,
    strictPort: true,
    proxy: {
      '/qa-api': {
        target: 'http://127.0.0.1:4001',
        changeOrigin: true,
      },
      '/qa-media': {
        target: 'http://127.0.0.1:4001',
        changeOrigin: true,
      },
      '/qa-ws': {
        target: 'ws://127.0.0.1:4001',
        ws: true,
      },
    },
  },
});
