// J3 a client opens an account, J4 a contractor opens an account, J5 sign in, sign out and reset a password (UNI-4253).
import type { Page } from '@playwright/test';

import {
  evidence,
  expect,
  type Mailbox,
  noSidewaysScroll,
  pressTwiceAtOnce,
  ready,
  seenWithoutScrolling,
  SERVER_WORDS,
  test,
  unreadable,
} from './helpers';
import { answerWith, loseReplyOnce, NOT_OUR_REPLY } from './replies';

const REGISTER = '/api/auth/register';
const RESET = '/api/auth/reset-password';
const firstPassword = (unique: string) => `First-${unique}-1!`;
const nextPassword = (unique: string) => `Next-${unique}-2!`;
const alert = (page: Page) => page.locator('form [role="alert"]');

async function fillSignUp(
  page: Page,
  unique: string,
  { email = `j3-${unique}@example.test`, contractor = false } = {},
) {
  await page.goto(contractor ? '/signup?type=contractor' : '/signup');
  await ready(page.locator('#name'));
  await page.locator('#name').fill("Sam O'Brien");
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(firstPassword(unique));
  await page.locator('#confirmPassword').fill(firstPassword(unique));
  await page.locator('#terms').check();
  await expect(page.getByRole('combobox')).toContainText(contractor ? 'Contractor' : 'Client');
}

const create = (page: Page) => page.getByRole('button', { name: 'Create account' });

async function createAccount(page: Page, email: string, password: string, userType = 'CLIENT') {
  const res = await page.request.post(REGISTER, {
    data: { email, password, name: "Bartholomew-Alexander O'Shaughnessy", userType, consentAccepted: true },
  });
  expect(res.status()).toBe(201);
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await ready(page.locator('#email'));
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /^Sign in/ }).click();
}

/** Follows the link in the confirmation email, as a contractor must before the portal opens. */
async function confirmEmail(page: Page, mailbox: Pick<Mailbox, 'to'>, email: string) {
  await expect.poll(async () => (await mailbox.to(email)).length).toBeGreaterThan(0);
  const html = (await mailbox.to(email))[0].html.replace(/&amp;/g, '&');
  const link = html.match(/https?:\/\/[^"'\s]+(\/auth\/verify-email\?token=[^"'\s<]+)/);
  expect(link, 'the email links to the confirmation page').not.toBeNull();
  await page.goto(link![1]);
  await seenWithoutScrolling(page.getByRole('heading', { name: 'Email confirmed' }));
}

test('J3 client happy: open an account, answer the set-up questions and reach the dashboard', async ({
  page,
  db,
  mailbox,
  unique,
}, info) => {
  const email = `j3-${unique}@example.test`;
  await fillSignUp(page, unique);
  await noSidewaysScroll(page);
  await pressTwiceAtOnce(create(page));
  await expect(page.getByRole('heading', { name: 'Client Setup' })).toBeVisible();
  const users = await db.rows('users', 'email', email);
  expect(users).toHaveLength(1);
  await expect.poll(async () => (await mailbox.to(email)).length).toBe(1);

  await page.getByText('Water Damage Restoration').click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('body'), 'an Australian and New Zealand site').not.toContainText(
    /New York|map API/,
  );
  await evidence(page, `J3-client-${info.project.name}-setup`);
  for (let step = 0; step < 2; step += 1) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Complete Setup' }).click();
  await expect(page).toHaveURL(/\/dashboard\/client/);
  await expect(page.getByText(/Welcome back, Sam/)).toBeVisible();
  const [saved] = await db.rows('user_preferences', 'userId', String(users[0].id));
  expect(saved?.serviceTypes).toContain('water-damage');
  // The checklist counts what was just answered.
  await expect(page.getByText('1 of 3 core requirements complete')).toBeVisible();
  await noSidewaysScroll(page);
  await evidence(page, `J3-client-${info.project.name}-happy`);
  await page.reload();
  await expect(page.getByText(/Welcome back, Sam/)).toBeVisible();
});

for (const [name, reply] of Object.entries({
  ...NOT_OUR_REPLY,
  'an answer with no saved record': { status: 200, contentType: 'application/json', body: '{"success":true}' },
})) {
  test(`J3 client set-up not our reply: ${name} does not count as saved`, async ({ page, unique }) => {
    await fillSignUp(page, unique);
    await create(page).click();
    await expect(page.getByRole('heading', { name: 'Client Setup' })).toBeVisible();
    await answerWith(page, '/api/user/preferences', reply);
    for (let step = 0; step < 3; step += 1) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Complete Setup' }).click();
    const said = page.getByRole('alert').filter({ hasText: /could not confirm/i });
    await seenWithoutScrolling(said);
    await expect(said).not.toContainText(/not saved because/i);
    await page.getByRole('button', { name: 'Continue without saving' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });
}

test('J3 client capitals: an address typed with capitals signs in', async ({ page, unique }) => {
  await fillSignUp(page, unique, { email: `J3Cap-${unique}@Example.test` });
  await create(page).click();
  await expect(page.getByRole('heading', { name: 'Client Setup' })).toBeVisible();
});

test('J3 client invalid: the page says what to fix and creates nothing', async ({
  page,
  db,
  unique,
}, info) => {
  await fillSignUp(page, unique);
  await page.locator('#confirmPassword').fill('something-else-1');
  await create(page).click();
  await expect(alert(page)).toContainText(/do not match/);
  await seenWithoutScrolling(alert(page));
  await page.locator('#confirmPassword').fill(firstPassword(unique));
  await page.locator('#name').fill('    ');
  await create(page).click();
  await expect(alert(page)).toContainText(/full name/);
  expect(await db.rows('users', 'email', `j3-${unique}@example.test`)).toHaveLength(0);
  await evidence(page, `J3-client-${info.project.name}-invalid`);
});

test('J3 client lost reply: the page does not claim a failure and offers a way in', async ({
  page,
  unique,
}, info) => {
  await loseReplyOnce(page, REGISTER);
  await fillSignUp(page, unique);
  await create(page).click();
  await expect(alert(page)).toContainText(/could not confirm/i);
  await seenWithoutScrolling(alert(page));
  await evidence(page, `J3-client-${info.project.name}-lost-reply`);
  // The same address and password open the account that was in fact made.
  await create(page).click();
  await expect(page.getByRole('heading', { name: 'Client Setup' })).toBeVisible();
});

for (const [name, reply] of Object.entries(NOT_OUR_REPLY)) {
  test(`J3 client not our reply: ${name} is not an account`, async ({ page, unique }) => {
    await answerWith(page, REGISTER, reply);
    await fillSignUp(page, unique);
    await create(page).click();
    await expect(alert(page)).toContainText(/could not confirm/i);
    await expect(alert(page)).not.toHaveText(SERVER_WORDS);
  });
}

test('J3 client outage: nothing was created, and every answer is kept', async ({
  page,
  db,
  unique,
}, info) => {
  await db.fail(unique);
  await fillSignUp(page, unique);
  const reply = page.waitForResponse((r) => r.url().endsWith(REGISTER));
  await create(page).click();
  expect((await reply).status()).toBeGreaterThanOrEqual(500);
  await expect(alert(page)).toContainText(/could not confirm/i);
  await expect(alert(page)).not.toHaveText(SERVER_WORDS);
  await expect(page.locator('#name')).toHaveValue("Sam O'Brien");
  await expect(page.locator('#email')).toHaveValue(`j3-${unique}@example.test`);
  await expect(page.locator('#password')).toHaveValue(firstPassword(unique));
  await evidence(page, `J3-client-${info.project.name}-outage`);
  await db.heal(unique);
});

for (const contractor of [false, true]) {
  const asked = contractor ? 'contractor' : 'client';
  test(`J3 client older account: a ${asked} sign-up with an unclear answer never writes over it`, async ({
    page,
    db,
    unique,
  }, info) => {
    // The person forgot they have a client account, with its questions answered, and signs up again.
    const email = `j3-${unique}@example.test`;
    await createAccount(page, email, firstPassword(unique));
    await signIn(page, email, firstPassword(unique));
    await expect(page).toHaveURL(/\/dashboard/);
    const saved = await page.request.post('/api/user/preferences', {
      data: { serviceTypes: ['mould-remediation'], isOnboardingComplete: true },
    });
    expect(saved.ok()).toBe(true);
    await page.context().clearCookies();

    await answerWith(page, REGISTER, NOT_OUR_REPLY['a gateway timeout']);
    await fillSignUp(page, unique, { email, contractor });
    await create(page).click();
    await expect(alert(page)).toContainText(/could not confirm/i);
    await page.unroute(`**${REGISTER}`);
    await create(page).click();
    if (contractor) {
      await expect(alert(page)).toContainText('This email already has a client account');
      await seenWithoutScrolling(alert(page));
      await evidence(page, `J3-client-${info.project.name}-older-account`);
    } else {
      await expect(page).toHaveURL(/\/dashboard\/client/);
      await expect(page.getByText(/Welcome back, Bartholomew/)).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: /(Client|Contractor) Setup/ })).toHaveCount(0);
    const [user] = await db.rows('users', 'email', email);
    expect(user.userType).toBe('CLIENT');
    const [kept] = await db.rows('user_preferences', 'userId', String(user.id));
    expect(kept.serviceTypes).toEqual(['mould-remediation']);
  });
}

test('J3 client unfinished set-up: the questions start from what is saved', async ({ page, db, unique }) => {
  const email = `j3-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique));
  await signIn(page, email, firstPassword(unique));
  await expect(page).toHaveURL(/\/dashboard/);
  const first = await page.request.post('/api/user/preferences', {
    data: { serviceTypes: ['water-damage'], isOnboardingComplete: false },
  });
  expect(first.ok()).toBe(true);
  await page.goto('/dashboard/client');
  await expect(page.getByRole('heading', { name: 'Client Setup' })).toBeVisible();
  for (let step = 0; step < 3; step += 1) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Complete Setup' }).click();
  await expect(page.getByRole('heading', { name: 'Client Setup' })).toHaveCount(0);
  const [user] = await db.rows('users', 'email', email);
  const [kept] = await db.rows('user_preferences', 'userId', String(user.id));
  expect(kept).toMatchObject({ serviceTypes: ['water-damage'], isOnboardingComplete: true });
  // The foot of the dashboard can be read too.
  await page.getByRole('button', { name: 'Schedule Service' }).scrollIntoViewIfNeeded();
  await expect.poll(() => unreadable(page), { timeout: 10_000 }).toEqual([]);
});

test('J3 client address in use: the page says so and points to sign in', async ({
  page,
  unique,
}) => {
  await createAccount(page, `j3-${unique}@example.test`, nextPassword(unique));
  await fillSignUp(page, unique);
  await create(page).click();
  await expect(alert(page)).toContainText(/already exists/);
  await expect(alert(page).getByRole('link', { name: /sign in/i })).toBeVisible();
});

test('J4 contractor happy: open an account, answer the set-up questions and reach the dashboard', async ({
  page,
  db,
  mailbox,
  unique,
}, info) => {
  const email = `j4-${unique}@example.test`;
  await fillSignUp(page, unique, { email, contractor: true });
  await noSidewaysScroll(page);
  await pressTwiceAtOnce(create(page));
  await expect(page.getByRole('heading', { name: 'Contractor Setup' })).toBeVisible();
  const users = await db.rows('users', 'email', email);
  expect(users).toHaveLength(1);
  expect(users[0].userType).toBe('CONTRACTOR');
  const next = page.getByRole('button', { name: 'Next' });
  await next.click();
  // Typed key by key, as a person does: the comma has to stay.
  await page.locator('#locations').pressSequentially('Ipswich QLD, Hamilton NZ');
  await expect(page.locator('#locations')).toHaveValue('Ipswich QLD, Hamilton NZ');
  await expect(page.locator('body')).not.toContainText(/miles|New York/);
  await next.click();
  await page.getByText('Expert (10+ years)').click();
  await next.click();
  await next.click();
  await evidence(page, `J4-contractor-${info.project.name}-setup`);
  await page.getByRole('button', { name: 'Complete Setup' }).click();
  // Nothing has failed: the next step is to open the email.
  await seenWithoutScrolling(page.getByRole('heading', { name: 'Check your email' }));
  await expect(page.locator('body')).not.toContainText(/failed|error/i);
  await evidence(page, `J4-contractor-${info.project.name}-check-email`);
  const [answers] = await db.rows('contractor_preferences', 'userId', String(users[0].id));
  expect(answers.locations).toEqual(['Ipswich QLD', 'Hamilton NZ']);
  const [profile] = await db.rows('contractor_profiles', 'userId', String(users[0].id));
  expect(profile.experience, 'an expert is not shown as new').toBe(10);
  await confirmEmail(page, mailbox, email);
  await page.getByRole('link', { name: 'Go to your dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard\/contractor/);
  await expect(page.getByText(/Welcome back, Sam/)).toBeVisible();
  await noSidewaysScroll(page);
  await evidence(page, `J4-contractor-${info.project.name}-happy`);
  await page.reload();
  await expect(page.getByText(/Welcome back, Sam/)).toBeVisible();

  // Answers that cannot be read are not empty answers: no blank set-up to save over them.
  const read = '**/api/contractor/preferences';
  await page.route(read, (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.reload();
  const notRead = page.getByRole('alert').filter({ hasText: 'We could not load your set-up answers' });
  await seenWithoutScrolling(notRead);
  await expect(page.getByRole('heading', { name: 'Contractor Setup' })).toHaveCount(0);
  await page.unroute(read);
  await notRead.getByRole('button', { name: 'Try again' }).click();
  await expect(notRead).toHaveCount(0);

  // The preferences page starts from what is saved, and can finish the step.
  await page.goto('/dashboard/contractor/preferences');
  await expect(page.getByRole('heading', { name: 'Contractor Setup' })).toBeVisible();
  await page.getByText('Water Damage Restoration').click();
  await next.click();
  await expect(page.locator('#locations')).toHaveValue('Ipswich QLD, Hamilton NZ');
  await next.click();
  await next.click();
  await page.getByText('Business Hours Only').click();
  await next.click();
  await page.getByRole('button', { name: 'Complete Setup' }).click();
  await expect(page).toHaveURL(/onboarding\/checklist/);
  const [kept] = await db.rows('contractor_preferences', 'userId', String(users[0].id));
  expect(kept).toMatchObject({
    serviceCategories: ['water-damage'],
    locations: ['Ipswich QLD', 'Hamilton NZ'],
    experience: 'expert',
    availability: 'business-hours',
  });
  await page.goto('/dashboard/contractor');
  await expect(page.getByText('1 of 5 requirements complete')).toBeVisible();
});

test('J4 contractor set-up outage: the page says it could not confirm the save and still lets them on', async ({
  page,
  db,
  unique,
}, info) => {
  const email = `j4-${unique}@example.test`;
  await fillSignUp(page, unique, { email, contractor: true });
  await create(page).click();
  await expect(page.getByRole('heading', { name: 'Contractor Setup' })).toBeVisible();
  const [user] = await db.rows('users', 'email', email);
  await db.fail(String(user.id));
  for (let step = 0; step < 4; step += 1) await page.getByRole('button', { name: 'Next' }).click();
  const finish = await page.getByRole('button', { name: 'Complete Setup' }).boundingBox();
  const inner = await page.getByRole('button', { name: 'Previous' }).evaluate((el) => {
    const box = el.parentElement!.getBoundingClientRect();
    return { right: box.right };
  });
  expect(finish!.x + finish!.width, 'the last button stays inside the card').toBeLessThanOrEqual(inner.right + 1);
  await page.getByRole('button', { name: 'Complete Setup' }).click();
  const said = page.getByRole('alert').filter({ hasText: /could not confirm/i });
  await seenWithoutScrolling(said);
  await evidence(page, `J4-contractor-${info.project.name}-setup-outage`);
  for (const table of ['contractor_preferences', 'contractor_profiles'])
    expect(await db.rows(table, 'userId', String(user.id)), `nothing half saved in ${table}`).toHaveLength(0);
  await db.heal(String(user.id));
  await page.getByRole('button', { name: 'Complete Setup' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(await db.rows('contractor_preferences', 'userId', String(user.id))).toHaveLength(1);
});

for (const [role, userType, home] of [
  ['client', 'CLIENT', /\/dashboard\/client/],
  ['contractor', 'CONTRACTOR', /\/dashboard\/contractor/],
] as const) {
  test(`J5 ${role} sign in and out: the right dashboard opens, and is closed after signing out`, async ({
    page,
    mailbox,
    unique,
  }, info) => {
    const email = `j5-${unique}@example.test`;
    await createAccount(page, email, firstPassword(unique), userType);
    if (role === 'contractor') await confirmEmail(page, mailbox, email);
    await signIn(page, email, firstPassword(unique));
    await seenWithoutScrolling(page.getByRole('heading', { name: 'Welcome back!' }));
    await evidence(page, `J5-${role}-${info.project.name}-welcome`);
    await expect(page).toHaveURL(home);
    await expect(page.getByRole('heading', { name: /Welcome back, Bart/ })).toBeVisible();
    await noSidewaysScroll(page);
    if (role === 'contractor') await page.getByRole('button', { name: 'Skip for now' }).click();
    const reject = page.getByRole('button', { name: 'Reject All' });
    if (await reject.isVisible()) await reject.click();
    // Wide screens show the button. Smaller ones keep it in the menu.
    const out = page.getByRole('button', { name: 'Sign out' }).filter({ visible: true });
    if ((await out.count()) === 0) await page.getByRole('button', { name: 'Open menu' }).click();
    await page.route('**/api/auth/signout', (route) => route.abort());
    await out.click();
    await expect(page.getByText('You are still signed in. Please try again.')).toBeVisible();
    await page.unroute('**/api/auth/signout');
    await out.click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto(role === 'client' ? '/dashboard/client' : '/dashboard/contractor');
    await expect(page).toHaveURL(/\/login/);
  });
}

async function startClaim(page: Page) {
  await page.goto('/claim/step-1');
  await ready(page.locator('form'));
  await page.locator('select').first().selectOption('storm-water');
  await page.locator('input[type="datetime-local"]').fill('2026-12-20T09:30');
  await page.getByText('No, it has stopped').click();
  await page.getByText('No, everyone is safe').click();
  await page.getByRole('button', { name: /Next: Location/ }).click();
  await expect(page).toHaveURL(/step-2/);
  await ready(page.locator('form'));
}

test('J5 client another account opens in a second tab: the open claim starts again, empty', async ({ page, context, unique }) => {
  const [first, second] = [`j5a-${unique}@example.test`, `j5b-${unique}@example.test`];
  await createAccount(page, first, firstPassword(unique));
  await createAccount(page, second, firstPassword(unique));
  await signIn(page, first, firstPassword(unique));
  await expect(page).toHaveURL(/\/dashboard/);
  await startClaim(page);
  await page.locator('#property-address').fill('42 Test Property');
  const other = await context.newPage();
  await signIn(other, second, firstPassword(unique));
  await expect(other).toHaveURL(/\/dashboard/);
  // Coming back to the first tab makes it ask who is signed in.
  await page.bringToFront();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page).toHaveURL(/\/claim\/step-1/);
  await startClaim(page);
  await expect(page.locator('#property-address')).toHaveValue('');
  // The first person comes back, and their claim is still theirs.
  await signIn(page, first, firstPassword(unique));
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/claim/step-2');
  await expect(page.locator('#property-address')).toHaveValue('42 Test Property');
});

test('J5 client signed out in another tab: a claim then begun as a visitor is kept by whoever signs in', async ({ page, context, unique }) => {
  const [first, second] = [`j5a-${unique}@example.test`, `j5b-${unique}@example.test`];
  await createAccount(page, first, firstPassword(unique));
  await createAccount(page, second, firstPassword(unique));
  await signIn(page, first, firstPassword(unique));
  await expect(page).toHaveURL(/\/dashboard/);
  const other = await context.newPage();
  await other.goto('/dashboard/client');
  await expect(other.getByRole('heading', { name: /Welcome back, Bart/ })).toBeVisible();
  const reject = other.getByRole('button', { name: 'Reject All' });
  if (await reject.isVisible()) await reject.click();
  const out = other.getByRole('button', { name: 'Sign out' }).filter({ visible: true });
  if ((await out.count()) === 0) await other.getByRole('button', { name: 'Open menu' }).click();
  await out.click();
  await expect(other).toHaveURL(/\/login/);

  await page.bringToFront();
  await startClaim(page);
  await page.locator('#property-address').fill('77 Visitor Lane');
  await signIn(page, second, firstPassword(unique));
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto('/claim/step-2');
  await expect(page.locator('#property-address')).toHaveValue('77 Visitor Lane');
});

test('J5 client on a shared computer: signing out leaves nothing of an unfinished claim', async ({ page, unique }) => {
  const email = `j5-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique));
  await signIn(page, email, firstPassword(unique));
  await expect(page).toHaveURL(/\/dashboard/);
  await startClaim(page);
  await page.locator('#property-address').fill('42 Test Property');
  await page.reload();
  await expect(page.locator('#property-address')).toHaveValue('42 Test Property');

  await page.goto('/dashboard/client');
  await expect(page.getByRole('heading', { name: /Welcome back, Bart/ })).toBeVisible();
  const reject = page.getByRole('button', { name: 'Reject All' });
  if (await reject.isVisible()) await reject.click();
  const out = page.getByRole('button', { name: 'Sign out' }).filter({ visible: true });
  if ((await out.count()) === 0) await page.getByRole('button', { name: 'Open menu' }).click();
  await out.click();
  await expect(page).toHaveURL(/\/login/);
  await startClaim(page);
  await expect(page.locator('#property-address')).toHaveValue('');
});

test('J5 client sign in wrong password: refused in plain words, address kept', async ({
  page,
  unique,
}, info) => {
  const email = `j5-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique));
  await signIn(page, email, nextPassword(unique));
  await expect(alert(page)).toContainText('Invalid email or password');
  await seenWithoutScrolling(alert(page));
  await expect(page.locator('#email')).toHaveValue(email);
  await evidence(page, `J5-client-${info.project.name}-wrong-password`);
});

test('J5 client sign in outage: a fault on our side is not called a wrong password', async ({
  page,
  unique,
}, info) => {
  const email = `j5-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique));
  await page.route('**/api/auth/callback/credentials*', (route) =>
    route.fulfill({ status: 503, contentType: 'text/html', body: '<h1>503</h1>' }),
  );
  await signIn(page, email, firstPassword(unique));
  await expect(alert(page)).toContainText(/could not sign you in/i);
  await expect(alert(page)).not.toContainText(/invalid email or password/i);
  await expect(alert(page)).not.toHaveText(SERVER_WORDS);
  await evidence(page, `J5-client-${info.project.name}-outage`);
});

async function askForReset(page: Page, email: string) {
  await page.goto('/auth/reset-password');
  await ready(page.locator('#email'));
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
}

function resetLink(html: string): string {
  const found = html.replace(/&amp;/g, '&').match(/https?:\/\/[^"'\s]+(\/auth\/reset-password\?token=[^"'\s<]+)/);
  expect(found, 'the email links to the reset page').not.toBeNull();
  return found![1];
}

test('J5 client reset: the emailed link sets a new password once, and the old one stops working', async ({
  page,
  mailbox,
  unique,
}, info) => {
  const email = `j5-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique));
  await expect.poll(async () => (await mailbox.to(email)).length).toBe(1);
  await askForReset(page, email);
  await seenWithoutScrolling(page.getByText(/If an account exists/));
  await evidence(page, `J5-client-${info.project.name}-reset-asked`);
  await expect.poll(async () => (await mailbox.to(email)).length).toBe(2);
  const link = resetLink((await mailbox.to(email))[1].html);

  await page.goto(link);
  await ready(page.locator('#password'));
  await page.locator('#password').fill(firstPassword(unique));
  await page.locator('#confirm').fill(firstPassword(unique));
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(alert(page)).toContainText('This is your password now');
  await page.locator('#password').fill(nextPassword(unique));
  await page.locator('#confirm').fill(nextPassword(unique));
  await page.getByRole('button', { name: 'Update password' }).click();
  await seenWithoutScrolling(page.getByRole('heading', { name: 'Password updated' }));
  await expect(page).toHaveURL(/\/login/);

  await page.goto(link);
  await ready(page.locator('#password'));
  await page.locator('#password').fill(`Third-${unique}-3!`);
  await page.locator('#confirm').fill(`Third-${unique}-3!`);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(alert(page)).toContainText(/link .*(expired|used)/i);
  await evidence(page, `J5-client-${info.project.name}-reset-used-link`);

  await signIn(page, email, firstPassword(unique));
  await expect(alert(page)).toContainText('Invalid email or password');
  await signIn(page, email, nextPassword(unique));
  await expect(page).toHaveURL(/\/dashboard\/client/);
});

test('J5 contractor confirm email: an old link is explained and a new one works', async ({
  page,
  mailbox,
  unique,
}, info) => {
  const email = `j5-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique), 'CONTRACTOR');
  await expect.poll(async () => (await mailbox.to(email)).length).toBe(1);
  await page.goto('/auth/verify-email?token=made-up');
  await seenWithoutScrolling(page.getByRole('heading', { name: 'This link no longer works' }));
  await ready(page.locator('#email'));
  await page.locator('#email').fill('not-an-address');
  await page.getByRole('button', { name: 'Send a new link' }).click();
  await seenWithoutScrolling(page.getByText('Please enter your full email address.'));
  await expect(page.locator('#email')).toBeFocused();
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: 'Send a new link' }).click();
  await seenWithoutScrolling(page.getByText(/we have asked for a new link to be sent there/));
  await evidence(page, `J5-contractor-${info.project.name}-new-link`);
  await expect.poll(async () => (await mailbox.to(email)).length).toBe(2);
  const newest = { to: async () => (await mailbox.to(email)).slice(1) };
  await confirmEmail(page, newest, email);
});

test('J5 client reset unknown address: the page says the same thing as for a real one', async ({
  page,
  unique,
}) => {
  const email = `j5-${unique}@example.test`;
  await createAccount(page, email, firstPassword(unique));
  const replies: [number, string][] = [];
  for (const address of [email, `nobody-${unique}@example.test`]) {
    const res = await page.request.post(RESET, { data: { email: address } });
    replies.push([res.status(), await res.text()]);
  }
  expect(replies[0]).toEqual(replies[1]);
  expect(replies[0][0]).toBe(200);
});

for (const [name, reply] of Object.entries(NOT_OUR_REPLY)) {
  test(`J5 client reset not our reply: ${name} is not a sent link`, async ({ page, unique }) => {
    await answerWith(page, RESET, reply);
    await askForReset(page, `j5-${unique}@example.test`);
    await expect(alert(page)).toContainText(/could not confirm/i);
    await expect(alert(page)).not.toHaveText(SERVER_WORDS);
    await expect(page.locator('#email')).toHaveValue(`j5-${unique}@example.test`);
  });
}
