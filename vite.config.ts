import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  // Multi-page: index.html is the game, viewer.html is the player motion viewer.
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: { main: 'index.html', viewer: 'viewer.html', 'enemy-preview': 'enemy-preview.html' } },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
