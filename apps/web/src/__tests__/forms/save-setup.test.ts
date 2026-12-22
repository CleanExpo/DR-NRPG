/** UNI-4253: set-up answers count as saved only when the reply holds the saved record. */
import { readSetup, saveSetup, setupProblemText } from '@/lib/forms/save-setup';

const reply = (status: number, body: string) =>
  ({ ok: status < 400, status, headers: new Headers(), text: async () => body }) as unknown as Response;

const said = async (response: Response | Error) => {
  global.fetch = jest.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  }) as unknown as typeof fetch;
  return saveSetup('/api/user/preferences', { locations: ['Ipswich'] }, 'u1').then(() => 'saved', setupProblemText);
};

it.each<[string, Response | Error, RegExp]>([
  ['the saved record', reply(200, '{"success":true,"preferences":{"userId":"u1","locations":["Ipswich"]}}'), /^saved$/],
  ['a record without the answers', reply(200, '{"success":true,"preferences":{"userId":"u1","locations":[]}}'), /could not confirm/],
  ["another person's record", reply(200, '{"success":true,"preferences":{"userId":"u2","locations":["Ipswich"]}}'), /could not confirm/],
  ['valid JSON that holds no record', reply(200, '{"success":true}'), /could not confirm/],
  ['a gateway page', reply(200, '<html></html>'), /could not confirm/],
  ['a lost reply', new Error('connection reset'), /could not confirm/],
  ['a server fault with no word on saving', reply(500, '{"error":"x"}'), /could not confirm/],
  ['any word on saving in a server fault', reply(500, '{"success":false,"saved":false}'), /could not confirm/],
])('%s', async (_name, response, words) => expect(await said(response)).toMatch(words));

describe('reading stored set-up answers', () => {
  const contractor = {
    userId: 'u1', serviceCategories: [], locations: ['Ipswich'], expertise: [], experience: null, background: null,
    hourlyRate: null, availability: '24-7', maxDistance: null, isOnboardingComplete: true, selectedTheme: null, brandingColor: null, updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const client = {
    userId: 'u1', interests: [], serviceTypes: ['water-damage'], budgetRange: null, urgencyLevel: null,
    communicationStyle: null, isOnboardingComplete: true, selectedTheme: null, brandingColor: null, updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const answer = (status: number, body: string) => {
    global.fetch = jest.fn(async () => ({ ok: status < 300, status, json: async () => JSON.parse(body) })) as never;
  };
  it('gives the record, or null when the app says there is none', async () => {
    answer(200, JSON.stringify(contractor));
    expect(await readSetup('/api/contractor/preferences', 'u1')).toMatchObject({ locations: ['Ipswich'] });
    answer(200, JSON.stringify(client));
    expect(await readSetup('/api/user/preferences', 'u1')).toMatchObject({ serviceTypes: ['water-damage'] });
    answer(200, 'null');
    expect(await readSetup('/api/contractor/preferences', 'u1')).toBeNull();
  });
  it.each([
    ...Object.keys(contractor).map((missing): [number, string] => [200, JSON.stringify({ ...contractor, [missing]: undefined })]),
    [200, JSON.stringify({ ...contractor, locations: 'Ipswich' })],
    [200, JSON.stringify({ ...contractor, availability: 7 })],
    [200, '{}'],
    [200, '{"userId":"u2"}'],
    [200, '<!doctype html>'],
    [503, 'null'],
  ])('never takes %s %s for an empty record', async (status, body) => {
    answer(status, body);
    await expect(readSetup('/api/contractor/preferences', 'u1')).rejects.toThrow();
  });
});

it('names the version of the answers that the page opened, "none" when there were none, and nothing when it never looked', async () => {
  await said(reply(500, '{}'));
  expect((global.fetch as jest.Mock).mock.calls[0][1].headers).not.toHaveProperty('x-opened-version');
  await saveSetup('/api/user/preferences', {}, 'u1', null).catch(() => undefined);
  expect((global.fetch as jest.Mock).mock.calls[1][1].headers).toMatchObject({ 'x-opened-version': 'none' });
  const opened = { updatedAt: '2026-12-01T00:00:00.000Z' };
  await saveSetup('/api/user/preferences', {}, 'u1', opened).catch(() => undefined);
  expect((global.fetch as jest.Mock).mock.calls[2][1].headers).toMatchObject({ 'x-opened-version': opened.updatedAt });
});
