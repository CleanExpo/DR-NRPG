/** UNI-4253: travel limits were asked for in miles before. A saved answer keeps its meaning until it is changed. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ContractorOnboarding from '@/components/onboarding/contractor-onboarding';

jest.mock('@/contexts/ThemeContext', () => ({
  ...jest.requireActual('@/contexts/ThemeContext'),
  useTheme: () => ({ setTheme: jest.fn() }),
}));

const saved = (maxDistance: string) => ({
  serviceCategories: ['water-damage'], locations: ['Ipswich QLD'], experience: 'expert', expertise: ['residential'], background: '',
  hourlyRate: '', availability: '24-7', maxDistance, selectedTheme: '',
});

beforeAll(() => {
  // jsdom has neither of these.
  Element.prototype.scrollIntoView = jest.fn();
  window.matchMedia = jest.fn().mockImplementation(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});

it.each([
  ['10', '10 miles (about 16 km)'],
  ['25', '25 miles (about 40 km)'],
  ['50', '50 miles (about 80 km)'],
  ['100', '100 miles (about 160 km) or more'],
  ['25 km', '25 km'],
])('the saved answer %s is shown as %s, and saved again unchanged', async (value, words) => {
  const onComplete = jest.fn(async () => undefined);
  render(<ContractorOnboarding saved={saved(value)} onComplete={onComplete} onSkip={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  expect(screen.getByRole('combobox').textContent).toMatch(new RegExp(`^${words.replace(/[()]/g, '\\$&')}(?! or)`));
  for (let step = 2; step < 5; step += 1) fireEvent.click(screen.getByRole('button', { name: /next/i }));
  fireEvent.click(screen.getByRole('button', { name: /complete|finish/i }));
  await waitFor(() => expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ maxDistance: value }), saved(value)));
});

it('every new choice says that it is in kilometres in the saved answer too', async () => {
  const onComplete = jest.fn(async () => undefined);
  render(<ContractorOnboarding saved={saved('25')} onComplete={onComplete} onSkip={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: /next/i }));
  fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
  const choices = (await screen.findAllByRole('option')).map((option) => option.textContent);
  expect(choices).toHaveLength(5);
  expect(choices.filter((words) => /miles/.test(words ?? ''))).toHaveLength(1);
  fireEvent.keyDown(screen.getByRole('option', { name: /^25 km/ }), { key: 'Enter' });
  for (let step = 2; step < 5; step += 1) fireEvent.click(screen.getByRole('button', { name: /next/i }));
  fireEvent.click(screen.getByRole('button', { name: /complete|finish/i }));
  await waitFor(() => expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ maxDistance: '25 km' }), saved('25')));
});
