// J2 a property owner lodges a claim through the three steps (UNI-4253). Each test is one matrix cell.
import type { Page } from '@playwright/test';

import {
  evidence,
  expect,
  noSidewaysScroll,
  pressTwiceAtOnce,
  ready,
  replyFrom,
  seenWithoutScrolling,
  SERVER_WORDS,
  test,
} from './helpers';
import { answerWith, loseReplyOnce, NOT_OUR_REPLY, securityCheck } from './replies';

const API = '/api/public/claims/submit';
const PROMISES = /30 minutes|2 hours|matched you|help is on the way|within \d+ hours/i;
const submit = (page: Page) => page.getByRole('button', { name: /Submit Claim/ });
const alert = (page: Page) => page.locator('form [role="alert"]').last();

type Answers = { ongoing?: boolean; danger?: boolean; email?: string; type?: string };

async function stepOne(page: Page, { ongoing, danger, type = 'storm-water' }: Answers = {}) {
  await page.goto('/claim/step-1');
  await ready(page.locator('form'));
  await page.locator('select').first().selectOption(type);
  await page.locator('input[type="datetime-local"]').fill('2026-12-20T09:30');
  await page.getByText(ongoing ? 'Yes, the damage is ongoing' : 'No, it has stopped').click();
  await page.getByText(danger ? 'YES - Someone is in danger' : 'No, everyone is safe').click();
}

async function stepTwo(page: Page, unique: string, email = `j2-${unique}@example.test`) {
  await page.getByRole('button', { name: /Next: Location/ }).click();
  await expect(page).toHaveURL(/step-2/);
  await ready(page.locator('form'));
  await page.locator('#property-address').fill('12 Test Street');
  await page.locator('#suburb').fill('Ipswich');
  await page.locator('#postcode').fill('4305');
  await page.locator('#name').fill("Sam O'Brien");
  await page.locator('#phone').fill('0400 000 000');
  await page.locator('#email').fill(email);
}

async function stepThree(page: Page, unique: string) {
  await page.getByRole('button', { name: /Next: Damage/ }).click();
  await expect(page).toHaveURL(/step-3/);
  await ready(page.locator('form'));
  await page
    .locator('textarea')
    .fill(`Water came through the lounge ceiling and the carpet is soaked. ${unique}`);
  await page.getByText("No, I'll be paying directly").click();
  await page.getByRole('button', { name: 'I am human' }).click();
}

async function fill(page: Page, unique: string, answers: Answers = {}) {
  await stepOne(page, answers);
  await stepTwo(page, unique, answers.email);
  await stepThree(page, unique);
}

const saved = (page: Page) => page.getByRole('heading', { name: 'We have your claim' });

test.beforeEach(async ({ page }) => securityCheck(page));

test('J2 claim happy: two presses save one claim, and the reference shown is the saved record', async ({
  page,
  db,
  mailbox,
  unique,
}, info) => {
  await fill(page, unique);
  await noSidewaysScroll(page);
  await pressTwiceAtOnce(submit(page));
  await seenWithoutScrolling(saved(page));
  const rows = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  expect(rows).toHaveLength(1);
  await expect(page.getByTestId('claim-reference')).toHaveText(String(rows[0].id));
  // 09:30 in Brisbane is 23:30 the day before in UTC, where the live server runs.
  expect(new Date(rows[0].incidentDate as string).toISOString()).toBe('2026-12-19T23:30:00.000Z');
  await expect(page.locator('main, body').first()).not.toContainText(PROMISES);
  const jobs = await db.rows('background_jobs', 'claimId', String(rows[0].id));
  expect(jobs, 'the search for contractors is queued').toHaveLength(1);
  const [email] = await mailbox.to(`j2-${unique}@example.test`);
  expect(email.html).toContain(String(rows[0].id));
  expect(email.html).not.toMatch(PROMISES);
  expect(email.html, 'a guest has no dashboard to open').not.toContain('/dashboard/');
  await noSidewaysScroll(page);
  await evidence(page, `J2-claim-${info.project.name}-happy`);
  await page.reload();
  await seenWithoutScrolling(page.getByTestId('claim-reference'));
});

test('J2 claim danger: the page says who to call, and the email does not call it normal', async ({
  page,
  db,
  mailbox,
  unique,
}, info) => {
  await stepOne(page, { danger: true });
  await seenWithoutScrolling(page.getByText(/Triple Zero \(000\)/));
  await evidence(page, `J2-claim-${info.project.name}-danger`);
  await stepTwo(page, unique);
  await stepThree(page, unique);
  await submit(page).click();
  await expect(saved(page)).toBeVisible();
  const [row] = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  expect(row.priority).toBe('Critical');
  const [email] = await mailbox.to(`j2-${unique}@example.test`);
  expect(email.html).toContain('Critical');
  expect(email.html).not.toContain('Normal');
});

test('J2 claim ongoing: damage that is still happening goes ahead of damage that has stopped', async ({
  page,
  db,
  unique,
}) => {
  const priorityOf = async (answers: Answers) => {
    await fill(page, unique, answers);
    await submit(page).click();
    await expect(page).toHaveURL(/success/);
    const [row] = await db.rows('public_claims', 'clientEmail', answers.email!);
    const [job] = await db.rows('background_jobs', 'claimId', String(row.id));
    return Number(job.priority);
  };
  const ongoing = await priorityOf({ ongoing: true, email: `j2a-${unique}@example.test` });
  const stopped = await priorityOf({ type: 'house-fire', email: `j2b-${unique}@example.test` });
  expect(ongoing).toBeLessThan(stopped);
});

test('J2 claim invalid: spaces are not an answer and a future date is refused', async ({
  page,
  unique,
}, info) => {
  await stepOne(page);
  await page.locator('input[type="datetime-local"]').fill('2099-01-01T09:30');
  await expect(page.locator('form').getByText(/future/i)).toBeVisible();
  await page.locator('input[type="datetime-local"]').fill('2026-12-20T09:30');
  await stepTwo(page, unique);
  await page.locator('#name').fill('    ');
  await page.locator('#property-address').fill('      ');
  await seenWithoutScrolling(page.getByText('Please enter your property address'));
  await expect(page.getByText('Please enter your name')).toBeVisible();
  await expect(page.getByRole('button', { name: /Next: Damage/ })).toBeDisabled();
  await evidence(page, `J2-claim-${info.project.name}-invalid`);
  await page.locator('#property-address').fill('12 Test Street');
  await page.locator('#name').fill("Sam O'Brien");
  await stepThree(page, unique);
  await page.locator('textarea').fill(' '.repeat(25));
  await expect(submit(page)).toBeDisabled();
});

test('J2 claim lost reply: the page does not claim a failure, and submitting again makes no second claim', async ({
  page,
  db,
  unique,
}, info) => {
  await loseReplyOnce(page, API);
  await fill(page, unique);
  await submit(page).click();
  await expect(alert(page)).toContainText(/could not confirm/i);
  await seenWithoutScrolling(alert(page));
  await evidence(page, `J2-claim-${info.project.name}-lost-reply`);
  // The security check is used up by the first send, so the page asks for a new one.
  await page.getByRole('button', { name: 'I am human' }).click();
  await submit(page).click();
  await seenWithoutScrolling(saved(page));
  const rows = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  expect(rows).toHaveLength(1);
  await expect(page.getByTestId('claim-reference')).toHaveText(String(rows[0].id));
  expect(await db.rows('background_jobs', 'claimId', String(rows[0].id))).toHaveLength(1);
});

test('J2 claim corrected after a lost reply: the page does not thank a correction it did not save', async ({
  page,
  db,
  mailbox,
  unique,
}) => {
  await loseReplyOnce(page, API);
  await fill(page, unique);
  await submit(page).click();
  await expect(alert(page)).toContainText(/could not confirm/i);
  await page.getByRole('button', { name: 'Back' }).click();
  await ready(page.locator('form'));
  await page.locator('#suburb').fill('Toowoomba');
  await page.locator('#postcode').fill('4350');
  await stepThree(page, unique);
  await submit(page).click();
  const [row] = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  await expect(alert(page)).toContainText('saved with your earlier answers');
  await expect(alert(page)).toContainText(String(row.id));
  await expect(saved(page)).toHaveCount(0);
  expect(row.suburb).toBe('Ipswich');
  for (const { html } of await mailbox.to(`j2-${unique}@example.test`))
    expect(html, 'an email never shows an address we did not save').not.toContain('Toowoomba');
});

test('J2 claim two tabs: one property is never sent with the damage of another', async ({
  page,
  context,
  db,
  unique,
}) => {
  await fill(page, unique);
  const second = await context.newPage();
  await securityCheck(second);
  await stepOne(second);
  await stepTwo(second, unique);
  await second.locator('#property-address').fill('99 Other Road');
  await second.getByRole('button', { name: /Next: Damage/ }).click();
  await expect(second).toHaveURL(/step-3/);
  await submit(page).click();
  await expect(saved(page)).toBeVisible();
  const rows = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  expect(rows.map((row) => row.propertyAddress)).toEqual(['12 Test Street']);
});

test('J2 claim refresh part way: the answers typed so far are still there', async ({ page, unique }) => {
  await stepOne(page);
  await stepTwo(page, unique);
  await page.reload();
  await ready(page.locator('form'));
  await expect(page.locator('#property-address')).toHaveValue('12 Test Street');
  await expect(page.locator('#email')).toHaveValue(`j2-${unique}@example.test`);
});

for (const [name, reply] of Object.entries(NOT_OUR_REPLY)) {
  test(`J2 claim not our reply: ${name} is never thanked`, async ({ page, unique }) => {
    await answerWith(page, API, reply);
    await fill(page, unique);
    await submit(page).click();
    await expect(alert(page)).toContainText(/could not confirm/i);
    await expect(page).toHaveURL(/step-3/);
    await expect(page.locator('textarea')).toHaveValue(new RegExp(unique));
  });
}

test('J2 claim outage: the page says nothing was saved, keeps every answer, and a refresh keeps them too', async ({
  page,
  db,
  unique,
}, info) => {
  await db.fail(unique);
  await fill(page, unique);
  const reply = replyFrom(page, API);
  await submit(page).click();
  expect((await reply).status()).toBeGreaterThanOrEqual(500);
  await expect(alert(page)).toContainText(/could not confirm/i);
  await seenWithoutScrolling(alert(page));
  await evidence(page, `J2-claim-${info.project.name}-outage`);
  await db.heal(unique);
  await page.reload();
  await ready(page.locator('form'));
  await expect(page.locator('textarea')).toHaveValue(new RegExp(unique));
  await page.getByRole('button', { name: 'I am human' }).click();
  await submit(page).click();
  await expect(saved(page)).toBeVisible();
});

test('J2 claim security check refused: the page says so and gives a new check', async ({
  page,
  db,
  unique,
}) => {
  await securityCheck(page, 'refused');
  await fill(page, unique);
  await submit(page).click();
  await expect(alert(page)).toContainText(/security check/i);
  await expect(alert(page)).not.toHaveText(SERVER_WORDS);
  await expect(page.getByRole('button', { name: 'I am human' })).toBeVisible();
  expect(await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`)).toHaveLength(0);
});

test('J2 claim email refused: the claim is saved and the page does not say an email was sent', async ({
  page,
  db,
  unique,
}, info) => {
  const email = `mail-down-${unique}@example.test`;
  await fill(page, unique, { email });
  await submit(page).click();
  await expect(saved(page)).toBeVisible();
  expect(await db.rows('public_claims', 'clientEmail', email)).toHaveLength(1);
  await expect(page.locator('body')).toContainText(/could not send .* email/i);
  await expect(page.locator('body')).not.toContainText(/email has been sent/i);
  await evidence(page, `J2-claim-${info.project.name}-email-refused`);
});

test('J2 claim matching down: the claim is saved and the page says the search has not started', async ({
  page,
  db,
  mailbox,
  unique,
}) => {
  // Only the job row holds this service type and suburb together with the marker.
  await stepOne(page);
  await stepTwo(page, unique);
  await page.locator('#suburb').fill(`Sub${unique}`);
  await db.fail(`"state": "QLD", "suburb": "Sub${unique}"`);
  await stepThree(page, unique);
  await submit(page).click();
  await expect(saved(page)).toBeVisible();
  const [row] = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  const jobs = await db.rows('background_jobs', 'claimId', String(row.id));
  expect(jobs, 'the database refused the job row, or this cell proves nothing').toHaveLength(0);
  await expect(page.locator('body')).toContainText(/have not started/i);
  // The email says the same as the page.
  await expect.poll(async () => (await mailbox.to(`j2-${unique}@example.test`)).length).toBe(1);
  const [email] = await mailbox.to(`j2-${unique}@example.test`);
  expect(email.html).toMatch(/have not started/i);
});

test('J2 claim made-up reference: a link with any reference is not told a claim was saved', async ({
  page,
}) => {
  await page.goto('/claim/success?claimId=CLM-MADE-UP');
  await expect(page.getByRole('link', { name: /Report a claim/i })).toBeVisible();
  await expect(saved(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(PROMISES);
});

test('J2 claim going back: every answer is still there', async ({ page, unique }) => {
  await fill(page, unique);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/step-2/);
  await expect(page.locator('#property-address')).toHaveValue('12 Test Street');
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/step-1/);
  await expect(page.locator('select').first()).toHaveValue('storm-water');
});

test('J2 claim storage refused: a browser that keeps nothing can still send a claim and see its reference', async ({
  page,
  db,
  unique,
}) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('refused', 'QuotaExceededError');
    };
  });
  await fill(page, unique);
  await submit(page).click();
  await seenWithoutScrolling(saved(page));
  const [row] = await db.rows('public_claims', 'clientEmail', `j2-${unique}@example.test`);
  await expect(page.getByTestId('claim-reference')).toHaveText(String(row.id));
});

test('J2 claim photos: a photo that cannot be stored is refused in words a person can use', async ({
  page,
  unique,
}) => {
  await fill(page, unique);
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'ceiling.png',
    mimeType: 'image/png',
    buffer: Buffer.from('89504e470d0a1a0a', 'hex'),
  });
  await expect(page.getByText(/could not (add|upload)/i).first()).toBeVisible();
  await expect(page.locator('form')).not.toContainText(/not configured|service unavailable/i);
});
