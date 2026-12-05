import { Briefcase, User, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  RECURRING_FREQUENCIES,
  RECURRING_SECTIONS,
  SCHEMA_LIMITS,
  toMonthlyRecurringAmount,
  type Category,
  type FinancialAccount,
  type RecurringExpense,
  type RecurringExpenseInput,
  type RecurringFrequency,
  type RecurringSection,
} from '../types/finance';
import { formatCOP, formatCOPDigits, parseCOPInput } from '../utils/format';

interface RecurringExpenseDrawerProps {
  open: boolean;
  editingItem: RecurringExpense | null;
  defaultSection?: RecurringSection;
  categories: Category[];
  accounts: FinancialAccount[];
  onClose: () => void;
  onSave: (
    input: RecurringExpenseInput,
    editingId: string | null,
  ) => Promise<void>;
  onNavigateCategories: () => void;
}

interface QuickTemplate {
  name: string;
  provider: string;
  frequency: RecurringFrequency;
  billingDay: number;
  autoDebit: boolean;
  variableAmount: boolean;
}

const PERSONAL_TEMPLATES: QuickTemplate[] = [
  {
    name: 'Arriendo',
    provider: '',
    frequency: 'monthly',
    billingDay: 5,
    autoDebit: false,
    variableAmount: false,
  },
  {
    name: 'Energía / Luz',
    provider: '',
    frequency: 'monthly',
    billingDay: 15,
    autoDebit: false,
    variableAmount: true,
  },
  {
    name: 'Agua / Acueducto',
    provider: '',
    frequency: 'monthly',
    billingDay: 18,
    autoDebit: false,
    variableAmount: true,
  },
  {
    name: 'Gas natural',
    provider: '',
    frequency: 'monthly',
    billingDay: 20,
    autoDebit: false,
    variableAmount: true,
  },
  {
    name: 'Internet hogar',
    provider: 'Claro',
    frequency: 'monthly',
    billingDay: 10,
    autoDebit: true,
    variableAmount: false,
  },
  {
    name: 'Streaming',
    provider: 'Netflix / Spotify',
    frequency: 'monthly',
    billingDay: 12,
    autoDebit: true,
    variableAmount: false,
  },
];

const WORK_TEMPLATES: QuickTemplate[] = [
  {
    name: 'Software / SaaS',
    provider: 'Adobe / OpenAI / Google',
    frequency: 'monthly',
    billingDay: 1,
    autoDebit: true,
    variableAmount: false,
  },
  {
    name: 'Seguridad social / Planilla',
    provider: 'MIPLANILLA / SOI',
    frequency: 'monthly',
    billingDay: 10,
    autoDebit: false,
    variableAmount: false,
  },
  {
    name: 'Internet oficina',
    provider: '',
    frequency: 'monthly',
    billingDay: 12,
    autoDebit: true,
    variableAmount: false,
  },
  {
    name: 'Contador / Asesoría',
    provider: '',
    frequency: 'monthly',
    billingDay: 5,
    autoDebit: false,
    variableAmount: false,
  },
  {
    name: 'Hosting / Dominios',
    provider: 'Cloud / Web',
    frequency: 'monthly',
    billingDay: 15,
    autoDebit: true,
    variableAmount: true,
  },
  {
    name: 'Oficina / Coworking',
    provider: '',
    frequency: 'monthly',
    billingDay: 5,
    autoDebit: false,
    variableAmount: false,
  },
];

export function RecurringExpenseDrawer({
  open,
  editingItem,
  defaultSection,
  categories,
  accounts,
  onClose,
  onSave,
  onNavigateCategories,
}: RecurringExpenseDrawerProps) {
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const [section, setSection] = useState<RecurringSection>('personal');
  const [name, setName] = useState('');
  const [provider, setProvider] = useState('');
  const [amountDisplay, setAmountDisplay] = useState('');
  const [variableAmount, setVariableAmount] = useState(false);
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [billingDay, setBillingDay] = useState(5);
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [autoDebit, setAutoDebit] = useState(false);
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const workExpenseCategory = useMemo(
    () =>
      expenseCategories.find(
        (c) => c.name.trim().toLowerCase() === 'trabajo',
      ) ?? null,
    [expenseCategories],
  );

  const defaultPersonalCategoryId = useMemo(() => {
    const firstNonWork = expenseCategories.find(
      (c) => c.name.trim().toLowerCase() !== 'trabajo',
    );
    return firstNonWork?.id ?? expenseCategories[0]?.id ?? '';
  }, [expenseCategories]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (editingItem) {
      setSection(editingItem.section === 'work' ? 'work' : 'personal');
      setName(editingItem.name);
      setProvider(editingItem.provider);
      setAmountDisplay(
        editingItem.amount > 0
          ? formatCOPDigits(String(editingItem.amount))
          : '',
      );
      setVariableAmount(Boolean(editingItem.variableAmount));
      setFrequency(editingItem.frequency);
      setBillingDay(editingItem.billingDay);
      setCategoryId(editingItem.categoryId);
      setAccountId(editingItem.accountId);
      setAutoDebit(editingItem.autoDebit);
      setActive(editingItem.active);
      setNotes(editingItem.notes);
    } else {
      const initialSection: RecurringSection =
        defaultSection === 'work' ? 'work' : 'personal';
      setSection(initialSection);
      setName('');
      setProvider('');
      setAmountDisplay('');
      setVariableAmount(false);
      setFrequency('monthly');
      setBillingDay(5);
      setCategoryId(
        initialSection === 'work' && workExpenseCategory
          ? workExpenseCategory.id
          : defaultPersonalCategoryId,
      );
      setAccountId('');
      setAutoDebit(false);
      setActive(true);
      setNotes('');
    }
  }, [
    open,
    editingItem,
    defaultSection,
    workExpenseCategory,
    defaultPersonalCategoryId,
  ]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const parsedAmount = parseCOPInput(amountDisplay);
  const monthlyPreview =
    parsedAmount > 0 ? toMonthlyRecurringAmount(parsedAmount, frequency) : 0;
  const quickTemplates =
    section === 'work' ? WORK_TEMPLATES : PERSONAL_TEMPLATES;

  const handleApplyTemplate = (tpl: QuickTemplate) => {
    setName(tpl.name);
    setProvider(tpl.provider);
    setFrequency(tpl.frequency);
    setBillingDay(tpl.billingDay);
    setAutoDebit(tpl.autoDebit);
    setVariableAmount(tpl.variableAmount);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedProvider = provider.trim();

    if (!trimmedName) {
      setError('Escribe un nombre para identificar este gasto recurrente.');
      return;
    }
    const minAmount = variableAmount ? 0 : SCHEMA_LIMITS.AMOUNT_MIN;
    if (
      parsedAmount < minAmount ||
      parsedAmount > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      setError(
        variableAmount
          ? 'Ingresa un monto estimado válido en pesos colombianos (o déjalo en blanco).'
          : 'Ingresa un monto mayor a $ 0 en pesos colombianos.',
      );
      return;
    }

    const chosenCategory = expenseCategories.find((c) => c.id === categoryId);
    if (!chosenCategory) {
      setError('Selecciona una categoría de gasto.');
      return;
    }

    const chosenAccount = accounts.find((a) => a.id === accountId);

    setSaving(true);
    try {
      await onSave(
        {
          name: trimmedName,
          provider: trimmedProvider,
          amount: parsedAmount,
          variableAmount,
          section,
          frequency,
          billingDay: Math.min(31, Math.max(1, Math.round(billingDay))),
          categoryId: chosenCategory.id,
          categoryName: chosenCategory.name,
          accountId: chosenAccount ? chosenAccount.id : '',
          accountName: chosenAccount ? chosenAccount.name : '',
          autoDebit,
          active,
          notes: notes.trim(),
        },
        editingItem ? editingItem.id : null,
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el gasto recurrente.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar este gasto en la nube. Verifica los datos e intenta de nuevo.'
          : msg,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="recurring-drawer-title"
      className="fixed inset-0 z-40 flex justify-end bg-[#1C1917]/30"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-white h-full border-l border-[#E5DFD5] flex flex-col">
        <div className="px-6 py-5 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#6B645C]">
              {editingItem
                ? 'Editar compromiso recurrente'
                : section === 'work'
                  ? 'Nuevo gasto recurrente · Trabajo'
                  : 'Nuevo gasto recurrente · Personal'}
            </p>
            <h2
              id="recurring-drawer-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              {editingItem
                ? 'Actualizar gasto recurrente'
                : section === 'work'
                  ? 'Registrar gasto de trabajo'
                  : 'Registrar gasto recurrente'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar panel"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5"
        >
          {/* Section selector: Personal vs Trabajo */}
          <div>
            <p className="block text-xs font-medium text-[#6B645C] mb-1.5">
              Sección
            </p>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F3EFE8] rounded-lg">
              {RECURRING_SECTIONS.map((opt) => {
                const isSelected = section === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setSection(opt.value);
                      if (!editingItem) {
                        if (opt.value === 'work' && workExpenseCategory) {
                          setCategoryId(workExpenseCategory.id);
                        } else if (
                          opt.value === 'personal' &&
                          workExpenseCategory &&
                          categoryId === workExpenseCategory.id
                        ) {
                          setCategoryId(defaultPersonalCategoryId);
                        }
                      }
                    }}
                    className={`py-2 px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white text-[#1C1917] shadow-xs'
                        : 'text-[#6B645C] hover:text-[#1C1917]'
                    }`}
                  >
                    {opt.value === 'work' ? (
                      <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <User className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#8C847A] mt-1.5">
              {section === 'work'
                ? 'Herramientas, software, seguridad social, oficina u operación laboral.'
                : 'Hogar, servicios públicos, transporte y suscripciones personales.'}
            </p>
          </div>

          {/* Quick presets on create */}
          {!editingItem && (
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[#8C847A] mb-2">
                {section === 'work'
                  ? 'Plantillas rápidas de trabajo'
                  : 'Plantillas rápidas'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {quickTemplates.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    onClick={() => handleApplyTemplate(tpl)}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#4A443D] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-md transition-colors cursor-pointer"
                  >
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Name */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="recurring-name"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Nombre del gasto
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {name.length}/{SCHEMA_LIMITS.RECURRING_NAME_MAX}
              </span>
            </div>
            <input
              id="recurring-name"
              type="text"
              maxLength={SCHEMA_LIMITS.RECURRING_NAME_MAX}
              placeholder={
                section === 'work'
                  ? 'Ej. Software SaaS, Seguridad social, Oficina, Hosting'
                  : 'Ej. Arriendo, Internet fibra, Spotify, Administración'
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
              required
            />
          </div>

          {/* Provider */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="recurring-provider"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Proveedor o entidad (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {provider.length}/{SCHEMA_LIMITS.RECURRING_PROVIDER_MAX}
              </span>
            </div>
            <input
              id="recurring-provider"
              type="text"
              maxLength={SCHEMA_LIMITS.RECURRING_PROVIDER_MAX}
              placeholder={
                section === 'work'
                  ? 'Ej. Adobe, Google Workspace, Figma, SOI, AWS'
                  : 'Ej. Claro, EPM, Enel, Smart Fit, Netflix'
              }
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
            />
          </div>

          {/* Fixed vs Variable Price Type */}
          <div>
            <p className="block text-xs font-medium text-[#6B645C] mb-1.5">
              Tipo de cobro
            </p>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F3EFE8] rounded-lg">
              <button
                type="button"
                onClick={() => setVariableAmount(false)}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  !variableAmount
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Precio fijo
              </button>
              <button
                type="button"
                onClick={() => setVariableAmount(true)}
                className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  variableAmount
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Monto variable
              </button>
            </div>
            {variableAmount && (
              <p className="text-[11px] text-[#6B645C] mt-1.5 leading-relaxed">
                Ideal para servicios públicos (luz, agua, gas). Puedes dejar un valor estimado o vacío y escribir el monto exacto cuando registres el pago cada mes.
              </p>
            )}
          </div>

          {/* Amount COP */}
          <div>
            <label
              htmlFor="recurring-amount"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              {variableAmount
                ? 'Monto estimado de referencia (opcional, COP)'
                : 'Monto por ciclo (COP)'}
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                $
              </span>
              <input
                id="recurring-amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder={variableAmount ? 'Opcional · Ej. promedio' : '0'}
                value={amountDisplay}
                onChange={(e) =>
                  setAmountDisplay(formatCOPDigits(e.target.value))
                }
                className="w-full h-12 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                required={!variableAmount}
              />
              <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                COP
              </span>
            </div>
            {parsedAmount > 0 && frequency !== 'monthly' && (
              <p className="text-xs text-[#6B645C] mt-1.5 num-tabular">
                Equivalente mensual aproximado:{' '}
                <span className="font-medium text-[#1C1917]">
                  {formatCOP(monthlyPreview)} / mes
                </span>
              </p>
            )}
          </div>

          {/* Frequency & Billing Day */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="recurring-frequency"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Frecuencia
              </label>
              <select
                id="recurring-frequency"
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as RecurringFrequency)
                }
                className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
              >
                {RECURRING_FREQUENCIES.map((freq) => (
                  <option key={freq.value} value={freq.value}>
                    {freq.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="recurring-day"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Día de cobro / vencimiento
              </label>
              <select
                id="recurring-day"
                value={billingDay}
                onChange={(e) => setBillingDay(Number(e.target.value))}
                className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
              >
                {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>
                    Día {String(day).padStart(2, '0')} de cada mes
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Category */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="recurring-category"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Categoría de gasto
              </label>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateCategories();
                }}
                className="text-xs text-[#1B4D3E] hover:underline cursor-pointer"
              >
                Gestionar categorías
              </button>
            </div>
            {expenseCategories.length === 0 ? (
              <p className="text-xs text-[#B91C1C]">
                Crea primero una categoría de gasto en la sección Categorías.
              </p>
            ) : (
              <select
                id="recurring-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                required
              >
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Linked Account */}
          <div>
            <label
              htmlFor="recurring-account"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Cuenta o tarjeta de pago (opcional)
            </label>
            <select
              id="recurring-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
            >
              <option value="">Sin cuenta predeterminada</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · {acc.institution}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#8C847A] mt-1">
              Al registrar un pago mensual se descontará automáticamente de esta cuenta o tarjeta.
            </p>
          </div>

          {/* Payment Mode & Status Toggles */}
          <div className="space-y-3 pt-1">
            <label className="flex items-start gap-3 p-3.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer">
              <input
                type="checkbox"
                checked={autoDebit}
                onChange={(e) => setAutoDebit(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1B4D3E] cursor-pointer"
              />
              <div>
                <p className="text-xs font-medium text-[#1C1917]">
                  Débito automático / suscripción
                </p>
                <p className="text-[11px] text-[#6B645C] mt-0.5">
                  Marca esta opción si se cobra automáticamente a tu cuenta o tarjeta.
                </p>
              </div>
            </label>

            {editingItem && (
              <label className="flex items-start gap-3 p-3.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1B4D3E] cursor-pointer"
                />
                <div>
                  <p className="text-xs font-medium text-[#1C1917]">
                    Gasto activo
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5">
                    Desactívalo si pausaste temporalmente esta suscripción o servicio.
                  </p>
                </div>
              </label>
            )}
          </div>

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="recurring-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Notas o referencia de pago (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.NOTES_MAX}
              </span>
            </div>
            <textarea
              id="recurring-notes"
              rows={2}
              maxLength={SCHEMA_LIMITS.NOTES_MAX}
              placeholder="Ej. Referencia PSE, número de contrato o recordatorio..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors resize-none"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="mt-auto pt-4 border-t border-[#E5DFD5] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || expenseCategories.length === 0}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving
                ? 'Guardando...'
                : editingItem
                  ? 'Guardar cambios'
                  : 'Guardar gasto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
