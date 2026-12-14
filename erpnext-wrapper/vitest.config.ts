import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is needed so Nest's decorators emit metadata (esbuild does not).
export default defineConfig({
  test: { globals: false, environment: 'node', include: ['src/**/*.spec.ts', 'test/**/*.e2e-spec.ts'] },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
