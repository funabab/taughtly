import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: 'SkillForge Recorder',
    description: 'Teach a browser workflow to SkillForge by demonstrating it.',
    // Origins are granted one at a time by the user (SF-05), so none are requested here.
    permissions: [],
  },
});
