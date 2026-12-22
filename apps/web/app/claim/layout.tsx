'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { loadClaimReceipt, toldWhoIsHere, whenTold } from '@/lib/claim-wizard/storage';

/**
 * No claim page opens until it is known who is signed in, or that nobody is. A page that opened sooner would show the last
 * person's answers to the next one, or keep the next person's answers under the wrong name (UNI-4253).
 */
export default function ClaimLayout({ children }: { children: React.ReactNode }) {
  const told = React.useSyncExternalStore(whenTold, toldWhoIsHere, () => false);
  const router = useRouter();
  const path = usePathname();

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
        <p role="status" className="mt-4 text-gray-700">
          Opening your claim...
        </p>
      </div>
    </div>
  );
}
