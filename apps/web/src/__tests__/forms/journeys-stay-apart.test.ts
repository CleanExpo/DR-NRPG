/**
 * @jest-environment node
 *
 * UNI-4253: the full journeys write to a database, so the everyday browser config must never pick them up. They run only
 * with e2e/journeys/playwright.config.ts, on a throwaway database. Playwright itself is asked, so a wide pattern is caught.
 */
import { execFileSync } from 'child_process';

type Suite = { file: string; specs?: { file: string; tests: { projectName: string }[] }[]; suites?: Suite[] };
const specsOf = (suite: Suite): NonNullable<Suite['specs']> => [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(specsOf)];

it('no project of the everyday browser config takes the journeys', () => {
  const listed = JSON.parse(
    execFileSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test', '--list', '--reporter=json'], {
      cwd: process.cwd(),
      // Only what listing needs. Playwright also refuses to list when it is told that Jest started it.
      env: { PATH: process.env.PATH, NODE_ENV: 'test' },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  ) as { config: { projects: { name: string }[] }; suites: Suite[] };
  const specs = listed.suites.flatMap(specsOf);
  // Every project finds something, so an empty list cannot pass.
  const busy = new Set(specs.flatMap((spec) => spec.tests.map((test) => test.projectName)));
  expect([...busy].sort()).toEqual(listed.config.projects.map((project) => project.name).sort());
  expect(specs.map((spec) => spec.file).filter((file) => file.includes('journeys/'))).toEqual([]);
}, 60_000);
