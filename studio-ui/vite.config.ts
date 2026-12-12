import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// `npm run dev` proxies the API to a running `vp studio` (default port 4318).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1100},
  server: {proxy: {'/api': {target: `http://127.0.0.1:${process.env.STUDIO_PORT ?? 4318}`, headers: {host: 'localhost'}}}},
});
