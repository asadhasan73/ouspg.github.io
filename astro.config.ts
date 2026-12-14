import { satteri } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';
import { socialCards } from './scripts/social-cards.ts';
import { site } from './src/data/site.ts';

export default defineConfig({
  site: site.url,
  integrations: [mdx({ processor: satteri() }), socialCards],
  vite: {
    clearScreen: false,
    server: {
      allowedHosts: ['mac.tailf7cf2f.ts.net'],
    },
  },
});
