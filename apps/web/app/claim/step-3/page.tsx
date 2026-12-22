// @ts-nocheck

/**
 * Claim Wizard - Step 3: Details & Insurance
 *
 * Final step in the AI-automated claim reporting wizard
 * Collects detailed damage information:
 * - Damage description
 * - Photo uploads (optional)
 * - Insurance information
 * - CAPTCHA verification
 * - Final submission
 */

'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronLeft, CheckCircle, AlertCircle } from 'lucide-react';

import { FormInput } from '@/src/design-system/components/Form/FormInput';
import { FormTextarea } from '@/src/design-system/components/Form/FormTextarea';
import { Button } from '@/src/design-system/components/Button/Button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CookieSettingsButton } from '@/components/analytics/CookieSettingsButton';
import { PageTransition } from '@/src/design-system/components/Layout/PageTransition';
import { HCaptcha } from '@/components/captcha/HCaptcha';
import { PhotoUpload, type UploadedPhoto } from '@/components/upload/PhotoUpload';

import {
  type DetailsInsuranceData,
  detailsInsuranceSchema,
  calculatePriority,
} from '@/lib/claim-wizard/types';
import {
  untilTold,
  updateClaimProgress,
  loadClaimProgress,
  claimOwner,
  clearClaimProgress,
  saveClaimReceipt,
} from '@/lib/claim-wizard/storage';
import { GA4_EVENTS, trackEventAndWait } from '@/lib/analytics';
import { refusalMessage, sendForm, waitMessage } from '@/lib/forms/send-form';

/** The answers of a claim as they are sent, to tell whether it is still the claim that was sent. */
const answersOf = (claim: ReturnType<typeof loadClaimProgress>) => {
  const details = detailsInsuranceSchema.safeParse(claim?.step3);
  return JSON.stringify([claim?.reference, claim?.step1, claim?.step2, details.success ? details.data : claim?.step3]);
};

export default function ClaimStep3Page() {
  const router = useRouter();
  const [isLoading, setIsLoading] = React.useState(false);
  const [uploadedPhotos, setUploadedPhotos] = React.useState<UploadedPhoto[]>([]);
  const [photosOnTheWay, setPhotosOnTheWay] = React.useState(false);
  const [captchaToken, setCaptchaToken] = React.useState<string>('');
  // DR-949: the widget used to render only after a submit click, but Submit is
  // disabled until a token exists, so it could never appear. It now renders up
  // front; if it cannot load, an in-flow fallback (retry / contact form) shows.
  const [captchaUnavailable, setCaptchaUnavailable] = React.useState(false);
  const [captchaAttempt, setCaptchaAttempt] = React.useState(0);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const sending = React.useRef(false);
  const problem = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (submitError) problem.current?.scrollIntoView({ block: 'center' });
  }, [submitError]);

  const open = React.useRef(false);
  React.useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  // Load existing progress
  const existingState = React.useMemo(() => loadClaimProgress(), []);

  // Redirect if previous steps not completed
  React.useEffect(() => {
    if (![1, 2].every((step) => existingState?.completedSteps?.includes(step))) {
      router.push('/claim/step-1');
    }
  }, [existingState, router]);

  const {
    register,
    handleSubmit,
    formState: { errors, isValid },
    watch,
    setValue,
    getValues,
  } = useForm<DetailsInsuranceData>({
    resolver: zodResolver(detailsInsuranceSchema),
    mode: 'onChange', // Validate as user types for real-time feedback
    defaultValues: existingState?.step3 || {
      damageDescription: '',
      hasInsurance: undefined,
      insuranceProvider: '',
      policyNumber: '',
      photoUrls: [],
    },
  });

  // Keep every answer as it is typed, so a refresh loses nothing.
  React.useEffect(() => {
    const { unsubscribe } = watch(() => updateClaimProgress({ step3: getValues() }));
    return unsubscribe;
  }, [watch, getValues]);

  // Photos added before a refresh are shown again, so adding one more does not replace them.
  React.useEffect(() => {
    const urls = existingState?.step3?.photoUrls ?? [];
    if (urls.length > 0)
      setUploadedPhotos(urls.map((url, index) => ({ url, name: `Photo ${index + 1}`, size: 0 })));
  }, [existingState]);

  const hasInsurance = watch('hasInsurance');
  const damageDescription = watch('damageDescription');

  // Handle photo changes from PhotoUpload component
  const handlePhotosChange = (photos: UploadedPhoto[]) => {
    setUploadedPhotos(photos);
    // Store URLs for form submission
    setValue('photoUrls', photos.map((p) => p.url));
  };

  // Handle CAPTCHA verification
  const handleCaptchaVerify = (token: string) => {
    setCaptchaToken(token);
    setCaptchaUnavailable(false);
  };

  // Handle CAPTCHA expiry
  const handleCaptchaExpire = () => {
    setCaptchaToken('');
  };

  // Handle CAPTCHA error
  const handleCaptchaError = (error: string) => {
    console.error('CAPTCHA error:', error);
    setCaptchaUnavailable(true);
  };

  // Remount the widget for another attempt
  const handleCaptchaRetry = () => {
    setCaptchaUnavailable(false);
    setCaptchaAttempt((n) => n + 1);
  };

  // A used or refused security check cannot be sent again, so every failed send asks for a new one.
  const newSecurityCheck = () => {
    setCaptchaToken('');
    setCaptchaAttempt((n) => n + 1);
  };

  const onSubmit = async (data: DetailsInsuranceData) => {
    // Never submit without a CAPTCHA token; the server verifies it as well
    if (!captchaToken || photosOnTheWay || sending.current) return;
    // The date may have been cleared on step 1 since that step was finished.
    if (Number.isNaN(new Date(existingState?.step1?.incidentDate ?? '').getTime())) {
      setSubmitError('Please go back to step 1 and tell us when this happened.');
      return;
    }
    sending.current = true;
    setIsLoading(true);
    setSubmitError(null);

    const state = updateClaimProgress({
      ...(existingState?.reference ? { reference: existingState.reference } : {}),
      step1: existingState!.step1!,
      step2: existingState!.step2!,
      step3: data,
    });
    const sender = claimOwner();
    const step1 = state.step1!;
    const outcome = await sendForm(
      '/api/public/claims/submit',
      {
        reference: state.reference,
        // The page asks in the person's own clock, so the zone has to go with it.
        step1: { ...step1, incidentDate: new Date(step1.incidentDate).toISOString() },
        step2: state.step2,
        step3: data,
        captchaToken,
      },
      (reply) => reply.claimId === state.reference,
    );

    if (outcome.kind === 'saved') {
      // The session may have ended while this was on its way, and the claim pages are asking who is here now.
      await untilTold();
      // They may have gone back and changed the claim. Then it stays. Sending it says that this one was already saved, with
      // its reference.
      if (answersOf(loadClaimProgress()) !== answersOf(state)) return;
      // Somebody may have signed in after this page was left. A visitor's claim goes, and they are shown nothing of it.
      const stillTheirs = open.current || claimOwner() === sender;
      if (stillTheirs) {
        saveClaimReceipt({
          reference: state.reference!,
          emailSent: outcome.data.emailSent === true,
          searchStarted: outcome.data.searchStarted === true,
        });
      }
      clearClaimProgress();

      // The claim is saved. Count it, then move on. The success page is not a
      // counted page, so the event is sent from here and given up to a second
      // to leave. Analytics can never fail the claim: the wait never rejects,
      // and it is caught here so it cannot reach the error handling below.
      const counted = trackEventAndWait(GA4_EVENTS.CLAIM_SUBMITTED, {
        event_category: 'Claim',
        claim_type: step1.disasterType,
        priority: calculatePriority(state),
      }).catch(() => {
        // Counting the claim is optional; the claim itself is already saved.
      });
      if (open.current) await counted;

      // On any other page they may be writing something else. The claim pages show the receipt when they come back.
      if (!stillTheirs || !(open.current || window.location.pathname.startsWith('/claim/'))) return;
      router.push(`/claim/success?claimId=${state.reference}`);
      return;
    }

    sending.current = false;
    setIsLoading(false);
    newSecurityCheck();
    const again = 'Your answers are still here. Complete the security check again and press Submit Claim.';
    setSubmitError(
      outcome.kind === 'refused'
        ? refusalMessage(outcome.data, 'Please check your answers and try again.')
        : outcome.kind === 'wait'
          ? waitMessage(outcome.minutes)
          : `We could not confirm that your claim arrived. ${again} The same claim is only ever saved once.`
    );
  };

  const handleBack = () => {
    updateClaimProgress({ step3: getValues(), currentStep: 2 });
    router.push('/claim/step-2');
  };

  return (
    <PageTransition variant="fadeInUp">
    <div className="min-h-screen bg-gray-50 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <h1 className="text-3xl font-bold text-gray-900">Report a Claim</h1>
            <div className="text-sm text-gray-700">Step 3 of 3</div>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div className="bg-dr-emergency h-2 rounded-full" style={{ width: '100%' }} />
          </div>
        </div>

        {/* Form */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-8">
          <h2 className="text-xl font-semibold text-gray-900 mb-6">
            Damage Details & Insurance
          </h2>

          <form onSubmit={handleSubmit(onSubmit)}>
            {/* Locked while sending, so what is on the screen is what was sent. */}
            <fieldset disabled={isLoading} className="space-y-6 min-w-0">
            {/* Damage Description */}
            <FormTextarea
              label="Describe the damage"
              placeholder="Please describe what happened and the extent of the damage. Include details like affected rooms, visible damage, and any immediate concerns..."
              error={errors.damageDescription?.message}
              helpText={`${damageDescription?.length || 0}/1000 characters (minimum 20)`}
              context="emergency"
              required
              showCharCount
              maxLength={1000}
              rows={6}
              {...register('damageDescription')}
            />

            {/* Photo Upload */}
            <div className="space-y-3">
              <label className="block text-base font-medium text-foreground">
                Upload Photos (Optional)
              </label>
              <p className="text-sm text-gray-700">
                Photos help contractors assess the damage faster. You can upload up to 5 photos.
              </p>

              <PhotoUpload
                photos={uploadedPhotos}
                onPhotosChange={handlePhotosChange}
                onUploadingChange={setPhotosOnTheWay}
                maxPhotos={5}
                folder="claims"
              />
            </div>

            {/* Insurance Information */}
            <div className="border-t border-gray-200 pt-6 mt-6">
              <h3 className="text-lg font-semibold text-gray-900 mb-4">
                Insurance Information
              </h3>

              {/* Has Insurance */}
              <div className="space-y-2 mb-6">
                <label className="block text-base font-medium text-foreground">
                  Do you have insurance? <span className="text-destructive ml-1">*</span>
                </label>
                <div className="space-y-3">
                  <label className="flex items-center space-x-3 p-4 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                    <input
                      type="radio"
                      value="yes"
                      className="h-5 w-5 text-dr-emergency focus:ring-dr-emergency"
                      {...register('hasInsurance')}
                    />
                    <span className="text-base">Yes, I have insurance</span>
                  </label>
                  <label className="flex items-center space-x-3 p-4 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
                    <input
                      type="radio"
                      value="no"
                      className="h-5 w-5 text-dr-emergency focus:ring-dr-emergency"
                      {...register('hasInsurance')}
                    />
                    <span className="text-base">No, I'll be paying directly</span>
                  </label>
                </div>
                {errors.hasInsurance && (
                  <p className="text-sm text-destructive font-medium" role="alert">
                    {errors.hasInsurance.message}
                  </p>
                )}
              </div>

              {/* Insurance Provider (conditional) */}
              {hasInsurance === 'yes' && (
                <div className="space-y-6">
                  <FormInput
                    type="text"
                    label="Insurance Provider"
                    placeholder="e.g., NRMA, Allianz, QBE"
                    error={errors.insuranceProvider?.message}
                    context="emergency"
                    required={hasInsurance === 'yes'}
                    id="insurance-provider"
                    {...register('insuranceProvider')}
                  />

                  <FormInput
                    type="text"
                    label="Policy Number (Optional)"
                    placeholder="Your policy number"
                    error={errors.policyNumber?.message}
                    helpText="This helps contractors process your claim faster"
                    context="emergency"
                    id="policy-number"
                    {...register('policyNumber')}
                  />
                </div>
              )}
            </div>

            {/* CAPTCHA Verification */}
            {!captchaToken && (
              <div className="border border-gray-300 rounded-lg p-6" data-testid="claim-captcha">
                <p className="text-sm text-gray-700 mb-4 text-center">
                  Please verify you're human before submitting
                </p>
                {captchaUnavailable && (
                  <Alert className="mb-4 border-red-600 bg-red-50" data-testid="claim-captcha-fallback">
                    <AlertCircle className="h-5 w-5 text-red-600" />
                    <AlertDescription className="text-red-900">
                      <p className="mb-3">
                        We couldn't load the security check, so your claim can't be submitted
                        yet. Please try the check again to submit your claim. If it still won't
                        load, our support team can help with the problem, but the contact form
                        does not submit your claim.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={handleCaptchaRetry}
                          className="underline font-medium"
                        >
                          Try the security check again
                        </button>
                        <Link href="/contact" className="underline font-medium">
                          Get help from support
                        </Link>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}
                <HCaptcha
                  key={captchaAttempt}
                  onVerify={handleCaptchaVerify}
                  onExpire={handleCaptchaExpire}
                  onError={handleCaptchaError}
                  theme="light"
                  size="normal"
                />
              </div>
            )}

            {/* CAPTCHA Verified */}
            {captchaToken && (
              <Alert className="border-green-600 bg-green-50">
                <CheckCircle className="h-5 w-5 text-green-600" />
                <AlertDescription className="text-green-900">
                  {!isValid
                    ? 'Security check complete. Some answers above still need your attention.'
                    : photosOnTheWay
                      ? 'Security check complete. Your photos are still being added.'
                      : 'Security check complete. You can now submit your claim.'}
                </AlertDescription>
              </Alert>
            )}

            {/* Beside the button that was pressed */}
            {submitError && (
              <div ref={problem}>
                <Alert className="border-red-600 bg-red-50">
                  <AlertCircle className="h-5 w-5 text-red-600" />
                  <AlertDescription className="text-red-900">
                    {submitError}{' '}
                    <Link href="/contact" className="underline font-medium">
                      Contact us
                    </Link>
                  </AlertDescription>
                </Alert>
              </div>
            )}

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
                disabled={isLoading || !isValid || !captchaToken || photosOnTheWay}
                title={!isValid ? 'Please fill in all required fields' : !captchaToken ? 'Please complete CAPTCHA verification' : photosOnTheWay ? 'Your photos are still being added' : ''}
              >
                {isLoading ? 'Submitting...' : 'Submit Claim'}
              </Button>
            </div>
            </fieldset>
          </form>
        </div>

        {/* Security Notice */}
        <div className="mt-6 text-center">
          <p className="text-sm text-gray-700">
            We share your claim only with contractors who may take your job.
          </p>
          {/* The claim pages have no site footer, so the cookie control sits here. */}
          <CookieSettingsButton className="text-sm text-gray-600 underline hover:text-gray-900 transition-colors focus-visible:ring-blue-700 focus-visible:ring-offset-white" />
        </div>
      </div>
    </div>
    </PageTransition>
  );
}
