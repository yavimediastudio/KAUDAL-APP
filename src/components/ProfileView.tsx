import {
  AlertTriangle,
  Check,
  Compass,
  ExternalLink,
  FileText,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  Palette,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  User,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ACCENT_PALETTES, useTheme } from '../context/ThemeContext';
import {
  DEFAULT_EUR_TO_COP_RATE,
  DEFAULT_USD_TO_COP_RATE,
  SCHEMA_LIMITS,
  type AccentTheme,
  type AutoCategorizationRule,
  type AutoRuleInput,
  type AutoRuleMatchType,
  type Category,
  type FinancialAccount,
  type FlowType,
  type SecondaryCurrency,
  type SyncedOnboardingState,
  type ThemeMode,
  type UiDensity,
  type UserProfile,
  type UserProfilePreferencesInput,
  type WeekStartDay,
} from '../types/finance';
import { buildColombiaStarterRules, matchAutoRule } from '../utils/autoRules';
import { formatCOPDigits, parseCOPInput } from '../utils/format';
import {
  clearPinCode,
  getPinConfig,
  savePinCode,
  updatePinAutoLockMinutes,
  verifyPinCode,
  type PinAutoLockMinutes,
} from '../utils/pinLock';

type ProfileTab = 'profile' | 'appearance' | 'security' | 'rules';

const AVATAR_COLOR_OPTIONS = [
  { hex: '#1B4D3E', label: 'Bosque' },
  { hex: '#2C4C63', label: 'Pizarra' },
  { hex: '#9A432D', label: 'Terracota' },
  { hex: '#354175', label: 'Índigo' },
  { hex: '#A67432', label: 'Ocre' },
  { hex: '#5D4E6D', label: 'Ciruela' },
  { hex: '#4E7A66', label: 'Salvia' },
  { hex: '#3D3832', label: 'Grafito' },
];

const AVATAR_EMOJIS = [
  '🌿',
  '🏔️',
  '☕',
  '🧭',
  '🦉',
  '💼',
  '🎯',
  '🪴',
  '🌊',
  '🪙',
  '⚡',
  '✨',
];

const AUTO_LOCK_OPTIONS: Array<{ value: PinAutoLockMinutes; label: string; hint: string }> = [
  { value: 0, label: 'Solo manual', hint: 'Bloquea únicamente cuando toques el candado' },
  { value: 1, label: '1 minuto', hint: 'Se bloquea tras 1 min sin actividad' },
  { value: 5, label: '5 minutos', hint: 'Equilibrio recomendado para uso diario' },
  { value: 15, label: '15 minutos', hint: 'Se bloquea tras 15 min sin actividad' },
];

interface ProfileViewProps {
  userId: string;
  userEmail: string;
  userPhotoURL: string | null;
  profile: UserProfile | null;
  categories: Category[];
  accounts: FinancialAccount[];
  autoRules: AutoCategorizationRule[];
  onSaveProfile: (input: UserProfilePreferencesInput) => Promise<void>;
  onCreateRule: (input: AutoRuleInput) => Promise<void>;
  onUpdateRule: (ruleId: string, input: AutoRuleInput) => Promise<void>;
  onToggleRuleActive: (ruleId: string, active: boolean) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  onPinConfigChange: () => void;
  onLockNow: () => void;
  onDeleteAccount: () => Promise<void>;
  onOpenLegalDocument: (doc: 'privacy' | 'terms') => void;
  onboardingState?: SyncedOnboardingState;
  onReplayTour?: () => void;
  onRestoreChecklist?: () => void;
  onShowToast: (text: string, tone?: 'neutral' | 'error') => void;
}

export function ProfileView({
  userId,
  userEmail,
  userPhotoURL,
  profile,
  categories,
  accounts,
  autoRules,
  onSaveProfile,
  onCreateRule,
  onUpdateRule,
  onToggleRuleActive,
  onDeleteRule,
  onPinConfigChange,
  onLockNow,
  onDeleteAccount,
  onOpenLegalDocument,
  onboardingState,
  onReplayTour,
  onRestoreChecklist,
  onShowToast,
}: ProfileViewProps) {
  const {
    themeMode,
    resolvedTheme,
    accentTheme,
    density,
    setThemeMode,
    setAccentTheme,
    setDensity,
  } = useTheme();

  const [activeTab, setActiveTab] = useState<ProfileTab>('profile');

  // --- Profile & Cycle state ---
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [avatarEmoji, setAvatarEmoji] = useState(profile?.avatarEmoji ?? '');
  const [avatarColorHex, setAvatarColorHex] = useState(
    profile?.avatarColorHex || '#1B4D3E',
  );
  const [secondaryCurrency, setSecondaryCurrency] = useState<SecondaryCurrency>(
    profile?.secondaryCurrency ?? 'USD',
  );
  const [usdRateInput, setUsdRateInput] = useState(
    formatCOPDigits(String(Math.round(profile?.usdToCopRate ?? DEFAULT_USD_TO_COP_RATE))),
  );
  const [eurRateInput, setEurRateInput] = useState(
    formatCOPDigits(String(Math.round(profile?.eurToCopRate ?? DEFAULT_EUR_TO_COP_RATE))),
  );
  const [cycleStartDay, setCycleStartDay] = useState<number>(
    profile?.cycleStartDay ?? 1,
  );
  const [weekStartsOn, setWeekStartsOn] = useState<WeekStartDay>(
    profile?.weekStartsOn ?? 'monday',
  );
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setAvatarEmoji(profile.avatarEmoji ?? '');
    setAvatarColorHex(profile.avatarColorHex || '#1B4D3E');
    setSecondaryCurrency(profile.secondaryCurrency ?? 'USD');
    setUsdRateInput(
      formatCOPDigits(String(Math.round(profile.usdToCopRate || DEFAULT_USD_TO_COP_RATE))),
    );
    setEurRateInput(
      formatCOPDigits(String(Math.round(profile.eurToCopRate || DEFAULT_EUR_TO_COP_RATE))),
    );
    setCycleStartDay(profile.cycleStartDay ?? 1);
    setWeekStartsOn(profile.weekStartsOn ?? 'monday');
  }, [profile]);

  // --- PIN Security state ---
  const [pinConfigVersion, setPinConfigVersion] = useState(0);
  const pinConfig = useMemo(
    () => getPinConfig(userId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, pinConfigVersion],
  );
  const [pinMode, setPinMode] = useState<'idle' | 'setup' | 'change' | 'disable'>('idle');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [selectedAutoLock, setSelectedAutoLock] = useState<PinAutoLockMinutes>(
    pinConfig?.autoLockMinutes ?? 5,
  );
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  // --- Account Deletion state ---
  const [deletePanelOpen, setDeletePanelOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedAutoLock(pinConfig?.autoLockMinutes ?? 5);
  }, [pinConfig]);

  const handleConfirmPermanentDelete = async (e: FormEvent) => {
    e.preventDefault();
    if (deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR') {
      setDeleteAccountError('Escribe exactamente la palabra ELIMINAR para continuar.');
      return;
    }

    setDeletingAccount(true);
    setDeleteAccountError(null);
    try {
      await onDeleteAccount();
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'No pudimos eliminar tu cuenta en este momento. Intenta nuevamente.';
      setDeleteAccountError(message);
      onShowToast(message, 'error');
      setDeletingAccount(false);
    }
  };

  // --- Auto-Rules state ---
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleKeyword, setRuleKeyword] = useState('');
  const [ruleMatchType, setRuleMatchType] = useState<AutoRuleMatchType>('contains');
  const [ruleFlowType, setRuleFlowType] = useState<FlowType>('expense');
  const [ruleCategoryId, setRuleCategoryId] = useState('');
  const [ruleAccountId, setRuleAccountId] = useState('');
  const [savingRule, setSavingRule] = useState(false);
  const [seedingRules, setSeedingRules] = useState(false);
  const [ruleFormError, setRuleFormError] = useState<string | null>(null);
  const [ruleTestText, setRuleTestText] = useState('');
  const [ruleTestFlow, setRuleTestFlow] = useState<FlowType>('expense');

  const flowCategories = useMemo(
    () => categories.filter((c) => c.type === ruleFlowType),
    [categories, ruleFlowType],
  );

  useEffect(() => {
    if (!flowCategories.some((c) => c.id === ruleCategoryId)) {
      setRuleCategoryId(flowCategories[0]?.id ?? '');
    }
  }, [flowCategories, ruleCategoryId]);

  const starterPresetsPending = useMemo(
    () => buildColombiaStarterRules(categories, autoRules),
    [categories, autoRules],
  );

  const liveRuleMatch = useMemo(() => {
    if (!ruleTestText.trim()) return null;
    return matchAutoRule(
      ruleTestText,
      ruleTestFlow,
      autoRules,
      categories,
      accounts,
    );
  }, [ruleTestText, ruleTestFlow, autoRules, categories, accounts]);

  const initials = useMemo(() => {
    const source = displayName.trim() || userEmail || 'U';
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }, [displayName, userEmail]);

  const handleSaveProfileForm = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = displayName.trim();
    if (!cleanedName) {
      onShowToast('Ingresa tu nombre visible antes de guardar.', 'error');
      return;
    }
    const parsedUsd = parseCOPInput(usdRateInput);
    const parsedEur = parseCOPInput(eurRateInput);
    if (
      parsedUsd < SCHEMA_LIMITS.USD_RATE_MIN ||
      parsedUsd > SCHEMA_LIMITS.USD_RATE_MAX
    ) {
      onShowToast('La tasa USD/COP debe estar entre $100 y $100.000.', 'error');
      return;
    }
    if (
      parsedEur < SCHEMA_LIMITS.USD_RATE_MIN ||
      parsedEur > SCHEMA_LIMITS.USD_RATE_MAX
    ) {
      onShowToast('La tasa EUR/COP debe estar entre $100 y $100.000.', 'error');
      return;
    }

    setSavingProfile(true);
    try {
      await onSaveProfile({
        displayName: cleanedName,
        avatarEmoji,
        avatarColorHex,
        secondaryCurrency,
        usdToCopRate: parsedUsd,
        eurToCopRate: parsedEur,
        cycleStartDay,
        weekStartsOn,
      });
      onShowToast('Perfil y preferencias guardados.');
    } catch (err) {
      onShowToast(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar tus preferencias.',
        'error',
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleThemeSelect = async (next: ThemeMode) => {
    setThemeMode(next);
    try {
      await onSaveProfile({ themeMode: next });
    } catch {
      // Local theme already applied
    }
  };

  const handleAccentSelect = async (next: AccentTheme) => {
    setAccentTheme(next);
    try {
      await onSaveProfile({ accentTheme: next });
    } catch {
      // Local accent already applied
    }
  };

  const handleDensitySelect = async (next: UiDensity) => {
    setDensity(next);
    try {
      await onSaveProfile({ density: next });
    } catch {
      // Local density already applied
    }
  };

  const resetPinForm = () => {
    setPinMode('idle');
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    setPinError(null);
  };

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPinError(null);

    if (pinMode === 'setup') {
      if (!/^\d{4}$/.test(newPinInput)) {
        setPinError('El PIN debe tener exactamente 4 dígitos numéricos.');
        return;
      }
      if (newPinInput !== confirmPinInput) {
        setPinError('Los dos PIN no coinciden.');
        return;
      }
      setSavingPin(true);
      try {
        await savePinCode(userId, newPinInput, selectedAutoLock);
        setPinConfigVersion((v) => v + 1);
        onPinConfigChange();
        resetPinForm();
        onShowToast('PIN de privacidad activado en este dispositivo.');
      } catch (err) {
        setPinError(
          err instanceof Error ? err.message : 'No pudimos guardar el PIN.',
        );
      } finally {
        setSavingPin(false);
      }
      return;
    }

    if (pinMode === 'change') {
      setSavingPin(true);
      try {
        const validCurrent = await verifyPinCode(userId, currentPinInput);
        if (!validCurrent) {
          setPinError('El PIN actual no es correcto.');
          setSavingPin(false);
          return;
        }
        if (!/^\d{4}$/.test(newPinInput)) {
          setPinError('El nuevo PIN debe tener 4 dígitos numéricos.');
          setSavingPin(false);
          return;
        }
        if (newPinInput !== confirmPinInput) {
          setPinError('La confirmación del nuevo PIN no coincide.');
          setSavingPin(false);
          return;
        }
        await savePinCode(userId, newPinInput, selectedAutoLock);
        setPinConfigVersion((v) => v + 1);
        onPinConfigChange();
        resetPinForm();
        onShowToast('PIN actualizado.');
      } finally {
        setSavingPin(false);
      }
      return;
    }

    if (pinMode === 'disable') {
      setSavingPin(true);
      try {
        const validCurrent = await verifyPinCode(userId, currentPinInput);
        if (!validCurrent) {
          setPinError('El PIN actual no es correcto.');
          setSavingPin(false);
          return;
        }
        clearPinCode(userId);
        setPinConfigVersion((v) => v + 1);
        onPinConfigChange();
        resetPinForm();
        onShowToast('Bloqueo con PIN desactivado.');
      } finally {
        setSavingPin(false);
      }
    }
  };

  const handleAutoLockChange = (minutes: PinAutoLockMinutes) => {
    setSelectedAutoLock(minutes);
    if (pinConfig) {
      updatePinAutoLockMinutes(userId, minutes);
      setPinConfigVersion((v) => v + 1);
      onPinConfigChange();
      onShowToast('Tiempo de bloqueo automático actualizado.');
    }
  };

  const resetRuleForm = () => {
    setEditingRuleId(null);
    setRuleKeyword('');
    setRuleMatchType('contains');
    setRuleFlowType('expense');
    setRuleAccountId('');
    setRuleFormError(null);
  };

  const handleEditRule = (rule: AutoCategorizationRule) => {
    setEditingRuleId(rule.id);
    setRuleKeyword(rule.keyword);
    setRuleMatchType(rule.matchType);
    setRuleFlowType(rule.flowType);
    setRuleCategoryId(rule.categoryId);
    setRuleAccountId(rule.accountId);
    setRuleFormError(null);
  };

  const handleSubmitRule = async (e: FormEvent) => {
    e.preventDefault();
    setRuleFormError(null);
    const cleanedKeyword = ruleKeyword.trim();
    if (cleanedKeyword.length < SCHEMA_LIMITS.RULE_KEYWORD_MIN) {
      setRuleFormError('Escribe al menos 2 caracteres para la palabra clave.');
      return;
    }
    const cat = flowCategories.find((c) => c.id === ruleCategoryId);
    if (!cat) {
      setRuleFormError('Selecciona una categoría destino.');
      return;
    }
    const acc = ruleAccountId
      ? accounts.find((a) => a.id === ruleAccountId) ?? null
      : null;

    const payload: AutoRuleInput = {
      keyword: cleanedKeyword,
      matchType: ruleMatchType,
      flowType: ruleFlowType,
      categoryId: cat.id,
      categoryName: cat.name,
      accountId: acc?.id ?? '',
      accountName: acc?.name ?? '',
      active: true,
    };

    setSavingRule(true);
    try {
      if (editingRuleId) {
        const existing = autoRules.find((r) => r.id === editingRuleId);
        await onUpdateRule(editingRuleId, {
          ...payload,
          active: existing ? existing.active : true,
        });
        onShowToast('Regla automática actualizada.');
      } else {
        await onCreateRule(payload);
        onShowToast(`Regla "${cleanedKeyword}" creada.`);
      }
      resetRuleForm();
    } catch (err) {
      setRuleFormError(
        err instanceof Error ? err.message : 'No pudimos guardar la regla.',
      );
    } finally {
      setSavingRule(false);
    }
  };

  const handleSeedColombiaRules = async () => {
    if (starterPresetsPending.length === 0) return;
    setSeedingRules(true);
    try {
      let created = 0;
      for (const preset of starterPresetsPending) {
        await onCreateRule(preset);
        created += 1;
      }
      onShowToast(
        `${created} ${created === 1 ? 'regla agregada' : 'reglas de Colombia agregadas'}.`,
      );
    } catch (err) {
      onShowToast(
        err instanceof Error
          ? err.message
          : 'No pudimos agregar todas las reglas sugeridas.',
        'error',
      );
    } finally {
      setSeedingRules(false);
    }
  };

  const tabs: Array<{ id: ProfileTab; label: string; icon: typeof User }> = [
    { id: 'profile', label: 'Perfil y ciclo', icon: User },
    { id: 'appearance', label: 'Apariencia', icon: Palette },
    { id: 'security', label: 'Seguridad PIN', icon: Lock },
    { id: 'rules', label: 'Reglas automáticas', icon: Wand2 },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {!avatarEmoji && userPhotoURL ? (
            <img
              src={userPhotoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-[#E5DFD5] shrink-0"
            />
          ) : (
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center text-white font-semibold text-xl shrink-0 select-none"
              style={{ backgroundColor: avatarColorHex }}
            >
              {avatarEmoji || initials}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-editorial text-2xl sm:text-3xl font-medium tracking-tight text-[#1C1917] truncate">
              {displayName.trim() || 'Tu perfil'}
            </h1>
            <p className="text-sm text-[#6B645C] truncate">
              {userEmail} · Ciclo desde el día{' '}
              <span className="num-tabular font-medium text-[#1C1917]">
                {cycleStartDay}
              </span>{' '}
              · {autoRules.filter((r) => r.active).length} reglas activas
            </p>
          </div>
        </div>
      </div>

      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Secciones de perfil y preferencias"
        className="flex flex-wrap items-center gap-1.5 border-b border-[#E5DFD5] pb-3"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Perfil y ciclo */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfileForm} className="space-y-6">
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-[#1C1917]">
                Identidad en Kaudal
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Personaliza cómo apareces en tu panel, reportes PDF y barra lateral.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="profile-display-name"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Nombre visible
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Tu nombre"
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                />
              </div>

              <div>
                <p className="text-xs font-medium text-[#6B645C] mb-1.5">
                  Color de avatar
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {AVATAR_COLOR_OPTIONS.map((swatch) => {
                    const selected =
                      avatarColorHex.toUpperCase() === swatch.hex.toUpperCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setAvatarColorHex(swatch.hex)}
                        title={swatch.label}
                        aria-label={`Color ${swatch.label}`}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-transform cursor-pointer ${
                          selected ? 'ring-2 ring-offset-2 ring-[#1C1917] scale-105' : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-white" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-xs font-medium text-[#6B645C]">
                  Ícono de avatar (opcional)
                </p>
                {avatarEmoji && (
                  <button
                    type="button"
                    onClick={() => setAvatarEmoji('')}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                  >
                    Usar foto de Google / iniciales
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {AVATAR_EMOJIS.map((emoji) => {
                  const active = avatarEmoji === emoji;
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setAvatarEmoji(active ? '' : emoji)}
                      className={`w-10 h-10 rounded-lg border text-lg flex items-center justify-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1B4D3E]/10 border-[#1B4D3E]'
                          : 'bg-[#FAF8F5] border-[#E5DFD5] hover:bg-[#F3EFE8]'
                      }`}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Moneda y ciclo financiero */}
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-6">
            <div>
              <h2 className="text-base font-semibold text-[#1C1917]">
                Divisas y ciclo mensual
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Ajusta las tasas de referencia y el día de pago en que inicia tu ciclo financiero.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="profile-secondary-currency"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Moneda secundaria
                </label>
                <select
                  id="profile-secondary-currency"
                  value={secondaryCurrency}
                  onChange={(e) =>
                    setSecondaryCurrency(e.target.value as SecondaryCurrency)
                  }
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                >
                  <option value="USD">Dólar estadounidense (USD)</option>
                  <option value="EUR">Euro (EUR)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="profile-usd-rate"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Tasa USD → COP
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-sm text-[#6B645C]">$</span>
                  <input
                    id="profile-usd-rate"
                    type="text"
                    inputMode="numeric"
                    value={usdRateInput}
                    onChange={(e) => setUsdRateInput(formatCOPDigits(e.target.value))}
                    className="w-full h-10 pl-7 pr-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-eur-rate"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Tasa EUR → COP
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-sm text-[#6B645C]">$</span>
                  <input
                    id="profile-eur-rate"
                    type="text"
                    inputMode="numeric"
                    value={eurRateInput}
                    onChange={(e) => setEurRateInput(formatCOPDigits(e.target.value))}
                    className="w-full h-10 pl-7 pr-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[#EFEAE1]">
              <div className="space-y-2">
                <label
                  htmlFor="profile-cycle-day"
                  className="block text-xs font-medium text-[#6B645C]"
                >
                  Día de inicio de tu mes financiero (nómina / quincena)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {[1, 15, 25].map((presetDay) => (
                    <button
                      key={presetDay}
                      type="button"
                      onClick={() => setCycleStartDay(presetDay)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer num-tabular ${
                        cycleStartDay === presetDay
                          ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                          : 'bg-[#FAF8F5] text-[#6B645C] border-[#E5DFD5] hover:text-[#1C1917]'
                      }`}
                    >
                      Día {presetDay}
                    </button>
                  ))}
                  <select
                    id="profile-cycle-day"
                    value={cycleStartDay}
                    onChange={(e) => setCycleStartDay(Number(e.target.value))}
                    className="h-8 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs num-tabular text-[#1C1917] outline-none"
                  >
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((day) => (
                      <option key={day} value={day}>
                        Día {day}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#6B645C]">
                  Inicio de la semana en calendarios
                </p>
                <div className="inline-flex rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] p-1">
                  {(
                    [
                      { id: 'monday', label: 'Lunes' },
                      { id: 'sunday', label: 'Domingo' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWeekStartsOn(opt.id)}
                      className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        weekStartsOn === opt.id
                          ? 'bg-white text-[#1C1917] shadow-2xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#EFEAE1] flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{savingProfile ? 'Guardando...' : 'Guardar cambios'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {activeTab === 'profile' && onReplayTour && (
        <section
          aria-label="Guía de inicio y tutorial interactivo"
          className="surface-card rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="text-base font-semibold text-[#1C1917]">
                Guía de inicio y tutorial
              </h2>
              <span className="text-xs text-[#6B645C]">
                {onboardingState?.tourCompleted
                  ? 'Recorrido completado'
                  : 'Recorrido pendiente'}
                {' · '}
                {onboardingState?.checklistDismissed
                  ? 'Checklist oculto'
                  : 'Checklist visible en Resumen'}
              </span>
            </div>
            <p className="text-xs text-[#6B645C] leading-relaxed">
              Repite el recorrido interactivo por Resumen, Cuentas, Movimientos y Analista IA cuando quieras refrescar el flujo de Kaudal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onboardingState?.checklistDismissed && onRestoreChecklist && (
              <button
                type="button"
                onClick={onRestoreChecklist}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Mostrar checklist en Resumen</span>
              </button>
            )}
            <button
              type="button"
              onClick={onReplayTour}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Iniciar tour guiado</span>
            </button>
          </div>
        </section>
      )}

      {/* TAB 2: Apariencia */}
      {activeTab === 'appearance' && (
        <div className="space-y-6">
          {/* Theme Mode */}
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#1C1917]">
                Modo de color
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Cambia entre papel cálido claro, grafito oscuro elegante o sigue el ajuste de tu dispositivo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'light',
                    label: 'Claro',
                    desc: 'Papel cálido editorial',
                    icon: Sun,
                  },
                  {
                    id: 'dark',
                    label: 'Oscuro',
                    desc: 'Grafito cálido de bajo brillo',
                    icon: Moon,
                  },
                  {
                    id: 'system',
                    label: 'Sistema',
                    desc: `Automático (${resolvedTheme === 'dark' ? 'oscuro' : 'claro'})`,
                    icon: Monitor,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = themeMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleThemeSelect(item.id)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1B4D3E] bg-[#1B4D3E]/8'
                        : 'border-[#E5DFD5] bg-[#FAF8F5] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <Icon
                        className={`w-4 h-4 ${
                          active ? 'text-[#1B4D3E]' : 'text-[#6B645C]'
                        }`}
                      />
                      {active && (
                        <Check className="w-4 h-4 text-[#1B4D3E]" />
                      )}
                    </div>
                    <p className="text-sm font-semibold text-[#1C1917]">
                      {item.label}
                    </p>
                    <p className="text-xs text-[#6B645C] mt-0.5">{item.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Palette */}
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#1C1917]">
                Acento visual
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Elige la paleta principal de botones, estados activos y acentos editoriales.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {ACCENT_PALETTES.map((palette) => {
                const active = accentTheme === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => void handleAccentSelect(palette.id)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1B4D3E] bg-[#1B4D3E]/8'
                        : 'border-[#E5DFD5] bg-[#FAF8F5] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-5 h-5 rounded-md border border-black/10"
                          style={{ backgroundColor: palette.primaryHex }}
                        />
                        <span
                          className="w-5 h-5 rounded-md border border-black/10"
                          style={{ backgroundColor: palette.darkPrimaryHex }}
                        />
                      </div>
                      {active && <Check className="w-4 h-4 text-[#1B4D3E]" />}
                    </div>
                    <p className="text-sm font-semibold text-[#1C1917]">
                      {palette.label}
                    </p>
                    <p className="text-xs text-[#6B645C] mt-0.5">
                      {palette.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Density */}
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#1C1917]">
                Densidad de interfaz
              </h2>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Ajusta el aire entre tarjetas y tablas según prefieras vista amplia o mayor cantidad de cifras por pantalla.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  {
                    id: 'comfortable',
                    label: 'Cómoda',
                    desc: 'Espaciado editorial amplio y sereno',
                  },
                  {
                    id: 'compact',
                    label: 'Compacta',
                    desc: 'Más filas y tarjetas visibles sin desplazarte',
                  },
                ] as const
              ).map((opt) => {
                const active = density === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void handleDensitySelect(opt.id)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                      active
                        ? 'border-[#1B4D3E] bg-[#1B4D3E]/8'
                        : 'border-[#E5DFD5] bg-[#FAF8F5] hover:bg-white'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#1C1917]">
                        {opt.label}
                      </p>
                      <p className="text-xs text-[#6B645C] mt-0.5">{opt.desc}</p>
                    </div>
                    {active && <Check className="w-4 h-4 text-[#1B4D3E] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Seguridad PIN, Legal y Eliminación de Cuenta */}
      {activeTab === 'security' && (
        <div className="space-y-6">
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
                  {pinConfig ? (
                    <ShieldCheck className="w-5 h-5" />
                  ) : (
                    <KeyRound className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#1C1917]">
                    Bloqueo rápido con PIN de 4 dígitos
                  </h2>
                  <p className="text-xs text-[#6B645C] mt-0.5 max-w-xl leading-relaxed">
                    Protege tu información en este dispositivo cuando dejas la app abierta. El PIN se almacena con cifrado SHA-256 local y siempre puedes recuperar acceso cerrando sesión con Google.
                  </p>
                </div>
              </div>

              {pinConfig && (
                <button
                  type="button"
                  onClick={onLockNow}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Bloquear ahora</span>
                </button>
              )}
            </div>

            {/* Status & Action Buttons */}
            {pinMode === 'idle' && (
              <div className="pt-4 border-t border-[#EFEAE1] space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">
                      Estado actual:{' '}
                      <span
                        className={
                          pinConfig
                            ? 'text-[#166534] font-semibold'
                            : 'text-[#6B645C]'
                        }
                      >
                        {pinConfig ? 'PIN activo en este dispositivo' : 'Sin PIN configurado'}
                      </span>
                    </p>
                    {pinConfig && (
                      <p className="text-xs text-[#6B645C] mt-0.5">
                        Bloqueo automático:{' '}
                        {
                          AUTO_LOCK_OPTIONS.find(
                            (o) => o.value === pinConfig.autoLockMinutes,
                          )?.label
                        }
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!pinConfig ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPinError(null);
                          setPinMode('setup');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Configurar PIN</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setPinError(null);
                            setPinMode('change');
                          }}
                          className="px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                        >
                          Cambiar PIN
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPinError(null);
                            setPinMode('disable');
                          }}
                          className="px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-[#FAF8F5] hover:bg-[#B91C1C]/8 border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                        >
                          Desactivar PIN
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Auto-lock timeout options */}
                {pinConfig && (
                  <div className="pt-4 border-t border-[#EFEAE1] space-y-2.5">
                    <p className="text-xs font-medium text-[#6B645C]">
                      Bloqueo por inactividad
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {AUTO_LOCK_OPTIONS.map((opt) => {
                        const active = selectedAutoLock === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleAutoLockChange(opt.value)}
                            className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1B4D3E] bg-[#1B4D3E]/8'
                                : 'border-[#E5DFD5] bg-[#FAF8F5] hover:bg-white'
                            }`}
                          >
                            <p className="text-xs font-semibold text-[#1C1917]">
                              {opt.label}
                            </p>
                            <p className="text-[11px] text-[#6B645C] mt-0.5">
                              {opt.hint}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Setup / Change / Disable PIN Form */}
            {pinMode !== 'idle' && (
              <form
                onSubmit={handlePinSubmit}
                className="pt-4 border-t border-[#EFEAE1] space-y-4 max-w-md"
              >
                <p className="text-sm font-semibold text-[#1C1917]">
                  {pinMode === 'setup'
                    ? 'Crear nuevo PIN de 4 dígitos'
                    : pinMode === 'change'
                      ? 'Cambiar tu PIN actual'
                      : 'Confirma tu PIN para desactivarlo'}
                </p>

                {(pinMode === 'change' || pinMode === 'disable') && (
                  <div>
                    <label
                      htmlFor="pin-current"
                      className="block text-xs font-medium text-[#6B645C] mb-1"
                    >
                      PIN actual
                    </label>
                    <input
                      id="pin-current"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      autoComplete="off"
                      value={currentPinInput}
                      onChange={(e) =>
                        setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="••••"
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base tracking-[0.4em] num-tabular text-[#1C1917] outline-none"
                    />
                  </div>
                )}

                {(pinMode === 'setup' || pinMode === 'change') && (
                  <>
                    <div>
                      <label
                        htmlFor="pin-new"
                        className="block text-xs font-medium text-[#6B645C] mb-1"
                      >
                        Nuevo PIN (4 dígitos)
                      </label>
                      <input
                        id="pin-new"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        autoComplete="off"
                        value={newPinInput}
                        onChange={(e) =>
                          setNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="••••"
                        className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base tracking-[0.4em] num-tabular text-[#1C1917] outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="pin-confirm"
                        className="block text-xs font-medium text-[#6B645C] mb-1"
                      >
                        Confirma el nuevo PIN
                      </label>
                      <input
                        id="pin-confirm"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        autoComplete="off"
                        value={confirmPinInput}
                        onChange={(e) =>
                          setConfirmPinInput(
                            e.target.value.replace(/\D/g, '').slice(0, 4),
                          )
                        }
                        placeholder="••••"
                        className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base tracking-[0.4em] num-tabular text-[#1C1917] outline-none"
                      />
                    </div>
                  </>
                )}

                {pinError && (
                  <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                    {pinError}
                  </p>
                )}

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={savingPin}
                    className={`px-4 py-2 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                      pinMode === 'disable'
                        ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                        : 'bg-[#1B4D3E] hover:bg-[#143D31]'
                    }`}
                  >
                    {savingPin
                      ? 'Verificando...'
                      : pinMode === 'disable'
                        ? 'Desactivar PIN'
                        : 'Guardar PIN'}
                  </button>
                  <button
                    type="button"
                    onClick={resetPinForm}
                    className="px-3.5 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Legal & Privacy Documentation Card */}
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#1C1917]">
                  Privacidad y documentos legales
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5 max-w-xl leading-relaxed">
                  Consulta cómo protegemos tu información financiera, el uso opcional de herramientas de IA y tus derechos de exportación o borrado.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[#EFEAE1] flex flex-wrap items-center gap-2.5">
              <a
                href="/privacidad"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegalDocument('privacy');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors"
              >
                <span>Política de privacidad</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#6B645C]" aria-hidden="true" />
              </a>
              <a
                href="/terminos"
                onClick={(e) => {
                  e.preventDefault();
                  onOpenLegalDocument('terms');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors"
              >
                <span>Términos y condiciones</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#6B645C]" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Permanent Account Deletion (App Store / Google Play Compliance) */}
          <div className="surface-card rounded-xl border-[#E5C9C9] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#B91C1C]/10 text-[#B91C1C] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[#1C1917]">
                    Eliminar cuenta permanentemente
                  </h2>
                  <p className="text-xs text-[#6B645C] mt-0.5 max-w-xl leading-relaxed">
                    Esta acción es irreversible. Borrará de forma permanente todas tus cuentas, movimientos, categorías, deudas y abonos, presupuestos, metas, gastos fijos, cuentas por cobrar, reglas automáticas, capturas locales y tu acceso asociado a <span className="font-medium text-[#1C1917]">{userEmail}</span>.
                  </p>
                </div>
              </div>

              {!deletePanelOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteAccountError(null);
                    setDeleteConfirmText('');
                    setDeletePanelOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] bg-[#FAF8F5] hover:bg-[#B91C1C]/10 border border-[#E5C9C9] rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar cuenta</span>
                </button>
              )}
            </div>

            {deletePanelOpen && (
              <form
                onSubmit={handleConfirmPermanentDelete}
                className="pt-4 border-t border-[#EFEAE1] space-y-4 max-w-lg"
              >
                <div className="rounded-lg bg-[#B91C1C]/6 border border-[#B91C1C]/20 p-3.5 text-xs text-[#7F1D1D] leading-relaxed">
                  Si deseas conservar un respaldo de tus finanzas, exporta tu archivo JSON o CSV antes de continuar. Por seguridad, es posible que te pidamos confirmar tu identidad nuevamente con Google antes de completar el borrado.
                </div>

                <div>
                  <label
                    htmlFor="delete-account-confirm"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Escribe <span className="font-semibold text-[#B91C1C]">ELIMINAR</span> para confirmar
                  </label>
                  <input
                    id="delete-account-confirm"
                    type="text"
                    autoComplete="off"
                    value={deleteConfirmText}
                    onChange={(e) => {
                      setDeleteConfirmText(e.target.value);
                      if (deleteAccountError) setDeleteAccountError(null);
                    }}
                    disabled={deletingAccount}
                    placeholder="ELIMINAR"
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#B91C1C] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                  />
                </div>

                {deleteAccountError && (
                  <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                    {deleteAccountError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={
                      deletingAccount ||
                      deleteConfirmText.trim().toUpperCase() !== 'ELIMINAR'
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {deletingAccount
                        ? 'Eliminando cuenta y datos...'
                        : 'Confirmar eliminación definitiva'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => {
                      setDeletePanelOpen(false);
                      setDeleteConfirmText('');
                      setDeleteAccountError(null);
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Reglas automáticas */}
      {activeTab === 'rules' && (
        <div className="space-y-6">
          {/* Starter Presets & Rule Form */}
          <div className="surface-card rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#1C1917]">
                  Reglas automáticas de categorización
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5 max-w-2xl">
                  Asigna categorías y cuentas automáticamente al importar CSV, dictar por voz, escanear facturas o escribir un movimiento manual.
                </p>
              </div>

              {starterPresetsPending.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSeedColombiaRules()}
                  disabled={seedingRules}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {seedingRules
                      ? 'Agregando...'
                      : `Agregar ${starterPresetsPending.length} reglas típicas de Colombia`}
                  </span>
                </button>
              )}
            </div>

            <form
              onSubmit={handleSubmitRule}
              className="pt-4 border-t border-[#EFEAE1] space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="rule-keyword"
                    className="block text-xs font-medium text-[#6B645C] mb-1"
                  >
                    Si la descripción...
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Tipo de coincidencia"
                      value={ruleMatchType}
                      onChange={(e) =>
                        setRuleMatchType(e.target.value as AutoRuleMatchType)
                      }
                      className="h-10 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] outline-none shrink-0"
                    >
                      <option value="contains">Contiene</option>
                      <option value="starts_with">Empieza por</option>
                    </select>
                    <input
                      id="rule-keyword"
                      type="text"
                      maxLength={SCHEMA_LIMITS.RULE_KEYWORD_MAX}
                      value={ruleKeyword}
                      onChange={(e) => setRuleKeyword(e.target.value)}
                      placeholder="Ej. Uber, D1, Rappi, Nómina"
                      className="flex-1 min-w-0 h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="rule-flow"
                    className="block text-xs font-medium text-[#6B645C] mb-1"
                  >
                    Tipo
                  </label>
                  <select
                    id="rule-flow"
                    value={ruleFlowType}
                    onChange={(e) => setRuleFlowType(e.target.value as FlowType)}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] outline-none"
                  >
                    <option value="expense">Gasto</option>
                    <option value="income">Ingreso</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rule-category"
                    className="block text-xs font-medium text-[#6B645C] mb-1"
                  >
                    Asignar categoría
                  </label>
                  <select
                    id="rule-category"
                    value={ruleCategoryId}
                    onChange={(e) => setRuleCategoryId(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] outline-none"
                  >
                    {flowCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="rule-account"
                    className="block text-xs font-medium text-[#6B645C] mb-1"
                  >
                    Cuenta (opcional)
                  </label>
                  <select
                    id="rule-account"
                    value={ruleAccountId}
                    onChange={(e) => setRuleAccountId(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] outline-none"
                  >
                    <option value="">No cambiar cuenta</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {ruleFormError && (
                <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                  {ruleFormError}
                </p>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  disabled={savingRule}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {savingRule
                      ? 'Guardando...'
                      : editingRuleId
                        ? 'Actualizar regla'
                        : 'Agregar regla'}
                  </span>
                </button>
                {editingRuleId && (
                  <button
                    type="button"
                    onClick={resetRuleForm}
                    className="px-3 py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                  >
                    Cancelar edición
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Live Tester + Rules List */}
          <div className="surface-card rounded-xl overflow-hidden">
            {/* Live Tester */}
            <div className="p-4 sm:p-5 bg-[#FAF8F5] border-b border-[#E5DFD5] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="rule-live-tester"
                  className="text-xs font-semibold text-[#1C1917]"
                >
                  Probar tus reglas en vivo
                </label>
                <div className="inline-flex rounded-md border border-[#E5DFD5] bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setRuleTestFlow('expense')}
                    className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                      ruleTestFlow === 'expense'
                        ? 'bg-[#1B4D3E] text-white'
                        : 'text-[#6B645C]'
                    }`}
                  >
                    Gasto
                  </button>
                  <button
                    type="button"
                    onClick={() => setRuleTestFlow('income')}
                    className={`px-2 py-0.5 rounded font-medium cursor-pointer ${
                      ruleTestFlow === 'income'
                        ? 'bg-[#1B4D3E] text-white'
                        : 'text-[#6B645C]'
                    }`}
                  >
                    Ingreso
                  </button>
                </div>
              </div>

              <input
                id="rule-live-tester"
                type="text"
                value={ruleTestText}
                onChange={(e) => setRuleTestText(e.target.value)}
                placeholder="Escribe una descripción: ej. Compra Tiendas D1 Chapinero"
                className="w-full h-9 px-3 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm text-[#1C1917] outline-none"
              />

              {ruleTestText.trim() && (
                <p className="text-xs text-[#6B645C]">
                  {liveRuleMatch ? (
                    <>
                      Coincide con{' '}
                      <span className="font-semibold text-[#1B4D3E]">
                        “{liveRuleMatch.rule.keyword}”
                      </span>{' '}
                      → Categoría:{' '}
                      <span className="font-semibold text-[#1C1917]">
                        {liveRuleMatch.categoryName}
                      </span>
                      {liveRuleMatch.accountName
                        ? ` · Cuenta: ${liveRuleMatch.accountName}`
                        : ''}
                    </>
                  ) : (
                    'Ninguna regla activa coincide con este texto.'
                  )}
                </p>
              )}
            </div>

            {/* Rules List */}
            {autoRules.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#1C1917]">
                  Aún no tienes reglas automáticas
                </p>
                <p className="text-xs text-[#6B645C]">
                  Crea tu primera regla arriba o agrega las reglas típicas de Colombia con un toque.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EFEAE1]">
                {autoRules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-opacity ${
                      rule.active ? '' : 'opacity-55'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">
                        {rule.matchType === 'starts_with' ? 'Empieza por' : 'Contiene'}{' '}
                        <span className="font-semibold text-[#1B4D3E]">
                          “{rule.keyword}”
                        </span>
                      </p>
                      <p className="text-xs text-[#6B645C] mt-0.5">
                        {rule.flowType === 'income' ? 'Ingreso' : 'Gasto'} →{' '}
                        <span className="font-medium text-[#1C1917]">
                          {rule.categoryName}
                        </span>
                        {rule.accountName ? ` · ${rule.accountName}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.active}
                        aria-label={
                          rule.active ? 'Desactivar regla' : 'Activar regla'
                        }
                        onClick={() => void onToggleRuleActive(rule.id, !rule.active)}
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                          rule.active ? 'bg-[#1B4D3E]' : 'bg-[#D6CEC2]'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                            rule.active ? 'translate-x-4.5' : 'translate-x-1'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleEditRule(rule)}
                        aria-label={`Editar regla ${rule.keyword}`}
                        className="p-1.5 rounded-md text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void onDeleteRule(rule.id)}
                        aria-label={`Eliminar regla ${rule.keyword}`}
                        className="p-1.5 rounded-md text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
