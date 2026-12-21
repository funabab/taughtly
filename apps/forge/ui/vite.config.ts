import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Forge serves Custom UI from a nested path, so asset URLs must be relative.
  base: './',
  plugins: [tailwindcss(), react()],
});
