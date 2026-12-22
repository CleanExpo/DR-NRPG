/**
 * UNI-4253: each person has a drawer of their own in this tab. Which drawer is open follows who is signed in, and no answer about
 * who that is can delete anybody's work or show it to somebody else.
 */
import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AuthProvider } from '@/contexts/AuthContext';
import ClaimLayout from '@/app/claim/layout';
import ClaimStep1Page from '@/app/claim/step-1/page';
import ClaimStep2Page from '@/app/claim/step-2/page';
import { leaveAccount } from '@/lib/forms/leave-account';
import { drawerHere, loadClaimProgress, loadClaimReceipt, settleClaim, updateClaimProgress } from '@/lib/claim-wizard/storage';

const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter, usePathname: () => '/claim/step-2' }));
/** What the app's own session says. The server's answer is separate, because either can be late. */
let mockSession: { data: object | null; status: string } = { data: null, status: 'loading' };
jest.mock('next-auth/react', () => ({ useSession: () => mockSession, signOut: jest.fn(async () => undefined) }));
const mockRefresh = jest.fn();
jest.mock('@/lib/refresh-session', () => ({ refreshSession: () => mockRefresh() }));
jest.mock('@/src/design-system/components/Layout/PageTransition', () => ({
  PageTransition: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AnimatedItem: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const REFERENCE = 'C0123456789ABCDE';
const step1 = { disasterType: 'storm-water', incidentDate: '2026-12-20T09:30', isEmergency: 'no', isOngoing: 'no' };
const person = (id: string) => ({ user: { id, email: `${id}@example.test`, name: id, userType: 'CLIENT' } });
const sessionOf = (id: string | null) =>
  id ? { data: person(id), status: 'authenticated' } : { data: null, status: 'unauthenticated' };
let server: () => Promise<object>;
const signedInAs = (id: string | null) => {
  server = async () => (id ? person(id) : {});
};
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 10))));

function show(Page: React.ComponentType) {
  const app = () => (
    <AuthProvider>
      <ClaimLayout>
        <Page />
      </ClaimLayout>
    </AuthProvider>
  );
  const page = render(app());
  /** The app's session changes. */
  const session = async (id: string | null) => {
    mockSession = sessionOf(id);
    page.rerender(app());
    await settle();
  };
  return { ...page, session };
}
const address = () => document.querySelector<HTMLInputElement>('#property-address');
const type = (text: string) => fireEvent.change(address()!, { target: { value: text } });
const begin = (street: string) =>
  updateClaimProgress({ completedSteps: [1], step1, step2: { propertyAddress: street } } as never, undefined);
/** A claim was sent from the drawer that is open, and the server has saved it. */
const receive = () => {
  updateClaimProgress({ reference: REFERENCE }, loadClaimProgress()?.reference);
  const receipt = { reference: REFERENCE, emailSent: true, searchStarted: true };
  settleClaim((claim) => claim.reference === REFERENCE, receipt, drawerHere(), false);
};
const kept = () => loadClaimProgress()?.step2?.propertyAddress;
const inTheTab = () => JSON.stringify({ ...sessionStorage });

const spies: jest.SpyInstance[] = [];
const refuseStorage = () =>
  (['getItem', 'setItem', 'removeItem'] as const).forEach((name) =>
    spies.push(
      jest.spyOn(Storage.prototype, name).mockImplementation(() => {
        throw new DOMException('refused', 'SecurityError');
      }),
    ),
  );
const allowStorage = () => spies.splice(0).forEach((spy) => spy.mockRestore());

type Kept = typeof import('@/lib/claim-wizard/storage');
/** The next page load in the same tab: the same storage, and code that has been told nothing. */
async function nextPage(id: string | null): Promise<Kept> {
  signedInAs(id);
  mockSession = sessionOf(id);
  let Auth!: typeof AuthProvider;
  let Layout!: typeof ClaimLayout;
  let storage!: Kept;
  jest.isolateModules(() => {
    // One copy of React, so that the page and the test share it.
    jest.doMock('react', () => React);
    Auth = jest.requireActual('@/contexts/AuthContext').AuthProvider;
    Layout = jest.requireActual('@/app/claim/layout').default;
    storage = jest.requireActual('@/lib/claim-wizard/storage');
  });
  render(<Auth><Layout><p>the form</p></Layout></Auth>);
  await settle();
  return storage;
}

let run = 0;
let a: string;
let b: string;
beforeAll(() => {
  // jsdom has neither of these.
  Element.prototype.scrollIntoView = jest.fn();
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});
beforeEach(() => {
  // New people in every test, so no test leans on what an earlier one left in the open page.
  run += 1;
  [a, b] = [`a${run}`, `b${run}`];
  mockRefresh.mockClear();
  mockRouter.replace.mockClear();
  mockRouter.push.mockClear();
  sessionStorage.clear();
  mockSession = { data: null, status: 'loading' };
  global.fetch = jest.fn(async () => {
    const answer = await server();
    return { ok: true, status: 200, json: async () => answer };
  }) as never;
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  allowStorage();
  jest.restoreAllMocks();
});

const start = async (id: string | null, Page: React.ComponentType = ClaimStep2Page) => {
  signedInAs(id);
  const page = show(Page);
  await page.session(id);
  return page;
};
/** Somebody has a claim open at step 2. */
const writing = async (id: string | null, street: string) => {
  const first = await start(id);
  const { reference } = begin(street);
  first.unmount();
  return { ...(await start(id)), reference };
};
/** Their session ends in another tab, and the claim pages stay open. */
const sessionEnds = async (page: { session: (id: null) => Promise<void> }) => {
  signedInAs(null);
  await page.session(null);
};

describe('the browser refuses storage for a moment', () => {
  it('while a word is typed: no earlier step and no reference is lost', async () => {
    const { reference } = await writing(a, '1 First Street');
    refuseStorage();
    type('2 Second Street');
    allowStorage();
    type('3 Third Street');
    expect(loadClaimProgress()).toMatchObject({ reference, step1, step2: { propertyAddress: '3 Third Street' } });
    expect(inTheTab()).toContain('3 Third Street');
  });

  it('while a page loads: what is typed there never goes over the claim that could not be read', async () => {
    (await writing(a, '1 First Street')).unmount();
    refuseStorage();
    const page = await nextPage(a);
    expect(page.loadClaimProgress()).toBeNull();
    const { reference } = page.updateClaimProgress({ step2: { propertyAddress: '9 New Street' } as never }, undefined);
    allowStorage();
    expect(page.loadClaimProgress()?.step2?.propertyAddress).toBe('9 New Street');
    page.updateClaimProgress({ currentStep: 2 }, reference);
    expect(inTheTab()).toContain('9 New Street');
    expect(inTheTab()).toContain('1 First Street');
  });

  it('while another account opens: they never see the form, and are never named on it', async () => {
    const { session } = await writing(a, '1 First Street');
    expect(address()).toHaveValue('1 First Street');
    refuseStorage();
    signedInAs(b);
    await session(b);
    expect(address()?.value ?? '').toBe('');
    allowStorage();
    expect(kept()).toBeUndefined();
    type('5 Fifth Street');
    expect(kept()).toBe('5 Fifth Street');
    signedInAs(a);
    await session(a);
    expect(kept()).toBe('1 First Street');
  });

  it('while an account signs out: the next visitor never gets its receipt or its claim', async () => {
    (await writing(a, '1 First Street')).unmount();
    receive();
    refuseStorage();
    signedInAs(null);
    await act(async () => void (await leaveAccount()));
    allowStorage();
    expect(inTheTab()).toContain(REFERENCE); // It is still there.
    const page = await nextPage(null);
    expect(screen.getByText('the form')).toBeInTheDocument();
    expect([page.loadClaimProgress(), page.loadClaimReceipt()]).toEqual([null, null]);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

it('two claims begun apart are both kept, and the older one comes back when the newer one has been sent', async () => {
  const older = await writing(a, '1 First Street');
  await sessionEnds(older);
  older.unmount();
  const page = await writing(null, '2 Visitor Lane');
  signedInAs(a);
  await page.session(a);
  receive();
  expect(kept()).toBe('1 First Street');
  expect(loadClaimReceipt()).toMatchObject({ reference: REFERENCE, seen: false });
});

describe('an edit belongs to the claim that its form opened', () => {
  /** The reply to a claim that was sent from step 3, after its writer left that page. */
  const replyComes = async (reference: string, sentFrom: string) => {
    await act(async () => {
      const receipt = { reference, emailSent: true, searchStarted: true };
      settleClaim((claim) => claim.reference === reference, receipt, sentFrom, false);
    });
    await settle();
  };

  it('a sent claim that leaves takes its open form with it, so nothing is typed into the older claim under it', async () => {
    const older = await writing(a, '1 First Street');
    const olderReference = loadClaimProgress()!.reference;
    await sessionEnds(older);
    older.unmount();
    const page = await writing(null, '2 Visitor Lane');
    signedInAs(a);
    await page.session(a);
    expect(address()).toHaveValue('2 Visitor Lane');
    await replyComes(page.reference!, 'visitor');
    // They were at the claim pages all along, so they are the sender, and they are shown the receipt.
    expect(address()).toBeNull();
    expect(mockRouter.replace).toHaveBeenCalledWith(`/claim/success?claimId=${page.reference}`);
    expect(loadClaimProgress()).toMatchObject({ reference: olderReference, step2: { propertyAddress: '1 First Street' } });
  });

  it('a form that opened blank because the store could not be read starts its own claim', async () => {
    (await writing(a, '1 First Street')).unmount();
    refuseStorage();
    const kept = await nextPage(a);
    allowStorage();
    kept.updateClaimProgress({ step1: { ...step1, disasterType: 'fire-smoke' } } as never, undefined);
    expect(kept.loadClaimProgress()?.step2).toBeUndefined();
    expect(inTheTab()).toContain('1 First Street');
  });
});

describe('the server cannot be asked at a sign-in', () => {
  it('a visitor\'s form closes until somebody can say, and nothing typed in it is lost', async () => {
    const page = await writing(null, '2 Visitor Lane');
    type('3 Visitor Lane');
    server = () => Promise.reject(new TypeError('Failed to fetch'));
    await page.session(a);
    expect(address()).toBeNull();
    signedInAs(a);
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await settle();
    expect(address()).toHaveValue('3 Visitor Lane');
    expect(inTheTab()).not.toContain('visitor');
  });
});

describe('one account signs in, and a second one before anybody could check the first', () => {
  const unanswered = () => {
    server = () => Promise.reject(new TypeError('Failed to fetch'));
  };

  it.each([
    ['the check failed', unanswered],
    ['the check was still on its way', () => { server = () => new Promise(() => {}); }],
  ])('the second one gets nothing that was typed before the first came, when %s', async (_name, check) => {
    const page = await writing(null, '2 Visitor Lane');
    check();
    await page.session(a);
    signedInAs(b);
    await page.session(b);
    expect(kept()).toBeUndefined();
    expect(address()?.value ?? '').toBe('');
    signedInAs(a);
    await page.session(a);
    expect(kept()).toBe('2 Visitor Lane');
  });

  it('the second one is not shown the receipt of what was being sent', async () => {
    const page = await writing(null, '2 Visitor Lane');
    unanswered();
    await page.session(a);
    act(() => {
      const receipt = { reference: page.reference!, emailSent: true, searchStarted: true };
      settleClaim((claim) => claim.reference === page.reference, receipt, 'visitor', false);
    });
    mockRouter.replace.mockClear();
    signedInAs(b);
    await page.session(b);
    expect(loadClaimReceipt()).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    signedInAs(a);
    await page.session(a);
    expect(loadClaimReceipt()).toMatchObject({ reference: page.reference });
  });

  it.each([
    ['the check failed', unanswered],
    ['the check was still on its way', () => { server = () => new Promise(() => {}); }],
  ])('a sign-out in between changes nothing, when %s', async (_name, check) => {
    const page = await writing(null, '2 Visitor Lane');
    check();
    await page.session(a);
    await sessionEnds(page);
    expect(kept()).toBeUndefined();
    expect(address()?.value ?? '').toBe('');
    expect(screen.getByRole('note')).toHaveTextContent(/keeps a claim for the account that was signed in/i);
    signedInAs(b);
    await page.session(b);
    expect(kept()).toBeUndefined();
    signedInAs(a);
    await page.session(a);
    expect(kept()).toBe('2 Visitor Lane');
  });

  it('a receipt that came before the sign-out is not shown to the next visitor', async () => {
    const page = await writing(null, '2 Visitor Lane');
    unanswered();
    await page.session(a);
    act(() => {
      const receipt = { reference: page.reference!, emailSent: true, searchStarted: true };
      settleClaim((claim) => claim.reference === page.reference, receipt, 'visitor', false);
    });
    mockRouter.replace.mockClear();
    await sessionEnds(page);
    expect(loadClaimReceipt()).toBeNull();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('the form that the first one had open closes at once, so nothing in it can be kept for the second', async () => {
    const page = await writing(null, '2 Visitor Lane');
    server = () => new Promise(() => {});
    await page.session(a);
    expect(address()).toHaveValue('2 Visitor Lane');
    await page.session(b); // The check of the second one is still on its way too.
    expect(address()).toBeNull();
    signedInAs(b);
  });

  it('if the first one never was here, the visitor keeps the claim', async () => {
    const page = await writing(null, '2 Visitor Lane');
    await page.session(a); // The server says that nobody is.
    signedInAs(b);
    await page.session(b);
    expect(kept()).toBe('2 Visitor Lane');
  });
});

it('a claim that the page never saw stays in the store when another one, typed over it, goes to an account', async () => {
  (await writing(null, '1 First Street')).unmount();
  refuseStorage();
  const page = await nextPage(null);
  page.updateClaimProgress({ step2: { propertyAddress: '9 New Street' } as never }, undefined);
  page.openDrawerAtSignIn(a);
  allowStorage();
  expect(page.loadClaimProgress()?.step2?.propertyAddress).toBe('9 New Street');
  page.loadClaimProgress();
  expect(inTheTab()).toContain('9 New Street');
  expect(inTheTab()).toContain('1 First Street');
});

it('a visitor\'s claim stays in the store until its new place is stored too', async () => {
  const page = await writing(null, '2 Visitor Lane');
  const full = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  signedInAs(a);
  await page.session(a);
  expect(kept()).toBe('2 Visitor Lane');
  expect(inTheTab()).toContain('2 Visitor Lane');
  full.mockRestore();
  loadClaimProgress();
  expect(Object.keys({ ...sessionStorage })).toEqual([`nrpg-claim-wizard-state:account:${a}`]);
});

it('a visitor\'s claim that cannot be read at a sign-in is not cleared unread', async () => {
  (await writing(null, '2 Visitor Lane')).unmount();
  const real = Storage.prototype.getItem;
  const blind = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
    if (key.includes('visitor')) throw new DOMException('refused', 'SecurityError');
    return real.call(this, key);
  });
  const page = await nextPage(a);
  page.openDrawerAtSignIn(a);
  blind.mockRestore();
  expect(inTheTab()).toContain('2 Visitor Lane');
});

describe('a receipt that comes while its reader signs in', () => {
  it('goes with them, because they are looking at the claim pages', async () => {
    const page = await writing(null, '2 Visitor Lane');
    let answer: (value: object) => void = () => {};
    server = () => new Promise((resolve) => (answer = resolve));
    await page.session(a);
    act(() => {
      const receipt = { reference: page.reference!, emailSent: true, searchStarted: true };
      settleClaim((claim) => claim.reference === page.reference, receipt, 'visitor', true);
    });
    answer(person(a));
    await settle();
    expect(loadClaimReceipt()).toMatchObject({ reference: page.reference, seen: false });
  });
});

it('the note about an account\'s claim goes when they are back, although they had begun another', async () => {
  const older = await writing(a, '1 First Street');
  await sessionEnds(older);
  older.unmount();
  const page = await writing(null, '2 Visitor Lane');
  expect(screen.getByRole('note')).toBeInTheDocument();
  signedInAs(a);
  await page.session(a);
  expect(screen.queryByRole('note')).toBeNull();
});

it('signing out clears the account that left, although the server already names somebody else', async () => {
  await writing(a, '1 First Street');
  signedInAs(b);
  let outcome: string | undefined;
  await act(async () => void (outcome = await leaveAccount()));
  expect(outcome).toBe('still in');
  expect(inTheTab()).not.toContain('1 First Street');
});

describe('an answer about who is here comes late', () => {
  it('an older reply that names another account costs the person who is here nothing', async () => {
    const { session } = await writing(b, '1 First Street');
    await session(a); // The server still says b.
    expect(screen.queryByDisplayValue('1 First Street')).toBeNull();
    expect(mockRefresh).toHaveBeenCalled(); // The app is told to read the session again.
    await session(b);
    expect(kept()).toBe('1 First Street');
    expect(address()).toHaveValue('1 First Street');
  });

  it('an older reply that names an account never takes a visitor\'s claim', async () => {
    const { session } = await writing(null, '1 First Street');
    await session(a); // The server says that nobody is signed in.
    expect(kept()).toBe('1 First Street');
    await session(null);
    expect(kept()).toBe('1 First Street');
    expect(address()).toHaveValue('1 First Street');
  });

  it('a sign-out check answered after somebody else signed in clears nothing of theirs, and moves nobody', async () => {
    const { session } = await writing(a, '1 First Street');
    const waiting: ((value: object) => void)[] = [];
    server = () => new Promise((resolve) => waiting.push(resolve));
    let outcome: string | undefined;
    await act(async () => void leaveAccount().then((said) => (outcome = said)));
    await settle();
    signedInAs(b);
    await session(b);
    begin('2 Second Street');
    waiting.forEach((reply) => reply({}));
    await settle();
    expect(kept()).toBe('2 Second Street');
    expect(outcome).toBe('still in');
  });
});

it('signing out empties the drawer of the account that left, and only that one', async () => {
  const { session } = await writing(a, '1 First Street');
  signedInAs(b);
  await session(b);
  begin('2 Second Street');
  signedInAs(null);
  let outcome: string | undefined;
  await act(async () => void (outcome = await leaveAccount()));
  expect(outcome).toBe('out');
  expect(inTheTab()).not.toContain('2 Second Street');
  expect(inTheTab()).toContain('1 First Street');
  await session(null);
  expect(kept()).toBeUndefined();
});

it('a session that ends leaves the claim for its own account, says so without details, and gives it back at sign-in', async () => {
  const page = await writing(a, '1 First Street');
  await sessionEnds(page);
  expect(kept()).toBeUndefined();
  expect(screen.getByRole('note')).toHaveTextContent(/keeps a claim for the account that was signed in/i);
  expect(document.body.textContent).not.toContain('First Street');
  signedInAs(a);
  await page.session(a);
  expect(kept()).toBe('1 First Street');
  expect(screen.queryByRole('note')).toBeNull();
});

it('the claim pages opened after the session ended never draw the last person\'s form, not even once', async () => {
  (await writing(a, '1 First Street')).unmount();
  mockSession = sessionOf(null);
  signedInAs(null);
  const drawn: (string | undefined)[] = [];
  const Page = () => {
    drawn.push(loadClaimProgress()?.step2?.propertyAddress);
    return null;
  };
  show(Page);
  await settle();
  expect(drawn.length).toBeGreaterThan(0);
  expect(drawn.filter(Boolean)).toEqual([]);
});

describe('a visitor signs in part way', () => {
  it('the open form goes on under their name, and an older claim of that account is not lost', async () => {
    const older = await writing(a, '1 First Street');
    await sessionEnds(older);
    older.unmount();
    const page = await writing(null, '2 Visitor Lane');
    const field = address();
    signedInAs(a);
    await page.session(a);
    expect(address()).toBe(field); // The same form, so a claim that is being sent goes on too.
    type('3 Visitor Lane');
    expect(kept()).toBe('3 Visitor Lane');
    expect(inTheTab()).toContain('1 First Street');
    await sessionEnds(page);
    expect(kept()).toBeUndefined(); // It is a's now.
  });

  it('with nothing typed, they get the account\'s own claim and not a blank form over it', async () => {
    const older = await writing(a, '1 First Street');
    await sessionEnds(older);
    older.unmount();
    const { session } = await start(null, ClaimStep1Page);
    expect(document.querySelector('select')).toHaveValue('');
    signedInAs(a);
    await session(a);
    expect(document.querySelector('select')).toHaveValue('storm-water');
    expect(kept()).toBe('1 First Street');
  });

  it('a visitor\'s receipt goes to nobody, and is not there for the next visitor', async () => {
    const visitor = await start(null);
    receive();
    visitor.unmount(); // They leave the claim pages. Whoever signs in next may be somebody else.
    const page = await start(b);
    expect(loadClaimReceipt()).toBeNull();
    await sessionEnds(page);
    expect(loadClaimReceipt()).toBeNull();
    expect(inTheTab()).not.toContain(REFERENCE);
  });
});
