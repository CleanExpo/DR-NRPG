import { refreshSession } from '@/lib/refresh-session';
import {
  claimPagesState,
  closeDrawers,
  emptyDrawerOf,
  giveVisitorsWorkTo,
  isOpenFor,
  openDrawer,
  openDrawerAtSignIn,
  visitorsWork,
} from './storage';

const LONGEST_LOOK_MS = 10_000;

/** Asks the server who holds the session. Only its own empty answer means nobody: a fault or an odd reply proves nothing. */
export async function whoHasTheSession(): Promise<'nobody' | 'not known' | { account: string }> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), LONGEST_LOOK_MS);
  try {
    const reply = await fetch('/api/auth/session', { cache: 'no-store', signal: stop.signal });
    if (!reply.ok) return 'not known';
    const session: unknown = await reply.json();
    if (typeof session !== 'object' || session === null || Array.isArray(session)) return 'not known';
    const id = (session as { user?: { id?: unknown } }).user?.id;
    if (typeof id === 'string' && id) return { account: id };
    return Object.keys(session).length > 0 ? 'not known' : 'nobody';
  } catch {
    return 'not known';
  } finally {
    clearTimeout(timer);
  }
}

/** The account that the app's session named last, and how often it has named one. */
let named: string | null = null;
let arrivals = 0;

/** Only the answer to the newest question counts. */
let question = 0;
let askingFor: string | null = null;

/**
 * The account that came first after a visitor left work here, until the server has said whether it did. If the server is asked about
 * anybody else before that, the work is this account's: nobody else may have it, and that includes the next visitor.
 */
let next: string | null = null;

/** Nobody has been told of anyone since this page was loaded. */
let first = true;

/**
 * Called with the account that the app's session names, or with null when it names none (UNI-4253).
 *
 * The app's session alone names an account. It can be late, and no account in it may only mean that a lookup failed. So the server
 * has to agree before a drawer opens in place of another one, or takes in the claim that a visitor began. Until it does, no claim is
 * open. A visitor who is writing goes on writing while the server is asked.
 */
export async function sessionSays(account: string | null): Promise<void> {
  if (account) {
    named = account;
    arrivals += 1;
    if (isOpenFor(account) || askingFor === account) return;
  }
  const mine = (question += 1);
  const another = account !== null && next !== null && next !== account;
  if (another) giveVisitorsWorkTo(next!);
  if (account) next = visitorsWork() ? account : null;
  if (account && first && !visitorsWork()) {
    first = false;
    openDrawer(account);
    return;
  }
  first = false;
  askingFor = account;
  // The form that is open goes with the work in it.
  if (!account || another || !isOpenFor(null)) closeDrawers();
  const session = await whoHasTheSession();
  if (mine !== question) return;
  askingFor = null;
  if (!account && session === 'nobody' && next) giveVisitorsWorkTo(next);
  if (session !== 'not known') next = null;
  if (!account && session === 'nobody') return openDrawer(null);
  if (account && typeof session === 'object' && session.account === account) return openDrawerAtSignIn(account);
  if (session === 'not known' || claimPagesState() === 'asking') closeDrawers(true);
  // The server says something else than the app does, so the app reads its session again.
  if (account && session !== 'not known') refreshSession();
}

/**
 * Marks the start of a sign-out. The function it returns is called with what the server says afterwards. It empties the drawer of the
 * account that was leaving, if that account is no longer here, and returns whether nobody is: somebody may have signed in since.
 */
export function startLeaving(): (now: 'nobody' | { account: string }) => boolean {
  const leaving = named;
  const before = arrivals;
  // Begun before the sign-in, and never taken over because the server could not be reached then.
  const visitors = leaving ? visitorsWork() : '';
  return (now) => {
    const nobodyCame = arrivals === before;
    if ((nobodyCame || named !== leaving) && (now === 'nobody' || now.account !== leaving)) {
      if (leaving) emptyDrawerOf(leaving);
      if (visitors && visitorsWork() === visitors) emptyDrawerOf(null);
    }
    if (!nobodyCame || now !== 'nobody') return false;
    named = null;
    next = null;
    question += 1;
    askingFor = null;
    openDrawer(null);
    return true;
  };
}
