/** UNI-4253: a claim page shows and sends only the work of the person in front of it, as it is now. */
import * as React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClaimLayout from '@/app/claim/layout';
import ClaimStep3Page from '@/app/claim/step-3/page';
import ClaimSuccessPage from '@/app/claim/success/page';
import * as storage from '@/lib/claim-wizard/storage';

let mockClaimId = 'C0123456789ABCDE';
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/claim/step-3',
  useSearchParams: () => new URLSearchParams(`claimId=${mockClaimId}`),
}));
const mockAuth: { user: { id: string } | null; loading: boolean } = { user: null, loading: true };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('next-auth/react', () => ({ signOut: jest.fn() }));
const mockRefresh = jest.fn();
jest.mock('@/lib/refresh-session', () => ({ refreshSession: () => mockRefresh() }));
jest.mock('@/lib/analytics', () => ({ GA4_EVENTS: {}, trackEventAndWait: async () => undefined }));
jest.mock('@/src/design-system/components/Layout/PageTransition', () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('@/components/upload/PhotoUpload', () => ({ PhotoUpload: () => null }));
let captcha: ((token: string) => void) | undefined;
jest.mock('@/components/captcha/HCaptcha', () => ({
  HCaptcha: (props: { onVerify?: (token: string) => void }) => {
    captcha = props.onVerify;
    return null;
  },
}));

const REFERENCE = 'C0123456789ABCDE';
const step1 = { disasterType: 'storm-water', incidentDate: '2026-12-20T09:30', isEmergency: 'no', isOngoing: 'no' };
const step2 = { propertyAddress: '42 Test Property', email: 'a@example.test' };
const draft = (more: object = {}) =>
  storage.updateClaimProgress({ reference: REFERENCE, completedSteps: [1, 2], step1, step2, ...more } as never);

beforeAll(() => {
  // jsdom has neither of these.
  Element.prototype.scrollIntoView = jest.fn();
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});
beforeEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
  window.history.replaceState({}, '', '/claim/step-3');
  sessionStorage.clear();
  storage.forgetClaim();
});

// First on purpose: this file's copy of the storage code has not been told anything yet.
it('the claim pages wait until it is known who is here', () => {
  render(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.queryByText('the form')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Opening your claim');
  act(() => void storage.keepClaimFor(null));
  expect(screen.getByText('the form')).toBeInTheDocument();
});

describe('a page load that finds no account in the session', () => {
  type Fresh = { Layout: typeof ClaimLayout; kept: typeof storage };
  /** The next page load in the same tab: the same storage, and code that has not been told anything. */
  const load = (answer: () => Promise<unknown>) => {
    storage.keepClaimFor('a');
    draft();
    global.fetch = jest.fn(answer) as never;
    mockAuth.loading = false;
    let fresh!: Fresh;
    jest.isolateModules(() => {
      // One copy of React, so that the page and the test share it.
      jest.doMock('react', () => React);
      fresh = {
        Layout: jest.requireActual('@/app/claim/layout').default,
        kept: jest.requireActual('@/lib/claim-wizard/storage'),
      };
    });
    render(<fresh.Layout><p>the form</p></fresh.Layout>);
    return fresh.kept;
  };
  beforeEach(() => mockRefresh.mockClear());
  afterEach(() => {
    mockAuth.loading = true;
  });

  it.each<[string, () => Promise<unknown>]>([
    ['a fault', async () => ({ ok: false, status: 503, json: async () => ({ message: 'x' }) })],
    ['an account', async () => ({ ok: true, json: async () => ({ user: { id: 'b' } }) })],
    ['an odd reply', async () => ({ ok: true, json: async () => ({ error: 'unavailable' }) })],
    ['a cut connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('and then gets %s opens no form, says so, and another try reads the session again and opens it', async (_name, answer) => {
    const kept = load(answer);
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not check who is using this page/i);
    expect(screen.getByRole('link', { name: /contact/i })).toHaveAttribute('href', '/contact');
    expect(screen.queryByText('the form')).toBeNull();
    expect(kept.toldWhoIsHere()).toBe(false);
    expect(JSON.stringify({ ...sessionStorage })).toContain('42 Test Property');
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({}) })) as never;
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('the form')).toBeInTheDocument();
  });

  it('and is told that nobody is signed in opens as a visitor', async () => {
    const kept = load(async () => ({ ok: true, json: async () => ({}) }));
    expect(await screen.findByText('the form')).toBeInTheDocument();
    expect(kept.toldWhoIsHere()).toBe(true);
  });
});

it('a form left open by an account takes no answers until the server says that its session has ended', async () => {
  let reply: (session: object) => void = () => {};
  global.fetch = jest.fn(() => new Promise((resolve) => (reply = (session) => resolve({ ok: true, json: async () => session })))) as never;
  storage.keepClaimFor('a');
  Object.assign(mockAuth, { user: { id: 'a' }, loading: false });
  const page = render(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.getByText('the form')).toBeInTheDocument();
  Object.assign(mockAuth, { user: null }); // Signed out in another tab.
  page.rerender(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.queryByText('the form')).toBeNull();
  await act(async () => reply({}));
  expect(screen.getByText('the form')).toBeInTheDocument();
  draft();
  expect(storage.claimOwner()).toBeNull(); // A visitor's, so whoever signs in keeps it.
  expect(storage.keepClaimFor('b')).toBe(false);
  expect(storage.loadClaimProgress()?.reference).toBe(REFERENCE);
  Object.assign(mockAuth, { user: null, loading: true });
});

it('a receipt keeps its owner when it is shown after the session ended, and goes when another account signs in', async () => {
  storage.keepClaimFor('a');
  storage.saveClaimReceipt({ reference: REFERENCE, emailSent: true, searchStarted: true });
  storage.keepClaimFor(null);
  mockClaimId = REFERENCE;
  render(<ClaimSuccessPage />);
  expect(await screen.findByText(REFERENCE)).toBeInTheDocument();
  expect(storage.loadClaimReceipt()).toMatchObject({ owner: 'a', seen: true });
  act(() => void storage.keepClaimFor('b'));
  expect(screen.queryByText(REFERENCE)).toBeNull();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(REFERENCE);
});

it('shows nothing kept from before until the page knows who is here, then only what is theirs', () => {
  storage.keepClaimFor('a');
  draft();
  storage.saveClaimReceipt({ reference: REFERENCE, emailSent: true, searchStarted: true });
  jest.isolateModules(() => {
    // The next page load in the same tab: the same storage, and code that has not been told anything.
    const fresh = jest.requireActual('@/lib/claim-wizard/storage') as typeof storage;
    expect(fresh.loadClaimReceipt()).toBeNull();
    expect(fresh.loadClaimProgress()).toBeNull();
    expect(fresh.toldWhoIsHere()).toBe(false);
    const heard = jest.fn();
    fresh.whenTold(heard);
    fresh.keepClaimFor('b');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(fresh.toldWhoIsHere()).toBe(true);
    expect(fresh.loadClaimReceipt()).toBeNull();
    expect(fresh.loadClaimProgress()).toBeNull();
  });
});

it('gives the kept claim back to the person it belongs to', () => {
  storage.keepClaimFor('a');
  draft();
  jest.isolateModules(() => {
    const fresh = jest.requireActual('@/lib/claim-wizard/storage') as typeof storage;
    expect(fresh.loadClaimProgress()).toBeNull();
    fresh.keepClaimFor('a');
    expect(fresh.loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
  });
});

it('a visitor\'s receipt never goes to the person who signs in next, and their unsent claim does', () => {
  storage.keepClaimFor(null);
  draft();
  storage.saveClaimReceipt({ reference: REFERENCE, emailSent: true, searchStarted: true });
  expect(storage.keepClaimFor('b')).toBe(false);
  expect(storage.loadClaimReceipt()).toBeNull();
  expect(storage.loadClaimProgress()?.reference).toBe(REFERENCE);
});

it('a visitor\'s confirmation left open goes when a second account signs in', async () => {
  storage.keepClaimFor(null);
  storage.saveClaimReceipt({ reference: REFERENCE, emailSent: true, searchStarted: true });
  render(<ClaimSuccessPage />);
  expect(await screen.findByText(REFERENCE)).toBeInTheDocument();
  act(() => void storage.keepClaimFor('a')); // This may be the visitor, still reading it.
  expect(screen.getByText(REFERENCE)).toBeInTheDocument();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(REFERENCE);
  act(() => void storage.keepClaimFor(null));
  act(() => void storage.keepClaimFor('b'));
  expect(screen.queryByText(REFERENCE)).toBeNull();
  expect(screen.getByText('We cannot show a claim here')).toBeInTheDocument();
});

it('a claim begun after a visitor\'s receipt has gone never sends its writer back to the start at sign-in', () => {
  storage.keepClaimFor(null);
  storage.saveClaimReceipt({ reference: REFERENCE, emailSent: true, searchStarted: true });
  storage.keepClaimFor('a');
  storage.keepClaimFor(null);
  draft();
  expect(storage.keepClaimFor('b')).toBe(false);
  expect(storage.loadClaimProgress()?.reference).toBe(REFERENCE);
});

it('the receipt comes before the form, and an older confirmation does not use it up', async () => {
  storage.keepClaimFor(null);
  storage.saveClaimReceipt({ reference: REFERENCE, emailSent: false, searchStarted: true });
  mockClaimId = 'CAAAAAAAAAAAAAAA';
  const older = render(<ClaimSuccessPage />);
  expect(await screen.findByText('We cannot show a claim here')).toBeInTheDocument();
  older.unmount();
  mockClaimId = REFERENCE;
  render(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.queryByText('the form')).toBeNull();
  expect(mockReplace).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`);
});

describe('step 3', () => {
  let answer: (reply: object) => void;
  const send = async () => {
    global.fetch = jest.fn(() => new Promise((resolve) => (answer = resolve as never))) as never;
    const page = render(<ClaimStep3Page />);
    fireEvent.change(page.container.querySelector('textarea[name="damageDescription"]')!, {
      target: { value: 'Water through the ceiling in two rooms after the storm.' },
    });
    fireEvent.click(page.container.querySelector('input[name="hasInsurance"][value="no"]')!);
    act(() => captcha?.('token'));
    const button = screen.getByRole('button', { name: /submit claim/i });
    await waitFor(() => expect(button).not.toBeDisabled());
    await act(async () => {
      fireEvent.click(button);
    });
    return page;
  };
  const saved = {
    ok: true, status: 201, headers: new Headers(),
    text: async () => JSON.stringify({ success: true, claimId: REFERENCE, emailSent: true, searchStarted: true }),
  };

  beforeEach(() => storage.keepClaimFor(null));

  it('a late answer leaves alone what was changed after the person went back', async () => {
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    draft({ step2: { ...step2, propertyAddress: '7 New Address' } });
    await act(async () => {
      answer(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(storage.loadClaimProgress()?.step2?.propertyAddress).toBe('7 New Address');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing was touched', () => {}],
    ['only the Back button was pressed', () => fireEvent.click(screen.getByRole('button', { name: /back/i }))],
  ])('a late answer clears the claim that was sent when %s, so the next person never sees it', async (_name, leave) => {
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    leave();
    page.unmount();
    mockPush.mockClear();
    await act(async () => answer(saved));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`));
    expect(storage.loadClaimProgress()).toBeNull();
    expect(storage.loadClaimReceipt()?.reference).toBe(REFERENCE);
  });

  it('a late answer never moves a person who went to another page, and the claim pages show the receipt next time', async () => {
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    window.history.replaceState({}, '', '/contact');
    await act(async () => {
      answer(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(mockPush).not.toHaveBeenCalled();
    expect(storage.loadClaimProgress()).toBeNull();

    // Back in the claim pages, the receipt comes first, once.
    const claim = render(<ClaimLayout><p>the form</p></ClaimLayout>);
    expect(mockReplace).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`);
    claim.unmount();
    mockReplace.mockClear();
    render(<ClaimSuccessPage />);
    expect(await screen.findByText('We have your claim')).toBeInTheDocument();
    render(<ClaimLayout><p>the form</p></ClaimLayout>);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('a late answer to a visitor shows nothing to the person who signed in since, and leaves nothing', async () => {
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    storage.keepClaimFor('b');
    await act(async () => {
      answer(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(mockPush).not.toHaveBeenCalled();
    expect(storage.loadClaimReceipt()).toBeNull();
    expect(storage.loadClaimProgress()).toBeNull();
  });

  it('a visitor who signs in while the page is open still gets the receipt', async () => {
    draft();
    await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    storage.keepClaimFor('a');
    await act(async () => answer(saved));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`));
    expect(storage.loadClaimReceipt()?.reference).toBe(REFERENCE);
  });

  /** The account goes from the session: the claim pages close the form and ask the server. Gives the way to answer. */
  const askTheServer = () => {
    let session: (value: object) => void = () => {};
    global.fetch = jest.fn(() => new Promise((resolve) => (session = resolve as never))) as never;
    Object.assign(mockAuth, { user: null, loading: false });
    const layout = render(<ClaimLayout><p>the form</p></ClaimLayout>);
    expect(storage.toldWhoIsHere()).toBe(false);
    const say = (value: object) =>
      act(async () => {
        session({ ok: true, json: async () => value });
        await new Promise((done) => setTimeout(done, 20));
      });
    return { layout, say };
  };
  afterEach(() => void Object.assign(mockAuth, { user: null, loading: true }));

  it.each([
    ['on the claim pages', '/claim/step-3'],
    ['on another page', '/contact'],
  ])('an answer that comes while the page asks who is here waits, then clears the claim that was sent (%s)', async (_where, path) => {
    storage.keepClaimFor('a');
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const reply = answer;
    page.unmount();
    const { layout, say } = askTheServer();
    if (path === '/contact') layout.unmount();
    window.history.replaceState({}, '', path);
    await act(async () => {
      reply(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(JSON.stringify({ ...sessionStorage })).toContain('42 Test Property');
    await say({});
    expect(storage.toldWhoIsHere()).toBe(true);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('42 Test Property');
    expect(storage.loadClaimReceipt()?.reference).toBe(REFERENCE);
  });

  it('another try keeps a claim that is still being sent, and its answer clears it', async () => {
    storage.keepClaimFor('a');
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const reply = answer;
    page.unmount();
    const { say } = askTheServer();
    await say({ error: 'unavailable' });
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({}) })) as never;
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(storage.toldWhoIsHere()).toBe(true));
    await act(async () => {
      reply(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('42 Test Property');
  });

  it('only the newest answer about who is here counts', async () => {
    storage.keepClaimFor('a');
    draft();
    const first = askTheServer();
    first.layout.unmount();
    const second = askTheServer();
    await first.say({}); // True when it was asked. Somebody else has signed in since.
    expect(storage.toldWhoIsHere()).toBe(false);
    expect(screen.queryByText('the form')).toBeNull();
    await second.say({ user: { id: 'b' } });
    expect(storage.toldWhoIsHere()).toBe(false);
    expect(screen.getByRole('alert')).toHaveTextContent(/could not check who is using this page/i);
    act(() => void storage.keepClaimFor('b')); // The app's own session says so.
    expect(storage.loadClaimProgress()).toBeNull();
  });

  it('a late answer shows no receipt to the next account', async () => {
    storage.keepClaimFor('a');
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    storage.keepClaimFor('b');
    await act(async () => {
      answer(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(storage.loadClaimReceipt()).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('an answer to the page that is still open clears the claim and moves on', async () => {
    draft();
    await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    await act(async () => answer(saved));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`));
    expect(storage.loadClaimProgress()).toBeNull();
    render(<ClaimSuccessPage />);
    expect(await screen.findByText('We have your claim')).toBeInTheDocument();
  });

  it('a date that was cleared later is asked for, and nothing is sent or locked', async () => {
    draft({ step1: { ...step1, incidentDate: '' } });
    await send();
    expect(await screen.findByText(/when this happened/i)).toBeInTheDocument();
    // An earlier send may have arrived, so the page does not say that nothing was sent.
    expect(screen.queryByText(/nothing has been sent/i)).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    act(() => captcha?.('token'));
    await waitFor(() => expect(screen.getByRole('button', { name: /submit claim/i })).not.toBeDisabled());
  });
});
