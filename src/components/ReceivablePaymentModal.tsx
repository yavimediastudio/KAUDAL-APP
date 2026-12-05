import { Loader2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type {
  Category,
  FinancialAccount,
  Receivable,
  ReceivableCollectionInput,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  getTodayDateKey,
  isLiabilityKind,
  parseCOPInput,
} from '../utils/format';

interface ReceivablePaymentModalProps {
  receivable: Receivable | null;
  categories: Category[];
  accounts: FinancialAccount[];
  onClose: () => void;
  onSubmitCollection: (
    receivable: Receivable,
    input: ReceivableCollectionInput,
  ) => Promise<void>;
}

export function ReceivablePaymentModal({
  receivable,
  categories,
  accounts,
  onClose,
  onSubmitCollection,
}: ReceivablePaymentModalProps) {
  const incomeCategories = categories.filter((c) => c.type === 'income');
  const assetAccounts = accounts.filter((a) => !isLiabilityKind(a.kind));

  const [amountDisplay, setAmountDisplay] = useState('');
  const [date, setDate] = useState(getTodayDateKey());
  const [notes, setNotes] = useState('');
  const [recordAsIncome, setRecordAsIncome] = useState(true);
  const [incomeCategoryId, setIncomeCategoryId] = useState('');
  const [incomeAccountId, setIncomeAccountId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receivable) return;
    const remaining = Math.max(
      0,
      receivable.totalAmount - receivable.collectedAmount,
    );
    setAmountDisplay(formatCOPDigits(String(remaining)));
    setDate(getTodayDateKey());
    setNotes('');
    setRecordAsIncome(incomeCategories.length > 0);
    setIncomeCategoryId(
      incomeCategories.find((c) => c.name.toLowerCase().includes('otro'))?.id ??
        incomeCategories[0]?.id ??
        '',
    );
    setIncomeAccountId(assetAccounts[0]?.id ?? '');
    setError(null);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receivable]);

  if (!receivable) return null;

  const remaining = Math.max(
    0,
    receivable.totalAmount - receivable.collectedAmount,
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const amount = parseCOPInput(amountDisplay);
    if (amount < 1 || amount > remaining) {
      setError(
        `Ingresa un valor entre $ 1 y ${formatCOP(remaining, { unmask: true })}.`,
      );
      return;
    }

    const cat = incomeCategories.find((c) => c.id === incomeCategoryId);
    const acc = accounts.find((a) => a.id === incomeAccountId);

    setSaving(true);
    try {
      await onSubmitCollection(receivable, {
        amount,
        date,
        notes: notes.trim(),
        recordAsIncome: recordAsIncome && Boolean(cat),
        incomeCategoryId: cat?.id,
        incomeCategoryName: cat?.name,
        incomeAccountId: acc?.id ?? '',
        incomeAccountName: acc?.name ?? '',
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo registrar el cobro.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rec-pay-title"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/40 backdrop-blur-[1px]"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-[#FAF8F5] border border-[#E5DFD5] rounded-2xl shadow-xl overflow-hidden">
        <div className="px-6 py-4 bg-white border-b border-[#E5DFD5] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#6B645C] truncate">
              {receivable.personName} · {receivable.title}
            </p>
            <h2
              id="rec-pay-title"
              className="font-editorial text-xl font-medium text-[#1C1917]"
            >
              Registrar abono recibido
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:bg-[#F3EFE8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="p-6 space-y-4"
        >
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-white border border-[#E5DFD5] text-xs">
            <span className="text-[#6B645C]">Pendiente por cobrar</span>
            <span className="num-tabular text-sm font-semibold text-[#1B4D3E]">
              {formatCOP(remaining)}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="rec-col-amount"
                className="text-xs font-medium text-[#1C1917]"
              >
                Monto recibido (COP)
              </label>
              <button
                type="button"
                onClick={() =>
                  setAmountDisplay(formatCOPDigits(String(remaining)))
                }
                className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
              >
                Saldar todo
              </button>
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#6B645C]">
                $
              </span>
              <input
                id="rec-col-amount"
                type="text"
                inputMode="numeric"
                value={amountDisplay}
                onChange={(e) =>
                  setAmountDisplay(formatCOPDigits(e.target.value))
                }
                className="w-full pl-8 pr-3.5 py-2.5 bg-white border border-[#E5DFD5] rounded-lg text-sm num-tabular font-medium text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="rec-col-date"
              className="text-xs font-medium text-[#1C1917]"
            >
              Fecha en que recibiste el dinero
            </label>
            <input
              id="rec-col-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3.5 py-2 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917]"
            />
          </div>

          {incomeCategories.length > 0 && (
            <div className="p-3.5 rounded-xl bg-white border border-[#E5DFD5] space-y-3">
              <label className="flex items-center gap-2.5 text-xs font-medium text-[#1C1917] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={recordAsIncome}
                  onChange={(e) => setRecordAsIncome(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#1B4D3E] cursor-pointer"
                />
                <span>Registrar también como ingreso en Movimientos</span>
              </label>

              {recordAsIncome && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-xs">
                    <span className="text-[#6B645C]">Categoría</span>
                    <select
                      value={incomeCategoryId}
                      onChange={(e) => setIncomeCategoryId(e.target.value)}
                      className="w-full px-2.5 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                    >
                      {incomeCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-[#6B645C]">Cuenta donde entró</span>
                    <select
                      value={incomeAccountId}
                      onChange={(e) => setIncomeAccountId(e.target.value)}
                      className="w-full px-2.5 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                    >
                      <option value="">Sin cuenta</option>
                      {assetAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="rec-col-notes"
              className="text-xs font-medium text-[#1C1917]"
            >
              Nota (opcional)
            </label>
            <input
              id="rec-col-notes"
              type="text"
              maxLength={160}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Transferencia Nequi"
              className="w-full px-3.5 py-2 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917]"
            />
          </div>

          {error && (
            <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:bg-[#F3EFE8] rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirmar cobro</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
