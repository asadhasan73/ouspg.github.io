type Role = 'instructor' | 'firstReviewer' | 'secondReviewer';

export interface ListingPerson {
  name: string;
  roles: readonly Role[];
  // Inclusive issue-date cutoff for thesis supervision and review only.
  thesisSince?: string;
  // Reviewed exceptions and default decisions live in src/data/thesis-review.json.
  thesisMode?: 'allowlist' | 'blocklist';
}

const supervisorAndReviewer = ['instructor', 'firstReviewer', 'secondReviewer'] as const;

// Use each person's OuluREPO spelling, including accents and surname order.
export const people: ListingPerson[] = [
  { name: 'Halunen, Kimmo', roles: supervisorAndReviewer },
  { name: 'Tokola, Teemu', roles: supervisorAndReviewer },
  { name: 'Partala, Juha', roles: supervisorAndReviewer },
  { name: 'Wieser, Christian', roles: ['instructor'] },
  { name: 'Pietikäinen, Pekka', roles: ['instructor'] },
  { name: 'Porambage, Pawani', roles: supervisorAndReviewer, thesisSince: '2026-09-01' },
  { name: 'Röning, Juha', roles: supervisorAndReviewer, thesisMode: 'allowlist' },
];

// IDs deliberately removed from the last published snapshot, including supervision changes.
export const reviewedThesisRemovals: string[] = [];

// Set the directory-wide coverage year once the historical records have been checked.
export const thesisCoverageSince: number | null = null;

export const github = {
  organization: 'ouspg',
  repositories: [] as string[],
  topics: [] as string[],
};
