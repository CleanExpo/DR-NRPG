'use client';

import * as React from 'react';
import { loadClaimProgress, updateClaimProgress } from './storage';
import type { ClaimFormState } from './types';

/**
 * The claim that a wizard page opened, and the way to keep a change to it. A page that opened none begins one at the first change. So what
 * is typed always goes to the claim that is on the screen, whatever else is in the drawer (UNI-4253).
 */
export function useKeptClaim() {
  const [opened] = React.useState(loadClaimProgress);
  const reference = React.useRef(opened?.reference);
  const keep = React.useCallback((change: Partial<ClaimFormState>): ClaimFormState => {
    const claim = updateClaimProgress(change, reference.current);
    reference.current = claim.reference;
    return claim;
  }, []);
  return { opened, keep };
}
