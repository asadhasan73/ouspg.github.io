import { z } from 'zod';

const text = z.string().trim().min(1);
const crisWork = z.object({
  source: z.literal('cris'), title: text, year: z.int().positive(), firstAuthor: text,
  url: z.url({ protocol: /^https$/, hostname: /^oulu\.cris\.fi$/ }), doi: z.string().regex(/^10\.\d{4,9}\/\S+$/i).optional(),
  kind: text, peerReviewed: z.boolean().nullable().default(null),
  byline: text.optional(), venue: text.optional(), reviewedCollaboration: z.literal(true).optional(),
});
export type Citation = z.infer<typeof crisWork>;

export const publicationsSchema = z.object({ start: z.int(), end: z.int(), works: z.array(crisWork).nonempty() }).refine(
  ({ start, end, works }) => end - start === 9 && works.every(w => w.year >= start && w.year <= end)
    && new Set(works.map(w => w.url)).size === works.length,
  'Expected ten publication years, unique source URLs and a nonempty OuluCRIS bibliography',
);
export type Publications = z.infer<typeof publicationsSchema>;

export const normalized = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ');
export function canonicalDoi(value?: string | null) {
  if (!value) return undefined;
  const doi = value.trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').toLowerCase();
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) throw new Error(`Invalid DOI: ${value}`);
  return doi;
}

export function archivePublications(data: Publications) {
  return data.works.toSorted((a, b) => b.year - a.year || a.title.localeCompare(b.title, 'en') || a.url.localeCompare(b.url, 'en'));
}

export function publicationTypes(works: Citation[]) {
  const types = Array.from(Map.groupBy(works, w => w.kind), ([kind, entries]) => {
    const parts = /^([A-Z]\d+)\s+(.+)$/.exec(kind);
    return { kind, value: parts?.[1] ?? kind, label: parts?.[2] ?? kind, count: entries.length };
  });
  // Use short codes in shared URLs only when they identify a single type.
  for (const group of Map.groupBy(types, t => t.value).values()) {
    if (group.length > 1) for (const type of group) type.value = type.kind;
  }
  types.sort((a, b) => a.label.localeCompare(b.label, 'en') || a.value.localeCompare(b.value, 'en'));
  return new Map(types.map(type => [type.kind, type]));
}

export function recentPublications(data: Publications) {
  return archivePublications(data).filter(w => !w.reviewedCollaboration && w.peerReviewed === true).slice(0, 5);
}
