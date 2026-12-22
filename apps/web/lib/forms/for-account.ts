import { NextResponse } from 'next/server';
import { FOR_ACCOUNT } from './send-form';

/**
 * A page can stay open while another person signs in, in this tab or another. Its answers are then the first person's and
 * must never be saved over the second person's (UNI-4253). Returns the refusal, or null when the account is the right one.
 */
export function otherAccount(request: { headers: Headers }, userId: string): NextResponse | null {
  const meantFor = request.headers.get(FOR_ACCOUNT);
  if (meantFor === null || meantFor === userId) return null;
  return NextResponse.json(
    {
      success: false,
      error: 'You are now signed in to a different account, so nothing was changed. Refresh this page to carry on.',
    },
    { status: 409 },
  );
}
