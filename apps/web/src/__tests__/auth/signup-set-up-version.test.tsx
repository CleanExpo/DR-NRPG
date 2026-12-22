/** UNI-4253: the blank set-up questions of a sign-up are never saved over answers that were given somewhere else since. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SignupForm } from '@/app/signup/signup-form';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), usePathname: () => '/signup' }));
// The first answer was lost, and the second press signed in to the account that is there.
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ register: async (_e: string, _p: string, _n: string, userType: string) => ({ id: 'u1', userType, mayBeOlder: true }) }),
}));
jest.mock('@/components/onboarding/preference-selector', () => () => null);
const mockForm = ({ onComplete }: { onComplete: (answers: object) => Promise<void> }) => (
  <button onClick={() => void onComplete({ locations: ['Brisbane'] }).catch(() => undefined)}>finish the questions</button>
);
jest.mock('@/components/onboarding/contractor-onboarding', () => (props: never) => mockForm(props));
jest.mock('@/components/client-onboarding', () => (props: never) => mockForm(props));

it.each([
  ['CONTRACTOR', '/api/contractor/preferences'],
  ['CLIENT', '/api/user/preferences'],
] as const)('a %s who signs up says that there were no answers when the questions opened', async (kind, url) => {
  const sent: { url: string; headers: Record<string, string> }[] = [];
  global.fetch = jest.fn(async (to: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return { ok: true, status: 200, json: async () => null };
    sent.push({ url: to, headers: init.headers as Record<string, string> });
    return { ok: false, status: 409, headers: new Headers(), text: async () => '{"success":false,"error":"changed"}' };
  }) as never;
  render(<SignupForm initialUserType={kind} />);
  fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Pat Example' } });
  fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'pat@example.test' } });
  const password = ['restore', '123'].join('');
  fireEvent.change(document.getElementById('password')!, { target: { value: password } });
  fireEvent.change(document.getElementById('confirmPassword')!, { target: { value: password } });
  fireEvent.click(document.getElementById('terms')!);
  await act(async () => {
    fireEvent.submit(document.querySelector('form')!);
  });
  fireEvent.click(await screen.findByText('finish the questions', undefined, { timeout: 3000 }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({ url, headers: { 'x-for-account': 'u1', 'x-opened-version': 'none' } });
});
