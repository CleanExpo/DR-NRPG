'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { askAgainWhoIsHere, keepClaimFor, loadClaimReceipt, toldWhoIsHere, whenTold } from '@/lib/claim-wizard/storage';
import { whoHasTheSession } from '@/lib/forms/leave-account';

/**
 * No claim page opens until it is known who is signed in, or that nobody is. A page that opened sooner would show the last
 * person's answers to the next one, or keep the next person's answers under the wrong name (UNI-4253).
 *
 * If nobody can say, no claim opens: a blank form would hide a claim that is kept here, and could send it a second time. The contact
 * form needs no session, so there is still a way through.
 */
export default function ClaimLayout({ children }: { children: React.ReactNode }) {
  const told = React.useSyncExternalStore(whenTold, toldWhoIsHere, () => false);
  const { user, loading } = useAuth();
  const [notKnown, setNotKnown] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const router = useRouter();
  const path = usePathname();

  // The account in the session is passed on by AuthProvider. No account there may only mean that the lookup failed.
  const noAccount = !loading && !user;
  React.useEffect(() => {
    if (!noAccount) return;
    let current = true;
    setNotKnown(false);
    askAgainWhoIsHere();
    void whoHasTheSession().then((session) => {
      if (!current) return;
      if (session === 'nobody') keepClaimFor(null);
      else setNotKnown(true);
    });
    return () => {
      current = false;
    };
  }, [noAccount, tries]);

  // A claim that was saved after they left the claim pages: its receipt comes before a new claim.
  const receipt = told && path !== '/claim/success' ? loadClaimReceipt() : null;
  const first = receipt && !receipt.seen ? receipt.reference : null;
  React.useEffect(() => {
    if (first) router.replace(`/claim/success?claimId=${first}`);
  }, [first, router]);

  if (told && !first) return <>{children}</>;
  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-3xl font-bold text-gray-900">Report a Claim</h1>
        {notKnown && !told ? (
          <div role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-6 text-red-900">
            <p className="mb-4">
              We could not check who is using this page, so no claim has been opened here. If this keeps happening, tell us about
              the damage on our contact page.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={() => setTries((n) => n + 1)}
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
