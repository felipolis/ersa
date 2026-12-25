import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const services = { rooms: 4832, relay: 4833, calls: 4834 };
const at = (port: number) => `http://127.0.0.1:${port}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  worker: { format: 'es' },
  build: {
    target: 'es2024',
    // Everything comes as a file of this address: the page's policy refuses anything inline.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  server: {
    host: '127.0.0.1',
    port: 4830,
    strictPort: true,
    // The same single address of production, where Envoy does this.
    proxy: {
      '/api/rooms': at(services.rooms),
      '/api/calls': at(services.calls),
      '/relay': { target: at(services.relay), ws: true },
    },
  },
});
