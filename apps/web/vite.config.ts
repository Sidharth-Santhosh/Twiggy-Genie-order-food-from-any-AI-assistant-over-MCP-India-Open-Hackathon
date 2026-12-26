import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { FAVICON_PNG_BASE64, LOGO_PNG_BASE64 } from './src/assets/brandPngBase64';

function brandPngAssetsPlugin() {
  const writeAssets = (outDir: string) => {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'logo.png'), Buffer.from(LOGO_PNG_BASE64, 'base64'));
    fs.writeFileSync(path.join(outDir, 'favicon.png'), Buffer.from(FAVICON_PNG_BASE64, 'base64'));
  };
  return {
    name: 'twiggy-brand-png-assets',
    closeBundle() {
      writeAssets(path.resolve(__dirname, 'dist'));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), brandPngAssetsPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          router: ['react-router-dom'],
          motion: ['framer-motion'],
          supabase: ['@supabase/supabase-js'],
          icons: ['lucide-react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
      '/mcp': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
});
