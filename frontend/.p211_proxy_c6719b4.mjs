// Temporary isolated real-frontend launch override; tracked Vite config is unchanged.
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config.js';

export default defineConfig(mergeConfig(base, {
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://127.0.0.1:5011', changeOrigin: true },
      '/socket.io': { target: 'http://127.0.0.1:5011', changeOrigin: true, ws: true },
    },
  },
}));
