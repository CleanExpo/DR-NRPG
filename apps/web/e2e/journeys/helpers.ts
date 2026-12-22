import { randomInt, randomUUID } from 'node:crypto';
import path from 'node:path';

import {
  expect,
  test as base,
  type APIRequestContext,
  type BrowserContext,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { localDatabase } from './isolated-env';

/** Words a customer must never be shown: server field names, codes and log lines. */
export const SERVER_WORDS =
  /[a-z]_[a-z]|failed to|validation error|invalid request|internal server|undefined|null|exception|\b(http|status|code|error) [45]\d\d\b/i;

export type Row = Record<string, unknown>;

export class Database {
  constructor(private readonly client: PrismaClient) {}
  async rows(table: string, column: string, value: string): Promise<Row[]> {
    return this.client.$queryRawUnsafe(`SELECT * FROM "${table}" WHERE "${column}" = $1`, value);
  }
  /** The database refuses any row holding this marker until heal() is called with it. */
  async fail(marker: string) {
    await this.client
      .$executeRaw`INSERT INTO journey.outage VALUES (${marker}) ON CONFLICT DO NOTHING`;
  }
  async heal(marker: string) {
    await this.client.$executeRaw`DELETE FROM journey.outage WHERE marker = ${marker}`;
  }
}

export class Mailbox {
  constructor(private readonly request: APIRequestContext) {}
  async to(address: string): Promise<{ subject: string; html: string }[]> {
    const res = await this.request.get(
      `http://127.0.0.1:54496/__mail?to=${encodeURIComponent(address)}`,
    );
    expect(res.ok()).toBeTruthy();
    return res.json();
  }
}

/** A documentation-range address for each test, so the per-address rate limits never decide another test's result. */
function testAddress(): string {
  const part = () => randomInt(1, 65535).toString(16);
  return `2001:db8:${part()}:${part()}::${part()}`;
}

/** Only this machine may be reached from the browser: no analytics, payment, email or maps. */
export async function onlyThisMachine(context: BrowserContext) {
  await context.route(/^https?:\/\/(?!localhost:|127\.0\.0\.1:)/, (route) => route.abort());
}

export const test = base.extend<{ db: Database; mailbox: Mailbox; unique: string }>({
  unique: async ({}, use) => {
    await use(randomUUID().slice(0, 8));
  },
  db: async ({}, use) => {
    const client = new PrismaClient({ datasourceUrl: localDatabase() });
    await use(new Database(client));
    await client.$disconnect();
  },
  mailbox: async ({ playwright }, use) => {
    const request = await playwright.request.newContext();
    await use(new Mailbox(request));
    await request.dispose();
  },
  context: async ({ context }, use) => {
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': testAddress() });
    await onlyThisMachine(context);
    await use(context);
  },
});

export { expect };

/** React has attached to this element; before that a click does nothing or is a plain browser submit. */
export async function ready(target: Locator) {
  // While a page streams in, a hidden second copy of it is there for an instant.
  await expect(target.page().locator('div[hidden][id^="S:"]')).toHaveCount(0);
  await expect
    .poll(() =>
      target.first().evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps'))),
    )
    .toBe(true);
}

/** Two presses in the same instant, faster than any button can be greyed out. */
export async function pressTwiceAtOnce(button: Locator) {
  await button.evaluate((el: HTMLElement) => {
    el.click();
    el.click();
  });
}

/** The API reply to the next submit. */
export function replyFrom(page: Page, apiPath: string): Promise<Response> {
  return page.waitForResponse(
    (r) => new URL(r.url()).pathname === apiPath && r.request().method() === 'POST',
  );
}

/** Counts posts to an API, to prove a refused form sent nothing. */
export function countPosts(page: Page, apiPath: string): () => number {
  let n = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === apiPath && r.method() === 'POST') n += 1;
  });
  return () => n;
}

/** The customer can see all of it without scrolling: every line is on the screen, and nothing lies over it. */
export async function seenWithoutScrolling(target: Locator) {
  await expect(target).toBeVisible();
  await expect(target).toBeInViewport({ ratio: 1 });
  const covered = () =>
    target.evaluate((el) => {
      // Only something painted hides words. The empty edge of the next paragraph's box often laps a heading by a few pixels.
      const painted = (cover: Element) => {
        for (let box: Element | null = cover; box && !box.contains(el); box = box.parentElement) {
          const style = getComputedStyle(box);
          const clear = /^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor);
          if (!clear || style.backgroundImage !== 'none' || style.backdropFilter !== 'none')
            return true;
          if (box.matches('img, svg, svg *, video, canvas, iframe')) return true;
        }
        return false;
      };
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()]
        .filter((line) => line.width > 4 && line.height > 4)
        .flatMap((line) =>
          [line.left + 2, line.right - 2].flatMap((x) =>
            [line.top + 3, line.bottom - 3].map((y) => {
              const top = document.elementFromPoint(x, y);
              if (!top) return `off the screen at ${x},${y}`;
              if (el.contains(top) || !painted(top)) return '';
              return `${top.tagName} "${top.textContent?.slice(0, 40)}" at ${x},${y}`;
            }),
          ),
        )
        .filter(Boolean);
    });
  await expect.poll(covered, { message: 'what is over the words' }).toEqual([]);
}

export async function noSidewaysScroll(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra, 'page scrolls sideways').toBeLessThanOrEqual(0);
}

const HIDE_TEXT = `*, *::before, *::after, *::placeholder {
  color: transparent !important; -webkit-text-fill-color: transparent !important;
  text-shadow: none !important; transition: none !important; caret-color: transparent !important;
} [data-clip-text] { background-image: none !important; }`;

/**
 * Words and typed answers on the screen that a person could not read, as "ratio: words". Compares the screen with the same
 * screen without its text, so gradients, see-through panels and faded text all count as they look. WCAG asks for 4.5 to 1,
 * or 3 to 1 for large text; the edges of small letters are blended, so anything under 3 here cannot be read.
 * Pass 4.5 for words that must meet the full small-text figure.
 */
export async function unreadable(page: Page, limit = 3): Promise<string[]> {
  const words = await page.evaluate(() => {
    type Word = { text: string; x: number; y: number; w: number; h: number };
    const found: Word[] = [];
    const add = (el: Element, text: string, box: DOMRect) => {
      const outside =
        box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight;
      if (outside || box.width < 4 || box.height < 6) return;
      // Text under the fixed header, or inside a closed menu, is not on the screen.
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!top || !(el.contains(top) || top.contains(el))) return;
      // Nor is a word that a scrolling box cuts off, even in part.
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (getComputedStyle(up).overflowY === 'visible') continue;
        const frame = up.getBoundingClientRect();
        if (up !== document.body && (box.top < frame.top || box.bottom > frame.bottom)) return;
      }
      found.push({ text, x: box.left, y: box.top, w: box.width, h: box.height });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || el.closest('script, style, noscript, option, [aria-hidden="true"], :disabled'))
        continue;
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      // Words for screen readers only sit in a one-pixel box and are never painted.
      if (el.offsetWidth === 1 && el.offsetHeight === 1) continue;
      if (getComputedStyle(el).backgroundClip === 'text') el.setAttribute('data-clip-text', '');
      for (const word of (node.textContent ?? '').matchAll(/[\p{L}\p{N}]{2,}/gu)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        add(el, word[0], range.getBoundingClientRect());
      }
    }
    for (const field of document.querySelectorAll<HTMLInputElement>('input, textarea, select')) {
      if (field.disabled || /^(checkbox|radio|hidden|range|file)$/.test(field.type)) continue;
      if (field.value.trim()) add(field, `answer in ${field.name}`, field.getBoundingClientRect());
    }
    return found;
  });
  const shown = await page.screenshot();
  const style = await page.addStyleTag({ content: HIDE_TEXT });
  const hidden = await page.screenshot();
  await style.evaluate((el) => (el as Element).remove());
  return page.evaluate(
    async ({ words, shots, limit }) => {
      const pixels = await Promise.all(
        shots.map(async (shot) => {
          const bytes = Uint8Array.from(atob(shot), (c) => c.charCodeAt(0));
          const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
          canvas.drawImage(image, 0, 0);
          return canvas.getImageData(0, 0, image.width, image.height);
        }),
      );
      const scale = pixels[0].width / innerWidth;
      const light = (d: Uint8ClampedArray, i: number) => {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]].map((v) => {
          const c = v / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      return words.flatMap(({ text, x, y, w, h }) => {
        let best = 1;
        for (let py = Math.floor(y * scale); py < (y + h) * scale; py += 1) {
          for (let px = Math.floor(x * scale); px < (x + w) * scale; px += 1) {
            const i = (py * pixels[0].width + px) * 4;
            const [a, b] = [light(pixels[0].data, i), light(pixels[1].data, i)];
            best = Math.max(best, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
          }
        }
        return best < limit ? [`${best.toFixed(1)}: ${text}`] : [];
      });
    },
    { words, limit, shots: [shown.toString('base64'), hidden.toString('base64')] },
  );
}

/** Everything on the last screen of the cell can be read. Its picture is saved when AUDIT_EVIDENCE_DIR is set. */
export async function evidence(page: Page, cell: string) {
  // Entrance animations fade text in, so the screen has a moment to settle.
  await expect.poll(() => unreadable(page), { timeout: 10_000 }).toEqual([]);
  const dir = process.env.AUDIT_EVIDENCE_DIR;
  // The check above hides the words for a moment. Buttons fade theirs back in, so the picture waits for the end.
  if (dir)
    await page.screenshot({
      path: path.join(dir, `${cell}.jpg`),
      type: 'jpeg',
      quality: 60,
      animations: 'disabled',
    });
}
