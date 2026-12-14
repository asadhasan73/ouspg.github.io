import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test } from 'vite-plus/test';
import PeopleDirectory from '../src/components/PeopleDirectory.astro';
import { people } from '../src/data/people';

async function renderDirectory(roster?: typeof people) {
  const container = await AstroContainer.create();
  const request = new Request('https://ouspg.github.io/people/');
  const html = await container.renderToString(PeopleDirectory, { request, props: { people: roster } });
  return parseHTML(html).document;
}

test('the directory renders the roster and opens external profiles in a new tab', async () => {
  const directory = await renderDirectory();

  const team = '[aria-labelledby="current-members"] .person-card';
  const affiliates = '[aria-labelledby="alumni-and-affiliates"] .person-card';
  expect([...directory.querySelectorAll(`${team} h3`)].map(name => name.textContent))
    .toEqual(people.filter(person => person.status === 'current').map(person => person.name));
  expect([...directory.querySelectorAll(`${affiliates} h3`)].map(name => name.textContent))
    .toEqual(people.filter(person => person.status !== 'current').map(person => person.name ?? 'Anonymous'));
  const links = [...directory.querySelectorAll('.person-card a')];
  expect(links.map(link => link.getAttribute('href')).sort()).toEqual(people.flatMap(person => person.url ?? []).sort());
  for (const link of links) {
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')?.split(/\s+/)).toContain('noopener');
  }
  expect(directory.querySelector('a[href="#alumni-and-affiliates"]')?.getAttribute('target')).toBeNull();
  for (const card of directory.querySelectorAll(affiliates)) {
    expect(card.querySelector('.person-status')?.textContent).toBe('Alumni');
  }
});

test('profile links accept a string or a nonempty array and stay in the supplied order', async () => {
  const scholar = 'https://scholar.google.com/citations?user=example';
  const cris = 'https://oulu.cris.fi/en/persons/example';
  const directory = await renderDirectory([
    { status: 'current', name: 'One', title: 'Researcher', url: scholar },
    { status: 'current', name: 'Two', title: 'Researcher', url: [scholar] },
    { status: 'current', name: 'Three', title: 'Researcher', url: [cris, scholar] },
    { status: 'current', name: 'Four', title: 'Researcher' },
  ]);
  const cards = [...directory.querySelectorAll('.person-card')];
  expect(cards.map(card => [...card.querySelectorAll('a')].map(link => link.getAttribute('href'))))
    .toEqual([[scholar], [scholar], [cris, scholar], []]);
  const links = [...cards[2]!.querySelectorAll('a')];
  expect(links.map(link => link.textContent?.trim())).toEqual(['OuluCRIS', 'Google Scholar']);
  for (const link of links) {
    expect(link.getAttribute('aria-label')).toContain('profile of Three');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')?.split(/\s+/)).toContain('noopener');
  }
});
