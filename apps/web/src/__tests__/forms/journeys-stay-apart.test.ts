/**
 * @jest-environment node
 *
 * UNI-4253: the full journeys write to a database, so the everyday browser config must never pick them up. They run only
 * with e2e/journeys/playwright.config.ts, on a throwaway database.
 */
import config from '@/playwright.config';

it('no project of the everyday browser config takes the journeys', () => {
  for (const { name, testIgnore, testMatch } of config.projects ?? []) {
    if (testMatch) expect([testMatch].flat().join()).not.toContain('journeys');
    else expect({ name, ignored: [testIgnore].flat().includes('**/journeys/**') }).toEqual({ name, ignored: true });
  }
});
