import { sameLists } from './same-answers';
import { FOR_ACCOUNT, OPENED_VERSION, refusalMessage, sendForm, waitMessage } from './send-form';

/** Why the set-up answers are not known to be saved, in words for the person. */
export class SetupProblem extends Error {}

/**
 * Saves the set-up answers of a client or a contractor (UNI-4253). It returns only when the reply holds the saved record with these answers,
 * and never says "not saved" after a fault. Sending the same answers again is safe: there is one record a person.
 */
export async function saveSetup(
  url: '/api/user/preferences' | '/api/contractor/preferences',
  answers: object,
  /** The id of the account these answers were given for. */
  account: string,
  /** The stored record that this page opened, or null when there was none. A newer record is never saved over. */
  opened?: Record<string, unknown> | null,
): Promise<Record<string, unknown>> {
  const outcome = await sendForm(url, answers, (data) => {
    const record = data.preferences as Record<string, unknown> | null | undefined;
    return record?.userId === account && sameLists(answers, record);
  }, 'POST', {
    [FOR_ACCOUNT]: account,
    ...(opened === undefined ? {} : { [OPENED_VERSION]: opened ? String(opened.updatedAt) : 'none' }),
  });
  if (outcome.kind === 'saved') return outcome.data.preferences as Record<string, unknown>;
  throw new SetupProblem(
    outcome.kind === 'wait'
      ? waitMessage(outcome.minutes)
      : outcome.kind === 'refused'
        ? refusalMessage(outcome.data, 'Please check your answers and try again.')
        : 'We could not confirm that your answers were saved. Please try again.',
  );
}

export const setupProblemText = (error: unknown) =>
  error instanceof SetupProblem ? error.message : 'We could not confirm that your answers were saved. Please try again.';

/** Every column a set-up page fills its questions from. A record without one of them is not the whole record. */
const RECORD = {
  '/api/user/preferences': {
    lists: ['interests', 'serviceTypes'],
    words: ['budgetRange', 'urgencyLevel', 'communicationStyle', 'selectedTheme', 'brandingColor'],
  },
  '/api/contractor/preferences': {
    lists: ['serviceCategories', 'locations', 'expertise'],
    words: ['experience', 'background', 'hourlyRate', 'availability', 'maxDistance', 'selectedTheme', 'brandingColor'],
  },
};

const isWord = (value: unknown) => typeof value === 'string';

/**
 * Reads the stored set-up answers: the person's record, or null when this app says there is none. Anything else throws,
 * because blank questions shown over answers that could not be read would be saved over them. Another person's record throws too.
 */
export async function readSetup(url: '/api/user/preferences' | '/api/contractor/preferences', account: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal, cache: 'no-store', headers: { [FOR_ACCOUNT]: account } });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const record = (await response.json()) as Record<string, unknown> | null;
  if (record === null) return null;
  const { lists, words } = RECORD[url];
  const whole =
    record?.userId === account &&
    typeof record.isOnboardingComplete === 'boolean' &&
    isWord(record.updatedAt) &&
    lists.every((name) => Array.isArray(record[name]) && (record[name] as unknown[]).every(isWord)) &&
    words.every((name) => record[name] === null || isWord(record[name]));
  if (!whole) throw new Error(`${url} did not answer with this account's whole record`);
  return record;
}
