/** UNI-4253: a profile that could not be read is not an empty profile. */
import { fireEvent, render, screen } from '@testing-library/react';
import ProfilePreferences from '@/components/profile/profile-preferences';

const onRetry = jest.fn();

it('says that a read failed, and offers another try', () => {
  render(<ProfilePreferences state="failed" preferences={null} onRetry={onRetry} />);
  expect(screen.queryByText(/no preferences saved/i)).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent(/could not load your preferences/i);
  fireEvent.click(screen.getByRole('button', { name: /try again/i }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

it('says nothing about the answers while they are being read', () => {
  render(<ProfilePreferences state="loading" preferences={null} onRetry={onRetry} />);
  expect(screen.queryByText(/no preferences saved/i)).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
});

it('says that none are saved only when the app said so', () => {
  render(<ProfilePreferences state="ready" preferences={null} onRetry={onRetry} />);
  expect(screen.getByText(/no preferences saved/i)).toBeInTheDocument();
});

it('the client dashboard shows the profile only through it', () => {
  const page: string = jest.requireActual('fs').readFileSync('app/dashboard/client/page.tsx', 'utf8');
  expect(page).toContain("preferencesNotLoaded ? 'failed'");
  expect(page).not.toContain('UserPreferencesDisplay');
});
