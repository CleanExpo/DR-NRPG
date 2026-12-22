import { NextRequest, NextResponse } from 'next/server';
import { getTenantDb } from '@/lib/get-tenant-db';
import { authenticateRequest, requireRole, unauthorizedRoleResponse } from '@/lib/auth-middleware';
import { handleValidationError, handleUnexpectedError } from '@/lib/api-errors';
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

    // The answers and the profile made from them are saved together or not at all, so "not saved" is always true (UNI-4253).
    const contractorPreferences = await db.$transaction(async (tx) => {
      const saved = await tx.contractorPreferences.upsert({
        where: { userId: user.id },
        update: {
          ...preferencesData,
          isOnboardingComplete: isOnboardingComplete ?? true,
        },
        create: {
          userId: user.id,
          ...preferencesData,
          isOnboardingComplete: isOnboardingComplete ?? true,
        },
      });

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

    return NextResponse.json({
      success: true,
      preferences: contractorPreferences
    });

  } catch (error) {
    if (error instanceof ZodError) {
      return handleValidationError(error);
    }
    console.error('[preferences] not saved', error);
    return NextResponse.json(
      { success: false, saved: false, error: 'Your answers were not saved.' },
      { status: 500 }
    );
  }
}
