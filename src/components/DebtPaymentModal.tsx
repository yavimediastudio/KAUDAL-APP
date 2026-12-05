import { X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  SCHEMA_LIMITS,
  type Category,
  type Debt,
  type DebtPaymentInput,
  type FinancialAccount,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  formatCurrencyAmount,
  getTodayDateKey,
  isLiabilityKind,
  parseCOPInput,
} from '../utils/format';

interface DebtPaymentModalProps {
  debt: Debt | null;
  categories: Category[];
  accounts: FinancialAccount[];
  onClose: () => void;
  onSubmitPayment: (debt: Debt, input: DebtPaymentInput) => Promise<void>;
}

export function DebtPaymentModal({
  debt,
  categories,
  accounts,
  onClose,
  onSubmitPayment,
}: DebtPaymentModalProps) {
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );

  const [amountDisplay, setAmountDisplay] = useState('');
  const [date, setDate] = useState(getTodayDateKey());
  const [notes, setNotes] = useState('');
  const [recordAsExpense, setRecordAsExpense] = useState(true);
  const [expenseCategoryId, setExpenseCategoryId] = useState('');
  const [expenseAccountId, setExpenseAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!debt) return;
    setAmountDisplay('');
    setDate(getTodayDateKey());
    setNotes('');
    setError(null);
    setSaving(false);

    const hasExpenseCats = expenseCategories.length > 0;
    setRecordAsExpense(hasExpenseCats);
    const defaultCat =
      expenseCategories.find((c) =>
        c.name.toLowerCase().includes('otros'),
      ) ?? expenseCategories[0];
    setExpenseCategoryId(defaultCat?.id ?? '');

    const defaultAcc = accounts.find(
      (a) => !isLiabilityKind(a.kind) && a.currency === 'COP',
    );
    setExpenseAccountId(defaultAcc?.id ?? '');
  }, [debt, expenseCategories, accounts]);

  useEffect(() => {
    if (!debt) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [debt, saving, onClose]);

  if (!debt) return null;

  const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
  const parsedAmount = parseCOPInput(amountDisplay);
  const projectedRemaining = Math.max(0, remaining - parsedAmount);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (parsedAmount < SCHEMA_LIMITS.AMOUNT_MIN) {
      setError('Ingresa un monto de abono mayor a $ 0 en COP.');
      return;
    }
    if (parsedAmount > remaining) {
      setError(
        `El abono no puede superar el saldo pendiente (${formatCOP(remaining)}).`,
      );
      return;
    }
    if (!SCHEMA_LIMITS.DATE_REGEX.test(date)) {
      setError('Selecciona una fecha válida.');
      return;
    }

    const chosenCategory = expenseCategories.find(
      (c) => c.id === expenseCategoryId,
    );
    if (recordAsExpense && !chosenCategory) {
      setError(
        'Selecciona una categoría de gasto o desmarca la opción de Movimientos.',
      );
      return;
    }

    const chosenAccount = accounts.find((a) => a.id === expenseAccountId);

    setSaving(true);
    try {
      await onSubmitPayment(debt, {
        amount: parsedAmount,
        date,
        notes: notes.trim(),
        recordAsExpense,
        expenseCategoryId: chosenCategory?.id,
        expenseCategoryName: chosenCategory?.name,
        expenseAccountId: chosenAccount?.id ?? '',
        expenseAccountName: chosenAccount?.name ?? '',
      });
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo registrar el abono.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar el abono en la nube. Intenta de nuevo.'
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
      aria-labelledby="debt-payment-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-md w-full p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
          <div className="min-w-0">
            <p className="text-xs text-[#6B645C] truncate">
              {debt.title} · {debt.creditor}
            </p>
            <h2
              id="debt-payment-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              Registrar abono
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

        {/* Remaining summary strip */}
        <div className="py-3.5 border-b border-[#F0ECE4] flex items-center justify-between gap-4 text-xs">
          <span className="text-[#6B645C]">Saldo pendiente actual</span>
          <span className="num-tabular text-sm font-semibold text-[#B91C1C]">
            {formatCOP(remaining)}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="pt-5 space-y-4">
          {/* Payment Amount */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="payment-amount"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Monto del abono (COP)
              </label>
              <button
                type="button"
                onClick={() =>
                  setAmountDisplay(formatCOPDigits(String(remaining)))
                }
                className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Saldar total
              </button>
            </div>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                $
              </span>
              <input
                id="payment-amount"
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
            {parsedAmount > 0 && parsedAmount <= remaining && (
              <p className="text-xs text-[#6B645C] mt-1.5">
                {projectedRemaining === 0
                  ? 'Con este abono la deuda quedará completamente saldada.'
                  : `Saldo restante después del abono: `}
                {projectedRemaining > 0 && (
                  <span className="num-tabular font-medium text-[#1C1917]">
                    {formatCOP(projectedRemaining)}
                  </span>
                )}
              </p>
            )}
          </div>

          {/* Date */}
          <div>
            <label
              htmlFor="payment-date"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Fecha del abono
            </label>
            <input
              id="payment-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
              required
            />
          </div>

          {/* Optional Note */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="payment-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Nota (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.DEBT_PAYMENT_NOTES_MAX}
              </span>
            </div>
            <input
              id="payment-notes"
              type="text"
              maxLength={SCHEMA_LIMITS.DEBT_PAYMENT_NOTES_MAX}
              placeholder="Ej. Cuota #3, transferencia PSE"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
            />
          </div>

          {/* Optional Link to Movements */}
          <div className="pt-3 border-t border-[#F0ECE4] space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={recordAsExpense}
                disabled={expenseCategories.length === 0}
                onChange={(e) => setRecordAsExpense(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1B4D3E] rounded cursor-pointer"
              />
              <span className="text-sm text-[#1C1917] leading-snug">
                Registrar también como gasto en Movimientos
                <span className="block text-xs text-[#6B645C] mt-0.5">
                  Refleja la salida de dinero en tu resumen y libro mensual.
                </span>
              </span>
            </label>

            {recordAsExpense && expenseCategories.length > 0 && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="payment-expense-category"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Categoría del gasto en Movimientos
                  </label>
                  <select
                    id="payment-expense-category"
                    value={expenseCategoryId}
                    onChange={(e) => setExpenseCategoryId(e.target.value)}
                    className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                  >
                    {expenseCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                {accounts.length > 0 && (
                  <div>
                    <label
                      htmlFor="payment-expense-account"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Cuenta desde la que pagas (opcional)
                    </label>
                    <select
                      id="payment-expense-account"
                      value={expenseAccountId}
                      onChange={(e) => setExpenseAccountId(e.target.value)}
                      className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                    >
                      <option value="">Sin descontar de una cuenta</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} · {acc.institution} (
                          {formatCurrencyAmount(acc.balance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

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
              {saving ? 'Guardando...' : 'Confirmar abono'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
