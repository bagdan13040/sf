import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const isTauri = process.env.TAURI_ENV_TARGET_TRIPLE !== undefined;

export default defineConfig({
  plugins: [react()],

  // Tauri v2 требует поддержки chrome105+
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    // В Tauri используем современный target; в браузере — совместимый
    target: isTauri ? ['es2021', 'chrome105', 'safari13'] : ['es2015'],
    // Не сжимаем в dev режиме Tauri
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },

  server: {
    port: 3000,
    strictPort: true,        // Tauri ожидает конкретный порт
    host: '127.0.0.1',       // Tauri WebView — только localhost
    watch: {
      ignored: ['**/src-tauri/**'],
    }
  },

  // Открываем переменные окружения Tauri в React
  envPrefix: ['VITE_', 'TAURI_'],

  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
})
