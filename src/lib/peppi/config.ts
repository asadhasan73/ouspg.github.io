export const courseCodes: ReadonlySet<string> = new Set([
  '521275A',  // Embedded Software Project
  'IC00AU61', // Introduction to Cyber Security
  'IC00AI82', // Introduction to Cyber Security Testing
  'IC00AI83', // Privacy and Social Engineering
  '521457A',  // Software Engineering
  'IC00AK18', // Cryptographic Systems and Their Weaknesses
  'IC00AJ64', // Cyber Security I: Ethical Hacking
  'IC00AJ73', // Cyber Security II: Cloud and Network Security
  'IC00AJ74', // Cyber Security III: Software and Hardware Security
  'IC00AK16', // Cyber Security Project
  'IC00AJ65', // Empirical Research in Cyber Security
  '521252S',  // Special Course in Information Technology 4 - International Crisis Management (CriM)
  '521244S',  // Special Course in Information Technology 12 - Modern Cryptography
  'IC00AJ63', // Security Engineering
  '521479S',  // Software Project
  'IC00BE87', // TBA
  'IC00BE88', // TBA
]);

export const discontinued = new Set(['521275A']); // Embedded Software Project
export const initialMapCourse = 'IC00AK16'; // Cyber Security Project
export const formerCodes = new Map([
  ['521254S', 'IC00AK18'], // Cryptographic Systems and Their Weaknesses
  ['521246S', 'IC00AJ65'], // Empirical Research in Cyber Security
]);

export const prerequisiteRules = {
  formerCodes,
  aliases: [
    // Cloud and Network Security uses the abbreviated title for Ethical Hacking.
    { to: 'IC00AJ73', name: 'Cyber Security I', from: 'IC00AJ64' },
  ],
};

export const studyPathName = 'Cyber Security';
export type Degree = 'BSc' | 'MSc';
export interface ProgrammeSelection {
  degree: Degree;
  finnishName: string;
  anchorCourseCode: string;
}

// Each anchor course leads to its programme even when Peppi assigns new IDs for the year.
export const programmeSelection = [
  { degree: 'BSc', finnishName: 'Tietotekniikka (TkK)', anchorCourseCode: 'IC00AI82' }, // Introduction to Cyber Security Testing
  { degree: 'MSc', finnishName: 'Tietotekniikka (DI)', anchorCourseCode: 'IC00AK16' }, // Cyber Security Project
] as const satisfies readonly ProgrammeSelection[];
