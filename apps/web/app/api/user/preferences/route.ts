import { NextRequest, NextResponse } from 'next/server';

// Force dynamic rendering for this route (uses request.headers)
export const dynamic = 'force-dynamic';

import { prisma } from '@/lib/prisma';
import { authenticateRequest } from '@/lib/auth-middleware';
import { handleUnexpectedError, handleValidationError } from '@/lib/api-errors';
import { afterFailedWrite, faultWhileSaving } from '@/lib/forms/after-failed-write';
import { otherAccount } from '@/lib/forms/for-account';
import { changedSince, ChangedSince, saveAnswers } from '@/lib/forms/save-answers';
import { OPENED_VERSION } from '@/lib/forms/send-form';
import { sameLists } from '@/lib/forms/same-answers';
import { z, ZodError } from 'zod';

const preferencesSchema = z.object({
  interests: z.array(z.string()).optional(),
  serviceTypes: z.array(z.string()).optional(),
  budgetRange: z.string().optional(),
  urgencyLevel: z.string().optional(),
  communicationStyle: z.string().optional(),
  notificationSettings: z.any().optional(),
  dashboardLayout: z.any().optional(),
  themePreferences: z.any().optional(),
  selectedCategories: z.array(z.string()).optional(),
  selectedServices: z.array(z.string()).optional(),
  selectedTheme: z.string().optional(),
  brandingColor: z.string().optional(),
  isOnboardingComplete: z.boolean().optional(),
}).passthrough(); // Allow additional fields

export async function GET(request: NextRequest) {
  try {
    // Authenticate request
    const authResult = await authenticateRequest(request);
    if (!authResult.success) {
      return authResult.response;
    }

    const { user } = authResult.context;
    const refusal = otherAccount(request, user.id);
    if (refusal) return refusal;

    const preferences = await prisma.userPreferences.findUnique({
      where: { userId: user.id },
    });

    return NextResponse.json(preferences || null);
  } catch (error) {
    return handleUnexpectedError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    // Authenticate request
    const authResult = await authenticateRequest(request);
    if (!authResult.success) {
      return authResult.response;
    }

    const { user } = authResult.context;
    const refusal = otherAccount(request, user.id);
    if (refusal) return refusal;

    const body = await request.json();
    const preferences = preferencesSchema.parse(body);

    // Extract isOnboardingComplete from the body
    const { isOnboardingComplete, ...preferencesData } = preferences;

    // Upsert user preferences
    const answers = { ...preferencesData, isOnboardingComplete: isOnboardingComplete ?? true };
    let userPreferences;
    try {
      userPreferences = await saveAnswers(prisma.userPreferences, user.id, answers, request.headers.get(OPENED_VERSION));
    } catch (error) {
      if (error instanceof ChangedSince) return changedSince();
      console.error('[preferences] fault while saving', error);
      const saved = await afterFailedWrite(async () => {
        const kept = await prisma.userPreferences.findUnique({ where: { userId: user.id } });
        return kept && sameLists(answers, kept) ? kept : null;
      });
      if (!saved) return faultWhileSaving();
      userPreferences = saved;
    }

    return NextResponse.json({
      success: true,
      preferences: userPreferences,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return handleValidationError(error);
    }
    // Nobody has looked at what is stored, and an earlier send may have saved these answers.
    console.error('[preferences] fault before saving', error);
    return faultWhileSaving();
  }
}
