
import { afterEach, expect, test, vi } from 'vite-plus/test';

import { archivePublications, publicationTypes, publicationsSchema, recentPublications } from '../src/lib/publications.ts';
import { refreshPublications } from '../scripts/publications/refresh.ts';
import { fetchCris, selectCris } from '../scripts/publications/sources.ts';

const r = { id: 'one', type: 'A1 Journal article (peer-reviewed)', peerReviewed: true, title: 'One title', year: 2025, authors: 'Tokola, Teemu J.; Someone, Else', local_authors: [{ id: 'OY-17824' }] };
const w = { source: 'cris' as const, kind: r.type, peerReviewed: r.peerReviewed, title: r.title, year: r.year, firstAuthor: 'Teemu Tokola', url: 'https://oulu.cris.fi/en/publications/one' };

test('requires both the reviewed first byline and linked identity, not merely a coauthor or initials', () => {
  const result = selectCris([r, { ...r, authors: 'Someone, Else; Tokola, Teemu' }, { ...r, authors: 'Tokola, T.' }, { ...r, local_authors: [] }], 2017, 2026);
  expect(result.works).toHaveLength(1);
  expect(result.review).toHaveLength(2);
});

test('verified first authors qualify regardless of publication type or topic', () => {
  const dissertation = {
    id: 'a6dbc4fe-eb4f-473c-87c5-9ade324d270a', year: 2026, type: 'G5 Doctoral dissertation (articles)',
    title: 'Observing what is not there', peerReviewed: null, authors: 'Pietikäinen, Pekka', local_authors: [{ id: 'OY-16806' }],
  };
  const teaching = {
    id: 'OY-337901947', year: 2019, type: 'B3 Article in conference proceedings (non-peer-reviewed)',
    title: 'Digital Fabrication in Promoting Student Engagement and Motivation in University Courses', peerReviewed: false,
    authors: 'Tokola, Teemu; Saari, Niklas; Kälkäinen, Juha; Röning, Juha', local_authors: [{ id: 'OY-17824' }],
  };
  expect(selectCris([dissertation, teaching], 2017, 2026).works).toMatchObject([
    { firstAuthor: 'Pekka Pietikäinen', kind: dissertation.type, url: `https://oulu.cris.fi/en/publications/${dissertation.id}` },
    { firstAuthor: 'Teemu Tokola', kind: teaching.type, title: teaching.title },
  ]);
});

test('automatically includes Duong Bui’s verified first-author papers through 2025, but not after', () => {
  const records = [2024, 2025, 2026].map(year => ({
    id: `bui-${year}`, year, title: `Paper ${year}`, type: 'A4 Conference article', peerReviewed: true,
    authors: 'Bui, Duong; Halunen, Kimmo',
    local_authors: [{ id: '3bb832ff-f0b8-40dc-ba3f-0aff017f64da', name: 'Bui Thi Bach, Duong' }, { id: 'OY-19538' }],
  }));
  const { works } = selectCris(records, 2017, 2026);
  expect(works.map(w => [w.year, w.firstAuthor, w.reviewedCollaboration])).toEqual([
    [2024, 'Duong Bui', undefined], [2025, 'Duong Bui', undefined],
  ]);
});

test('uses the DOI supplied by the OuluCRIS record without requiring one', () => {
  const { works } = selectCris([r, { ...r, id: 'two', doi: 'https://doi.org/10.1000/ABC' }], 2017, 2026);
  expect(works.map(w => w.doi)).toEqual([undefined, '10.1000/abc']);
});

test('archive options come from distinct OuluCRIS types, including new and uncoded types', () => {
  const types = publicationTypes([w, w, { ...w, kind: 'Z12 Data paper' }, { ...w, kind: 'Abstract' }]);
  expect([...types.values()]).toMatchObject([
    { value: 'Abstract', label: 'Abstract', count: 1 },
    { value: 'Z12', label: 'Data paper', count: 1 },
    { value: 'A1', label: 'Journal article (peer-reviewed)', count: 2 },
  ]);
  const sharedCode = publicationTypes([w, { ...w, kind: 'A1 Another type' }]);
  expect(new Set([...sharedCode.values()].map(t => t.value)).size).toBe(2);
});

test('only an affirmative review flag qualifies for the Research page, regardless of type code', () => {
  const works = [
    { ...w, peerReviewed: null },
    { ...w, peerReviewed: false },
    { ...w, kind: 'Z12 New type' },
  ];
  expect(recentPublications({ start: 2017, end: 2026, works })).toEqual([works[2]]);
});

test('the archive retains all OuluCRIS types; the preview selects the five latest peer-reviewed records', () => {
  const cris = Array.from({ length: 6 }, (_, i) => ({ ...w, year: 2020 + i, url: `${w.url}${i}` }));
  const other = { ...w, year: 2026, kind: 'G5 Doctoral dissertation', peerReviewed: null, title: 'Thesis' };
  const data = { start: 2017, end: 2026, works: [other, ...cris] };
  expect(recentPublications(data).map(p => [p.source, p.year])).toEqual([2025, 2024, 2023, 2022, 2021].map(y => ['cris', y]));
  expect(archivePublications(data)).toEqual([other, ...cris.toReversed()]);
  const collaboration = { ...w, year: 2026, reviewedCollaboration: true as const };
  expect(recentPublications({ ...data, works: [collaboration, ...cris] })).not.toContain(collaboration);
  expect(publicationsSchema.safeParse({ ...data, works: [{ ...w, source: 'other' }] }).success).toBe(false);
  expect(publicationsSchema.safeParse({ ...data, works: [{ ...w, url: 'https://example.org/paper' }] }).success).toBe(false);
});

test('refresh needs only the OuluCRIS search and still guards against in-window removals and changed first authors', async () => {
  const expired = { ...w, year: 2016, url: `${w.url}-expired` };
  const previous = { start: 2016, end: 2025, works: [expired, w] };
  const request = vi.fn(() => { throw new Error('Unexpected index query'); });
  vi.stubGlobal('fetch', request);
  const sources = { end: 2026, cris: async () => ({ works: [w], review: [], pending: [] }) };
  expect((await refreshPublications(previous, sources)).works).toEqual([w]);
  expect(request).not.toHaveBeenCalled();
  for (const replacement of [{ ...w, url: `${w.url}-new` }, { ...w, firstAuthor: 'Other' }]) {
    await expect(refreshPublications(previous, { ...sources, cris: async () => ({ works: [replacement], review: [], pending: [] }) })).rejects.toThrow(w.url);
  }
});

afterEach(() => vi.unstubAllGlobals());

test('an incomplete CRIS response fails rather than looking like an empty bibliography', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ meta: { totalCount: 1, skip: 0 }, data: [] }));
  await expect(fetchCris(2017, 2026)).rejects.toThrow('Incomplete');
});

test.each([
  [{ refereedSwitch: '1' }, true],
  [{ refereedSwitch: '0' }, false],
  [{ refereed: '1' }, true],
  [{ refereed: '0' }, false],
  [{}, null],
  [undefined, null],
] as const)('uses the OuluCRIS review flag %j, not the English label', async (values, peerReviewed) => {
  const endpoint = 'https://oulu.cris.fi/api/public-research/publications';
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: URL) => {
    requests.push(url.href);
    if (url.href === `${endpoint}/${r.id}`) return Response.json({ id: r.id, formTypeAttributePath: { names: { en: r.type }, values },
      data: { authorsOfThePublication: { authors: r.authors, localAuthors: r.local_authors.map(author => ({ author })) } } });
    expect(url.origin + url.pathname).toBe(endpoint);
    expect(url.searchParams.get('localUnitIds')).toBe('3b406d02-d851-4482-824b-7579d12387b0');
    return Response.json({ meta: { totalCount: 1, skip: 0 }, data: [{ id: r.id, data: { titleOfPublication: { titleOfPublication: r.title },
      authorsOfThePublication: { authors: r.authors }, detailedPublicationInformation: { yearOfPublication: r.year } } }] });
  });
  expect((await fetchCris(2017, 2026)).works).toMatchObject([{ ...w, peerReviewed }]);
  expect(requests).toHaveLength(2);
});
