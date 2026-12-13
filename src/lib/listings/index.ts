import reviewFile from '../../data/thesis-review.json' with { type: 'json' };
import { thesisReviewSchema } from './thesis-review.ts';
import { github, people } from './config.ts';
import { uniqueWorks } from './model.ts';
import { searchPerson } from './oulurepo/search.ts';
import { theses } from './oulurepo/theses.ts';
import { repositories } from './github/repositories.ts';

export async function loadListings() {
  const [dissertations, repos] = await Promise.all([
    theses(people, searchPerson, thesisReviewSchema.parse(reviewFile)),
    repositories(github),
  ]);
  return { theses: uniqueWorks(dissertations), repositories: repos, fetchedAt: new Date().toISOString() };
}
