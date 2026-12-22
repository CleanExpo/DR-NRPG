import { useEffect, useState } from 'react';

/** False until the page can act on what is typed. Words typed before that are lost, so the form stays locked. */
export function usePageReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}
