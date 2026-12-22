/**
 * UNI-4253: every set-up question may be left blank, and the stored record then holds null. The dashboard crashed on it.
 */
import { PreferenceService, type UserPreferences } from '@/lib/preference-service';

it('a record with unanswered questions still gives recommendations', () => {
  const stored = {
    interests: [],
    serviceTypes: ['water-damage'],
    budgetRange: null,
    urgencyLevel: null,
    communicationStyle: null,
    isOnboardingComplete: true,
  } as unknown as UserPreferences;
  expect(() => PreferenceService.getPersonalizedRecommendations(stored)).not.toThrow();
  expect(PreferenceService.getPersonalizedCategories(stored).map((c) => c.id)).toContain('water-damage');
});
