import { z } from 'zod';
import type { ListingPerson } from '../config.ts';
import { thesisDecision, type ThesisReviews } from '../thesis-review.ts';
import type { Work, ThesisDegree } from '../model.ts';
import { isThesis, matches, toWork, values, type Item, type Search } from './search.ts';

function degreeOf(item: Item): ThesisDegree {
  const types = values(item, 'dc.type.publication');
  for (const type of types) {
    switch (type) {
      case 'bachelorThesis': return 'bachelor';
      case 'masterThesis': return 'master';
      case 'doctoralThesis': return 'phd';
    }
  }
  throw new Error(`Unknown thesis degree for ${item.handle}: ${types.join(', ')}`);
}

function eligible(item: Item, person: ListingPerson) {
  const cutoff = person.thesisSince;
  if (!cutoff) return true;
  const issued = values(item, 'dc.date.issued')[0];
  // A partial date qualifies only if its earliest possible day meets the cutoff.
  return !!issued && (issued + '-01-01').slice(0, 10) >= cutoff;
}

export async function discoverTheses(people: readonly ListingPerson[], search: Search) {
  const matchesByPerson = await Promise.all(people.map(async person => {
    const { name, roles, thesisSince } = person;
    if (thesisSince !== undefined) z.iso.date().parse(thesisSince);

    return (await search(name)).filter(item => isThesis(item) && eligible(item, person) && (
      (roles.includes('instructor') && matches(item, 'dc.contributor.thesisadvisor', name)) ||
      (roles.includes('firstReviewer') && matches(item, 'dc.contributor.reviewer', name, 0)) ||
      (roles.includes('secondReviewer') && matches(item, 'dc.contributor.reviewer', name, 1))
    )).map(item => ({ person, item }));
  }));
  return matchesByPerson.flat();
}

type Candidate = Awaited<ReturnType<typeof discoverTheses>>[number];

export function pendingTheses(candidates: Candidate[], reviews: ThesisReviews) {
  return candidates.filter(({ person, item }) => thesisDecision(reviews, person, item.handle) === undefined);
}

export function checkThesisReview(candidates: Candidate[], reviews: ThesisReviews) {
  const pending = pendingTheses(candidates, reviews);
  if (!pending.length) return;
  const details = pending.map(({ person, item }) => `${person.name}: ${item.name} — ${toWork(item).url}`);
  throw new Error(['Unreviewed theses. Run vp run theses:review.', ...details].join('\n'));
}

export async function theses(people: readonly ListingPerson[], search: Search, reviews: ThesisReviews) {
  const candidates = await discoverTheses(people, search);
  checkThesisReview(candidates, reviews);
  const records = new Map<string, Work>();
  for (const { person, item } of candidates) {
    if (!thesisDecision(reviews, person, item.handle)) continue;
    const work = records.get(item.handle) ?? { ...toWork(item), degree: degreeOf(item), supervisors: [] };
    if (person.roles.includes('instructor') && matches(item, 'dc.contributor.thesisadvisor', person.name)) {
      work.supervisors?.push(person.name);
    }
    records.set(item.handle, work);
  }
  return [...records.values()];
}
