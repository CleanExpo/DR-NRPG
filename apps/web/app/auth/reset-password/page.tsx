'use client';

/**
 * /auth/reset-password
 *
 * Single page with two modes, keyed on the `token` query param:
 *  - No token  → "request reset" form. POSTs { email } to
 *                /api/auth/reset-password (always returns a neutral message
 *                so account existence is not revealed).
 *  - ?token=…  → "set new password" form. PUTs { token, password } to
 *                /api/auth/reset-password, then redirects to /login.
 *
 * The path matches the link sent by sendPasswordResetEmail
 * (`${baseUrl}/auth/reset-password?token=…`).
 */

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSeen } from '@/lib/forms/use-seen';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { refusalMessage, sendForm, waitMessage } from '@/lib/forms/send-form';
import { usePageReady } from '@/lib/forms/use-page-ready';
import { Loader2, Eye, EyeOff, CheckCircle, Mail, KeyRound } from 'lucide-react';

function Shell({
  title,
  description,
  answer = false,
  children,
}: {
  title: string;
  description: string;
  /** The page has changed to its answer. On a phone the reader is still scrolled down at the button. */
  answer?: boolean;
  children: React.ReactNode;
}) {
  const heading = useSeen<HTMLHeadingElement>(answer, 'start');
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-[#00BFA6] to-[#2196F3] rounded-2xl mb-4">
            <span className="text-white font-bold text-2xl">N</span>
          </div>
          <h1 ref={heading} className="scroll-mt-4 text-3xl font-bold text-white mb-2">
            {title}
          </h1>
          <p className="text-gray-400">{description}</p>
        </div>
        {children}
        <div className="mt-8 text-center">
          <p className="text-sm text-gray-400">
            Remembered it?{' '}
            <Link href="/login" className="text-[#00BFA6] hover:text-[#00A693] font-medium transition-colors">
              Back to sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Request reset (no token)
// ---------------------------------------------------------------------------

function RequestReset() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const problem = useSeen<HTMLDivElement>(error);
  const [sent, setSent] = useState(false);
  const ready = usePageReady();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const outcome = await sendForm(
      '/api/auth/reset-password',
      { email },
      (data) => typeof data.message === 'string'
    );
    setLoading(false);
    if (outcome.kind === 'saved') setSent(true);
    else if (outcome.kind === 'wait') setError(waitMessage(outcome.minutes));
    else if (outcome.kind === 'refused')
      setError(refusalMessage(outcome.data, 'Please check your email address.'));
    else if (outcome.kind === 'not-saved')
      setError('We could not send a link because of a fault on our side. Please try again in a few minutes.');
    else setError('We could not confirm that your request reached us. Please try again.');
  };

  if (sent) {
    return (
      <Shell answer title="Check your email" description="Password reset requested">
        <Card className="backdrop-blur-sm bg-white/10 border-white/20">
          <CardContent className="pt-6 text-center">
            <Mail className="h-10 w-10 sm:h-16 sm:w-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-300 break-words">
              If an account exists for <span className="text-white font-medium">{email}</span>, we have asked for a
              password reset link to be sent there. If it does not arrive within a few minutes, check your junk folder,
              then ask again or contact us.
            </p>
            <button type="button" onClick={() => setSent(false)} className="mt-4 underline text-white">
              Ask again
            </button>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell title="Reset your password" description="Enter your email to receive a reset link">
      <Card className="backdrop-blur-sm bg-white/10 border-white/20">
        <CardHeader className="space-y-1 pb-4">
          <CardTitle className="text-2xl text-center text-white">Forgot password</CardTitle>
          <CardDescription className="text-center text-gray-400">
            We'll email you a secure link to set a new password
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form method="post" onSubmit={handleSubmit}>
            <fieldset disabled={!ready || loading} className="space-y-4 min-w-0">
            <div className="space-y-2">
              <Label htmlFor="email" className="text-white font-medium">
                Email address
              </Label>
              <Input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
                className="bg-white/10 border-white/20 text-white placeholder:text-gray-400 focus:border-[#00BFA6] focus:ring-[#00BFA6]"
              />
            </div>

            {error && (
              <Alert ref={problem} variant="destructive" className="bg-red-500/10 border-red-500/20">
                <AlertDescription className="text-red-200">{error}</AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              className="w-full bg-[#00BFA6] hover:bg-[#00A693] text-[#0F1115] font-semibold py-3 rounded-lg transition-all duration-200"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Mail className="mr-2 h-4 w-4" />
                  Send reset link
                </>
              )}
            </Button>
            </fieldset>
          </form>
        </CardContent>
      </Card>
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Set new password (token present)
// ---------------------------------------------------------------------------

function SetNewPassword({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const problem = useSeen<HTMLDivElement>(error);
  const [done, setDone] = useState(false);
  const ready = usePageReady();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    const outcome = await sendForm(
      '/api/auth/reset-password',
      { token, password },
      (data) => typeof data.message === 'string',
      'PUT'
    );
    setLoading(false);
    if (outcome.kind === 'saved') {
      setDone(true);
      setTimeout(() => router.push('/login'), 2000);
    } else if (outcome.kind === 'wait') setError(waitMessage(outcome.minutes));
    else if (outcome.kind === 'refused')
      setError(refusalMessage(outcome.data, 'Please choose a different password.'));
    else if (outcome.kind === 'not-saved')
      setError('Your password was not changed because of a fault on our side. Please try again in a few minutes.');
    else
      setError(
        'We could not confirm whether your password was changed. Try signing in with the new one. If that does not work, press Update password again.'
      );
  };

  if (done) {
    return (
      <Shell answer title="Password updated" description="You're all set">
        <Card className="backdrop-blur-sm bg-white/10 border-white/20">
          <CardContent className="pt-6 text-center">
            <CheckCircle className="h-10 w-10 sm:h-16 sm:w-16 text-green-500 mx-auto mb-4" />
            <p className="text-gray-300">Your password has been reset. Redirecting you to sign in...</p>
            <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#00BFA6] mt-4" />
          </CardContent>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password" description="Set a strong password for your account">
      <Card className="backdrop-blur-sm bg-white/10 border-white/20">
        <CardHeader className="space-y-1 pb-4">
          <CardTitle className="text-2xl text-center text-white">New password</CardTitle>
          <CardDescription className="text-center text-gray-400">
            Use at least 8 characters with a mix of letters, numbers and symbols
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form method="post" onSubmit={handleSubmit}>
            <fieldset disabled={!ready || loading} className="space-y-4 min-w-0">
            <div className="space-y-2">
              <Label htmlFor="password" className="text-white font-medium">
                New password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter new password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  className="bg-white/10 border-white/20 text-white placeholder:text-gray-400 focus:border-[#00BFA6] focus:ring-[#00BFA6] pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm" className="text-white font-medium">
                Confirm new password
              </Label>
              <Input
                id="confirm"
                type={showPassword ? 'text' : 'password'}
                placeholder="Re-enter new password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                disabled={loading}
                className="bg-white/10 border-white/20 text-white placeholder:text-gray-400 focus:border-[#00BFA6] focus:ring-[#00BFA6]"
              />
            </div>

            {error && (
              <Alert ref={problem} variant="destructive" className="bg-red-500/10 border-red-500/20">
                <AlertDescription className="text-red-200">
                  <span>
                    {error}
                    {/link has expired/.test(error) && (
                      <>
                        {' '}
                        <a href="/auth/reset-password" className="underline font-medium text-white">
                          Ask for a new link
                        </a>
                      </>
                    )}
                  </span>
                </AlertDescription>
              </Alert>
            )}

            <Button
              type="submit"
              className="w-full bg-[#00BFA6] hover:bg-[#00A693] text-[#0F1115] font-semibold py-3 rounded-lg transition-all duration-200"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <KeyRound className="mr-2 h-4 w-4" />
                  Update password
                </>
              )}
            </Button>
            </fieldset>
          </form>
        </CardContent>
      </Card>
    </Shell>
  );
}

function ResetPasswordRouter() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  return token ? <SetNewPassword token={token} /> : <RequestReset />;
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#00BFA6]" />
        </div>
      }
    >
      <ResetPasswordRouter />
    </Suspense>
  );
}
