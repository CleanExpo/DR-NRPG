import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  generateResetToken,
  hashPassword,
  isResetTokenValid,
  userIdInResetToken,
} from '@/lib/auth';
import { isMailConfigured } from '@/lib/email/mailtrap';
import { findUserByEmail, prisma } from '@/lib/db';
import { afterFailedWrite, faultWhileSaving } from '@/lib/forms/after-failed-write';
import { validateRequest, formatZodErrors, passwordSchema } from '@/lib/validation';
import { authRateLimiter } from '@/lib/api/redis-rate-limit';
import { changePassword, isCurrentPassword } from '@/lib/services/password-policy.service';
import { sendPasswordResetEmail } from '@/lib/email/resend';
import { getUserReturnOrigin } from '@/lib/tenant-return-origin';

const requestResetSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});

const linkNoLongerWorks = () =>
  NextResponse.json(
    { success: false, error: 'This link has expired or was already used. Please ask for a new one.' },
    { status: 400 }
  );

// Request password reset
export async function POST(request: NextRequest) {
  try {
    // Rate limiting - prevent abuse of password reset
    const rateLimitResult = await authRateLimiter(request);
    if (rateLimitResult) return rateLimitResult;

    const body = await request.json();

    const validation = validateRequest(requestResetSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validation failed',
          details: formatZodErrors(validation.errors)
        },
        { status: 400 }
      );
    }

    // Checked before the account is looked up, so the answer is the same for every address.
    if (!isMailConfigured()) {
      console.error('[reset-password] mail is not configured, so no reset link can be sent');
      return NextResponse.json(
        { success: false, saved: false, error: 'We cannot send reset links at the moment.' },
        { status: 503 }
      );
    }

    const user = await findUserByEmail(validation.data.email);
    if (user) {
      // A fault from here on is logged and never changes the answer.
      try {
        const emailResult = await sendPasswordResetEmail(
          user.email,
          generateResetToken(user),
          user.name || undefined,
          await getUserReturnOrigin(user)
        );
        if (!emailResult.success) {
          console.error('[reset-password] reset email NOT sent:', emailResult.error);
        }
      } catch (error) {
        console.error('[reset-password] reset email NOT sent:', error);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'If an account exists, we have asked for a reset link to be sent',
    });
  } catch (error) {
    console.error('Password reset request error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Reset password with token
export async function PUT(request: NextRequest) {
  try {
    // Rate limiting - prevent brute force password reset attempts
    const rateLimitResult = await authRateLimiter(request);
    if (rateLimitResult) return rateLimitResult;

    const body = await request.json();

    const validation = validateRequest(resetPasswordSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Validation failed',
          details: formatZodErrors(validation.errors)
        },
        { status: 400 }
      );
    }

    const { token, password } = validation.data;

    const userId = userIdInResetToken(token);
    const user = userId
      ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true, password: true } })
      : null;
    if (!user || !isResetTokenValid(token, user)) return linkNoLongerWorks();

    if (await isCurrentPassword(password, user.password)) {
      return NextResponse.json(
        { success: false, error: 'This is your password now. Please choose a different one.' },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(password);
    let changed: boolean;
    try {
      changed = await changePassword(user.id, newHash, user.password);
    } catch (error) {
      console.error('[reset-password] fault while changing the password:', error);
      const { saved: now } = await afterFailedWrite<{ password: string | null }>(() =>
        prisma.user.findUnique({ where: { id: user.id }, select: { password: true } })
      );
      if (!now || now.password === user.password) {
        return faultWhileSaving(now && false, 'Your password was not changed.');
      }
      // Another tab may have saved this same password. Its hash is different, so the password itself is compared.
      changed = await isCurrentPassword(password, now.password);
    }
    if (!changed) return linkNoLongerWorks();

    return NextResponse.json({
      success: true,
      message: 'Password reset successful',
    });
  } catch (error) {
    console.error('Password reset error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
