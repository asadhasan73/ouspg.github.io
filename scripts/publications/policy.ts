import { z } from 'zod';
import { authors, type PublicationAuthor } from '../../src/data/author.config.ts';
import saved from '../../src/data/publication-review.json' with { type: 'json' };
import { normalized } from '../../src/lib/publications.ts';
import type { CrisRecord } from './sources.ts';

const text = z.string().trim().min(1);
const year = z.int().min(1000).max(9999);
function startYear(from: number | string) {
  return typeof from === 'string' ? Number(from.slice(0, 4)) : from;
}
const yearsSchema = z.strictObject({ from: z.union([year, z.iso.date()]).optional(), through: year.optional() }).refine(
  v => v.from === undefined || v.through === undefined || startYear(v.from) <= v.through, 'Membership years must be in order');
export const ledgerSchema = z.strictObject({
  papers: z.record(text, z.strictObject({
    decision: z.enum(['include', 'exclude']), firstAuthor: text, year, title: text, firstAuthorId: text.optional(),
  })),
});
export type Ledger = z.infer<typeof ledgerSchema>;

export function policy(ledger = ledgerSchema.parse(saved), watch?: string, roster = authors) {
  const ids = new Set<string>();
  const names = new Map<string, PublicationAuthor>();
  for (const entry of roster) {
    const author = entry.cris === watch ? { ...entry, watchCollaborations: true } : entry;
    yearsSchema.optional().parse(author.ouspgYears);
    if (ids.has(author.cris)) throw new Error(`Duplicate OuluCRIS person: ${author.cris}`);
    ids.add(author.cris);
    for (const name of [author.name, ...(author.aliases ?? [])].map(normalized)) {
      if (!name || (names.has(name) && names.get(name)?.cris !== author.cris)) throw new Error(`Ambiguous configured byline: ${name}`);
      names.set(name, author);
    }
  }
  if (watch && !ids.has(watch)) throw new Error(`Unknown watch author: ${watch}`);
  function match(name: string, year: number) {
    const author = names.get(normalized(name));
    return author && eligible(author, year) ? author : undefined;
  }
  return { ids, match, roster, papers: ledger.papers };
}

export function eligible(author: PublicationAuthor, year: number) {
  const { from, through } = author.ouspgYears ?? {};
  return (from === undefined || startYear(from) <= year) && (through === undefined || year <= through);
}

// OuluCRIS gives only the year. A mid-year start needs a human to confirm the issue date.
export function partialYearStart(author: PublicationAuthor | undefined, year: number) {
  const from = author?.ouspgYears?.from;
  return typeof from === 'string' && startYear(from) === year && from !== `${year}-01-01` ? from : undefined;
}

export interface Candidate {
  id: string; url: string; title: string; year: number; firstAuthor: string; via: string[];
  firstAuthorId?: string;
  verifyFrom?: string;
  suggestion: { cris: string; authorityName: string } | undefined;
}

export function paperDecision(prior: Ledger['papers'][string] | undefined, first: PublicationAuthor | undefined,
  paper: Pick<Candidate, 'firstAuthor' | 'year' | 'title' | 'via'>) {
  // An old collaboration exclusion must not veto an author who has since been verified.
  if (first?.firstAuthor === 'automatic' && !partialYearStart(first, paper.year)) return 'include';
  if (prior && prior.firstAuthor === paper.firstAuthor && prior.firstAuthorId === first?.cris
    && prior.year === paper.year && prior.title === paper.title) return prior.decision;
  if (first || paper.via.length) return 'review';
  // Individual approvals survive disabling discovery, but changed records need a new decision.
  if (prior?.decision === 'include' && !prior.firstAuthorId) return 'review';
  return 'ignore';
}

// Local identities aren't necessarily in byline order. Only suggest a unique name match,
// including a shortened compound family name. A reviewer still confirms the identity.
export function suggestFirstIdentity(byline: string[], local: CrisRecord['local_authors']): Candidate['suggestion'] {
  function matches(published: string, linked: string) {
    const [family, given, extra] = normalized(published).split(',').map(p => p.trim());
    const [lf, lg, trailing] = normalized(linked.split('|')[0]!).split(',').map(p => p.trim());
    return !extra && !trailing && !!family && !!given && /\p{L}{2}/u.test(given) && given === lg
      && (lf === family || lf?.startsWith(family + ' '));
  }
  const choices = local.filter(a => a.name && matches(byline[0]!, a.name));
  const only = choices.length === 1 ? choices[0] : undefined;
  if (!only?.name || byline.slice(1).some(name => matches(name, only.name!))) return undefined;
  return { cris: only.id, authorityName: only.name };
}

export function decide(ledger: Ledger, c: Candidate, decision: 'include' | 'exclude'): Ledger {
  const { firstAuthor, year, title, firstAuthorId } = c;
  const paper = { decision, firstAuthor, year, title, ...(firstAuthorId && { firstAuthorId }) };
  return { papers: { ...ledger.papers, [c.id]: paper } };
}

export function describe(c: Candidate) {
  const via = c.via.length ? ` via ${c.via.join(', ')}` : '';
  const cutoff = c.verifyFrom ? ` (verify publication on or after ${c.verifyFrom})` : '';
  return `${c.year}: ${c.firstAuthor}${via}${cutoff} — ${c.title} — ${c.url}`;
}

export function requireDecisions(pending: Candidate[]) {
  if (pending.length) throw new Error(['Unreviewed publications. Run vp run publications:review.', ...pending.map(describe)].join('\n'));
}
