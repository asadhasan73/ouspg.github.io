import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vite-plus/test';
import { prepareSnapshotPR } from '../scripts/prepare-snapshot-pr';

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true }); });

async function checkout() {
  const root = await mkdtemp(join(tmpdir(), 'ouspg-snapshot-pr-'));
  roots.push(root);
  const git = (...args: string[]) => execFileSync('git', ['--no-pager', ...args], { cwd: root, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  await mkdir(join(root, 'public/data'), { recursive: true });
  return {
    root, git,
    save: (name: string, value: unknown) => writeFile(join(root, `public/data/${name}.json`), JSON.stringify(value) + '\n'),
    text: (name: string) => readFile(join(root, `public/data/${name}.json`), 'utf8'),
    commit: () => {
      git('add', 'public/data');
      git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
    },
  };
}

test('a release restores the validated generation, never a stale checkout or pending PR', async () => {
  const { root, git, save, text, commit } = await checkout();
  git('init', '--bare', '-q', 'remote.git');
  git('remote', 'add', 'origin', join(root, 'remote.git'));
  const output = join(root, 'revision.txt');
  const restore = async () => {
    await writeFile(output, '');
    execFileSync('bash', [resolve('scripts/restore-release-data.sh')], {
      cwd: root, env: { ...process.env, GITHUB_OUTPUT: output }, stdio: 'pipe',
    });
    return (await readFile(output, 'utf8')).trim();
  };
  await save('publications', { source: 'seed' });
  for (const name of ['courses', 'listings', 'tool-metadata']) await save(name, { source: 'main' });
  commit();
  expect(await restore()).toBe('revision=none');
  expect(JSON.parse(await text('courses')).source).toBe('main');

  git('switch', '-qc', 'site-data');
  git('rm', 'public/data/publications.json');
  for (const name of ['listings', 'courses', 'tool-metadata']) await save(name, { source: 'validated' });
  commit();
  const generation = git('rev-parse', 'HEAD').trim();
  git('push', '-q', 'origin', 'site-data');
  git('switch', '-qc', 'automation/site-snapshots');
  await save('listings', { source: 'unmerged proposal' });
  commit();
  git('push', '-q', 'origin', 'automation/site-snapshots');
  git('switch', '-q', 'main');
  expect(await restore()).toBe(`revision=${generation}`);
  for (const name of ['listings', 'courses', 'tool-metadata']) {
    expect(await text(name)).toBe(git('show', `site-data:public/data/${name}.json`));
  }
  expect(JSON.parse(await text('publications')).source).toBe('seed');
  git('reset', '--hard', 'HEAD');
  git('switch', '-q', 'site-data');
  await save('publications', { source: 'validated' });
  commit();
  git('push', '-q', 'origin', 'site-data');
  git('switch', '-q', 'main');
  await restore();
  expect(JSON.parse(await text('publications')).source).toBe('validated');
});

test('no timestamp-only proposal; a missing first snapshot or changed records remain reviewable', async () => {
  const { root, git, save, text, commit } = await checkout();
  await save('courses', { checkedAt: 'original', courses: ['A', 'B'] });
  commit();
  await save('courses', { courses: ['A', 'B'], checkedAt: 'today' });
  await save('listings', { fetchedAt: 'today', theses: [{ id: 'one', title: 'First' }] });
  await save('tool-metadata', {});
  await save('publications', { works: [] });
  await prepareSnapshotPR(['HEAD'], root);
  expect(await text('courses')).toBe(git('show', 'HEAD:public/data/courses.json'));
  expect(JSON.parse(await text('listings')).fetchedAt).toBe('today');
  commit();

  await save('listings', { theses: [{ title: 'First', id: 'one' }], fetchedAt: 'tomorrow' });
  await prepareSnapshotPR(['HEAD'], root);
  expect(git('status', '--porcelain')).toBe('');

  await save('courses', { checkedAt: 'tomorrow', courses: ['B', 'A'] });
  await save('listings', { fetchedAt: 'tomorrow', theses: [{ id: 'one', title: 'Corrected' }] });
  await save('publications', { works: ['New paper'] });
  await save('tool-metadata', { repo: { language: 'C' } });
  await prepareSnapshotPR(['HEAD'], root);
  expect(git('diff', '--name-only').trim().split('\n')).toEqual([
    'public/data/courses.json', 'public/data/listings.json', 'public/data/publications.json', 'public/data/tool-metadata.json',
  ]);
  expect(JSON.parse(await text('listings')).fetchedAt).toBe('tomorrow');
});

test('repeated pending data keeps its first timestamp, but a reversion matches main exactly', async () => {
  const { root, git, save, text, commit } = await checkout();
  await save('courses', { checkedAt: 'approved', courses: [] });
  await save('listings', { fetchedAt: 'approved', theses: [{ title: 'First' }] });
  await save('tool-metadata', {});
  await save('publications', { works: [] });
  commit();
  git('switch', '-qc', 'proposal');
  await save('listings', { fetchedAt: 'first seen', theses: [{ title: 'Corrected' }] });
  commit();
  git('switch', '-q', 'main');

  await save('listings', { fetchedAt: 'today', theses: [{ title: 'Corrected' }] });
  await prepareSnapshotPR(['HEAD', 'proposal'], root);
  expect(await text('listings')).toBe(git('show', 'proposal:public/data/listings.json'));

  await save('listings', { fetchedAt: 'tomorrow', theses: [{ title: 'First' }] });
  await prepareSnapshotPR(['HEAD', 'proposal'], root);
  expect(git('status', '--porcelain')).toBe('');
});
