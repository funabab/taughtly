import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  // The notices that bundled libraries ask for. The fonts are in public/font-licenses.txt.
  vite: () => ({ plugins: [tailwindcss()], build: { license: { fileName: 'licenses.md' } } }),
  zip: { artifactTemplate: 'taughtly-recorder-{{version}}-{{browser}}.zip' },
  manifest: ({ mode }) => ({
    name: 'Taughtly Recorder',
    description:
      'Record a browser task as clear written steps. You choose the site, review every step, then copy it or send it to Taughtly.',
    minimum_chrome_version: '116',
    permissions: ['activeTab', 'scripting', 'sidePanel', 'storage'],
    // One site at a time, asked for when a recording starts and given back when it ends (SF-05).
    optional_host_permissions:
      mode === 'testing' ? ['https://*/*', 'http://localhost/*'] : ['https://*/*'],
    incognito: 'not_allowed',
    action: { default_title: 'Record this page with Taughtly' },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
  }),
});
