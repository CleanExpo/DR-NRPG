/** UNI-4253: "Try again" reads the session again in the open page. This uses the real next-auth provider, so an upgrade cannot break it unseen. */
import { act, render, screen } from '@testing-library/react';
import { SessionProvider, useSession } from 'next-auth/react';
import { refreshSession } from '@/lib/refresh-session';

const Who = () => <p>{useSession().data?.user?.name ?? 'nobody'}</p>;

it('a session that was not found is read again, and the page keeps what it holds', async () => {
  let session: object = {};
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => session })) as never;
  render(<SessionProvider><Who /></SessionProvider>);
  expect(await screen.findByText('nobody')).toBeInTheDocument();
  const page = screen.getByText('nobody');
  session = { user: { name: 'Test Person' } };
  await act(async () => refreshSession());
  expect(await screen.findByText('Test Person')).toBe(page);
});
