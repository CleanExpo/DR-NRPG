import { signIn } from 'next-auth/react';

export const WRONG_PASSWORD = 'Invalid email or password';
export const SIGN_IN_FAILED =
  'We could not sign you in because of a fault on our side. Please try again in a few minutes.';

/**
 * Only the app's own refusal means the address or password is wrong. A gateway page, a cut connection or a database
 * fault does not, and saying so would send a person off to reset a password that works (UNI-4253).
 */
export async function signInWithPassword(
  email: string,
  password: string,
): Promise<'in' | 'refused' | 'fault'> {
  try {
    const result = await signIn('credentials', { redirect: false, email, password });
    if (result?.ok && !result.error) return 'in';
    return result?.error === 'CredentialsSignin' ? 'refused' : 'fault';
  } catch {
    return 'fault';
  }
}
