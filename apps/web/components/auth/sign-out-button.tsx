'use client';

import { useState } from 'react';
import { signOut } from 'next-auth/react';
import { LogOut } from 'lucide-react';

/** Leaves the page only when the server has ended the session. On a shared computer, a false goodbye leaves the account open. */
export function SignOutButton({ className = '' }: { className?: string }) {
  const [state, setState] = useState<'ready' | 'leaving' | 'failed'>('ready');

  const leave = async () => {
    setState('leaving');
    try {
      await signOut({ redirect: false });
      const reply = await fetch('/api/auth/session', { cache: 'no-store' });
      const session: { user?: unknown } | null = reply.ok ? await reply.json() : { user: 'unknown' };
      if (session?.user) throw new Error('still signed in');
      window.location.assign('/login');
    } catch {
      setState('failed');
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
      {state === 'failed' && (
        <p role="alert" className="mt-2 max-w-60 rounded-lg bg-red-950 p-2 text-sm text-red-100">
          You are still signed in. Please try again.
        </p>
      )}
    </div>
  );
}
