import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import sharp from 'sharp';
import { expect, test } from 'vite-plus/test';
import { cardRenderer, cardTitleFromPage } from '../scripts/social-cards';
import { site, socialCard } from '../src/data/site';
import SiteLayout from '../src/layouts/SiteLayout.astro';

test('sharing a filtered page uses the canonical page and its own absolute image URL', async () => {
  const container = await AstroContainer.create();
  const props = { title: 'Publications · Research & teaching', description: 'Research publications' };
  const canonical = `${site.url}/research/publications/`;
  const request = new Request(`${canonical}?year=2026`);
  const html = await container.renderToString(SiteLayout, { request, props });
  const { document } = parseHTML(html);
  const og = (key: string) => document.querySelector(`meta[property="og:${key}"]`)?.getAttribute('content');
  const twitter = (key: string) => document.querySelector(`meta[name="twitter:${key}"]`)?.getAttribute('content');
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(canonical);
  expect(og('url')).toBe(canonical);
  expect(document.title).toBe(`${props.title} · ${site.shortName}`);
  expect(og('title')).toBe(document.title);
  expect(og('description')).toBe(props.description);
  expect(og('image')).toBe(canonical + socialCard.filename);
  expect(og('image:width')).toBe(String(socialCard.width));
  expect(og('image:height')).toBe(String(socialCard.height));
  expect(og('image:alt')).toBe(`${props.title} · ${site.name}`);
  expect(cardTitleFromPage(html, canonical)).toBe(props.title);
  expect(twitter('card')).toBe('summary_large_image');
  for (const key of ['title', 'description', 'image', 'image:alt']) expect(twitter(key)).toBe(og(key));
});

test('the build rejects a missing card heading instead of guessing from the browser title', () => {
  const html = '<html><head><title>Research · OUSPG</title></head></html>';
  expect(() => cardTitleFromPage(html, '/research/')).toThrow('Missing social card title for /research/');
});

test('short and long page titles generate distinct large PNG previews', async () => {
  const render = await cardRenderer();
  const home = await render(site.shortName);
  const theses = await render('Writing a thesis with OUSPG');
  expect(home.equals(theses)).toBe(false);
  for (const image of [home, theses]) {
    expect(await sharp(image).metadata()).toMatchObject({ format: 'png', width: 1200, height: 630 });
  }
});
