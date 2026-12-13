import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

const snapshots = [
  ['public/data/listings.json', 'fetchedAt'],
  ['public/data/courses.json', 'checkedAt'],
  ['public/data/tool-metadata.json', undefined],
  ['public/data/publications.json', undefined],
] as const;

function records(text: string, timestamp: string | undefined) {
  const value = JSON.parse(text);
  if (timestamp) delete value[timestamp];
  return value;
}

// Prefer main, then the pending proposal. This also avoids a daily timestamp-only
// push (and new review/check run) to a PR whose substantive diff hasn't changed.
export async function prepareSnapshotPR(refs: string[], cwd = process.cwd()) {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  for (const [file, timestamp] of snapshots) {
    const path = `${cwd}/${file}`;
    const fresh = records(await readFile(path, 'utf8'), timestamp);
    for (const ref of refs) {
      if (!git('ls-tree', '--name-only', ref, '--', file).trim()) continue;
      const previous = git('show', `${ref}:${file}`);
      if (isDeepStrictEqual(records(previous, timestamp), fresh)) {
        await writeFile(path, previous);
        break;
      }
    }
  }
}

if (import.meta.main) await prepareSnapshotPR(process.argv.slice(2));
