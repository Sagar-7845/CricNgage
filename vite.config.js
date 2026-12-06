import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Tests get their own cache folder so they never collide with a running dev server.
  cacheDir: process.env.VITEST ? 'node_modules/.vitest-cache' : 'node_modules/.vite',
  test: {
    environment: 'node',
    fileParallelism: false,
    include: ['src/**/*.test.js'],
  },
});
