/**
 * @jest-environment node
 *
 * UNI-4253: no route may say "not saved" after a fault, because an earlier send may still be on its way. Each route here is given
 * the same faults: the write failed, the write was stored but the database's answer was lost, nothing can be read, and a retry
 * that fails while the first send is still being saved.
 */
import { NextRequest } from 'next/server';

type Row = Record<string, any>;
const store: { rows: Record<string, Row[]>; fault: '' | 'refused' | 'answer lost' | 'gone' } = { rows: {}, fault: '' };
const plain = (value: any) => (value instanceof Date ? value.getTime() : value);
const matches = (row: Row, where: Row) =>
  Object.entries(where).every(([key, value]) => (value && value.in ? value.in.includes(row[key]) : plain(row[key]) === plain(value)));

let meeting: (() => Promise<void>) | null = null;
/** The first two readers wait for each other. Later ones pass. */
const twoReadersMeet = () => {
  let here = 0;
  let open = () => {};
  const both = new Promise<void>((resolve) => (open = resolve));
  return async () => {
    here += 1;
    if (here === 2) open();
    if (here <= 2) await both;
  };
};

/** A table that behaves like the real one for unique ids and for the fault asked for. */
function table(name: string, unique = 'id') {
  const rows = () => (store.rows[name] ??= []);
  const read = async ({ where }: Row) => {
    if (store.fault === 'gone') throw new Error('database gone');
    const found = rows().find((row) => matches(row, where)) ?? null;
    // Both sends read the empty queue before either may write to it.
    if (name === 'jobs' && meeting) await meeting();
    // A database hands out a copy: what was read does not change when the row does.
    return found && { ...found };
  };
  const write = async (change: () => any) => {
    if (store.fault === 'gone' || store.fault === 'refused') throw new Error('write refused');
    const result = change();
    if (store.fault === 'answer lost') throw new Error('connection closed');
    return result;
  };
  const add = (data: Row) => {
    const row: Row = { ...data, id: data.id ?? `new-${rows().length}` };
    if (rows().some((other) => other[unique] === row[unique])) throw Object.assign(new Error('taken'), { code: 'P2002' });
    rows().push(row);
    return row;
  };
  return {
    findUnique: read,
    findFirst: read,
    create: ({ data }: Row) => write(() => add({ status: 'PENDING', ...data })),
    updateMany: ({ where, data }: Row) =>
      write(() => {
        const hit = rows().filter((row) => matches(row, where));
        hit.forEach((row) => Object.assign(row, data));
        return { count: hit.length };
      }),
    upsert: ({ where, update, create }: Row) =>
      write(() => {
        const row = rows().find((each) => matches(each, where));
        return row ? Object.assign(row, update) : add(create);
      }),
  };
}
const mockDb: Row = {
  publicClaim: table('claims'),
  backgroundJob: table('jobs'),
  contactEnquiry: table('messages'),
  user: table('users', 'email'),
  userPreferences: table('clientAnswers', 'userId'),
  contractorPreferences: table('contractorAnswers', 'userId'),
  contractorProfile: table('profiles', 'userId'),
  $transaction: async (work: (tx: unknown) => unknown) => work(mockDb),
};
jest.mock('@sentry/nextjs', () => ({ captureException: jest.fn() }), { virtual: true });
jest.mock('@/lib/prisma', () => ({ get prisma() { return mockDb; }, get basePrisma() { return mockDb; } }));
jest.mock('@/lib/db', () => ({ get prisma() { return mockDb; }, findUserByEmail: jest.fn() }));
jest.mock('@/lib/get-tenant-db', () => ({ getTenantDb: () => mockDb }));
jest.mock('@/lib/auth-middleware', () => ({
  authenticateRequest: async () => ({ success: true, context: { user: { id: 'u1', name: 'Pat', userType: 'CONTRACTOR' } } }),
  requireRole: () => true,
  unauthorizedRoleResponse: jest.fn(),
}));
jest.mock('@/lib/auth', () => ({
  generateResetToken: jest.fn(),
  hashPassword: async () => 'new-hash',
  isResetTokenValid: () => true,
  userIdInResetToken: () => 'u1',
}));
jest.mock('@/lib/services/password-policy.service', () => ({
  // Each hash of one password is different, so only this comparison can tell that two are the same password.
  isCurrentPassword: async (_password: string, hash: string) => /^new-hash/.test(hash),
  changePassword: async (id: string, next: string, was: string) =>
    (await mockDb.user.updateMany({ where: { id, password: was }, data: { password: next } })).count === 1,
}));
jest.mock('@/lib/api/redis-rate-limit', () => ({ authRateLimiter: async () => null }));
jest.mock('@/lib/email/resend', () => ({ sendVerificationEmail: async () => ({ success: true }), sendPasswordResetEmail: jest.fn() }));
jest.mock('@/lib/tenant-return-origin', () => ({ getTenantReturnOrigin: async () => '', getUserReturnOrigin: async () => '' }));
jest.mock('@/lib/services/captcha.service', () => ({ verifyCaptcha: async () => true }));
const mockMail = jest.fn(async () => ({ success: true }));
jest.mock('@/lib/email/client-notifications', () => ({ sendClaimSubmissionConfirmationEmail: () => mockMail() }));
jest.mock('@/lib/services/email.service', () => ({ sendEmail: () => mockMail() }));
jest.mock('@/lib/crm/lead-bridge', () => ({ bridgeLeadToCrm: jest.fn() }));

import { POST as claim } from '@/app/api/public/claims/submit/route';
import { POST as contact } from '@/app/api/public/contact/route';
import { POST as register } from '@/app/api/auth/register/route';
import { PUT as reset } from '@/app/api/auth/reset-password/route';
import { POST as clientSetup } from '@/app/api/user/preferences/route';
import { POST as contractorSetup } from '@/app/api/contractor/preferences/route';

let caller = 0;
const send = async (handler: (request: NextRequest) => Promise<Response>, body: unknown, headers = {}) => {
  const reply = await handler(
    new NextRequest('http://localhost/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `203.0.113.${(caller += 1) % 250}`, ...headers },
      body: JSON.stringify(body),
    })
  );
  return { status: reply.status, body: await reply.json() };
};

const REFERENCE = 'C0123456789ABCDE';
const PHOTO = 'https://res.cloudinary.com/example/image/upload/one.jpg';
const claimBody = (suburb = 'Ipswich', step3 = {}) => ({
  reference: REFERENCE,
  captchaToken: 'ok',
  step1: { disasterType: 'storm-water', incidentDate: '2026-12-01T09:00', isOngoing: 'no', isEmergency: 'no' },
  step2: { propertyAddress: '1 Example Street', suburb, postcode: '4305', name: 'Pat Example', phone: '0212345678', email: 'pat@example.test' },
  step3: { damageDescription: 'Water came through the ceiling overnight', hasInsurance: 'no', photoUrls: [PHOTO], ...step3 },
});
const accountBody = { email: 'pat@example.test', password: 'Example1pass', name: 'Pat Example', userType: 'CLIENT', consentAccepted: true };

const routes: [string, () => ReturnType<typeof send>][] = [
  ['a claim', () => send(claim, claimBody())],
  ['a message', () => send(contact, { reference: REFERENCE, firstName: 'Pat', lastName: 'Example', email: 'pat@example.test', subject: 'General Inquiry', message: 'Please call me back about training' })],
  ['an account', () => send(register, accountBody)],
  ['a password', () => send(reset, { token: 'link', password: 'Example1!pass' })],
  ['client answers', () => send(clientSetup, { serviceTypes: ['water-damage'], isOnboardingComplete: true })],
  ['contractor answers', () => send(contractorSetup, { locations: ['Ipswich'], isOnboardingComplete: true })],
];

beforeEach(() => {
  store.rows = {};
  store.fault = '';
  meeting = null;
  mockMail.mockClear();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe.each(routes)('a fault while saving %s', (name, post) => {
  // The password belongs to a person who is there already; the account must not be.
  beforeEach(() => {
    if (name === 'a password') store.rows.users = [{ id: 'u1', email: 'x@example.test', password: 'old-hash' }];
  });

  it('does not call it saved, or not saved, when the record is not there', async () => {
    store.fault = 'refused';
    const { status, body } = await post();
    expect({ status, success: body.success === true, saved: body.saved }).toEqual({ status: 500, success: false, saved: undefined });
  });

  it('a retry that fails while the first send is still being saved is not called "not saved"', async () => {
    const real = { ...mockDb };
    let finishFirst = () => {};
    const firstMayFinish = new Promise<void>((resolve) => (finishFirst = resolve));
    let writes = 0;
    // The first write waits. The second fails at once, and its look finds nothing yet.
    const slow = (change: (...args: any[]) => Promise<unknown>) => async (...args: any[]) => {
      writes += 1;
      if (writes > 1) throw new Error('fault');
      await firstMayFinish;
      return change(...args);
    };
    if (name === 'contractor answers') mockDb.$transaction = slow(real.$transaction);
    else
      for (const key of ['publicClaim', 'contactEnquiry', 'user', 'userPreferences'])
        mockDb[key] = {
          ...real[key], create: slow(real[key].create), updateMany: slow(real[key].updateMany), upsert: slow(real[key].upsert),
        };
    const first = post();
    while (writes === 0) await new Promise((next) => setTimeout(next, 1));
    const retry = await post();
    finishFirst();
    expect((await first).status).toBeLessThan(300);
    Object.assign(mockDb, real);
    expect(retry.status).toBe(500);
    expect(retry.body.saved).toBeUndefined();
  });

  it('never says "not saved" when only the answer was lost', async () => {
    store.fault = 'answer lost';
    const { status, body } = await post();
    // Two tables: the first lost answer already stops the pair, so here the profile is missing and nothing counts as saved.
    if (name === 'contractor answers') return expect(status).toBe(500);
    expect(body.saved).toBeUndefined();
    expect(body.success).toBe(true);
    expect(status).toBeLessThan(300);
  });

  it('says it cannot tell when the database cannot be read', async () => {
    const read = { ...mockDb };
    if (name === 'a password' || name === 'an account') {
      // Both read the person first, so the database goes away at the write.
      const users = mockDb.user;
      const down = () => {
        store.fault = 'gone';
        throw new Error('database gone');
      };
      mockDb.user = { ...users, create: down, updateMany: down };
    } else store.fault = 'gone';
    const { status, body } = await post();
    Object.assign(mockDb, read);
    expect(status).toBe(500);
    expect(body.saved).toBeUndefined();
  });
});

it.each(routes)('a retry never says "not saved" of %s that an earlier send may have stored, when nothing can be read', async (_name, post) => {
  store.rows.users = _name === 'a password' ? [{ id: 'u1', email: 'x@example.test', password: 'old-hash' }] : [];
  expect((await post()).status).toBeLessThan(300);
  store.fault = 'gone';
  const { status, body } = await post();
  expect(status).toBe(500);
  expect(body.saved).toBeUndefined();
});

it.each([
  ['the same password, saved by another tab', 'new-hash-from-the-other-tab', 200, undefined],
  ['another password, saved by another tab', 'something-else', 400, undefined],
  ['the old password', 'old-hash', 500, undefined],
])('a password fault that then finds %s answers for what is stored', async (_what, found, status, saved) => {
  store.rows.users = [{ id: 'u1', email: 'x@example.test', password: 'old-hash' }];
  const users = mockDb.user;
  mockDb.user = {
    ...users,
    updateMany: async () => {
      store.rows.users[0].password = found;
      throw new Error('fault');
    },
  };
  const reply = await send(reset, { token: 'link', password: 'Example1!pass' });
  mockDb.user = users;
  expect(reply.status).toBe(status);
  expect(reply.body.saved).toBe(saved);
});

it.each([
  ['client', clientSetup],
  ['contractor', contractorSetup],
])('%s answers that arrive cut off are not called "not saved": an earlier send may have stored them', async (_name, handler) => {
  const reply = await handler(
    new NextRequest('http://localhost/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"isOnb' })
  );
  expect(reply.status).toBe(500);
  expect((await reply.json()).saved).toBeUndefined();
});

it('a sign-up fault that finds an account made by another send says that it exists, not that none was made', async () => {
  const users = mockDb.user;
  mockDb.user = {
    ...users,
    create: async () => {
      store.rows.users = [{ id: 'first', email: accountBody.email, emailVerificationToken: 'of the other send' }];
      throw new Error('connection closed');
    },
  };
  const reply = await send(register, accountBody);
  mockDb.user = users;
  expect(reply).toMatchObject({ status: 400, body: { details: { accountExists: true } } });
  expect(reply.body.saved).toBeUndefined();
});

it('contractor answers stored with their profile, answer lost: saved', async () => {
  const run = mockDb.$transaction;
  mockDb.$transaction = async (work: (tx: unknown) => unknown) => {
    await work(mockDb);
    throw new Error('connection closed');
  };
  const { status, body } = await send(contractorSetup, { locations: ['Ipswich'], isOnboardingComplete: true });
  mockDb.$transaction = run;
  expect({ status, saved: body.success }).toEqual({ status: 200, saved: true });
});

describe('one claim sent twice at the same moment', () => {
  it('is saved once, searched for once, and both sends get the receipt', async () => {
    meeting = twoReadersMeet();
    const replies = await Promise.all([send(claim, claimBody()), send(claim, claimBody())]);
    expect(replies.map((reply) => [reply.status, reply.body.claimId, reply.body.searchStarted])).toEqual([
      [201, REFERENCE, true],
      [201, REFERENCE, true],
    ]);
    expect(store.rows.claims).toHaveLength(1);
    expect(store.rows.jobs.map((job) => job.id)).toEqual([`search-${REFERENCE}`]);
  });

  it('with a different suburb is a correction, not a lost claim', async () => {
    const replies = await Promise.all([send(claim, claimBody()), send(claim, claimBody('Perth'))]);
    expect(replies.map((reply) => reply.status)).toEqual([201, 409]);
    expect(replies[1].body.error).toContain(REFERENCE);
  });
});

it('a claim that has moved on is receipted without a new search', async () => {
  await send(claim, claimBody());
  store.rows.jobs = [];
  store.rows.claims[0].status = 'CONTRACTOR_ASSIGNED';
  expect(await send(claim, claimBody())).toMatchObject({ status: 201 });
  expect(store.rows.jobs).toHaveLength(0);
});

it('a search that failed for good is not called started', async () => {
  await send(claim, claimBody());
  store.rows.jobs[0].status = 'FAILED';
  expect((await send(claim, claimBody())).body.searchStarted).toBe(false);
});

it.each([
  ['from another site', 'https://example.test/a.jpg'],
  ['holding two lines', `${PHOTO}\nPhoto: ${PHOTO}`],
])('refuses a photo link %s before saving', async (_name, url) => {
  expect((await send(claim, claimBody('Ipswich', { photoUrls: [url] }))).status).toBe(400);
  expect(store.rows.claims ?? []).toHaveLength(0);
});

it('does not keep insurance details typed before the answer was changed to no', async () => {
  await send(claim, claimBody('Ipswich', { insuranceProvider: 'Example Mutual', policyNumber: 'P-1' }));
  expect(store.rows.claims[0]).toMatchObject({ insuranceProvider: null, policyNumber: null });
});

it('an enquiry that was changed is never thanked for the earlier one, whatever the fault', async () => {
  const message = { reference: REFERENCE, firstName: 'Pat', lastName: 'Example', email: 'pat@example.test', subject: 'General Inquiry', message: 'Please call me back about training' };
  await send(contact, message);
  store.fault = 'refused';
  expect(await send(contact, { ...message, message: 'Please do not call me back at all' })).toMatchObject({
    status: 409,
    body: { success: false },
  });
});

describe.each([
  ['client', clientSetup, 'clientAnswers', 'serviceTypes', 'budgetRange'],
  ['contractor', contractorSetup, 'contractorAnswers', 'locations', 'hourlyRate'],
])('%s answers opened in two tabs', (_kind, route, rows, list, amount) => {
  const opened = '2026-12-01T00:00:00.000Z';
  const stored = () => store.rows[rows][0];
  const save = (answers: object, version = opened) =>
    send(route, answers, { 'x-for-account': 'u1', 'x-opened-version': version });
  beforeEach(() => {
    store.rows[rows] = [{ id: 'p1', userId: 'u1', [list]: ['Ipswich'], [amount]: '80', updatedAt: new Date(opened) }];
    store.rows.profiles = [{ id: 'f1', userId: 'u1' }];
  });

  it('the older tab never puts old answers back', async () => {
    expect((await save({ [list]: ['Darwin'], [amount]: '80' })).status).toBe(200);
    stored().updatedAt = new Date('2026-12-02T00:00:00.000Z'); // As the real table does on every save.
    const late = await save({ [list]: ['Ipswich'], [amount]: '90' });
    expect(late).toMatchObject({ status: 409, body: { success: false } });
    expect(late.body.error).toMatch(/changed since you opened this page/);
    expect(stored()).toMatchObject({ [list]: ['Darwin'], [amount]: '80' });
  });

  it('the same answers sent again after a lost reply are still saved', async () => {
    const answers = { [list]: ['Darwin'], [amount]: '80' };
    await save(answers);
    stored().updatedAt = new Date('2026-12-02T00:00:00.000Z');
    expect((await save(answers)).status).toBe(200);
  });

  it('a page that opened no answers never saves over some that were saved since', async () => {
    expect((await save({ [list]: ['Darwin'] }, 'none')).status).toBe(409);
    expect(stored()[list]).toEqual(['Ipswich']);
    store.rows[rows] = [];
    expect((await save({ [list]: ['Darwin'] }, 'none')).status).toBe(200);
    expect(stored()[list]).toEqual(['Darwin']);
    expect((await save({ [list]: ['Darwin'] }, 'none')).status).toBe(200); // The same answers after a lost reply.
  });

  it('a version that is not a date saves nothing over what is there', async () => {
    expect((await save({ [list]: ['Darwin'] }, 'undefined')).status).toBe(409);
    expect((await save({ [list]: ['Darwin'] }, '')).status).toBe(409);
    expect(stored()[list]).toEqual(['Ipswich']);
  });
});

it('no route says "not saved" after a fault: only what is switched off is ever "not tried"', () => {
  const { execFileSync } = jest.requireActual('child_process');
  const lines: string = execFileSync('grep', ['-rnE', 'saved: ?false', 'app/api/auth', 'app/api/public', 'app/api/user', 'app/api/contractor', 'lib/forms'], { encoding: 'utf8' });
  expect(lines.trim().split('\n').map((line) => line.split(':')[0]).sort()).toEqual([
    'app/api/auth/register/route.ts', // New contractor accounts are paused.
    'app/api/auth/reset-password/route.ts', // No mail service, so no link is asked for.
  ]);
});

it.each([
  ['client', clientSetup, 'clientAnswers'],
  ['contractor', contractorSetup, 'contractorAnswers'],
])('%s answers given for another account are refused, and nothing changes', async (_kind, route, rows) => {
  store.rows[rows] = [{ id: 'p1', userId: 'u1', locations: ['Perth'], selectedTheme: 'dark' }];
  const before = JSON.stringify(store.rows);
  const reply = await send(route, { locations: ['Ipswich'], selectedTheme: 'light' }, { 'x-for-account': 'someone-else' });
  expect(reply).toMatchObject({ status: 409, body: { success: false } });
  expect(JSON.stringify(store.rows)).toBe(before);
});
