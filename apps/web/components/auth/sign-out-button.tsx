'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { leaveAccount, STILL_HERE } from '@/lib/forms/leave-account';

/** Leaves the page only when the server has ended the session. On a shared computer, a false goodbye leaves the account open. */
export function SignOutButton({ className = '' }: { className?: string }) {
  const [state, setState] = useState<'ready' | 'leaving' | 'still in' | 'not known'>('ready');

  const leave = async () => {
    setState('leaving');
    const outcome = await leaveAccount();
    if (outcome === 'out') window.location.assign('/login');
    else setState(outcome);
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
          {STILL_HERE[state]}
        </p>
      )}
    </div>
  );
}
