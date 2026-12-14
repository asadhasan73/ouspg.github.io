type Named = { name: string; statement?: never };
type Anonymous = { name?: never; statement?: string };

type Person = { url?: string | [string, ...string[]] } & (
  | (Named & { status: 'current'; title: string })
  | ((Named | Anonymous) & { status: 'alumni' | 'affiliated'; title?: never })
);

export const provisionalAlumniCount = '100+';

export const people: Person[] = [
  {
    status: 'current',
    name: 'Niklas Saari',
    title: 'Doctoral Researcher',
    url: 'https://www.linkedin.com/in/niklas-saari-1b6811194/',
  },
  {
    status: 'current',
    name: 'Kimmo Halunen',
    title: 'Professor & Group Leader',
    url: [
      'https://www.linkedin.com/in/halunenke/',
      'https://scholar.google.com/citations?user=TVA5KzQAAAAJ',
      'https://oulu.cris.fi/en/persons/OY-19538',
    ],
  },
  {
    status: 'current',
    name: 'Juuso Herajärvi',
    title: 'Doctoral Researcher',
    url: 'https://www.linkedin.com/in/juuso-heraj%C3%A4rvi',
  },
  {
    status: 'current',
    name: 'Marko Laakso',
    title: 'Helping hand',
    url: 'https://www.linkedin.com/in/fenris/',
  },
  {
    status: 'current',
    name: 'Pekka Pietikäinen',
    title: 'Doctoral Researcher',
    url: 'https://www.linkedin.com/in/pekka-pietikainen/',
  },
  {
    status: 'current',
    name: 'Aleksanteri Seppä',
    title: 'Doctoral Researcher',
    url: 'https://aleksantericyber.fi/',
  },
    {
    status: 'current',
    name: 'Pauli Pauna',
    title: 'Doctoral Researcher',
  },
    {
    status: 'current',
    name: 'Zeeshan Ajmal',
    title: 'Doctoral Researcher',
    url: 'https://www.linkedin.com/in/xeeshanajmal/',
  },
    {
    status: 'current',
    name: 'Asad Hasan',
    title: 'Doctoral Researcher',
    url: 'https://www.linkedin.com/in/asad-hasan73/',
  }

];
