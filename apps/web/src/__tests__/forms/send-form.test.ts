/** What a reply to a public form proves (UNI-4253). */
import { newReference, REFERENCE, refusalMessage, sendForm } from '@/lib/forms/send-form';

const reply = (status: number, body: string, headers: Record<string, string> = {}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    text: async () => body,
  }) as unknown as Response;

const send = (answer: () => Promise<Response>) => {
  global.fetch = jest.fn(answer) as unknown as typeof fetch;
  return sendForm('/api/x', {}, (data) => data.id === 'A1');
};

it.each([
  ['a saved record with its own id', 201, '{"success":true,"id":"A1"}', 'saved'],
  ['a saved record with another id', 201, '{"success":true,"id":"B2"}', 'unknown'],
  ['success with no proof', 200, '{"success":true}', 'unknown'],
  ['a web page', 200, '<html></html>', 'unknown'],
  ['an empty reply', 201, '', 'unknown'],
  ['a reply that is not an object', 200, 'null', 'unknown'],
  ['a refusal', 400, '{"error":"no"}', 'refused'],
  ['a refusal code with no reason, from something in between', 408, '{}', 'unknown'],
  ['a web page with a refusal code', 403, '<html></html>', 'unknown'],
  ['our own word that nothing was saved', 500, '{"saved":false}', 'not-saved'],
  ['a fault that says nothing about saving', 500, '{"error":"x"}', 'unknown'],
  ['a gateway timeout', 504, '<h1>504</h1>', 'unknown'],
])('%s is read as it should be', async (_name, status, body, kind) => {
  expect((await send(async () => reply(status, body))).kind).toBe(kind);
});

it('a cut connection proves nothing', async () => {
  expect((await send(() => Promise.reject(new TypeError('Failed to fetch')))).kind).toBe('unknown');
});

it('says how long to wait', async () => {
  const outcome = await send(async () => reply(429, '{"error":"x"}', { 'Retry-After': '61' }));
  expect(outcome).toEqual({ kind: 'wait', minutes: 2 });
});

it('finds the plain words in each shape of refusal', () => {
  expect(refusalMessage({ message: 'M', details: { fields: [{ message: 'Field' }] } }, 'F')).toBe('Field');
  expect(refusalMessage({ message: 'M', details: { accountExists: true } }, 'F')).toBe('M');
  expect(refusalMessage({}, 'F')).toBe('F');
});

it('makes references that differ and pass the server check', () => {
  const made = Array.from({ length: 200 }, newReference);
  expect(new Set(made).size).toBe(200);
  made.forEach((reference) => expect(reference).toMatch(REFERENCE));
});
