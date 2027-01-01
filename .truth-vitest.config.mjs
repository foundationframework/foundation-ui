import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig } from '/srv/ottili/repo/ottili-platform/node_modules/.pnpm/vitest@3.2.7_@types+node@24.13.6_jsdom@25.0.1/node_modules/vitest/dist/config.js';
import react from '/srv/ottili/repo/ottili-platform/node_modules/.pnpm/node_modules/@vitejs/plugin-react/dist/index.js';

function foundationSourceResolver() {
  return {
    name: 'ottili-foundation-source-resolver',
    resolveId(source, importer) {
      if (!importer || !source.startsWith('.')) return null;
      const importerDir = dirname(importer);
      const candidates = [];
      const bare = join(importerDir, source);
      candidates.push(bare);
      if (source.endsWith('.js')) candidates.push(bare.slice(0, -3) + '.ts');
      if (source.startsWith('..')) {
        const stripped = source.slice(3);
        const srcVariant = join(importerDir, '..', 'src', stripped);
        candidates.push(srcVariant);
        if (source.endsWith('.js')) candidates.push(srcVariant.slice(0, -3) + '.ts');
      }
      for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [react(), foundationSourceResolver()],
  resolve: {
    alias: { '@ottili/foundation-ui': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  define: { 'process.env.NODE_ENV': '"test"' },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['__tests__/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
