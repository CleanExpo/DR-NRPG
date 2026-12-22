'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChatMessage } from '@/icons';
import { newReference, refusalMessage, sendForm, waitMessage } from '@/lib/forms/send-form';

const SUBJECTS = [
  'Platform Support',
  'Contractor Registration',
  'Client Portal Access',
  'Technical Issues',
  'Partnership Opportunities',
  'White-Label Licensing',
  'General Inquiry',
  'Other',
] as const;

type Status = 'idle' | 'submitting' | 'success' | 'error';

const inputClass =
  'w-full px-4 py-3 bg-[#0F1115] border border-[#374151] rounded-lg text-[#F9FAFB] placeholder-[#9CA3AF] focus:outline-none focus:border-[#00BFA6]';

const REFERENCE_KEY = 'nrpg-contact-reference';
/** Used when the browser refuses storage. It lasts until the page is closed or refreshed. */
let kept = '';

/** The same id until the message is known to be saved, also after a refresh, so sending again never saves it twice. */
function messageReference(): string {
  try {
    const reference = sessionStorage.getItem(REFERENCE_KEY) || newReference();
    sessionStorage.setItem(REFERENCE_KEY, reference);
    return reference;
  } catch {
    return (kept ||= newReference());
  }
}

function forgetReference() {
  kept = '';
  try {
    sessionStorage.removeItem(REFERENCE_KEY);
  } catch {
    // Storage is refused in this browser, so nothing is in it.
  }
}

export function ContactForm() {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  // Off until React runs the form, so a press before that cannot send it as a plain page request.
  const [ready, setReady] = useState(false);
  const sending = useRef(false);
  const answer = useRef<HTMLDivElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);

  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (status === 'success') answer.current?.parentElement?.scrollIntoView({ block: 'start' });
    if (status === 'error') problem.current?.scrollIntoView({ block: 'center' });
  }, [status]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;

    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || '');
    const reference = messageReference();
    setStatus('submitting');
    setError(null);

    const outcome = await sendForm(
      '/api/public/contact',
      {
        reference,
        firstName: text('firstName'),
        lastName: text('lastName'),
        email: text('email'),
        phone: text('phone'),
        subject: text('subject') || 'General Inquiry',
        message: text('message'),
        website: text('website'), // honeypot
      },
      (data) => data.enquiryId === reference,
    );
    sending.current = false;

    if (outcome.kind === 'saved') {
      forgetReference();
      setStatus('success');
      return;
    }
    if (outcome.kind === 'refused' && outcome.status === 409) forgetReference();
    setError(
      outcome.kind === 'refused'
        ? refusalMessage(outcome.data, 'Please check your answers and try again.')
        : outcome.kind === 'wait'
          ? waitMessage(outcome.minutes)
          : outcome.kind === 'not-saved'
            ? 'Your message was not saved because of a fault on our side. Your answers are still here. Please press Send Message again.'
            : 'We could not confirm that your message arrived. Your answers are still here. Press Send Message again: the same message is only ever kept once.',
    );
    setStatus('error');
  }

  if (status === 'success') {
    return (
      <div
        ref={answer}
        role="status"
        className="bg-[#00BFA6]/10 border border-[#00BFA6]/30 rounded-xl p-8 text-center"
      >
        <h3 className="font-poppins font-bold text-2xl text-white mb-2">Message sent</h3>
        <p className="text-[#9CA3AF]">
          Thank you. We have your message. We aim to respond within one business day.
        </p>
      </div>
    );
  }

  return (
    <form method="post" className="space-y-6" onSubmit={handleSubmit} noValidate>
      {/* Locked while sending, so what is on the screen is what was sent. */}
      <fieldset disabled={!ready || status === 'submitting'} className="space-y-6 min-w-0">
      {/* Honeypot — visually hidden, off-screen, not announced. Bots fill it; humans don't. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="website">Leave this field empty</label>
        <input id="website" type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="firstName" className="block text-sm font-medium text-[#F9FAFB] mb-2">
            First Name
          </label>
          <input id="firstName" type="text" name="firstName" required className={inputClass} placeholder="John" />
        </div>
        <div>
          <label htmlFor="lastName" className="block text-sm font-medium text-[#F9FAFB] mb-2">
            Last Name
          </label>
          <input id="lastName" type="text" name="lastName" required className={inputClass} placeholder="Smith" />
        </div>
      </div>

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-[#F9FAFB] mb-2">
          Email
        </label>
        <input id="email" type="email" name="email" required className={inputClass} placeholder="john@example.com" />
      </div>

      <div>
        <label htmlFor="phone" className="block text-sm font-medium text-[#F9FAFB] mb-2">
          Phone <span className="text-[#9CA3AF]">(optional)</span>
        </label>
        <input id="phone" type="tel" name="phone" className={inputClass} placeholder="+61 4XX XXX XXX" />
      </div>

      <div>
        <label htmlFor="subject" className="block text-sm font-medium text-[#F9FAFB] mb-2">
          Subject
        </label>
        <select id="subject" name="subject" defaultValue="General Inquiry" className={inputClass}>
          {SUBJECTS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="message" className="block text-sm font-medium text-[#F9FAFB] mb-2">
          Message
        </label>
        <textarea
          id="message"
          name="message"
          rows={5}
          maxLength={3000}
          required
          className={`${inputClass} resize-none`}
          placeholder="Tell us how we can help you..."
        />
      </div>

      {status === 'error' && error && (
        <p ref={problem} role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}

      <Button
        type="submit"
        className="w-full bg-[#00BFA6] hover:bg-[#00A693] text-[#0F1115] font-semibold py-3 disabled:opacity-60"
      >
        <ChatMessage size="sm" className="mr-2" aria-hidden="true" />
        {status === 'submitting' ? 'Sending…' : 'Send Message'}
      </Button>
      </fieldset>
    </form>
  );
}
