import { NextResponse } from 'next/server';
import { sameLists } from './same-answers';

/** The page looked, and there were no stored answers. As a date it matches nothing. */
const NONE = 'none';

/** The stored answers are no longer the ones that the page opened. */
export class ChangedSince extends Error {}

interface AnswersTable<T> {
  upsert(args: object): Promise<T>;
  create(args: object): Promise<T>;
  updateMany(args: object): Promise<{ count: number }>;
  findUnique(args: object): Promise<T | null>;
}

/**
 * Saves the set-up answers of one person. A page that opened stored answers sends when those were last saved, and may only
 * save over that version: an old tab must never put old answers back (UNI-4253). A page that looked and found none sends "none".
 * The same answers sent again are always fine.
 */
export async function saveAnswers<T extends object>(
  table: unknown,
  userId: string,
  answers: object,
  openedVersion: string | null,
): Promise<T> {
  const rows = table as AnswersTable<T>;
  if (openedVersion === null) return rows.upsert({ where: { userId }, update: answers, create: { userId, ...answers } });
  if (openedVersion === NONE && !(await rows.findUnique({ where: { userId } }))) {
    return rows.create({ data: { userId, ...answers } });
  }
  const updatedAt = new Date(openedVersion);
  const { count } = Number.isNaN(updatedAt.getTime())
    ? { count: 0 }
    : await rows.updateMany({ where: { userId, updatedAt }, data: answers });
  const kept = await rows.findUnique({ where: { userId } });
  if (!kept || (count === 0 && !sameLists(answers, kept as Record<string, unknown>))) throw new ChangedSince();
  return kept;
}

export const changedSince = () =>
  NextResponse.json(
    {
      success: false,
      error:
        'Your saved answers have changed since you opened this page, so these answers were not saved over them. Refresh this page to see what is saved.',
    },
    { status: 409 },
  );
