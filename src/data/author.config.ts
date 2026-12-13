export interface PublicationAuthor {
  name: string;
  /** Other byline spellings, in given-name-first order. */
  aliases?: string[];
  cris: string;
  firstAuthor: 'automatic' | 'review';
  /** An inclusive ISO start date requires review of papers in a partial first year. */
  ouspgYears?: {
    from?: number | string;
    through?: number;
  };
  /** Discover papers for review when this person is a verified coauthor. */
  watchCollaborations?: boolean;
}

export const authors: PublicationAuthor[] = [
  {
    name: 'Rauli Kaksonen',
    cris: 'OY-336760318',
    firstAuthor: 'automatic',
  },
  {
    name: 'Pekka Pietikäinen',
    cris: 'OY-16806',
    firstAuthor: 'automatic',
  },
  {
    name: 'Kimmo Halunen',
    cris: 'OY-19538',
    firstAuthor: 'automatic',
  },
  {
    name: 'Teemu Tokola',
    aliases: [
      'Teemu J. Tokola',
      'Teemu Johannes Tokola',
    ],
    cris: 'OY-17824',
    firstAuthor: 'automatic',
  },
  {
    name: 'Jari Jääskelä',
    aliases: [
      'Jari Pekka Henrik Jääskelä',
    ],
    cris: 'OY-329832871',
    firstAuthor: 'automatic',
  },
  {
    name: 'Seied Veria Hoseini',
    cris: '5b52c5e0-9eed-4a7b-9fca-fe6d26713aa4',
    firstAuthor: 'automatic',
  },
  {
    name: 'Subarna Adhikari',
    cris: '859b86c9-907d-4b8f-bc1a-ca60c6158673',
    firstAuthor: 'automatic',
  },
  {
    name: 'Duong Bui',
    cris: '3bb832ff-f0b8-40dc-ba3f-0aff017f64da',
    firstAuthor: 'automatic',
    ouspgYears: {
      through: 2025,
    },
  },
  {
    name: 'Pawani Porambage',
    cris: 'OY-122360788',
    firstAuthor: 'automatic',
    ouspgYears: {
      from: '2026-09-01',
    },
  },
];

// Approve an upstream removal or byline correction only after inspecting that record.
export const reviewedChanges: {
  url: string;
  previousFirstAuthor: string;
}[] = [];
