'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import ContractorOnboarding from '@/components/onboarding/contractor-onboarding';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { readSetup, saveSetup } from '@/lib/forms/save-setup';

/**
 * A contractor's own set-up answers. This page used to show the client's questions (interests and budget), so the areas
 * and hours a contractor needs could never be given here (UNI-4253).
 */
export default function ContractorPreferencesPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) router.push('/');
  }, [loading, user, router]);

  // The key starts the page again for another account, so nobody sees or saves the last person's answers.
  return user ? <Preferences key={user.id} account={user.id} /> : <Loading />;
}

const Loading = () => (
  <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-label="Loading your preferences">
    <Loader2 className="h-6 w-6 animate-spin" />
  </div>
);

function Preferences({ account }: { account: string }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Record<string, unknown> | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    try {
      setSaved(await readSetup('/api/contractor/preferences', account));
      setState('ready');
    } catch (error) {
      console.error('Error loading preferences:', error);
      setState('failed');
    }
  }, [account]);

  useEffect(() => {
    load();
  }, [load]);

  if (state === 'loading') return <Loading />;

  if (state === 'failed') {
    return (
      <div role="alert" className="mx-auto max-w-xl rounded-lg border border-red-300 bg-red-50 p-6 text-red-900">
        <p className="mb-4">We could not load your preferences. Nothing has been changed.</p>
        <Button onClick={load} className="bg-blue-700 hover:bg-blue-800 text-white">
          Try again
        </Button>
      </div>
    );
  }

  return (
    <ContractorOnboarding
      saved={saved}
      onComplete={async (answers, opened) => {
        // If it is not proven saved, this throws and the set-up screen says so and stays open.
        await saveSetup('/api/contractor/preferences', answers, account, opened as Record<string, unknown> | null);
        router.push('/dashboard/contractor/onboarding/checklist');
      }}
      onSkip={() => router.push('/dashboard/contractor')}
    />
  );
}
