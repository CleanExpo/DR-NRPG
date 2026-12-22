/** UNI-4253: work left in a tab belongs to the person who typed it, never to the next one. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signOut } from 'next-auth/react';
import { leaveAccount } from '@/lib/forms/leave-account';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { drawerHere, loadClaimProgress, loadClaimReceipt, settleClaim, updateClaimProgress } from '@/lib/claim-wizard/storage';
import { sessionSays } from '@/lib/claim-wizard/who-is-here';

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
  const REFERENCE = 'C0123456789ABCDE';
  const type = async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ user: { id: 'a' } }) })) as never;
    await sessionSays('a');
    updateClaimProgress({ reference: REFERENCE }, undefined);
    const receipt = { reference: REFERENCE, emailSent: true, searchStarted: true };
    settleClaim((claim) => claim.reference === REFERENCE, receipt, drawerHere(), true);
    updateClaimProgress({ step2: { propertyAddress: '42 Test Property' } as never }, undefined);
    expect(loadClaimReceipt()?.reference).toBe(REFERENCE);
  };
  const pressSignOut = async (reply: object) => {
    global.fetch = jest.fn(async () => reply) as never;
    render(<SignOutButton />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button'));
    });
  };

  it('is gone after signing out, with its receipt', async () => {
    await type();
    await pressSignOut({ ok: true, json: async () => ({}) });
    expect([loadClaimProgress(), loadClaimReceipt()]).toEqual([null, null]);
    expect(JSON.stringify({ ...sessionStorage })).toBe('{}');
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
    await type();
    await pressSignOut(reply);
    expect(screen.getByRole('alert')).toHaveTextContent(words);
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
  });

  it('stays when the sign-out never reached the server, whichever button was used', async () => {
    await type();
    (signOut as jest.Mock).mockRejectedValueOnce(new Error('network'));
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ user: { id: 'a' } }) })) as never;
    expect(await leaveAccount()).toBe('still in');
    expect(loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
  });
});

it('no screen signs out by itself: one function does, so none can clear work without proof', () => {
  const { execFileSync } = jest.requireActual('child_process');
  const callers = execFileSync('grep', ['-rlE', 'signOut[,( }]', 'app', 'components', 'contexts', 'lib'], { encoding: 'utf8' });
  expect(callers.trim().split('\n')).toEqual(['lib/forms/leave-account.ts']);
});
