import { appendFile, copyFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import baseline from '../src/data/listings-baseline.json' with { type: 'json' };
import { tools } from '../src/data/tools.ts';
import { checkBaseline, checkThesisHistory, listingIds } from '../src/lib/listings/baseline.ts';
import { reviewedThesisRemovals } from '../src/lib/listings/config.ts';
import { loadListings } from '../src/lib/listings/index.ts';
import { loadCatalogue } from '../src/lib/peppi/catalogue.ts';
import { publicationsSchema } from '../src/lib/publications.ts';
import { loadToolMetadata } from '../src/lib/research-tools.ts';
import { catalogueSchema, dataDir, getCatalogue, getListings, getPublications, getToolMetadata, listingsSchema, readListings } from '../src/lib/snapshots.ts';
import { toolMetadataSchema } from '../src/lib/tool-metadata.ts';
import { refreshPublications } from './publications/refresh.ts';
import { replaceDirectory } from './staged-directory.ts';

export async function refreshData({ target = dataDir, workspace = '.site-work', approved = baseline as Record<string, string[]>,
  allowStale = false, listings = loadListings, catalogue = loadCatalogue, metadata = loadToolMetadata,
  publications = async (dir: string) => refreshPublications(await getPublications(dir, true)) } = {}) {
  const stale: string[] = [];
  await replaceDirectory(target, async staging => {
    const sources = [
      {
        file: 'listings.json',
        load: async () => {
          const records = listingsSchema.parse(await listings());
          const ids = listingIds(records);
          checkBaseline(approved, ids);
          // Protect automatic additions even before the snapshot PR has been merged.
          const previous = await readListings(target, true);
          if (previous) checkThesisHistory(listingIds(previous), ids, approved, reviewedThesisRemovals);
          return records;
        },
        saved: () => getListings({ dir: target, approved }),
      },
      {
        file: 'courses.json',
        load: async () => catalogueSchema.parse(await catalogue()),
        saved: () => getCatalogue(target),
      },
      {
        file: 'tool-metadata.json',
        load: async () => toolMetadataSchema.parse(await metadata(tools, await getToolMetadata(target))),
        saved: () => getToolMetadata(target),
      },
      {
        file: 'publications.json',
        load: async () => publicationsSchema.parse(await publications(target)),
        saved: () => getPublications(target),
      },
    ];
    const results = await Promise.allSettled(sources.map(source => source.load()));
    for (const [i, result] of results.entries()) {
      const { file, saved } = sources[i]!;
      const destination = join(staging, file);
      if (result.status === 'fulfilled') {
        await writeFile(destination, JSON.stringify(result.value, null, 2) + '\n');
        continue;
      }
      if (!allowStale) throw result.reason;
      console.error(`Refresh failed for ${file}:`, result.reason);
      // Never promote partial data, an invalid fallback, or a fabricated empty snapshot.
      await saved();
      await copyFile(join(target, file), destination);
      stale.push(file);
    }
    if (stale.length === sources.length) throw new Error('All snapshot sources failed; keeping the previous generation.');
  }, workspace);
  return stale;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { 'allow-stale': { type: 'boolean', default: false } } });
  const stale = await refreshData({ allowStale: values['allow-stale'] });
  const output = process.env['GITHUB_OUTPUT'];
  if (output) await appendFile(output, `stale=${stale.join(', ')}\n`);
  if (stale.length) console.warn(`Kept previous snapshots: ${stale.join(', ')}.`);
  console.log(`Updated ${dataDir}. Run vp run build to render the site.`);
}
