// J1 a person sends the platform team a question from /contact (UNI-4253). Each test is one matrix cell.
import type { Page } from '@playwright/test';

import {
  countPosts,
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
import { answerWith, loseReplyOnce, NOT_OUR_REPLY } from './replies';

const API = '/api/public/contact';
const send = (page: Page) => page.getByRole('button', { name: /Send Message/ });

async function fill(page: Page, unique: string, message = `Question ${unique} about my account.`) {
  await page.goto('/contact');
  await ready(page.locator('form:has(#firstName)'));
  await page.locator('#firstName').fill('Sam');
  await page.locator('#lastName').fill("O'Brien");
  await page.locator('#email').fill(`j1-${unique}@example.test`);
  await page.locator('#phone').fill('0400 000 000');
  await page.locator('#subject').selectOption('Technical Issues');
  await page.locator('#message').fill(message);
}

async function keepsWhatWasTyped(page: Page, unique: string) {
  await expect(page.locator('#firstName')).toHaveValue('Sam');
  await expect(page.locator('#lastName')).toHaveValue("O'Brien");
  await expect(page.locator('#email')).toHaveValue(`j1-${unique}@example.test`);
  await expect(page.locator('#phone')).toHaveValue('0400 000 000');
  await expect(page.locator('#subject')).toHaveValue('Technical Issues');
  await expect(page.locator('#message')).toHaveValue(new RegExp(unique));
}

test('J1 contact happy: two presses at once send one question, saved and confirmed by email', async ({
  page,
  db,
  mailbox,
  unique,
}, info) => {
  await fill(page, unique);
  await noSidewaysScroll(page);
  const reply = replyFrom(page, API);
  await pressTwiceAtOnce(send(page));
  expect((await reply).status()).toBe(201);
  await seenWithoutScrolling(page.getByRole('heading', { name: 'Message sent' }));
  const rows = await db.rows('contact_enquiries', 'email', `j1-${unique}@example.test`);
  expect(rows).toHaveLength(1);
  expect(rows[0].message).toContain(unique);
  await expect
    .poll(async () => (await mailbox.to(`j1-${unique}@example.test`)).length)
    .toBeGreaterThan(0);
  await evidence(page, `J1-contact-${info.project.name}-happy`);
});

test('J1 contact invalid: spaces are not an answer, and the page says what to fix', async ({
  page,
  db,
  unique,
}, info) => {
  await fill(page, unique, ' '.repeat(12));
  await send(page).click();
  const alert = page.locator('form [role="alert"]');
  await expect(alert).toContainText(/message|detail/i);
  await seenWithoutScrolling(alert);
  await expect(alert).not.toHaveText(SERVER_WORDS);
  expect(await db.rows('contact_enquiries', 'email', `j1-${unique}@example.test`)).toHaveLength(0);
  await evidence(page, `J1-contact-${info.project.name}-invalid`);
});

test('J1 contact lost reply: the page does not claim a failure, and sending again makes no second question', async ({
  page,
  db,
  unique,
}, info) => {
  await loseReplyOnce(page, API);
  await fill(page, unique);
  await send(page).click();
  const alert = page.locator('form [role="alert"]');
  await expect(alert).toContainText(/could not confirm/i);
  await seenWithoutScrolling(alert);
  await keepsWhatWasTyped(page, unique);
  await evidence(page, `J1-contact-${info.project.name}-lost-reply`);
  await send(page).click();
  await seenWithoutScrolling(page.getByRole('heading', { name: 'Message sent' }));
  expect(await db.rows('contact_enquiries', 'email', `j1-${unique}@example.test`)).toHaveLength(1);
});

for (const [name, reply] of Object.entries(NOT_OUR_REPLY)) {
  test(`J1 contact not our reply: ${name} is never thanked`, async ({ page, unique }) => {
    await answerWith(page, API, reply);
    await fill(page, unique);
    await send(page).click();
    await expect(page.locator('form [role="alert"]')).toContainText(/could not confirm/i);
    await expect(page.getByRole('heading', { name: 'Message sent' })).toHaveCount(0);
    await keepsWhatWasTyped(page, unique);
  });
}

test('J1 contact outage: the page says nothing was saved and keeps every answer', async ({
  page,
  db,
  unique,
}, info) => {
  await db.fail(unique);
  await fill(page, unique);
  const reply = replyFrom(page, API);
  await send(page).click();
  expect((await reply).status()).toBeGreaterThanOrEqual(500);
  const alert = page.locator('form [role="alert"]');
  await expect(alert).toContainText(/could not confirm/i);
  await seenWithoutScrolling(alert);
  await keepsWhatWasTyped(page, unique);
  await evidence(page, `J1-contact-${info.project.name}-outage`);
  await db.heal(unique);
  await send(page).click();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
});

test('J1 contact while sending: the answers cannot be changed under the send', async ({
  page,
  unique,
}) => {
  await page.route(`**${API}`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await fill(page, unique);
  const posts = countPosts(page, API);
  await send(page).click();
  await expect(page.locator('#message')).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Message sent' })).toBeVisible();
  expect(posts()).toBe(1);
});
