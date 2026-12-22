// @ts-nocheck

/**
 * Claim Wizard - Step 2: Location & Contact
 *
 * Second step in the AI-automated claim reporting wizard
 * Collects contact and location information:
 * - Property address
 * - Suburb and postcode
 * - Name, phone, email
 */

'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronRight, ChevronLeft } from 'lucide-react';

import { FormInput } from '@/src/design-system/components/Form/FormInput';
import { Button } from '@/src/design-system/components/Button/Button';
import { CookieSettingsButton } from '@/components/analytics/CookieSettingsButton';
import { PageTransition } from '@/src/design-system/components/Layout/PageTransition';

import {
  type LocationContactData,
  locationContactSchema,
} from '@/lib/claim-wizard/types';
import {
  updateClaimProgress,
  loadClaimProgress,
} from '@/lib/claim-wizard/storage';

export default function ClaimStep2Page() {
  const router = useRouter();
  const [isLoading, setIsLoading] = React.useState(false);

  // Load existing progress
  const existingState = React.useMemo(() => loadClaimProgress(), []);

  // Redirect if step 1 not completed
  React.useEffect(() => {
    if (!existingState?.completedSteps?.includes(1)) {
      router.push('/claim/step-1');
    }
  }, [existingState, router]);

  const {
    register,
    handleSubmit,
    formState: { errors, isValid },
    watch,
    getValues,
  } = useForm<LocationContactData>({
    resolver: zodResolver(locationContactSchema),
    mode: 'onChange', // Changed from 'onBlur' to validate as user types
    defaultValues: existingState?.step2 || {
      propertyAddress: '',
      suburb: '',
      postcode: '',
      name: '',
      phone: '',
      email: '',
    },
  });

  // Keep every answer as it is typed, so a refresh loses nothing.
  React.useEffect(() => {
    const { unsubscribe } = watch(() => updateClaimProgress({ step2: getValues() }));
    return unsubscribe;
  }, [watch, getValues]);

  const onSubmit = (data: LocationContactData) => {
    setIsLoading(true);
    updateClaimProgress({ step2: data, currentStep: 3, completedSteps: [1, 2] });
    router.push('/claim/step-3');
  };

  const handleBack = () => {
    updateClaimProgress({ step2: getValues(), currentStep: 1 });
    router.push('/claim/step-1');
  };

  return (
    <PageTransition variant="fadeInUp">
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-3xl font-bold text-gray-900">Report a Claim</h1>
            <div className="text-sm text-gray-700">Step 2 of 3</div>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div className="bg-dr-emergency h-2 rounded-full" style={{ width: '66%' }} />
          </div>
        </div>

        {/* Form */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">
            Location & Contact Information
          </h2>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            {/* Property Address */}
            <FormInput
              type="text"
              label="Property Address"
              placeholder="123 Main Street"
              error={errors.propertyAddress?.message}
              helpText="Street address where the damage occurred"
              context="emergency"
              required
              id="property-address"
              {...register('propertyAddress')}
            />

            {/* Suburb */}
            <FormInput
              type="text"
              label="Suburb"
              placeholder="Sydney"
              error={errors.suburb?.message}
              context="emergency"
              required
              id="suburb"
              {...register('suburb')}
            />

            {/* Postcode */}
            <FormInput
              type="text"
              label="Postcode"
              placeholder="2000"
              error={errors.postcode?.message}
              helpText="4-digit Australian postcode"
              context="emergency"
              required
              maxLength={4}
              id="postcode"
              {...register('postcode')}
            />

            <div className="border-t border-gray-200 pt-6 mt-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Your Contact Information
              </h3>

              {/* Name */}
              <div className="space-y-6">
                <FormInput
                  type="text"
                  label="Full Name"
                  placeholder="John Smith"
                  error={errors.name?.message}
                  context="emergency"
                  required
                  id="name"
                  {...register('name')}
                />

                {/* Phone */}
                <FormInput
                  type="tel"
                  label="Phone Number"
                  placeholder="0412 345 678"
                  error={errors.phone?.message}
                  helpText="Australian mobile or landline number"
                  context="emergency"
                  required
                  id="phone"
                  {...register('phone')}
                />

                {/* Email */}
                <FormInput
                  type="email"
                  label="Email Address"
                  placeholder="john@example.com"
                  error={errors.email?.message}
                  helpText="We send your claim reference to this address"
                  context="emergency"
                  required
                  id="email"
                  {...register('email')}
                />
              </div>
            </div>

            {/* Navigation */}
            <div className="flex justify-between pt-6 border-t border-gray-200">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={handleBack}
                icon={<ChevronLeft className="h-5 w-5" />}
                iconPosition="left"
              >
                Back
              </Button>

              <Button
                type="submit"
                variant="emergency-primary"
                size="crisis"
                loading={isLoading}
                disabled={isLoading || !isValid}
                icon={<ChevronRight className="h-5 w-5" />}
                iconPosition="right"
                title={!isValid ? 'Please fill in all required fields' : ''}
              >
                {isLoading ? 'Processing...' : 'Next: Damage Details'}
              </Button>
            </div>
          </form>
        </div>

        {/* Privacy Notice */}
        <div className="mt-6 text-center">
          <p className="text-sm text-gray-700">
            We share your details only with contractors who may take your job.
          </p>
          {/* The claim pages have no site footer, so the cookie control sits here. */}
          <CookieSettingsButton className="text-sm text-gray-600 underline hover:text-gray-900 transition-colors focus-visible:ring-blue-700 focus-visible:ring-offset-white" />
        </div>
      </div>
    </div>
    </PageTransition>
  );
}
