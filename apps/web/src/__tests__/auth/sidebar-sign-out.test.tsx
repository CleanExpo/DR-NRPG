/** UNI-4253: a failed sign-out keeps saying so while the dashboard behind it redraws. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import Sidebar from '@/components/dashboard/sidebar';

jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'a', name: 'Pat' } }) }));
jest.mock('@/lib/forms/leave-account', () => ({
  leaveAccount: async () => 'still in',
  STILL_HERE: { 'still in': 'You are still signed in. Please try again.' },
}));

it('still says that the person is signed in after the dashboard redraws', async () => {
  const sidebar = (tab: string) => (
    <Sidebar activeTab={tab} setActiveTab={() => {}} sidebarOpen={false} setSidebarOpen={() => {}} />
  );
  const { rerender } = render(sidebar('overview'));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  });
  expect(screen.getByRole('alert')).toHaveTextContent('You are still signed in');
  rerender(sidebar('requests'));
  expect(screen.getByRole('alert')).toHaveTextContent('You are still signed in');
});
