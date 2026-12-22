const plain = (value: unknown) =>
  value instanceof Date ? value.getTime() : value === undefined || value === '' ? null : value;

/** The same rule for answers that hold lists, such as the set-up questions. */
export const sameLists = (sent: object, stored: Record<string, unknown>): boolean =>
  Object.entries(sent).every(([key, value]) => JSON.stringify(stored[key]) === JSON.stringify(value));

/**
 * Is what was sent now, in every answer, what is already stored? Used when a form arrives again after a lost reply. Any
 * difference is a correction: it must never be thanked as if it had been saved (UNI-4253).
 */
export function sameAnswers(sent: Record<string, unknown>, stored: Record<string, unknown>): boolean {
  return Object.keys(sent).every((key) => plain(sent[key]) === plain(stored[key]));
}
