import { useEffect, useRef } from 'react';

/**
 * Puts a message in the middle of the screen when it appears. At the edge, the cookie notice or a header can cover it.
 * Use 'start' for a heading with its text below it, so that the text is on the screen as well.
 */
export function useSeen<T extends HTMLElement>(message: unknown, block: 'center' | 'start' = 'center') {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (message) ref.current?.scrollIntoView?.({ block });
  }, [message, block]);
  return ref;
}
