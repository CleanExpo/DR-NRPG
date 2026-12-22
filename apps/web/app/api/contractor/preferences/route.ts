import { NextRequest, NextResponse } from 'next/server';
import { getTenantDb } from '@/lib/get-tenant-db';
import { authenticateRequest, requireRole, unauthorizedRoleResponse } from '@/lib/auth-middleware';
import { handleValidationError, handleUnexpectedError } from '@/lib/api-errors';
import { afterFailedWrite, faultWhileSaving } from '@/lib/forms/after-failed-write';
import { otherAccount } from '@/lib/forms/for-account';
import { changedSince, ChangedSince, saveAnswers } from '@/lib/forms/save-answers';
import { OPENED_VERSION } from '@/lib/forms/send-form';
import { sameLists } from '@/lib/forms/same-answers';
import { z, ZodError } from 'zod';

export const dynamic = 'force-dynamic';

function mapAvailabilityStatus(availability: string): 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE' {
  const mapping: Record<string, 'AVAILABLE' | 'BUSY' | 'UNAVAILABLE'> = {
    'business-hours': 'AVAILABLE',
    'available': 'AVAILABLE',
    'busy': 'BUSY',
    'unavailable': 'UNAVAILABLE'
  };
  return mapping[availability] || 'AVAILABLE';
}

/** The least number of years each experience choice stands for. */
const YEARS: Record<string, number> = { entry: 0, intermediate: 2, experienced: 5, expert: 10 };

const contractorPreferencesSchema = z.object({
  serviceCategories: z.array(z.string()).optional(),
  locations: z.array(z.string()).optional(),
  experience: z.string().optional(),
  expertise: z.array(z.string()).optional(),
  background: z.string().optional(),
  hourlyRate: z.string().optional(),
  availability: z.string().optional(),
  maxDistance: z.string().optional(),
  isOnboardingComplete: z.boolean().optional(),
}).passthrough();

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
    
    // Get tenant-scoped database client
    const db = getTenantDb(authResult.context);

    // Check role
    if (!requireRole(user, ['CONTRACTOR', 'ADMIN'])) {
      return unauthorizedRoleResponse(['CONTRACTOR', 'ADMIN']);
    }

    const preferences = await db.contractorPreferences.findUnique({
      where: { userId: user.id }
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
    
    // Get tenant-scoped database client
    const db = getTenantDb(authResult.context);

    // Check role
    if (!requireRole(user, ['CONTRACTOR', 'ADMIN'])) {
      return unauthorizedRoleResponse(['CONTRACTOR', 'ADMIN']);
    }

    const body = await request.json();
    const preferences = contractorPreferencesSchema.parse(body);

    // Extract isOnboardingComplete from the body
    const { isOnboardingComplete, ...preferencesData } = preferences;

    // The answers and the profile made from them are saved together or not at all (UNI-4253).
    const answers = { ...preferencesData, isOnboardingComplete: isOnboardingComplete ?? true };
    const save = () => db.$transaction(async (tx) => {
      const saved = await saveAnswers(tx.contractorPreferences, user.id, answers, request.headers.get(OPENED_VERSION));

      // If onboarding is completed, also create a basic contractor profile
      if (isOnboardingComplete && !(await tx.contractorProfile.findUnique({ where: { userId: user.id } }))) {
        await tx.contractorProfile.create({
          data: {
            userId: user.id,
            businessName: user.name || 'Contractor Business',
            phone: '',
            address: '',
            city: '',
            state: '',
            zipCode: '',
            services: preferencesData.serviceCategories || [],
            serviceAreas: preferencesData.locations || [],
            hourlyRate: preferencesData.hourlyRate ? parseFloat(preferencesData.hourlyRate) : 0,
            experience: YEARS[preferencesData.experience ?? ''] ?? 0,
            bio: preferencesData.background || '',
            availability: mapAvailabilityStatus(preferencesData.availability || 'available'),
            isVerified: false,
          },
        });
      }
      return saved;
    });
    let contractorPreferences;
    try {
      contractorPreferences = await save();
    } catch (error) {
      if (error instanceof ChangedSince) return changedSince();
      console.error('[preferences] fault while saving', error);
      const saved = await afterFailedWrite(async () => {
        const kept = await db.contractorPreferences.findUnique({ where: { userId: user.id } });
        const profile = !isOnboardingComplete || (await db.contractorProfile.findUnique({ where: { userId: user.id } }));
        return kept && profile && sameLists(answers, kept) ? kept : null;
      });
      if (!saved) return faultWhileSaving();
      contractorPreferences = saved;
    }

    return NextResponse.json({
      success: true,
      preferences: contractorPreferences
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
