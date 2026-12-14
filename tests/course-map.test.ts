import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { parseHTML } from 'linkedom';
import { expect, test } from 'vite-plus/test';
import CourseMap from '../src/components/CourseMap.astro';
import type { Catalogue } from '../src/lib/peppi/catalogue';
import type { Semester } from '../src/lib/peppi/timetable';

function course(code: string, semesters: Semester[]): Catalogue['courses'][number] {
  return {
    code, id: code, title: code, href: `https://opas.peppi.oulu.fi/en/course/${code}`,
    credits: 5, degree: 'MSc', semesters, preparation: '', connections: [], capacity: null, discontinued: false,
  };
}

test('the map shows full course credits and distinguishes alternative years from different terms', async () => {
  const spring = [1, 2].map(year => ({ degree: 'MSc', year, term: 'Spring', credits: 2.5 } as const));
  const autumn = [1, 2].map(year => ({ degree: 'MSc', year, term: 'Autumn', credits: 2.5 } as const));
  const catalogue: Catalogue = {
    period: '2026-2027', checkedAt: '2026-12-01T00:00:00Z', programmes: [], capacity: { total: null, coverage: 0 },
    courses: [course('521244S', spring), course('521252S', autumn), course('PROJECT', [autumn[0]!, spring[0]!])],
  };
  const container = await AstroContainer.create();
  const { document } = parseHTML(await container.renderToString(CourseMap, { props: { catalogue } }));
  for (const { code } of catalogue.courses) {
    const credits = document.querySelectorAll(`[data-code="${code}"] small span`);
    expect([...credits].map(node => node.textContent)).toEqual(['5 cr', '5 cr']);
    expect(document.querySelector(`[data-detail="${code}"] small`)?.textContent).toContain('5 ECTS');
  }
  const timing = (code: string) => [...document.querySelectorAll(`[data-detail="${code}"] li`)].map(node => node.textContent);
  expect(timing('521244S')).toEqual(['MSc year 1 or 2 · Spring']);
  expect(timing('521252S')).toEqual(['MSc year 1 or 2 · Autumn']);
  expect(timing('PROJECT')).toEqual(['MSc year 1 · Autumn', 'MSc year 1 · Spring']);
});
