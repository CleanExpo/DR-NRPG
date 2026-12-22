/**
 * Claim Wizard - Success Page
 *
 * Confirmation page shown after successful claim submission
 * Shows only what the server said about this claim: saved, emailed, search started
 * NO phone contact CTAs (AI automated only, per spec)
 */

'use client';

import * as React from 'react';
import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle, Loader2 } from 'lucide-react';
import { loadClaimReceipt, markReceiptSeen, whenTold, whoIsHere, type ClaimReceipt } from '@/lib/claim-wizard/storage';

export default function ClaimSuccessPage() {
  return (
    <Suspense fallback={<ClaimSuccessLoading />}>
      <ClaimSuccessContent />
    </Suspense>
  );
}

function ClaimSuccessLoading() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
    </div>
  );
}

function ClaimSuccessContent() {
  const claimId = useSearchParams().get('claimId');
  const [receipt, setReceipt] = React.useState<ClaimReceipt | null | undefined>(undefined);
  /** The account this claim is shown to: the receipt's own, or the first that signs in while a visitor reads it. */
  const reader = React.useRef<string | null>(null);
  React.useEffect(() => {
    const kept = loadClaimReceipt();
    if (claimId) markReceiptSeen(claimId);
    setReceipt(kept);
    reader.current = kept?.owner ?? whoIsHere();
  }, [claimId]);

  // Left open, this page shows the claim to its sender, who may sign in. It never shows it to a second account.
  React.useEffect(
    () =>
      whenTold(() => {
        const now = whoIsHere();
        if (reader.current && now && now !== reader.current) setReceipt(null);
        reader.current = now ?? reader.current;
      }),
    [],
  );

  if (receipt === undefined) return <ClaimSuccessLoading />;

  // Anyone can type a reference into the address. Only what this tab was told about its own claim is shown.
  if (!receipt || receipt.reference !== claimId) {
    return (
      <div className="min-h-screen bg-gray-50 py-12 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-lg border border-gray-200 p-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-3">We cannot show a claim here</h1>
          <p className="text-gray-700 mb-6">
            If you have already sent a claim, contact us. Give your reference if you have it, or the property address and the
            email address you used.
          </p>
          <div className="flex flex-wrap justify-center gap-6">
            <Link href="/claim/step-1" className="underline font-medium text-blue-800">
              Report a claim
            </Link>
            <Link href="/contact" className="underline font-medium text-blue-800">
              Contact us
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const steps = [
    receipt.searchStarted
      ? 'We look for contractors in our network who cover your area.'
      : 'We have not started looking for a contractor yet, because of a fault on our side. Please contact us and include your reference.',
    'A contractor who takes your job contacts you by phone or email.',
    'You compare what they offer. You are under no obligation to accept.',
  ];

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="bg-white rounded-lg border border-gray-200 p-6 text-center">
          <CheckCircle className="h-12 w-12 text-green-700 mx-auto mb-3" aria-hidden="true" />
          <h1 className="text-2xl font-bold text-gray-900 mb-2">We have your claim</h1>
          <p className="text-gray-700">Your reference is</p>
          <p
            data-testid="claim-reference"
            className="font-mono text-lg font-semibold text-gray-900 my-2 break-all"
          >
            {receipt.reference}
          </p>
          <p className="text-gray-700">
            {receipt.emailSent
              ? 'We have sent it to your email address as well.'
              : 'We could not send the email with your reference, so please write it down now.'}
          </p>
        </div>

        <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h2 className="text-lg font-semibold text-blue-900 mb-3">What happens next</h2>
          <ol className="list-decimal pl-5 space-y-2 text-blue-900">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>

        {/* Important Information */}
        <div className="mt-8 bg-amber-50 border border-amber-200 rounded-lg p-6">
          <h3 className="text-lg font-semibold text-amber-900 mb-4">
            Important Information
          </h3>
          <ul className="space-y-2 text-sm text-amber-900">
            <li className="flex gap-2">
              <span className="text-amber-600">•</span>
              <span>
                <strong>Contractor checks:</strong> Contractors must pass our network's checks before
                they are offered work
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-amber-600">•</span>
              <span>
                <strong>No obligation:</strong> You're under no obligation to hire any contractor.
                Get quotes and decide
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-amber-600">•</span>
              <span>
                <strong>Insurance claims:</strong> If you have insurance, contractors provide industry-standard documentation — scope of works and estimates — for you to submit to your insurer
              </span>
            </li>
            <li className="flex gap-2">
              <span className="text-amber-600">•</span>
              <span>
                <strong>Direct payment:</strong> If paying directly, contractors will provide
                itemised quotes before starting work
              </span>
            </li>
          </ul>
        </div>

        {/* Support */}
        <div className="mt-8 text-center pb-12">
          <p className="text-sm text-gray-700 mb-2">Need help or have questions?</p>
          <a
            href="/help-center"
            className="text-sm text-blue-700 hover:text-blue-900 underline"
          >
            Visit our Help Centre
          </a>
        </div>
      </div>
    </div>
  );
}
