import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type { PublicationAuthor } from '../../src/data/author.config.ts';
import { canonicalDoi, type Citation } from '../../src/lib/publications.ts';
import { eligible, paperDecision, partialYearStart, policy, suggestFirstIdentity, type Candidate } from './policy.ts';

const unit = '3b406d02-d851-4482-824b-7579d12387b0';
const cris = 'https://oulu.cris.fi/api/public-research/publications';
const text = z.string().trim().min(1);
const year = z.number().int();
const localAuthor = z.object({ id: text, name: z.string().nullish() });

export interface CrisRecord {
  id: string;
  year: number;
  authors: string;
  title: string;
  type: string;
  peerReviewed: boolean | null;
  local_authors: z.infer<typeof localAuthor>[];
  doi?: string | null | undefined;
  journal?: string;
  conference?: string;
  host?: string;
}

async function get(path: string, params: Record<string, string> = {}) {
  const url = new URL(cris + path);
  url.search = new URLSearchParams(params).toString();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/json' } });
    if (res.ok) return await res.json() as unknown;
    await res.body?.cancel();
    const retry = res.headers.get('Retry-After');
    const wait = retry === null ? 1000 * 2 ** attempt : /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
    if (attempt >= 2 || ![429, 502, 503, 504].includes(res.status) || !Number.isFinite(wait) || wait > 8000) {
      throw new Error(`${url}: HTTP ${res.status}`);
    }
    await delay(Math.max(1000, wait));
  }
}

function displayName(name: string) {
  const parts = name.split(',');
  return parts.length === 2 ? `${parts[1]!.trim()} ${parts[0]!.trim()}` : name.trim();
}

type Policy = ReturnType<typeof policy>;

function byline(authors: string, year: number, rules: Policy) {
  const names = authors.split(';').map(s => s.trim());
  const [first, ...others] = names.map(name => rules.match(displayName(name), year));
  const watchers = others.filter((a): a is PublicationAuthor => !!a?.watchCollaborations);
  return { names, first, watchers };
}

export function selectCris(records: CrisRecord[], start: number, end: number, rules = policy()) {
  const works: Citation[] = [];
  const pending: Candidate[] = [];
  const review: { title: string; first: string; url: string; reason: string }[] = [];
  for (const r of records) {
    if (r.year < start || r.year > end) continue;
    const { names, first, watchers } = byline(r.authors, r.year, rules);
    const linked = (p: PublicationAuthor) => r.local_authors.some(a => a.id === p.cris);
    const verified = first && linked(first) ? first : undefined;
    const firstAuthor = verified?.name ?? displayName(names[0]!);
    const url = `https://oulu.cris.fi/en/publications/${r.id}`;
    const via = watchers.filter(linked).map(a => a.name);
    const paper = { firstAuthor, year: r.year, title: r.title, via };
    const decision = paperDecision(rules.papers[r.id], verified, paper);
    if (decision === 'include') {
      works.push({ source: 'cris', title: r.title, year: r.year, firstAuthor, url, doi: canonicalDoi(r.doi),
        kind: r.type, peerReviewed: r.peerReviewed, byline: names.map(displayName).join(', '),
        venue: r.host || r.journal || r.conference || undefined,
        ...(!verified && { reviewedCollaboration: true as const }) });
    } else if (decision === 'review') {
      const suggestion = suggestFirstIdentity(names, r.local_authors);
      const verifyFrom = partialYearStart(verified, r.year);
      pending.push({ ...paper, id: r.id, url, ...(verified && { firstAuthorId: verified.cris }), ...(verifyFrom && { verifyFrom }),
        suggestion: suggestion && !rules.ids.has(suggestion.cris) ? suggestion : undefined });
    } else if (decision === 'ignore' && (first || plausibleSurname(names[0]!, r.year, rules))) {
      review.push({ title: r.title, first: names[0]!, url, reason: first ? 'No matching CRIS identity' : 'Unrecognized first-author spelling' });
    }
  }
  return { works, review, pending };
}

function plausibleSurname(first: string, year: number, rules: Policy) {
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words: string[] = fold(first).match(/\p{L}+/gu) ?? [];
  return rules.roster.some(p => eligible(p, year) && words.includes(fold(p.name.split(' ').at(-1)!)));
}

const indexRow = z.object({ id: text, doi: z.string().nullable().optional(), data: z.object({
  titleOfPublication: z.object({ titleOfPublication: text }), authorsOfThePublication: z.object({ authors: text }),
  detailedPublicationInformation: z.object({ yearOfPublication: year }),
}) });
const page = z.object({ meta: z.object({ totalCount: z.number().int().positive(), skip: year }), data: z.array(indexRow) });
const channel = z.object({ name: z.string().nullish() }).nullish();
const flag = z.enum(['0', '1']).nullish();
const publicationType = z.object({
  names: z.object({ en: text }),
  values: z.object({ refereedSwitch: flag, refereed: flag }).nullish(),
}).transform(({ names, values }) => {
  // Converted OuluCRIS records use `refereed` instead of `refereedSwitch`.
  const status = values?.refereedSwitch ?? values?.refereed;
  return { type: names.en, peerReviewed: status == null ? null : status === '1' };
});
const details = z.object({ id: text, formTypeAttributePath: publicationType, journalSerie: channel, conference: channel,
  data: z.object({ publicationChannelInformation: z.object({ titleOfHostPublication: z.string().nullish() }).nullish(), authorsOfThePublication: z.object({ authors: text,
  localAuthors: z.array(z.object({ author: localAuthor.nullable().optional() })).nullish() }) }) });

async function fetchDetails({ id, doi, data }: z.infer<typeof indexRow>): Promise<CrisRecord> {
  const d = details.parse(await get(`/${encodeURIComponent(id)}`));
  const a = d.data.authorsOfThePublication;
  if (id !== d.id || data.authorsOfThePublication.authors !== a.authors) throw new Error(`CRIS byline changed during retrieval: ${id}`);
  return {
    id, doi, year: data.detailedPublicationInformation.yearOfPublication, authors: a.authors,
    title: data.titleOfPublication.titleOfPublication, ...d.formTypeAttributePath,
    journal: d.journalSerie?.name ?? '', conference: d.conference?.name ?? '',
    host: d.data.publicationChannelInformation?.titleOfHostPublication ?? '',
    local_authors: (a.localAuthors ?? []).flatMap(x => x.author ? [x.author] : []),
  };
}

export async function fetchCris(start: number, end: number, rules = policy()) {
  const candidates: z.infer<typeof indexRow>[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  do {
    const offset = seen.size;
    const p = page.parse(await get('', { localUnitIds: unit, limit: '100', skip: String(offset) }));
    total ??= p.meta.totalCount;
    if (p.meta.totalCount !== total || p.meta.skip !== offset || p.data.length !== Math.min(100, total - offset)) throw new Error('Incomplete or shifting CRIS unit index');
    for (const row of p.data) {
      const { id, data } = row;
      if (seen.has(id)) throw new Error(`Repeated CRIS ID: ${id}`);
      seen.add(id);
      const year = data.detailedPublicationInformation.yearOfPublication;
      if (year < start || year > end) continue;
      const { first, names, watchers } = byline(data.authorsOfThePublication.authors, year, rules);
      if (first || watchers.length || rules.papers[id] || plausibleSurname(names[0]!, year, rules)) candidates.push(row);
    }
  } while (seen.size < total);
  const records: CrisRecord[] = [];
  const batchSize = 3;
  for (let i = 0; i < candidates.length; i += batchSize) {
    records.push(...await Promise.all(candidates.slice(i, i + batchSize).map(fetchDetails)));
  }
  return selectCris(records, start, end, rules);
}

