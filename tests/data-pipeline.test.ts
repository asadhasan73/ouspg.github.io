import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vite-plus/test';
import { refreshData } from '../scripts/refresh-data';
import { replaceDirectory } from '../scripts/staged-directory';
import { getCatalogue, getListings, getPublications } from '../src/lib/snapshots';

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'ouspg-pipeline-'));
  roots.push(root);
  return { target: join(root, 'data'), workspace: join(root, 'stage') };
}
const records = {
  fetchedAt: '2026-01-02T03:04:05Z', repositories: { selected: [], byTopic: {} },
  theses: [{ id: 'hdl:1/1', url: 'https://example.org/1', title: 'Reviewed thesis', issued: '2020', authors: ['Student'], doi: null }],
};
const sources = {
  approved: { repositories: [], theses: ['hdl:1/1'], supervisedTheses: [] },
  catalogue: () => getCatalogue(), publications: () => getPublications(), listings: async () => records, metadata: async () => ({}),
};

test('refresh writes complete, dated snapshots and refuses to replace any on failure', async () => {
  const paths = await setup();
  await refreshData({ ...paths, ...sources });
  async function contents() {
    return Promise.all((await readdir(paths.target)).sort().map(async name => [name, await readFile(join(paths.target, name), 'utf8')]));
  }
  const previous = await contents();
  expect(await getCatalogue(paths.target)).toEqual(await sources.catalogue());
  expect(await getPublications(paths.target)).toEqual(await sources.publications());
  expect(JSON.parse(await readFile(join(paths.target, 'listings.json'), 'utf8'))).toEqual(records);
  for (const failure of [
    { listings: async () => { throw new Error('OuluREPO offline'); } },
    { listings: async () => ({ ...records, theses: [] }) },
    { publications: async () => { throw new Error('OuluCRIS offline'); } },
    { catalogue: async () => { throw new Error('Peppi offline'); } },
  ]) {
    await expect(refreshData({ ...paths, ...sources, ...failure })).rejects.toThrow(/offline|missing hdl/);
    expect(await contents()).toEqual(previous);
  }
});

test('new supervised theses reach the build and stay protected even without a backport', async () => {
  const paths = await setup();
  await refreshData({ ...paths, ...sources });
  const newThesis = { ...records.theses[0]!, id: 'hdl:1/2', supervisors: ['Example, Ada'] };
  const additions = { ...records, theses: [newThesis, ...records.theses] };
  await refreshData({ ...paths, ...sources, listings: async () => additions });
  const read = () => getListings({ dir: paths.target, approved: sources.approved });
  expect(await read()).toEqual(additions);
  await expect(refreshData({ ...paths, ...sources })).rejects.toThrow('missing hdl:1/2');
  const lostSupervisor = { ...additions, theses: [{ ...newThesis, supervisors: [] }, ...records.theses] };
  await expect(refreshData({ ...paths, ...sources, listings: async () => lostSupervisor })).rejects.toThrow('supervisedTheses');
  expect(await read()).toEqual(additions);
});

test('partial refresh keeps failed sources byte-for-byte, including their original dates', async () => {
  const paths = await setup();
  await refreshData({ ...paths, ...sources });
  const read = (file: string) => readFile(join(paths.target, file), 'utf8');
  const listings = await read('listings.json');
  const papers = await read('publications.json');
  const courses = { ...await getCatalogue(), checkedAt: '2026-12-01T00:00:00Z' };
  using log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const stale = await refreshData({ ...paths, ...sources, allowStale: true,
    listings: async () => { throw new Error('OuluREPO HTTP 403'); },
    publications: async () => { throw new Error('Unreviewed publications'); },
    catalogue: async () => courses,
  });
  expect(stale).toEqual(['listings.json', 'publications.json']);
  expect(log).toHaveBeenCalledTimes(2);
  expect(await read('listings.json')).toBe(listings);
  expect(await read('publications.json')).toBe(papers);
  expect(await getCatalogue(paths.target)).toEqual(courses);
});

test('a pending thesis does not prevent publication updates and vice versa', async () => {
  const paths = await setup();
  await refreshData({ ...paths, ...sources });
  const data = await getPublications();
  const extra = { ...data.works[0]!, url: 'https://oulu.cris.fi/en/publications/new' };
  const updated = { ...data, works: [...data.works, extra] };
  using log = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await refreshData({ ...paths, ...sources, allowStale: true,
    listings: async () => { throw new Error('Unreviewed theses'); }, publications: async () => updated,
  })).toEqual(['listings.json']);
  expect(await getPublications(paths.target)).toEqual(updated);
  const more = { ...records, theses: [...records.theses, { ...records.theses[0]!, id: 'hdl:1/2' }] };
  expect(await refreshData({ ...paths, ...sources, allowStale: true,
    listings: async () => more, publications: async () => { throw new Error('Unreviewed publications'); },
  })).toEqual(['publications.json']);
  expect(await getListings({ dir: paths.target, approved: sources.approved })).toEqual(more);
  expect(await getPublications(paths.target)).toEqual(updated);
  expect(log).toHaveBeenCalledTimes(2);
});

test('a complete outage cannot promote a generation made only of fallbacks', async () => {
  const paths = await setup();
  await refreshData({ ...paths, ...sources });
  const offline = async () => { throw new Error('offline'); };
  using log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await expect(refreshData({ ...paths, approved: sources.approved, allowStale: true,
    listings: offline, catalogue: offline, metadata: offline, publications: offline,
  })).rejects.toThrow('All snapshot sources failed');
  expect(log).toHaveBeenCalledTimes(4);
  expect(await getListings({ dir: paths.target, approved: sources.approved })).toEqual(records);
});

test('a missing or invalid fallback prevents the whole staging directory from being promoted', async () => {
  const paths = await setup();
  const refresh = () => refreshData({ ...paths, ...sources, allowStale: true,
    publications: async () => { throw new Error('OuluCRIS offline'); },
  });
  using log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await expect(refresh()).rejects.toThrow('Missing');
  await mkdir(paths.target);
  await writeFile(join(paths.target, 'publications.json'), '{}');
  await expect(refresh()).rejects.toThrow('Invalid snapshot');
  expect(await readdir(paths.target)).toEqual(['publications.json']);
  expect(log).toHaveBeenCalledTimes(2);
});

test('only a missing first listings snapshot is optional in local preview', async () => {
  const { target: dir } = await setup();
  await mkdir(dir);
  expect(await getListings({ dir, allowMissing: true })).toBeUndefined();
  await expect(getListings({ dir })).rejects.toThrow('vp run data:refresh');
  await writeFile(join(dir, 'listings.json'), '{}');
  await expect(getListings({ dir, allowMissing: true })).rejects.toThrow('Invalid snapshot');
});

test('an overlapping refresh or build cannot change the active workspace', async () => {
  const { target, workspace } = await setup();
  await replaceDirectory(target, async staging => {
    await expect(replaceDirectory(target, async () => {}, workspace)).rejects.toThrow('is in use');
    await writeFile(join(staging, 'index.html'), 'complete site');
  }, workspace);
  expect(await readFile(join(target, 'index.html'), 'utf8')).toBe('complete site');
});

test('a failed render or promotion leaves the last site intact', async () => {
  const { target, workspace } = await setup();
  const page = join(target, 'index.html');
  await mkdir(target);
  await writeFile(page, 'last good site');
  await expect(replaceDirectory(target, async staging => {
    await writeFile(join(staging, 'index.html'), 'partial site');
    throw new Error('render failed');
  }, workspace)).rejects.toThrow('render failed');
  expect(await readFile(page, 'utf8')).toBe('last good site');
  await expect(replaceDirectory(target, staging => rm(staging, { recursive: true }), workspace)).rejects.toThrow('ENOENT');
  expect(await readFile(page, 'utf8')).toBe('last good site');
  await replaceDirectory(target, staging => writeFile(join(staging, 'index.html'), 'complete site'), workspace);
  expect(await readFile(page, 'utf8')).toBe('complete site');
});
