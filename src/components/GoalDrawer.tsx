import { X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import {
  GOAL_COLOR_SWATCHES,
  SCHEMA_LIMITS,
  type FinancialAccount,
  type SavingsGoal,
  type SavingsGoalInput,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  isLiabilityKind,
  parseCOPInput,
  resolveAccountLiveValuation,
} from '../utils/format';

interface GoalDrawerProps {
  open: boolean;
  editingGoal: SavingsGoal | null;
  accounts: FinancialAccount[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  onClose: () => void;
  onSave: (input: SavingsGoalInput, editingId: string | null) => Promise<void>;
  onNavigateAccounts: () => void;
}

type TrackingMode = 'manual' | 'linked';

function computeMonthsUntilDate(targetDate: string): number | null {
  if (!SCHEMA_LIMITS.DATE_REGEX.test(targetDate)) return null;
  const [y, m, d] = targetDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.ceil(
    (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays <= 0) return 0;
  return Math.max(1, Math.ceil(diffDays / 30.4375));
}

export function GoalDrawer({
  open,
  editingGoal,
  accounts,
  usdToCopRate,
  binancePrices,
  onClose,
  onSave,
  onNavigateAccounts,
}: GoalDrawerProps) {
  const [name, setName] = useState('');
  const [targetDisplay, setTargetDisplay] = useState('');
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('manual');
  const [currentDisplay, setCurrentDisplay] = useState('');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [monthlyDisplay, setMonthlyDisplay] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [colorHex, setColorHex] = useState<string>(GOAL_COLOR_SWATCHES[0].hex);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const assetAccounts = useMemo(
    () =>
      accounts
        .filter((a) => !isLiabilityKind(a.kind))
        .map((acc) => ({
          account: acc,
          valueCOP: resolveAccountLiveValuation(acc, usdToCopRate, binancePrices)
            .valueCOP,
        })),
    [accounts, usdToCopRate, binancePrices],
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (editingGoal) {
      setName(editingGoal.name);
      setTargetDisplay(formatCOPDigits(String(editingGoal.targetAmount)));
      const hasLinked =
        Boolean(editingGoal.linkedAccountId) &&
        assetAccounts.some((a) => a.account.id === editingGoal.linkedAccountId);
      setTrackingMode(hasLinked ? 'linked' : 'manual');
      setLinkedAccountId(
        hasLinked
          ? editingGoal.linkedAccountId
          : (assetAccounts[0]?.account.id ?? ''),
      );
      setCurrentDisplay(
        editingGoal.currentAmount > 0
          ? formatCOPDigits(String(editingGoal.currentAmount))
          : '',
      );
      setMonthlyDisplay(
        editingGoal.monthlyContribution > 0
          ? formatCOPDigits(String(editingGoal.monthlyContribution))
          : '',
      );
      setTargetDate(editingGoal.targetDate);
      setColorHex(editingGoal.colorHex || GOAL_COLOR_SWATCHES[0].hex);
      setNotes(editingGoal.notes);
      return;
    }

    setName('');
    setTargetDisplay('');
    setTrackingMode('manual');
    setCurrentDisplay('');
    setLinkedAccountId(assetAccounts[0]?.account.id ?? '');
    setMonthlyDisplay('');
    setTargetDate('');
    setColorHex(GOAL_COLOR_SWATCHES[0].hex);
    setNotes('');
  }, [open, editingGoal, assetAccounts]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const parsedTarget = parseCOPInput(targetDisplay);
  const parsedCurrentManual = parseCOPInput(currentDisplay);
  const parsedMonthly = parseCOPInput(monthlyDisplay);

  const selectedLinkedEntry =
    trackingMode === 'linked'
      ? assetAccounts.find((a) => a.account.id === linkedAccountId) ?? null
      : null;

  const effectiveSaved =
    trackingMode === 'linked'
      ? (selectedLinkedEntry?.valueCOP ?? 0)
      : parsedCurrentManual;

  const remaining = Math.max(0, parsedTarget - effectiveSaved);
  const monthsAtPlannedPace =
    remaining > 0 && parsedMonthly > 0
      ? Math.ceil(remaining / parsedMonthly)
      : null;

  const monthsUntilTarget = targetDate
    ? computeMonthsUntilDate(targetDate)
    : null;
  const requiredMonthlyForDate =
    remaining > 0 && monthsUntilTarget !== null && monthsUntilTarget > 0
      ? Math.ceil(remaining / monthsUntilTarget)
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < SCHEMA_LIMITS.GOAL_NAME_MIN) {
      setError('Escribe un nombre para identificar tu meta de ahorro.');
      return;
    }

    if (
      parsedTarget < SCHEMA_LIMITS.AMOUNT_MIN ||
      parsedTarget > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      setError('Ingresa un objetivo total mayor a $ 0 en COP.');
      return;
    }

    if (trackingMode === 'linked' && !selectedLinkedEntry) {
      setError(
        'Selecciona una cuenta o cajita de ahorro, o cambia a seguimiento manual.',
      );
      return;
    }

    if (targetDate && !SCHEMA_LIMITS.DATE_REGEX.test(targetDate)) {
      setError('Selecciona una fecha objetivo válida.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: trimmedName,
          targetAmount: parsedTarget,
          currentAmount: trackingMode === 'linked' ? 0 : parsedCurrentManual,
          linkedAccountId:
            trackingMode === 'linked'
              ? (selectedLinkedEntry?.account.id ?? '')
              : '',
          linkedAccountName:
            trackingMode === 'linked'
              ? (selectedLinkedEntry?.account.name ?? '')
              : '',
          monthlyContribution: parsedMonthly,
          targetDate: targetDate.trim(),
          colorHex,
          notes: notes.trim(),
        },
        editingGoal ? editingGoal.id : null,
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la meta de ahorro.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar la meta en la nube. Verifica los datos e intenta nuevamente.'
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
      aria-labelledby="goal-drawer-title"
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
              {editingGoal ? 'Ajustar meta de ahorro' : 'Nuevo objetivo en COP'}
            </p>
            <h2
              id="goal-drawer-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              {editingGoal ? 'Editar meta' : 'Nueva meta de ahorro'}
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
          {/* Goal Name */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="goal-name"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Nombre de la meta
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {name.length}/{SCHEMA_LIMITS.GOAL_NAME_MAX}
              </span>
            </div>
            <input
              id="goal-name"
              type="text"
              maxLength={SCHEMA_LIMITS.GOAL_NAME_MAX}
              placeholder="Ej. Fondo de emergencia, Viaje, Cuota inicial"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
              required
            />
          </div>

          {/* Target Amount COP */}
          <div>
            <label
              htmlFor="goal-target"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Objetivo total (COP)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                $
              </span>
              <input
                id="goal-target"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={targetDisplay}
                onChange={(e) =>
                  setTargetDisplay(formatCOPDigits(e.target.value))
                }
                className="w-full h-12 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                required
              />
              <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                COP
              </span>
            </div>
          </div>

          {/* Tracking Mode Toggle */}
          <div>
            <p className="text-xs font-medium text-[#6B645C] mb-1.5">
              Cómo seguir el avance
            </p>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EFE8] rounded-lg">
              <button
                type="button"
                onClick={() => setTrackingMode('manual')}
                className={`py-2 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  trackingMode === 'manual'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Seguimiento manual
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackingMode('linked');
                  if (!linkedAccountId && assetAccounts[0]) {
                    setLinkedAccountId(assetAccounts[0].account.id);
                  }
                }}
                className={`py-2 px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  trackingMode === 'linked'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Vincular a cuenta / cajita
              </button>
            </div>
          </div>

          {/* Conditional Current Amount or Linked Account */}
          {trackingMode === 'manual' ? (
            <div>
              <label
                htmlFor="goal-current"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Monto ahorrado hasta hoy (COP)
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                  $
                </span>
                <input
                  id="goal-current"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={currentDisplay}
                  onChange={(e) =>
                    setCurrentDisplay(formatCOPDigits(e.target.value))
                  }
                  className="w-full h-11 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                />
                <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                  COP
                </span>
              </div>
              <p className="text-xs text-[#8C847A] mt-1.5">
                Podrás sumar o retirar aportes cuando quieras desde la lista de metas.
              </p>
            </div>
          ) : (
            <div>
              <label
                htmlFor="goal-linked-account"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Cuenta o cajita vinculada
              </label>
              {assetAccounts.length === 0 ? (
                <div className="p-3.5 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-2">
                  <p className="text-xs text-[#6B645C] leading-relaxed">
                    Aún no tienes cuentas de ahorro, cajitas ni billeteras registradas para vincular.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateAccounts();
                    }}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Ir a Cuentas para agregar una
                  </button>
                </div>
              ) : (
                <>
                  <select
                    id="goal-linked-account"
                    value={linkedAccountId}
                    onChange={(e) => setLinkedAccountId(e.target.value)}
                    className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                  >
                    {assetAccounts.map(({ account, valueCOP }) => (
                      <option key={account.id} value={account.id}>
                        {account.name} · {account.institution} ({formatCOP(valueCOP)})
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-[#8C847A] mt-1.5 leading-relaxed">
                    El progreso se actualizará automáticamente cada vez que cambie el saldo de esta cuenta o cajita.
                  </p>
                </>
              )}
            </div>
          )}

          {/* Monthly Contribution + Target Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="goal-monthly"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Aporte mensual (opcional)
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3 text-sm font-medium num-tabular text-[#6B645C] select-none">
                  $
                </span>
                <input
                  id="goal-monthly"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={monthlyDisplay}
                  onChange={(e) =>
                    setMonthlyDisplay(formatCOPDigits(e.target.value))
                  }
                  className="w-full h-11 pl-7 pr-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="goal-target-date"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Fecha objetivo (opcional)
              </label>
              <input
                id="goal-target-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
              />
            </div>
          </div>

          {/* Live Pace Projection Preview */}
          {(monthsAtPlannedPace !== null ||
            requiredMonthlyForDate !== null) && (
            <div className="px-3.5 py-3 rounded-lg bg-[#FAF8F5] border border-[#EFEAE1] text-xs text-[#6B645C] space-y-1.5">
              {monthsAtPlannedPace !== null && (
                <p>
                  Al ritmo de{' '}
                  <span className="num-tabular font-medium text-[#1C1917]">
                    {formatCOP(parsedMonthly)}/mes
                  </span>
                  , completarías el faltante en aproximadamente{' '}
                  <span className="num-tabular font-semibold text-[#1B4D3E]">
                    {monthsAtPlannedPace}{' '}
                    {monthsAtPlannedPace === 1 ? 'mes' : 'meses'}
                  </span>
                  .
                </p>
              )}
              {requiredMonthlyForDate !== null && monthsUntilTarget !== null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Para cumplir en {monthsUntilTarget}{' '}
                    {monthsUntilTarget === 1 ? 'mes' : 'meses'} necesitas{' '}
                    <span className="num-tabular font-semibold text-[#1C1917]">
                      {formatCOP(requiredMonthlyForDate)}/mes
                    </span>
                    .
                  </span>
                  {requiredMonthlyForDate !== parsedMonthly && (
                    <button
                      type="button"
                      onClick={() =>
                        setMonthlyDisplay(
                          formatCOPDigits(String(requiredMonthlyForDate)),
                        )
                      }
                      className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                    >
                      Usar este aporte
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Color Swatch Picker */}
          <div>
            <p className="text-xs font-medium text-[#6B645C] mb-2">
              Color identificador
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {GOAL_COLOR_SWATCHES.map((swatch) => {
                const isSelected =
                  colorHex.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setColorHex(swatch.hex)}
                    title={swatch.label}
                    aria-label={swatch.label}
                    aria-pressed={isSelected}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer border ${
                      isSelected
                        ? 'border-[#1C1917] scale-105'
                        : 'border-transparent hover:scale-105'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md block"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="goal-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Notas (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.NOTES_MAX}
              </span>
            </div>
            <textarea
              id="goal-notes"
              rows={3}
              maxLength={SCHEMA_LIMITS.NOTES_MAX}
              placeholder="Ej. Equivalente a 6 meses de gastos básicos en Cajita Nu..."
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
              disabled={
                saving ||
                (trackingMode === 'linked' && assetAccounts.length === 0)
              }
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving
                ? 'Guardando...'
                : editingGoal
                  ? 'Guardar cambios'
                  : 'Crear meta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
