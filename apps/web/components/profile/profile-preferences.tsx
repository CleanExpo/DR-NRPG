import UserPreferencesDisplay from './user-preferences-display';
import { Button } from '@/components/ui/button';

interface ProfilePreferencesProps {
  state: 'loading' | 'failed' | 'ready';
  /** The stored record, or null when the app said that there is none. */
  preferences: any;
  onRetry: () => void;
}

/** A read that failed is not an empty record: "nothing saved yet" is only said when the app said so (UNI-4253). */
export default function ProfilePreferences({ state, preferences, onRetry }: ProfilePreferencesProps) {
  if (state === 'loading') {
    return (
      <p role="status" className="text-gray-300">
        Loading your preferences...
      </p>
    );
  }
  if (state === 'failed') {
    return (
      <div role="alert" className="max-w-xl rounded-lg border border-red-300 bg-red-50 p-6 text-red-900">
        <p className="mb-4">We could not load your preferences. Nothing has been changed.</p>
        <Button onClick={onRetry} className="bg-blue-700 hover:bg-blue-800 text-white">
          Try again
        </Button>
      </div>
    );
  }
  return <UserPreferencesDisplay preferences={preferences} onEditPreferences={() => {}} />;
}
