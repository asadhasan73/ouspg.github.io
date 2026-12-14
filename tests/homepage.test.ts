import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test, vi } from 'vite-plus/test';
import Homepage from '../src/pages/index.astro';
import { site } from '../src/data/site';
import { getCatalogue, getListings } from '../src/lib/snapshots';
import { colours, fonts } from '../src/styles/brand';

test('the homepage renders a document with a primary heading', async () => {
  const container = await AstroContainer.create();
  const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  let html: string;
  try {
    html = await container.renderToString(Homepage);
    expect(request).not.toHaveBeenCalled();
  } finally {
    request.mockRestore();
  }
  const { courses } = await getCatalogue();
  expect(html).toContain(`${courses.filter(c => !c.discontinued && c.degree === 'BSc').length} bachelor’s`);
  const listings = await getListings({ allowMissing: true });
  if (listings) {
    const count = listings.theses.filter(work => work.supervisors?.length).length;
    expect(html).toMatch(new RegExp(`>${count}</strong>\\s*<span[^>]*>Supervised theses`));
  }

  const { document } = parseHTML(html);
  const root = document.documentElement;
  expect(document.title).toBe(`${site.shortName} · ${site.name}`);
  expect(root.getAttribute('lang')).toBe('en');
  expect(document.querySelector('h1')?.textContent.trim()).toBeTruthy();

  expect(document.querySelectorAll('[style*="--ink:"]')).toHaveLength(1);
  expect(root.style.getPropertyValue('--ink')).toBe(colours.ink);
  expect(root.style.getPropertyValue('--font-heading')).toContain(fonts.heading);
});
