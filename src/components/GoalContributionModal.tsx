import { ArrowRightLeft, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import {
  SCHEMA_LIMITS,
  type FinancialAccount,
  type SavingsGoal,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  getTodayDateKey,
  isLiabilityKind,
  parseCOPInput,
  resolveAccountLiveValuation,
} from '../utils/format';

interface GoalContributionModalProps {
  goal: SavingsGoal | null;
  accounts: FinancialAccount[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  onClose: () => void;
  onUpdateManualAmount: (
    goal: SavingsGoal,
    nextAmount: number,
    markCompleted?: boolean,
  ) => Promise<void>;
  onTransferToLinkedAccount: (
    goal: SavingsGoal,
    sourceAccount: FinancialAccount,
    targetAccount: FinancialAccount,
    amountCOP: number,
    date: string,
    notes: string,
  ) => Promise<void>;
  onAdjustLinkedAccount: (account: FinancialAccount) => void;
}

const QUICK_AMOUNTS = [100_000, 250_000, 500_000] as const;

export function GoalContributionModal({
  goal,
  accounts,
  usdToCopRate,
  binancePrices,
  onClose,
  onUpdateManualAmount,
  onTransferToLinkedAccount,
  onAdjustLinkedAccount,
}: GoalContributionModalProps) {
  const [manualAction, setManualAction] = useState<'add' | 'withdraw'>('add');
  const [amountDisplay, setAmountDisplay] = useState('');
  const [markCompleteOnTarget, setMarkCompleteOnTarget] = useState(true);
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [transferDate, setTransferDate] = useState(getTodayDateKey());
  const [transferNotes, setTransferNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const linkedAccount = useMemo(() => {
    if (!goal?.linkedAccountId) return null;
    return accounts.find((a) => a.id === goal.linkedAccountId) ?? null;
  }, [goal, accounts]);

  const otherAssetAccounts = useMemo(() => {
    if (!linkedAccount) return [];
    return accounts
      .filter((a) => !isLiabilityKind(a.kind) && a.id !== linkedAccount.id)
      .map((acc) => ({
        account: acc,
        valueCOP: resolveAccountLiveValuation(acc, usdToCopRate, binancePrices)
          .valueCOP,
      }));
  }, [accounts, linkedAccount, usdToCopRate, binancePrices]);

  useEffect(() => {
    if (!goal) return;
    setManualAction('add');
    setAmountDisplay(
      goal.monthlyContribution > 0
        ? formatCOPDigits(String(goal.monthlyContribution))
        : '',
    );
    setMarkCompleteOnTarget(true);
    setSourceAccountId(otherAssetAccounts[0]?.account.id ?? '');
    setTransferDate(getTodayDateKey());
    setTransferNotes('');
    setError(null);
    setSaving(false);
  }, [goal, otherAssetAccounts]);

  useEffect(() => {
    if (!goal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goal, saving, onClose]);

  if (!goal) return null;

  const isLinkedMode = Boolean(goal.linkedAccountId);
  const currentSavedCOP =
    isLinkedMode && linkedAccount
      ? resolveAccountLiveValuation(linkedAccount, usdToCopRate, binancePrices)
          .valueCOP
      : goal.currentAmount;
  const remainingCOP = Math.max(0, goal.targetAmount - currentSavedCOP);
  const parsedAmount = parseCOPInput(amountDisplay);

  const nextManualAmount =
    manualAction === 'add'
      ? Math.min(SCHEMA_LIMITS.AMOUNT_MAX, currentSavedCOP + parsedAmount)
      : Math.max(0, currentSavedCOP - parsedAmount);
  const nextManualPct =
    goal.targetAmount > 0
      ? Math.round((nextManualAmount / goal.targetAmount) * 100)
      : 0;
  const reachesTarget =
    !isLinkedMode &&
    manualAction === 'add' &&
    parsedAmount > 0 &&
    nextManualAmount >= goal.targetAmount;

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (parsedAmount < SCHEMA_LIMITS.AMOUNT_MIN) {
      setError('Ingresa un monto mayor a $ 0 en COP.');
      return;
    }
    if (manualAction === 'withdraw' && parsedAmount > currentSavedCOP) {
      setError(
        `No puedes retirar más del saldo acumulado (${formatCOP(currentSavedCOP)}).`,
      );
      return;
    }

    setSaving(true);
    try {
      await onUpdateManualAmount(
        goal,
        nextManualAmount,
        reachesTarget && markCompleteOnTarget,
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar el ahorro de la meta.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar el aporte en la nube. Intenta de nuevo.'
          : msg,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLinkedTransferSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!linkedAccount) {
      setError('La cuenta vinculada ya no está disponible.');
      return;
    }
    const sourceEntry = otherAssetAccounts.find(
      (entry) => entry.account.id === sourceAccountId,
    );
    if (!sourceEntry) {
      setError('Selecciona la cuenta de origen para el traslado.');
      return;
    }
    if (parsedAmount < SCHEMA_LIMITS.AMOUNT_MIN) {
      setError('Ingresa un monto mayor a $ 0 en COP.');
      return;
    }
    if (!SCHEMA_LIMITS.DATE_REGEX.test(transferDate)) {
      setError('Selecciona una fecha válida.');
      return;
    }

    setSaving(true);
    try {
      await onTransferToLinkedAccount(
        goal,
        sourceEntry.account,
        linkedAccount,
        parsedAmount,
        transferDate,
        transferNotes.trim(),
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo registrar el traslado hacia la meta.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos registrar el traslado en la nube. Intenta de nuevo.'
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
      aria-labelledby="goal-contribution-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 bg-white border border-[#E5DFD5] rounded-xl max-w-md w-full p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
          <div className="min-w-0">
            <p className="text-xs text-[#6B645C] truncate">
              {goal.name}
              {isLinkedMode && linkedAccount
                ? ` · ${linkedAccount.name}`
                : ' · Seguimiento manual'}
            </p>
            <h2
              id="goal-contribution-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              {isLinkedMode ? 'Aportar a cuenta vinculada' : 'Registrar aporte'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="py-3.5 border-b border-[#F0ECE4] grid grid-cols-2 gap-4 text-xs">
          <div>
            <p className="text-[#6B645C]">Acumulado actual</p>
            <p className="num-tabular text-sm font-semibold text-[#166534] mt-0.5">
              {formatCOP(currentSavedCOP)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[#6B645C]">Faltante para objetivo</p>
            <p className="num-tabular text-sm font-semibold text-[#1C1917] mt-0.5">
              {formatCOP(remainingCOP)}
            </p>
          </div>
        </div>

        {!isLinkedMode ? (
          <form onSubmit={handleManualSubmit} className="pt-5 space-y-4">
            {/* Add vs Withdraw toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EFE8] rounded-lg">
              <button
                type="button"
                onClick={() => setManualAction('add')}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  manualAction === 'add'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Sumar aporte
              </button>
              <button
                type="button"
                onClick={() => setManualAction('withdraw')}
                disabled={currentSavedCOP === 0}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-45 ${
                  manualAction === 'withdraw'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Retirar monto
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="goal-contrib-amount"
                  className="block text-xs font-medium text-[#6B645C]"
                >
                  {manualAction === 'add'
                    ? 'Monto a aportar (COP)'
                    : 'Monto a retirar (COP)'}
                </label>
                {manualAction === 'add' && remainingCOP > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountDisplay(formatCOPDigits(String(remainingCOP)))
                    }
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                  >
                    Completar faltante
                  </button>
                )}
              </div>

              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                  $
                </span>
                <input
                  id="goal-contrib-amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={amountDisplay}
                  onChange={(e) =>
                    setAmountDisplay(formatCOPDigits(e.target.value))
                  }
                  className="w-full h-12 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                  required
                />
                <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                  COP
                </span>
              </div>

              {manualAction === 'add' && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {QUICK_AMOUNTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setAmountDisplay(
                          formatCOPDigits(String(parsedAmount + preset)),
                        )
                      }
                      className="px-2.5 py-1 text-xs font-medium num-tabular text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-md transition-colors cursor-pointer"
                    >
                      +{formatCOP(preset)}
                    </button>
                  ))}
                </div>
              )}

              {parsedAmount > 0 && (
                <p className="text-xs text-[#6B645C] mt-2.5">
                  Nuevo acumulado:{' '}
                  <span className="num-tabular font-semibold text-[#1C1917]">
                    {formatCOP(nextManualAmount)}
                  </span>{' '}
                  <span className="num-tabular text-[#1B4D3E] font-medium">
                    ({nextManualPct}% de la meta)
                  </span>
                </p>
              )}
            </div>

            {reachesTarget && (
              <label className="flex items-start gap-2.5 pt-2 border-t border-[#F0ECE4] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markCompleteOnTarget}
                  onChange={(e) => setMarkCompleteOnTarget(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1B4D3E] rounded cursor-pointer"
                />
                <span className="text-xs text-[#1C1917] leading-snug">
                  Marcar esta meta como lograda al guardar
                  <span className="block text-[#6B645C] mt-0.5">
                    Pasará a tu historial de metas cumplidas al 100%.
                  </span>
                </span>
              </label>
            )}

            {error && (
              <p role="alert" className="text-sm text-[#B91C1C]">
                {error}
              </p>
            )}

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {saving
                  ? 'Guardando...'
                  : manualAction === 'add'
                    ? 'Guardar aporte'
                    : 'Confirmar retiro'}
              </button>
            </div>
          </form>
        ) : !linkedAccount ? (
          <div className="pt-5 space-y-4">
            <p className="text-sm text-[#6B645C] leading-relaxed">
              La cuenta que estaba vinculada a esta meta fue eliminada. Edita la meta para vincularla a otra cuenta o pasarla a seguimiento manual.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        ) : otherAssetAccounts.length === 0 ? (
          <div className="pt-5 space-y-4">
            <p className="text-sm text-[#6B645C] leading-relaxed">
              Esta meta refleja en vivo el saldo de{' '}
              <span className="font-medium text-[#1C1917]">
                {linkedAccount.name}
              </span>
              . Puedes actualizar directamente su saldo para reflejar un nuevo aporte.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAdjustLinkedAccount(linkedAccount);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                <span>Ajustar saldo de {linkedAccount.name}</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleLinkedTransferSubmit} className="pt-5 space-y-4">
            <p className="text-xs text-[#6B645C] leading-relaxed">
              Traslada dinero desde otra cuenta hacia{' '}
              <span className="font-medium text-[#1C1917]">
                {linkedAccount.name}
              </span>
              . Se registrará como movimiento entre cuentas y actualizará ambos saldos al instante.
            </p>

            <div>
              <label
                htmlFor="goal-source-account"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Cuenta de origen
              </label>
              <select
                id="goal-source-account"
                value={sourceAccountId}
                onChange={(e) => setSourceAccountId(e.target.value)}
                className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                required
              >
                {otherAssetAccounts.map(({ account, valueCOP }) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.institution} ({formatCOP(valueCOP)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="goal-transfer-amount"
                  className="block text-xs font-medium text-[#6B645C]"
                >
                  Monto a trasladar (COP)
                </label>
                {remainingCOP > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setAmountDisplay(formatCOPDigits(String(remainingCOP)))
                    }
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
                  >
                    Completar faltante
                  </button>
                )}
              </div>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                  $
                </span>
                <input
                  id="goal-transfer-amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={amountDisplay}
                  onChange={(e) =>
                    setAmountDisplay(formatCOPDigits(e.target.value))
                  }
                  className="w-full h-12 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                  required
                />
                <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                  COP
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="goal-transfer-date"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Fecha
                </label>
                <input
                  id="goal-transfer-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="goal-transfer-notes"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Nota (opcional)
                </label>
                <input
                  id="goal-transfer-notes"
                  type="text"
                  maxLength={120}
                  placeholder="Ej. Aporte quincena"
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-[#B91C1C]">
                {error}
              </p>
            )}

            <div className="pt-2 border-t border-[#F0ECE4] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onAdjustLinkedAccount(linkedAccount);
                }}
                className="text-xs font-medium text-[#6B645C] hover:text-[#1B4D3E] underline-offset-2 hover:underline cursor-pointer whitespace-nowrap"
              >
                O ajustar saldo directo
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="px-3.5 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{saving ? 'Trasladando...' : 'Trasladar aporte'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
