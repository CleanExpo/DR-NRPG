import type { Page } from '@playwright/test';

/** The server does the work, but its answer never arrives: a dropped connection after the send. */
export async function loseReplyOnce(page: Page, apiPath: string) {
  await page.route(`**${apiPath}`, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    await route.fetch();
    await route.abort('connectionreset');
    await page.unroute(`**${apiPath}`);
  });
}

/** Answers that did not come from this app: a gateway page, or a reply cut off after its status line. */
export const NOT_OUR_REPLY = {
  'a web page with status 200': {
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><title>Sign in to Wi-Fi</title>',
  },
  'an empty 201': { status: 201, contentType: 'application/json', body: '' },
  'a gateway timeout': {
    status: 504,
    contentType: 'text/html',
    body: '<h1>504 Gateway Time-out</h1>',
  },
};

export async function answerWith(
  page: Page,
  apiPath: string,
  reply: (typeof NOT_OUR_REPLY)[keyof typeof NOT_OUR_REPLY],
) {
  await page.route(`**${apiPath}`, (route) => route.fulfill(reply));
}

/** Stands in for the hCaptcha widget in the browser: a button that hands the page a fresh token each time. */
export async function securityCheck(page: Page, kind: 'pass' | 'refused' = 'pass') {
  await page.route('https://js.hcaptcha.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.hcaptcha = (() => { let n = 0; return {
        render(box, options) {
          const button = document.createElement('button');
          button.type = 'button'; button.textContent = 'I am human'; button.style.color = '#111';
          button.onclick = () => options.callback('journey-${kind}-' + (n += 1) + '-' + crypto.randomUUID());
          box.append(button); return 'widget'; },
        reset() {}, remove() {}, execute() {}, getResponse: () => '' }; })();`,
    }),
  );
}
