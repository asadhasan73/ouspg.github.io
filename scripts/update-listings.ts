import { rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import baseline from '../src/data/listings-baseline.json' with { type: 'json' };
import { loadListings } from '../src/lib/listings/index.ts';
import { checkBaseline, listingIds, reviewReorder } from '../src/lib/listings/baseline.ts';

async function main(args: string[]) {
  const review = args.length === 1 && args[0] === '--review';
  if (args.length && !review) throw new Error('Usage: vp run listings:update [--review]');
  if (review && !process.stdin.isTTY) throw new Error('Reorder review requires an interactive terminal.');

  const data = await loadListings();
  const ids = listingIds(data);
  if (review) {
    const shifts = reviewReorder(baseline, ids);
    if (!shifts.length) {
      console.log('No listings reordered.');
      return;
    }
    const titles = new Map(data.theses.map(work => [work.id, work.title]));
    console.log('Only positions changed; no IDs were added or removed.');
    for (const { listing, from, to, ids: block } of shifts) {
      const first = block[0]!;
      if (block.length === 1) console.log(`${listing}: ${from} → ${to}: ${first} ${titles.get(first) ?? ''}`.trimEnd());
      else console.log(`${listing}: ${from}–${from + block.length - 1} → ${to}–${to + block.length - 1}: ${first} … ${block.at(-1)} (same order)`);
    }
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = await prompt.question('Apply this reorder to the baseline? [y/N] ');
      if (!/^(y|yes)$/i.test(answer.trim())) {
        console.log('Baseline unchanged.');
        return;
      }
    } finally {
      prompt.close();
    }
  } else {
    checkBaseline(baseline, ids, true);
  }
  const target = new URL('../src/data/listings-baseline.json', import.meta.url);
  const temporary = new URL(target.href + '.' + randomUUID());
  await writeFile(temporary, JSON.stringify(ids, null, 2) + '\n');
  await rename(temporary, target);
  console.log('Listings baseline updated.');
}

await main(process.argv.slice(2));
