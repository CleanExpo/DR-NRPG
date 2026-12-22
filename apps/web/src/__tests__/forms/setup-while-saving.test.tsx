/** UNI-4253: answers changed while a slow save is under way were lost, because the reply closed the form. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import ClientOnboarding from '@/components/client-onboarding';
import ContractorOnboarding from '@/components/onboarding/contractor-onboarding';
import { SetupProblem } from '@/lib/forms/save-setup';

jest.mock('@/contexts/ThemeContext', () => ({
  ...jest.requireActual('@/contexts/ThemeContext'),
  useTheme: () => ({ setTheme: jest.fn() }),
}));

beforeAll(() => {
  // jsdom has neither of these.
  Element.prototype.scrollIntoView = jest.fn();
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});

it.each([
  ['client', ClientOnboarding, 4],
  ['contractor', ContractorOnboarding, 5],
])('the %s form saves over the answers that it opened, whatever the page has read since', async (_who, Form, steps) => {
  const onComplete = jest.fn(async () => undefined);
  const props = { onComplete, onSkip: jest.fn() } as never as { onComplete: never; onSkip: () => void };
  const opened = { serviceTypes: ['water-damage'], serviceCategories: ['water-damage'], updatedAt: 'first' } as never;
  const page = render(<Form saved={opened} {...props} />);
  page.rerender(<Form saved={{ serviceTypes: ['fire-damage'], updatedAt: 'second' } as never} {...props} />);
  for (let step = 1; step < steps; step += 1) fireEvent.click(screen.getByRole('button', { name: /next/i }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /complete/i }));
  });
  expect(onComplete).toHaveBeenCalledWith(expect.anything(), opened);
});

const chosen = () => document.querySelectorAll('.border-2.border-white').length;

it.each([
  ['client', ClientOnboarding, 4],
  ['contractor', ContractorOnboarding, 5],
])('the %s set-up answers cannot change while they are being saved, and can again after a fault', async (_who, Form, steps) => {
  let fail: (problem: Error) => void = () => {};
  const onComplete = jest.fn(() => new Promise<void>((_done, no) => { fail = no; }));
  render(<Form onComplete={onComplete as never} onSkip={jest.fn()} />);
  for (let step = 1; step < steps; step += 1) fireEvent.click(screen.getByRole('button', { name: /next/i }));
  const theme = document.querySelector('.grid .cursor-pointer') as HTMLElement;
  expect(chosen()).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: /complete/i }));
  expect(onComplete).toHaveBeenCalledTimes(1);

  fireEvent.click(theme);
  expect(chosen()).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: /previous/i }));
  expect(screen.getByText(`Step ${steps} of ${steps}`)).toBeTruthy();

  await act(async () => fail(new SetupProblem('Your answers were not saved.')));
  fireEvent.click(theme);
  expect(chosen()).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /previous/i }));
  expect(screen.getByText(`Step ${steps - 1} of ${steps}`)).toBeTruthy();
});
