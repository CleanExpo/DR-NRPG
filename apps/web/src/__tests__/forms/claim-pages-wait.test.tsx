/** UNI-4253: a claim page shows and sends only the work of the person in front of it, as it is now. */
import * as React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClaimLayout from '@/app/claim/layout';
import ClaimStep3Page from '@/app/claim/step-3/page';
import ClaimSuccessPage from '@/app/claim/success/page';
import * as storage from '@/lib/claim-wizard/storage';

let mockClaimId = 'C0123456789ABCDE';
let mockPath = '/claim/step-3';
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, replace: mockReplace };
jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => mockPath,
  useSearchParams: () => new URLSearchParams(`claimId=${mockClaimId}`),
}));
const mockAuth: { user: { id: string } | null; loading: boolean } = { user: null, loading: true };
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('next-auth/react', () => ({ signOut: jest.fn() }));
const mockRefresh = jest.fn();
jest.mock('@/lib/refresh-session', () => ({ refreshSession: () => mockRefresh() }));
const mockCount = jest.fn(async () => undefined as void);
jest.mock('@/lib/analytics', () => ({ GA4_EVENTS: {}, trackEventAndWait: () => mockCount() }));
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
  storage.updateClaimProgress({ reference: REFERENCE, completedSteps: [1, 2], step1, step2, ...more } as never, REFERENCE);
/** A claim was sent from the drawer that is open, and the server has saved it. */
const receive = () => {
  const reference = REFERENCE;
  storage.updateClaimProgress({ reference }, reference);
  const receipt = { reference, emailSent: true, searchStarted: true };
  storage.settleClaim((claim) => claim.reference === reference, receipt, storage.drawerHere(), true);
};

/** The confirmation page, inside the claim pages as a person opens it. */
const confirmation = () => {
  mockPath = '/claim/success';
  return render(<ClaimLayout><ClaimSuccessPage /></ClaimLayout>);
};

/** The app's session names this person, and their drawer opens. */
const comes = (account: string | null) =>
  act(() => {
    mockAuth.user = account ? { id: account } : null;
    if (account) storage.openDrawerAtSignIn(account);
    else storage.openDrawer(null);
  });
afterEach(() => {
  mockAuth.user = null;
});

beforeAll(() => {
  // jsdom has neither of these.
  Element.prototype.scrollIntoView = jest.fn();
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});
beforeEach(() => {
  mockPush.mockClear();
  mockReplace.mockClear();
  mockPath = '/claim/step-3';
  window.history.replaceState({}, '', '/claim/step-3');
  sessionStorage.clear();
  storage.closeDrawers();
});

// First on purpose: this file's copy of the storage code has not been told anything yet.
it('the claim pages wait until it is known who is here', () => {
  render(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.queryByText('the form')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('Opening your claim');
  act(() => void storage.openDrawer(null));
  expect(screen.getByText('the form')).toBeInTheDocument();
});

describe('a page load that finds no account in the session', () => {
  type Fresh = { Layout: typeof ClaimLayout; kept: typeof storage };
  /** The next page load in the same tab: the same storage, and code that has not been told anything. */
  const load = (answer: () => Promise<unknown>) => {
    storage.openDrawerAtSignIn('a');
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
    expect(kept.drawerHere()).toBeUndefined();
    expect(JSON.stringify({ ...sessionStorage })).toContain('42 Test Property');
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({}) })) as never;
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('the form')).toBeInTheDocument();
  });

  it('and is told that nobody is signed in opens as a visitor', async () => {
    const kept = load(async () => ({ ok: true, json: async () => ({}) }));
    expect(await screen.findByText('the form')).toBeInTheDocument();
    expect(kept.isOpenFor(null)).toBe(true);
  });
});

it('a form left open by an account takes no answers until the server says that its session has ended', async () => {
  let reply: (session: object) => void = () => {};
  global.fetch = jest.fn(() => new Promise((resolve) => (reply = (session) => resolve({ ok: true, json: async () => session })))) as never;
  storage.openDrawerAtSignIn('a');
  Object.assign(mockAuth, { user: { id: 'a' }, loading: false });
  const page = render(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.getByText('the form')).toBeInTheDocument();
  Object.assign(mockAuth, { user: null }); // Signed out in another tab.
  page.rerender(<ClaimLayout><p>the form</p></ClaimLayout>);
  expect(screen.queryByText('the form')).toBeNull();
  await act(async () => reply({}));
  expect(screen.getByText('the form')).toBeInTheDocument();
  draft({ reference: 'CBBBBBBBBBBBBBBB' });
  storage.openDrawerAtSignIn('b');
  expect(storage.loadClaimProgress()?.reference).toBe('CBBBBBBBBBBBBBBB');
  Object.assign(mockAuth, { user: null, loading: true });
});

it('a receipt stays with the account it was given to: it closes when the session ends, and nobody else gets it', async () => {
  comes('a');
  receive();
  mockClaimId = REFERENCE;
  confirmation();
  expect(await screen.findByText(REFERENCE)).toBeInTheDocument();
  expect(storage.loadClaimReceipt()).toMatchObject({ seen: true });
  for (const next of [null, 'b']) {
    comes(next);
    expect(screen.queryByText(REFERENCE)).toBeNull();
    expect(screen.getByText('We cannot show a claim here')).toBeInTheDocument();
  }
  comes('a');
  expect(screen.getByText(REFERENCE)).toBeInTheDocument();
});

it('shows nothing kept from before until the page knows who is here, then only what is theirs', () => {
  storage.openDrawerAtSignIn('a');
  draft();
  receive();
  jest.isolateModules(() => {
    // The next page load in the same tab: the same storage, and code that has not been told anything.
    const fresh = jest.requireActual('@/lib/claim-wizard/storage') as typeof storage;
    expect(fresh.loadClaimReceipt()).toBeNull();
    expect(fresh.loadClaimProgress()).toBeNull();
    expect(fresh.drawerHere()).toBeUndefined();
    const heard = jest.fn();
    fresh.whenTold(heard);
    fresh.openDrawer('b');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(fresh.isOpenFor('b')).toBe(true);
    expect(fresh.loadClaimReceipt()).toBeNull();
    expect(fresh.loadClaimProgress()).toBeNull();
  });
});

it('gives the kept claim back to the person it belongs to', () => {
  storage.openDrawerAtSignIn('a');
  draft();
  jest.isolateModules(() => {
    const fresh = jest.requireActual('@/lib/claim-wizard/storage') as typeof storage;
    expect(fresh.loadClaimProgress()).toBeNull();
    fresh.openDrawer('a');
    expect(fresh.loadClaimProgress()?.step2?.propertyAddress).toBe('42 Test Property');
  });
});

it('a visitor\'s receipt never goes to the person who signs in next, and their unsent claim does', () => {
  storage.openDrawer(null);
  receive();
  draft();
  storage.openDrawerAtSignIn('b');
  expect(storage.loadClaimReceipt()).toBeNull();
  expect(storage.loadClaimProgress()?.reference).toBe(REFERENCE);
});

it('a visitor\'s confirmation left open goes when a second account signs in', async () => {
  storage.openDrawer(null);
  receive();
  confirmation();
  expect(await screen.findByText(REFERENCE)).toBeInTheDocument();
  comes('a'); // This may be the visitor, still reading it.
  expect(screen.getByText(REFERENCE)).toBeInTheDocument();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(REFERENCE);
  comes(null);
  comes('b');
  expect(screen.queryByText(REFERENCE)).toBeNull();
  expect(screen.getByText('We cannot show a claim here')).toBeInTheDocument();
});

it('a claim begun after a visitor\'s receipt has gone never sends its writer back to the start at sign-in', () => {
  storage.openDrawer(null);
  receive();
  storage.openDrawerAtSignIn('a');
  storage.openDrawer(null);
  draft();
  storage.openDrawerAtSignIn('b');
  expect(storage.loadClaimProgress()?.reference).toBe(REFERENCE);
});

it('the receipt comes before the form, and an older confirmation does not use it up', async () => {
  storage.openDrawer(null);
  receive();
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

  beforeEach(() => storage.openDrawer(null));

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
    render(<ClaimLayout><p>another step</p></ClaimLayout>);
    expect(screen.getByText('another step')).toBeInTheDocument();
    await act(async () => answer(saved));
    // The claim pages move them on, once: the page that sent it has gone.
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`));
    expect(screen.queryByText('another step')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    expect(storage.loadClaimProgress()).toBeNull();
    expect(storage.loadClaimReceipt()?.reference).toBe(REFERENCE);
  });

  it('a late answer is shown on an older confirmation that is open', async () => {
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    window.history.replaceState({}, '', '/claim/success?claimId=CAAAAAAAAAAAAAAA');
    await act(async () => answer(saved));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`));
  });

  it('a late answer does not pull back a person who left that older confirmation while the claim was being counted', async () => {
    draft();
    let countedNow!: () => void;
    mockCount.mockImplementationOnce(() => new Promise<void>((done) => (countedNow = done)));
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    window.history.replaceState({}, '', '/claim/success?claimId=CAAAAAAAAAAAAAAA');
    await act(async () => answer(saved));
    await waitFor(() => expect(mockCount).toHaveBeenCalled());
    window.history.replaceState({}, '', '/contact');
    await act(async () => countedNow());
    expect(mockPush).not.toHaveBeenCalled();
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
    storage.openDrawerAtSignIn('b');
    await act(async () => {
      answer(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(mockPush).not.toHaveBeenCalled();
    expect(storage.loadClaimReceipt()).toBeNull();
    expect(storage.loadClaimProgress()).toBeNull();
  });

  it('a visitor who signs in while the page is open still gets the receipt', async () => {
    const gone = storage.claimPagesOpened();
    storage.closeDrawers(); // As the claim pages do each time they are opened.
    storage.openDrawer(null);
    draft();
    await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    storage.openDrawerAtSignIn('a');
    await act(async () => answer(saved));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/claim/success?claimId=${REFERENCE}`));
    expect(storage.loadClaimReceipt()?.reference).toBe(REFERENCE);
    gone();
  });

  /** The account goes from the session: the claim pages close the form and ask the server. Gives the way to answer. */
  const askTheServer = () => {
    let session: (value: object) => void = () => {};
    global.fetch = jest.fn(() => new Promise((resolve) => (session = resolve as never))) as never;
    Object.assign(mockAuth, { user: null, loading: false });
    const layout = render(<ClaimLayout><p>the form</p></ClaimLayout>);
    expect(storage.drawerHere()).toBeUndefined();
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
  ])('an answer that comes while the page asks who is here settles the sender\'s own drawer, and tells nobody else (%s)', async (_where, path) => {
    storage.openDrawerAtSignIn('a');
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
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('42 Test Property');
    await say({});
    expect(storage.isOpenFor(null)).toBe(true);
    expect(storage.loadClaimReceipt()).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    storage.openDrawer('a');
    expect(storage.loadClaimReceipt()).toMatchObject({ reference: REFERENCE, seen: false });
  });

  it('another try keeps a claim that is still being sent, and its answer clears it', async () => {
    storage.openDrawerAtSignIn('a');
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    const reply = answer;
    page.unmount();
    const { say } = askTheServer();
    await say({ error: 'unavailable' });
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({}) })) as never;
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(storage.isOpenFor(null)).toBe(true));
    await act(async () => {
      reply(saved);
      await new Promise((done) => setTimeout(done, 20));
    });
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('42 Test Property');
  });

  it('only the newest answer about who is here counts', async () => {
    storage.openDrawerAtSignIn('a');
    draft();
    const first = askTheServer();
    first.layout.unmount();
    const second = askTheServer();
    await first.say({}); // True when it was asked. Somebody else has signed in since.
    expect(storage.drawerHere()).toBeUndefined();
    expect(screen.queryByText('the form')).toBeNull();
    await second.say({ user: { id: 'b' } });
    expect(storage.drawerHere()).toBeUndefined();
    expect(screen.getByRole('alert')).toHaveTextContent(/could not check who is using this page/i);
    act(() => void storage.openDrawerAtSignIn('b')); // The app's own session says so.
    expect(storage.loadClaimProgress()).toBeNull();
  });

  it('a late answer shows no receipt to the next account', async () => {
    storage.openDrawerAtSignIn('a');
    draft();
    const page = await send();
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    page.unmount();
    storage.openDrawerAtSignIn('b');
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
