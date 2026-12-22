/** UNI-4253: a browser that refuses storage must not send the owner back to the first step. */
import {
  drawerHere,
  loadClaimProgress,
  loadClaimReceipt,
  openDrawer,
  openDrawerAtSignIn,
  settleClaim,
  updateClaimProgress,
} from '@/lib/claim-wizard/storage';

afterEach(() => jest.restoreAllMocks());

const refuse = (...names: ('getItem' | 'setItem' | 'removeItem')[]) =>
  names.map((name) =>
    jest.spyOn(Storage.prototype, name).mockImplementation(() => {
      throw new DOMException('refused', 'QuotaExceededError');
    }),
  );

it.each([
  ['only writing', ['setItem']],
  ['everything', ['getItem', 'setItem', 'removeItem']],
] as const)('keeps the steps and the receipt in the page when the browser refuses %s', (_what, names) => {
  openDrawer(names.length > 1 ? 'a' : null);
  const [refused] = refuse(...names);
  const { reference } = updateClaimProgress({ completedSteps: [1], currentStep: 2 }, undefined);
  expect(refused).toHaveBeenCalled();
  expect(loadClaimProgress()?.completedSteps).toEqual([1]);
  expect(updateClaimProgress({ completedSteps: [2] }, reference).reference).toBe(reference);
  const receipt = { reference: reference!, emailSent: false, searchStarted: true };
  expect(settleClaim((claim) => claim.reference === reference, receipt, drawerHere(), true)).toBe('theirs');
  expect(loadClaimReceipt()?.reference).toBe(reference);
  expect(loadClaimProgress()).toBeNull();
});

it('a claim that moved at sign-in while the browser refused everything moves in the store as soon as it can', () => {
  openDrawer(null);
  const { reference } = updateClaimProgress({ completedSteps: [1] }, undefined);
  const spies = refuse('getItem', 'setItem', 'removeItem');
  openDrawerAtSignIn('c');
  expect(loadClaimProgress()?.reference).toBe(reference);
  spies.forEach((spy) => spy.mockRestore());
  loadClaimProgress();
  const holding = Object.entries({ ...sessionStorage }).filter(([, value]) => value.includes(reference!));
  expect(holding.map(([key]) => key)).toEqual(['nrpg-claim-wizard-state:account:c']);
});
