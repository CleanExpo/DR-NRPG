/** UNI-4253: answers in the contractor set-up form are only in the open page until they are saved, so nothing may take that page away. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import ContractorOnboarding from '@/components/onboarding/contractor-onboarding';
import ContractorDashboard from '@/app/dashboard/contractor/page';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter, usePathname: () => '/dashboard/contractor' }));
let mockUser: object;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: false }) }));
jest.mock('@/contexts/ThemeContext', () => ({
  ...jest.requireActual('@/contexts/ThemeContext'),
  useTheme: () => ({ setTheme: jest.fn() }),
}));
jest.mock('@/components/portal', () => ({ StatsCard: () => null, FeaturedStory: () => null, OpportunityTable: () => null }));
jest.mock('@/components/floating-chat-widget', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/contractor/eligibility-banner', () => ({ EligibilityBanner: () => null }));
jest.mock('@/components/realtime/RealtimeNotifications', () => ({ RealtimeNotifications: () => null }));

const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 10))));
const asked: string[] = [];

beforeEach(() => {
  asked.length = 0;
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
  Element.prototype.scrollIntoView = jest.fn();
  global.fetch = jest.fn(async (url: string) => {
    asked.push(url);
    const body = url.includes('preferences')
      ? null
      : { success: true, configured: true, paid: false, sessionPaid: false };
    return { ok: true, status: 200, json: async () => body };
  }) as never;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('no step of the set-up form offers a way to the checkout, because that leaves the page with nothing saved', async () => {
  render(<ContractorOnboarding onComplete={jest.fn()} onSkip={jest.fn()} />);
  for (let step = 1; step <= 5; step += 1) {
    await settle();
    expect(screen.getByText(`Step ${step} of 5`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /purchase/i })).toBeNull();
    if (step < 5) fireEvent.click(screen.getByRole('button', { name: /next/i }));
  }
  expect(screen.getByText(/certification.*Growth & Training/i)).toBeInTheDocument();
  expect(asked.filter((url) => url.includes('certification'))).toEqual([]);
});

it('the dashboard keeps the open form, and still asks for new jobs, when the session is read again for the same person', async () => {
  const user = { id: 'c1', userType: 'CONTRACTOR', email: 'c1@example.test', name: 'C' };
  mockUser = user;
  const page = render(<ContractorDashboard />);
  await settle();
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();
  const jobs = () => asked.filter((url) => url.includes('available-requests')).length;
  expect(jobs()).toBe(1);
  mockUser = { ...user }; // What AuthContext gives when the tab comes back into view.
  page.rerender(<ContractorDashboard />);
  await settle();
  expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();
  expect(jobs()).toBe(2);
});
