import { X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CATEGORY_COLOR_MAP,
  SCHEMA_LIMITS,
  type Category,
  type CategoryBudget,
  type CategoryBudgetInput,
  type Transaction,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  formatMonthLabel,
  parseCOPInput,
  shiftMonthKey,
} from '../utils/format';

interface BudgetDrawerProps {
  open: boolean;
  editingBudget: CategoryBudget | null;
  defaultCategoryId?: string;
  selectedMonthKey: string;
  expenseCategories: Category[];
  existingBudgets: CategoryBudget[];
  transactions: Transaction[];
  onClose: () => void;
  onSave: (input: CategoryBudgetInput, isExisting: boolean) => Promise<void>;
  onNavigateCategories: () => void;
}

const THRESHOLD_PRESETS = [70, 75, 80, 85, 90] as const;

export function BudgetDrawer({
  open,
  editingBudget,
  defaultCategoryId,
  selectedMonthKey,
  expenseCategories,
  existingBudgets,
  transactions,
  onClose,
  onSave,
  onNavigateCategories,
}: BudgetDrawerProps) {
  const [categoryId, setCategoryId] = useState('');
  const [limitDisplay, setLimitDisplay] = useState('');
  const [alertThresholdPct, setAlertThresholdPct] = useState(80);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const budgetedCategoryIds = useMemo(
    () => new Set(existingBudgets.map((b) => b.categoryId)),
    [existingBudgets],
  );

  const availableCategories = useMemo(() => {
    if (editingBudget) {
      return expenseCategories.filter((c) => c.id === editingBudget.categoryId);
    }
    return expenseCategories.filter((c) => !budgetedCategoryIds.has(c.id));
  }, [expenseCategories, budgetedCategoryIds, editingBudget]);

  // Compute reference spending for the currently selected category (this month & 3-month average)
  const categoryStats = useMemo(() => {
    if (!categoryId) return { currentMonthSpent: 0, threeMonthAvg: 0 };
    const prev1 = shiftMonthKey(selectedMonthKey, -1);
    const prev2 = shiftMonthKey(selectedMonthKey, -2);
    const prev3 = shiftMonthKey(selectedMonthKey, -3);
    const prevMonthSet = new Set([prev1, prev2, prev3]);

    let currentMonthSpent = 0;
    let prevThreeSum = 0;
    const prevActiveMonths = new Set<string>();

    for (const tx of transactions) {
      if (tx.type !== 'expense' || tx.categoryId !== categoryId) continue;
      if (tx.monthKey === selectedMonthKey) {
        currentMonthSpent += tx.amount;
      } else if (prevMonthSet.has(tx.monthKey)) {
        prevThreeSum += tx.amount;
        prevActiveMonths.add(tx.monthKey);
      }
    }

    const threeMonthAvg =
      prevActiveMonths.size > 0
        ? Math.round(prevThreeSum / prevActiveMonths.size)
        : 0;

    return { currentMonthSpent, threeMonthAvg };
  }, [categoryId, selectedMonthKey, transactions]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (editingBudget) {
      setCategoryId(editingBudget.categoryId);
      setLimitDisplay(formatCOPDigits(String(editingBudget.monthlyLimit)));
      setAlertThresholdPct(editingBudget.alertThresholdPct);
      setNotes(editingBudget.notes);
      return;
    }

    const preferredId =
      defaultCategoryId &&
      availableCategories.some((c) => c.id === defaultCategoryId)
        ? defaultCategoryId
        : (availableCategories[0]?.id ?? '');

    setCategoryId(preferredId);
    setAlertThresholdPct(80);
    setNotes('');

    // Suggest rounded monthly limit if category already has spending in selected month
    if (preferredId) {
      const monthSpend = transactions.reduce((sum, tx) => {
        if (
          tx.type === 'expense' &&
          tx.categoryId === preferredId &&
          tx.monthKey === selectedMonthKey
        ) {
          return sum + tx.amount;
        }
        return sum;
      }, 0);
      if (monthSpend > 0) {
        const roundedSuggestion = Math.ceil((monthSpend * 1.1) / 10_000) * 10_000;
        setLimitDisplay(formatCOPDigits(String(roundedSuggestion)));
      } else {
        setLimitDisplay('');
      }
    } else {
      setLimitDisplay('');
    }
  }, [
    open,
    editingBudget,
    defaultCategoryId,
    availableCategories,
    selectedMonthKey,
    transactions,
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

  const selectedCategory =
    expenseCategories.find((c) => c.id === categoryId) ?? null;
  const parsedLimit = parseCOPInput(limitDisplay);
  const warningAmountPreview =
    parsedLimit > 0 ? Math.round((parsedLimit * alertThresholdPct) / 100) : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!categoryId) {
      setError('Selecciona una categoría de gasto para asignar un presupuesto.');
      return;
    }

    const categoryName =
      selectedCategory?.name ?? editingBudget?.categoryName ?? '';
    if (!categoryName) {
      setError('La categoría seleccionada ya no está disponible.');
      return;
    }

    if (
      parsedLimit < SCHEMA_LIMITS.AMOUNT_MIN ||
      parsedLimit > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      setError('Ingresa un tope mensual mayor a $ 0 en pesos colombianos.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          categoryId,
          categoryName,
          monthlyLimit: parsedLimit,
          alertThresholdPct,
          notes: notes.trim(),
        },
        Boolean(editingBudget),
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el presupuesto.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar el presupuesto en la nube. Verifica los datos e intenta nuevamente.'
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
      aria-labelledby="budget-drawer-title"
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
              {editingBudget ? 'Ajustar tope mensual' : 'Nuevo tope mensual'}
            </p>
            <h2
              id="budget-drawer-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              {editingBudget ? 'Editar presupuesto' : 'Crear presupuesto'}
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
          {/* Category Selection */}
          <div>
            <label
              htmlFor="budget-category"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Categoría de gasto
            </label>

            {editingBudget ? (
              <div className="h-11 px-3.5 bg-[#F3EFE8]/70 border border-[#E5DFD5] rounded-lg flex items-center gap-2.5">
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{
                    backgroundColor: selectedCategory
                      ? (CATEGORY_COLOR_MAP[selectedCategory.colorToken]
                          ?.swatchHex ?? '#7A7167')
                      : '#7A7167',
                  }}
                  aria-hidden="true"
                />
                <span className="text-sm font-medium text-[#1C1917] truncate">
                  {selectedCategory?.name ?? editingBudget.categoryName}
                </span>
              </div>
            ) : availableCategories.length === 0 ? (
              <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-2">
                <p className="text-xs text-[#6B645C] leading-relaxed">
                  Todas tus categorías de gasto ya tienen un presupuesto mensual asignado.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateCategories();
                  }}
                  className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                >
                  Crear otra categoría de gasto
                </button>
              </div>
            ) : (
              <select
                id="budget-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                required
              >
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            )}

            {/* Spending Reference Hint */}
            {categoryId &&
              (categoryStats.currentMonthSpent > 0 ||
                categoryStats.threeMonthAvg > 0) && (
                <div className="mt-2 px-3 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#EFEAE1] text-xs text-[#6B645C] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>Gasto en {formatMonthLabel(selectedMonthKey)}</span>
                    <span className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(categoryStats.currentMonthSpent)}
                    </span>
                  </div>
                  {categoryStats.threeMonthAvg > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span>Promedio meses previos</span>
                      <button
                        type="button"
                        onClick={() =>
                          setLimitDisplay(
                            formatCOPDigits(String(categoryStats.threeMonthAvg)),
                          )
                        }
                        className="num-tabular font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                      >
                        {formatCOP(categoryStats.threeMonthAvg)} (usar)
                      </button>
                    </div>
                  )}
                </div>
              )}
          </div>

          {/* Monthly Limit COP */}
          <div>
            <label
              htmlFor="budget-limit"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Tope mensual (COP)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                $
              </span>
              <input
                id="budget-limit"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={limitDisplay}
                onChange={(e) => setLimitDisplay(formatCOPDigits(e.target.value))}
                className="w-full h-12 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                required
              />
              <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                COP
              </span>
            </div>
          </div>

          {/* Alert Threshold Selector */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-[#6B645C]">
                Umbral de alerta preventiva
              </label>
              <span className="text-xs font-medium num-tabular text-[#1C1917]">
                Al {alertThresholdPct}%
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5 p-1 bg-[#F3EFE8] rounded-lg">
              {THRESHOLD_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setAlertThresholdPct(pct)}
                  className={`py-2 text-xs font-medium num-tabular rounded-md transition-colors cursor-pointer ${
                    alertThresholdPct === pct
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            <p className="text-xs text-[#8C847A] mt-1.5 leading-relaxed">
              {warningAmountPreview > 0 ? (
                <>
                  Te avisaremos cuando superes{' '}
                  <span className="num-tabular font-medium text-[#6B645C]">
                    {formatCOP(warningAmountPreview)}
                  </span>{' '}
                  en el mes.
                </>
              ) : (
                'Define a qué porcentaje de consumo quieres ver el aviso de alerta.'
              )}
            </p>
          </div>

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="budget-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Notas (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.BUDGET_NOTES_MAX}
              </span>
            </div>
            <textarea
              id="budget-notes"
              rows={3}
              maxLength={SCHEMA_LIMITS.BUDGET_NOTES_MAX}
              placeholder="Ej. Incluye mercado semanal y frutas, excluye cenas especiales..."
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
              disabled={saving || (!editingBudget && availableCategories.length === 0)}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving
                ? 'Guardando...'
                : editingBudget
                  ? 'Guardar cambios'
                  : 'Guardar presupuesto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
