'use client';

/**
 * UNI-161: confirm an email address.
 *  - ?token=... comes from the email and is checked straight away.
 *  - No token: the person has an account and has not opened the email yet. A new contractor is sent here right after
 *    signing up, so nothing has failed and the page must not say so (UNI-4253).
 */
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Loader2, Check, Mail, AlertCircle } from 'lucide-react';
import { refusalMessage, sendForm, waitMessage } from '@/lib/forms/send-form';
import { usePageReady } from '@/lib/forms/use-page-ready';

type Status = 'checking' | 'confirmed' | 'waiting' | 'link-refused' | 'unknown';

const SCREENS: Record<Status, { title: string; text: string; icon: typeof Mail }> = {
  checking: { title: 'Confirming your email', text: 'This takes a moment.', icon: Loader2 },
  confirmed: {
    title: 'Email confirmed',
    text: 'Your email address is confirmed. You can open your dashboard.',
    icon: Check,
  },
  waiting: {
    title: 'Check your email',
    text: 'Please confirm your email address before you go on. Open the link in the email from Disaster Recovery. If it is not there, check your junk folder or ask for a new one below.',
    icon: Mail,
  },
  'link-refused': {
    title: 'This link no longer works',
    text: 'It has expired or was already used. If you have confirmed your address before, sign in. If not, ask for a new link below.',
    icon: AlertCircle,
  },
  unknown: {
    title: 'We could not check your link',
    text: 'Your link may still be good. Please open it again in a few minutes.',
    icon: AlertCircle,
  },
};

function VerifyEmailContent() {
  const token = useSearchParams()?.get('token');
  const ready = usePageReady();
  const [status, setStatus] = useState<Status>(token ? 'checking' : 'waiting');
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [reply, setReply] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async (response) => {
        const data = await response.json();
        if (response.ok && data?.success === true) setStatus('confirmed');
        else setStatus(response.status === 400 && data?.error ? 'link-refused' : 'unknown');
      })
      .catch(() => setStatus('unknown'));
  }, [token]);

  const askForLink = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;
    // Said in the page: the browser's own bubble covers the button on a phone.
    const field = (event.currentTarget as HTMLFormElement).elements.namedItem('email') as HTMLInputElement;
    if (!field.checkValidity()) {
      field.focus();
      setReply({ ok: false, text: 'Please enter your full email address.' });
      return;
    }
    setSending(true);
    setReply(null);
    const outcome = await sendForm(
      '/api/auth/verify-email',
      { email: email.trim() },
      (data) => typeof data.message === 'string',
      'PUT'
    );
    setSending(false);
    if (outcome.kind === 'saved') {
      setReply({
        ok: true,
        text: `If ${email.trim()} has an account that is not confirmed yet, we have asked for a new link to be sent there. Only the newest link works. If it does not arrive within a few minutes, check your junk folder, then ask again or contact us.`,
      });
    } else if (outcome.kind === 'wait') setReply({ ok: false, text: waitMessage(outcome.minutes) });
    else if (outcome.kind === 'refused')
      setReply({ ok: false, text: refusalMessage(outcome.data, 'Please check your email address.') });
    else setReply({ ok: false, text: 'We could not confirm that a new link was sent. Please try again.' });
  };

  const { title, text, icon: Icon } = SCREENS[status];
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <Card className="max-w-lg w-full bg-white text-gray-900">
        <CardHeader className="text-center">
          <div className="mx-auto w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mb-4">
            <Icon
              className={`w-8 h-8 text-blue-700 ${status === 'checking' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </div>
          <CardTitle className="text-2xl">
            <h1>{title}</h1>
          </CardTitle>
          <p className="text-gray-700" role="status">
            {text}
          </p>
        </CardHeader>

        <CardContent className="space-y-6">
          {status === 'confirmed' && (
            <Button asChild className="w-full bg-blue-700 hover:bg-blue-800 text-white">
              <Link href="/dashboard">Go to your dashboard</Link>
            </Button>
          )}

          {(status === 'waiting' || status === 'link-refused') && (
            <form method="post" noValidate onSubmit={askForLink}>
              <fieldset disabled={!ready || sending} className="space-y-3 min-w-0">
                <label htmlFor="email" className="block text-sm font-medium">
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  aria-invalid={reply?.ok === false || undefined}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-500 rounded-md bg-white text-gray-900"
                />
                {reply && (
                  <p
                    role={reply.ok ? 'status' : 'alert'}
                    className={`text-sm break-words ${reply.ok ? 'text-gray-900' : 'text-red-700'}`}
                  >
                    {reply.text}
                  </p>
                )}
                <Button type="submit" className="w-full bg-blue-700 hover:bg-blue-800 text-white">
                  {sending ? 'Sending...' : 'Send a new link'}
                </Button>
              </fieldset>
            </form>
          )}

          <p className="text-center text-sm text-gray-700">
            <Link href="/login" className="underline">
              Sign in
            </Link>{' '}
            or{' '}
            <Link href="/contact" className="underline">
              contact us
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

// useSearchParams() opts this subtree into client-side rendering, which Next only
// allows to prerender beneath a Suspense boundary. This used to be satisfied by an
// app-wide boundary in the root layout; that was removed because a boundary above
// every route flushes the response head and turns notFound() into a soft 200.
export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  );
}
