import { defineConfig } from 'tsdown';

// Bundles the API's own code into dist/; npm dependencies and the workspace
// contracts package stay external and are resolved from node_modules at runtime.
export default defineConfig({
  entry: { main: 'src/main.ts', migrate: 'src/db/migrate.ts', 'seed-demo': 'src/db/seed-demo.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node24',
  sourcemap: true,
  dts: false,
  clean: true,
  // The package is "type": "module", so plain .js is already ESM.
  fixedExtension: false,
});
