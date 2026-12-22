'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { claimPagesOpened, claimPagesState, isOpenFor, keepsWorkOfAnAccount, loadClaimReceipt, whenTold } from '@/lib/claim-wizard/storage';
import { sessionSays } from '@/lib/claim-wizard/who-is-here';
import { refreshSession } from '@/lib/refresh-session';

/**
 * No claim page opens until it is known who is signed in, or that nobody is. A page that opened sooner would show the last
 * person's answers to the next one, or keep the next person's answers under the wrong name (UNI-4253).
 *
 * If nobody can say, no claim opens: a blank form would hide a claim that is kept here, and could send it a second time. The contact
 * form needs no session, so there is still a way through.
 */
export default function ClaimLayout({ children }: { children: React.ReactNode }) {
  const state = React.useSyncExternalStore(whenTold, claimPagesState, () => 'asking');
  const { user, loading } = useAuth();
  const account = user?.id ?? null;
  // The drawer of an account that is no longer in the session stays shut from the first moment.
  const open = state.startsWith('open:') && (isOpenFor(account) || isOpenFor(null));
  const [tries, setTries] = React.useState(0);
  const router = useRouter();
  const path = usePathname();
  const onReceipt = path === '/claim/success';

  React.useEffect(claimPagesOpened, []);

  // No account in the session may only mean that the lookup failed, so the server is asked each time these pages are opened.
  React.useEffect(() => {
    if (loading || (account && isOpenFor(account))) return;
    // The answer stands after the person has left the claim pages too.
    void sessionSays(account);
  }, [loading, account, tries]);

  // A claim that was saved after they left the claim pages: its receipt comes before a new claim.
  const receipt = open && !onReceipt ? loadClaimReceipt() : null;
  const first = receipt && !receipt.seen ? receipt.reference : null;
  React.useEffect(() => {
    if (first) router.replace(`/claim/success?claimId=${first}`);
  }, [first, router]);

  if (open && !first) {
    const [, claim, person] = state.split(':');
    return (
      // Another person, or another claim, always starts with fresh fields.
      <React.Fragment key={onReceipt ? `person ${person}` : `claim ${claim}`}>
        {keepsWorkOfAnAccount() && (
          <p role="note" className="bg-amber-50 px-4 py-3 text-center text-amber-900">
            You are not signed in. This tab still keeps a claim for the account that was signed in here.{' '}
            <Link href="/login" className="font-medium underline">
              Sign in to that account
            </Link>{' '}
            to see it.
          </p>
        )}
        {children}
      </React.Fragment>
    );
  }
  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900">Report a Claim</h1>
        {state === 'not known' ? (
          <div role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-6 text-red-900">
            <p className="mb-4">
              We could not check who is using this page, so no claim has been opened here. If this keeps happening, tell us about
              the damage on our contact page.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={() => {
                  refreshSession();
                  setTries((n) => n + 1);
                }}
                className="rounded-lg bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800"
              >
                Try again
              </button>
              <Link href="/contact" className="font-medium underline">
                Contact us
              </Link>
            </div>
          </div>
        ) : (
          <p role="status" className="mt-4 text-gray-700">
            Opening your claim...
          </p>
        )}
      </div>
    </div>
  );
}
