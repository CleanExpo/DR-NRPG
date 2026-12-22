/** UNI-4253: a browser that refuses storage must not send the owner back to the first step. */
import {
  clearClaimProgress,
  keepClaimFor,
  loadClaimProgress,
  loadClaimReceipt,
  saveClaimReceipt,
  updateClaimProgress,
} from '@/lib/claim-wizard/storage';

afterEach(() => jest.restoreAllMocks());

it('keeps the steps and the receipt in the page when the browser refuses storage', () => {
  keepClaimFor(null); // Until the page is told who is here it does not try to store anything.
  const refused = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('refused', 'QuotaExceededError');
  });
  const { reference } = updateClaimProgress({ completedSteps: [1], currentStep: 2 });
  expect(refused).toHaveBeenCalledTimes(1);
  expect(loadClaimProgress()?.completedSteps).toEqual([1]);
  expect(updateClaimProgress({ completedSteps: [2] }).reference).toBe(reference);
  saveClaimReceipt({ reference: reference!, emailSent: false, searchStarted: true });
  expect(refused).toHaveBeenCalledTimes(3);
  expect(loadClaimReceipt()?.reference).toBe(reference);
  clearClaimProgress();
  expect(loadClaimProgress()).toBeNull();
});
