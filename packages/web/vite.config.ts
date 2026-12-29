import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, './src'),
      '@moyu/game-core': path.resolve(rootDir, '../game-core/src/index.ts'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (normalized.includes('/node_modules/')) {
            return 'vendor';
          }
          if (normalized.includes('/packages/game-core/src/narrative/officialPacks/')) {
            return 'core-story-packs';
          }
          if (normalized.includes('/packages/game-core/src/narrative/')) {
            return 'core-narrative';
          }
          if (
            normalized.includes('/packages/game-core/src/character/roster/zhongtuRoster') ||
            normalized.includes('/packages/game-core/src/character/roster/legendTagMembers') ||
            normalized.includes('/packages/game-core/src/character/roster/legendarySheets') ||
            normalized.includes('/packages/game-core/src/character/deepKits') ||
            normalized.includes('/packages/game-core/src/character/expandDeepKits') ||
            normalized.includes('/packages/game-core/src/character/starTracks')
          ) {
            return 'core-roster-data';
          }
        },
      },
    },
  },
  server: {
    /** 单进程监听，localhost 与 127.0.0.1 同一套代码 */
    host: true,
    allowedHosts: true,
    port: 5173,
    strictPort: true,
    open: false,
  },
});
