/**
 * The one place that decides what a reply to a public form proves (UNI-4253).
 *
 * A page may only thank a person when this app itself says the record is saved. A gateway page, an empty reply, a cut
 * connection or a timeout proves nothing either way: the record may well be saved, so the page must not say it failed.
 */
export type FormReply = { success?: boolean; error?: unknown; saved?: boolean } & Record<
  string,
  unknown
>;

export type FormOutcome =
  | { kind: 'saved'; data: FormReply }
  /** This app read the answers and refused them. Nothing was saved. */
  | { kind: 'refused'; status: number; data: FormReply }
  /** Too many tries. Nothing was saved. */
  | { kind: 'wait'; minutes: number }
  /** This app says it did not try, because something it needs is switched off. No fault while saving is ever read this way. */
  | { kind: 'not-saved'; data: FormReply }
  /** No proof either way. */
  | { kind: 'unknown' };

/** Names the account that the answers on the page belong to. */
export const FOR_ACCOUNT = 'x-for-account';

/** Names the version of the stored answers that the page opened: when they were last saved. */
export const OPENED_VERSION = 'x-opened-version';

const LONGEST_WAIT_MS = 45_000;

export async function sendForm(
  url: string,
  body: unknown,
  /** What the reply must hold to prove the record is saved, for example its id. */
  provesSaved: (data: FormReply) => boolean,
  method: 'POST' | 'PUT' = 'POST',
  headers: Record<string, string> = {},
): Promise<FormOutcome> {
  let response: Response;
  let data: FormReply | null;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), LONGEST_WAIT_MS);
  try {
    response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: stop.signal,
    });
    const parsed: unknown = JSON.parse(await response.text());
    data = parsed && typeof parsed === 'object' ? (parsed as FormReply) : null;
  } catch {
    return { kind: 'unknown' };
  } finally {
    clearTimeout(timer);
  }
  if (!data) return { kind: 'unknown' };

  if (response.ok) {
    return data.success === true && data.saved !== false && provesSaved(data)
      ? { kind: 'saved', data }
      : { kind: 'unknown' };
  }
  if (response.status === 429) {
    const seconds = Number(response.headers?.get('Retry-After')) || 15 * 60;
    return { kind: 'wait', minutes: Math.max(1, Math.ceil(seconds / 60)) };
  }
  // A refusal from this app gives a reason. Anything else came from something in between, and proves nothing.
  if (response.status < 500) {
    return data.error || data.message || data.details
      ? { kind: 'refused', status: response.status, data }
      : { kind: 'unknown' };
  }
  return data.saved === false ? { kind: 'not-saved', data } : { kind: 'unknown' };
}

export const waitMessage = (minutes: number) =>
  `There have been too many tries from your connection. Please wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} and try again.`;

/** The first plain message in a refusal, from any of the shapes this app's routes use. */
export function refusalMessage(data: FormReply, fallback: string): string {
  const details = data.details as unknown;
  const fields = (details as { fields?: unknown } | undefined)?.fields;
  const list = Array.isArray(fields)
    ? fields
    : Array.isArray(details)
      ? details
      : details && typeof details === 'object'
        ? Object.values(details).flat()
        : [];
  for (const item of list) {
    const message = typeof item === 'string' ? item : (item as { message?: unknown } | null)?.message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  for (const message of [data.message, data.error]) {
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * A reference made on the person's own device and used as the record's id, so sending twice can only ever save once.
 * It starts with C and has no confusing letters, so it can be read out, and it has the shape of the ids already in use.
 */
export function newReference(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(15));
  return `C${Array.from(bytes, (b) => LETTERS[b % 32]).join('')}`;
}

export const REFERENCE = /^C[0-9A-HJKMNP-TV-Z]{15}$/;
