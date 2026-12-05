import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AlertsModalTab } from './components/AlertsAndDigestModal';
import { AppShell, type WorkspaceSection } from './components/AppShell';
import {
  BalanceAdjustModal,
  type BalanceAdjustOptions,
} from './components/BalanceAdjustModal';
import type { BalanceUpdateApplicationItem } from './components/BalanceUpdateCaptureCard';
import { BrandMark } from './components/BrandMark';
import { BudgetDrawer } from './components/BudgetDrawer';
import type { ManualCaptureFormMeta } from './components/CapturesGalleryView';
import { ConfirmDialog } from './components/ConfirmDialog';
import type { DataTransferTab } from './components/DataTransferModal';
import { DebtDrawer } from './components/DebtDrawer';
import { DebtPaymentModal } from './components/DebtPaymentModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoalContributionModal } from './components/GoalContributionModal';
import { GoalDrawer } from './components/GoalDrawer';
import { GuidedTourOverlay } from './components/GuidedTourOverlay';
import { LandingGate } from './components/LandingGate';
import {
  LegalDocumentView,
  type LegalDocumentType,
} from './components/LegalDocumentView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PinLockOverlay } from './components/PinLockOverlay';
import {
  ReceivableDrawer,
  type ReceivableSplitPrefill,
} from './components/ReceivableDrawer';
import { ReceivablePaymentModal } from './components/ReceivablePaymentModal';
import { RecurringExpenseDrawer } from './components/RecurringExpenseDrawer';
import { SummaryView } from './components/SummaryView';
import { Toast, type ToastMessage } from './components/Toast';
import type { ArchivedCapturePayload } from './components/TransactionDrawer';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PrivacyProvider, usePrivacy } from './context/PrivacyContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { useBinancePrices } from './hooks/useBinancePrices';
import {
  accruePendingAccountsInterest,
  adjustAccountBalance,
  completeSavingsGoal,
  createAccount,
  createAutoRule,
  createCategory,
  createDebt,
  createReceivable,
  createReceiptCapture,
  createRecurringExpense,
  createSavingsGoal,
  createSharedReceivablesBatch,
  createTransaction,
  createTransactionsBatch,
  deleteAccount,
  deleteAutoRule,
  deleteBalanceUpdateLog,
  deleteCategory,
  deleteCategoryBudget,
  deleteDebtPayment,
  deleteDebtWithPayments,
  deleteReceivable,
  deleteReceiptCapture,
  deleteRecurringExpense,
  deleteSavingsGoal,
  deleteTransaction,
  importTransactionsBatch,
  recordDebtPayment,
  recordReceivableCollection,
  recordRecurringExpensePayment,
  reorderAccounts,
  restoreFullBackupMerge,
  saveCategoryBudget,
  subscribeToAccounts,
  subscribeToAutoRules,
  subscribeToBalanceUpdates,
  subscribeToBudgets,
  subscribeToCategories,
  subscribeToDebts,
  subscribeToGoals,
  subscribeToReceivables,
  subscribeToReceiptCaptures,
  subscribeToRecurringExpenses,
  subscribeToTransactions,
  subscribeToUserProfile,
  toggleAutoRuleActive,
  toggleRecurringExpenseActive,
  updateAccount,
  updateAccountAppearance,
  updateAccountCardDates,
  updateAutoRule,
  updateCategory,
  updateDebt,
  updateReceivable,
  updateRecurringExpense,
  updateSavingsGoal,
  updateSavingsGoalAmount,
  updateTransaction,
  updateUsdToCopRate,
  updateUserProfilePreferences,
} from './services/financeService';
import {
  DEFAULT_ONBOARDING_STATE,
  DEFAULT_USD_TO_COP_RATE,
  type AccountBrandKey,
  type AccountKind,
  type AutoCategorizationRule,
  type AutoRuleInput,
  type BalanceUpdateLog,
  type Category,
  type CategoryBudget,
  type CategoryBudgetInput,
  type CategoryColorToken,
  type CategoryInput,
  type Debt,
  type DebtInput,
  type DebtPayment,
  type DebtPaymentInput,
  type FinancialAccount,
  type FinancialAccountInput,
  type FlowType,
  type Receivable,
  type ReceivableCollectionInput,
  type ReceivableInput,
  type ReceiptCapture,
  type RecurringExpense,
  type RecurringExpenseInput,
  type RecurringSection,
  type SavingsGoal,
  type SavingsGoalInput,
  type SyncedOnboardingState,
  type SyncedSummaryLayout,
  type SyncedTaxPreferences,
  type Transaction,
  type TransactionInput,
  type TransactionType,
  type UserProfile,
  type UserProfilePreferencesInput,
} from './types/finance';
import {
  DEFAULT_ALERT_PREFERENCES,
  computeSmartAlerts,
  computeWeeklyDigest,
  hasNotifiedToday,
  loadAlertPreferences,
  markNotifiedToday,
  saveAlertPreferences,
  type AlertPreferences,
} from './utils/alertsAndDigest';
import {
  deleteCaptureMedia,
  estimateDataUrlBytes,
  loadCaptureMediaMapForUser,
  saveCaptureMedia,
  type StoredCaptureMedia,
} from './utils/captureVaultDb';
import {
  formatCOP,
  formatCryptoQuantity,
  formatCurrencyAmount,
  getTodayDateKey,
  isLiveCryptoAccount,
  resolveAccountLiveValuation,
  toCOP,
} from './utils/format';
import type { KaudalFullBackupPayload } from './utils/fullBackup';
import { optimizeScreenshotFile } from './utils/imageOptimize';
import { computePendingInterestsForAccounts } from './utils/interestAccrual';
import {
  areOnboardingStatesEqual,
  loadLocalOnboardingState,
  resolveInitialOnboardingState,
  saveLocalOnboardingState,
} from './utils/onboarding';
import {
  createDefaultPeriod,
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from './utils/periodFilter';
import { getPinConfig, hasPinEnabled } from './utils/pinLock';

const AccountsView = lazy(() =>
  import('./components/AccountsView').then((m) => ({ default: m.AccountsView })),
);
const TransactionsView = lazy(() =>
  import('./components/TransactionsView').then((m) => ({
    default: m.TransactionsView,
  })),
);
const CapturesGalleryView = lazy(() =>
  import('./components/CapturesGalleryView').then((m) => ({
    default: m.CapturesGalleryView,
  })),
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({ default: m.ReportsView })),
);
const PaymentCalendarView = lazy(() =>
  import('./components/PaymentCalendarView').then((m) => ({
    default: m.PaymentCalendarView,
  })),
);
const PlannerView = lazy(() =>
  import('./components/PlannerView').then((m) => ({ default: m.PlannerView })),
);
const BudgetsView = lazy(() =>
  import('./components/BudgetsView').then((m) => ({ default: m.BudgetsView })),
);
const GoalsView = lazy(() =>
  import('./components/GoalsView').then((m) => ({ default: m.GoalsView })),
);
const RecurringExpensesView = lazy(() =>
  import('./components/RecurringExpensesView').then((m) => ({
    default: m.RecurringExpensesView,
  })),
);
const DebtsView = lazy(() =>
  import('./components/DebtsView').then((m) => ({ default: m.DebtsView })),
);
const CategoriesView = lazy(() =>
  import('./components/CategoriesView').then((m) => ({
    default: m.CategoriesView,
  })),
);
const CalculatorView = lazy(() =>
  import('./components/CalculatorView').then((m) => ({
    default: m.CalculatorView,
  })),
);
const NewsView = lazy(() =>
  import('./components/NewsView').then((m) => ({ default: m.NewsView })),
);
const LegalTaxView = lazy(() =>
  import('./components/LegalTaxView').then((m) => ({ default: m.LegalTaxView })),
);
const AnalystView = lazy(() =>
  import('./components/AnalystView').then((m) => ({ default: m.AnalystView })),
);
const ProfileView = lazy(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView })),
);
const AccountDrawer = lazy(() =>
  import('./components/AccountDrawer').then((m) => ({ default: m.AccountDrawer })),
);
const AlertsAndDigestModal = lazy(() =>
  import('./components/AlertsAndDigestModal').then((m) => ({
    default: m.AlertsAndDigestModal,
  })),
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({
    default: m.CommandPaletteModal,
  })),
);
const DataTransferModal = lazy(() =>
  import('./components/DataTransferModal').then((m) => ({
    default: m.DataTransferModal,
  })),
);
const TransactionDrawer = lazy(() =>
  import('./components/TransactionDrawer').then((m) => ({
    default: m.TransactionDrawer,
  })),
);
const VoiceTransactionModal = lazy(() =>
  import('./components/VoiceTransactionModal').then((m) => ({
    default: m.VoiceTransactionModal,
  })),
);

function SectionLoadingFallback() {
  return (
    <div className="space-y-4 py-2 animate-pulse" aria-busy="true">
      <div className="h-8 w-56 rounded-lg bg-[#EAE4DA]" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-28 rounded-xl bg-white border border-[#E5DFD5]" />
        <div className="h-28 rounded-xl bg-white border border-[#E5DFD5]" />
        <div className="h-28 rounded-xl bg-white border border-[#E5DFD5]" />
      </div>
      <div className="h-64 rounded-xl bg-white border border-[#E5DFD5]" />
    </div>
  );
}

function parseLegalPath(pathname: string): LegalDocumentType | null {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/privacidad' || normalized === '/privacy') {
    return 'privacy';
  }
  if (normalized === '/terminos' || normalized === '/terms') {
    return 'terms';
  }
  return null;
}

function WorkspaceApp() {
  // Subscribe to global privacy mode so toggling immediately re-renders all formatted numbers
  usePrivacy();
  const { hydrateFromProfile } = useTheme();

  const {
    user,
    authReady,
    initializingProfile,
    profileError,
    signOutUser,
    deleteAccountPermanently,
    retryProfileInit,
  } = useAuth();

  const [legalDoc, setLegalDoc] = useState<LegalDocumentType | null>(() =>
    typeof window !== 'undefined'
      ? parseLegalPath(window.location.pathname)
      : null,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      setLegalDoc(parseLegalPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openLegalDocument = useCallback((doc: LegalDocumentType) => {
    const targetPath = doc === 'privacy' ? '/privacidad' : '/terminos';
    if (
      typeof window !== 'undefined' &&
      window.location.pathname !== targetPath
    ) {
      window.history.pushState({}, '', targetPath);
    }
    setLegalDoc(doc);
  }, []);

  const closeLegalDocument = useCallback(() => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    setLegalDoc(null);
  }, []);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('summary');
  const [period, setPeriod] = useState<PeriodSelection>(() =>
    createDefaultPeriod('month'),
  );
  const selectedMonth = period.anchorDate.slice(0, 7);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [debts, setDebts] = useState<Debt[]>([]);
  const [recurringExpenses, setRecurringExpenses] = useState<RecurringExpense[]>(
    [],
  );
  const [budgets, setBudgets] = useState<CategoryBudget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [autoRules, setAutoRules] = useState<AutoCategorizationRule[]>([]);
  const [balanceUpdates, setBalanceUpdates] = useState<BalanceUpdateLog[]>([]);
  const [receiptCaptures, setReceiptCaptures] = useState<ReceiptCapture[]>([]);
  const [captureMediaMap, setCaptureMediaMap] = useState<
    Record<string, StoredCaptureMedia>
  >({});

  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [transactionsLoaded, setTransactionsLoaded] = useState(false);
  const [debtsLoaded, setDebtsLoaded] = useState(false);
  const [recurringLoaded, setRecurringLoaded] = useState(false);
  const [budgetsLoaded, setBudgetsLoaded] = useState(false);
  const [goalsLoaded, setGoalsLoaded] = useState(false);
  const [receivablesLoaded, setReceivablesLoaded] = useState(false);
  const [capturesLoaded, setCapturesLoaded] = useState(false);
  const [streamError, setStreamError] = useState<Error | null>(null);

  // Shared filter state for Movements view (allows deep-linking from Summary, Reports & Ctrl+K)
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [externalTagFilter, setExternalTagFilter] = useState<string | null>(null);

  // Global Command Palette (Ctrl+K / ⌘K) & Local PIN Lock
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [pinConfigTick, setPinConfigTick] = useState(0);
  const [pinLocked, setPinLocked] = useState(false);
  const hydratedThemeUidRef = useRef<string | null>(null);
  const [todayDateKey, setTodayDateKey] = useState(() => getTodayDateKey());
  const [pendingAnalystPrompt, setPendingAnalystPrompt] = useState<string | null>(null);
  const accruingInterestRef = useRef(false);
  const attemptedInterestKeyRef = useRef<string | null>(null);

  // Slide-over Transaction Drawer, 1-Tap Voice Modal, Export/Import Modal & Alerts Modal
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerInitialMode, setDrawerInitialMode] = useState<'manual' | 'capture'>('manual');
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [dataTransferOpen, setDataTransferOpen] = useState(false);
  const [dataTransferTab, setDataTransferTab] = useState<DataTransferTab>('export');
  const [alertsModalOpen, setAlertsModalOpen] = useState(false);
  const [alertsInitialTab, setAlertsInitialTab] = useState<AlertsModalTab>('digest');
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>(() =>
    loadAlertPreferences(),
  );
  const [onboardingState, setOnboardingState] = useState<SyncedOnboardingState>(
    () => ({ ...DEFAULT_ONBOARDING_STATE }),
  );
  const [tourOpen, setTourOpen] = useState(false);
  const lastCloudOnboardingKeyRef = useRef<string | null>(null);
  const autoEvaluatedOnboardingUidRef = useRef<string | null>(null);
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);

  // Slide-over Account Drawer & Balance Adjust Modal
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [accountDrawerDefaultKind, setAccountDrawerDefaultKind] = useState<
    AccountKind | undefined
  >(undefined);
  const [
    accountDrawerDefaultCryptoSymbol,
    setAccountDrawerDefaultCryptoSymbol,
  ] = useState<string | undefined>(undefined);
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(
    null,
  );
  const [adjustingAccount, setAdjustingAccount] =
    useState<FinancialAccount | null>(null);

  // Slide-over Debt Drawer & Payment Modal
  const [debtDrawerOpen, setDebtDrawerOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<Debt | null>(null);
  const [payingDebt, setPayingDebt] = useState<Debt | null>(null);

  // Slide-over Recurring Expense Drawer
  const [recurringDrawerOpen, setRecurringDrawerOpen] = useState(false);
  const [recurringDrawerDefaultSection, setRecurringDrawerDefaultSection] =
    useState<RecurringSection | undefined>(undefined);
  const [editingRecurring, setEditingRecurring] =
    useState<RecurringExpense | null>(null);

  // Slide-over Budget Drawer
  const [budgetDrawerOpen, setBudgetDrawerOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<CategoryBudget | null>(
    null,
  );
  const [budgetDrawerDefaultCategoryId, setBudgetDrawerDefaultCategoryId] =
    useState<string | undefined>(undefined);

  // Slide-over Goal Drawer & Contribution Modal
  const [goalDrawerOpen, setGoalDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [contributingGoal, setContributingGoal] = useState<SavingsGoal | null>(
    null,
  );

  // Slide-over Receivable Drawer & Collection Modal ("Me deben")
  const [receivableDrawerOpen, setReceivableDrawerOpen] = useState(false);
  const [editingReceivable, setEditingReceivable] = useState<Receivable | null>(
    null,
  );
  const [receivableSplitPrefill, setReceivableSplitPrefill] =
    useState<ReceivableSplitPrefill | null>(null);
  const [collectingReceivable, setCollectingReceivable] =
    useState<Receivable | null>(null);

  // Delete & completion confirmation states
  const [pendingDeleteTx, setPendingDeleteTx] = useState<Transaction | null>(
    null,
  );
  const [pendingDeleteAccount, setPendingDeleteAccount] =
    useState<FinancialAccount | null>(null);
  const [pendingDeleteCategory, setPendingDeleteCategory] =
    useState<Category | null>(null);
  const [pendingDeleteDebt, setPendingDeleteDebt] = useState<Debt | null>(null);
  const [pendingDeleteReceivable, setPendingDeleteReceivable] =
    useState<Receivable | null>(null);
  const [pendingDeleteRecurring, setPendingDeleteRecurring] =
    useState<RecurringExpense | null>(null);
  const [pendingDeleteBudget, setPendingDeleteBudget] =
    useState<CategoryBudget | null>(null);
  const [pendingDeleteGoal, setPendingDeleteGoal] =
    useState<SavingsGoal | null>(null);
  const [pendingCompleteGoal, setPendingCompleteGoal] = useState<{
    goal: SavingsGoal;
    savedCOP: number;
  } | null>(null);
  const [pendingDeletePayment, setPendingDeletePayment] = useState<{
    debt: Debt;
    payment: DebtPayment;
  } | null>(null);
  const [pendingDeleteCapture, setPendingDeleteCapture] =
    useState<ReceiptCapture | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (text: string, tone: 'neutral' | 'error' = 'neutral') => {
      setToast({ id: Date.now(), text, tone });
    },
    [],
  );

  // Attach Firestore real-time listeners only after auth & profile initialization succeed
  useEffect(() => {
    if (!user || initializingProfile || profileError) {
      setUserProfile(null);
      setAccounts([]);
      setCategories([]);
      setTransactions([]);
      setDebts([]);
      setRecurringExpenses([]);
      setBudgets([]);
      setGoals([]);
      setReceivables([]);
      setAutoRules([]);
      setBalanceUpdates([]);
      setReceiptCaptures([]);
      setCaptureMediaMap({});
      setAccountsLoaded(false);
      setCategoriesLoaded(false);
      setTransactionsLoaded(false);
      setDebtsLoaded(false);
      setRecurringLoaded(false);
      setBudgetsLoaded(false);
      setGoalsLoaded(false);
      setReceivablesLoaded(false);
      setCapturesLoaded(false);
      hydratedThemeUidRef.current = null;
      return;
    }

    setStreamError(null);

    const unsubProfile = subscribeToUserProfile(
      user.uid,
      (next) => setUserProfile(next),
      (err) => setStreamError(err),
    );

    const unsubAccounts = subscribeToAccounts(
      user.uid,
      (next) => {
        setAccounts(next);
        setAccountsLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubCategories = subscribeToCategories(
      user.uid,
      (next) => {
        setCategories(next);
        setCategoriesLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubTransactions = subscribeToTransactions(
      user.uid,
      (next) => {
        setTransactions(next);
        setTransactionsLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubDebts = subscribeToDebts(
      user.uid,
      (next) => {
        setDebts(next);
        setDebtsLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubRecurring = subscribeToRecurringExpenses(
      user.uid,
      (next) => {
        setRecurringExpenses(next);
        setRecurringLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubBudgets = subscribeToBudgets(
      user.uid,
      (next) => {
        setBudgets(next);
        setBudgetsLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubGoals = subscribeToGoals(
      user.uid,
      (next) => {
        setGoals(next);
        setGoalsLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubReceivables = subscribeToReceivables(
      user.uid,
      (next) => {
        setReceivables(next);
        setReceivablesLoaded(true);
      },
      (err) => setStreamError(err),
    );

    const unsubAutoRules = subscribeToAutoRules(
      user.uid,
      (next) => setAutoRules(next),
      (err) => setStreamError(err),
    );

    const unsubBalanceUpdates = subscribeToBalanceUpdates(
      user.uid,
      (next) => setBalanceUpdates(next),
      (err) => setStreamError(err),
    );

    const unsubReceiptCaptures = subscribeToReceiptCaptures(
      user.uid,
      (next) => {
        setReceiptCaptures(next);
        setCapturesLoaded(true);
      },
      (err) => setStreamError(err),
    );

    let cancelled = false;
    void loadCaptureMediaMapForUser(user.uid).then((map) => {
      if (!cancelled) {
        setCaptureMediaMap(map);
      }
    });

    return () => {
      cancelled = true;
      unsubProfile();
      unsubAccounts();
      unsubCategories();
      unsubTransactions();
      unsubDebts();
      unsubRecurring();
      unsubBudgets();
      unsubGoals();
      unsubReceivables();
      unsubAutoRules();
      unsubBalanceUpdates();
      unsubReceiptCaptures();
    };
  }, [user, initializingProfile, profileError]);

  const pinEnabled = useMemo(
    () => (user ? hasPinEnabled(user.uid) : false),
    [user, pinConfigTick],
  );

  // Hydrate cloud appearance preferences once per user session
  useEffect(() => {
    if (!user || !userProfile) return;
    if (hydratedThemeUidRef.current === user.uid) return;
    hydratedThemeUidRef.current = user.uid;
    hydrateFromProfile({
      themeMode: userProfile.themeMode,
      accentTheme: userProfile.accentTheme,
      density: userProfile.density,
    });
  }, [user, userProfile, hydrateFromProfile]);

  // Global Ctrl+K / ⌘K Command Palette shortcut
  useEffect(() => {
    if (!user || pinLocked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [user, pinLocked]);

  // Local PIN auto-lock after configured minutes of inactivity
  useEffect(() => {
    if (!user || !pinEnabled || pinLocked) return;
    const cfg = getPinConfig(user.uid);
    const minutes = cfg?.autoLockMinutes ?? 0;
    if (minutes <= 0) return;

    const timeoutMs = minutes * 60_000;
    let timer = window.setTimeout(() => {
      setPinLocked(true);
    }, timeoutMs);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setPinLocked(true);
      }, timeoutMs);
    };

    window.addEventListener('pointerdown', resetTimer, { passive: true });
    window.addEventListener('keydown', resetTimer, { passive: true });
    window.addEventListener('touchstart', resetTimer, { passive: true });

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('touchstart', resetTimer);
    };
  }, [user, pinEnabled, pinLocked, pinConfigTick]);

  const trackedCryptoSymbols = useMemo(() => {
    const syms: string[] = [];
    for (const acc of accounts) {
      if (isLiveCryptoAccount(acc)) {
        syms.push(acc.cryptoSymbol);
      }
    }
    return syms;
  }, [accounts]);

  const {
    prices: binancePrices,
    usdtCopQuote,
    loading: pricesLoading,
    lastUpdatedAt: pricesUpdatedAt,
    refreshNow: refreshBinancePrices,
  } = useBinancePrices(trackedCryptoSymbols);

  const usdToCopRate =
    usdtCopQuote?.rate ?? userProfile?.usdToCopRate ?? DEFAULT_USD_TO_COP_RATE;

  // Detect midnight calendar rollover so automatic % E.A. interest accrues if app stays open
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = getTodayDateKey();
      setTodayDateKey((prev) => (prev === next ? prev : next));
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Automatically calculate & credit daily compound interest (% E.A.) on savings boxes & high-yield accounts
  useEffect(() => {
    if (!user || initializingProfile || profileError) return;
    if (!accountsLoaded || !categoriesLoaded) return;
    if (accruingInterestRef.current) return;

    const pending = computePendingInterestsForAccounts(accounts, todayDateKey);
    if (pending.length === 0) return;

    const attemptKey = `${user.uid}:${todayDateKey}:${pending
      .map((p) => `${p.account.id}@${p.anchorDate}@${p.account.balance}@${p.account.annualRate}`)
      .join('|')}`;
    if (attemptedInterestKeyRef.current === attemptKey) return;

    attemptedInterestKeyRef.current = attemptKey;
    accruingInterestRef.current = true;
    void accruePendingAccountsInterest(
      user.uid,
      accounts,
      categories,
      usdToCopRate,
      todayDateKey,
    )
      .then((summary) => {
        if (summary.accruedCount === 1) {
          const single = summary.items[0];
          const dayText =
            single.elapsedDays === 1
              ? '1 día'
              : `${single.elapsedDays} días`;
          showToast(
            `Intereses automáticos (${single.account.annualRate}% E.A., ${dayText}) abonados a "${single.account.name}": +${formatCOP(summary.totalInterestCOP)}.`,
          );
        } else if (summary.accruedCount > 1) {
          showToast(
            `Intereses automáticos abonados en ${summary.accruedCount} cajitas/cuentas (+${formatCOP(summary.totalInterestCOP)}) y registrados en Movimientos.`,
          );
        }
      })
      .catch(() => {
        // Non-blocking: already guarded by attemptKey so it won't loop on price ticks
      })
      .finally(() => {
        accruingInterestRef.current = false;
      });
  }, [
    user,
    initializingProfile,
    profileError,
    accountsLoaded,
    categoriesLoaded,
    accounts,
    categories,
    usdToCopRate,
    todayDateKey,
    showToast,
  ]);

  const allTransactionTags = useMemo(() => {
    const counts = new Map<string, { tag: string; count: number }>();
    for (const tx of transactions) {
      for (const raw of tx.tags ?? []) {
        const lower = raw.toLowerCase();
        const prev = counts.get(lower);
        if (prev) prev.count += 1;
        else counts.set(lower, { tag: raw, count: 1 });
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .map((item) => item.tag);
  }, [transactions]);

  const weeklyDigest = useMemo(
    () => computeWeeklyDigest(transactions, categories),
    [transactions, categories],
  );

  const smartAlerts = useMemo(
    () =>
      computeSmartAlerts({
        accounts,
        recurringExpenses,
        debts,
        receivables,
        budgets,
        transactions,
        categories,
        usdToCopRate,
        prefs: alertPrefs,
      }),
    [
      accounts,
      recurringExpenses,
      debts,
      receivables,
      budgets,
      transactions,
      categories,
      usdToCopRate,
      alertPrefs,
    ],
  );

  const urgentAlertCount = useMemo(
    () => smartAlerts.filter((a) => a.severity === 'urgent').length,
    [smartAlerts],
  );

  const lastCloudAlertKeyRef = useRef<string>('');
  const migratedAlertUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !userProfile) return;
    if (userProfile.alertPrefs) {
      const nextKey = JSON.stringify(userProfile.alertPrefs);
      if (nextKey !== lastCloudAlertKeyRef.current) {
        lastCloudAlertKeyRef.current = nextKey;
        setAlertPrefs((prev) => {
          const merged: AlertPreferences = {
            ...userProfile.alertPrefs!,
            browserNotifications: prev.browserNotifications,
          };
          saveAlertPreferences(merged);
          return merged;
        });
      }
      return;
    }

    if (migratedAlertUidRef.current !== user.uid) {
      migratedAlertUidRef.current = user.uid;
      const local = loadAlertPreferences();
      const isCustom =
        local.leadDays !== DEFAULT_ALERT_PREFERENCES.leadDays ||
        local.alertCreditCards !== DEFAULT_ALERT_PREFERENCES.alertCreditCards ||
        local.alertRecurring !== DEFAULT_ALERT_PREFERENCES.alertRecurring ||
        local.alertBudgets !== DEFAULT_ALERT_PREFERENCES.alertBudgets ||
        local.alertDebts !== DEFAULT_ALERT_PREFERENCES.alertDebts ||
        local.alertReceivables !== DEFAULT_ALERT_PREFERENCES.alertReceivables;
      if (isCustom) {
        const synced = {
          leadDays: local.leadDays,
          alertCreditCards: local.alertCreditCards,
          alertRecurring: local.alertRecurring,
          alertBudgets: local.alertBudgets,
          alertDebts: local.alertDebts,
          alertReceivables: local.alertReceivables,
        };
        lastCloudAlertKeyRef.current = JSON.stringify(synced);
        void updateUserProfilePreferences(user.uid, { alertPrefs: synced }).catch(
          () => {
            // Keep local cache silently
          },
        );
      }
    }
  }, [user, userProfile]);

  const handleChangeAlertPrefs = useCallback(
    (next: AlertPreferences) => {
      setAlertPrefs(next);
      saveAlertPreferences(next);
      if (user) {
        const synced = {
          leadDays: next.leadDays,
          alertCreditCards: next.alertCreditCards,
          alertRecurring: next.alertRecurring,
          alertBudgets: next.alertBudgets,
          alertDebts: next.alertDebts,
          alertReceivables: next.alertReceivables,
        };
        const nextKey = JSON.stringify(synced);
        if (nextKey !== lastCloudAlertKeyRef.current) {
          lastCloudAlertKeyRef.current = nextKey;
          void updateUserProfilePreferences(user.uid, {
            alertPrefs: synced,
          }).catch(() => {
            // Keep local cache silently if offline
          });
        }
      }
    },
    [user],
  );

  const handleSaveTaxPrefs = useCallback(
    async (next: SyncedTaxPreferences) => {
      if (!user) return;
      await updateUserProfilePreferences(user.uid, { taxPrefs: next });
    },
    [user],
  );

  const handleSaveSummaryLayout = useCallback(
    async (next: SyncedSummaryLayout) => {
      if (!user) return;
      await updateUserProfilePreferences(user.uid, { summaryLayout: next });
    },
    [user],
  );

  const persistOnboardingState = useCallback(
    (
      updater:
        | SyncedOnboardingState
        | ((prev: SyncedOnboardingState) => SyncedOnboardingState),
    ) => {
      setOnboardingState((prev) => {
        const next =
          typeof updater === 'function' ? updater(prev) : updater;
        if (areOnboardingStatesEqual(prev, next)) {
          return prev;
        }
        if (user) {
          saveLocalOnboardingState(user.uid, next);
          const nextKey = JSON.stringify(next);
          if (nextKey !== lastCloudOnboardingKeyRef.current) {
            lastCloudOnboardingKeyRef.current = nextKey;
            void updateUserProfilePreferences(user.uid, {
              onboarding: next,
            }).catch(() => {
              // Keep local cache silently if offline
            });
          }
        }
        return next;
      });
    },
    [user],
  );

  // Hydrate onboarding state from Firestore (or local cache) whenever user/profile loads
  useEffect(() => {
    if (!user) {
      setOnboardingState({ ...DEFAULT_ONBOARDING_STATE });
      setTourOpen(false);
      lastCloudOnboardingKeyRef.current = null;
      autoEvaluatedOnboardingUidRef.current = null;
      return;
    }

    if (userProfile?.onboarding) {
      const nextKey = JSON.stringify(userProfile.onboarding);
      if (nextKey !== lastCloudOnboardingKeyRef.current) {
        lastCloudOnboardingKeyRef.current = nextKey;
        saveLocalOnboardingState(user.uid, userProfile.onboarding);
        setOnboardingState(userProfile.onboarding);
      }
      return;
    }

    const local = loadLocalOnboardingState(user.uid);
    if (local) {
      setOnboardingState((prev) =>
        areOnboardingStatesEqual(prev, local) ? prev : local,
      );
    }
  }, [user, userProfile]);

  // Safely auto-launch guided tour once for genuinely new users (zero accounts & zero transactions)
  useEffect(() => {
    if (
      !user ||
      initializingProfile ||
      !userProfile ||
      !accountsLoaded ||
      !transactionsLoaded ||
      pinLocked
    ) {
      return;
    }

    if (autoEvaluatedOnboardingUidRef.current === user.uid) {
      return;
    }
    autoEvaluatedOnboardingUidRef.current = user.uid;

    const effective = resolveInitialOnboardingState(
      user.uid,
      userProfile.onboarding,
    );

    if (effective.tourCompleted) {
      return;
    }

    const hasExistingData = accounts.length > 0 || transactions.length > 0;
    if (hasExistingData) {
      // Do not interrupt existing users who already have financial records
      const silentDone: SyncedOnboardingState = {
        tourCompleted: true,
        checklistDismissed: true,
        visitedAccounts: accounts.length > 0 || effective.visitedAccounts,
        visitedAnalyst: effective.visitedAnalyst,
      };
      persistOnboardingState(silentDone);
      return;
    }

    const timer = window.setTimeout(() => {
      setActiveSection('summary');
      setTourOpen(true);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [
    user,
    initializingProfile,
    userProfile,
    accountsLoaded,
    transactionsLoaded,
    pinLocked,
    accounts.length,
    transactions.length,
    persistOnboardingState,
  ]);

  // Track section visits automatically for the starter checklist
  useEffect(() => {
    if (!user || onboardingState.checklistDismissed) return;
    if (activeSection === 'accounts' && !onboardingState.visitedAccounts) {
      persistOnboardingState((prev) => ({ ...prev, visitedAccounts: true }));
    } else if (activeSection === 'analyst' && !onboardingState.visitedAnalyst) {
      persistOnboardingState((prev) => ({ ...prev, visitedAnalyst: true }));
    }
  }, [
    user,
    activeSection,
    onboardingState.checklistDismissed,
    onboardingState.visitedAccounts,
    onboardingState.visitedAnalyst,
    persistOnboardingState,
  ]);

  const handleCloseTour = useCallback(() => {
    setTourOpen(false);
    persistOnboardingState((prev) => ({ ...prev, tourCompleted: true }));
  }, [persistOnboardingState]);

  const handleCompleteTour = useCallback(() => {
    setTourOpen(false);
    persistOnboardingState((prev) => ({ ...prev, tourCompleted: true }));
    showToast('Recorrido completado. Sigue los primeros pasos en tu Resumen.');
  }, [persistOnboardingState, showToast]);

  const handleReplayTour = useCallback(() => {
    setActiveSection('summary');
    window.setTimeout(() => {
      setTourOpen(true);
    }, 80);
  }, []);

  const handleDismissChecklist = useCallback(() => {
    persistOnboardingState((prev) => ({ ...prev, checklistDismissed: true }));
  }, [persistOnboardingState]);

  const handleRestoreChecklist = useCallback(() => {
    persistOnboardingState((prev) => ({ ...prev, checklistDismissed: false }));
    setActiveSection('summary');
    showToast('Lista de primeros pasos visible nuevamente en Resumen.');
  }, [persistOnboardingState, showToast]);

  // Optional once-per-day browser notification if user explicitly opted in
  useEffect(() => {
    if (
      !user ||
      !alertPrefs.browserNotifications ||
      urgentAlertCount === 0 ||
      hasNotifiedToday()
    ) {
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;

    const firstUrgent = smartAlerts.find((a) => a.severity === 'urgent');
    if (!firstUrgent) return;
    try {
      new window.Notification(
        urgentAlertCount === 1
          ? `Kaudal · ${firstUrgent.title}`
          : `Kaudal · Tienes ${urgentAlertCount} avisos urgentes hoy`,
        {
          body: firstUrgent.detail,
        },
      );
      markNotifiedToday();
    } catch {
      // Ignore Notification constructor failures in sandboxed browsers
    }
  }, [user, alertPrefs.browserNotifications, urgentAlertCount, smartAlerts]);

  if (streamError) {
    throw streamError;
  }

  // Public legal pages (/privacidad, /terminos) accessible even when signed out
  if (legalDoc) {
    return (
      <LegalDocumentView
        document={legalDoc}
        isAuthenticated={Boolean(user)}
        onSwitchDocument={openLegalDocument}
        onBack={closeLegalDocument}
      />
    );
  }

  // Initial auth loading screen
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <BrandMark size="xl" className="mx-auto shadow-sm" />
          <div className="space-y-1">
            <p className="font-editorial text-2xl font-medium text-[#1C1917]">
              Kaudal
            </p>
            <p className="text-xs text-[#6B645C]">Verificando tu sesión...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LandingGate onOpenLegalDocument={openLegalDocument} />;
  }

  if (profileError) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E5DFD5] rounded-xl p-8">
          <h1 className="font-editorial text-2xl font-medium text-[#1C1917] mb-2">
            No pudimos preparar tu espacio
          </h1>
          <p className="text-sm text-[#6B645C] leading-relaxed mb-6">
            Hubo un inconveniente al sincronizar tu perfil inicial con la nube. Intenta reintentar la conexión.
          </p>
          <button
            type="button"
            onClick={retryProfileInit}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const dataLoading =
    initializingProfile ||
    !accountsLoaded ||
    !categoriesLoaded ||
    !transactionsLoaded ||
    !debtsLoaded;

  const handleOpenAlerts = (tab: AlertsModalTab = 'digest') => {
    setAlertsInitialTab(tab);
    setAlertsModalOpen(true);
  };

  const handleOpenNewTransaction = () => {
    setEditingTransaction(null);
    setDrawerInitialMode('manual');
    setDrawerOpen(true);
  };

  const handleOpenCaptureTransaction = () => {
    setEditingTransaction(null);
    setDrawerInitialMode('capture');
    setDrawerOpen(true);
  };

  const handleOpenDataTransfer = (tab: DataTransferTab = 'export') => {
    setDataTransferTab(tab);
    setDataTransferOpen(true);
  };

  const handleImportTransactions = async (
    items: TransactionInput[],
    targetAccount: FinancialAccount | null,
    updateAccountBalance: boolean,
  ) => {
    return importTransactionsBatch(user.uid, items, targetAccount, {
      updateAccountBalance,
      usdToCopRate,
    });
  };

  const handleRestoreFullBackup = async (
    payload: KaudalFullBackupPayload,
    options: { restorePreferences: boolean },
  ) => {
    return restoreFullBackupMerge(
      user.uid,
      payload,
      {
        categories,
        accounts,
        transactions,
        debts,
        receivables,
        recurringExpenses,
        budgets,
        goals,
        autoRules,
      },
      options,
    );
  };

  const handleEditTransaction = (tx: Transaction) => {
    setEditingTransaction(tx);
    setDrawerInitialMode('manual');
    setDrawerOpen(true);
  };

  const handleOpenNewAccount = (
    defaultKind?: AccountKind,
    defaultCryptoSymbol?: string,
  ) => {
    setEditingAccount(null);
    setAccountDrawerDefaultKind(defaultKind);
    setAccountDrawerDefaultCryptoSymbol(defaultCryptoSymbol);
    setAccountDrawerOpen(true);
  };

  const handleSaveAccount = async (
    input: FinancialAccountInput,
    editingId: string | null,
  ) => {
    if (editingId) {
      const prevAcc = accounts.find((a) => a.id === editingId);
      let prevValueCOP: number | undefined;
      let nextValueCOP: number | undefined;

      if (prevAcc) {
        const prevIsLive = isLiveCryptoAccount(prevAcc);
        if (prevIsLive) {
          prevValueCOP = Math.round(
            resolveAccountLiveValuation(prevAcc, usdToCopRate, binancePrices)
              .valueCOP,
          );
        }
        const nextSym =
          input.kind === 'crypto' ? input.cryptoSymbol.trim().toUpperCase() : '';
        if (input.kind === 'crypto' && nextSym) {
          const ticker = binancePrices[nextSym];
          const unitPrice =
            nextSym === 'USDT' || nextSym === 'USDC'
              ? 1
              : (ticker?.priceUSD ?? 0);
          if (unitPrice > 0) {
            nextValueCOP = toCOP(
              input.cryptoQuantity * unitPrice,
              'USD',
              usdToCopRate,
            );
          }
        }
      }

      const result = await updateAccount(
        user.uid,
        editingId,
        input,
        prevAcc
          ? {
              account: prevAcc,
              categories,
              usdToCopRate,
              previousValueCOP: prevValueCOP,
              nextValueCOP,
              source: 'manual',
              recordAsMovement: input.kind !== 'crypto',
            }
          : undefined,
      );

      if (result.linkedTransactionId && result.movementType) {
        const today = getTodayDateKey();
        setPeriod((prev) => {
          const bounds = resolvePeriodBounds(prev);
          if (isDateInPeriod(today, bounds)) return prev;
          return { ...prev, anchorDate: today };
        });
        showToast(
          `Producto "${input.name}" actualizado y ${result.movementType === 'income' ? 'ingreso' : 'gasto'} de ${formatCOP(Math.abs(result.deltaCOP))} registrado en Movimientos.`,
        );
      } else {
        showToast(`Producto "${input.name}" actualizado.`);
      }
    } else {
      await createAccount(user.uid, input);
      showToast(`Cuenta "${input.name}" agregada al consolidado.`);
    }
  };

  const handleSaveAdjustedBalance = async (
    account: FinancialAccount,
    nextBalance: number,
    nextYieldEarned?: number,
    nextCryptoQuantity?: number,
    options?: BalanceAdjustOptions,
  ) => {
    const isCryptoLive = isLiveCryptoAccount(account);
    const liveVal = isCryptoLive
      ? resolveAccountLiveValuation(account, usdToCopRate, binancePrices)
      : null;
    const prevValueCOP =
      isCryptoLive && liveVal ? Math.round(liveVal.valueCOP) : undefined;
    const nextValueCOP =
      isCryptoLive && liveVal
        ? nextCryptoQuantity !== undefined &&
          liveVal.unitPriceUSD &&
          liveVal.unitPriceUSD > 0
          ? toCOP(nextCryptoQuantity * liveVal.unitPriceUSD, 'USD', usdToCopRate)
          : toCOP(nextBalance, 'USD', usdToCopRate)
        : undefined;

    const result = await adjustAccountBalance(
      user.uid,
      account.id,
      nextBalance,
      account.currency,
      nextYieldEarned,
      nextCryptoQuantity,
      {
        account,
        categories,
        usdToCopRate,
        previousValueCOP: prevValueCOP,
        nextValueCOP,
        source: 'manual',
        recordAsMovement:
          account.kind === 'crypto' ? false : (options?.recordAsMovement ?? true),
        notes: options?.notes,
      },
    );

    const baseMsg =
      nextCryptoQuantity !== undefined && account.cryptoSymbol
        ? `Cantidad de "${account.name}" actualizada a ${formatCryptoQuantity(nextCryptoQuantity)} ${account.cryptoSymbol}.`
        : `Saldo de "${account.name}" actualizado a ${formatCurrencyAmount(nextBalance, account.currency)}.`;

    if (result.linkedTransactionId && result.movementType) {
      showToast(
        `${baseMsg} Se registró ${result.movementType === 'income' ? 'ingreso' : 'gasto'} por ${formatCOP(Math.abs(result.deltaCOP))}.`,
      );
    } else {
      showToast(baseMsg);
    }
  };

  const handleDeleteBalanceUpdateLog = async (item: BalanceUpdateLog) => {
    try {
      await deleteBalanceUpdateLog(user.uid, item.id);
      showToast('Registro eliminado del historial de saldos.');
    } catch {
      showToast('No se pudo eliminar el registro del historial.', 'error');
    }
  };

  const handleUpdateAccountAppearance = async (
    account: FinancialAccount,
    brandKey: AccountBrandKey,
    colorHex: string,
  ) => {
    await updateAccountAppearance(user.uid, account.id, brandKey, colorHex);
    showToast(`Color y logo de "${account.name}" actualizados.`);
  };

  const handleReorderAccounts = async (orderedIds: string[]) => {
    if (!user || orderedIds.length === 0) return;
    try {
      await reorderAccounts(user.uid, orderedIds, accounts);
    } catch (err) {
      showToast('No se pudo guardar el orden de las cuentas.', 'error');
      throw err;
    }
  };

  const handleUpdateCardDates = async (
    account: FinancialAccount,
    statementDay: number,
    paymentDueDay: number,
  ) => {
    await updateAccountCardDates(
      user.uid,
      account.id,
      statementDay,
      paymentDueDay,
    );
    showToast(`Fechas de corte y pago de "${account.name}" actualizadas.`);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!pendingDeleteAccount) return;
    setDeleting(true);
    try {
      await deleteAccount(user.uid, pendingDeleteAccount.id);
      setPendingDeleteAccount(null);
      showToast('Cuenta eliminada del consolidado.');
    } catch {
      showToast('No se pudo eliminar la cuenta.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleUpdateUsdRate = async (nextRate: number) => {
    await updateUsdToCopRate(user.uid, nextRate);
    showToast(`Tasa USD actualizada a ${formatCOP(nextRate)} COP.`);
  };

  const handleSaveTransaction = async (
    input: TransactionInput,
    previousTx: Transaction | null,
  ) => {
    if (previousTx) {
      await updateTransaction(
        user.uid,
        previousTx,
        input,
        accounts,
        usdToCopRate,
      );
      showToast('Movimiento y saldos actualizados.');
    } else {
      await createTransaction(user.uid, input, accounts, usdToCopRate);
      setPeriod((prev) => {
        const bounds = resolvePeriodBounds(prev);
        if (isDateInPeriod(input.date, bounds)) return prev;
        return { ...prev, anchorDate: input.date };
      });
      showToast(
        input.type === 'transfer'
          ? `Traslado de ${formatCOP(input.amount)} de ${input.accountName} a ${input.toAccountName ?? ''} registrado.`
          : input.accountId
            ? `${input.type === 'income' ? 'Ingreso' : 'Gasto'} por ${formatCOP(input.amount)} registrado y aplicado a ${input.accountName}.`
            : `${input.type === 'income' ? 'Ingreso' : 'Gasto'} registrado por ${formatCOP(input.amount)}.`,
      );
    }
  };

  const handleSaveTransactionsBatch = async (items: TransactionInput[]) => {
    const savedCount = await createTransactionsBatch(
      user.uid,
      items,
      accounts,
      usdToCopRate,
    );
    const firstDate = items[0]?.date;
    if (firstDate) {
      setPeriod((prev) => {
        const bounds = resolvePeriodBounds(prev);
        if (isDateInPeriod(firstDate, bounds)) return prev;
        return { ...prev, anchorDate: firstDate };
      });
    }
    showToast(
      savedCount === 1
        ? 'Movimiento registrado y saldos actualizados.'
        : `${savedCount} movimientos registrados y saldos actualizados.`,
    );
  };

  const handleApplyScreenshotBalanceUpdates = async (
    items: BalanceUpdateApplicationItem[],
  ) => {
    let createdMovements = 0;
    let lastMovementType: FlowType | null = null;
    let lastDeltaCOP = 0;

    for (const item of items) {
      const isCryptoLive = isLiveCryptoAccount(item.account);
      const liveVal = isCryptoLive
        ? resolveAccountLiveValuation(item.account, usdToCopRate, binancePrices)
        : null;
      const prevValueCOP =
        isCryptoLive && liveVal ? Math.round(liveVal.valueCOP) : undefined;
      const nextValueCOP =
        isCryptoLive && liveVal
          ? item.nextCryptoQuantity !== undefined &&
            liveVal.unitPriceUSD &&
            liveVal.unitPriceUSD > 0
            ? toCOP(
                item.nextCryptoQuantity * liveVal.unitPriceUSD,
                'USD',
                usdToCopRate,
              )
            : toCOP(item.nextBalance, 'USD', usdToCopRate)
          : undefined;

      const result = await adjustAccountBalance(
        user.uid,
        item.account.id,
        item.nextBalance,
        item.account.currency,
        item.nextYieldEarned,
        item.nextCryptoQuantity,
        {
          account: item.account,
          categories,
          usdToCopRate,
          previousValueCOP: prevValueCOP,
          nextValueCOP,
          source: 'screenshot',
          recordAsMovement:
            item.account.kind === 'crypto' ? false : item.recordAsMovement,
          notes: item.notes,
        },
      );
      if (result.linkedTransactionId) {
        createdMovements += 1;
        lastMovementType = result.movementType;
        lastDeltaCOP = result.deltaCOP;
      }
    }

    if (items.length === 1) {
      const single = items[0];
      const baseMsg =
        single.nextCryptoQuantity !== undefined && single.account.cryptoSymbol
          ? `Saldo de "${single.account.name}" actualizado a ${formatCryptoQuantity(single.nextCryptoQuantity)} ${single.account.cryptoSymbol}.`
          : `Saldo de "${single.account.name}" actualizado a ${formatCurrencyAmount(single.nextBalance, single.account.currency)}.`;
      if (createdMovements === 1 && lastMovementType) {
        showToast(
          `${baseMsg} Se registró ${lastMovementType === 'income' ? 'ingreso' : 'gasto'} por ${formatCOP(Math.abs(lastDeltaCOP))}.`,
        );
      } else {
        showToast(baseMsg);
      }
    } else {
      showToast(
        createdMovements > 0
          ? `Se actualizaron ${items.length} saldos y se registraron ${createdMovements} movimientos automáticos.`
          : `Se actualizaron los saldos de ${items.length} cuentas desde la captura.`,
      );
    }
  };

  const handleArchiveCapture = async (payload: ArchivedCapturePayload) => {
    const captureId = await createReceiptCapture(user.uid, payload.input);
    const mediaEntry: StoredCaptureMedia = {
      id: captureId,
      userId: user.uid,
      dataUrl: payload.previewDataUrl,
      fileName: payload.input.fileName || 'captura.jpg',
      width: payload.width,
      height: payload.height,
      sizeBytes: estimateDataUrlBytes(payload.previewDataUrl),
      savedAt: Date.now(),
    };
    await saveCaptureMedia(mediaEntry);
    setCaptureMediaMap((prev) => ({
      ...prev,
      [captureId]: mediaEntry,
    }));
  };

  const handleUploadManualPhoto = async (
    file: File,
    meta: ManualCaptureFormMeta,
  ) => {
    const optimized = await optimizeScreenshotFile(file);
    await handleArchiveCapture({
      input: {
        kind: 'manual_photo',
        title: meta.title,
        entity: '',
        amountCOP: meta.amountCOP,
        date: meta.date,
        accountName: meta.accountName,
        summary: meta.summary,
        fileName: optimized.originalName,
      },
      previewDataUrl: optimized.previewDataUrl,
      width: optimized.width,
      height: optimized.height,
    });
    showToast(`"${meta.title}" guardada en Capturas y recibos.`);
  };

  const handleAttachLocalMedia = async (
    capture: ReceiptCapture,
    file: File,
  ) => {
    try {
      const optimized = await optimizeScreenshotFile(file);
      const mediaEntry: StoredCaptureMedia = {
        id: capture.id,
        userId: user.uid,
        dataUrl: optimized.previewDataUrl,
        fileName: optimized.originalName,
        width: optimized.width,
        height: optimized.height,
        sizeBytes: estimateDataUrlBytes(optimized.previewDataUrl),
        savedAt: Date.now(),
      };
      await saveCaptureMedia(mediaEntry);
      setCaptureMediaMap((prev) => ({
        ...prev,
        [capture.id]: mediaEntry,
      }));
      showToast('Imagen vinculada en este dispositivo.');
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : 'No pudimos procesar esta imagen.',
        'error',
      );
    }
  };

  const handleConfirmDeleteCapture = async () => {
    if (!pendingDeleteCapture) return;
    setDeleting(true);
    try {
      await deleteReceiptCapture(user.uid, pendingDeleteCapture.id);
      await deleteCaptureMedia(pendingDeleteCapture.id);
      setCaptureMediaMap((prev) => {
        if (!(pendingDeleteCapture.id in prev)) return prev;
        const next = { ...prev };
        delete next[pendingDeleteCapture.id];
        return next;
      });
      setPendingDeleteCapture(null);
      showToast('Captura eliminada de tu galería.');
    } catch {
      showToast('No se pudo eliminar la captura.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!pendingDeleteTx) return;
    setDeleting(true);
    try {
      await deleteTransaction(
        user.uid,
        pendingDeleteTx,
        accounts,
        usdToCopRate,
      );
      setPendingDeleteTx(null);
      showToast(
        pendingDeleteTx.type === 'transfer'
          ? 'Movimiento entre cuentas eliminado y saldos revertidos.'
          : pendingDeleteTx.accountId
            ? 'Movimiento eliminado y saldo de cuenta ajustado.'
            : 'Movimiento eliminado.',
      );
    } catch {
      showToast('No se pudo eliminar el movimiento.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateCategory = async (input: CategoryInput) => {
    await createCategory(user.uid, input);
    showToast(`Categoría "${input.name}" creada.`);
  };

  const handleUpdateCategory = async (
    categoryId: string,
    input: { name: string; colorToken: CategoryColorToken },
  ) => {
    await updateCategory(user.uid, categoryId, input);
    showToast('Categoría actualizada.');
  };

  const handleConfirmDeleteCategory = async () => {
    if (!pendingDeleteCategory) return;
    setDeleting(true);
    try {
      await deleteCategory(user.uid, pendingDeleteCategory.id);
      if (categoryFilter === pendingDeleteCategory.id) {
        setCategoryFilter('all');
      }
      setPendingDeleteCategory(null);
      showToast('Categoría eliminada.');
    } catch {
      showToast('No se pudo eliminar la categoría.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveDebt = async (input: DebtInput, targetDebt: Debt | null) => {
    if (targetDebt) {
      await updateDebt(user.uid, targetDebt, input);
      showToast('Deuda actualizada.');
    } else {
      await createDebt(user.uid, input);
      showToast(
        `Deuda "${input.title}" registrada por ${formatCOP(input.totalAmount)}.`,
      );
    }
  };

  const handleRecordDebtPayment = async (
    debt: Debt,
    input: DebtPaymentInput,
  ) => {
    const result = await recordDebtPayment(
      user.uid,
      debt,
      input,
      accounts,
      usdToCopRate,
    );
    if (result.nextStatus === 'paid') {
      showToast(
        result.linkedTransactionId
          ? `Deuda "${debt.title}" saldada y gasto registrado en Movimientos.`
          : `Deuda "${debt.title}" completamente saldada.`,
      );
    } else {
      showToast(
        result.linkedTransactionId
          ? `Abono de ${formatCOP(input.amount)} registrado en Deudas y Movimientos.`
          : `Abono de ${formatCOP(input.amount)} registrado.`,
      );
    }
  };

  const handleConfirmDeleteDebt = async () => {
    if (!pendingDeleteDebt) return;
    setDeleting(true);
    try {
      await deleteDebtWithPayments(user.uid, pendingDeleteDebt.id);
      setPendingDeleteDebt(null);
      showToast('Deuda eliminada.');
    } catch {
      showToast('No se pudo eliminar la deuda.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeletePayment = async () => {
    if (!pendingDeletePayment) return;
    setDeleting(true);
    try {
      await deleteDebtPayment(
        user.uid,
        pendingDeletePayment.debt,
        pendingDeletePayment.payment,
      );
      setPendingDeletePayment(null);
      showToast('Abono eliminado y saldo actualizado.');
    } catch {
      showToast('No se pudo eliminar el abono.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveReceivable = async (
    input: ReceivableInput,
    target: Receivable | null,
  ) => {
    if (target) {
      await updateReceivable(user.uid, target, input);
      showToast(`Cobro a ${input.personName} actualizado.`);
    } else {
      await createReceivable(user.uid, input);
      showToast(
        `Cobro a ${input.personName} por ${formatCOP(input.totalAmount)} registrado.`,
      );
    }
  };

  const handleSaveSharedReceivablesBatch = async (items: ReceivableInput[]) => {
    await createSharedReceivablesBatch(user.uid, items);
    showToast(
      `Cuenta dividida registrada (${items.length} ${items.length === 1 ? 'persona' : 'personas'}).`,
    );
  };

  const handleRecordReceivableCollection = async (
    receivable: Receivable,
    input: ReceivableCollectionInput,
  ) => {
    const result = await recordReceivableCollection(
      user.uid,
      receivable,
      input,
      accounts,
      usdToCopRate,
    );
    if (result.nextStatus === 'settled') {
      showToast(
        result.linkedTransactionId
          ? `${receivable.personName} te saldó "${receivable.title}" e ingreso registrado en Movimientos.`
          : `${receivable.personName} saldó "${receivable.title}".`,
      );
    } else {
      showToast(
        result.linkedTransactionId
          ? `Cobro parcial de ${formatCOP(input.amount)} registrado en Me deben y Movimientos.`
          : `Cobro parcial de ${formatCOP(input.amount)} registrado.`,
      );
    }
  };

  const handleConfirmDeleteReceivable = async () => {
    if (!pendingDeleteReceivable) return;
    setDeleting(true);
    try {
      await deleteReceivable(user.uid, pendingDeleteReceivable.id);
      setPendingDeleteReceivable(null);
      showToast('Cuenta por cobrar eliminada.');
    } catch {
      showToast('No se pudo eliminar el registro.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveRecurring = async (
    input: RecurringExpenseInput,
    editingId: string | null,
  ) => {
    if (editingId) {
      await updateRecurringExpense(user.uid, editingId, input);
      showToast(`Gasto recurrente "${input.name}" actualizado.`);
    } else {
      await createRecurringExpense(user.uid, input);
      showToast(
        input.variableAmount
          ? `Gasto variable "${input.name}" registrado.`
          : `Gasto recurrente "${input.name}" registrado por ${formatCOP(input.amount)}.`,
      );
    }
  };

  const handleToggleRecurringActive = async (item: RecurringExpense) => {
    const nextActive = !item.active;
    await toggleRecurringExpenseActive(user.uid, item.id, nextActive);
    showToast(
      nextActive
        ? `"${item.name}" reactivado.`
        : `"${item.name}" pausado temporalmente.`,
    );
  };

  const handleRecordRecurringPayment = async (
    item: RecurringExpense,
    options: {
      date: string;
      amount: number;
      recordInTransactions: boolean;
      updateEstimate?: boolean;
    },
  ) => {
    const result = await recordRecurringExpensePayment(user.uid, item, {
      ...options,
      accounts,
      usdToCopRate,
    });
    showToast(
      result.linkedTransactionId
        ? `Pago de "${item.name}" por ${formatCOP(options.amount)} registrado y reflejado en Movimientos.`
        : `Pago de "${item.name}" marcado como cubierto.`,
    );
  };

  const handleConfirmDeleteRecurring = async () => {
    if (!pendingDeleteRecurring) return;
    setDeleting(true);
    try {
      await deleteRecurringExpense(user.uid, pendingDeleteRecurring.id);
      setPendingDeleteRecurring(null);
      showToast('Gasto recurrente eliminado.');
    } catch {
      showToast('No se pudo eliminar el gasto recurrente.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSelectCategoryFromSummary = (
    categoryId: string,
    flowType: FlowType,
  ) => {
    setExternalTagFilter(null);
    setTypeFilter(flowType);
    setCategoryFilter(categoryId);
    setActiveSection('transactions');
  };

  const handleSelectTagFromAnywhere = (tag: string) => {
    setTypeFilter('all');
    setCategoryFilter('all');
    setExternalTagFilter(tag);
    setActiveSection('transactions');
  };

  const handleSplitScannedReceipt = (payload: ReceivableSplitPrefill) => {
    setDrawerOpen(false);
    setEditingTransaction(null);
    setDrawerInitialMode('manual');
    setEditingReceivable(null);
    setReceivableSplitPrefill(payload);
    setReceivableDrawerOpen(true);
    setActiveSection('debts');
    showToast('Factura lista para dividir entre amigos en Me deben.');
  };

  const handleSaveProfilePreferences = async (
    input: UserProfilePreferencesInput,
  ) => {
    await updateUserProfilePreferences(user.uid, input);
  };

  const handleCreateAutoRule = async (input: AutoRuleInput) => {
    await createAutoRule(user.uid, input);
  };

  const handleUpdateAutoRule = async (ruleId: string, input: AutoRuleInput) => {
    await updateAutoRule(user.uid, ruleId, input);
  };

  const handleToggleAutoRuleActive = async (ruleId: string, active: boolean) => {
    await toggleAutoRuleActive(user.uid, ruleId, active);
  };

  const handleDeleteAutoRule = async (ruleId: string) => {
    await deleteAutoRule(user.uid, ruleId);
  };

  const handleSaveBudget = async (
    input: CategoryBudgetInput,
    isExisting: boolean,
  ) => {
    await saveCategoryBudget(user.uid, input, isExisting);
    showToast(
      isExisting
        ? `Presupuesto de "${input.categoryName}" actualizado a ${formatCOP(input.monthlyLimit)}.`
        : `Presupuesto de "${input.categoryName}" fijado en ${formatCOP(input.monthlyLimit)} al mes.`,
    );
  };

  const handleConfirmDeleteBudget = async () => {
    if (!pendingDeleteBudget) return;
    setDeleting(true);
    try {
      await deleteCategoryBudget(user.uid, pendingDeleteBudget.id);
      setPendingDeleteBudget(null);
      showToast('Presupuesto eliminado.');
    } catch {
      showToast('No se pudo eliminar el presupuesto.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveGoal = async (
    input: SavingsGoalInput,
    editingId: string | null,
  ) => {
    if (editingId) {
      await updateSavingsGoal(user.uid, editingId, input);
      showToast(`Meta "${input.name}" actualizada.`);
    } else {
      await createSavingsGoal(user.uid, input);
      showToast(
        `Meta "${input.name}" creada con objetivo de ${formatCOP(input.targetAmount)}.`,
      );
    }
  };

  const handleUpdateGoalManualAmount = async (
    goal: SavingsGoal,
    nextAmount: number,
    markCompleted?: boolean,
  ) => {
    if (markCompleted) {
      await completeSavingsGoal(user.uid, goal.id, nextAmount);
      showToast(`¡Meta "${goal.name}" completada y archivada como lograda!`);
    } else {
      await updateSavingsGoalAmount(user.uid, goal.id, nextAmount);
      showToast(
        `Ahorro de "${goal.name}" actualizado a ${formatCOP(nextAmount)}.`,
      );
    }
  };

  const handleTransferToLinkedGoal = async (
    goal: SavingsGoal,
    sourceAccount: FinancialAccount,
    targetAccount: FinancialAccount,
    amountCOP: number,
    date: string,
    notes: string,
  ) => {
    await createTransaction(
      user.uid,
      {
        type: 'transfer',
        amount: amountCOP,
        categoryId: '',
        categoryName: 'Entre cuentas',
        accountId: sourceAccount.id,
        accountName: sourceAccount.name,
        toAccountId: targetAccount.id,
        toAccountName: targetAccount.name,
        description: `Aporte meta: ${goal.name}`,
        date,
        notes,
      },
      accounts,
      usdToCopRate,
    );
    showToast(
      `Traslado de ${formatCOP(amountCOP)} hacia ${targetAccount.name} registrado.`,
    );
  };

  const handleConfirmCompleteGoal = async () => {
    if (!pendingCompleteGoal) return;
    setDeleting(true);
    try {
      await completeSavingsGoal(
        user.uid,
        pendingCompleteGoal.goal.id,
        pendingCompleteGoal.savedCOP,
      );
      const title = pendingCompleteGoal.goal.name;
      setPendingCompleteGoal(null);
      showToast(`¡Meta "${title}" marcada como lograda!`);
    } catch {
      showToast('No se pudo marcar la meta como lograda.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteGoal = async () => {
    if (!pendingDeleteGoal) return;
    setDeleting(true);
    try {
      await deleteSavingsGoal(user.uid, pendingDeleteGoal.id);
      setPendingDeleteGoal(null);
      showToast('Meta de ahorro eliminada.');
    } catch {
      showToast('No se pudo eliminar la meta de ahorro.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const resolvedDisplayName =
    userProfile?.displayName ||
    user.displayName ||
    user.email?.split('@')[0] ||
    'Titular';

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        userProfile={userProfile}
        pinEnabled={pinEnabled}
        onLockNow={() => setPinLocked(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        urgentAlertCount={urgentAlertCount}
        totalAlertCount={smartAlerts.length}
        onOpenAlerts={handleOpenAlerts}
        onOpenNewTransaction={handleOpenNewTransaction}
        onOpenCaptureTransaction={handleOpenCaptureTransaction}
        onOpenVoiceTransaction={() => setVoiceModalOpen(true)}
        onOpenDataTransfer={handleOpenDataTransfer}
      >
        {activeSection === 'summary' && (
          <SummaryView
            period={period}
            onChangePeriod={setPeriod}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            debts={debts}
            recurringExpenses={recurringExpenses}
            budgets={budgets}
            goals={goals}
            usdToCopRate={usdToCopRate}
            usdtCopQuote={usdtCopQuote}
            binancePrices={binancePrices}
            loading={dataLoading}
            alertCount={smartAlerts.length}
            profileReady={userProfile !== null}
            cloudSummaryLayout={userProfile?.summaryLayout}
            onSaveSummaryLayout={handleSaveSummaryLayout}
            onOpenAlerts={handleOpenAlerts}
            onOpenNewTransaction={handleOpenNewTransaction}
            onOpenNewAccount={() => handleOpenNewAccount()}
            onOpenDataTransfer={handleOpenDataTransfer}
            onNavigateAccounts={() => setActiveSection('accounts')}
            onNavigateCalendar={() => setActiveSection('calendar')}
            onNavigatePlanner={() => setActiveSection('planner')}
            onNavigateBudgets={() => setActiveSection('budgets')}
            onNavigateGoals={() => setActiveSection('goals')}
            onNavigateDebts={() => setActiveSection('debts')}
            onNavigateAnalyst={() => setActiveSection('analyst')}
            onboardingState={onboardingState}
            onReplayTour={handleReplayTour}
            onDismissChecklist={handleDismissChecklist}
            onEditTransaction={handleEditTransaction}
            onSelectCategoryFilter={handleSelectCategoryFromSummary}
            onViewAllTransactions={() => {
              setExternalTagFilter(null);
              setTypeFilter('all');
              setCategoryFilter('all');
              setActiveSection('transactions');
            }}
          />
        )}

        <Suspense fallback={<SectionLoadingFallback />}>
        {activeSection === 'accounts' && (
          <AccountsView
            period={period}
            onChangePeriod={setPeriod}
            accounts={accounts}
            transactions={transactions}
            debts={debts}
            balanceUpdates={balanceUpdates}
            usdToCopRate={usdToCopRate}
            usdtCopQuote={usdtCopQuote}
            binancePrices={binancePrices}
            pricesLoading={pricesLoading}
            pricesUpdatedAt={pricesUpdatedAt}
            onRefreshPrices={refreshBinancePrices}
            loading={initializingProfile || !accountsLoaded || !debtsLoaded}
            onOpenNewAccount={handleOpenNewAccount}
            onEditAccount={(acc) => {
              setEditingAccount(acc);
              setAccountDrawerDefaultKind(undefined);
              setAccountDrawerDefaultCryptoSymbol(undefined);
              setAccountDrawerOpen(true);
            }}
            onAdjustBalance={setAdjustingAccount}
            onUpdateAppearance={handleUpdateAccountAppearance}
            onReorderAccounts={handleReorderAccounts}
            onRequestDeleteAccount={setPendingDeleteAccount}
            onDeleteBalanceUpdate={handleDeleteBalanceUpdateLog}
            onInspectBalanceMovements={() =>
              handleSelectTagFromAnywhere('Ajuste-saldo')
            }
            onUpdateUsdRate={handleUpdateUsdRate}
            onNavigateDebts={() => setActiveSection('debts')}
          />
        )}

        {activeSection === 'transactions' && (
          <TransactionsView
            period={period}
            onChangePeriod={setPeriod}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            loading={dataLoading}
            typeFilter={typeFilter}
            onChangeTypeFilter={setTypeFilter}
            categoryFilter={categoryFilter}
            onChangeCategoryFilter={setCategoryFilter}
            externalTagFilter={externalTagFilter}
            onOpenNewTransaction={handleOpenNewTransaction}
            onOpenDataTransfer={handleOpenDataTransfer}
            onEditTransaction={handleEditTransaction}
            onRequestDeleteTransaction={setPendingDeleteTx}
          />
        )}

        {activeSection === 'captures' && (
          <CapturesGalleryView
            captures={receiptCaptures}
            mediaMap={captureMediaMap}
            accounts={accounts}
            loading={initializingProfile || !capturesLoaded}
            onUploadManualPhoto={handleUploadManualPhoto}
            onAttachLocalMedia={handleAttachLocalMedia}
            onRequestDeleteCapture={setPendingDeleteCapture}
            onOpenScanCapture={handleOpenCaptureTransaction}
          />
        )}

        {activeSection === 'reports' && (
          <ReportsView
            userDisplayName={resolvedDisplayName}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            debts={debts}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            onSelectTag={handleSelectTagFromAnywhere}
            onShowToast={showToast}
          />
        )}

        {activeSection === 'calendar' && (
          <PaymentCalendarView
            selectedMonthKey={selectedMonth}
            onChangeMonthKey={(nextMonthKey) =>
              setPeriod((prev) => ({
                ...prev,
                mode: 'month',
                anchorDate: `${nextMonthKey}-01`,
              }))
            }
            recurringExpenses={recurringExpenses}
            accounts={accounts}
            debts={debts}
            transactions={transactions}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            loading={
              initializingProfile ||
              !accountsLoaded ||
              !debtsLoaded ||
              !recurringLoaded ||
              !transactionsLoaded
            }
            onRecordRecurringPayment={handleRecordRecurringPayment}
            onRecordCardPayment={(input) => handleSaveTransaction(input, null)}
            onOpenDebtPayment={setPayingDebt}
            onUpdateCardDates={handleUpdateCardDates}
            onOpenNewRecurring={() => {
              setEditingRecurring(null);
              setRecurringDrawerDefaultSection(undefined);
              setRecurringDrawerOpen(true);
            }}
            onOpenNewDebt={() => {
              setEditingDebt(null);
              setDebtDrawerOpen(true);
            }}
            onEditAccount={(acc) => {
              setEditingAccount(acc);
              setAccountDrawerDefaultKind(undefined);
              setAccountDrawerDefaultCryptoSymbol(undefined);
              setAccountDrawerOpen(true);
            }}
          />
        )}

        {activeSection === 'planner' && (
          <PlannerView
            accounts={accounts}
            debts={debts}
            transactions={transactions}
            categories={categories}
            recurringExpenses={recurringExpenses}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            loading={dataLoading}
            onOpenNewRecurring={() => {
              setEditingRecurring(null);
              setRecurringDrawerDefaultSection(undefined);
              setRecurringDrawerOpen(true);
            }}
            onNavigateTransactions={() => setActiveSection('transactions')}
          />
        )}

        {activeSection === 'budgets' && (
          <BudgetsView
            selectedMonthKey={selectedMonth}
            onChangeMonthKey={(nextMonthKey) =>
              setPeriod((prev) => ({
                ...prev,
                mode: 'month',
                anchorDate: `${nextMonthKey}-01`,
              }))
            }
            budgets={budgets}
            categories={categories}
            transactions={transactions}
            loading={
              initializingProfile ||
              !budgetsLoaded ||
              !categoriesLoaded ||
              !transactionsLoaded
            }
            onOpenNewBudget={(defaultCategoryId) => {
              setEditingBudget(null);
              setBudgetDrawerDefaultCategoryId(defaultCategoryId);
              setBudgetDrawerOpen(true);
            }}
            onEditBudget={(budget) => {
              setEditingBudget(budget);
              setBudgetDrawerDefaultCategoryId(undefined);
              setBudgetDrawerOpen(true);
            }}
            onRequestDeleteBudget={setPendingDeleteBudget}
            onInspectCategoryExpenses={handleSelectCategoryFromSummary}
          />
        )}

        {activeSection === 'goals' && (
          <GoalsView
            goals={goals}
            accounts={accounts}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            loading={initializingProfile || !goalsLoaded || !accountsLoaded}
            onOpenNewGoal={() => {
              setEditingGoal(null);
              setGoalDrawerOpen(true);
            }}
            onEditGoal={(goal) => {
              setEditingGoal(goal);
              setGoalDrawerOpen(true);
            }}
            onOpenContribution={setContributingGoal}
            onCompleteGoal={(goal, savedCOP) =>
              setPendingCompleteGoal({ goal, savedCOP })
            }
            onRequestDeleteGoal={setPendingDeleteGoal}
          />
        )}

        {activeSection === 'recurring' && (
          <RecurringExpensesView
            period={period}
            onChangePeriod={setPeriod}
            recurringExpenses={recurringExpenses}
            categories={categories}
            loading={initializingProfile || !recurringLoaded || !categoriesLoaded}
            onOpenNew={(defaultSection) => {
              setEditingRecurring(null);
              setRecurringDrawerDefaultSection(defaultSection);
              setRecurringDrawerOpen(true);
            }}
            onEdit={(item) => {
              setEditingRecurring(item);
              setRecurringDrawerDefaultSection(undefined);
              setRecurringDrawerOpen(true);
            }}
            onToggleActive={handleToggleRecurringActive}
            onRecordPayment={handleRecordRecurringPayment}
            onRequestDelete={setPendingDeleteRecurring}
          />
        )}

        {activeSection === 'debts' && (
          <DebtsView
            userId={user.uid}
            period={period}
            onChangePeriod={setPeriod}
            debts={debts}
            accounts={accounts}
            receivables={receivables}
            usdToCopRate={usdToCopRate}
            loading={initializingProfile || !debtsLoaded}
            receivablesLoading={initializingProfile || !receivablesLoaded}
            onOpenNewDebt={() => {
              setEditingDebt(null);
              setDebtDrawerOpen(true);
            }}
            onEditDebt={(debt) => {
              setEditingDebt(debt);
              setDebtDrawerOpen(true);
            }}
            onRequestDeleteDebt={setPendingDeleteDebt}
            onOpenPaymentModal={setPayingDebt}
            onRequestDeletePayment={(debt, payment) =>
              setPendingDeletePayment({ debt, payment })
            }
            onOpenNewReceivable={() => {
              setEditingReceivable(null);
              setReceivableSplitPrefill(null);
              setReceivableDrawerOpen(true);
            }}
            onEditReceivable={(item) => {
              setEditingReceivable(item);
              setReceivableSplitPrefill(null);
              setReceivableDrawerOpen(true);
            }}
            onOpenReceivableCollection={setCollectingReceivable}
            onRequestDeleteReceivable={setPendingDeleteReceivable}
            onShowToast={showToast}
            onStreamError={setStreamError}
          />
        )}

        {activeSection === 'categories' && (
          <CategoriesView
            period={period}
            onChangePeriod={setPeriod}
            categories={categories}
            transactions={transactions}
            loading={dataLoading}
            onCreateCategory={handleCreateCategory}
            onUpdateCategory={handleUpdateCategory}
            onRequestDeleteCategory={setPendingDeleteCategory}
          />
        )}

        {activeSection === 'calculator' && (
          <CalculatorView
            usdToCopRate={usdToCopRate}
            usdtCopQuote={usdtCopQuote}
            onOpenNewTransaction={handleOpenNewTransaction}
          />
        )}

        {activeSection === 'news' && (
          <NewsView
            userId={user.uid}
            accounts={accounts}
            debts={debts}
            usdToCopRate={usdToCopRate}
            usdtCopQuote={usdtCopQuote}
            binancePrices={binancePrices}
            accountsLoading={initializingProfile || !accountsLoaded}
            onNavigateAccounts={() => setActiveSection('accounts')}
            onOpenNewAccount={() => {
              setEditingAccount(null);
              setAccountDrawerDefaultKind(undefined);
              setAccountDrawerDefaultCryptoSymbol(undefined);
              setAccountDrawerOpen(true);
            }}
            onAskAnalyst={(prompt) => {
              setPendingAnalystPrompt(prompt);
              setActiveSection('analyst');
            }}
          />
        )}

        {activeSection === 'legal_tax' && (
          <LegalTaxView
            userId={user.uid}
            accounts={accounts}
            debts={debts}
            transactions={transactions}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            loading={dataLoading}
            profileReady={userProfile !== null}
            cloudTaxPrefs={userProfile?.taxPrefs}
            onSaveTaxPrefs={handleSaveTaxPrefs}
            onNavigateAccounts={() => setActiveSection('accounts')}
            onOpenExport={() => handleOpenDataTransfer('export')}
            onAskAnalyst={(prompt) => {
              setPendingAnalystPrompt(prompt);
              setActiveSection('analyst');
            }}
          />
        )}

        {activeSection === 'analyst' && (
          <AnalystView
            userId={user.uid}
            period={period}
            onChangePeriod={setPeriod}
            accounts={accounts}
            categories={categories}
            debts={debts}
            transactions={transactions}
            recurringExpenses={recurringExpenses}
            usdToCopRate={usdToCopRate}
            usdtCopQuote={usdtCopQuote}
            binancePrices={binancePrices}
            loading={dataLoading}
            onNavigateAccounts={() => setActiveSection('accounts')}
            onNavigateDebts={() => setActiveSection('debts')}
            onShowToast={showToast}
            pendingPrompt={pendingAnalystPrompt}
            onConsumePendingPrompt={() => setPendingAnalystPrompt(null)}
          />
        )}
        {activeSection === 'profile' && (
          <ProfileView
            userId={user.uid}
            userEmail={user.email ?? ''}
            userPhotoURL={user.photoURL ?? null}
            profile={userProfile}
            categories={categories}
            accounts={accounts}
            autoRules={autoRules}
            onSaveProfile={handleSaveProfilePreferences}
            onCreateRule={handleCreateAutoRule}
            onUpdateRule={handleUpdateAutoRule}
            onToggleRuleActive={handleToggleAutoRuleActive}
            onDeleteRule={handleDeleteAutoRule}
            onPinConfigChange={() => setPinConfigTick((v) => v + 1)}
            onLockNow={() => setPinLocked(true)}
            onDeleteAccount={deleteAccountPermanently}
            onOpenLegalDocument={openLegalDocument}
            onboardingState={onboardingState}
            onReplayTour={handleReplayTour}
            onRestoreChecklist={handleRestoreChecklist}
            onShowToast={showToast}
          />
        )}
        </Suspense>
      </AppShell>

      <Suspense fallback={null}>
        {drawerOpen && (
          <TransactionDrawer
            open={drawerOpen}
            initialMode={drawerInitialMode}
            categories={categories}
            accounts={accounts}
            autoRules={autoRules}
            existingTags={allTransactionTags}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            editingTransaction={editingTransaction}
            defaultMonthKey={selectedMonth}
            onClose={() => {
              setDrawerOpen(false);
              setEditingTransaction(null);
              setDrawerInitialMode('manual');
            }}
            onSave={handleSaveTransaction}
            onSaveBatch={handleSaveTransactionsBatch}
            onApplyBalanceUpdates={handleApplyScreenshotBalanceUpdates}
            onArchiveCapture={handleArchiveCapture}
            onSplitScannedReceipt={handleSplitScannedReceipt}
            onNavigateCategories={() => setActiveSection('categories')}
            onNavigateAccounts={() => setActiveSection('accounts')}
          />
        )}

        {voiceModalOpen && (
          <VoiceTransactionModal
            open={voiceModalOpen}
            categories={categories}
            accounts={accounts}
            autoRules={autoRules}
            usdToCopRate={usdToCopRate}
            onClose={() => setVoiceModalOpen(false)}
            onSave={(input) => handleSaveTransaction(input, null)}
          />
        )}

        {dataTransferOpen && (
          <DataTransferModal
            open={dataTransferOpen}
            initialTab={dataTransferTab}
            period={period}
            userDisplayName={resolvedDisplayName}
            userProfile={userProfile}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            debts={debts}
            receivables={receivables}
            recurringExpenses={recurringExpenses}
            budgets={budgets}
            goals={goals}
            autoRules={autoRules}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            onClose={() => setDataTransferOpen(false)}
            onImportTransactions={handleImportTransactions}
            onRestoreFullBackup={handleRestoreFullBackup}
            onShowToast={showToast}
          />
        )}

        {accountDrawerOpen && (
          <AccountDrawer
            open={accountDrawerOpen}
            editingAccount={editingAccount}
            defaultKind={accountDrawerDefaultKind}
            defaultCryptoSymbol={accountDrawerDefaultCryptoSymbol}
            usdToCopRate={usdToCopRate}
            binancePrices={binancePrices}
            onClose={() => {
              setAccountDrawerOpen(false);
              setEditingAccount(null);
              setAccountDrawerDefaultKind(undefined);
              setAccountDrawerDefaultCryptoSymbol(undefined);
            }}
            onSave={handleSaveAccount}
          />
        )}
      </Suspense>

      <BalanceAdjustModal
        account={adjustingAccount}
        usdToCopRate={usdToCopRate}
        binancePrices={binancePrices}
        onClose={() => setAdjustingAccount(null)}
        onSaveBalance={handleSaveAdjustedBalance}
      />

      <DebtDrawer
        open={debtDrawerOpen}
        editingDebt={editingDebt}
        onClose={() => {
          setDebtDrawerOpen(false);
          setEditingDebt(null);
        }}
        onSave={handleSaveDebt}
      />

      <DebtPaymentModal
        debt={payingDebt}
        categories={categories}
        accounts={accounts}
        onClose={() => setPayingDebt(null)}
        onSubmitPayment={handleRecordDebtPayment}
      />

      <ReceivableDrawer
        open={receivableDrawerOpen}
        editingReceivable={editingReceivable}
        prefillSplit={receivableSplitPrefill}
        onClose={() => {
          setReceivableDrawerOpen(false);
          setEditingReceivable(null);
          setReceivableSplitPrefill(null);
        }}
        onSaveSingle={handleSaveReceivable}
        onSaveSharedBatch={handleSaveSharedReceivablesBatch}
      />

      <ReceivablePaymentModal
        receivable={collectingReceivable}
        categories={categories}
        accounts={accounts}
        onClose={() => setCollectingReceivable(null)}
        onSubmitCollection={handleRecordReceivableCollection}
      />

      <Suspense fallback={null}>
        {alertsModalOpen && (
          <AlertsAndDigestModal
            open={alertsModalOpen}
            initialTab={alertsInitialTab}
            digest={weeklyDigest}
            alerts={smartAlerts}
            prefs={alertPrefs}
            onChangePrefs={handleChangeAlertPrefs}
            onNavigate={setActiveSection}
            onClose={() => setAlertsModalOpen(false)}
            onShowToast={showToast}
          />
        )}
      </Suspense>

      <RecurringExpenseDrawer
        open={recurringDrawerOpen}
        editingItem={editingRecurring}
        defaultSection={recurringDrawerDefaultSection}
        categories={categories}
        accounts={accounts}
        onClose={() => {
          setRecurringDrawerOpen(false);
          setEditingRecurring(null);
          setRecurringDrawerDefaultSection(undefined);
        }}
        onSave={handleSaveRecurring}
        onNavigateCategories={() => setActiveSection('categories')}
      />

      <BudgetDrawer
        open={budgetDrawerOpen}
        editingBudget={editingBudget}
        defaultCategoryId={budgetDrawerDefaultCategoryId}
        selectedMonthKey={selectedMonth}
        expenseCategories={categories.filter((c) => c.type === 'expense')}
        existingBudgets={budgets}
        transactions={transactions}
        onClose={() => {
          setBudgetDrawerOpen(false);
          setEditingBudget(null);
          setBudgetDrawerDefaultCategoryId(undefined);
        }}
        onSave={handleSaveBudget}
        onNavigateCategories={() => setActiveSection('categories')}
      />

      <GoalDrawer
        open={goalDrawerOpen}
        editingGoal={editingGoal}
        accounts={accounts}
        usdToCopRate={usdToCopRate}
        binancePrices={binancePrices}
        onClose={() => {
          setGoalDrawerOpen(false);
          setEditingGoal(null);
        }}
        onSave={handleSaveGoal}
        onNavigateAccounts={() => setActiveSection('accounts')}
      />

      <GoalContributionModal
        goal={contributingGoal}
        accounts={accounts}
        usdToCopRate={usdToCopRate}
        binancePrices={binancePrices}
        onClose={() => setContributingGoal(null)}
        onUpdateManualAmount={handleUpdateGoalManualAmount}
        onTransferToLinkedAccount={handleTransferToLinkedGoal}
        onAdjustLinkedAccount={(acc) => setAdjustingAccount(acc)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteTx)}
        title="Eliminar movimiento"
        description={
          pendingDeleteTx
            ? `¿Seguro que deseas eliminar "${pendingDeleteTx.description}" por ${formatCOP(pendingDeleteTx.amount)}?${
                pendingDeleteTx.type === 'transfer'
                  ? ' Los saldos de las cuentas de origen y destino se revertirán automáticamente.'
                  : pendingDeleteTx.accountId
                    ? ' El saldo de la cuenta asociada se revertirá automáticamente.'
                    : ''
              } Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar"
        busy={deleting}
        onCancel={() => setPendingDeleteTx(null)}
        onConfirm={() => {
          void handleConfirmDeleteTx();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteAccount)}
        title="Eliminar producto financiero"
        description={
          pendingDeleteAccount
            ? `¿Deseas eliminar "${pendingDeleteAccount.name}" (${pendingDeleteAccount.institution}) de tu consolidado? Tus movimientos históricos permanecerán registrados como referencia.`
            : ''
        }
        confirmLabel="Eliminar cuenta"
        busy={deleting}
        onCancel={() => setPendingDeleteAccount(null)}
        onConfirm={() => {
          void handleConfirmDeleteAccount();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteCategory)}
        title="Eliminar categoría"
        description={
          pendingDeleteCategory
            ? `¿Deseas eliminar la categoría "${pendingDeleteCategory.name}"? Los movimientos que registraste anteriormente conservarán su nombre como referencia histórica.`
            : ''
        }
        confirmLabel="Eliminar categoría"
        busy={deleting}
        onCancel={() => setPendingDeleteCategory(null)}
        onConfirm={() => {
          void handleConfirmDeleteCategory();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteDebt)}
        title="Eliminar deuda"
        description={
          pendingDeleteDebt
            ? `¿Seguro que deseas eliminar la deuda "${pendingDeleteDebt.title}" y todo su historial de abonos? Los gastos ya registrados en Movimientos no se eliminarán automáticamente.`
            : ''
        }
        confirmLabel="Eliminar deuda"
        busy={deleting}
        onCancel={() => setPendingDeleteDebt(null)}
        onConfirm={() => {
          void handleConfirmDeleteDebt();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteRecurring)}
        title="Eliminar gasto recurrente"
        description={
          pendingDeleteRecurring
            ? `¿Seguro que deseas eliminar "${pendingDeleteRecurring.name}"${pendingDeleteRecurring.amount > 0 ? ` por ${formatCOP(pendingDeleteRecurring.amount)}` : ' (monto variable)'}? Los pagos ya registrados en Movimientos permanecerán intactos.`
            : ''
        }
        confirmLabel="Eliminar gasto"
        busy={deleting}
        onCancel={() => setPendingDeleteRecurring(null)}
        onConfirm={() => {
          void handleConfirmDeleteRecurring();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeletePayment)}
        title="Eliminar abono"
        description={
          pendingDeletePayment
            ? `¿Deseas revertir este abono de ${formatCOP(pendingDeletePayment.payment.amount)} en "${pendingDeletePayment.debt.title}"? El saldo pendiente volverá a aumentar.${pendingDeletePayment.payment.linkedTransactionId ? ' Si también se registró como gasto en Movimientos, puedes eliminarlo manualmente desde allí.' : ''}`
            : ''
        }
        confirmLabel="Eliminar abono"
        busy={deleting}
        onCancel={() => setPendingDeletePayment(null)}
        onConfirm={() => {
          void handleConfirmDeletePayment();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteBudget)}
        title="Eliminar presupuesto"
        description={
          pendingDeleteBudget
            ? `¿Seguro que deseas quitar el presupuesto mensual de "${pendingDeleteBudget.categoryName}" (${formatCOP(pendingDeleteBudget.monthlyLimit)})? Tus movimientos y la categoría no se verán afectados.`
            : ''
        }
        confirmLabel="Eliminar presupuesto"
        busy={deleting}
        onCancel={() => setPendingDeleteBudget(null)}
        onConfirm={() => {
          void handleConfirmDeleteBudget();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingCompleteGoal)}
        title="Marcar meta como lograda"
        description={
          pendingCompleteGoal
            ? `¿Deseas archivar "${pendingCompleteGoal.goal.name}" como lograda con un ahorro acumulado de ${formatCOP(pendingCompleteGoal.savedCOP)}? Una vez lograda quedará guardada en tu historial de metas cumplidas.`
            : ''
        }
        confirmLabel="Marcar lograda"
        tone="primary"
        busy={deleting}
        onCancel={() => setPendingCompleteGoal(null)}
        onConfirm={() => {
          void handleConfirmCompleteGoal();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteGoal)}
        title="Eliminar meta de ahorro"
        description={
          pendingDeleteGoal
            ? `¿Seguro que deseas eliminar la meta "${pendingDeleteGoal.name}"?${
                pendingDeleteGoal.linkedAccountId
                  ? ' El saldo de tu cuenta o cajita vinculada permanecerá intacto.'
                  : ''
              }`
            : ''
        }
        confirmLabel="Eliminar meta"
        busy={deleting}
        onCancel={() => setPendingDeleteGoal(null)}
        onConfirm={() => {
          void handleConfirmDeleteGoal();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteReceivable)}
        title="Eliminar cuenta por cobrar"
        description={
          pendingDeleteReceivable
            ? `¿Seguro que deseas eliminar "${pendingDeleteReceivable.title}" de ${pendingDeleteReceivable.personName} (${formatCOP(pendingDeleteReceivable.totalAmount)})? Los ingresos ya registrados en Movimientos no se eliminarán.`
            : ''
        }
        confirmLabel="Eliminar cobro"
        busy={deleting}
        onCancel={() => setPendingDeleteReceivable(null)}
        onConfirm={() => {
          void handleConfirmDeleteReceivable();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteCapture)}
        title="Eliminar captura"
        description={
          pendingDeleteCapture
            ? `¿Seguro que deseas eliminar "${pendingDeleteCapture.title}" de tu galería de capturas y recibos? Los movimientos o saldos ya registrados no se verán afectados.`
            : ''
        }
        confirmLabel="Eliminar captura"
        busy={deleting}
        onCancel={() => setPendingDeleteCapture(null)}
        onConfirm={() => {
          void handleConfirmDeleteCapture();
        }}
      />

      <Suspense fallback={null}>
        {commandPaletteOpen && (
          <CommandPaletteModal
            open={commandPaletteOpen}
            pinEnabled={pinEnabled}
            transactions={transactions}
            accounts={accounts}
            debts={debts}
            receivables={receivables}
            recurring={recurringExpenses}
            goals={goals}
            onClose={() => setCommandPaletteOpen(false)}
            onNavigate={setActiveSection}
            onOpenNewTransaction={handleOpenNewTransaction}
            onOpenCaptureTransaction={handleOpenCaptureTransaction}
            onOpenVoiceTransaction={() => setVoiceModalOpen(true)}
            onOpenDataTransfer={handleOpenDataTransfer}
            onLockNow={() => setPinLocked(true)}
            onSelectTransaction={handleEditTransaction}
            onSelectTag={handleSelectTagFromAnywhere}
          />
        )}
      </Suspense>

      <GuidedTourOverlay
        open={tourOpen && !pinLocked}
        userName={resolvedDisplayName}
        onClose={handleCloseTour}
        onComplete={handleCompleteTour}
      />

      <PinLockOverlay
        open={pinLocked}
        userId={user.uid}
        displayName={resolvedDisplayName}
        onUnlock={() => setPinLocked(false)}
        onSignOut={() => {
          setPinLocked(false);
          void signOutUser();
        }}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <PrivacyProvider>
          <AuthProvider>
            <WorkspaceApp />
            <OfflineIndicator />
          </AuthProvider>
        </PrivacyProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
