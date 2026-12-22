import { NextResponse } from 'next/server';

/**
 * What a failed write proves (UNI-4253). A fault may come before the record is stored or after it, when only the
 * database's answer was lost. So the record is looked for: found is saved, missing is not saved, and a look that fails
 * proves nothing.
 */
export async function afterFailedWrite<T>(
  look: () => Promise<T | null>,
): Promise<{ saved: T | false | undefined }> {
  try {
    return { saved: (await look()) ?? false };
  } catch {
    return { saved: undefined };
  }
}

/** The one reply for a fault while saving. It says "not saved" only when that is proven; otherwise the page says it cannot tell. */
export const faultWhileSaving = (saved: false | undefined, notSaved: string) =>
  NextResponse.json(
    saved === false
      ? { success: false, saved: false, error: notSaved }
      : { success: false, error: 'We could not confirm what was saved.' },
    { status: 500 },
  );
