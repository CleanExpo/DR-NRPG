/**
 * Has next-auth read the session again in the open page. Its own update() does nothing when no session was found, so this gives the
 * signal that another tab gives after a sign-in. The page is not reloaded: answers that the browser would not store, and a claim
 * that is still being sent, live only in the open page (UNI-4253).
 */
export function refreshSession(): void {
  const newValue = JSON.stringify({ event: 'session', data: { trigger: 'getSession' } });
  window.dispatchEvent(new StorageEvent('storage', { key: 'nextauth.message', newValue }));
}
