import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { create, type Font } from 'fontkitten';
import { parseHTML } from 'linkedom';
import sharp from 'sharp';
import { site, socialCard } from '../src/data/site.ts';
import { colours, fonts } from '../src/styles/brand.ts';

const { ink, accent } = colours;
const { width, height, filename } = socialCard;
const badge = { x: 936, y: 265, width: 316 };

async function loadFont(family: string) {
  const name = family.toLowerCase();
  const file = import.meta.resolve(`@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`);
  const font = create(await readFile(new URL(file)));
  if (font.isCollection) throw new Error(`Expected a single ${name} font`);
  return font;
}

// Draw the site's own glyphs so the result doesn't depend on fonts installed on CI.
function lettering(font: Font, text: string, tracking = 0) {
  let width = 0;
  const path = font.glyphsForString(text).map(glyph => {
    const outline = glyph.path.translate(width, 0).toSVG();
    width += glyph.advanceWidth + tracking;
    return outline;
  }).join('');
  return {
    width: width / font.unitsPerEm,
    draw(x: number, y: number, size: number, colour: string, stroke: number) {
      const scale = size / font.unitsPerEm;
      return `<path transform="translate(${x} ${y}) scale(${scale} ${-scale})" fill="${colour}" stroke="${colour}" stroke-width="${stroke}" stroke-linejoin="round" d="${path}"/>`;
    },
  };
}

function balancedLines(text: string) {
  const middle = text.length / 2;
  const spaces = [...text.matchAll(/ /g)].map(match => match.index);
  const [split] = spaces.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  return split ? [text.slice(0, split), text.slice(split + 1)] : [text];
}

function headline(font: Font, title: string) {
  const line = (value: string) => lettering(font, value, -26);
  const full = line(title);
  const lines = full.width > 8 ? balancedLines(title).map(line) : [full];
  const size = Math.min(lines.length === 1 ? 136 : 88, 602 / Math.max(...lines.map(l => l.width)));
  return lines.map((l, i) => l.draw(72, 254 - (lines.length - 1 - i) * size * 1.1, size, ink, 32)).join('');
}

export async function cardRenderer() {
  const [heading, body, logo] = await Promise.all([
    loadFont(fonts.heading),
    loadFont(fonts.body),
    sharp('src/assets/ouspg.svg').resize(badge.width).png().toBuffer({ resolveWithObject: true }),
  ]);
  const mark = {
    input: logo.data,
    left: Math.round(badge.x - logo.info.width / 2),
    top: Math.round(badge.y - logo.info.height / 2),
  };
  const name = balancedLines(site.name).map((text, i) => lettering(body, text, -12).draw(76, 353 + 56 * i, 47, accent, 10));
  const brand = `
    <rect width="${width}" height="${height}" fill="${colours.surface}"/>
    <g fill="none" stroke="${colours.line}" stroke-width="2">
      <circle cx="${badge.x}" cy="${badge.y}" r="190"/>
      <circle cx="${badge.x}" cy="${badge.y}" r="214" stroke-dasharray="2 10"/>
      <path d="M72 502H1128"/>
    </g>
    <path d="M72 502H174" stroke="${accent}" stroke-width="8"/>
    ${name.join('')}
    ${lettering(body, site.university).draw(76, 578, 31, ink, 12)}
    ${lettering(body, new URL(site.url).hostname).draw(940, 578, 31, accent, 12)}
    <path d="m1102 577 23-23m-17 0h17v17" fill="none" stroke="${accent}" stroke-width="3.5"/>`;
  return (title: string) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${brand}${headline(heading, title)}</svg>`;
    return sharp(Buffer.from(svg)).composite([mark]).png().toBuffer();
  };
}

export function cardTitleFromPage(html: string, pathname: string) {
  const { document } = parseHTML(html);
  const title = document.head.querySelector('meta[property="og:image"]')?.getAttribute('data-card-title');
  if (!title?.trim()) throw new Error(`Missing social card title for ${pathname}`);
  return title;
}

export const socialCards: AstroIntegration = {
  name: 'ouspg-social-cards',
  hooks: {
    'astro:build:done': async ({ dir, pages }) => {
      const render = await cardRenderer();
      for (const { pathname } of pages) {
        const folder = join(fileURLToPath(dir), pathname);
        const html = await readFile(join(folder, 'index.html'), 'utf8');
        await writeFile(join(folder, filename), await render(cardTitleFromPage(html, pathname)));
      }
    },
  },
};
