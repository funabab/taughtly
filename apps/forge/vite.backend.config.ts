import { defineConfig } from 'vite';

/**
 * Forge's own Webpack step cannot resolve the `.js` import paths our TypeScript packages use, so
 * the functions are bundled here and uploaded as they are (`app.package` in manifest.yml).
 */
export default defineConfig({
  build: {
    ssr: 'src/index.ts',
    outDir: 'dist',
    target: 'node24',
    rolldownOptions: { output: { format: 'cjs', entryFileNames: 'index.js' } },
  },
  ssr: { noExternal: true },
});
