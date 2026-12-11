import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@/sim': new URL('./src/sim', import.meta.url).pathname,
    },
  },
});
