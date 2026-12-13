import { expect, test } from 'vite-plus/test';
import type { ListingPerson } from '../src/lib/listings/config';
import { checkBaseline, checkThesisHistory, reviewReorder } from '../src/lib/listings/baseline';
import { uniqueWorks } from '../src/lib/listings/model';
import { repositories } from '../src/lib/listings/github/repositories';

import { searchPerson, type Item } from '../src/lib/listings/oulurepo/search';
import { thesisReviewSchema } from '../src/lib/listings/thesis-review';
import { theses } from '../src/lib/listings/oulurepo/theses';

const field = (value: string, place = 0) => ({ value, place });
const thesis: Item = {
  type: 'item', handle: '11111/1', name: 'Sample thesis', metadata: {
    'dc.type.publication': [field('masterThesis')],
    'dc.contributor.author': [field('Student')],
    'dc.contributor.thesisadvisor': [field('Instructor')],
    'dc.contributor.reviewer': [field('Second', 1), field('First')],
  },
};
const paper: Item = { ...thesis, handle: '11111/2', name: 'Sample publication', metadata: {
  'dc.type.publication': [field('article')],
  'dc.contributor.author': [field('Author A'), field('Author B', 1)],
  'dc.relation.doi': [field('https://doi.org/10.1234/PAPER')],
} };
const search = async () => [thesis, paper];

test('theses match the configured advisor or reviewer position', async () => {
  const selectors: ListingPerson[] = [
    { name: 'Instructor', roles: ['instructor'] },
    { name: 'First', roles: ['firstReviewer'] },
    { name: 'Second', roles: ['secondReviewer'] },
  ];
  for (const selector of selectors) {
    expect(await theses([selector], search, {})).toHaveLength(1);
  }
  expect(await theses([
    { name: 'Second', roles: ['firstReviewer'] }, { name: 'First', roles: ['secondReviewer'] },

  ], search, {})).toEqual([]);
});

test('blocklist inclusion respects roles, dates and independent supervisor attribution', async () => {
  const people: ListingPerson[] = [
    { name: 'Instructor', roles: ['instructor'], thesisSince: '2026-09-01' },
    { name: 'First', roles: ['firstReviewer'], thesisSince: '2026-09-01' },
  ];
  const dates = ['2026-08-31', '2026-09-01', '2026-09', '2026', '2027'];
  const items = dates.map((issued, i) => ({ ...thesis, handle: '11111/' + (i + 2), metadata: { ...thesis.metadata, 'dc.date.issued': [field(issued)] } }));
  const query = async () => [thesis, ...items];
  const filtered = await theses(people, query, {});
  expect(filtered.map(work => work.issued)).toEqual(['2026-09-01', '2026-09', '2027']);
  const shared = await theses([...people, { name: 'Second', roles: ['secondReviewer'] }], query, {});
  expect(shared.find(work => work.issued === '2026-08-31')?.supervisors).toEqual([]);
});

test('blocklists include new matches automatically and honour explicit exclusions', async () => {
  const person: ListingPerson = { name: 'Instructor', roles: ['instructor'], thesisMode: 'blocklist' };
  const reviews = thesisReviewSchema.parse({ Instructor: { thesisHandles: { [thesis.handle]: thesis.name } } });
  expect(await theses([person], search, {})).toHaveLength(1);
  expect(await theses([person], search, reviews)).toEqual([]);
});

test('allowlists require a decision even if another person automatically includes the thesis', async () => {
  const person: ListingPerson = { name: 'Instructor', roles: ['instructor'], thesisMode: 'allowlist' };
  const people: ListingPerson[] = [{ name: 'First', roles: ['firstReviewer'] }, person];
  await expect(theses(people, search, {})).rejects.toThrow(/Instructor: Sample thesis.*11111\/1/);
  const handle = { [thesis.handle]: thesis.name };
  for (const include of [false, true]) {
    const row = { reviewedHandles: include ? {} : handle, thesisHandles: include ? handle : {} };
    const result = await theses(people, search, { Instructor: row });
    expect(result.map(work => work.supervisors)).toEqual([include ? ['Instructor'] : []]);
    expect(await theses([person], search, { Instructor: row })).toHaveLength(include ? 1 : 0);
  }
});

test('contradictory decisions for one person fail validation', () => {
  const handle = { [thesis.handle]: thesis.name };
  expect(() => thesisReviewSchema.parse({ Instructor: { reviewedHandles: handle, thesisHandles: handle } })).toThrow();
});

test('theses deduplicate by handle or normalized DOI and sort newest first', async () => {
  const [work] = await theses([{ name: 'Instructor', roles: ['instructor'] }], search, {});
  const first = { ...work!, doi: 'https://doi.org/10.1234/THESIS' };
  const duplicate = { ...first, id: 'hdl:2', doi: '10.1234/thesis' };
  const newer = { ...work!, id: 'hdl:3', issued: '2025' };
  expect(uniqueWorks([duplicate, first, newer, newer])).toEqual([newer, first]);
});

test('partial or malformed discovery responses fail', async () => {
  const truncated = { _embedded: { searchResult: { page: { number: 0, totalPages: 1, totalElements: 2 } } } };
  await expect(searchPerson('First', async () => Response.json(truncated))).rejects.toThrow(/Incomplete/);
  await expect(searchPerson('First', async () => Response.json({}))).rejects.toThrow();
});

test('baseline rejects removals and reordering even during explicit updates', () => {
  const old = { publications: ['a', 'b'] };
  for (const next of [['a'], ['b', 'a'], ['a', 'a', 'b']]) {
    expect(() => checkBaseline(old, { publications: next }, true)).toThrow();
  }
  const additions = { publications: ['new', 'a', 'b'] };
  expect(() => checkBaseline(old, additions)).toThrow(/listings:update/);
  expect(() => checkBaseline(old, additions, true)).not.toThrow();
});

test('only thesis additions are automatic; duplicate IDs, reorderings and other lists still require attention', () => {
  const approved = { theses: ['a', 'b'], supervisedTheses: ['b'], repositories: [] };
  const next = { ...approved, theses: ['c', 'a', 'b'], supervisedTheses: ['c', 'b'] };
  expect(() => checkBaseline(approved, next)).not.toThrow();
  expect(() => checkBaseline(approved, { ...next, theses: ['a', 'b', 'b'] })).toThrow('Duplicate');
  expect(() => checkBaseline(approved, { ...next, theses: ['b', 'a'] })).toThrow('order changed');
  expect(() => checkBaseline(approved, { ...next, repositories: ['repo'] })).toThrow('New entries');
  expect(() => reviewReorder(approved, next)).toThrow('New entries');
});

test('reviewed corrections supersede the old snapshot without allowing an unrelated disappearance', () => {
  const previous = { theses: ['a', 'b', 'c'], supervisedTheses: ['a', 'b'], repositories: [] };
  const revised = { ...previous, theses: ['c', 'a'], supervisedTheses: ['a'] };
  expect(() => checkThesisHistory(previous, revised, revised, [])).toThrow('missing b');
  expect(() => checkThesisHistory(previous, revised, revised, ['b'])).not.toThrow();
  const reordered = { ...previous, theses: ['b', 'a', 'c'] };
  expect(() => checkThesisHistory(previous, reordered, reordered, [])).not.toThrow();
  expect(() => checkThesisHistory(previous, reordered, { ...previous, theses: ['a', 'c'] }, [])).toThrow('order changed');
});

test('reorder review groups shifted neighbours and reports one-based positions', () => {
  const old = { publications: ['a', 'b', 'c', 'd'], theses: ['x'] };
  expect(reviewReorder(old, old)).toEqual([]);
  expect(reviewReorder(old, { ...old, publications: ['a', 'd', 'b', 'c'] })).toEqual([
    { listing: 'publications', from: 2, to: 3, ids: ['b', 'c'] },
    { listing: 'publications', from: 4, to: 2, ids: ['d'] },
  ]);
});

test('reorder review cannot approve changes to listing membership', () => {
  const old = { publications: ['a', 'b'], theses: ['x'] };
  const reordered = { ...old, publications: ['b', 'a'] };
  for (const theses of [[], ['x', 'y'], ['x', 'x'], ['y']]) {
    expect(() => reviewReorder(old, { ...reordered, theses })).toThrow();
  }
  expect(() => reviewReorder(old, { ...reordered, other: [] })).toThrow();
  expect(() => reviewReorder(old, { publications: reordered.publications })).toThrow();
  expect(() => reviewReorder({ publications: ['a', 'a'] }, { publications: ['a', 'b'] })).toThrow(/Duplicate/);
});

test('GitHub fetches only listed repositories and groups live metadata by topic', async () => {
  const config = { organization: 'ouspg', repositories: ['Example'], topics: ['learning', 'privacy', 'web'] };
  const repo = { name: 'Example', owner: { login: 'ouspg' }, description: 'API description',
    html_url: 'https://github.com/ouspg/Example', topics: ['learning', 'privacy'] };
  const result = await repositories(config, async url => {
    expect(String(url)).toBe('https://api.github.com/repos/ouspg/Example');
    return Response.json(repo);
  });
  expect(result.selected[0]?.description).toBe('API description');
  expect(result.byTopic).toEqual({ learning: result.selected, privacy: result.selected, web: [] });
  await expect(repositories(config, async () => new Response(null, { status: 404 }))).rejects.toThrow(/ouspg\/Example/);
});
