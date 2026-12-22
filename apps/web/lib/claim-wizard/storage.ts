/**
 * Claim Wizard Storage Utility
 *
 * Keeps the answers of the claim being written in this browser tab
 * Features:
 * - sessionStorage: a refresh keeps every answer, and two tabs are two claims, so one property's address can never
 *   be sent with another property's damage (UNI-4253)
 * - Version management for schema migrations
 * - Auto-cleanup of expired/stale data
 * - Type-safe storage operations
 */

import type { ClaimFormState } from './types';
import { STORAGE_KEY, STORAGE_VERSION } from './types';
import { newReference } from '@/lib/forms/send-form';

interface StorageWrapper {
  version: string;
  data: ClaimFormState;
  expiresAt: string;
  owner: string | null;
}

const RECEIPT_KEY = 'nrpg-claim-receipt';

const EXPIRY_DAYS = 7; // Claims older than 7 days are auto-deleted

// ============================================================================
// Storage Operations
// ============================================================================

/** Work held by the open page only: until it knows who is signed in, or because the browser refuses storage. */
const inThisPage = new Map<string, string>();

/** The account this page was told is signed in, null for a visitor, and undefined until it has been told. */
let signedIn: string | null | undefined;

/** The last account this page was told of. After its session ends, its own work may still be read here, and nobody else's. */
let lastAccount: string | null = null;

const waiting = new Set<() => void>();

export const toldWhoIsHere = (): boolean => signedIn !== undefined;

let questions = 0;

/**
 * The account has gone from the session, and nobody has said yet who is here now. The claim pages wait until this page is told.
 * Returns whether the answer still counts: only the newest question does, and only until the page has been told.
 */
export function askWhoIsHere(): () => boolean {
  const question = (questions += 1);
  signedIn = undefined;
  waiting.forEach((heard) => heard());
  return () => question === questions && signedIn === undefined;
}

/** Waits until the page is told who is here. Work that is kept can only be compared, or cleared, after that. */
export const untilTold = (): Promise<void> =>
  new Promise((resolve) => {
    if (toldWhoIsHere()) return resolve();
    const stop = whenTold(() => {
      if (!toldWhoIsHere()) return;
      stop();
      resolve();
    });
  });

export const whoIsHere = (): string | null => signedIn ?? null;

/** Calls back when the page is told. Returns the way to stop. */
export function whenTold(heard: () => void): () => void {
  waiting.add(heard);
  return () => {
    waiting.delete(heard);
  };
}

/** Nothing is stored until the page knows whose it is, so no one's answers are ever left for the next person (UNI-4253). */
function keep(key: string, value: string): void {
  inThisPage.set(key, value);
  if (signedIn === undefined) return;
  try {
    sessionStorage.setItem(key, value);
    inThisPage.delete(key);
  } catch {
    // This browser refuses storage. The open page still has it.
  }
}

/** What is held under this key, whoever owns it. */
function held(key: string): string | null {
  const here = inThisPage.get(key);
  if (here !== undefined) return here;
  if (signedIn === undefined) return null; // It may be somebody else's.
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Every piece of work says whose it is, so nobody's work is judged by who used this tab before (UNI-4253). */
function ownerIn(work: string | null): string | null {
  try {
    const owner: unknown = JSON.parse(work ?? 'null')?.owner;
    return typeof owner === 'string' ? owner : null;
  } catch {
    return null;
  }
}

/** What the person here may see. The owner is checked on every read, because clearing the last person's work can fail. */
function kept(key: string): string | null {
  const work = held(key);
  const owner = ownerIn(work);
  if (owner) return lastAccount && owner !== lastAccount ? null : work;
  // A receipt with no owner was given to a visitor, who may not be the person now signed in.
  return signedIn && key === RECEIPT_KEY ? null : work;
}

const ownerOf = (key: string): string | null => ownerIn(kept(key));

/**
 * Save claim form state
 */
export function saveClaimProgress(state: ClaimFormState): void {
  if (typeof window === 'undefined') return;

  try {
    const wrapper: StorageWrapper = {
      version: STORAGE_VERSION,
      data: {
        ...state,
        lastUpdatedAt: new Date().toISOString(),
      },
      expiresAt: new Date(Date.now() + EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString(),
      owner: ownerOf(STORAGE_KEY) ?? signedIn ?? null,
    };

    keep(STORAGE_KEY, JSON.stringify(wrapper));
  } catch (error) {
    console.error('Failed to save claim progress:', error);
    // Fail silently - don't block form submission
  }
}

/**
 * Save one change on top of what is stored now. Every page of the wizard uses this, so no page can put
 * its old copy of the other steps back (UNI-4253).
 */
export function updateClaimProgress(change: Partial<ClaimFormState>): ClaimFormState {
  const now = new Date().toISOString();
  const stored = loadClaimProgress();
  const next: ClaimFormState = {
    currentStep: 1,
    startedAt: now,
    ...stored,
    ...change,
    completedSteps: [...new Set([...(stored?.completedSteps ?? []), ...(change.completedSteps ?? [])])],
    reference: change.reference ?? stored?.reference ?? newReference(),
    lastUpdatedAt: now,
  };
  saveClaimProgress(next);
  return next;
}

/** What this browser tab was told when its claim was saved. The next page shows this and nothing it was not told. */
export interface ClaimReceipt {
  reference: string;
  emailSent: boolean;
  searchStarted: boolean;
  /** Set once the confirmation page has shown it. Until then the claim pages open there. */
  seen?: boolean;
  /** The account it was given to, or null for a visitor. */
  owner?: string | null;
}

/** The account that the kept claim belongs to, or null for a visitor's. */
export const claimOwner = (): string | null => ownerOf(STORAGE_KEY);

export function saveClaimReceipt(receipt: ClaimReceipt): void {
  keep(RECEIPT_KEY, JSON.stringify({ ...receipt, owner: ownerOf(STORAGE_KEY) ?? signedIn ?? null }));
}

/** The confirmation page has shown it. Whose receipt it is never changes here. */
export function markReceiptSeen(reference: string): void {
  const receipt = loadClaimReceipt();
  if (receipt?.reference === reference && !receipt.seen) keep(RECEIPT_KEY, JSON.stringify({ ...receipt, seen: true }));
}

export function loadClaimReceipt(): ClaimReceipt | null {
  try {
    return JSON.parse(kept(RECEIPT_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/**
 * Load claim form state
 */
export function loadClaimProgress(): ClaimFormState | null {
  if (typeof window === 'undefined') return null;

  try {
    const stored = kept(STORAGE_KEY);
    if (!stored) return null;

    const wrapper: StorageWrapper = JSON.parse(stored);

    // Check expiry
    if (new Date(wrapper.expiresAt) < new Date()) {
      clearClaimProgress();
      return null;
    }

    // Check version compatibility
    if (wrapper.version !== STORAGE_VERSION) {
      console.warn('Claim wizard storage version mismatch, clearing old data');
      clearClaimProgress();
      return null;
    }

    return wrapper.data;
  } catch (error) {
    console.error('Failed to load claim progress:', error);
    return null;
  }
}

function forget(key: string): void {
  if (typeof window === 'undefined') return;
  inThisPage.delete(key);
  try {
    sessionStorage.removeItem(key);
  } catch {
    // This browser refuses storage, so nothing was kept there.
  }
}

/**
 * Clear claim form state
 */
export function clearClaimProgress(): void {
  forget(STORAGE_KEY);
}

const WORK = [STORAGE_KEY, RECEIPT_KEY];

/** Signing out leaves nothing of a claim in this tab for the next person: not the answers, and not the receipt (UNI-4253). */
export function forgetClaim(): void {
  WORK.forEach(forget);
}

/**
 * Called whenever this page learns who is signed in, or that nobody is. A claim begun as a visitor becomes theirs. A
 * visitor's receipt does not: it was given to whoever sent that claim, and that may be somebody else. Work that another account
 * owns goes, and this says so.
 */
export function keepClaimFor(account: string | null): boolean {
  signedIn = account;
  lastAccount = account ?? lastAccount;
  let removed = false;
  for (const key of WORK) {
    const work = held(key);
    const owner = ownerIn(work);
    if (account && owner && owner !== account) {
      forget(key);
      removed = true;
    } else if (account && !owner && key === RECEIPT_KEY) {
      forget(key);
    } else if (work) {
      try {
        keep(key, JSON.stringify({ ...JSON.parse(work), owner: owner ?? account }));
      } catch {
        // Not something this app wrote. Reading it already gives nothing.
      }
    }
  }
  waiting.forEach((heard) => heard());
  return removed;
}

/**
 * Check if there's saved progress
 */
export function hasSavedProgress(): boolean {
  const state = loadClaimProgress();
  return state !== null && (state.step1 || state.step2 || state.step3) !== undefined;
}

// ============================================================================
// GPS Location Detection
// ============================================================================

export interface LocationResult {
  success: boolean;
  latitude?: number;
  longitude?: number;
  error?: string;
}

/**
 * Get user's current GPS location for auto-filling address
 */
export async function getCurrentLocation(): Promise<LocationResult> {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    return {
      success: false,
      error: 'Geolocation is not supported by your browser',
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          success: true,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (error) => {
        let errorMessage = 'Unable to retrieve your location';

        switch (error.code) {
          case error.PERMISSION_DENIED:
            errorMessage = 'Location permission denied';
            break;
          case error.POSITION_UNAVAILABLE:
            errorMessage = 'Location information unavailable';
            break;
          case error.TIMEOUT:
            errorMessage = 'Location request timed out';
            break;
        }

        resolve({
          success: false,
          error: errorMessage,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
}

/**
 * Reverse geocode coordinates to address (requires Google Places API)
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number
): Promise<{ address?: string; suburb?: string; postcode?: string; error?: string }> {
  try {
    // This would use Google Places API or similar
    // For now, return structure for future implementation
    return {
      error: 'Reverse geocoding not yet implemented - please enter address manually',
    };
  } catch (error) {
    return {
      error: 'Failed to convert location to address',
    };
  }
}
