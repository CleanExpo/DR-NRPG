import { refusalMessage, sendForm, waitMessage } from './send-form';

/** Why the set-up answers are not known to be saved, in words for the person. */
export class SetupProblem extends Error {}

/**
 * Saves the set-up answers of a client or a contractor (UNI-4253). It returns only when the reply holds the saved record,
 * and says "not saved" only when this app says so. Sending the same answers again is safe: there is one record a person.
 */
export async function saveSetup(
  url: '/api/user/preferences' | '/api/contractor/preferences',
  answers: unknown,
): Promise<Record<string, unknown>> {
  const outcome = await sendForm(url, answers, (data) =>
    Boolean((data.preferences as { userId?: unknown } | null | undefined)?.userId),
  );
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
