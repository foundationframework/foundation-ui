import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Source files in this package are written with explicit `.js` specifiers (ESM convention,
 * `verbatimModuleSyntax`), but the actual files on disk are `.ts`. Vite does not rewrite a
 * *relative* `.js` specifier to `.ts` for files outside its own dependency crawl, and tests in
 * `__tests__/` import `../theme.js` / `../data.js` while those files live in `src/`. This
 * plugin closes both gaps so the test suite resolves against the real source rather than the
 * built `dist/` — keeping the tests a faithful check of what ships.
 */
function foundationSourceResolver() {
  return {
    name: 'ottili-foundation-source-resolver',
    resolveId(source: string, importer: string | undefined) {
      if (!importer || !source.startsWith('.')) return null;
      const importerDir = dirname(importer);
      const candidates: string[] = [];
      const bare = join(importerDir, source);
      candidates.push(bare);
      // `.js` -> `.ts` swap on the same path.
      if (source.endsWith('.js')) candidates.push(bare.slice(0, -3) + '.ts');
      // `../X` -> `../src/X` (tests sit one level below the package root).
      if (source.startsWith('..')) {
        const srcVariant = join(importerDir, '..', 'src', source.replace(/^\.\.\//, ''));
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
  plugins: [foundationSourceResolver()],
  resolve: {
    alias: { '@ottili/foundation-ui': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  /*
   * The sandbox ships NODE_ENV=production, and React's `index.js` picks
   * `cjs/react.production.js` off that. Production `act()` throws, so every
   * render() call in the suite fails before a single assertion runs. Force
   * the dev build for tests: `define` rewrites the literal
   * `process.env.NODE_ENV` read at module load, which is what the react
   * entry checks. FIXED: the previous version nested this inside `resolve`,
   * where Vite ignores it — every test rendered production React.
   */
  define: { 'process.env.NODE_ENV': '"test"' },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['__tests__/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
  },
});
