/**
 * Public API - Claim Submission Endpoint
 *
 * Handles AI-automated claim intake with:
 * - Rate limiting (prevent spam)
 * - CAPTCHA verification
 * - Data validation
 * - Priority calculation
 * - AI-powered contractor matching (background job)
 * - Email notifications
 */

import { NextRequest, NextResponse } from 'next/server';
import { getClientIp } from '@/lib/net/client-ip';
import { z } from 'zod';
import type { PublicClaim } from '@prisma/client';
import { basePrisma } from '@/lib/prisma';
import {
  completeClaimSchema,
  calculatePriority,
  getDisasterTypeDetails,
  type ClaimPriority,
} from '@/lib/claim-wizard/types';
import { verifyCaptcha } from '@/lib/services/captcha.service';
import { sendClaimSubmissionConfirmationEmail } from '@/lib/email/client-notifications';
import { createJob } from '@/lib/queue/background-jobs';
import { getStateFromPostcode } from '@/src/lib/validation/australia';
import { getRequiredCerts } from '@/lib/claim-wizard/cert-requirements';
import { afterFailedWrite, faultWhileSaving } from '@/lib/forms/after-failed-write';
import { sameAnswers } from '@/lib/forms/same-answers';
import { newReference } from '@/lib/forms/send-form';

// Rate limiting storage (in-memory for demo, use Redis in production)
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

const RATE_LIMIT_WINDOW = 60 * 60 * 1000; // 1 hour
const RATE_LIMIT_MAX_REQUESTS = 5; // Max 5 claims per hour per IP

// ============================================================================
// Rate Limiting
// ============================================================================

function getRateLimitKey(request: NextRequest): string {
  return `claim_submit_${getClientIp(request)}`;
}

function savedInLastHour(key: string): number {
  const record = rateLimitStore.get(key);
  return record && Date.now() <= record.resetAt ? record.count : 0;
}

/** Counts saved claims only. A refused security check or a typing mistake does not use one up (UNI-4253). */
function countSavedClaim(key: string): void {
  if (savedInLastHour(key) > 0) rateLimitStore.get(key)!.count++;
  else rateLimitStore.set(key, { count: 1, resetAt: Date.now() + RATE_LIMIT_WINDOW });
}

/** Photos and zone answers have no column of their own, so they are kept in the claim's notes for whoever reads it. */
function claimNotes({ step1, step3 }: z.infer<typeof completeClaimSchema>): string | null {
  const lines = [
    step1.inFloodZone && `In a flood zone: ${step1.inFloodZone}`,
    step1.inBushfireZone && `In a bushfire zone: ${step1.inBushfireZone}`,
    step1.propertyBALRating && `Bushfire attack level: ${step1.propertyBALRating}`,
    step1.propertyCycloneRating && `Cyclone rating: ${step1.propertyCycloneRating}`,
    ...step3.photoUrls.map((url) => `Photo: ${url}`),
  ].filter(Boolean);
  return lines.length > 0 ? lines.join('\n') : null;
}

// Note: CAPTCHA verification is now handled by the captcha.service.ts
// The verifyCaptcha function is imported from there and handles:
// - Production: Always requires valid hCaptcha token
// - Development: Uses hCaptcha if configured, otherwise logs warning
// - Testing: Allows test tokens only in test environment

/** One row for each priority, so a new priority cannot be forgotten in one place (UNI-4253). Lower goes first. */
const CLAIM_URGENCY: Record<ClaimPriority, { queue: number; urgency: 'emergency' | 'urgent' | 'standard' }> = {
  critical: { queue: 1, urgency: 'emergency' },
  urgent: { queue: 2, urgency: 'urgent' },
  high: { queue: 3, urgency: 'urgent' },
  medium: { queue: 5, urgency: 'standard' },
};

/** Has a search been queued for this claim, and has it not failed for good? */
async function searchQueued(claimId: string): Promise<boolean | null> {
  const job = await basePrisma.backgroundJob.findFirst({
    where: { claimId, jobType: 'CONTRACTOR_MATCHING' },
    orderBy: { createdAt: 'desc' },
    select: { status: true },
  });
  return job && job.status !== 'FAILED';
}

async function startSearch(
  claim: { id: string; status: string; suburb: string; postcode: string; hasInsurance: boolean; tenantId: string | null },
  serviceType: string,
  { queue, urgency }: (typeof CLAIM_URGENCY)[ClaimPriority]
): Promise<boolean> {
  try {
    // A claim that has moved on is past its first search. Sending the form again must not start another.
    if (claim.status !== 'PENDING') return claim.status !== 'CANCELLED';
    const queued = await searchQueued(claim.id);
    if (queued !== null) return queued;
    // The job's id comes from the claim, so two sends at the same moment can only ever queue one search.
    // No initiatedBy: that column must name a real user, and a guest is not one (UNI-4253).
    const job = await createJob(
      'CONTRACTOR_MATCHING',
      {
        claimId: claim.id,
        criteria: {
          serviceType,
          location: {
            state: getStateFromPostcode(claim.postcode),
            suburb: claim.suburb,
            postcode: claim.postcode,
          },
          urgency,
          specialRequirements: claim.hasInsurance ? ['insurance'] : [],
        },
      },
      { id: `search-${claim.id}`, priority: queue, claimId: claim.id, tenantId: claim.tenantId || undefined }
    );
    if (job.success || (await searchQueued(claim.id))) return true;
    console.error('[claim] search for contractors NOT started for claim', claim.id);
    return false;
  } catch (error) {
    console.error('[claim] search for contractors NOT started for claim', claim.id, error);
    return false;
  }
}

// ============================================================================
// Claim Submission Handler
// ============================================================================

export async function POST(request: NextRequest) {
  try {
    // 1. Rate Limiting
    const rateLimitKey = getRateLimitKey(request);
    if (savedInLastHour(rateLimitKey) >= RATE_LIMIT_MAX_REQUESTS) {
      return NextResponse.json(
        {
          success: false,
          error: 'Too many claim submissions. Please try again later.',
          retryAfter: 3600, // seconds
        },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': RATE_LIMIT_MAX_REQUESTS.toString(),
            'X-RateLimit-Remaining': '0',
            'Retry-After': '3600',
          },
        }
      );
    }

    // 2. Parse and validate request body
    const body = await request.json().catch(() => null);

    let validatedData;
    try {
      validatedData = completeClaimSchema.parse(body);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return NextResponse.json(
          {
            success: false,
            error: 'Please check your answers and try again.',
            details: error.errors,
          },
          { status: 400 }
        );
      }
      throw error;
    }

    // 3. Verify CAPTCHA
    const captchaValid = await verifyCaptcha(validatedData.captchaToken);
    if (!captchaValid) {
      return NextResponse.json(
        {
          success: false,
          error: 'The security check did not pass. Please complete it again and press Submit Claim.',
        },
        { status: 400 }
      );
    }

    // 4. Calculate priority
    const priority = calculatePriority({
      step1: validatedData.step1,
      step2: validatedData.step2,
      step3: validatedData.step3,
      currentStep: 3,
      completedSteps: [1, 2, 3],
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
    });

    // 5. Save the claim. The page makes the reference and it is the record's own id, so the reference a person is given
    // always finds their claim, and the same claim sent again after a lost reply is saved once (UNI-4253).
    const { step1, step2, step3 } = validatedData;
    const claimId = validatedData.reference ?? newReference();
    // Everything the person told us. A claim sent again is the same claim only when all of this is the same.
    const answers = {
      // Client Information
      clientName: step2.name,
      clientEmail: step2.email,
      clientPhone: step2.phone,
      propertyAddress: step2.propertyAddress,
      suburb: step2.suburb,
      postcode: step2.postcode,

      // Incident Details
      disasterType: step1.disasterType,
      incidentDate: new Date(step1.incidentDate),
      isOngoing: step1.isOngoing === 'yes',
      isEmergency: step1.isEmergency === 'yes',

      // Damage Details
      damageDescription: step3.damageDescription,
      hasInsurance: step3.hasInsurance === 'yes',
      // The page hides these when the answer is no, but may still hold what was typed before.
      insuranceProvider: (step3.hasInsurance === 'yes' && step3.insuranceProvider) || null,
      policyNumber: (step3.hasInsurance === 'yes' && step3.policyNumber) || null,
      notes: claimNotes(validatedData),
    };
    const findClaim = () => basePrisma.publicClaim.findUnique({ where: { id: claimId } });
    let savedClaim: PublicClaim | null = null;
    let stored: PublicClaim | null = null;
    try {
      stored = await findClaim();
      if (!stored) {
        savedClaim = await basePrisma.publicClaim.create({
          data: {
            id: claimId,
            ...answers,
            requiredIICRCCerts: getRequiredCerts(step1.disasterType),

            // Assessment
            priority: priority.charAt(0).toUpperCase() + priority.slice(1), // Convert to Title Case
            status: 'PENDING',
          },
        });
        countSavedClaim(rateLimitKey);
      }
    } catch (dbError) {
      console.error('Database error saving claim:', dbError);
      // Also when the same claim was sent twice at once and the other send was first.
      const { saved } = await afterFailedWrite<PublicClaim>(findClaim);
      if (!saved) return faultWhileSaving(saved, 'Your claim was not saved.');
      stored = saved;
    }
    if (stored && !sameAnswers(answers, stored)) {
      return NextResponse.json(
        {
          success: false,
          error: `We already have this claim, saved with your earlier answers. Your reference is ${claimId}. To correct it, send us the reference from our contact page.`,
        },
        { status: 409 }
      );
    }
    savedClaim = savedClaim ?? stored!;

    // 6. Queue the search for contractors, once per claim. The claim is safe by now, so a fault here is reported to the
    // page as "not started" and never as a lost claim.
    const urgency = CLAIM_URGENCY[priority];
    const searchStarted = await startSearch(savedClaim, step1.disasterType, urgency);

    // 7. Email the reference. The page says an email was sent only when the mail service took it.
    const email = await sendClaimSubmissionConfirmationEmail({
      clientName: step2.name,
      email: step2.email,
      claimId,
      damageType: getDisasterTypeDetails(step1.disasterType)?.label ?? step1.disasterType,
      propertyAddress: `${step2.propertyAddress}, ${step2.suburb} ${step2.postcode}`,
      priority,
      searchStarted,
    }).catch(() => ({ success: false }));
    if (!email.success) console.error('[claim] confirmation email not sent for claim', claimId);

    return NextResponse.json(
      { success: true, claimId, emailSent: email.success, searchStarted },
      { status: 201 }
    );
  } catch (error) {
    console.error('Claim submission error:', error);

    return NextResponse.json(
      {
        success: false,
        error: 'We could not finish sending your claim.',
      },
      { status: 500 }
    );
  }
}

// ============================================================================
// OPTIONS Handler (CORS)
// ============================================================================

export async function OPTIONS() {
  return NextResponse.json(
    {},
    {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    }
  );
}
