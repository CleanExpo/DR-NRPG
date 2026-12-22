'use client';

import { useState } from 'react';
import { signOut } from 'next-auth/react';
import { LogOut } from 'lucide-react';
import { forgetClaim } from '@/lib/claim-wizard/storage';

/** Leaves the page only when the server has ended the session. On a shared computer, a false goodbye leaves the account open. */
export function SignOutButton({ className = '' }: { className?: string }) {
  const [state, setState] = useState<'ready' | 'leaving' | 'still in' | 'not known'>('ready');

  const leave = async () => {
    setState('leaving');
    try {
      // A lost answer proves nothing, so the session itself is asked either way.
      await signOut({ redirect: false }).catch(() => undefined);
      const reply = await fetch('/api/auth/session', { cache: 'no-store' });
      if (!reply.ok) throw new Error(`the session answered ${reply.status}`);
      const session: { user?: unknown } | null = await reply.json();
      if (session?.user) return setState('still in');
      forgetClaim();
      window.location.assign('/login');
    } catch {
      setState('not known');
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={leave}
        disabled={state === 'leaving'}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-60 ${className}`}
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        {state === 'leaving' ? 'Signing out...' : 'Sign out'}
      </button>
      {(state === 'still in' || state === 'not known') && (
        <p role="alert" className="mt-2 max-w-60 rounded-lg bg-red-950 p-2 text-sm text-red-100">
          {state === 'still in'
            ? 'You are still signed in. Please try again.'
            : 'We could not confirm that you are signed out. Please try again.'}
        </p>
      )}
    </div>
  );
}
