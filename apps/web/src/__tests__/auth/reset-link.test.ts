/** @jest-environment node */
import { generateResetToken, isResetTokenValid, userIdInResetToken } from '@/lib/auth';

const user = { id: 'u1', password: 'hash-before' };

it('a reset link works until the password it was made for changes', () => {
  const token = generateResetToken(user);
  expect(userIdInResetToken(token)).toBe('u1');
  expect(isResetTokenValid(token, user)).toBe(true);
  expect(isResetTokenValid(token, { ...user, password: 'hash-after' })).toBe(false);
});

it('a reset link is for one account, and made-up text is not a link', () => {
  const token = generateResetToken(user);
  expect(isResetTokenValid(token, { ...user, id: 'u2' })).toBe(false);
  expect(userIdInResetToken('made-up')).toBeNull();
  expect(isResetTokenValid('made-up', user)).toBe(false);
});
