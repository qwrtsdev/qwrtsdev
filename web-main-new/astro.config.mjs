// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import sitemap from '@astrojs/sitemap';

import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

// https://astro.build/config
export default defineConfig({
  site: 'https://qwrts.dev',
  output: 'static',
  integrations: [sitemap()],
  // Pages stay static; only /api/rebuild runs on demand (Notion webhook + daily cron).
  adapter: vercel(),
  // Load the next page on hover, so navigation feels instant (Doherty threshold).
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  // /music cover art: downloaded and resized at build time.
  image: { remotePatterns: [{ protocol: 'https', hostname: 'i.scdn.co' }] },
  // Dark, terminal-style code blocks.
  markdown: { shikiConfig: { theme: 'github-dark' } },
  // Self-hosted at build time: no request to Google from the browser.
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Geist',
      cssVariable: '--font-geist',
      weights: [400, 500],
      subsets: ['latin'],
      fallbacks: ['ui-sans-serif', 'system-ui', 'sans-serif'],
    },
    {
      provider: fontProviders.google(),
      name: 'Noto Sans Thai',
      cssVariable: '--font-thai',
      weights: [400, 500],
      subsets: ['thai'],
      // Thai-only unicode-range: Latin falls through to Geist (see global.css).
      fallbacks: [],
      optimizedFallbacks: false,
    },
  ],
  vite: {
    plugins: [tailwindcss()]
  }
});
