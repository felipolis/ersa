import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: process.env.SITE_ADDRESS ?? 'http://localhost:4831',
  server: { port: 4831 },
  i18n: { defaultLocale: 'pt', locales: ['pt', 'en'] },
  // The page's policy refuses anything inline.
  build: { inlineStylesheets: 'never' },
  vite: { plugins: [tailwindcss()], build: { assetsInlineLimit: 0 } },
});
