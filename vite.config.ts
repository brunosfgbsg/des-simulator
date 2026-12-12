import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// A app funciona totalmente offline: o service worker guarda todos os ficheiros
// na primeira visita e a app pode ser instalada no computador, tablet ou telemóvel.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'DES Simulator',
        short_name: 'DES',
        description: 'Simulação de eventos discretos com editor gráfico de blocos',
        lang: 'pt-PT',
        theme_color: '#1f2937',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,json}'] },
    }),
  ],
  test: { environment: 'node' },
});
