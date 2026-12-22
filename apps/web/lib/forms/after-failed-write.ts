import { NextResponse } from 'next/server';

/**
 * What a failed write proves (UNI-4253). The record may be stored although the database's answer was lost, so it is looked for:
 * found is saved. Not found proves nothing, because an earlier send of the same answers may still be on its way to the database.
 */
export async function afterFailedWrite<T>(look: () => Promise<T | null>): Promise<T | undefined> {
  try {
    return (await look()) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * The one reply for a fault while saving. It never says "not saved": no route can know that. Every form here is safe to send
 * again, and its page says so.
 */
export const faultWhileSaving = () =>
  NextResponse.json({ success: false, error: 'We could not confirm what was saved.' }, { status: 500 });
