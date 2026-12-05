import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  SCHEMA_LIMITS,
  type Debt,
  type DebtInput,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  getTodayDateKey,
  parseCOPInput,
} from '../utils/format';

interface DebtDrawerProps {
  open: boolean;
  editingDebt: Debt | null;
  onClose: () => void;
  onSave: (input: DebtInput, editingDebt: Debt | null) => Promise<void>;
}

export function DebtDrawer({
  open,
  editingDebt,
  onClose,
  onSave,
}: DebtDrawerProps) {
  const [title, setTitle] = useState('');
  const [creditor, setCreditor] = useState('');
  const [amountDisplay, setAmountDisplay] = useState('');
  const [startDate, setStartDate] = useState(getTodayDateKey());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (editingDebt) {
      setTitle(editingDebt.title);
      setCreditor(editingDebt.creditor);
      setAmountDisplay(formatCOPDigits(String(editingDebt.totalAmount)));
      setStartDate(editingDebt.startDate);
      setDueDate(editingDebt.dueDate);
      setNotes(editingDebt.notes);
    } else {
      setTitle('');
      setCreditor('');
      setAmountDisplay('');
      setStartDate(getTodayDateKey());
      setDueDate('');
      setNotes('');
    }
  }, [open, editingDebt]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    const trimmedCreditor = creditor.trim();
    const parsedTotal = parseCOPInput(amountDisplay);
    const trimmedDue = dueDate.trim();

    if (!trimmedTitle) {
      setError('Escribe un nombre para identificar esta deuda.');
      return;
    }
    if (!trimmedCreditor) {
      setError('Indica a qué banco, entidad o persona le debes.');
      return;
    }
    if (
      parsedTotal < SCHEMA_LIMITS.AMOUNT_MIN ||
      parsedTotal > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      setError('Ingresa un monto total mayor a $ 0 en pesos colombianos.');
      return;
    }
    if (editingDebt && parsedTotal < editingDebt.paidAmount) {
      setError(
        `El monto total no puede ser menor a lo ya abonado (${formatCOP(editingDebt.paidAmount)}).`,
      );
      return;
    }
    if (!SCHEMA_LIMITS.DATE_REGEX.test(startDate)) {
      setError('Selecciona una fecha de inicio válida.');
      return;
    }
    if (trimmedDue && !SCHEMA_LIMITS.DATE_REGEX.test(trimmedDue)) {
      setError('La fecha límite no es válida.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          title: trimmedTitle,
          creditor: trimmedCreditor,
          totalAmount: parsedTotal,
          startDate,
          dueDate: trimmedDue,
          notes: notes.trim(),
        },
        editingDebt,
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo guardar la deuda.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar la deuda en la nube. Verifica los datos e intenta de nuevo.'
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
      aria-labelledby="debt-drawer-title"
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
              {editingDebt ? 'Editar obligación' : 'Nueva obligación'}
            </p>
            <h2
              id="debt-drawer-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              {editingDebt ? 'Actualizar deuda' : 'Registrar deuda'}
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
          {/* Title */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="debt-title"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Nombre de la deuda
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {title.length}/{SCHEMA_LIMITS.DEBT_TITLE_MAX}
              </span>
            </div>
            <input
              id="debt-title"
              type="text"
              maxLength={SCHEMA_LIMITS.DEBT_TITLE_MAX}
              placeholder="Ej. Tarjeta Visa, Crédito vehículo, Préstamo estudio"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
              required
            />
          </div>

          {/* Creditor */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="debt-creditor"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Acreedor o entidad
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {creditor.length}/{SCHEMA_LIMITS.DEBT_CREDITOR_MAX}
              </span>
            </div>
            <input
              id="debt-creditor"
              type="text"
              maxLength={SCHEMA_LIMITS.DEBT_CREDITOR_MAX}
              placeholder="Ej. Bancolombia, Davivienda, Camilo Gómez"
              value={creditor}
              onChange={(e) => setCreditor(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
              required
            />
          </div>

          {/* Total Amount COP */}
          <div>
            <label
              htmlFor="debt-amount"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Monto total de la deuda (COP)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                $
              </span>
              <input
                id="debt-amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={amountDisplay}
                onChange={(e) => setAmountDisplay(formatCOPDigits(e.target.value))}
                className="w-full h-12 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                required
              />
              <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                COP
              </span>
            </div>
            {editingDebt && editingDebt.paidAmount > 0 && (
              <p className="text-xs text-[#6B645C] mt-1.5">
                Ya has abonado{' '}
                <span className="num-tabular font-medium text-[#166534]">
                  {formatCOP(editingDebt.paidAmount)}
                </span>{' '}
                a esta deuda.
              </p>
            )}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="debt-start-date"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Fecha de inicio
              </label>
              <input
                id="debt-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                required
              />
            </div>

            <div>
              <label
                htmlFor="debt-due-date"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Fecha límite (opcional)
              </label>
              <input
                id="debt-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-11 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="debt-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Notas (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.NOTES_MAX}
              </span>
            </div>
            <textarea
              id="debt-notes"
              rows={3}
              maxLength={SCHEMA_LIMITS.NOTES_MAX}
              placeholder="Número de cuotas, tasa pactada o recordatorio de pago..."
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
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving
                ? 'Guardando...'
                : editingDebt
                  ? 'Guardar cambios'
                  : 'Guardar deuda'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
