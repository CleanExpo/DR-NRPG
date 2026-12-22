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

const EXPIRY_DAYS = 7; // Claims older than 7 days are auto-deleted

// ============================================================================
// Storage Operations
// ============================================================================

/** Used only when the browser refuses storage. It lasts while the page is open, so the three steps still work. */
const inThisPage = new Map<string, string>();

function keep(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
    inThisPage.delete(key);
  } catch {
    inThisPage.set(key, value);
  }
}

function kept(key: string): string | null {
  const here = inThisPage.get(key);
  if (here !== undefined) return here;
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

const LAST_ACCOUNT_KEY = 'nrpg-last-account';

/** The account this page was told is signed in, null for a visitor, and undefined until it has been told. */
let signedIn: string | null | undefined;

/** Work whose owner was guessed, because this page had not been told yet. */
const guessed = new Set<string>();

/** Until the page is told, the likeliest person is the last one known in this tab. */
function ownerFor(key: string, from = key): string | null {
  const owner = ownerOf(from);
  if (guessed.has(from)) guessed.add(key);
  if (owner) return owner;
  if (signedIn !== undefined) return signedIn;
  guessed.add(key);
  return kept(LAST_ACCOUNT_KEY);
}

/** Every piece of work says whose it is, so nobody's work is judged by who used this tab before (UNI-4253). */
function ownerOf(key: string): string | null {
  try {
    const owner: unknown = JSON.parse(kept(key) ?? 'null')?.owner;
    return typeof owner === 'string' ? owner : null;
  } catch {
    return null;
  }
}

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
      owner: ownerFor(STORAGE_KEY),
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

const RECEIPT_KEY = 'nrpg-claim-receipt';

/** What this browser tab was told when its claim was saved. The next page shows this and nothing it was not told. */
export interface ClaimReceipt {
  reference: string;
  emailSent: boolean;
  searchStarted: boolean;
}

export function saveClaimReceipt(receipt: ClaimReceipt): void {
  keep(RECEIPT_KEY, JSON.stringify({ ...receipt, owner: ownerFor(RECEIPT_KEY, STORAGE_KEY) }));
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
  guessed.delete(key);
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
  [...WORK, LAST_ACCOUNT_KEY].forEach(forget);
}

/**
 * Called whenever this page learns who is signed in, or that nobody is. Work begun as a visitor becomes theirs. Work that
 * another account owns goes, and this says so.
 */
export function keepClaimFor(account: string | null): boolean {
  signedIn = account;
  if (account) keep(LAST_ACCOUNT_KEY, account);
  else forget(LAST_ACCOUNT_KEY);
  let removed = false;
  for (const key of WORK) {
    const owner = guessed.has(key) ? null : ownerOf(key);
    const work = kept(key);
    if (account && owner && owner !== account) {
      forget(key);
      removed = true;
    } else if (!owner && work) {
      try {
        keep(key, JSON.stringify({ ...JSON.parse(work), owner: account }));
      } catch {
        // Not something this app wrote. Reading it already gives nothing.
      }
    }
  }
  guessed.clear();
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
