import { signOut } from 'next-auth/react';
import { startLeaving, whoHasTheSession } from '@/lib/claim-wizard/who-is-here';

/**
 * The one way out of an account (UNI-4253). The session itself is asked, because a lost answer proves nothing. Work in the
 * tab goes only when the account is known to be closed, so a sign-out that failed never costs anybody their answers. If somebody
 * signs in before the answer comes, they are not signed out: nothing of theirs goes, and nobody is moved.
 */
export async function leaveAccount(): Promise<'out' | 'still in' | 'not known'> {
  const left = startLeaving();
  await signOut({ redirect: false }).catch(() => undefined);
  const session = await whoHasTheSession();
  if (session === 'not known') return 'not known';
  return left(session) ? 'out' : 'still in';
}

export const STILL_HERE = {
  'still in': 'You are still signed in. Please try again.',
  'not known': 'We could not confirm that you are signed out. Please try again.',
};
