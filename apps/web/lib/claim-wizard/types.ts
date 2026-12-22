/**
 * Claim Wizard Types & Validation Schemas
 *
 * Complete type definitions for the multi-step claim reporting wizard
 * with Zod validation schemas for strict type safety and runtime validation
 *
 * Updated: 2026-02-06 - Integrated Australian disaster types and regional risk assessment
 */

import { z } from 'zod';
import {
  getAustralianDisasterTypeOptions,
  australianDisasterTypeSchema,
  AUSTRALIAN_DISASTER_TYPES,
} from '@/lib/disaster-types/australian-disasters';
import { getStateFromPostcode } from '@/src/lib/validation/australia';
import { REFERENCE } from '@/lib/forms/send-form';

// ============================================================================
// Step 1: Triage (Emergency Assessment)
// ============================================================================

// Use Australian disaster types for claim intake
export const disasterTypes = getAustralianDisasterTypeOptions();

/**
 * An optional question left alone. The form hands over null for a radio group nobody touched and '' for a list left on
 * its first line. Read as answers, those are wrong, and Next stayed grey with no reason given (UNI-4253).
 */
const leftBlank = <T extends z.ZodTypeAny>(answer: T) =>
  z.preprocess((value) => (value === null || value === '' ? undefined : value), answer.optional());

/**
 * The page asks in the person's own clock, which the server cannot know: a time with no zone may look up to 14 hours
 * ahead of it. The page itself checks to the minute.
 */
const notInTheFuture = (value: string) => {
  const slack = typeof window === 'undefined' ? 14 * 60 * 60 * 1000 : 5 * 60 * 1000;
  return new Date(value).getTime() <= Date.now() + slack;
};

// Enhanced triage schema with Australian disaster types
export const triageSchema = z.object({
  disasterType: australianDisasterTypeSchema,
  incidentDate: z
    .string()
    .min(1, 'Please select when this happened')
    .refine((value) => !Number.isNaN(new Date(value).getTime()), 'Please select when this happened')
    .refine(notInTheFuture, 'This date is in the future. Please select when it happened'),
  isOngoing: z.enum(['yes', 'no'], { required_error: 'Please indicate if this is still happening' }),
  isEmergency: z.enum(['yes', 'no'], { required_error: 'Please indicate if anyone is in danger' }),

  // Optional: Regional risk questions (conditionally shown based on disaster type and location)
  inBushfireZone: leftBlank(z.enum(['yes', 'no', 'unsure'])),
  propertyBALRating: leftBlank(z.enum(['BAL-LOW', 'BAL-12.5', 'BAL-19', 'BAL-29', 'BAL-40', 'BAL-FZ', 'not-sure'])),
  propertyCycloneRating: leftBlank(z.enum(['C1', 'C2', 'C3', 'C4', 'not-sure'])),
  inFloodZone: leftBlank(z.enum(['yes', 'no', 'unsure'])),
});

export type TriageData = z.infer<typeof triageSchema>;

// ============================================================================
// Step 2: Location & Contact
// ============================================================================

export const locationContactSchema = z.object({
  propertyAddress: z.string().trim().min(5, 'Please enter your property address'),
  suburb: z.string().trim().min(2, 'Suburb is required'),
  postcode: z.string()
    .regex(/^\d{4}$/, 'Postcode must be 4 digits')
    .length(4, 'Postcode must be 4 digits')
    .refine((code) => getStateFromPostcode(code) !== null, 'We could not find that Australian postcode'),
  name: z.string().trim().min(2, 'Please enter your name'),
  phone: z.string()
    .regex(/^(?:\+61|0)[2-8](?:[ -]?[0-9]){8}$/, 'Please enter a valid Australian phone number')
    .transform((val) => val.replace(/\s|-/g, '')), // Normalize phone format
  email: z.string().email('Please enter a valid email address'),
});

export type LocationContactData = z.infer<typeof locationContactSchema>;

// ============================================================================
// Step 3: Details & Insurance
// ============================================================================

/** Only links from the photo store, with no spaces or line breaks: each is kept as one line of the claim's notes. */
export const PHOTO_LINK = /^https:\/\/res\.cloudinary\.com\/\S+$/;

export const detailsInsuranceSchema = z.object({
  damageDescription: z.string()
    .trim()
    .min(20, 'Please provide at least 20 characters describing the damage')
    .max(1000, 'Description must be less than 1000 characters'),
  hasInsurance: z.enum(['yes', 'no'], { required_error: 'Please indicate if you have insurance' }),
  insuranceProvider: z.string().trim().optional(),
  policyNumber: z.string().trim().optional(),
  photoUrls: z
    .array(z.string().regex(PHOTO_LINK, 'One of the photos could not be read. Please remove it and add it again'))
    .optional()
    .default([]),
}).refine(
  (data) => {
    // If has insurance, provider is required
    if (data.hasInsurance === 'yes' && !data.insuranceProvider) {
      return false;
    }
    return true;
  },
  {
    message: 'Insurance provider is required when you have insurance',
    path: ['insuranceProvider'],
  }
);

export type DetailsInsuranceData = z.infer<typeof detailsInsuranceSchema>;

// ============================================================================
// Complete Claim Data
// ============================================================================

export const completeClaimSchema = z.object({
  step1: triageSchema,
  step2: locationContactSchema,
  step3: detailsInsuranceSchema,
  captchaToken: z.string().min(1, 'CAPTCHA verification required'),
  reference: z.string().regex(REFERENCE).optional(),
});

export type CompleteClaimData = z.infer<typeof completeClaimSchema>;

// ============================================================================
// Form State & Storage
// ============================================================================

export interface ClaimFormState {
  /** Made on this device and used as the saved claim's id, so one claim sent twice is saved once. */
  reference?: string;
  step1?: TriageData;
  step2?: LocationContactData;
  step3?: DetailsInsuranceData;
  currentStep: number;
  completedSteps: number[];
  startedAt: string;
  lastUpdatedAt: string;
}

export const STORAGE_KEY = 'nrpg-claim-wizard-state';
export const STORAGE_VERSION = '1.0.0';

// ============================================================================
// API Response Types
// ============================================================================

export interface ClaimSubmissionResponse {
  success: boolean;
  claimId?: string;
  message: string;
  estimatedContractorCalls?: number;
  estimatedResponseTime?: string;
}

export interface GeoLocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

// ============================================================================
// Priority Calculation
// ============================================================================

export type ClaimPriority = 'critical' | 'urgent' | 'high' | 'medium';

export function calculatePriority(data: Partial<ClaimFormState>): ClaimPriority {
  // Critical: Anyone in danger
  if (data.step1?.isEmergency === 'yes') return 'critical';

  // Critical: Life-threatening disasters
  const criticalDisasters = ['bushfire', 'cyclone', 'flood'];
  if (data.step1?.disasterType && criticalDisasters.includes(data.step1.disasterType)) {
    return 'critical';
  }

  // Urgent: Ongoing damage
  if (data.step1?.isOngoing === 'yes') return 'urgent';

  // High priority: Severe disaster types
  const severeDamageTypes = ['house-fire', 'smoke-damage', 'sewage-backup', 'biohazard', 'structural-damage'];
  if (data.step1?.disasterType && severeDamageTypes.includes(data.step1.disasterType)) {
    return 'high';
  }

  // High priority: In high-risk zones
  if (data.step1?.inBushfireZone === 'yes' || data.step1?.inFloodZone === 'yes') {
    return 'high';
  }

  return 'medium';
}

/**
 * Get disaster type details for enhanced processing
 */
export function getDisasterTypeDetails(disasterType: string) {
  return AUSTRALIAN_DISASTER_TYPES[disasterType] || null;
}
