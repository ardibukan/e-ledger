// vitest.config.ts
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      // Mengaktifkan fungsi global (describe, test, expect) tanpa perlu import manual
      globals: true,
      // Gunakan 'node' untuk logika murni/backend, atau 'jsdom' untuk pengujian DOM/React
      environment: 'node',
      // Pola lokasi file pengujian
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
    },
  })
);