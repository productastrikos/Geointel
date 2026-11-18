import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      exclude: ['**/node_modules/**', 'dist/**', 'dist-server/**'],
      setupFiles: ['server/test/setup.ts'],
      hookTimeout: 120_000,
    },
  }),
);
