import { defineConfig } from 'tsdown';

// One ESM file plus its type declarations, consumable by the API at runtime
// and by any frontend bundler.
export default defineConfig({
  entry: 'src/index.ts',
  format: 'esm',
  platform: 'neutral',
  sourcemap: true,
  dts: true,
  clean: true,
});
