import { signOut } from 'next-auth/react';
import { forgetClaim } from '@/lib/claim-wizard/storage';

/**
 * The one way out of an account (UNI-4253). The session itself is asked, because a lost answer proves nothing. Work in the
 * tab goes only when the account is known to be closed, so a sign-out that failed never costs anybody their answers.
 */
export async function leaveAccount(): Promise<'out' | 'still in' | 'not known'> {
  await signOut({ redirect: false }).catch(() => undefined);
  try {
    const reply = await fetch('/api/auth/session', { cache: 'no-store' });
    if (!reply.ok) return 'not known';
    const session: unknown = await reply.json();
    // This server has one answer for "nobody is signed in": an empty object. Any other answer proves nothing.
    if (typeof session !== 'object' || session === null || Array.isArray(session)) return 'not known';
    if ((session as { user?: { id?: unknown } }).user?.id) return 'still in';
    if (Object.keys(session).length > 0) return 'not known';
  } catch {
    return 'not known';
  }
  forgetClaim();
  return 'out';
}

export const STILL_HERE = {
  'still in': 'You are still signed in. Please try again.',
  'not known': 'We could not confirm that you are signed out. Please try again.',
};
