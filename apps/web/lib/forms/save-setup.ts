import { sameLists } from './same-answers';
import { FOR_ACCOUNT, refusalMessage, sendForm, waitMessage } from './send-form';

/** Why the set-up answers are not known to be saved, in words for the person. */
export class SetupProblem extends Error {}

/**
 * Saves the set-up answers of a client or a contractor (UNI-4253). It returns only when the reply holds the saved record with these answers,
 * and says "not saved" only when this app says so. Sending the same answers again is safe: there is one record a person.
 */
export async function saveSetup(
  url: '/api/user/preferences' | '/api/contractor/preferences',
  answers: object,
  /** The id of the account these answers were given for. */
  account: string,
): Promise<Record<string, unknown>> {
  const outcome = await sendForm(url, answers, (data) => {
    const record = data.preferences as Record<string, unknown> | null | undefined;
    return record?.userId === account && sameLists(answers, record);
  }, 'POST', { [FOR_ACCOUNT]: account });
  if (outcome.kind === 'saved') return outcome.data.preferences as Record<string, unknown>;
  throw new SetupProblem(
    outcome.kind === 'not-saved'
      ? 'Your answers were not saved because of a fault on our side. Please try again.'
      : outcome.kind === 'wait'
        ? waitMessage(outcome.minutes)
        : outcome.kind === 'refused'
          ? refusalMessage(outcome.data, 'Please check your answers and try again.')
          : 'We could not confirm that your answers were saved. Please try again.',
  );
}

export const setupProblemText = (error: unknown) =>
  error instanceof SetupProblem ? error.message : 'We could not confirm that your answers were saved. Please try again.';

/**
 * Reads the stored set-up answers: the person's record, or null when this app says there is none. Anything else throws,
 * because blank questions shown over answers that could not be read would be saved over them. Another person's record throws too.
 */
export async function readSetup(url: '/api/user/preferences' | '/api/contractor/preferences', account: string) {
  const response = await fetch(url, { cache: 'no-store', headers: { [FOR_ACCOUNT]: account } });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const record = (await response.json()) as Record<string, unknown> | null;
  if (record !== null && record?.userId !== account) throw new Error(`${url} did not answer with this account's record`);
  return record;
}
