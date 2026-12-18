/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages sirve el sitio en /simulador-pvb-pobreza/; todas las rutas de
// datos usan import.meta.env.BASE_URL para no romperse en producción.
export default defineConfig({
  base: '/simulador-pvb-pobreza/',
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
