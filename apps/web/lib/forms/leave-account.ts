import { signOut } from 'next-auth/react';
import { forgetClaim, keepClaimFor } from '@/lib/claim-wizard/storage';

const LONGEST_LOOK_MS = 10_000;

/** Asks the server who holds the session. Only its own empty answer means nobody: a fault or an odd reply proves nothing. */
export async function whoHasTheSession(): Promise<'nobody' | 'somebody' | 'not known'> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), LONGEST_LOOK_MS);
  try {
    const reply = await fetch('/api/auth/session', { cache: 'no-store', signal: stop.signal });
    if (!reply.ok) return 'not known';
    const session: unknown = await reply.json();
    if (typeof session !== 'object' || session === null || Array.isArray(session)) return 'not known';
    if ((session as { user?: { id?: unknown } }).user?.id) return 'somebody';
    return Object.keys(session).length > 0 ? 'not known' : 'nobody';
  } catch {
    return 'not known';
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The one way out of an account (UNI-4253). The session itself is asked, because a lost answer proves nothing. Work in the
 * tab goes only when the account is known to be closed, so a sign-out that failed never costs anybody their answers.
 */
export async function leaveAccount(): Promise<'out' | 'still in' | 'not known'> {
  await signOut({ redirect: false }).catch(() => undefined);
  const session = await whoHasTheSession();
  if (session !== 'nobody') return session === 'somebody' ? 'still in' : 'not known';
  forgetClaim();
  keepClaimFor(null);
  return 'out';
}

export const STILL_HERE = {
  'still in': 'You are still signed in. Please try again.',
  'not known': 'We could not confirm that you are signed out. Please try again.',
};
