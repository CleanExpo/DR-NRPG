/**
 * Claim Wizard Storage Utility
 *
 * Keeps the answers of the claim being written in this browser tab
 * - sessionStorage: a refresh keeps every answer, and two tabs are two claims, so one property's address can never
 *   be sent with another property's damage (UNI-4253)
 * - One drawer for each person: the name of the person is part of the storage key. Who is signed in only decides which drawer
 *   is open. It never decides what is deleted, so an answer about who is here that is late or wrong costs nobody their work, and
 *   work that the browser would not clear is still never read by anybody else
 * - Answers from an older version of the form, and answers older than 7 days, are dropped
 */

import type { ClaimFormState } from './types';
import { STORAGE_KEY, STORAGE_VERSION } from './types';
import { newReference } from '@/lib/forms/send-form';

interface KeptClaim {
  version: string;
  data: ClaimFormState;
  expiresAt: string;
}

const EXPIRY_DAYS = 7;

// ============================================================================
// Drawers
// ============================================================================

type Drawer = string;
const VISITOR: Drawer = 'visitor';
const ACCOUNT = 'account:';
const drawerOf = (account: string | null): Drawer => (account ? ACCOUNT + account : VISITOR);

const CLAIMS = `${STORAGE_KEY}:`;
const RECEIPT = 'nrpg-claim-receipt:';

/** What this page knows of one storage key. */
interface Copy {
  value: string | null;
  /** The browser took it. If not, the page tries again at the next read. */
  stored: boolean;
  /** The browser has not let this page see what was there, so nothing may be written over it yet. */
  unseen?: boolean;
  /** This key is only cleared once that one is stored, so a claim that moves is always in the store somewhere. */
  after?: string;
}
const copies = new Map<string, Copy>();

function store(key: string, copy: Copy): void {
  if (copy.stored || copy.unseen || (copy.after && !copies.get(copy.after)?.stored)) return;
  try {
    if (copy.value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, copy.value);
    copy.stored = true;
  } catch {
    return; // This browser refuses storage, always or for a moment. The open page still has it.
  }
  copies.forEach((waits, other) => waits.after === key && store(other, waits));
}

/** What is kept under this key. A browser that refuses to say has not said that there is nothing: the page's own copy stands. */
function take(key: string): string | null {
  copies.forEach((copy, other) => store(other, copy));
  const mine = copies.get(key);
  if (mine && !mine.stored && !mine.unseen) return mine.value;
  try {
    let value = sessionStorage.getItem(key);
    if (mine?.unseen && mine.value !== null) {
      // Both are kept: what was typed here, and under it the claim that this page could not see.
      value = key.startsWith(CLAIMS) ? JSON.stringify(together(claimsIn(mine.value), claimsIn(value))) : mine.value;
      put(key, value, false);
    } else {
      copies.set(key, { value, stored: true });
    }
    return value;
  } catch {
    if (!mine) copies.set(key, { value: null, stored: false, unseen: true });
    return mine?.value ?? null;
  }
}

function put(key: string, value: string | null, unseen = copies.get(key)?.unseen, after?: string): void {
  const copy: Copy = { value, stored: false, unseen, after };
  copies.set(key, copy);
  store(key, copy);
}

/** The claims in one drawer, the one being written first. There is more than one only when two were begun apart. */
function claimsIn(value: string | null): KeptClaim[] {
  try {
    const list: unknown = JSON.parse(value ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.filter(
      (claim) => claim?.data && claim.version === STORAGE_VERSION && new Date(claim.expiresAt).getTime() > Date.now(),
    );
  } catch {
    return [];
  }
}

const together = (first: KeptClaim[], under: KeptClaim[]): KeptClaim[] => [
  ...first,
  ...under.filter((claim) => !first.some((other) => other.data.reference === claim.data.reference)),
];

const claims = (drawer: Drawer): KeptClaim[] => claimsIn(take(CLAIMS + drawer));

const keepClaims = (drawer: Drawer, list: KeptClaim[]): void =>
  put(CLAIMS + drawer, list.length > 0 ? JSON.stringify(list) : null);

/** Every drawer of this kind in the tab, whether the browser or only the open page has it. */
function drawersWith(kind: string): Drawer[] {
  const keys = new Set(copies.keys());
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) keys.add(sessionStorage.key(i) ?? '');
  } catch {
    // This browser refuses storage. The page's own copies are all there is.
  }
  return [...keys].filter((key) => key.startsWith(kind)).map((key) => key.slice(kind.length));
}

// ============================================================================
// Whose drawer is open (lib/claim-wizard/who-is-here.ts decides)
// ============================================================================

/** Undefined until it is known who is here. Then no claim page is open, and nothing is read or kept. */
let here: Drawer | undefined;
let cannotSay = false;

/** The claim pages start afresh when these change: the form for another claim, the confirmation for another person. */
let claimOpening = 0;
let personOpening = 0;
/** They are drawn again, with what is typed in them, when this changes. */
let turn = 0;

/** The claim pages are on the screen, and whether a visitor has them. Whoever signs in there is that visitor. */
let pagesOpen = false;
let visitorOnScreen = false;

/** Called when the claim pages come on the screen. Returns the way to say that they have gone. */
export function claimPagesOpened(): () => void {
  pagesOpen = true; // Whose they are is known when a drawer is opened on them.
  return () => {
    pagesOpen = false;
    visitorOnScreen = false;
  };
}

const waiting = new Set<() => void>();
const tell = () => waiting.forEach((heard) => heard());

/** Calls back when it changes who is here. Returns the way to stop. */
export function whenTold(heard: () => void): () => void {
  waiting.add(heard);
  return () => {
    waiting.delete(heard);
  };
}

/** For the claim pages: a new word whenever they have to start afresh. */
export const claimPagesState = (): string =>
  here === undefined ? (cannotSay ? 'not known' : 'asking') : `open:${claimOpening}:${personOpening}:${turn}`;

export const isOpenFor = (account: string | null): boolean => here === drawerOf(account);

export function closeDrawers(unable = false): void {
  here = undefined;
  cannotSay = unable;
  tell();
}

export function openDrawer(account: string | null): void {
  const drawer = drawerOf(account);
  if (here === drawer) return;
  claimOpening += 1;
  // A visitor who signs in goes on reading their confirmation.
  if (!(here === VISITOR && account)) personOpening += 1;
  here = drawer;
  visitorOnScreen = pagesOpen && !account;
  cannotSay = false;
  tell();
}

/** What a visitor left in this tab, to tell whether there is anything, and whether it is still the same. */
export const visitorsWork = (): string =>
  [CLAIMS, RECEIPT].map((kind) => take(kind + VISITOR) ?? '').join('');

/**
 * The claim that a visitor was writing goes with them when they sign in, on top of any that the account had: this is the only move there is between drawers. A visitor's receipt goes to nobody, because it was given to
 * whoever sent that claim, and that may be somebody else. Only a visitor who signs in with the claim pages on the screen is known to be
 * the same person: they go on with the open form, and get the receipt of what they are sending.
 */
export function giveVisitorsWorkTo(account: string): void {
  const drawer = drawerOf(account);
  const begun = claims(VISITOR);
  const receipt = visitorOnScreen ? receiptIn(VISITOR) : null;
  if (receipt && !receipt.seen) keepReceipt(drawer, receipt);
  put(RECEIPT + VISITOR, null, false);
  if (begun.length > 0) {
    keepClaims(drawer, together(begun, claims(drawer)));
    // A claim there that this page could not see stays where it is.
    put(CLAIMS + VISITOR, null, copies.get(CLAIMS + VISITOR)?.unseen, CLAIMS + drawer);
    if (visitorOnScreen) begun.forEach((claim) => theirOwn.add(claim.data.reference));
  }
}

/** Opens the drawer of an account that is known to have signed in. A visitor who was writing keeps the open form. */
export function openDrawerAtSignIn(account: string): void {
  const writing = here === VISITOR && visitorOnScreen && claims(VISITOR).length > 0;
  giveVisitorsWorkTo(account);
  if (!writing) return openDrawer(account);
  here = drawerOf(account);
  visitorOnScreen = false;
  turn += 1;
  tell();
}

/** Claims that went with the person who was writing them. */
const theirOwn = new Set<string | undefined>();

/** Signing out leaves nothing of that account in this tab: not the answers, and not the receipt (UNI-4253). */
export const emptyDrawerOf = (account: string | null): void =>
  [CLAIMS, RECEIPT].forEach((kind) => put(kind + drawerOf(account), null, false));

/** A visitor is here, and this tab still keeps work of an account whose session ended without a sign-out in this tab. */
export function keepsWorkOfAnAccount(): boolean {
  if (here !== VISITOR) return false;
  const ofAccounts = (kind: string) => drawersWith(kind).filter((drawer) => drawer.startsWith(ACCOUNT));
  return (
    ofAccounts(CLAIMS).some((drawer) => claims(drawer).length > 0) ||
    ofAccounts(RECEIPT).some((drawer) => receiptIn(drawer)?.seen === false)
  );
}

// ============================================================================
// The claim being written
// ============================================================================

/**
 * Save one change on top of what is stored now. Every page of the wizard uses this (use-kept-claim.ts), so no page can put
 * its old copy of the other steps back, or change another claim than the one that it opened (UNI-4253).
 */
export function updateClaimProgress(
  change: Partial<ClaimFormState>,
  /** The reference of the claim that the page opened. Undefined begins a new claim. */
  opened: string | undefined,
): ClaimFormState {
  const now = new Date();
  const list = here === undefined ? [] : claims(here);
  const before = list.find((claim) => opened !== undefined && claim.data.reference === opened);
  const others = list.filter((claim) => claim !== before);
  const stored: ClaimFormState | undefined = before?.data;
  const next: ClaimFormState = {
    ...stored,
    ...change,
    currentStep: change.currentStep ?? stored?.currentStep ?? 1,
    startedAt: stored?.startedAt ?? now.toISOString(),
    completedSteps: [...new Set([...(stored?.completedSteps ?? []), ...(change.completedSteps ?? [])])],
    reference: change.reference ?? stored?.reference ?? newReference(),
    lastUpdatedAt: now.toISOString(),
  };
  if (here !== undefined) {
    const expiresAt = new Date(now.getTime() + EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
    keepClaims(here, [{ version: STORAGE_VERSION, data: next, expiresAt }, ...others]);
  }
  return next;
}

/**
 * Load claim form state
 */
export const loadClaimProgress = (): ClaimFormState | null =>
  here === undefined ? null : (claims(here)[0]?.data ?? null);

// ============================================================================
// The receipt
// ============================================================================

/** What this browser tab was told when its claim was saved. The next page shows this and nothing it was not told. */
export interface ClaimReceipt {
  reference: string;
  emailSent: boolean;
  searchStarted: boolean;
  /** True once the confirmation page has shown it. Until then the claim pages open there. */
  seen: boolean;
}

function receiptIn(drawer: Drawer): ClaimReceipt | null {
  try {
    return JSON.parse(take(RECEIPT + drawer) ?? 'null');
  } catch {
    return null;
  }
}

const keepReceipt = (drawer: Drawer, receipt: ClaimReceipt): void => put(RECEIPT + drawer, JSON.stringify(receipt));

export const loadClaimReceipt = (): ClaimReceipt | null => (here === undefined ? null : receiptIn(here));

/** The confirmation page has shown it. */
export function markReceiptSeen(reference: string): void {
  const receipt = loadClaimReceipt();
  if (here !== undefined && receipt?.reference === reference) keepReceipt(here, { ...receipt, seen: true });
}

/** The drawer that a claim is sent from. Its reply settles that drawer, whoever is here by then. */
export const drawerHere = (): Drawer | undefined => here;

/**
 * The server has saved a claim. It leaves the drawer that holds it, and its receipt goes into the same drawer.
 * 'changed': the claim that was sent is no longer kept, for example because its writer has changed it since. Then it stays.
 * 'theirs': the person who is here now sent it, and may be shown the receipt. 'not theirs': somebody else is here.
 */
export function settleClaim(
  wasSent: (claim: ClaimFormState) => boolean,
  receipt: Omit<ClaimReceipt, 'seen'>,
  sentFrom: Drawer | undefined,
  /** The page that sent it is still open, and moves on by itself. Any other claim page that is open starts afresh. */
  pageIsOpen: boolean,
): 'theirs' | 'not theirs' | 'changed' {
  for (const drawer of drawersWith(CLAIMS)) {
    const list = claims(drawer);
    const sent = list.find((claim) => wasSent(claim.data));
    if (!sent) continue;
    keepClaims(drawer, list.filter((claim) => claim !== sent));
    // Somebody who signed in after a visitor left this page may be another person. They are told nothing.
    const theirs = drawer === sentFrom || theirOwn.has(sent.data.reference);
    if (theirs) keepReceipt(drawer, { ...receipt, seen: false });
    if (drawer === here && !pageIsOpen) {
      claimOpening += 1;
      tell();
    }
    return theirs && drawer === here ? 'theirs' : 'not theirs';
  }
  return 'changed';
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
