/** UNI-4253: work left in a tab belongs to the person who typed it, never to the next one. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signOut } from 'next-auth/react';
import { leaveAccount } from '@/lib/forms/leave-account';
import { SignOutButton } from '@/components/auth/sign-out-button';
import {
  forgetClaim,
  keepClaimFor,
  loadClaimProgress,
  loadClaimReceipt,
  saveClaimReceipt,
  updateClaimProgress,
} from '@/lib/claim-wizard/storage';

const mockPush = jest.fn();
const mockRouter = { push: mockPush };
let mockUser: { id: string } | null = { id: 'a' };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));
jest.mock('next-auth/react', () => ({ signOut: jest.fn(async () => undefined) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/components/onboarding/contractor-onboarding', () => ({
  __esModule: true,
  default: function SetUpForm({ saved, onComplete }: any) {
    const { useState } = jest.requireActual('react');
    const [area] = useState(saved?.locations?.[0] ?? 'blank');
    return (
      <button onClick={() => onComplete({ locations: [area] }, saved).catch(() => undefined)}>finish with {area}</button>
    );
  },
}));

import ContractorPreferencesPage from '@/app/dashboard/contractor/preferences/page';

const contractorRecord = (userId: string, locations: string[]) => ({
  userId, locations, serviceCategories: [], expertise: [], experience: null, background: null, hourlyRate: null,
  availability: null, maxDistance: null, isOnboardingComplete: false, selectedTheme: null, brandingColor: null,
  updatedAt: `2026-12-01T00:00:00.000Z`,
});
const sent: { body: any; headers: any }[] = [];
let answers: Record<string, unknown>;
beforeEach(() => {
  sent.length = 0;
  mockPush.mockClear();
  mockUser = { id: 'a' };
  sessionStorage.clear();
  forgetClaim();
  keepClaimFor(null);
  jest.spyOn(console, 'error').mockImplementation(() => {});
  answers = { a: contractorRecord('a', ['Area for A']), b: contractorRecord('b', ['Area for B']) };
  global.fetch = jest.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      sent.push({ body: JSON.parse(init.body as string), headers: init.headers });
      return { ok: false, status: 409, headers: new Headers(), text: async () => '{"success":false}' };
    }
    return { ok: true, status: 200, json: async () => answers[mockUser!.id] };
  }) as never;
});
afterEach(() => jest.restoreAllMocks());

it('the contractor form starts again, with the second person\'s own answers, when the account changes', async () => {
  const page = render(<ContractorPreferencesPage />);
  await screen.findByText('finish with Area for A');
  mockUser = { id: 'b' };
  page.rerender(<ContractorPreferencesPage />);
  expect(screen.queryByText('finish with Area for A')).toBeNull();
  fireEvent.click(await screen.findByText('finish with Area for B'));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ body: { locations: ['Area for B'] }, headers: { 'x-for-account': 'b' } });
});

it('a page still open for the first person names that person, so the server can refuse', async () => {
  render(<ContractorPreferencesPage />);
  fireEvent.click(await screen.findByText('finish with Area for A'));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].headers).toMatchObject({ 'x-for-account': 'a', 'x-opened-version': '2026-12-01T00:00:00.000Z' });
  expect(mockPush).not.toHaveBeenCalled();
});

describe('a claim being written', () => {
  const type = () => {
    updateClaimProgress({ step2: { propertyAddress: '42 Test Property' } as never });
    saveClaimReceipt({ reference: 'C0123456789ABCDE', emailSent: true, searchStarted: true });
  };
  const pressSignOut = async (reply: object) => {
    global.fetch = jest.fn(async () => reply) as never;
    render(<SignOutButton />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });
  };

  it('is gone after signing out, with its receipt', async () => {
    type();
    await pressSignOut({ ok: true, json: async () => ({}) });
    expect([loadClaimProgress(), loadClaimReceipt()]).toEqual([null, null]);
  });

  it.each<[string, object, RegExp]>([
    ['the account is still open', { ok: true, json: async () => ({ user: { id: 'a' } }) }, /still signed in/],
    ['nobody can say', { ok: false, status: 503 }, /could not confirm that you are signed out/],
    ...[{ error: 'unavailable' }, { user: {} }, { user: null }, [1], null, 'ok'].map((body): [string, object, RegExp] => [
      `the reply is ${JSON.stringify(body)}`,
      { ok: true, json: async () => body },
      /could not confirm that you are signed out/,
    ]),
  ])('stays when %s, and the page says which', async (_name, reply, words) => {
    type();
    await pressSignOut(reply);
    expect(screen.getByRole('alert')).toHaveTextContent(words);
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
  });

  it('stays when the sign-out never reached the server, whichever button was used', async () => {
    type();
    (signOut as jest.Mock).mockRejectedValueOnce(new Error('network'));
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ user: { id: 'a' } }) })) as never;
    expect(await leaveAccount()).toBe('still in');
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
  });

  it('stays for the person who signs in part way, and goes when another account opens', () => {
    type();
    expect([keepClaimFor('a'), keepClaimFor('a')]).toEqual([false, false]);
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
    expect(keepClaimFor('b')).toBe(true);
    expect([loadClaimProgress(), loadClaimReceipt()]).toEqual([null, null]);
  });

  it('a visitor who starts a claim where somebody else was signed in keeps it when they sign in', () => {
    keepClaimFor('a'); // Signed in here, with no claim open.
    keepClaimFor(null); // Signed out in another tab.
    type();
    expect(keepClaimFor('b')).toBe(false);
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
    // The receipt was given to whoever sent that claim, which may be somebody else.
    expect(loadClaimReceipt()).toBeNull();
    expect(keepClaimFor('c')).toBe(true); // It is b's now.
    expect([loadClaimProgress(), loadClaimReceipt()]).toEqual([null, null]);
  });

  it('a claim an account began stays its own after the session ends, whoever adds to it', () => {
    keepClaimFor('a');
    type();
    keepClaimFor(null);
    updateClaimProgress({ currentStep: 3 });
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
    expect(keepClaimFor('b')).toBe(true);
    expect(loadClaimProgress()).toBeNull();
  });

  it('is never read by the next account, although the browser could not clear it at the time', () => {
    keepClaimFor('a');
    type();
    const refuse = () => {
      throw new DOMException('refused', 'SecurityError');
    };
    const spies = (['getItem', 'setItem', 'removeItem'] as const).map((name) =>
      jest.spyOn(Storage.prototype, name).mockImplementation(refuse),
    );
    keepClaimFor('b');
    spies.forEach((spy) => spy.mockRestore());
    expect(JSON.stringify({ ...sessionStorage })).toContain('42 Test Property'); // It is still there.
    expect([loadClaimProgress(), loadClaimReceipt()]).toEqual([null, null]);
    expect(keepClaimFor(null)).toBe(false); // b signs out elsewhere, and is still not a.
    expect([loadClaimProgress(), loadClaimReceipt()]).toEqual([null, null]);
    expect(updateClaimProgress({ currentStep: 1 }).step2).toBeUndefined();
  });

  describe('typed on a page that has not yet heard who is signed in', () => {
    type Storage = typeof import('@/lib/claim-wizard/storage');
    /** A page load: the tab keeps its storage and the code starts again. */
    const newPage = (): Storage => {
      let page!: Storage;
      jest.isolateModules(() => {
        page = jest.requireActual('@/lib/claim-wizard/storage');
      });
      return page;
    };
    const typeOn = (page: Storage) => page.updateClaimProgress({ step2: { propertyAddress: '42 Test Property' } as never });

    it('nothing is stored, so whoever comes next gets nothing', () => {
      newPage().keepClaimFor('a');
      const page = newPage();
      typeOn(page);
      expect(page.loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
      expect(newPage().loadClaimProgress()).toBeNull(); // They left before the answer came.
    });

    it.each([[null], ['a'], ['b']])('it is stored for whoever the answer names (%s), and a refresh keeps it', (account) => {
      newPage().keepClaimFor('a');
      const page = newPage();
      typeOn(page);
      expect(page.keepClaimFor(account)).toBe(false);
      const refreshed = newPage();
      expect(refreshed.keepClaimFor(account)).toBe(false);
      expect(refreshed.loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
      expect(newPage().keepClaimFor('c')).toBe(account !== null);
    });

  });
});

it('no screen signs out by itself: one function does, so none can clear work without proof', () => {
  const { execFileSync } = jest.requireActual('child_process');
  const callers = execFileSync('grep', ['-rlE', 'signOut[,( }]', 'app', 'components', 'contexts', 'lib'], { encoding: 'utf8' });
  expect(callers.trim().split('\n')).toEqual(['lib/forms/leave-account.ts']);
});
