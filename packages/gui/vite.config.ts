import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  esbuild: { jsx: 'automatic' },
  build: { outDir: '../../dist/gui', emptyOutDir: true, target: 'es2023' },
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4310',
        headers: { authorization: `Bearer ${process.env.DISTROSMITH_TOKEN ?? 'development'}` },
      },
    },
  },
});
