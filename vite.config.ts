import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative asset paths so the build also works from a sub-folder.
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2022' },
});
