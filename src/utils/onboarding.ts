import {
  DEFAULT_ONBOARDING_STATE,
  type SyncedOnboardingState,
} from '../types/finance';

const ONBOARDING_STORAGE_PREFIX = 'kaudal_onboarding_v1_';

function getStorageKey(userId: string): string {
  return `${ONBOARDING_STORAGE_PREFIX}${userId}`;
}

export function loadLocalOnboardingState(
  userId: string | null | undefined,
): SyncedOnboardingState | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncedOnboardingState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      tourCompleted: Boolean(parsed.tourCompleted),
      checklistDismissed: Boolean(parsed.checklistDismissed),
      visitedAccounts: Boolean(parsed.visitedAccounts),
      visitedAnalyst: Boolean(parsed.visitedAnalyst),
    };
  } catch {
    return null;
  }
}

export function saveLocalOnboardingState(
  userId: string | null | undefined,
  state: SyncedOnboardingState,
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function areOnboardingStatesEqual(
  a: SyncedOnboardingState,
  b: SyncedOnboardingState,
): boolean {
  return (
    a.tourCompleted === b.tourCompleted &&
    a.checklistDismissed === b.checklistDismissed &&
    a.visitedAccounts === b.visitedAccounts &&
    a.visitedAnalyst === b.visitedAnalyst
  );
}

export function resolveInitialOnboardingState(
  userId: string | null | undefined,
  cloudState?: SyncedOnboardingState,
): SyncedOnboardingState {
  if (cloudState) return cloudState;
  const local = loadLocalOnboardingState(userId);
  if (local) return local;
  return { ...DEFAULT_ONBOARDING_STATE };
}
