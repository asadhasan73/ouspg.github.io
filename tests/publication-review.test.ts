import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import type { PublicationAuthor } from '../src/data/author.config.ts';
import { decide, ledgerSchema, policy, requireDecisions, suggestFirstIdentity } from '../scripts/publications/policy.ts';
import { refreshPublications } from '../scripts/publications/refresh.ts';
import { saveLedger } from '../scripts/publications/review.ts';
import { selectCris, type CrisRecord } from '../scripts/publications/sources.ts';

const empty = ledgerSchema.parse({ papers: {} });
const kimmo: PublicationAuthor = {
  name: 'Kimmo Halunen', cris: 'OY-19538', firstAuthor: 'automatic', watchCollaborations: true,
};
const guest: PublicationAuthor = { name: 'Ada Example', cris: 'guest', firstAuthor: 'review' };
const records: CrisRecord[] = [2024, 2025].map(year => ({
  year, id: `paper-${year}`, title: `Paper ${year}`, type: 'A4 Conference article', peerReviewed: true,
  authors: 'Example, Ada; Halunen, Kimmo',
  local_authors: [{ id: kimmo.cris, name: 'Halunen, Kimmo' }, { id: guest.cris, name: 'Example Lee, Ada' }],
}));
const paper = records[0]!;
const search = (roster: PublicationAuthor[], ledger = empty, rows = records) =>
  selectCris(rows, 2017, 2026, policy(ledger, undefined, roster));

test('discover a first author, persist a single paper decision and enforce the refresh gate', async () => {
  const { pending, works } = search([kimmo]);
  expect(works).toEqual([]);
  expect(pending).toHaveLength(2);
  expect(() => requireDecisions(pending)).toThrow('Unreviewed publications');
  const first = pending[0]!;
  expect(first).toMatchObject({ firstAuthor: guest.name, via: [kimmo.name], suggestion: { authorityName: 'Example Lee, Ada', cris: guest.cris } });
  const root = await mkdtemp(join(tmpdir(), 'publication-review-'));
  try {
    const path = join(root, 'ledger.json');
    const previous = JSON.stringify(empty);
    await writeFile(path, previous);
    await saveLedger(path, previous, decide(empty, first, 'include'));
    const ledger = ledgerSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    await expect(saveLedger(path, previous, empty)).rejects.toThrow('changed');
    const found = search([kimmo], ledger);
    expect(found.works).toMatchObject([{ year: 2024, reviewedCollaboration: true }]);
    expect(found.pending.map(c => c.year)).toEqual([2025]);
    await expect(refreshPublications(undefined, { end: 2026, cris: async () => found })).rejects.toThrow(found.pending[0]!.url);
    const reviewed = decide(ledger, found.pending[0]!, 'exclude');
    const result = await refreshPublications(undefined, { end: 2026, cris: async () => search([kimmo], reviewed) });
    expect(result.works.map(w => [w.year, w.firstAuthor])).toEqual([[2024, guest.name]]);
    expect(search([], reviewed).works).toEqual(result.works);
  } finally { await rm(root, { force: true, recursive: true }); }
});

test('first-author and discovery policies use the same inclusive membership interval', () => {
  const member = { ...kimmo, ouspgYears: { from: 2024, through: 2025 } };
  const years = [2023, 2024, 2025, 2026];
  const rows = years.flatMap(year => [
    { ...paper, year, id: `first-${year}`, authors: 'Halunen, Kimmo; Example, Ada' },
    { ...paper, year, id: `third-${year}`, authors: 'Example, Ada; Other, Anna; Halunen, Kimmo' },
  ]);
  const { works, pending } = search([member], empty, rows);
  expect(works.map(w => w.year)).toEqual([2024, 2025]);
  expect(pending.map(c => c.id)).toEqual(['third-2024', 'third-2025']);
  expect(search([{ ...member, watchCollaborations: false }], empty, rows).pending).toEqual([]);
});

test('Pawani Porambage: review the September 2026 boundary and automatically include later first-author papers', () => {
  const rows = [2025, 2026, 2027].map(year => ({
    ...paper, year, id: `porambage-${year}`, authors: 'Porambage, Pawani; Example, Ada',
    local_authors: [{ id: 'OY-122360788' }],
  }));
  const coauthor = { ...rows[2]!, id: 'coauthor', authors: 'Example, Ada; Porambage, Pawani' };
  const run = (ledger = empty) => selectCris([...rows, coauthor], 2018, 2027, policy(ledger));
  const { works, pending } = run();
  expect(works.map(w => w.year)).toEqual([2027]);
  expect(pending).toMatchObject([{ year: 2026, firstAuthor: 'Pawani Porambage', verifyFrom: '2026-09-01' }]);
  const reviewed = run(decide(empty, pending[0]!, 'include'));
  expect(reviewed.works.map(w => w.year)).toEqual([2026, 2027]);
  expect(reviewed.pending).toEqual([]);
  expect(run(decide(empty, pending[0]!, 'exclude')).works).toEqual(works);
});

test('first-author review needs no watcher, and approval is tied to identity, year and title', () => {
  const { pending } = search([guest]);
  expect(pending).toHaveLength(2);
  expect(pending[0]).toMatchObject({ via: [], firstAuthorId: guest.cris });
  const ledger = decide(empty, pending[0]!, 'include');
  const found = search([guest], ledger);
  expect(found.works).toHaveLength(1);
  expect(found.works[0]?.reviewedCollaboration).toBeUndefined();
  expect(found.pending).toHaveLength(1);
  for (const change of [{ title: 'Revised' }, { year: 2025 }]) {
    expect(search([guest], ledger, [{ ...paper, ...change }]).pending).toHaveLength(1);
  }
  expect(search([guest], ledger, [{ ...paper, local_authors: [] }]).works).toEqual([]);
  expect(search([{ ...guest, ouspgYears: { through: 2023 } }], ledger).works).toEqual([]);
});

test('automatic first authors take precedence over discovery and old exclusions', () => {
  const excluded = decide(empty, search([kimmo]).pending[0]!, 'exclude');
  const member: PublicationAuthor = { ...guest, firstAuthor: 'automatic', ouspgYears: { through: 2024 } };
  const result = search([member, kimmo], excluded);
  expect(result.works.map(w => w.year)).toEqual([2024]);
  expect(result.pending.map(c => c.year)).toEqual([2025]);
  expect(result.pending[0]?.suggestion).toBeUndefined();
});

test('only the author configuration grants author status, and ambiguous rosters fail', () => {
  expect(() => ledgerSchema.parse({ authors: [guest], papers: {} })).toThrow();
  expect(() => search([guest, guest])).toThrow('Duplicate OuluCRIS person');
  expect(() => search([kimmo, { ...guest, aliases: [kimmo.name] }])).toThrow('Ambiguous configured byline');
  expect(() => search([{ ...guest, ouspgYears: { from: 2025, through: 2024 } }])).toThrow('Membership years');
  expect(() => search([{ ...guest, ouspgYears: { from: '2026-09-01', through: 2025 } }])).toThrow('Membership years');
  expect(() => search([{ ...guest, ouspgYears: { from: '2026-09-31' } }])).toThrow();
});

test('a linked coauthor or list position alone does not establish a first-author identity', () => {
  const names = ['Bui, Duong', 'Halunen, Kimmo'];
  const identity = { id: 'one', name: 'Bui Thi Bach, Duong' };
  expect(suggestFirstIdentity(names, [{ id: kimmo.cris, name: 'Halunen, Kimmo' }, identity])?.cris).toBe('one');
  expect(suggestFirstIdentity(names, [identity, { ...identity, id: 'two' }])).toBeUndefined();
  expect(suggestFirstIdentity(['Bui, D.', names[1]!], [identity])).toBeUndefined();
  expect(suggestFirstIdentity(['Bui, Duong', identity.name], [identity])).toBeUndefined();
  expect(search([kimmo], empty, [{ ...paper, local_authors: [] }]).pending).toEqual([]);
  expect(search([kimmo], empty, [{ ...paper, authors: 'Example, Ada' }]).pending).toEqual([]);
});
