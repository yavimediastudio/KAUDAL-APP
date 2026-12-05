import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ACCOUNT_BRAND_MAP,
  ACCOUNT_KIND_MAP,
  DEFAULT_CATEGORIES,
  DEFAULT_EUR_TO_COP_RATE,
  DEFAULT_USD_TO_COP_RATE,
  SCHEMA_LIMITS,
  VALID_ACCOUNT_BRAND_KEYS,
  VALID_CONSOLIDATION_GROUPS,
  VALID_RECURRING_FREQUENCIES,
  VALID_RECURRING_SECTIONS,
  VALID_SUMMARY_BLOCK_IDS,
  detectBrandKeyFromText,
  inferDefaultConsolidationGroup,
  normalizeHexColor,
  type AccentTheme,
  type AccountBrandKey,
  type AccountCurrency,
  type AccountKind,
  type AutoCategorizationRule,
  type AutoRuleInput,
  type AutoRuleMatchType,
  type BalanceUpdateLog,
  type BalanceUpdateSource,
  type Category,
  type CategoryBudget,
  type CategoryBudgetInput,
  type CategoryColorToken,
  type CategoryInput,
  type ConsolidationGroup,
  type Debt,
  type DebtInput,
  type DebtPayment,
  type DebtPaymentInput,
  type DebtStatus,
  type FinancialAccount,
  type FinancialAccountInput,
  type FlowType,
  type Receivable,
  type ReceivableCollectionInput,
  type ReceivableInput,
  type ReceivableKind,
  type ReceivableStatus,
  type ReceiptCapture,
  type ReceiptCaptureInput,
  type ReceiptCaptureKind,
  type RecurringExpense,
  type RecurringExpenseInput,
  type RecurringFrequency,
  type RecurringSection,
  type SavingsGoal,
  type SavingsGoalInput,
  type SavingsGoalStatus,
  type SecondaryCurrency,
  type SummaryBlockId,
  type SyncedAlertLeadDays,
  type SyncedAlertPreferences,
  type SyncedOnboardingState,
  type SyncedSummaryLayout,
  type SyncedTaxPreferences,
  type TaxpayerProfileType,
  type ThemeMode,
  type Transaction,
  type TransactionInput,
  type TransactionType,
  type UiDensity,
  type UserProfile,
  type UserProfilePreferencesInput,
  type WeekStartDay,
} from '../types/finance';
import {
  applyBalanceDelta,
  collectTransactionAccountDeltas,
  computeTransactionAccountDelta,
  getTodayDateKey,
  isLiabilityKind,
  isLiveCryptoAccount,
  toCOP,
} from '../utils/format';
import {
  computePendingInterestsForAccounts,
  type PendingAccountInterest,
} from '../utils/interestAccrual';
import type { KaudalFullBackupPayload } from '../utils/fullBackup';

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  return null;
}

function sanitizeDisplayName(raw: string | null | undefined): string {
  const cleaned = (raw ?? '').trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
  return cleaned.length >= SCHEMA_LIMITS.DISPLAY_NAME_MIN ? cleaned : 'Usuario';
}

function sanitizeCategoryName(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
}

function sanitizeDescription(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.DESCRIPTION_MAX);
}

function sanitizeNotes(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.NOTES_MAX);
}

function sanitizeAccountName(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.ACCOUNT_NAME_MAX);
}

function sanitizeAccountInstitution(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.ACCOUNT_INSTITUTION_MAX);
}

function sanitizeAccountNotes(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.ACCOUNT_NOTES_MAX);
}

function sanitizeDebtTitle(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.DEBT_TITLE_MAX);
}

function sanitizeCreditor(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.DEBT_CREDITOR_MAX);
}

function sanitizePaymentNotes(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.DEBT_PAYMENT_NOTES_MAX);
}

export function sanitizeTags(raw?: string[]): string[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of raw) {
    if (clean.length >= SCHEMA_LIMITS.TAG_MAX_COUNT) break;
    const stripped = String(item ?? '')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]/g, '')
      .slice(0, SCHEMA_LIMITS.TAG_MAX_LENGTH);
    if (!stripped || !SCHEMA_LIMITS.TAG_REGEX.test(stripped)) continue;
    const key = stripped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(stripped);
  }
  return clean;
}

function normalizeAccountNumber(
  value: number,
  currency: AccountCurrency,
): number {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  return currency === 'USD' ? Math.round(safe * 100) / 100 : Math.round(safe);
}

function sanitizeCryptoSymbol(raw: string | undefined | null): string {
  const cleaned = (raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, SCHEMA_LIMITS.CRYPTO_SYMBOL_MAX);
  return SCHEMA_LIMITS.CRYPTO_SYMBOL_REGEX.test(cleaned) ? cleaned : '';
}

function normalizeCryptoQuantity(value: number): number {
  const safe = Number.isFinite(value) && value >= 0 ? value : 0;
  if (safe >= 1_000_000) return Math.round(safe * 100) / 100;
  if (safe >= 1_000) return Math.round(safe * 10_000) / 10_000;
  return Math.round(safe * 100_000_000) / 100_000_000;
}

function normalizeRatePercent(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(100, Math.round(num * 100) / 100);
}

function normalizeCardDay(value: unknown): number {
  const num = Math.round(Number(value));
  if (!Number.isFinite(num) || num < 1 || num > 31) return 0;
  return num;
}

function normalizeConsolidationGroup(
  raw: unknown,
  kind: AccountKind,
  brandKey: AccountBrandKey,
  institution: string,
  name: string,
): ConsolidationGroup {
  if (isLiabilityKind(kind)) return '';
  if (kind === 'crypto') return 'crypto';
  if (
    typeof raw === 'string' &&
    VALID_CONSOLIDATION_GROUPS.has(raw) &&
    (raw === 'savings' || raw === 'liquidity' || raw === 'investment')
  ) {
    return raw;
  }
  return inferDefaultConsolidationGroup(kind, brandKey, institution, name);
}

// -----------------------------------------------------------------------------
// User Profile & Bootstrap
// -----------------------------------------------------------------------------

export async function ensureUserProfileAndSeed(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let seededCategories = false;
  let profileExists = false;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      profileExists = true;
      const data = snap.data();
      seededCategories = Boolean(data.seededCategories);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (!profileExists) {
    try {
      await setDoc(userRef, {
        userId: user.uid,
        displayName: sanitizeDisplayName(
          user.displayName || user.email?.split('@')[0],
        ),
        currency: 'COP',
        seededCategories: false,
        usdToCopRate: DEFAULT_USD_TO_COP_RATE,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  }

  if (!seededCategories) {
    const categoriesPath = `users/${user.uid}/categories`;
    const categoriesCol = collection(db, 'users', user.uid, 'categories');

    let hasExistingCategories = false;
    try {
      const existingSnap = await getDocs(
        query(categoriesCol, where('userId', '==', user.uid)),
      );
      hasExistingCategories = !existingSnap.empty;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, categoriesPath);
    }

    if (!hasExistingCategories) {
      try {
        const batch = writeBatch(db);
        for (const cat of DEFAULT_CATEGORIES) {
          const catRef = doc(categoriesCol);
          batch.set(catRef, {
            userId: user.uid,
            name: sanitizeCategoryName(cat.name),
            type: cat.type,
            colorToken: cat.colorToken,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, categoriesPath);
      }
    }

    try {
      await updateDoc(userRef, {
        seededCategories: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }

    try {
      window.localStorage.setItem(`caudal_work_cat_v1_${user.uid}`, '1');
    } catch {
      // Ignore storage restrictions
    }
  } else {
    // One-time backfill for existing users so "Trabajo" is available in expense categories
    const storageKey = `caudal_work_cat_v1_${user.uid}`;
    let alreadyChecked = false;
    try {
      alreadyChecked = window.localStorage.getItem(storageKey) === '1';
    } catch {
      alreadyChecked = false;
    }

    if (!alreadyChecked) {
      const categoriesPath = `users/${user.uid}/categories`;
      const categoriesCol = collection(db, 'users', user.uid, 'categories');
      try {
        const existingSnap = await getDocs(
          query(categoriesCol, where('userId', '==', user.uid)),
        );
        const hasWorkCategory = existingSnap.docs.some((docSnap) => {
          const d = docSnap.data();
          return (
            d.type === 'expense' &&
            String(d.name ?? '')
              .trim()
              .toLowerCase() === 'trabajo'
          );
        });
        if (!hasWorkCategory) {
          await addDoc(categoriesCol, {
            userId: user.uid,
            name: sanitizeCategoryName('Trabajo'),
            type: 'expense',
            colorToken: 'sage',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          window.localStorage.setItem(storageKey, '1');
        } catch {
          // Ignore storage restrictions
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, categoriesPath);
      }
    }
  }
}

const VALID_SUMMARY_BLOCK_ID_SET = new Set<string>(VALID_SUMMARY_BLOCK_IDS);

export function sanitizeSyncedTaxPrefs(
  raw: unknown,
): SyncedTaxPreferences | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const lastTwoDigits =
    typeof obj.lastTwoDigits === 'string'
      ? obj.lastTwoDigits.replace(/\D/g, '').slice(0, 2)
      : '';
  const taxpayerType: TaxpayerProfileType =
    obj.taxpayerType === 'independiente' ||
    obj.taxpayerType === 'mixto' ||
    obj.taxpayerType === 'pensionado'
      ? obj.taxpayerType
      : 'asalariado';
  const rawAccountId =
    typeof obj.exempt4x1000AccountId === 'string'
      ? obj.exempt4x1000AccountId.trim().slice(0, SCHEMA_LIMITS.ID_MAX)
      : '';
  const exempt4x1000AccountId =
    rawAccountId.length > 0 && SCHEMA_LIMITS.ID_REGEX.test(rawAccountId)
      ? rawAccountId
      : '';
  const seenChecklist = new Set<string>();
  const checklistCompleted: string[] = [];
  if (Array.isArray(obj.checklistCompleted)) {
    for (const entry of obj.checklistCompleted) {
      if (typeof entry !== 'string') continue;
      const cleaned = entry.trim().slice(0, 48);
      if (cleaned.length >= 1 && !seenChecklist.has(cleaned)) {
        seenChecklist.add(cleaned);
        checklistCompleted.push(cleaned);
        if (checklistCompleted.length >= 40) break;
      }
    }
  }
  return {
    lastTwoDigits,
    taxpayerType,
    exempt4x1000AccountId,
    checklistCompleted,
  };
}

export function sanitizeSyncedSummaryLayout(
  raw: unknown,
): SyncedSummaryLayout | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const seenOrder = new Set<SummaryBlockId>();
  const order: SummaryBlockId[] = [];
  if (Array.isArray(obj.order)) {
    for (const id of obj.order) {
      if (
        typeof id === 'string' &&
        VALID_SUMMARY_BLOCK_ID_SET.has(id) &&
        !seenOrder.has(id as SummaryBlockId)
      ) {
        seenOrder.add(id as SummaryBlockId);
        order.push(id as SummaryBlockId);
      }
    }
  }
  for (const defId of VALID_SUMMARY_BLOCK_IDS) {
    if (!seenOrder.has(defId)) {
      seenOrder.add(defId);
      order.push(defId);
    }
  }

  const seenHidden = new Set<SummaryBlockId>();
  const hidden: SummaryBlockId[] = [];
  if (Array.isArray(obj.hidden)) {
    for (const id of obj.hidden) {
      if (
        typeof id === 'string' &&
        VALID_SUMMARY_BLOCK_ID_SET.has(id) &&
        !seenHidden.has(id as SummaryBlockId)
      ) {
        seenHidden.add(id as SummaryBlockId);
        hidden.push(id as SummaryBlockId);
      }
    }
  }
  // Ensure at least one block remains visible
  if (hidden.length >= VALID_SUMMARY_BLOCK_IDS.length) {
    hidden.pop();
  }

  return { order, hidden };
}

export function sanitizeSyncedAlertPrefs(
  raw: unknown,
): SyncedAlertPreferences | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const leadDays: SyncedAlertLeadDays =
    obj.leadDays === 1 ||
    obj.leadDays === 3 ||
    obj.leadDays === 5 ||
    obj.leadDays === 7
      ? obj.leadDays
      : 5;
  return {
    leadDays,
    alertCreditCards:
      typeof obj.alertCreditCards === 'boolean' ? obj.alertCreditCards : true,
    alertRecurring:
      typeof obj.alertRecurring === 'boolean' ? obj.alertRecurring : true,
    alertBudgets:
      typeof obj.alertBudgets === 'boolean' ? obj.alertBudgets : true,
    alertDebts: typeof obj.alertDebts === 'boolean' ? obj.alertDebts : true,
    alertReceivables:
      typeof obj.alertReceivables === 'boolean' ? obj.alertReceivables : true,
  };
}

export function sanitizeSyncedOnboardingState(
  raw: unknown,
): SyncedOnboardingState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  return {
    tourCompleted: Boolean(obj.tourCompleted),
    checklistDismissed: Boolean(obj.checklistDismissed),
    visitedAccounts: Boolean(obj.visitedAccounts),
    visitedAnalyst: Boolean(obj.visitedAnalyst),
  };
}

export function subscribeToUserProfile(
  userId: string,
  onData: (profile: UserProfile | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}`;
  return onSnapshot(
    doc(db, 'users', userId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      const rawRate = Number(d.usdToCopRate);
      const validRate =
        Number.isInteger(rawRate) &&
        rawRate >= SCHEMA_LIMITS.USD_RATE_MIN &&
        rawRate <= SCHEMA_LIMITS.USD_RATE_MAX
          ? rawRate
          : DEFAULT_USD_TO_COP_RATE;

      const rawEurRate = Number(d.eurToCopRate);
      const validEurRate =
        Number.isInteger(rawEurRate) &&
        rawEurRate >= SCHEMA_LIMITS.USD_RATE_MIN &&
        rawEurRate <= SCHEMA_LIMITS.USD_RATE_MAX
          ? rawEurRate
          : DEFAULT_EUR_TO_COP_RATE;

      const rawCycleDay = Number(d.cycleStartDay);
      const validCycleDay =
        Number.isInteger(rawCycleDay) &&
        rawCycleDay >= SCHEMA_LIMITS.CYCLE_DAY_MIN &&
        rawCycleDay <= SCHEMA_LIMITS.CYCLE_DAY_MAX
          ? rawCycleDay
          : 1;

      const secondaryCurrency: SecondaryCurrency =
        d.secondaryCurrency === 'EUR' ? 'EUR' : 'USD';
      const weekStartsOn: WeekStartDay =
        d.weekStartsOn === 'sunday' ? 'sunday' : 'monday';
      const themeMode: ThemeMode =
        d.themeMode === 'dark' || d.themeMode === 'system'
          ? d.themeMode
          : 'light';
      const accentTheme: AccentTheme =
        d.accentTheme === 'slate' ||
        d.accentTheme === 'terracotta' ||
        d.accentTheme === 'indigo'
          ? d.accentTheme
          : 'forest';
      const density: UiDensity =
        d.density === 'compact' ? 'compact' : 'comfortable';
      const taxPrefs = sanitizeSyncedTaxPrefs(d.taxPrefs);
      const summaryLayout = sanitizeSyncedSummaryLayout(d.summaryLayout);
      const alertPrefs = sanitizeSyncedAlertPrefs(d.alertPrefs);
      const onboarding = sanitizeSyncedOnboardingState(d.onboarding);

      onData({
        userId: String(d.userId),
        displayName: String(d.displayName ?? 'Usuario'),
        currency: 'COP',
        seededCategories: Boolean(d.seededCategories),
        usdToCopRate: validRate,
        eurToCopRate: validEurRate,
        secondaryCurrency,
        cycleStartDay: validCycleDay,
        weekStartsOn,
        avatarEmoji: typeof d.avatarEmoji === 'string' ? d.avatarEmoji : '',
        avatarColorHex:
          typeof d.avatarColorHex === 'string' &&
          SCHEMA_LIMITS.HEX_COLOR_REGEX.test(d.avatarColorHex)
            ? d.avatarColorHex
            : '#1B4D3E',
        themeMode,
        accentTheme,
        density,
        ...(taxPrefs ? { taxPrefs } : {}),
        ...(summaryLayout ? { summaryLayout } : {}),
        ...(alertPrefs ? { alertPrefs } : {}),
        ...(onboarding ? { onboarding } : {}),
        createdAt: toDate(d.createdAt),
        updatedAt: toDate(d.updatedAt),
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function updateUsdToCopRate(
  userId: string,
  rate: number,
): Promise<void> {
  const rounded = Math.round(rate);
  if (
    !Number.isInteger(rounded) ||
    rounded < SCHEMA_LIMITS.USD_RATE_MIN ||
    rounded > SCHEMA_LIMITS.USD_RATE_MAX
  ) {
    throw new Error(
      `Ingresa una tasa USD a COP válida (entre $ ${SCHEMA_LIMITS.USD_RATE_MIN} y $ ${SCHEMA_LIMITS.USD_RATE_MAX}).`,
    );
  }
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      usdToCopRate: rounded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserProfilePreferences(
  userId: string,
  input: UserProfilePreferencesInput,
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (input.displayName !== undefined) {
    const clean = input.displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
    if (clean.length < SCHEMA_LIMITS.DISPLAY_NAME_MIN) {
      throw new Error('Ingresa un nombre visible válido.');
    }
    payload.displayName = clean;
  }

  if (input.usdToCopRate !== undefined) {
    const rounded = Math.round(input.usdToCopRate);
    if (
      !Number.isInteger(rounded) ||
      rounded < SCHEMA_LIMITS.USD_RATE_MIN ||
      rounded > SCHEMA_LIMITS.USD_RATE_MAX
    ) {
      throw new Error('Tasa USD a COP fuera de rango.');
    }
    payload.usdToCopRate = rounded;
  }

  if (input.eurToCopRate !== undefined) {
    const rounded = Math.round(input.eurToCopRate);
    if (
      !Number.isInteger(rounded) ||
      rounded < SCHEMA_LIMITS.USD_RATE_MIN ||
      rounded > SCHEMA_LIMITS.USD_RATE_MAX
    ) {
      throw new Error('Tasa EUR a COP fuera de rango.');
    }
    payload.eurToCopRate = rounded;
  }

  if (input.secondaryCurrency !== undefined) {
    payload.secondaryCurrency = input.secondaryCurrency === 'EUR' ? 'EUR' : 'USD';
  }

  if (input.cycleStartDay !== undefined) {
    const day = Math.round(input.cycleStartDay);
    payload.cycleStartDay = Math.min(
      SCHEMA_LIMITS.CYCLE_DAY_MAX,
      Math.max(SCHEMA_LIMITS.CYCLE_DAY_MIN, day),
    );
  }

  if (input.weekStartsOn !== undefined) {
    payload.weekStartsOn = input.weekStartsOn === 'sunday' ? 'sunday' : 'monday';
  }

  if (input.avatarEmoji !== undefined) {
    payload.avatarEmoji = input.avatarEmoji.trim().slice(0, 8);
  }

  if (input.avatarColorHex !== undefined) {
    payload.avatarColorHex = normalizeHexColor(input.avatarColorHex, '#1B4D3E');
  }

  if (input.themeMode !== undefined) {
    payload.themeMode =
      input.themeMode === 'dark' || input.themeMode === 'system'
        ? input.themeMode
        : 'light';
  }

  if (input.accentTheme !== undefined) {
    payload.accentTheme =
      input.accentTheme === 'slate' ||
      input.accentTheme === 'terracotta' ||
      input.accentTheme === 'indigo'
        ? input.accentTheme
        : 'forest';
  }

  if (input.density !== undefined) {
    payload.density = input.density === 'compact' ? 'compact' : 'comfortable';
  }

  if (input.taxPrefs !== undefined) {
    const cleanTax = sanitizeSyncedTaxPrefs(input.taxPrefs);
    if (cleanTax) {
      payload.taxPrefs = cleanTax;
    }
  }

  if (input.summaryLayout !== undefined) {
    const cleanLayout = sanitizeSyncedSummaryLayout(input.summaryLayout);
    if (cleanLayout) {
      payload.summaryLayout = cleanLayout;
    }
  }

  if (input.alertPrefs !== undefined) {
    const cleanAlerts = sanitizeSyncedAlertPrefs(input.alertPrefs);
    if (cleanAlerts) {
      payload.alertPrefs = cleanAlerts;
    }
  }

  if (input.onboarding !== undefined) {
    const cleanOnboarding = sanitizeSyncedOnboardingState(input.onboarding);
    if (cleanOnboarding) {
      payload.onboarding = cleanOnboarding;
    }
  }

  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Financial Accounts / Products
// -----------------------------------------------------------------------------

export function subscribeToAccounts(
  userId: string,
  onData: (accounts: FinancialAccount[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/accounts`;
  const q = query(
    collection(db, 'users', userId, 'accounts'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: FinancialAccount[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const kind = d.kind as AccountKind;
        const name = String(d.name);
        const institution = String(d.institution);
        const brandKey: AccountBrandKey =
          typeof d.brandKey === 'string' &&
          VALID_ACCOUNT_BRAND_KEYS.has(d.brandKey)
            ? (d.brandKey as AccountBrandKey)
            : detectBrandKeyFromText(institution, name, kind);
        const fallbackColor =
          brandKey !== 'custom'
            ? ACCOUNT_BRAND_MAP[brandKey].defaultColorHex
            : (ACCOUNT_KIND_MAP[kind]?.colorHex ?? '#1B4D3E');
        const colorHex = normalizeHexColor(
          typeof d.colorHex === 'string' ? d.colorHex : undefined,
          fallbackColor,
        );

        const annualRate = normalizeRatePercent(d.annualRate);
        const purchaseRate =
          kind === 'credit_card'
            ? d.purchaseRate !== undefined
              ? normalizeRatePercent(d.purchaseRate)
              : annualRate
            : 0;
        const cashAdvanceRate =
          kind === 'credit_card' ? normalizeRatePercent(d.cashAdvanceRate) : 0;
        const latePaymentRate =
          kind === 'credit_card' ? normalizeRatePercent(d.latePaymentRate) : 0;
        const managementFee =
          kind === 'credit_card'
            ? normalizeAccountNumber(Number(d.managementFee ?? 0), 'COP')
            : 0;
        const statementDay =
          kind === 'credit_card' ? normalizeCardDay(d.statementDay) : 0;
        const paymentDueDay =
          kind === 'credit_card' ? normalizeCardDay(d.paymentDueDay) : 0;
        const consolidationGroup = normalizeConsolidationGroup(
          d.consolidationGroup,
          kind,
          brandKey,
          institution,
          name,
        );

        const sortOrder =
          typeof d.sortOrder === 'number' &&
          Number.isInteger(d.sortOrder) &&
          d.sortOrder >= 0 &&
          d.sortOrder <= 10000
            ? d.sortOrder
            : undefined;

        return {
          id: docSnap.id,
          userId: String(d.userId),
          name,
          institution,
          kind,
          currency: (d.currency === 'USD' ? 'USD' : 'COP') as AccountCurrency,
          consolidationGroup,
          balance: Number(d.balance ?? 0),
          creditLimit: Number(d.creditLimit ?? 0),
          annualRate,
          purchaseRate,
          cashAdvanceRate,
          latePaymentRate,
          managementFee,
          statementDay,
          paymentDueDay,
          yieldEarned: Number(d.yieldEarned ?? 0),
          lastInterestDate:
            typeof d.lastInterestDate === 'string' &&
            SCHEMA_LIMITS.DATE_REGEX.test(d.lastInterestDate)
              ? d.lastInterestDate
              : '',
          cryptoSymbol: sanitizeCryptoSymbol(
            typeof d.cryptoSymbol === 'string' ? d.cryptoSymbol : '',
          ),
          cryptoQuantity: normalizeCryptoQuantity(Number(d.cryptoQuantity ?? 0)),
          brandKey,
          colorHex,
          sortOrder,
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });

      const kindOrder: Record<AccountKind, number> = {
        savings: 1,
        savings_box: 2,
        etf: 3,
        crypto: 4,
        cash: 5,
        credit_card: 6,
        loan: 7,
      };
      items.sort((a, b) => {
        const aOrder = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
        const bOrder = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
        if (aOrder !== bOrder) {
          return aOrder - bOrder;
        }
        if (kindOrder[a.kind] !== kindOrder[b.kind]) {
          return kindOrder[a.kind] - kindOrder[b.kind];
        }
        return a.name.localeCompare(b.name, 'es');
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createAccount(
  userId: string,
  input: FinancialAccountInput,
): Promise<string> {
  const name = sanitizeAccountName(input.name);
  const institution = sanitizeAccountInstitution(input.institution);
  const balance = normalizeAccountNumber(input.balance, input.currency);
  const creditLimit = isLiabilityKind(input.kind)
    ? normalizeAccountNumber(input.creditLimit, input.currency)
    : 0;
  const isCard = input.kind === 'credit_card';
  const purchaseRate = isCard ? normalizeRatePercent(input.purchaseRate) : 0;
  const cashAdvanceRate = isCard
    ? normalizeRatePercent(input.cashAdvanceRate)
    : 0;
  const latePaymentRate = isCard
    ? normalizeRatePercent(input.latePaymentRate)
    : 0;
  const managementFee = isCard
    ? normalizeAccountNumber(input.managementFee, 'COP')
    : 0;
  const statementDay = isCard ? normalizeCardDay(input.statementDay) : 0;
  const paymentDueDay = isCard ? normalizeCardDay(input.paymentDueDay) : 0;
  const annualRate = isCard
    ? purchaseRate
    : normalizeRatePercent(input.annualRate);
  const yieldEarned = isLiabilityKind(input.kind)
    ? 0
    : normalizeAccountNumber(input.yieldEarned, input.currency);
  const cryptoSymbol =
    input.kind === 'crypto' ? sanitizeCryptoSymbol(input.cryptoSymbol) : '';
  const cryptoQuantity =
    input.kind === 'crypto' && cryptoSymbol
      ? normalizeCryptoQuantity(input.cryptoQuantity)
      : 0;
  const brandKey: AccountBrandKey = VALID_ACCOUNT_BRAND_KEYS.has(input.brandKey)
    ? input.brandKey
    : detectBrandKeyFromText(institution, name, input.kind);
  const fallbackColor =
    brandKey !== 'custom'
      ? ACCOUNT_BRAND_MAP[brandKey].defaultColorHex
      : (ACCOUNT_KIND_MAP[input.kind]?.colorHex ?? '#1B4D3E');
  const colorHex = normalizeHexColor(input.colorHex, fallbackColor);
  const consolidationGroup = normalizeConsolidationGroup(
    input.consolidationGroup,
    input.kind,
    brandKey,
    institution,
    name,
  );
  const notes = sanitizeAccountNotes(input.notes);

  if (name.length < SCHEMA_LIMITS.ACCOUNT_NAME_MIN) {
    throw new Error('Escribe un nombre para este producto financiero.');
  }
  if (institution.length < SCHEMA_LIMITS.ACCOUNT_INSTITUTION_MIN) {
    throw new Error('Indica la entidad o plataforma (ej. Nu, Bancolombia, Binance).');
  }
  if (balance < 0 || balance > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un saldo válido (mayor o igual a 0).');
  }
  if (cryptoQuantity < 0 || cryptoQuantity > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa una cantidad cripto válida (mayor o igual a 0).');
  }
  if (yieldEarned < 0 || yieldEarned > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un rendimiento generado válido (mayor o igual a 0).');
  }
  if (managementFee < 0 || managementFee > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa una cuota de manejo válida (mayor o igual a 0).');
  }
  if (isCard && creditLimit <= 0) {
    throw new Error('Ingresa el cupo total de la tarjeta de crédito.');
  }

  const path = `users/${userId}/accounts`;
  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'accounts'), {
      userId,
      name,
      institution,
      kind: input.kind,
      currency: input.currency,
      consolidationGroup,
      balance,
      creditLimit,
      annualRate,
      purchaseRate,
      cashAdvanceRate,
      latePaymentRate,
      managementFee,
      statementDay,
      paymentDueDay,
      yieldEarned,
      lastInterestDate:
        (input.kind === 'savings_box' || input.kind === 'savings') &&
        annualRate > 0
          ? input.lastInterestDate &&
            SCHEMA_LIMITS.DATE_REGEX.test(input.lastInterestDate)
            ? input.lastInterestDate
            : getTodayDateKey()
          : '',
      cryptoSymbol,
      cryptoQuantity,
      brandKey,
      colorHex,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAccount(
  userId: string,
  accountId: string,
  input: FinancialAccountInput,
  options?: AdjustAccountBalanceOptions,
): Promise<AdjustAccountBalanceResult> {
  const name = sanitizeAccountName(input.name);
  const institution = sanitizeAccountInstitution(input.institution);
  const balance = normalizeAccountNumber(input.balance, input.currency);
  const creditLimit = isLiabilityKind(input.kind)
    ? normalizeAccountNumber(input.creditLimit, input.currency)
    : 0;
  const isCard = input.kind === 'credit_card';
  const purchaseRate = isCard ? normalizeRatePercent(input.purchaseRate) : 0;
  const cashAdvanceRate = isCard
    ? normalizeRatePercent(input.cashAdvanceRate)
    : 0;
  const latePaymentRate = isCard
    ? normalizeRatePercent(input.latePaymentRate)
    : 0;
  const managementFee = isCard
    ? normalizeAccountNumber(input.managementFee, 'COP')
    : 0;
  const statementDay = isCard ? normalizeCardDay(input.statementDay) : 0;
  const paymentDueDay = isCard ? normalizeCardDay(input.paymentDueDay) : 0;
  const annualRate = isCard
    ? purchaseRate
    : normalizeRatePercent(input.annualRate);
  const yieldEarned = isLiabilityKind(input.kind)
    ? 0
    : normalizeAccountNumber(input.yieldEarned, input.currency);
  const cryptoSymbol =
    input.kind === 'crypto' ? sanitizeCryptoSymbol(input.cryptoSymbol) : '';
  const cryptoQuantity =
    input.kind === 'crypto' && cryptoSymbol
      ? normalizeCryptoQuantity(input.cryptoQuantity)
      : 0;
  const brandKey: AccountBrandKey = VALID_ACCOUNT_BRAND_KEYS.has(input.brandKey)
    ? input.brandKey
    : detectBrandKeyFromText(institution, name, input.kind);
  const fallbackColor =
    brandKey !== 'custom'
      ? ACCOUNT_BRAND_MAP[brandKey].defaultColorHex
      : (ACCOUNT_KIND_MAP[input.kind]?.colorHex ?? '#1B4D3E');
  const colorHex = normalizeHexColor(input.colorHex, fallbackColor);
  const consolidationGroup = normalizeConsolidationGroup(
    input.consolidationGroup,
    input.kind,
    brandKey,
    institution,
    name,
  );
  const notes = sanitizeAccountNotes(input.notes);

  if (name.length < SCHEMA_LIMITS.ACCOUNT_NAME_MIN) {
    throw new Error('Escribe un nombre para este producto financiero.');
  }
  if (institution.length < SCHEMA_LIMITS.ACCOUNT_INSTITUTION_MIN) {
    throw new Error('Indica la entidad o plataforma.');
  }
  if (balance < 0 || balance > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un saldo válido (mayor o igual a 0).');
  }
  if (cryptoQuantity < 0 || cryptoQuantity > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa una cantidad cripto válida (mayor o igual a 0).');
  }
  if (yieldEarned < 0 || yieldEarned > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un rendimiento generado válido (mayor o igual a 0).');
  }
  if (managementFee < 0 || managementFee > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa una cuota de manejo válida (mayor o igual a 0).');
  }
  if (isCard && creditLimit <= 0) {
    throw new Error('Ingresa el cupo total de la tarjeta de crédito.');
  }

  const prevAccForInterest = options?.account;
  const supportsAutoInterest =
    (input.kind === 'savings_box' || input.kind === 'savings') &&
    annualRate > 0;
  const resolvedLastInterestDate = !supportsAutoInterest
    ? ''
    : input.lastInterestDate &&
        SCHEMA_LIMITS.DATE_REGEX.test(input.lastInterestDate)
      ? input.lastInterestDate
      : prevAccForInterest &&
          prevAccForInterest.balance === balance &&
          prevAccForInterest.annualRate === annualRate &&
          prevAccForInterest.lastInterestDate &&
          SCHEMA_LIMITS.DATE_REGEX.test(prevAccForInterest.lastInterestDate)
        ? prevAccForInterest.lastInterestDate
        : getTodayDateKey();

  const path = `users/${userId}/accounts/${accountId}`;
  const accountUpdatePayload = {
    name,
    institution,
    kind: input.kind,
    currency: input.currency,
    consolidationGroup,
    balance,
    creditLimit,
    annualRate,
    purchaseRate,
    cashAdvanceRate,
    latePaymentRate,
    managementFee,
    statementDay,
    paymentDueDay,
    yieldEarned,
    lastInterestDate: resolvedLastInterestDate,
    cryptoSymbol,
    cryptoQuantity,
    brandKey,
    colorHex,
    notes,
    updatedAt: serverTimestamp(),
  };

  const prevAcc = options?.account;
  if (!prevAcc) {
    try {
      await updateDoc(doc(db, 'users', userId, 'accounts', accountId), accountUpdatePayload);
      return {
        delta: 0,
        deltaCOP: 0,
        linkedTransactionId: '',
        movementType: null,
        logId: '',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const usdRate =
    options?.usdToCopRate && options.usdToCopRate >= SCHEMA_LIMITS.USD_RATE_MIN
      ? options.usdToCopRate
      : DEFAULT_USD_TO_COP_RATE;

  const prevBalance = normalizeAccountNumber(prevAcc.balance, prevAcc.currency);
  const prevCOP =
    options?.previousValueCOP !== undefined && Number.isFinite(options.previousValueCOP)
      ? Math.round(options.previousValueCOP)
      : toCOP(prevBalance, prevAcc.currency, usdRate);
  const nextCOP =
    options?.nextValueCOP !== undefined && Number.isFinite(options.nextValueCOP)
      ? Math.round(options.nextValueCOP)
      : toCOP(balance, input.currency, usdRate);
  const deltaCOP = Math.round(nextCOP - prevCOP);

  const prevCryptoQty = isLiveCryptoAccount(prevAcc)
    ? normalizeCryptoQuantity(prevAcc.cryptoQuantity ?? 0)
    : 0;
  const qtyChanged = Math.abs(cryptoQuantity - prevCryptoQty) > 1e-9;
  const balChanged =
    input.currency === prevAcc.currency
      ? Math.abs(balance - prevBalance) > (input.currency === 'USD' ? 0.005 : 0.5)
      : deltaCOP !== 0;

  if (!balChanged && !qtyChanged && deltaCOP === 0) {
    try {
      await updateDoc(doc(db, 'users', userId, 'accounts', accountId), accountUpdatePayload);
      return {
        delta: 0,
        deltaCOP: 0,
        linkedTransactionId: '',
        movementType: null,
        logId: '',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const rawDelta =
    input.currency === prevAcc.currency ? balance - prevBalance : deltaCOP;
  const delta =
    input.currency === 'USD' && prevAcc.currency === 'USD'
      ? Math.round(rawDelta * 100) / 100
      : Math.round(rawDelta);

  let movementType: FlowType | null = null;
  if (deltaCOP !== 0) {
    movementType = isLiabilityKind(input.kind)
      ? deltaCOP > 0
        ? 'expense'
        : 'income'
      : deltaCOP > 0
        ? 'income'
        : 'expense';
  }

  const safeDate =
    options?.date && SCHEMA_LIMITS.DATE_REGEX.test(options.date)
      ? options.date
      : getTodayDateKey();
  const safeCryptoSym =
    cryptoSymbol && SCHEMA_LIMITS.CRYPTO_SYMBOL_REGEX.test(cryptoSymbol)
      ? cryptoSymbol
      : '';

  const shouldRecordMovement =
    input.kind !== 'crypto' &&
    options?.recordAsMovement !== false &&
    movementType !== null &&
    Math.abs(deltaCOP) >= SCHEMA_LIMITS.AMOUNT_MIN &&
    Math.abs(deltaCOP) <= SCHEMA_LIMITS.AMOUNT_MAX;

  const matchedCategory =
    shouldRecordMovement && movementType && options?.categories
      ? pickBalanceAdjustmentCategory(
          options.categories,
          movementType,
          options.categoryId,
        )
      : null;

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', userId, 'accounts', accountId), accountUpdatePayload);

  let linkedTransactionId = '';
  if (shouldRecordMovement && movementType && matchedCategory) {
    const txRef = doc(collection(db, 'users', userId, 'transactions'));
    linkedTransactionId = txRef.id;

    const prevDisplay =
      safeCryptoSym && (prevCryptoQty > 0 || cryptoQuantity > 0)
        ? `${formatUnmaskedCryptoQty(prevCryptoQty)} ${safeCryptoSym}`
        : formatUnmaskedAmount(prevBalance, prevAcc.currency);
    const nextDisplay =
      safeCryptoSym && (prevCryptoQty > 0 || cryptoQuantity > 0)
        ? `${formatUnmaskedCryptoQty(cryptoQuantity)} ${safeCryptoSym}`
        : formatUnmaskedAmount(balance, input.currency);

    const txDescription = sanitizeDescription(`Ajuste de saldo · ${name}`);
    const txNotes = sanitizeNotes(
      `Saldo actualizado (edición de cuenta): ${prevDisplay} → ${nextDisplay}`,
    );

    batch.set(txRef, {
      userId,
      type: movementType,
      amount: Math.abs(deltaCOP),
      categoryId: matchedCategory.id,
      categoryName: sanitizeCategoryName(matchedCategory.name),
      accountId,
      accountName: name,
      toAccountId: '',
      toAccountName: '',
      description: txDescription || 'Ajuste de saldo',
      date: safeDate,
      monthKey: safeDate.slice(0, 7),
      notes: txNotes,
      tags: ['Ajuste-saldo'],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const logRef = doc(collection(db, 'users', userId, 'balanceUpdates'));
  batch.set(logRef, {
    userId,
    accountId,
    accountName: name || 'Cuenta',
    institution: institution || 'Entidad',
    accountKind: input.kind,
    currency: input.currency,
    previousBalance: prevBalance,
    newBalance: balance,
    delta,
    deltaCOP,
    previousCryptoQuantity: prevCryptoQty,
    newCryptoQuantity: cryptoQuantity,
    cryptoSymbol: safeCryptoSym,
    source: 'manual',
    date: safeDate,
    linkedTransactionId,
    notes: 'Actualizado al editar cuenta',
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      delta,
      deltaCOP,
      linkedTransactionId,
      movementType: linkedTransactionId ? movementType : null,
      logId: logRef.id,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAccountAppearance(
  userId: string,
  accountId: string,
  brandKey: AccountBrandKey,
  colorHex: string,
): Promise<void> {
  const safeBrand: AccountBrandKey = VALID_ACCOUNT_BRAND_KEYS.has(brandKey)
    ? brandKey
    : 'custom';
  const safeColor = normalizeHexColor(
    colorHex,
    ACCOUNT_BRAND_MAP[safeBrand].defaultColorHex,
  );

  const path = `users/${userId}/accounts/${accountId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'accounts', accountId), {
      brandKey: safeBrand,
      colorHex: safeColor,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAccountCardDates(
  userId: string,
  accountId: string,
  statementDay: number,
  paymentDueDay: number,
): Promise<void> {
  const safeStatementDay = normalizeCardDay(statementDay);
  const safePaymentDueDay = normalizeCardDay(paymentDueDay);
  const path = `users/${userId}/accounts/${accountId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'accounts', accountId), {
      statementDay: safeStatementDay,
      paymentDueDay: safePaymentDueDay,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderAccounts(
  userId: string,
  orderedAccountIds: string[],
  existingAccounts?: FinancialAccount[],
): Promise<void> {
  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const id of orderedAccountIds) {
    if (typeof id === 'string' && id.trim().length > 0 && !seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }
  if (uniqueIds.length === 0) return;

  const existingOrderMap = new Map<string, number | undefined>();
  if (existingAccounts) {
    for (const acc of existingAccounts) {
      existingOrderMap.set(acc.id, acc.sortOrder);
    }
  }

  const updates: Array<{ id: string; sortOrder: number }> = [];
  for (let i = 0; i < uniqueIds.length && i <= 10000; i += 1) {
    const id = uniqueIds[i];
    if (existingAccounts && existingOrderMap.get(id) === i) {
      continue;
    }
    updates.push({ id, sortOrder: i });
  }
  if (updates.length === 0) return;

  const path = `users/${userId}/accounts`;
  const CHUNK_SIZE = 400;
  try {
    for (let start = 0; start < updates.length; start += CHUNK_SIZE) {
      const slice = updates.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        batch.update(doc(db, 'users', userId, 'accounts', item.id), {
          sortOrder: item.sortOrder,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface AdjustAccountBalanceOptions {
  /** Full account snapshot before updating (enables balance update history & auto-movement). */
  account?: FinancialAccount;
  /** User categories so an auto-generated movement picks a valid category for its FlowType. */
  categories?: Category[];
  /** USD -> COP rate used to compute deltaCOP on USD accounts. */
  usdToCopRate?: number;
  /** Optional explicit valuation in COP before update (used for live Binance crypto). */
  previousValueCOP?: number;
  /** Optional explicit valuation in COP after update (used for live Binance crypto). */
  nextValueCOP?: number;
  /** Origin of the balance update: manual adjustment or screenshot capture. */
  source?: BalanceUpdateSource;
  /** Whether to also create a matching income/expense movement when balance changes. Defaults to true. */
  recordAsMovement?: boolean;
  /** Optional explicit categoryId override for the auto-generated movement. */
  categoryId?: string;
  /** Optional YYYY-MM-DD date (defaults to today). */
  date?: string;
  /** Optional user or screenshot note. */
  notes?: string;
}

export interface AdjustAccountBalanceResult {
  delta: number;
  deltaCOP: number;
  linkedTransactionId: string;
  movementType: FlowType | null;
  logId: string;
}

function formatUnmaskedAmount(amount: number, currency: AccountCurrency): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return `US$ ${new Intl.NumberFormat('es-CO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe)}`;
  }
  return `$ ${new Intl.NumberFormat('es-CO', {
    maximumFractionDigits: 0,
  }).format(Math.round(safe))}`;
}

function formatUnmaskedCryptoQty(qty: number): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  return new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 8,
  }).format(safe);
}

function pickBalanceAdjustmentCategory(
  categories: Category[],
  flowType: FlowType,
  explicitCategoryId?: string,
): Category | null {
  if (explicitCategoryId) {
    const explicit = categories.find(
      (c) => c.id === explicitCategoryId && c.type === flowType,
    );
    if (explicit) return explicit;
  }
  const matching = categories.filter((c) => c.type === flowType);
  if (matching.length === 0) return null;

  const preferred = matching.find((c) =>
    /otros|ajuste|rendimiento|varios|extra/i.test(c.name),
  );
  return preferred ?? matching[0];
}

export async function adjustAccountBalance(
  userId: string,
  accountId: string,
  nextBalance: number,
  currency: AccountCurrency,
  nextYieldEarned?: number,
  nextCryptoQuantity?: number,
  options?: AdjustAccountBalanceOptions,
): Promise<AdjustAccountBalanceResult> {
  const normalized = normalizeAccountNumber(nextBalance, currency);
  if (normalized < 0 || normalized > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un saldo válido (mayor o igual a 0).');
  }

  const accountPayload: Record<string, unknown> = {
    balance: normalized,
    updatedAt: serverTimestamp(),
  };

  if (nextYieldEarned !== undefined) {
    const normalizedYield = normalizeAccountNumber(nextYieldEarned, currency);
    if (normalizedYield < 0 || normalizedYield > SCHEMA_LIMITS.AMOUNT_MAX) {
      throw new Error(
        'Ingresa un rendimiento generado válido (mayor o igual a 0).',
      );
    }
    accountPayload.yieldEarned = normalizedYield;
  }

  let normalizedQty: number | undefined;
  if (nextCryptoQuantity !== undefined) {
    normalizedQty = normalizeCryptoQuantity(nextCryptoQuantity);
    if (normalizedQty < 0 || normalizedQty > SCHEMA_LIMITS.AMOUNT_MAX) {
      throw new Error('Ingresa una cantidad cripto válida (mayor o igual a 0).');
    }
    accountPayload.cryptoQuantity = normalizedQty;
  }

  const acc = options?.account;
  const accountRef = doc(db, 'users', userId, 'accounts', accountId);
  const accountPath = `users/${userId}/accounts/${accountId}`;

  // Simple backwards-compatible update if full account context was not provided
  if (!acc) {
    try {
      await updateDoc(accountRef, accountPayload);
      return {
        delta: 0,
        deltaCOP: 0,
        linkedTransactionId: '',
        movementType: null,
        logId: '',
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, accountPath);
    }
  }

  const usdRate =
    options?.usdToCopRate && options.usdToCopRate >= SCHEMA_LIMITS.USD_RATE_MIN
      ? options.usdToCopRate
      : DEFAULT_USD_TO_COP_RATE;

  const previousBalance = normalizeAccountNumber(acc.balance, currency);
  const newBalance = normalized;
  const rawDelta = newBalance - previousBalance;
  const delta =
    currency === 'USD'
      ? Math.round(rawDelta * 100) / 100
      : Math.round(rawDelta);

  const prevCOP =
    options?.previousValueCOP !== undefined &&
    Number.isFinite(options.previousValueCOP)
      ? Math.round(options.previousValueCOP)
      : toCOP(previousBalance, currency, usdRate);
  const nextCOP =
    options?.nextValueCOP !== undefined &&
    Number.isFinite(options.nextValueCOP)
      ? Math.round(options.nextValueCOP)
      : toCOP(newBalance, currency, usdRate);
  const deltaCOP = Math.round(nextCOP - prevCOP);

  const isLiveCrypto = isLiveCryptoAccount(acc);
  const prevCryptoQty = isLiveCrypto
    ? normalizeCryptoQuantity(acc.cryptoQuantity ?? 0)
    : 0;
  const nextCryptoQty = isLiveCrypto
    ? normalizedQty !== undefined
      ? normalizedQty
      : prevCryptoQty
    : 0;
  const safeCryptoSymbol =
    acc.cryptoSymbol &&
    SCHEMA_LIMITS.CRYPTO_SYMBOL_REGEX.test(acc.cryptoSymbol.toUpperCase())
      ? acc.cryptoSymbol.toUpperCase()
      : '';

  // Determine the economic flow direction of the balance change:
  // - Asset accounts (savings, savings_box, cash, crypto): +delta => income, -delta => expense
  // - Liability accounts (credit_card, loan): +debt => expense, -debt => income
  let movementType: FlowType | null = null;
  if (deltaCOP !== 0) {
    if (isLiabilityKind(acc.kind)) {
      movementType = deltaCOP > 0 ? 'expense' : 'income';
    } else {
      movementType = deltaCOP > 0 ? 'income' : 'expense';
    }
  }

  const safeDate =
    options?.date && SCHEMA_LIMITS.DATE_REGEX.test(options.date)
      ? options.date
      : getTodayDateKey();
  const safeSource: BalanceUpdateSource =
    options?.source === 'screenshot' ? 'screenshot' : 'manual';
  const rawUserNote = (options?.notes ?? '').trim();

  const shouldRecordMovement =
    acc.kind !== 'crypto' &&
    options?.recordAsMovement !== false &&
    movementType !== null &&
    Math.abs(deltaCOP) >= SCHEMA_LIMITS.AMOUNT_MIN &&
    Math.abs(deltaCOP) <= SCHEMA_LIMITS.AMOUNT_MAX;

  const matchedCategory =
    shouldRecordMovement && movementType && options?.categories
      ? pickBalanceAdjustmentCategory(
          options.categories,
          movementType,
          options.categoryId,
        )
      : null;

  if (
    (acc.kind === 'savings_box' || acc.kind === 'savings') &&
    acc.annualRate > 0 &&
    delta !== 0
  ) {
    accountPayload.lastInterestDate = safeDate;
  }

  const batch = writeBatch(db);
  batch.update(accountRef, accountPayload);

  let linkedTransactionId = '';
  if (shouldRecordMovement && movementType && matchedCategory) {
    const txRef = doc(collection(db, 'users', userId, 'transactions'));
    linkedTransactionId = txRef.id;

    const sourceLabel =
      safeSource === 'screenshot' ? 'captura de saldo' : 'ajuste manual';
    const prevDisplay =
      isLiveCrypto && safeCryptoSymbol
        ? `${formatUnmaskedCryptoQty(prevCryptoQty)} ${safeCryptoSymbol}`
        : formatUnmaskedAmount(previousBalance, currency);
    const nextDisplay =
      isLiveCrypto && safeCryptoSymbol
        ? `${formatUnmaskedCryptoQty(nextCryptoQty)} ${safeCryptoSymbol}`
        : formatUnmaskedAmount(newBalance, currency);

    const txDescription = sanitizeDescription(
      `${safeSource === 'screenshot' ? 'Actualización de saldo' : 'Ajuste de saldo'} · ${acc.name}`,
    );
    const baseTxNote = `Saldo actualizado (${sourceLabel}): ${prevDisplay} → ${nextDisplay}`;
    const txNotes = sanitizeNotes(
      rawUserNote ? `${baseTxNote}. ${rawUserNote}` : baseTxNote,
    );

    batch.set(txRef, {
      userId,
      type: movementType,
      amount: Math.abs(deltaCOP),
      categoryId: matchedCategory.id,
      categoryName: sanitizeCategoryName(matchedCategory.name),
      accountId: acc.id,
      accountName: sanitizeAccountName(acc.name),
      toAccountId: '',
      toAccountName: '',
      description: txDescription || 'Ajuste de saldo',
      date: safeDate,
      monthKey: safeDate.slice(0, 7),
      notes: txNotes,
      tags: ['Ajuste-saldo'],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const logRef = doc(collection(db, 'users', userId, 'balanceUpdates'));
  const logNotes = rawUserNote.slice(0, SCHEMA_LIMITS.BALANCE_UPDATE_NOTES_MAX);

  batch.set(logRef, {
    userId,
    accountId: acc.id,
    accountName: sanitizeAccountName(acc.name) || 'Cuenta',
    institution: sanitizeAccountInstitution(acc.institution) || 'Entidad',
    accountKind: acc.kind,
    currency: acc.currency,
    previousBalance,
    newBalance,
    delta,
    deltaCOP,
    previousCryptoQuantity: prevCryptoQty,
    newCryptoQuantity: nextCryptoQty,
    cryptoSymbol: safeCryptoSymbol,
    source: safeSource,
    date: safeDate,
    linkedTransactionId,
    notes: logNotes,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      delta,
      deltaCOP,
      linkedTransactionId,
      movementType: linkedTransactionId ? movementType : null,
      logId: logRef.id,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, accountPath);
  }
}

export interface InterestAccrualSummary {
  accruedCount: number;
  totalInterestCOP: number;
  items: Array<
    PendingAccountInterest & {
      interestCOP: number;
      linkedTransactionId: string;
    }
  >;
}

/**
 * Automatically calculates and credits daily compound interest (% E.A.)
 * for all eligible savings boxes & high-yield savings accounts whose
 * lastInterestDate is earlier than today. Atomically updates balance,
 * yieldEarned, lastInterestDate, records an income movement, and logs
 * the balance update in Firestore.
 */
export async function accruePendingAccountsInterest(
  userId: string,
  accounts: FinancialAccount[],
  categories: Category[],
  usdToCopRate: number,
  todayKey: string = getTodayDateKey(),
): Promise<InterestAccrualSummary> {
  const pending = computePendingInterestsForAccounts(accounts, todayKey);
  if (pending.length === 0) {
    return { accruedCount: 0, totalInterestCOP: 0, items: [] };
  }

  const usdRate =
    usdToCopRate >= SCHEMA_LIMITS.USD_RATE_MIN
      ? usdToCopRate
      : DEFAULT_USD_TO_COP_RATE;

  const incomeCategory = pickBalanceAdjustmentCategory(categories, 'income');
  const applied: InterestAccrualSummary['items'] = [];
  let totalInterestCOP = 0;

  for (const item of pending) {
    const acc = item.account;
    const prevBalance = normalizeAccountNumber(acc.balance, acc.currency);
    const nextBalance = Math.min(
      SCHEMA_LIMITS.AMOUNT_MAX,
      normalizeAccountNumber(item.nextBalance, acc.currency),
    );
    const nextYieldEarned = Math.min(
      SCHEMA_LIMITS.AMOUNT_MAX,
      normalizeAccountNumber(item.nextYieldEarned, acc.currency),
    );
    const interestCOP = Math.min(
      SCHEMA_LIMITS.AMOUNT_MAX,
      Math.max(0, Math.round(toCOP(item.interestAmount, acc.currency, usdRate))),
    );
    const accountRef = doc(db, 'users', userId, 'accounts', acc.id);
    const accountPath = `users/${userId}/accounts/${acc.id}`;
    const batch = writeBatch(db);

    batch.update(accountRef, {
      balance: nextBalance,
      yieldEarned: nextYieldEarned,
      lastInterestDate: item.targetDate,
      updatedAt: serverTimestamp(),
    });

    const dayLabel =
      item.elapsedDays === 1 ? '1 día' : `${item.elapsedDays} días`;
    const prevDisplay = formatUnmaskedAmount(prevBalance, acc.currency);
    const nextDisplay = formatUnmaskedAmount(nextBalance, acc.currency);
    const safeAccName = sanitizeAccountName(acc.name) || 'Cajita';
    const safeInstitution = sanitizeAccountInstitution(acc.institution) || 'Entidad';

    let linkedTransactionId = '';
    if (
      incomeCategory &&
      interestCOP >= SCHEMA_LIMITS.AMOUNT_MIN &&
      interestCOP <= SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      const txRef = doc(collection(db, 'users', userId, 'transactions'));
      linkedTransactionId = txRef.id;

      const txDescription = sanitizeDescription(
        `Intereses ${acc.annualRate}% E.A. · ${safeAccName}`,
      );
      const txNotes = sanitizeNotes(
        `Rendimiento automático (${dayLabel} al ${acc.annualRate}% E.A.): ${prevDisplay} → ${nextDisplay}`,
      );

      batch.set(txRef, {
        userId,
        type: 'income',
        amount: interestCOP,
        categoryId: incomeCategory.id,
        categoryName: sanitizeCategoryName(incomeCategory.name) || 'Ingresos',
        accountId: acc.id,
        accountName: safeAccName,
        toAccountId: '',
        toAccountName: '',
        description: txDescription || `Intereses · ${safeAccName}`,
        date: item.targetDate,
        monthKey: item.targetDate.slice(0, 7),
        notes: txNotes,
        tags: ['Rendimientos', 'Intereses'],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const logRef = doc(collection(db, 'users', userId, 'balanceUpdates'));
    const logNotes =
      `Intereses automáticos ${acc.annualRate}% E.A. (${dayLabel})`.slice(
        0,
        SCHEMA_LIMITS.BALANCE_UPDATE_NOTES_MAX,
      );

    batch.set(logRef, {
      userId,
      accountId: acc.id,
      accountName: safeAccName,
      institution: safeInstitution,
      accountKind: acc.kind,
      currency: acc.currency,
      previousBalance: prevBalance,
      newBalance: nextBalance,
      delta: item.interestAmount,
      deltaCOP: interestCOP,
      previousCryptoQuantity: 0,
      newCryptoQuantity: 0,
      cryptoSymbol: '',
      source: 'interest',
      date: item.targetDate,
      linkedTransactionId,
      notes: logNotes,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      applied.push({
        ...item,
        interestCOP,
        linkedTransactionId,
      });
      totalInterestCOP += interestCOP;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, accountPath);
    }
  }

  return {
    accruedCount: applied.length,
    totalInterestCOP,
    items: applied,
  };
}

export async function deleteAccount(
  userId: string,
  accountId: string,
): Promise<void> {
  const path = `users/${userId}/accounts/${accountId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Categories
// -----------------------------------------------------------------------------

export function subscribeToCategories(
  userId: string,
  onData: (categories: Category[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/categories`;
  const q = query(
    collection(db, 'users', userId, 'categories'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Category[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId),
          name: String(d.name),
          type: d.type as FlowType,
          colorToken: d.colorToken as CategoryColorToken,
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });
      items.sort((a, b) => a.name.localeCompare(b.name, 'es'));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createCategory(
  userId: string,
  input: CategoryInput,
): Promise<string> {
  const name = sanitizeCategoryName(input.name);
  if (name.length < SCHEMA_LIMITS.CATEGORY_NAME_MIN) {
    throw new Error('Ingresa un nombre válido para la categoría.');
  }
  const path = `users/${userId}/categories`;
  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'categories'), {
      userId,
      name,
      type: input.type,
      colorToken: input.colorToken,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCategory(
  userId: string,
  categoryId: string,
  input: { name: string; colorToken: CategoryColorToken },
): Promise<void> {
  const name = sanitizeCategoryName(input.name);
  if (name.length < SCHEMA_LIMITS.CATEGORY_NAME_MIN) {
    throw new Error('Ingresa un nombre válido para la categoría.');
  }
  const path = `users/${userId}/categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'categories', categoryId), {
      name,
      colorToken: input.colorToken,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(
  userId: string,
  categoryId: string,
): Promise<void> {
  const path = `users/${userId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Transactions (with Atomic Account Balance Synchronization)
// -----------------------------------------------------------------------------

export function subscribeToTransactions(
  userId: string,
  onData: (transactions: Transaction[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/transactions`;
  const q = query(
    collection(db, 'users', userId, 'transactions'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Transaction[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const rawType = String(d.type ?? 'expense');
        const txType: TransactionType =
          rawType === 'income' || rawType === 'expense' || rawType === 'transfer'
            ? rawType
            : 'expense';
        return {
          id: docSnap.id,
          userId: String(d.userId),
          type: txType,
          amount: Number(d.amount),
          categoryId: String(d.categoryId ?? ''),
          categoryName: String(
            d.categoryName ?? (txType === 'transfer' ? 'Entre cuentas' : ''),
          ),
          accountId: String(d.accountId ?? ''),
          accountName: String(d.accountName ?? ''),
          toAccountId: String(d.toAccountId ?? ''),
          toAccountName: String(d.toAccountName ?? ''),
          description: String(d.description),
          date: String(d.date),
          monthKey: String(d.monthKey),
          notes: String(d.notes ?? ''),
          tags: Array.isArray(d.tags)
            ? d.tags.map((t: unknown) => String(t)).filter((t: string) => t.length > 0)
            : [],
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });
      items.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        const aTime = a.createdAt?.getTime() ?? 0;
        const bTime = b.createdAt?.getTime() ?? 0;
        return bTime - aTime;
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createTransaction(
  userId: string,
  input: TransactionInput,
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Promise<string> {
  const isTransfer = input.type === 'transfer';
  const amount = Math.round(input.amount);
  const accountId = input.accountId.trim();
  const accountName = accountId ? sanitizeAccountName(input.accountName) : '';
  const toAccountId = isTransfer ? (input.toAccountId ?? '').trim() : '';
  const toAccountName =
    isTransfer && toAccountId
      ? sanitizeAccountName(input.toAccountName ?? '')
      : '';
  const categoryId = isTransfer ? '' : input.categoryId.trim();
  const categoryName = isTransfer
    ? 'Entre cuentas'
    : sanitizeCategoryName(input.categoryName);
  const rawDescription = sanitizeDescription(input.description);
  const description =
    rawDescription.length >= SCHEMA_LIMITS.DESCRIPTION_MIN
      ? rawDescription
      : isTransfer && accountName && toAccountName
        ? sanitizeDescription(`${accountName} → ${toAccountName}`)
        : '';
  const notes = sanitizeNotes(input.notes);
  const tags = sanitizeTags(input.tags);

  if (
    !Number.isInteger(amount) ||
    amount < SCHEMA_LIMITS.AMOUNT_MIN ||
    amount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('El monto debe ser un número entero positivo en COP.');
  }
  if (description.length < SCHEMA_LIMITS.DESCRIPTION_MIN) {
    throw new Error('Ingresa una descripción para el movimiento.');
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.date)) {
    throw new Error('Selecciona una fecha válida.');
  }
  if (isTransfer) {
    if (!SCHEMA_LIMITS.ID_REGEX.test(accountId)) {
      throw new Error('Selecciona la cuenta de origen.');
    }
    if (!SCHEMA_LIMITS.ID_REGEX.test(toAccountId)) {
      throw new Error('Selecciona la cuenta de destino.');
    }
    if (accountId === toAccountId) {
      throw new Error('La cuenta de origen y la de destino deben ser diferentes.');
    }
  } else if (!SCHEMA_LIMITS.ID_REGEX.test(categoryId)) {
    throw new Error('Selecciona una categoría válida.');
  }

  const monthKey = input.date.slice(0, 7);
  const txRef = doc(collection(db, 'users', userId, 'transactions'));
  const path = `users/${userId}/transactions/${txRef.id}`;

  const batch = writeBatch(db);
  batch.set(txRef, {
    userId,
    type: input.type,
    amount,
    categoryId,
    categoryName,
    accountId,
    accountName,
    toAccountId,
    toAccountName,
    description,
    date: input.date,
    monthKey,
    notes,
    ...(tags.length > 0 ? { tags } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const deltas = collectTransactionAccountDeltas(
    { type: input.type, amount, accountId, toAccountId },
    accounts,
    usdToCopRate,
  );
  for (const { account, delta } of deltas) {
    if (delta === 0) continue;
    const nextBalance = applyBalanceDelta(
      account.balance,
      delta,
      account.currency,
    );
    batch.update(doc(db, 'users', userId, 'accounts', account.id), {
      balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return txRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createTransactionsBatch(
  userId: string,
  items: TransactionInput[],
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Promise<number> {
  if (items.length === 0) {
    throw new Error('Agrega al menos un movimiento para guardar.');
  }
  if (items.length > 50) {
    throw new Error('Puedes registrar máximo 50 movimientos a la vez.');
  }

  const batch = writeBatch(db);
  const cumulativeDeltas = new Map<
    string,
    { account: FinancialAccount; delta: number }
  >();

  for (let i = 0; i < items.length; i += 1) {
    const input = items[i];
    const rowLabel = `Movimiento #${i + 1}`;
    const isTransfer = input.type === 'transfer';
    const amount = Math.round(input.amount);
    const accountId = input.accountId.trim();
    const accountName = accountId ? sanitizeAccountName(input.accountName) : '';
    const toAccountId = isTransfer ? (input.toAccountId ?? '').trim() : '';
    const toAccountName =
      isTransfer && toAccountId
        ? sanitizeAccountName(input.toAccountName ?? '')
        : '';
    const categoryId = isTransfer ? '' : input.categoryId.trim();
    const categoryName = isTransfer
      ? 'Entre cuentas'
      : sanitizeCategoryName(input.categoryName);
    const rawDescription = sanitizeDescription(input.description);
    const description =
      rawDescription.length >= SCHEMA_LIMITS.DESCRIPTION_MIN
        ? rawDescription
        : isTransfer && accountName && toAccountName
          ? sanitizeDescription(`${accountName} → ${toAccountName}`)
          : '';
    const notes = sanitizeNotes(input.notes);
    const tags = sanitizeTags(input.tags);

    if (
      !Number.isInteger(amount) ||
      amount < SCHEMA_LIMITS.AMOUNT_MIN ||
      amount > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      throw new Error(`${rowLabel}: el monto debe ser mayor a $ 0 COP.`);
    }
    if (description.length < SCHEMA_LIMITS.DESCRIPTION_MIN) {
      throw new Error(`${rowLabel}: ingresa una descripción.`);
    }
    if (!SCHEMA_LIMITS.DATE_REGEX.test(input.date)) {
      throw new Error(`${rowLabel}: selecciona una fecha válida.`);
    }
    if (isTransfer) {
      if (!SCHEMA_LIMITS.ID_REGEX.test(accountId)) {
        throw new Error(`${rowLabel}: selecciona la cuenta de origen.`);
      }
      if (!SCHEMA_LIMITS.ID_REGEX.test(toAccountId)) {
        throw new Error(`${rowLabel}: selecciona la cuenta de destino.`);
      }
      if (accountId === toAccountId) {
        throw new Error(
          `${rowLabel}: la cuenta de origen y destino deben ser diferentes.`,
        );
      }
    } else if (!SCHEMA_LIMITS.ID_REGEX.test(categoryId)) {
      throw new Error(`${rowLabel}: selecciona una categoría válida.`);
    }

    const monthKey = input.date.slice(0, 7);
    const txRef = doc(collection(db, 'users', userId, 'transactions'));
    batch.set(txRef, {
      userId,
      type: input.type,
      amount,
      categoryId,
      categoryName,
      accountId,
      accountName,
      toAccountId,
      toAccountName,
      description,
      date: input.date,
      monthKey,
      notes,
      ...(tags.length > 0 ? { tags } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const rowDeltas = collectTransactionAccountDeltas(
      { type: input.type, amount, accountId, toAccountId },
      accounts,
      usdToCopRate,
    );
    for (const { account, delta } of rowDeltas) {
      if (delta === 0) continue;
      const prev = cumulativeDeltas.get(account.id);
      if (prev) {
        prev.delta += delta;
      } else {
        cumulativeDeltas.set(account.id, { account, delta });
      }
    }
  }

  for (const { account, delta } of cumulativeDeltas.values()) {
    if (delta === 0) continue;
    const nextBalance = applyBalanceDelta(
      account.balance,
      delta,
      account.currency,
    );
    batch.update(doc(db, 'users', userId, 'accounts', account.id), {
      balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  const path = `users/${userId}/transactions`;
  try {
    await batch.commit();
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface ImportTransactionsBatchResult {
  importedCount: number;
  skippedCount: number;
}

export async function importTransactionsBatch(
  userId: string,
  items: TransactionInput[],
  targetAccount: FinancialAccount | null,
  options: {
    updateAccountBalance: boolean;
    usdToCopRate: number;
  },
): Promise<ImportTransactionsBatchResult> {
  const sanitizedRows: Array<{
    type: FlowType;
    amount: number;
    categoryId: string;
    categoryName: string;
    accountId: string;
    accountName: string;
    description: string;
    date: string;
    monthKey: string;
    notes: string;
  }> = [];

  let skippedCount = 0;

  for (const input of items) {
    if (input.type !== 'income' && input.type !== 'expense') {
      skippedCount += 1;
      continue;
    }

    const amount = Math.round(input.amount);
    const categoryId = input.categoryId.trim();
    const categoryName = sanitizeCategoryName(input.categoryName);
    const description = sanitizeDescription(input.description);
    const notes = sanitizeNotes(input.notes);
    const accountId = targetAccount ? targetAccount.id : '';
    const accountName = targetAccount
      ? sanitizeAccountName(targetAccount.name)
      : '';

    if (
      !Number.isInteger(amount) ||
      amount < SCHEMA_LIMITS.AMOUNT_MIN ||
      amount > SCHEMA_LIMITS.AMOUNT_MAX ||
      description.length < SCHEMA_LIMITS.DESCRIPTION_MIN ||
      !SCHEMA_LIMITS.DATE_REGEX.test(input.date) ||
      !SCHEMA_LIMITS.ID_REGEX.test(categoryId) ||
      categoryName.length < SCHEMA_LIMITS.CATEGORY_NAME_MIN
    ) {
      skippedCount += 1;
      continue;
    }

    sanitizedRows.push({
      type: input.type,
      amount,
      categoryId,
      categoryName,
      accountId,
      accountName,
      description,
      date: input.date,
      monthKey: input.date.slice(0, 7),
      notes,
    });
  }

  if (sanitizedRows.length === 0) {
    throw new Error('No hay movimientos válidos para importar.');
  }

  const CHUNK_SIZE = 200;
  const path = `users/${userId}/transactions`;
  let netAccountDelta = 0;

  try {
    for (let offset = 0; offset < sanitizedRows.length; offset += CHUNK_SIZE) {
      const chunk = sanitizedRows.slice(offset, offset + CHUNK_SIZE);
      const isLastChunk = offset + CHUNK_SIZE >= sanitizedRows.length;
      const batch = writeBatch(db);

      for (const row of chunk) {
        const txRef = doc(collection(db, 'users', userId, 'transactions'));
        batch.set(txRef, {
          userId,
          type: row.type,
          amount: row.amount,
          categoryId: row.categoryId,
          categoryName: row.categoryName,
          accountId: row.accountId,
          accountName: row.accountName,
          toAccountId: '',
          toAccountName: '',
          description: row.description,
          date: row.date,
          monthKey: row.monthKey,
          notes: row.notes,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (options.updateAccountBalance && targetAccount) {
          netAccountDelta += computeTransactionAccountDelta(
            row.type,
            row.amount,
            targetAccount,
            options.usdToCopRate,
          );
        }
      }

      if (
        isLastChunk &&
        options.updateAccountBalance &&
        targetAccount &&
        netAccountDelta !== 0
      ) {
        const nextBalance = applyBalanceDelta(
          targetAccount.balance,
          netAccountDelta,
          targetAccount.currency,
        );
        batch.update(doc(db, 'users', userId, 'accounts', targetAccount.id), {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    return {
      importedCount: sanitizedRows.length,
      skippedCount,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  userId: string,
  previousTx: Transaction,
  input: TransactionInput,
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Promise<void> {
  const isTransfer = input.type === 'transfer';
  const amount = Math.round(input.amount);
  const accountId = input.accountId.trim();
  const accountName = accountId ? sanitizeAccountName(input.accountName) : '';
  const toAccountId = isTransfer ? (input.toAccountId ?? '').trim() : '';
  const toAccountName =
    isTransfer && toAccountId
      ? sanitizeAccountName(input.toAccountName ?? '')
      : '';
  const categoryId = isTransfer ? '' : input.categoryId.trim();
  const categoryName = isTransfer
    ? 'Entre cuentas'
    : sanitizeCategoryName(input.categoryName);
  const rawDescription = sanitizeDescription(input.description);
  const description =
    rawDescription.length >= SCHEMA_LIMITS.DESCRIPTION_MIN
      ? rawDescription
      : isTransfer && accountName && toAccountName
        ? sanitizeDescription(`${accountName} → ${toAccountName}`)
        : '';
  const notes = sanitizeNotes(input.notes);
  const tags = sanitizeTags(input.tags);

  if (
    !Number.isInteger(amount) ||
    amount < SCHEMA_LIMITS.AMOUNT_MIN ||
    amount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('El monto debe ser un número entero positivo en COP.');
  }
  if (description.length < SCHEMA_LIMITS.DESCRIPTION_MIN) {
    throw new Error('Ingresa una descripción para el movimiento.');
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.date)) {
    throw new Error('Selecciona una fecha válida.');
  }
  if (isTransfer) {
    if (!SCHEMA_LIMITS.ID_REGEX.test(accountId)) {
      throw new Error('Selecciona la cuenta de origen.');
    }
    if (!SCHEMA_LIMITS.ID_REGEX.test(toAccountId)) {
      throw new Error('Selecciona la cuenta de destino.');
    }
    if (accountId === toAccountId) {
      throw new Error('La cuenta de origen y la de destino deben ser diferentes.');
    }
  } else if (!SCHEMA_LIMITS.ID_REGEX.test(categoryId)) {
    throw new Error('Selecciona una categoría válida.');
  }

  const monthKey = input.date.slice(0, 7);
  const path = `users/${userId}/transactions/${previousTx.id}`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', userId, 'transactions', previousTx.id), {
    type: input.type,
    amount,
    categoryId,
    categoryName,
    accountId,
    accountName,
    toAccountId,
    toAccountName,
    description,
    date: input.date,
    monthKey,
    notes,
    tags,
    updatedAt: serverTimestamp(),
  });

  // Compute atomic balance adjustments across old and new linked accounts
  const adjustments = new Map<string, number>();

  for (const { account, delta } of collectTransactionAccountDeltas(
    previousTx,
    accounts,
    usdToCopRate,
  )) {
    adjustments.set(account.id, (adjustments.get(account.id) ?? 0) - delta);
  }

  for (const { account, delta } of collectTransactionAccountDeltas(
    { type: input.type, amount, accountId, toAccountId },
    accounts,
    usdToCopRate,
  )) {
    adjustments.set(account.id, (adjustments.get(account.id) ?? 0) + delta);
  }

  for (const [accId, netDelta] of adjustments.entries()) {
    if (netDelta === 0) continue;
    const acc = accounts.find((a) => a.id === accId);
    if (!acc) continue;
    const nextBalance = applyBalanceDelta(acc.balance, netDelta, acc.currency);
    batch.update(doc(db, 'users', userId, 'accounts', acc.id), {
      balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(
  userId: string,
  tx: Transaction,
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Promise<void> {
  const path = `users/${userId}/transactions/${tx.id}`;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', userId, 'transactions', tx.id));

  for (const { account, delta } of collectTransactionAccountDeltas(
    tx,
    accounts,
    usdToCopRate,
  )) {
    if (delta === 0) continue;
    const nextBalance = applyBalanceDelta(
      account.balance,
      -delta,
      account.currency,
    );
    batch.update(doc(db, 'users', userId, 'accounts', account.id), {
      balance: nextBalance,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Debts & Partial Payments (Atomic Firestore Batches)
// -----------------------------------------------------------------------------

export function subscribeToDebts(
  userId: string,
  onData: (debts: Debt[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/debts`;
  const q = query(
    collection(db, 'users', userId, 'debts'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Debt[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId),
          title: String(d.title),
          creditor: String(d.creditor),
          totalAmount: Number(d.totalAmount),
          paidAmount: Number(d.paidAmount),
          status: d.status as DebtStatus,
          startDate: String(d.startDate),
          dueDate: String(d.dueDate ?? ''),
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });
      items.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeToDebtPayments(
  userId: string,
  debtId: string,
  onData: (payments: DebtPayment[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/debts/${debtId}/payments`;
  const q = query(
    collection(db, 'users', userId, 'debts', debtId, 'payments'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: DebtPayment[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId),
          debtId: String(d.debtId),
          amount: Number(d.amount),
          date: String(d.date),
          notes: String(d.notes ?? ''),
          linkedTransactionId: String(d.linkedTransactionId ?? ''),
          createdAt: toDate(d.createdAt),
        };
      });
      items.sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createDebt(
  userId: string,
  input: DebtInput,
): Promise<string> {
  const title = sanitizeDebtTitle(input.title);
  const creditor = sanitizeCreditor(input.creditor);
  const totalAmount = Math.round(input.totalAmount);
  const dueDate = input.dueDate.trim();
  const notes = sanitizeNotes(input.notes);

  if (title.length < SCHEMA_LIMITS.DEBT_TITLE_MIN) {
    throw new Error('Escribe un nombre para la deuda.');
  }
  if (creditor.length < SCHEMA_LIMITS.DEBT_CREDITOR_MIN) {
    throw new Error('Indica la entidad o persona acreedora.');
  }
  if (
    !Number.isInteger(totalAmount) ||
    totalAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
    totalAmount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un monto total válido en COP.');
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.startDate)) {
    throw new Error('Selecciona una fecha de inicio válida.');
  }
  if (dueDate.length > 0 && !SCHEMA_LIMITS.DATE_REGEX.test(dueDate)) {
    throw new Error('La fecha límite no tiene un formato válido.');
  }

  const path = `users/${userId}/debts`;
  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'debts'), {
      userId,
      title,
      creditor,
      totalAmount,
      paidAmount: 0,
      status: 'active',
      startDate: input.startDate,
      dueDate,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDebt(
  userId: string,
  existingDebt: Debt,
  input: DebtInput,
): Promise<void> {
  const title = sanitizeDebtTitle(input.title);
  const creditor = sanitizeCreditor(input.creditor);
  const totalAmount = Math.round(input.totalAmount);
  const dueDate = input.dueDate.trim();
  const notes = sanitizeNotes(input.notes);

  if (title.length < SCHEMA_LIMITS.DEBT_TITLE_MIN) {
    throw new Error('Escribe un nombre para la deuda.');
  }
  if (creditor.length < SCHEMA_LIMITS.DEBT_CREDITOR_MIN) {
    throw new Error('Indica la entidad o persona acreedora.');
  }
  if (
    !Number.isInteger(totalAmount) ||
    totalAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
    totalAmount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un monto total válido en COP.');
  }
  if (totalAmount < existingDebt.paidAmount) {
    throw new Error(
      'El monto total no puede ser menor al total ya abonado en esta deuda.',
    );
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.startDate)) {
    throw new Error('Selecciona una fecha de inicio válida.');
  }
  if (dueDate.length > 0 && !SCHEMA_LIMITS.DATE_REGEX.test(dueDate)) {
    throw new Error('La fecha límite no tiene un formato válido.');
  }

  const nextStatus: DebtStatus =
    existingDebt.paidAmount === totalAmount ? 'paid' : 'active';
  const path = `users/${userId}/debts/${existingDebt.id}`;

  try {
    await updateDoc(doc(db, 'users', userId, 'debts', existingDebt.id), {
      title,
      creditor,
      totalAmount,
      status: nextStatus,
      startDate: input.startDate,
      dueDate,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDebtWithPayments(
  userId: string,
  debtId: string,
): Promise<void> {
  const paymentsPath = `users/${userId}/debts/${debtId}/payments`;
  const debtPath = `users/${userId}/debts/${debtId}`;

  let paymentDocs;
  try {
    const snap = await getDocs(
      query(
        collection(db, 'users', userId, 'debts', debtId, 'payments'),
        where('userId', '==', userId),
      ),
    );
    paymentDocs = snap.docs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, paymentsPath);
  }

  try {
    const batch = writeBatch(db);
    for (const paymentDoc of paymentDocs) {
      batch.delete(paymentDoc.ref);
    }
    batch.delete(doc(db, 'users', userId, 'debts', debtId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, debtPath);
  }
}

export async function recordDebtPayment(
  userId: string,
  debt: Debt,
  input: DebtPaymentInput,
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Promise<{ nextStatus: DebtStatus; linkedTransactionId: string }> {
  const amount = Math.round(input.amount);
  const remaining = debt.totalAmount - debt.paidAmount;
  const notes = sanitizePaymentNotes(input.notes);

  if (remaining <= 0) {
    throw new Error('Esta deuda ya se encuentra saldada.');
  }
  if (!Number.isInteger(amount) || amount < SCHEMA_LIMITS.AMOUNT_MIN) {
    throw new Error('Ingresa un abono mayor a $ 0 en COP.');
  }
  if (amount > remaining) {
    throw new Error('El abono no puede superar el saldo pendiente de la deuda.');
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.date)) {
    throw new Error('Selecciona una fecha válida para el abono.');
  }

  const nextPaidAmount = debt.paidAmount + amount;
  const nextStatus: DebtStatus =
    nextPaidAmount === debt.totalAmount ? 'paid' : 'active';

  const batch = writeBatch(db);
  const debtRef = doc(db, 'users', userId, 'debts', debt.id);
  const paymentRef = doc(
    collection(db, 'users', userId, 'debts', debt.id, 'payments'),
  );

  let linkedTransactionId = '';

  if (input.recordAsExpense) {
    if (
      !input.expenseCategoryId ||
      !SCHEMA_LIMITS.ID_REGEX.test(input.expenseCategoryId) ||
      !input.expenseCategoryName
    ) {
      throw new Error(
        'Selecciona una categoría de gasto para reflejar el abono en Movimientos.',
      );
    }
    const txRef = doc(collection(db, 'users', userId, 'transactions'));
    linkedTransactionId = txRef.id;
    const txDescription = sanitizeDescription(`Abono deuda: ${debt.title}`);
    const txNotes = sanitizeNotes(
      notes ? `${debt.creditor} · ${notes}` : `Acreedor: ${debt.creditor}`,
    );
    const chosenAccountId = (input.expenseAccountId ?? '').trim();
    const chosenAccountName = chosenAccountId
      ? sanitizeAccountName(input.expenseAccountName ?? '')
      : '';

    batch.set(txRef, {
      userId,
      type: 'expense',
      amount,
      categoryId: input.expenseCategoryId,
      categoryName: sanitizeCategoryName(input.expenseCategoryName),
      accountId: chosenAccountId,
      accountName: chosenAccountName,
      description: txDescription,
      date: input.date,
      monthKey: input.date.slice(0, 7),
      notes: txNotes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (chosenAccountId) {
      const targetAcc = accounts.find((a) => a.id === chosenAccountId);
      if (targetAcc) {
        const delta = computeTransactionAccountDelta(
          'expense',
          amount,
          targetAcc,
          usdToCopRate,
        );
        const nextBalance = applyBalanceDelta(
          targetAcc.balance,
          delta,
          targetAcc.currency,
        );
        batch.update(doc(db, 'users', userId, 'accounts', targetAcc.id), {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  batch.set(paymentRef, {
    userId,
    debtId: debt.id,
    amount,
    date: input.date,
    notes,
    linkedTransactionId,
    createdAt: serverTimestamp(),
  });

  batch.update(debtRef, {
    paidAmount: nextPaidAmount,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });

  const path = `users/${userId}/debts/${debt.id}/payments/${paymentRef.id}`;
  try {
    await batch.commit();
    return { nextStatus, linkedTransactionId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDebtPayment(
  userId: string,
  debt: Debt,
  payment: DebtPayment,
): Promise<void> {
  const nextPaidAmount = Math.max(0, debt.paidAmount - payment.amount);
  const nextStatus: DebtStatus =
    nextPaidAmount === debt.totalAmount ? 'paid' : 'active';

  const batch = writeBatch(db);
  batch.delete(
    doc(db, 'users', userId, 'debts', debt.id, 'payments', payment.id),
  );
  batch.update(doc(db, 'users', userId, 'debts', debt.id), {
    paidAmount: nextPaidAmount,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });

  const path = `users/${userId}/debts/${debt.id}/payments/${payment.id}`;
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Recurring Expenses (Fixed Commitments & Subscriptions)
// -----------------------------------------------------------------------------

function sanitizeRecurringName(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.RECURRING_NAME_MAX);
}

function sanitizeRecurringProvider(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.RECURRING_PROVIDER_MAX);
}

function normalizeBillingDay(day: number): number {
  const rounded = Math.round(day);
  if (!Number.isInteger(rounded)) return 1;
  return Math.min(31, Math.max(1, rounded));
}

export function subscribeToRecurringExpenses(
  userId: string,
  onData: (items: RecurringExpense[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/recurringExpenses`;
  const q = query(
    collection(db, 'users', userId, 'recurringExpenses'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: RecurringExpense[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const freqRaw = String(d.frequency ?? 'monthly');
        const frequency: RecurringFrequency = VALID_RECURRING_FREQUENCIES.has(
          freqRaw,
        )
          ? (freqRaw as RecurringFrequency)
          : 'monthly';
        const sectionRaw = String(d.section ?? 'personal');
        const section: RecurringSection = VALID_RECURRING_SECTIONS.has(
          sectionRaw,
        )
          ? (sectionRaw as RecurringSection)
          : 'personal';

        return {
          id: docSnap.id,
          userId: String(d.userId),
          name: String(d.name),
          provider: String(d.provider ?? ''),
          amount: Number(d.amount ?? 0),
          variableAmount: Boolean(d.variableAmount),
          section,
          frequency,
          billingDay: normalizeBillingDay(Number(d.billingDay ?? 1)),
          categoryId: String(d.categoryId),
          categoryName: String(d.categoryName),
          accountId: String(d.accountId ?? ''),
          accountName: String(d.accountName ?? ''),
          autoDebit: Boolean(d.autoDebit),
          active: d.active !== false,
          lastPaidMonth: String(d.lastPaidMonth ?? ''),
          lastPaidDate: String(d.lastPaidDate ?? ''),
          lastPaidAmount: Math.max(0, Math.round(Number(d.lastPaidAmount ?? 0))),
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });

      items.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        if (a.billingDay !== b.billingDay) return a.billingDay - b.billingDay;
        return a.name.localeCompare(b.name, 'es');
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createRecurringExpense(
  userId: string,
  input: RecurringExpenseInput,
): Promise<string> {
  const name = sanitizeRecurringName(input.name);
  const provider = sanitizeRecurringProvider(input.provider);
  const variableAmount = Boolean(input.variableAmount);
  const section: RecurringSection =
    input.section === 'work' ? 'work' : 'personal';
  const amount = Math.max(0, Math.round(input.amount));
  const billingDay = normalizeBillingDay(input.billingDay);
  const categoryName = sanitizeCategoryName(input.categoryName);
  const accountId = input.accountId.trim();
  const accountName = accountId ? sanitizeAccountName(input.accountName) : '';
  const notes = sanitizeNotes(input.notes);

  if (name.length < SCHEMA_LIMITS.RECURRING_NAME_MIN) {
    throw new Error('Escribe un nombre para este gasto recurrente.');
  }
  const minAllowed = variableAmount ? 0 : SCHEMA_LIMITS.AMOUNT_MIN;
  if (
    !Number.isInteger(amount) ||
    amount < minAllowed ||
    amount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error(
      variableAmount
        ? 'Ingresa un monto estimado válido en COP (o déjalo en 0).'
        : 'Ingresa un monto positivo válido en COP.',
    );
  }
  if (!VALID_RECURRING_FREQUENCIES.has(input.frequency)) {
    throw new Error('Selecciona una frecuencia válida.');
  }
  if (!SCHEMA_LIMITS.ID_REGEX.test(input.categoryId)) {
    throw new Error('Selecciona una categoría de gasto válida.');
  }

  const path = `users/${userId}/recurringExpenses`;
  try {
    const docRef = await addDoc(
      collection(db, 'users', userId, 'recurringExpenses'),
      {
        userId,
        name,
        provider,
        amount,
        variableAmount,
        section,
        frequency: input.frequency,
        billingDay,
        categoryId: input.categoryId,
        categoryName,
        accountId,
        accountName,
        autoDebit: Boolean(input.autoDebit),
        active: Boolean(input.active),
        lastPaidMonth: '',
        lastPaidDate: '',
        lastPaidAmount: 0,
        notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    );
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRecurringExpense(
  userId: string,
  recurringId: string,
  input: RecurringExpenseInput,
): Promise<void> {
  const name = sanitizeRecurringName(input.name);
  const provider = sanitizeRecurringProvider(input.provider);
  const variableAmount = Boolean(input.variableAmount);
  const section: RecurringSection =
    input.section === 'work' ? 'work' : 'personal';
  const amount = Math.max(0, Math.round(input.amount));
  const billingDay = normalizeBillingDay(input.billingDay);
  const categoryName = sanitizeCategoryName(input.categoryName);
  const accountId = input.accountId.trim();
  const accountName = accountId ? sanitizeAccountName(input.accountName) : '';
  const notes = sanitizeNotes(input.notes);

  if (name.length < SCHEMA_LIMITS.RECURRING_NAME_MIN) {
    throw new Error('Escribe un nombre para este gasto recurrente.');
  }
  const minAllowed = variableAmount ? 0 : SCHEMA_LIMITS.AMOUNT_MIN;
  if (
    !Number.isInteger(amount) ||
    amount < minAllowed ||
    amount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error(
      variableAmount
        ? 'Ingresa un monto estimado válido en COP (o déjalo en 0).'
        : 'Ingresa un monto positivo válido en COP.',
    );
  }
  if (!VALID_RECURRING_FREQUENCIES.has(input.frequency)) {
    throw new Error('Selecciona una frecuencia válida.');
  }
  if (!SCHEMA_LIMITS.ID_REGEX.test(input.categoryId)) {
    throw new Error('Selecciona una categoría de gasto válida.');
  }

  const path = `users/${userId}/recurringExpenses/${recurringId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringExpenses', recurringId), {
      name,
      provider,
      amount,
      variableAmount,
      section,
      frequency: input.frequency,
      billingDay,
      categoryId: input.categoryId,
      categoryName,
      accountId,
      accountName,
      autoDebit: Boolean(input.autoDebit),
      active: Boolean(input.active),
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleRecurringExpenseActive(
  userId: string,
  recurringId: string,
  active: boolean,
): Promise<void> {
  const path = `users/${userId}/recurringExpenses/${recurringId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'recurringExpenses', recurringId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordRecurringExpensePayment(
  userId: string,
  recurring: RecurringExpense,
  options: {
    date: string;
    amount: number;
    recordInTransactions: boolean;
    updateEstimate?: boolean;
    accounts: FinancialAccount[];
    usdToCopRate: number;
  },
): Promise<{ linkedTransactionId: string }> {
  const amount = Math.round(options.amount);
  if (
    !Number.isInteger(amount) ||
    amount < SCHEMA_LIMITS.AMOUNT_MIN ||
    amount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un monto válido en COP.');
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(options.date)) {
    throw new Error('Selecciona una fecha válida.');
  }

  const monthKey = options.date.slice(0, 7);
  const batch = writeBatch(db);
  const recRef = doc(db, 'users', userId, 'recurringExpenses', recurring.id);

  let linkedTransactionId = '';

  if (options.recordInTransactions) {
    const txRef = doc(collection(db, 'users', userId, 'transactions'));
    linkedTransactionId = txRef.id;

    const description = sanitizeDescription(
      recurring.provider
        ? `${recurring.name} · ${recurring.provider}`
        : recurring.name,
    );
    const notes = sanitizeNotes(
      recurring.notes
        ? `Gasto recurrente · ${recurring.notes}`
        : recurring.variableAmount
          ? 'Gasto recurrente de monto variable'
          : 'Gasto recurrente registrado',
    );

    const targetAccount = recurring.accountId
      ? options.accounts.find((a) => a.id === recurring.accountId)
      : undefined;
    const validAccountId = targetAccount ? targetAccount.id : '';
    const validAccountName = targetAccount
      ? sanitizeAccountName(targetAccount.name)
      : '';

    batch.set(txRef, {
      userId,
      type: 'expense',
      amount,
      categoryId: recurring.categoryId,
      categoryName: sanitizeCategoryName(recurring.categoryName),
      accountId: validAccountId,
      accountName: validAccountName,
      description,
      date: options.date,
      monthKey,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (targetAccount) {
      const delta = computeTransactionAccountDelta(
        'expense',
        amount,
        targetAccount,
        options.usdToCopRate,
      );
      const nextBalance = applyBalanceDelta(
        targetAccount.balance,
        delta,
        targetAccount.currency,
      );
      batch.update(doc(db, 'users', userId, 'accounts', targetAccount.id), {
        balance: nextBalance,
        updatedAt: serverTimestamp(),
      });
    }
  }

  const recurringUpdate: Record<string, unknown> = {
    lastPaidMonth: monthKey,
    lastPaidDate: options.date,
    lastPaidAmount: amount,
    updatedAt: serverTimestamp(),
  };

  if (recurring.variableAmount && options.updateEstimate) {
    recurringUpdate.amount = amount;
  }

  batch.update(recRef, recurringUpdate);

  const path = `users/${userId}/recurringExpenses/${recurring.id}`;
  try {
    await batch.commit();
    return { linkedTransactionId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteRecurringExpense(
  userId: string,
  recurringId: string,
): Promise<void> {
  const path = `users/${userId}/recurringExpenses/${recurringId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'recurringExpenses', recurringId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Monthly Category Budgets
// -----------------------------------------------------------------------------

function sanitizeBudgetNotes(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.BUDGET_NOTES_MAX);
}

function normalizeAlertThreshold(value: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded)) return 80;
  return Math.min(
    SCHEMA_LIMITS.BUDGET_ALERT_MAX,
    Math.max(SCHEMA_LIMITS.BUDGET_ALERT_MIN, rounded),
  );
}

export function subscribeToBudgets(
  userId: string,
  onData: (budgets: CategoryBudget[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/budgets`;
  const q = query(
    collection(db, 'users', userId, 'budgets'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: CategoryBudget[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId),
          categoryId: String(d.categoryId),
          categoryName: String(d.categoryName),
          monthlyLimit: Math.max(1, Math.round(Number(d.monthlyLimit ?? 0))),
          alertThresholdPct: normalizeAlertThreshold(
            Number(d.alertThresholdPct ?? 80),
          ),
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });
      items.sort((a, b) => a.categoryName.localeCompare(b.categoryName, 'es'));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function saveCategoryBudget(
  userId: string,
  input: CategoryBudgetInput,
  isExisting: boolean,
): Promise<void> {
  const categoryId = input.categoryId.trim();
  const categoryName = sanitizeCategoryName(input.categoryName);
  const monthlyLimit = Math.round(input.monthlyLimit);
  const alertThresholdPct = normalizeAlertThreshold(input.alertThresholdPct);
  const notes = sanitizeBudgetNotes(input.notes);

  if (!SCHEMA_LIMITS.ID_REGEX.test(categoryId)) {
    throw new Error('Selecciona una categoría de gasto válida.');
  }
  if (categoryName.length < SCHEMA_LIMITS.CATEGORY_NAME_MIN) {
    throw new Error('La categoría seleccionada no tiene un nombre válido.');
  }
  if (
    !Number.isInteger(monthlyLimit) ||
    monthlyLimit < SCHEMA_LIMITS.AMOUNT_MIN ||
    monthlyLimit > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un tope mensual válido mayor a $ 0 en COP.');
  }

  const budgetRef = doc(db, 'users', userId, 'budgets', categoryId);
  const path = `users/${userId}/budgets/${categoryId}`;

  if (isExisting) {
    try {
      await updateDoc(budgetRef, {
        categoryName,
        monthlyLimit,
        alertThresholdPct,
        notes,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(budgetRef, {
        userId,
        categoryId,
        categoryName,
        monthlyLimit,
        alertThresholdPct,
        notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function deleteCategoryBudget(
  userId: string,
  budgetId: string,
): Promise<void> {
  const path = `users/${userId}/budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Savings Goals
// -----------------------------------------------------------------------------

function sanitizeGoalName(raw: string): string {
  return raw.trim().slice(0, SCHEMA_LIMITS.GOAL_NAME_MAX);
}

export function subscribeToGoals(
  userId: string,
  onData: (goals: SavingsGoal[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/goals`;
  const q = query(
    collection(db, 'users', userId, 'goals'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavingsGoal[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const status: SavingsGoalStatus =
          d.status === 'completed' ? 'completed' : 'active';
        return {
          id: docSnap.id,
          userId: String(d.userId),
          name: String(d.name),
          targetAmount: Math.max(1, Math.round(Number(d.targetAmount ?? 0))),
          currentAmount: Math.max(0, Math.round(Number(d.currentAmount ?? 0))),
          linkedAccountId: String(d.linkedAccountId ?? ''),
          linkedAccountName: String(d.linkedAccountName ?? ''),
          monthlyContribution: Math.max(
            0,
            Math.round(Number(d.monthlyContribution ?? 0)),
          ),
          targetDate: String(d.targetDate ?? ''),
          colorHex: normalizeHexColor(
            typeof d.colorHex === 'string' ? d.colorHex : undefined,
            '#1B4D3E',
          ),
          status,
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });

      items.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        if (a.targetDate && b.targetDate && a.targetDate !== b.targetDate) {
          return a.targetDate.localeCompare(b.targetDate);
        }
        if (a.targetDate && !b.targetDate) return -1;
        if (!a.targetDate && b.targetDate) return 1;
        return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createSavingsGoal(
  userId: string,
  input: SavingsGoalInput,
): Promise<string> {
  const name = sanitizeGoalName(input.name);
  const targetAmount = Math.round(input.targetAmount);
  const linkedAccountId = input.linkedAccountId.trim();
  const linkedAccountName = linkedAccountId
    ? sanitizeAccountName(input.linkedAccountName)
    : '';
  const currentAmount = linkedAccountId
    ? 0
    : Math.max(0, Math.round(input.currentAmount));
  const monthlyContribution = Math.max(0, Math.round(input.monthlyContribution));
  const targetDate = input.targetDate.trim();
  const colorHex = normalizeHexColor(input.colorHex, '#1B4D3E');
  const notes = sanitizeNotes(input.notes);

  if (name.length < SCHEMA_LIMITS.GOAL_NAME_MIN) {
    throw new Error('Escribe un nombre para tu meta de ahorro.');
  }
  if (
    !Number.isInteger(targetAmount) ||
    targetAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
    targetAmount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un monto objetivo válido en COP.');
  }
  if (currentAmount < 0 || currentAmount > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un monto inicial válido (mayor o igual a $ 0).');
  }
  if (
    monthlyContribution < 0 ||
    monthlyContribution > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un aporte mensual planeado válido.');
  }
  if (linkedAccountId && !SCHEMA_LIMITS.ID_REGEX.test(linkedAccountId)) {
    throw new Error('La cuenta vinculada seleccionada no es válida.');
  }
  if (targetDate && !SCHEMA_LIMITS.DATE_REGEX.test(targetDate)) {
    throw new Error('La fecha objetivo no tiene un formato válido.');
  }

  const path = `users/${userId}/goals`;
  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'goals'), {
      userId,
      name,
      targetAmount,
      currentAmount,
      linkedAccountId,
      linkedAccountName,
      monthlyContribution,
      targetDate,
      colorHex,
      status: 'active',
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSavingsGoal(
  userId: string,
  goalId: string,
  input: SavingsGoalInput,
): Promise<void> {
  const name = sanitizeGoalName(input.name);
  const targetAmount = Math.round(input.targetAmount);
  const linkedAccountId = input.linkedAccountId.trim();
  const linkedAccountName = linkedAccountId
    ? sanitizeAccountName(input.linkedAccountName)
    : '';
  const currentAmount = linkedAccountId
    ? 0
    : Math.max(0, Math.round(input.currentAmount));
  const monthlyContribution = Math.max(0, Math.round(input.monthlyContribution));
  const targetDate = input.targetDate.trim();
  const colorHex = normalizeHexColor(input.colorHex, '#1B4D3E');
  const notes = sanitizeNotes(input.notes);

  if (name.length < SCHEMA_LIMITS.GOAL_NAME_MIN) {
    throw new Error('Escribe un nombre para tu meta de ahorro.');
  }
  if (
    !Number.isInteger(targetAmount) ||
    targetAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
    targetAmount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un monto objetivo válido en COP.');
  }
  if (currentAmount < 0 || currentAmount > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('Ingresa un monto ahorrado válido (mayor o igual a $ 0).');
  }
  if (
    monthlyContribution < 0 ||
    monthlyContribution > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('Ingresa un aporte mensual planeado válido.');
  }
  if (linkedAccountId && !SCHEMA_LIMITS.ID_REGEX.test(linkedAccountId)) {
    throw new Error('La cuenta vinculada seleccionada no es válida.');
  }
  if (targetDate && !SCHEMA_LIMITS.DATE_REGEX.test(targetDate)) {
    throw new Error('La fecha objetivo no tiene un formato válido.');
  }

  const path = `users/${userId}/goals/${goalId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'goals', goalId), {
      name,
      targetAmount,
      currentAmount,
      linkedAccountId,
      linkedAccountName,
      monthlyContribution,
      targetDate,
      colorHex,
      notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSavingsGoalAmount(
  userId: string,
  goalId: string,
  nextAmount: number,
): Promise<void> {
  const normalized = Math.max(0, Math.round(nextAmount));
  if (normalized > SCHEMA_LIMITS.AMOUNT_MAX) {
    throw new Error('El monto supera el límite permitido.');
  }

  const path = `users/${userId}/goals/${goalId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'goals', goalId), {
      currentAmount: normalized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeSavingsGoal(
  userId: string,
  goalId: string,
  finalAmount: number,
): Promise<void> {
  const normalized = Math.max(
    0,
    Math.min(SCHEMA_LIMITS.AMOUNT_MAX, Math.round(finalAmount)),
  );
  const path = `users/${userId}/goals/${goalId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'goals', goalId), {
      status: 'completed',
      currentAmount: normalized,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavingsGoal(
  userId: string,
  goalId: string,
): Promise<void> {
  const path = `users/${userId}/goals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'goals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =============================================================================
// Receivables ("Me deben" & Gastos compartidos)
// =============================================================================

export function subscribeToReceivables(
  userId: string,
  onData: (items: Receivable[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/receivables`;
  const q = query(
    collection(db, 'users', userId, 'receivables'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: Receivable[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const rawStatus = String(d.status ?? 'pending');
        const status: ReceivableStatus =
          rawStatus === 'settled' ? 'settled' : 'pending';
        const rawKind = String(d.kind ?? 'loan');
        const kind: ReceivableKind =
          rawKind === 'shared_expense' ? 'shared_expense' : 'loan';
        return {
          id: docSnap.id,
          userId: String(d.userId),
          personName: String(d.personName ?? ''),
          title: String(d.title ?? ''),
          kind,
          totalAmount: Math.max(0, Math.round(Number(d.totalAmount ?? 0))),
          collectedAmount: Math.max(
            0,
            Math.round(Number(d.collectedAmount ?? 0)),
          ),
          status,
          date: String(d.date ?? ''),
          dueDate: String(d.dueDate ?? ''),
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });

      items.sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        return b.date.localeCompare(a.date);
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

function validateReceivableFields(input: ReceivableInput) {
  const personName = input.personName
    .trim()
    .slice(0, SCHEMA_LIMITS.RECEIVABLE_PERSON_MAX);
  const title = input.title.trim().slice(0, SCHEMA_LIMITS.RECEIVABLE_TITLE_MAX);
  const totalAmount = Math.round(input.totalAmount);
  const dueDate = input.dueDate.trim();
  const notes = sanitizeNotes(input.notes);
  const kind: ReceivableKind =
    input.kind === 'shared_expense' ? 'shared_expense' : 'loan';

  if (personName.length < SCHEMA_LIMITS.RECEIVABLE_PERSON_MIN) {
    throw new Error('Ingresa el nombre de la persona que te debe.');
  }
  if (title.length < SCHEMA_LIMITS.RECEIVABLE_TITLE_MIN) {
    throw new Error('Ingresa el concepto del préstamo o gasto compartido.');
  }
  if (
    !Number.isInteger(totalAmount) ||
    totalAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
    totalAmount > SCHEMA_LIMITS.AMOUNT_MAX
  ) {
    throw new Error('El monto por cobrar debe ser un entero positivo en COP.');
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.date)) {
    throw new Error('Selecciona una fecha válida.');
  }
  if (dueDate.length > 0 && !SCHEMA_LIMITS.DATE_REGEX.test(dueDate)) {
    throw new Error('La fecha estimada de pago no es válida.');
  }

  return { personName, title, kind, totalAmount, date: input.date, dueDate, notes };
}

export async function createReceivable(
  userId: string,
  input: ReceivableInput,
): Promise<string> {
  const clean = validateReceivableFields(input);
  const path = `users/${userId}/receivables`;
  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'receivables'), {
      userId,
      personName: clean.personName,
      title: clean.title,
      kind: clean.kind,
      totalAmount: clean.totalAmount,
      collectedAmount: 0,
      status: 'pending' as ReceivableStatus,
      date: clean.date,
      dueDate: clean.dueDate,
      notes: clean.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createSharedReceivablesBatch(
  userId: string,
  items: ReceivableInput[],
): Promise<number> {
  if (items.length === 0) {
    throw new Error('Agrega al menos una persona para dividir el gasto.');
  }
  const path = `users/${userId}/receivables`;
  const batch = writeBatch(db);
  let count = 0;

  for (const item of items.slice(0, 30)) {
    const clean = validateReceivableFields(item);
    const ref = doc(collection(db, 'users', userId, 'receivables'));
    batch.set(ref, {
      userId,
      personName: clean.personName,
      title: clean.title,
      kind: clean.kind,
      totalAmount: clean.totalAmount,
      collectedAmount: 0,
      status: 'pending' as ReceivableStatus,
      date: clean.date,
      dueDate: clean.dueDate,
      notes: clean.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }

  try {
    await batch.commit();
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReceivable(
  userId: string,
  existing: Receivable,
  input: ReceivableInput,
): Promise<void> {
  const clean = validateReceivableFields(input);
  if (clean.totalAmount < existing.collectedAmount) {
    throw new Error(
      'El monto total no puede ser menor a lo que ya te han abonado.',
    );
  }
  const nextStatus: ReceivableStatus =
    existing.collectedAmount >= clean.totalAmount ? 'settled' : 'pending';
  const path = `users/${userId}/receivables/${existing.id}`;

  try {
    await updateDoc(doc(db, 'users', userId, 'receivables', existing.id), {
      personName: clean.personName,
      title: clean.title,
      kind: clean.kind,
      totalAmount: clean.totalAmount,
      status: nextStatus,
      date: clean.date,
      dueDate: clean.dueDate,
      notes: clean.notes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function recordReceivableCollection(
  userId: string,
  receivable: Receivable,
  input: ReceivableCollectionInput,
  accounts: FinancialAccount[],
  usdToCopRate: number,
): Promise<{ nextStatus: ReceivableStatus; linkedTransactionId: string }> {
  const amount = Math.round(input.amount);
  const remaining = Math.max(0, receivable.totalAmount - receivable.collectedAmount);
  if (
    !Number.isInteger(amount) ||
    amount < SCHEMA_LIMITS.AMOUNT_MIN ||
    amount > remaining
  ) {
    throw new Error(
      'Ingresa un abono válido que no supere el saldo pendiente por cobrar.',
    );
  }
  if (!SCHEMA_LIMITS.DATE_REGEX.test(input.date)) {
    throw new Error('Selecciona una fecha válida para el cobro.');
  }

  const nextCollected = receivable.collectedAmount + amount;
  const nextStatus: ReceivableStatus =
    nextCollected >= receivable.totalAmount ? 'settled' : 'pending';

  const batch = writeBatch(db);
  const recRef = doc(db, 'users', userId, 'receivables', receivable.id);
  batch.update(recRef, {
    collectedAmount: nextCollected,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });

  let linkedTransactionId = '';
  if (input.recordAsIncome) {
    const categoryId = (input.incomeCategoryId ?? '').trim();
    const categoryName = sanitizeCategoryName(
      input.incomeCategoryName ?? 'Otros ingresos',
    );
    if (!SCHEMA_LIMITS.ID_REGEX.test(categoryId)) {
      throw new Error('Selecciona una categoría de ingreso válida.');
    }

    const accountId = (input.incomeAccountId ?? '').trim();
    const targetAcc = accountId
      ? accounts.find((a) => a.id === accountId)
      : undefined;
    const accountName = targetAcc ? sanitizeAccountName(targetAcc.name) : '';

    const txRef = doc(collection(db, 'users', userId, 'transactions'));
    linkedTransactionId = txRef.id;
    batch.set(txRef, {
      userId,
      type: 'income',
      amount,
      categoryId,
      categoryName,
      accountId: targetAcc?.id ?? '',
      accountName,
      toAccountId: '',
      toAccountName: '',
      description: sanitizeDescription(
        `Cobro ${receivable.personName}: ${receivable.title}`,
      ),
      date: input.date,
      monthKey: input.date.slice(0, 7),
      notes: sanitizeNotes(input.notes),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (targetAcc) {
      const delta = computeTransactionAccountDelta(
        'income',
        amount,
        targetAcc,
        usdToCopRate,
      );
      if (delta !== 0) {
        const nextBalance = applyBalanceDelta(
          targetAcc.balance,
          delta,
          targetAcc.currency,
        );
        batch.update(doc(db, 'users', userId, 'accounts', targetAcc.id), {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        });
      }
    }
  }

  const path = `users/${userId}/receivables/${receivable.id}`;
  try {
    await batch.commit();
    return { nextStatus, linkedTransactionId };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReceivable(
  userId: string,
  receivableId: string,
): Promise<void> {
  const path = `users/${userId}/receivables/${receivableId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'receivables', receivableId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Auto-Categorization Rules
// -----------------------------------------------------------------------------

export function subscribeToAutoRules(
  userId: string,
  onData: (rules: AutoCategorizationRule[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/autoRules`;
  const q = query(
    collection(db, 'users', userId, 'autoRules'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AutoCategorizationRule[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const matchType: AutoRuleMatchType =
          d.matchType === 'starts_with' ? 'starts_with' : 'contains';
        const flowType: FlowType = d.flowType === 'income' ? 'income' : 'expense';
        return {
          id: docSnap.id,
          userId: String(d.userId),
          keyword: String(d.keyword ?? ''),
          matchType,
          flowType,
          categoryId: String(d.categoryId ?? ''),
          categoryName: String(d.categoryName ?? ''),
          accountId: String(d.accountId ?? ''),
          accountName: String(d.accountName ?? ''),
          active: d.active !== false,
          createdAt: toDate(d.createdAt),
          updatedAt: toDate(d.updatedAt),
        };
      });

      items.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return a.keyword.localeCompare(b.keyword, 'es-CO');
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createAutoRule(
  userId: string,
  input: AutoRuleInput,
): Promise<string> {
  const keyword = input.keyword
    .trim()
    .slice(0, SCHEMA_LIMITS.RULE_KEYWORD_MAX);
  if (keyword.length < SCHEMA_LIMITS.RULE_KEYWORD_MIN) {
    throw new Error('Escribe una palabra clave de al menos 2 caracteres.');
  }
  if (!input.categoryId || !input.categoryName.trim()) {
    throw new Error('Selecciona la categoría que se asignará automáticamente.');
  }

  const path = `users/${userId}/autoRules`;
  try {
    const ref = await addDoc(collection(db, 'users', userId, 'autoRules'), {
      userId,
      keyword,
      matchType: input.matchType === 'starts_with' ? 'starts_with' : 'contains',
      flowType: input.flowType === 'income' ? 'income' : 'expense',
      categoryId: input.categoryId,
      categoryName: sanitizeCategoryName(input.categoryName),
      accountId: input.accountId || '',
      accountName: sanitizeAccountName(input.accountName || ''),
      active: input.active !== false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAutoRule(
  userId: string,
  ruleId: string,
  input: AutoRuleInput,
): Promise<void> {
  const keyword = input.keyword
    .trim()
    .slice(0, SCHEMA_LIMITS.RULE_KEYWORD_MAX);
  if (keyword.length < SCHEMA_LIMITS.RULE_KEYWORD_MIN) {
    throw new Error('Escribe una palabra clave de al menos 2 caracteres.');
  }
  if (!input.categoryId || !input.categoryName.trim()) {
    throw new Error('Selecciona una categoría válida.');
  }

  const path = `users/${userId}/autoRules/${ruleId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'autoRules', ruleId), {
      keyword,
      matchType: input.matchType === 'starts_with' ? 'starts_with' : 'contains',
      flowType: input.flowType === 'income' ? 'income' : 'expense',
      categoryId: input.categoryId,
      categoryName: sanitizeCategoryName(input.categoryName),
      accountId: input.accountId || '',
      accountName: sanitizeAccountName(input.accountName || ''),
      active: input.active !== false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleAutoRuleActive(
  userId: string,
  ruleId: string,
  active: boolean,
): Promise<void> {
  const path = `users/${userId}/autoRules/${ruleId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'autoRules', ruleId), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAutoRule(
  userId: string,
  ruleId: string,
): Promise<void> {
  const path = `users/${userId}/autoRules/${ruleId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'autoRules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Balance Update History
// -----------------------------------------------------------------------------

export function subscribeToBalanceUpdates(
  userId: string,
  onData: (items: BalanceUpdateLog[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/balanceUpdates`;
  const q = query(
    collection(db, 'users', userId, 'balanceUpdates'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: BalanceUpdateLog[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const source: BalanceUpdateSource =
          d.source === 'screenshot'
            ? 'screenshot'
            : d.source === 'interest'
              ? 'interest'
              : 'manual';
        const currency: AccountCurrency = d.currency === 'USD' ? 'USD' : 'COP';
        return {
          id: docSnap.id,
          userId: String(d.userId ?? userId),
          accountId: String(d.accountId ?? ''),
          accountName: String(d.accountName ?? ''),
          institution: String(d.institution ?? ''),
          accountKind: (d.accountKind as AccountKind) ?? 'savings',
          currency,
          previousBalance: Number(d.previousBalance ?? 0),
          newBalance: Number(d.newBalance ?? 0),
          delta: Number(d.delta ?? 0),
          deltaCOP: Math.round(Number(d.deltaCOP ?? 0)),
          previousCryptoQuantity: Number(d.previousCryptoQuantity ?? 0),
          newCryptoQuantity: Number(d.newCryptoQuantity ?? 0),
          cryptoSymbol: String(d.cryptoSymbol ?? ''),
          source,
          date: String(d.date ?? ''),
          linkedTransactionId: String(d.linkedTransactionId ?? ''),
          notes: String(d.notes ?? ''),
          createdAt: toDate(d.createdAt),
        };
      });

      items.sort((a, b) => {
        const timeA = a.createdAt ? a.createdAt.getTime() : 0;
        const timeB = b.createdAt ? b.createdAt.getTime() : 0;
        if (timeB !== timeA) return timeB - timeA;
        return b.date.localeCompare(a.date);
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function deleteBalanceUpdateLog(
  userId: string,
  updateId: string,
): Promise<void> {
  const path = `users/${userId}/balanceUpdates/${updateId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'balanceUpdates', updateId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Receipt & Screenshot Captures Gallery (Metadata in Firestore, Media in IndexedDB)
// -----------------------------------------------------------------------------

const VALID_CAPTURE_KINDS = new Set<string>([
  'movement',
  'balance_update',
  'batch',
  'manual_photo',
]);

export function subscribeToReceiptCaptures(
  userId: string,
  onData: (items: ReceiptCapture[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const path = `users/${userId}/receiptCaptures`;
  const q = query(
    collection(db, 'users', userId, 'receiptCaptures'),
    where('userId', '==', userId),
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ReceiptCapture[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        const rawKind = String(d.kind ?? 'movement');
        const kind: ReceiptCaptureKind = VALID_CAPTURE_KINDS.has(rawKind)
          ? (rawKind as ReceiptCaptureKind)
          : 'movement';
        return {
          id: docSnap.id,
          userId: String(d.userId ?? userId),
          kind,
          title: String(d.title ?? 'Captura'),
          entity: String(d.entity ?? ''),
          amountCOP: Math.max(0, Math.round(Number(d.amountCOP ?? 0))),
          date: String(d.date ?? ''),
          accountName: String(d.accountName ?? ''),
          summary: String(d.summary ?? ''),
          fileName: String(d.fileName ?? ''),
          createdAt: toDate(d.createdAt),
        };
      });

      items.sort((a, b) => {
        const timeA = a.createdAt ? a.createdAt.getTime() : 0;
        const timeB = b.createdAt ? b.createdAt.getTime() : 0;
        if (timeB !== timeA) return timeB - timeA;
        return b.date.localeCompare(a.date);
      });

      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createReceiptCapture(
  userId: string,
  input: ReceiptCaptureInput,
): Promise<string> {
  const kind: ReceiptCaptureKind = VALID_CAPTURE_KINDS.has(input.kind)
    ? input.kind
    : 'manual_photo';
  const title =
    (input.title ?? '').trim().slice(0, SCHEMA_LIMITS.CAPTURE_TITLE_MAX) ||
    'Captura guardada';
  const entity = (input.entity ?? '')
    .trim()
    .slice(0, SCHEMA_LIMITS.CAPTURE_ENTITY_MAX);
  const amountCOP = Math.min(
    SCHEMA_LIMITS.AMOUNT_MAX,
    Math.max(0, Math.round(Number.isFinite(input.amountCOP) ? input.amountCOP : 0)),
  );
  const rawDate = (input.date ?? '').trim();
  const date = SCHEMA_LIMITS.DATE_REGEX.test(rawDate)
    ? rawDate
    : getTodayDateKey();
  const accountName = (input.accountName ?? '')
    .trim()
    .slice(0, SCHEMA_LIMITS.ACCOUNT_NAME_MAX);
  const summary = (input.summary ?? '')
    .trim()
    .slice(0, SCHEMA_LIMITS.CAPTURE_SUMMARY_MAX);
  const fileName = (input.fileName ?? '')
    .trim()
    .slice(0, SCHEMA_LIMITS.CAPTURE_FILENAME_MAX);

  const path = `users/${userId}/receiptCaptures`;
  try {
    const ref = await addDoc(collection(db, 'users', userId, 'receiptCaptures'), {
      userId,
      kind,
      title,
      entity,
      amountCOP,
      date,
      accountName,
      summary,
      fileName,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteReceiptCapture(
  userId: string,
  captureId: string,
): Promise<void> {
  const path = `users/${userId}/receiptCaptures/${captureId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'receiptCaptures', captureId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Full JSON Backup Safe Merge Restore
// -----------------------------------------------------------------------------

export interface RestoreFullBackupExistingState {
  categories: Category[];
  accounts: FinancialAccount[];
  transactions: Transaction[];
  debts: Debt[];
  receivables: Receivable[];
  recurringExpenses: RecurringExpense[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  autoRules: AutoCategorizationRule[];
}

export interface RestoreFullBackupResult {
  restored: {
    categories: number;
    accounts: number;
    transactions: number;
    debts: number;
    receivables: number;
    recurringExpenses: number;
    budgets: number;
    goals: number;
    autoRules: number;
  };
  skipped: {
    categories: number;
    accounts: number;
    transactions: number;
    debts: number;
    receivables: number;
    recurringExpenses: number;
    budgets: number;
    goals: number;
    autoRules: number;
  };
  preferencesRestored: boolean;
  totalRestored: number;
  totalSkipped: number;
}

function normalizeMatchKey(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export async function restoreFullBackupMerge(
  userId: string,
  backup: KaudalFullBackupPayload,
  existing: RestoreFullBackupExistingState,
  options: { restorePreferences: boolean },
): Promise<RestoreFullBackupResult> {
  const CHUNK_SIZE = 200;
  const restored = {
    categories: 0,
    accounts: 0,
    transactions: 0,
    debts: 0,
    receivables: 0,
    recurringExpenses: 0,
    budgets: 0,
    goals: 0,
    autoRules: 0,
  };
  const skipped = {
    categories: 0,
    accounts: 0,
    transactions: 0,
    debts: 0,
    receivables: 0,
    recurringExpenses: 0,
    budgets: 0,
    goals: 0,
    autoRules: 0,
  };

  // ---------------------------------------------------------------------------
  // 1. Categories (must commit first so dependent collections pass exists())
  // ---------------------------------------------------------------------------
  const categoryByKey = new Map<
    string,
    { id: string; name: string; type: FlowType }
  >();
  const categoryIdMap = new Map<
    string,
    { id: string; name: string; type: FlowType }
  >();
  let firstExpenseCategory: { id: string; name: string; type: FlowType } | null =
    null;
  let firstIncomeCategory: { id: string; name: string; type: FlowType } | null =
    null;

  for (const cat of existing.categories) {
    const info = { id: cat.id, name: cat.name, type: cat.type };
    categoryByKey.set(`${cat.type}|${normalizeMatchKey(cat.name)}`, info);
    categoryIdMap.set(cat.id, info);
    if (cat.type === 'expense' && !firstExpenseCategory) {
      firstExpenseCategory = info;
    }
    if (cat.type === 'income' && !firstIncomeCategory) {
      firstIncomeCategory = info;
    }
  }

  const categoriesToCreate: Array<{
    backupId: string;
    ref: ReturnType<typeof doc>;
    name: string;
    type: FlowType;
    colorToken: CategoryColorToken;
  }> = [];

  for (const bCat of backup.data.categories) {
    const key = `${bCat.type}|${normalizeMatchKey(bCat.name)}`;
    const match = categoryByKey.get(key);
    if (match) {
      categoryIdMap.set(bCat.id, match);
      skipped.categories += 1;
      continue;
    }
    const newRef = doc(collection(db, 'users', userId, 'categories'));
    const info = { id: newRef.id, name: bCat.name, type: bCat.type };
    categoryByKey.set(key, info);
    categoryIdMap.set(bCat.id, info);
    if (bCat.type === 'expense' && !firstExpenseCategory) {
      firstExpenseCategory = info;
    }
    if (bCat.type === 'income' && !firstIncomeCategory) {
      firstIncomeCategory = info;
    }
    categoriesToCreate.push({
      backupId: bCat.id,
      ref: newRef,
      name: bCat.name,
      type: bCat.type,
      colorToken: bCat.colorToken,
    });
  }

  try {
    for (let i = 0; i < categoriesToCreate.length; i += CHUNK_SIZE) {
      const chunk = categoriesToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(item.ref, {
          userId,
          name: item.name,
          type: item.type,
          colorToken: item.colorToken,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      restored.categories += chunk.length;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/categories`);
  }

  const resolveCategory = (
    backupCategoryId: string,
    backupCategoryName: string,
    requiredType: FlowType,
  ): { id: string; name: string; type: FlowType } | null => {
    const byId = backupCategoryId ? categoryIdMap.get(backupCategoryId) : undefined;
    if (byId && byId.type === requiredType) return byId;
    if (backupCategoryName) {
      const byName = categoryByKey.get(
        `${requiredType}|${normalizeMatchKey(backupCategoryName)}`,
      );
      if (byName) return byName;
    }
    return requiredType === 'expense' ? firstExpenseCategory : firstIncomeCategory;
  };

  // ---------------------------------------------------------------------------
  // 2. Accounts (must commit before transactions, goals, recurring, autoRules)
  // ---------------------------------------------------------------------------
  const accountByKey = new Map<string, { id: string; name: string }>();
  const accountIdMap = new Map<string, { id: string; name: string }>();

  for (const acc of existing.accounts) {
    const info = { id: acc.id, name: acc.name };
    accountByKey.set(
      `${acc.kind}|${normalizeMatchKey(acc.name)}|${normalizeMatchKey(acc.institution)}`,
      info,
    );
    accountIdMap.set(acc.id, info);
  }

  const accountsToCreate: Array<{
    ref: ReturnType<typeof doc>;
    data: Record<string, unknown>;
  }> = [];

  for (const bAcc of backup.data.accounts) {
    const key = `${bAcc.kind}|${normalizeMatchKey(bAcc.name)}|${normalizeMatchKey(bAcc.institution)}`;
    const match = accountByKey.get(key);
    if (match) {
      accountIdMap.set(bAcc.id, match);
      skipped.accounts += 1;
      continue;
    }
    const newRef = doc(collection(db, 'users', userId, 'accounts'));
    const info = { id: newRef.id, name: bAcc.name };
    accountByKey.set(key, info);
    accountIdMap.set(bAcc.id, info);
    const accDoc: Record<string, unknown> = {
      userId,
      name: bAcc.name,
      institution: bAcc.institution,
      kind: bAcc.kind,
      currency: bAcc.currency,
      consolidationGroup: bAcc.consolidationGroup,
      balance: bAcc.balance,
      creditLimit: bAcc.creditLimit,
      annualRate: bAcc.annualRate,
      purchaseRate: bAcc.purchaseRate,
      cashAdvanceRate: bAcc.cashAdvanceRate,
      latePaymentRate: bAcc.latePaymentRate,
      managementFee: bAcc.managementFee,
      statementDay: bAcc.statementDay,
      paymentDueDay: bAcc.paymentDueDay,
      yieldEarned: bAcc.yieldEarned,
      lastInterestDate: bAcc.lastInterestDate,
      cryptoSymbol: bAcc.cryptoSymbol,
      cryptoQuantity: bAcc.cryptoQuantity,
      brandKey: bAcc.brandKey,
      colorHex: bAcc.colorHex,
      notes: bAcc.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof bAcc.sortOrder === 'number') {
      accDoc.sortOrder = bAcc.sortOrder;
    }
    accountsToCreate.push({ ref: newRef, data: accDoc });
  }

  try {
    for (let i = 0; i < accountsToCreate.length; i += CHUNK_SIZE) {
      const chunk = accountsToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(item.ref, item.data);
      }
      await batch.commit();
      restored.accounts += chunk.length;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/accounts`);
  }

  // ---------------------------------------------------------------------------
  // 3. Transactions (safe merge — skips duplicates, preserves account balances)
  // ---------------------------------------------------------------------------
  const existingTxSigs = new Set<string>();
  for (const tx of existing.transactions) {
    existingTxSigs.add(
      `${tx.type}|${tx.date}|${tx.amount}|${normalizeMatchKey(tx.description)}`,
    );
  }

  const txToCreate: Array<Record<string, unknown>> = [];
  for (const bTx of backup.data.transactions) {
    const sig = `${bTx.type}|${bTx.date}|${bTx.amount}|${normalizeMatchKey(bTx.description)}`;
    if (existingTxSigs.has(sig)) {
      skipped.transactions += 1;
      continue;
    }

    if (bTx.type === 'transfer') {
      const fromAcc = bTx.accountId ? accountIdMap.get(bTx.accountId) : undefined;
      const toAcc = bTx.toAccountId
        ? accountIdMap.get(bTx.toAccountId)
        : undefined;
      if (!fromAcc || !toAcc || fromAcc.id === toAcc.id) {
        skipped.transactions += 1;
        continue;
      }
      existingTxSigs.add(sig);
      txToCreate.push({
        userId,
        type: 'transfer',
        amount: bTx.amount,
        categoryId: '',
        categoryName: 'Entre cuentas',
        accountId: fromAcc.id,
        accountName: fromAcc.name,
        toAccountId: toAcc.id,
        toAccountName: toAcc.name,
        description: bTx.description,
        date: bTx.date,
        monthKey: bTx.date.slice(0, 7),
        notes: bTx.notes,
        tags: bTx.tags,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const resolvedCat = resolveCategory(
        bTx.categoryId,
        bTx.categoryName,
        bTx.type,
      );
      if (!resolvedCat) {
        skipped.transactions += 1;
        continue;
      }
      const mappedAcc = bTx.accountId
        ? accountIdMap.get(bTx.accountId)
        : undefined;
      existingTxSigs.add(sig);
      txToCreate.push({
        userId,
        type: bTx.type,
        amount: bTx.amount,
        categoryId: resolvedCat.id,
        categoryName: resolvedCat.name,
        accountId: mappedAcc ? mappedAcc.id : '',
        accountName: mappedAcc ? mappedAcc.name : '',
        toAccountId: '',
        toAccountName: '',
        description: bTx.description,
        date: bTx.date,
        monthKey: bTx.date.slice(0, 7),
        notes: bTx.notes,
        tags: bTx.tags,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    for (let i = 0; i < txToCreate.length; i += CHUNK_SIZE) {
      const chunk = txToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const payload of chunk) {
        const ref = doc(collection(db, 'users', userId, 'transactions'));
        batch.set(ref, payload);
      }
      await batch.commit();
      restored.transactions += chunk.length;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${userId}/transactions`,
    );
  }

  // ---------------------------------------------------------------------------
  // 4. Debts (create with paidAmount: 0, then update paidAmount/status if > 0)
  // ---------------------------------------------------------------------------
  const existingDebtSigs = new Set<string>();
  for (const d of existing.debts) {
    existingDebtSigs.add(
      `${normalizeMatchKey(d.title)}|${normalizeMatchKey(d.creditor)}|${d.totalAmount}|${d.startDate}`,
    );
  }

  const debtsToCreate: Array<{
    ref: ReturnType<typeof doc>;
    createData: Record<string, unknown>;
    paidAmount: number;
    totalAmount: number;
  }> = [];

  for (const bDebt of backup.data.debts) {
    const sig = `${normalizeMatchKey(bDebt.title)}|${normalizeMatchKey(bDebt.creditor)}|${bDebt.totalAmount}|${bDebt.startDate}`;
    if (existingDebtSigs.has(sig)) {
      skipped.debts += 1;
      continue;
    }
    existingDebtSigs.add(sig);
    const ref = doc(collection(db, 'users', userId, 'debts'));
    debtsToCreate.push({
      ref,
      createData: {
        userId,
        title: bDebt.title,
        creditor: bDebt.creditor,
        totalAmount: bDebt.totalAmount,
        paidAmount: 0,
        status: 'active',
        startDate: bDebt.startDate,
        dueDate: bDebt.dueDate,
        notes: bDebt.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      paidAmount: bDebt.paidAmount,
      totalAmount: bDebt.totalAmount,
    });
  }

  try {
    for (let i = 0; i < debtsToCreate.length; i += CHUNK_SIZE) {
      const chunk = debtsToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(item.ref, item.createData);
      }
      await batch.commit();
      restored.debts += chunk.length;

      const needsProgressUpdate = chunk.filter((item) => item.paidAmount > 0);
      if (needsProgressUpdate.length > 0) {
        const updateBatch = writeBatch(db);
        for (const item of needsProgressUpdate) {
          updateBatch.update(item.ref, {
            paidAmount: item.paidAmount,
            status: item.paidAmount >= item.totalAmount ? 'paid' : 'active',
            updatedAt: serverTimestamp(),
          });
        }
        await updateBatch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/debts`);
  }

  // ---------------------------------------------------------------------------
  // 5. Receivables (create with collectedAmount: 0, then update if > 0)
  // ---------------------------------------------------------------------------
  const existingRecSigs = new Set<string>();
  for (const r of existing.receivables) {
    existingRecSigs.add(
      `${normalizeMatchKey(r.personName)}|${normalizeMatchKey(r.title)}|${r.totalAmount}|${r.date}`,
    );
  }

  const receivablesToCreate: Array<{
    ref: ReturnType<typeof doc>;
    createData: Record<string, unknown>;
    collectedAmount: number;
    totalAmount: number;
  }> = [];

  for (const bRec of backup.data.receivables) {
    const sig = `${normalizeMatchKey(bRec.personName)}|${normalizeMatchKey(bRec.title)}|${bRec.totalAmount}|${bRec.date}`;
    if (existingRecSigs.has(sig)) {
      skipped.receivables += 1;
      continue;
    }
    existingRecSigs.add(sig);
    const ref = doc(collection(db, 'users', userId, 'receivables'));
    receivablesToCreate.push({
      ref,
      createData: {
        userId,
        personName: bRec.personName,
        title: bRec.title,
        kind: bRec.kind,
        totalAmount: bRec.totalAmount,
        collectedAmount: 0,
        status: 'pending',
        date: bRec.date,
        dueDate: bRec.dueDate,
        notes: bRec.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      collectedAmount: bRec.collectedAmount,
      totalAmount: bRec.totalAmount,
    });
  }

  try {
    for (let i = 0; i < receivablesToCreate.length; i += CHUNK_SIZE) {
      const chunk = receivablesToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(item.ref, item.createData);
      }
      await batch.commit();
      restored.receivables += chunk.length;

      const needsProgressUpdate = chunk.filter(
        (item) => item.collectedAmount > 0,
      );
      if (needsProgressUpdate.length > 0) {
        const updateBatch = writeBatch(db);
        for (const item of needsProgressUpdate) {
          updateBatch.update(item.ref, {
            collectedAmount: item.collectedAmount,
            status:
              item.collectedAmount >= item.totalAmount ? 'settled' : 'pending',
            updatedAt: serverTimestamp(),
          });
        }
        await updateBatch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${userId}/receivables`,
    );
  }

  // ---------------------------------------------------------------------------
  // 6. Recurring Expenses
  // ---------------------------------------------------------------------------
  const existingRecurringSigs = new Set<string>();
  for (const r of existing.recurringExpenses) {
    existingRecurringSigs.add(
      `${normalizeMatchKey(r.name)}|${r.amount}|${r.frequency}|${r.billingDay}`,
    );
  }

  const recurringToCreate: Array<Record<string, unknown>> = [];
  for (const bRec of backup.data.recurringExpenses) {
    const sig = `${normalizeMatchKey(bRec.name)}|${bRec.amount}|${bRec.frequency}|${bRec.billingDay}`;
    if (existingRecurringSigs.has(sig)) {
      skipped.recurringExpenses += 1;
      continue;
    }
    const resolvedCat = resolveCategory(
      bRec.categoryId,
      bRec.categoryName,
      'expense',
    );
    if (!resolvedCat) {
      skipped.recurringExpenses += 1;
      continue;
    }
    const mappedAcc = bRec.accountId
      ? accountIdMap.get(bRec.accountId)
      : undefined;
    existingRecurringSigs.add(sig);
    recurringToCreate.push({
      userId,
      name: bRec.name,
      provider: bRec.provider,
      amount: bRec.amount,
      variableAmount: bRec.variableAmount,
      section: bRec.section,
      frequency: bRec.frequency,
      billingDay: bRec.billingDay,
      categoryId: resolvedCat.id,
      categoryName: resolvedCat.name,
      accountId: mappedAcc ? mappedAcc.id : '',
      accountName: mappedAcc ? mappedAcc.name : '',
      autoDebit: bRec.autoDebit,
      active: bRec.active,
      lastPaidMonth: bRec.lastPaidMonth,
      lastPaidDate: bRec.lastPaidDate,
      lastPaidAmount: bRec.lastPaidAmount,
      notes: bRec.notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    for (let i = 0; i < recurringToCreate.length; i += CHUNK_SIZE) {
      const chunk = recurringToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const payload of chunk) {
        const ref = doc(collection(db, 'users', userId, 'recurringExpenses'));
        batch.set(ref, payload);
      }
      await batch.commit();
      restored.recurringExpenses += chunk.length;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${userId}/recurringExpenses`,
    );
  }

  // ---------------------------------------------------------------------------
  // 7. Budgets (docId MUST equal resolved expense categoryId)
  // ---------------------------------------------------------------------------
  const existingBudgetCatIds = new Set<string>(
    existing.budgets.map((b) => b.categoryId),
  );
  const budgetsToCreate: Array<{
    catId: string;
    data: Record<string, unknown>;
  }> = [];

  for (const bBud of backup.data.budgets) {
    const resolvedCat = resolveCategory(
      bBud.categoryId,
      bBud.categoryName,
      'expense',
    );
    if (!resolvedCat || existingBudgetCatIds.has(resolvedCat.id)) {
      skipped.budgets += 1;
      continue;
    }
    existingBudgetCatIds.add(resolvedCat.id);
    budgetsToCreate.push({
      catId: resolvedCat.id,
      data: {
        userId,
        categoryId: resolvedCat.id,
        categoryName: resolvedCat.name,
        monthlyLimit: bBud.monthlyLimit,
        alertThresholdPct: bBud.alertThresholdPct,
        notes: bBud.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  try {
    for (let i = 0; i < budgetsToCreate.length; i += CHUNK_SIZE) {
      const chunk = budgetsToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, 'users', userId, 'budgets', item.catId), item.data);
      }
      await batch.commit();
      restored.budgets += chunk.length;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/budgets`);
  }

  // ---------------------------------------------------------------------------
  // 8. Savings Goals (create active first, then mark completed if needed)
  // ---------------------------------------------------------------------------
  const existingGoalSigs = new Set<string>();
  for (const g of existing.goals) {
    existingGoalSigs.add(`${normalizeMatchKey(g.name)}|${g.targetAmount}`);
  }

  const goalsToCreate: Array<{
    ref: ReturnType<typeof doc>;
    createData: Record<string, unknown>;
    markCompleted: boolean;
    currentAmount: number;
  }> = [];

  for (const bGoal of backup.data.goals) {
    const sig = `${normalizeMatchKey(bGoal.name)}|${bGoal.targetAmount}`;
    if (existingGoalSigs.has(sig)) {
      skipped.goals += 1;
      continue;
    }
    const mappedAcc = bGoal.linkedAccountId
      ? accountIdMap.get(bGoal.linkedAccountId)
      : undefined;
    existingGoalSigs.add(sig);
    const ref = doc(collection(db, 'users', userId, 'goals'));
    goalsToCreate.push({
      ref,
      createData: {
        userId,
        name: bGoal.name,
        targetAmount: bGoal.targetAmount,
        currentAmount: bGoal.currentAmount,
        linkedAccountId: mappedAcc ? mappedAcc.id : '',
        linkedAccountName: mappedAcc ? mappedAcc.name : '',
        monthlyContribution: bGoal.monthlyContribution,
        targetDate: bGoal.targetDate,
        colorHex: bGoal.colorHex,
        status: 'active',
        notes: bGoal.notes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      markCompleted: bGoal.status === 'completed',
      currentAmount: bGoal.currentAmount,
    });
  }

  try {
    for (let i = 0; i < goalsToCreate.length; i += CHUNK_SIZE) {
      const chunk = goalsToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(item.ref, item.createData);
      }
      await batch.commit();
      restored.goals += chunk.length;

      const toComplete = chunk.filter((item) => item.markCompleted);
      if (toComplete.length > 0) {
        const updateBatch = writeBatch(db);
        for (const item of toComplete) {
          updateBatch.update(item.ref, {
            status: 'completed',
            currentAmount: item.currentAmount,
            updatedAt: serverTimestamp(),
          });
        }
        await updateBatch.commit();
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${userId}/goals`);
  }

  // ---------------------------------------------------------------------------
  // 9. Auto-Categorization Rules
  // ---------------------------------------------------------------------------
  const existingRuleSigs = new Set<string>();
  for (const r of existing.autoRules) {
    existingRuleSigs.add(
      `${normalizeMatchKey(r.keyword)}|${r.matchType}|${r.flowType}`,
    );
  }

  const rulesToCreate: Array<Record<string, unknown>> = [];
  for (const bRule of backup.data.autoRules) {
    const sig = `${normalizeMatchKey(bRule.keyword)}|${bRule.matchType}|${bRule.flowType}`;
    if (existingRuleSigs.has(sig)) {
      skipped.autoRules += 1;
      continue;
    }
    const resolvedCat = resolveCategory(
      bRule.categoryId,
      bRule.categoryName,
      bRule.flowType,
    );
    if (!resolvedCat) {
      skipped.autoRules += 1;
      continue;
    }
    const mappedAcc = bRule.accountId
      ? accountIdMap.get(bRule.accountId)
      : undefined;
    existingRuleSigs.add(sig);
    rulesToCreate.push({
      userId,
      keyword: bRule.keyword,
      matchType: bRule.matchType,
      flowType: bRule.flowType,
      categoryId: resolvedCat.id,
      categoryName: resolvedCat.name,
      accountId: mappedAcc ? mappedAcc.id : '',
      accountName: mappedAcc ? mappedAcc.name : '',
      active: bRule.active,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    for (let i = 0; i < rulesToCreate.length; i += CHUNK_SIZE) {
      const chunk = rulesToCreate.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const payload of chunk) {
        const ref = doc(collection(db, 'users', userId, 'autoRules'));
        batch.set(ref, payload);
      }
      await batch.commit();
      restored.autoRules += chunk.length;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${userId}/autoRules`,
    );
  }

  // ---------------------------------------------------------------------------
  // 10. Optional Synced Profile Preferences (remapping 4x1000 exempt account ID)
  // ---------------------------------------------------------------------------
  let preferencesRestored = false;
  if (options.restorePreferences && backup.profilePreferences) {
    const prefInput: UserProfilePreferencesInput = {
      ...backup.profilePreferences,
    };
    if (prefInput.taxPrefs && prefInput.taxPrefs.exempt4x1000AccountId) {
      const remapped = accountIdMap.get(
        prefInput.taxPrefs.exempt4x1000AccountId,
      );
      prefInput.taxPrefs = {
        ...prefInput.taxPrefs,
        exempt4x1000AccountId: remapped ? remapped.id : '',
      };
    }
    await updateUserProfilePreferences(userId, prefInput);
    preferencesRestored = true;
  }

  const totalRestored = Object.values(restored).reduce((sum, n) => sum + n, 0);
  const totalSkipped = Object.values(skipped).reduce((sum, n) => sum + n, 0);

  return {
    restored,
    skipped,
    preferencesRestored,
    totalRestored,
    totalSkipped,
  };
}

/**
 * Permanently deletes all Firestore data owned by `userId` across every
 * subcollection (including nested debt payments) and finally deletes the
 * `/users/{userId}` document itself.
 *
 * Deletion order is critical: every subcollection rule verifies that the
 * parent `/users/{userId}` document still exists, and each debt's `payments`
 * subcollection rule requires `!existsAfter(.../debts/{debtId})`.
 */
export async function deleteAllUserFirestoreData(userId: string): Promise<void> {
  const BATCH_LIMIT = 450;

  const commitDeletes = async (
    refs: Array<ReturnType<typeof doc>>,
  ): Promise<void> => {
    for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
      const slice = refs.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const ref of slice) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  };

  // 1. Delete debts together with their nested `payments` subcollections.
  try {
    const debtsSnap = await getDocs(
      query(
        collection(db, 'users', userId, 'debts'),
        where('userId', '==', userId),
      ),
    );

    for (const debtDoc of debtsSnap.docs) {
      const paymentsSnap = await getDocs(
        query(
          collection(db, 'users', userId, 'debts', debtDoc.id, 'payments'),
          where('userId', '==', userId),
        ),
      );
      const paymentRefs = paymentsSnap.docs.map((p) => p.ref);

      // Delete the parent debt doc in the first batch alongside its payments
      // so `!existsAfter(.../debts/{debtId})` holds for both this batch and
      // any overflow batches if a debt ever has > 449 payments.
      const firstBatch = writeBatch(db);
      firstBatch.delete(debtDoc.ref);
      const firstSlice = paymentRefs.slice(0, BATCH_LIMIT - 1);
      for (const paymentRef of firstSlice) {
        firstBatch.delete(paymentRef);
      }
      await firstBatch.commit();

      if (paymentRefs.length > BATCH_LIMIT - 1) {
        await commitDeletes(paymentRefs.slice(BATCH_LIMIT - 1));
      }
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `users/${userId}/debts`,
    );
  }

  // 2. Delete all remaining flat subcollections while `/users/{userId}` still exists.
  const flatCollections = [
    'transactions',
    'balanceUpdates',
    'receiptCaptures',
    'recurringExpenses',
    'budgets',
    'goals',
    'receivables',
    'autoRules',
    'accounts',
    'categories',
  ] as const;

  for (const colName of flatCollections) {
    try {
      const snap = await getDocs(
        query(
          collection(db, 'users', userId, colName),
          where('userId', '==', userId),
        ),
      );
      if (!snap.empty) {
        await commitDeletes(snap.docs.map((d) => d.ref));
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `users/${userId}/${colName}`,
      );
    }
  }

  // 3. Finally delete the parent `/users/{userId}` profile document.
  try {
    const userRef = doc(db, 'users', userId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await deleteDoc(userRef);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
  }
}


