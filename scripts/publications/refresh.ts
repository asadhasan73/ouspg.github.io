import { reviewedChanges } from '../../src/data/author.config.ts';
import { publicationsSchema, type Publications } from '../../src/lib/publications.ts';
import { fetchCris } from './sources.ts';
import { requireDecisions } from './policy.ts';

export async function refreshPublications(previous?: Publications, { end = new Date().getUTCFullYear(), cris = fetchCris } = {}): Promise<Publications> {
  const start = end - 9;
  const { works, review, pending } = await cris(start, end);
  requireDecisions(pending);
  for (const r of review) console.warn(`Excluded OuluCRIS byline (${r.reason}): ${r.first} — ${r.url}`);
  const next = publicationsSchema.parse({ start, end, works: works.toSorted((a, b) => a.url.localeCompare(b.url, 'en')) });
  const byUrl = new Map(next.works.map(w => [w.url, w.firstAuthor]));
  const changed = previous?.works.filter(w => w.year >= start && w.year <= end && byUrl.get(w.url) !== w.firstAuthor
    && !reviewedChanges.some(r => r.url === w.url && r.previousFirstAuthor === w.firstAuthor)) ?? [];
  if (changed.length) throw new Error(`Review publication removals or changed first authors in author.config.ts: ${changed.map(w => w.url).join(', ')}`);
  return next;
}
