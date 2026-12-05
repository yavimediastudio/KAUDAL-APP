import { Loader2, Plus, Trash2, Users, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  SCHEMA_LIMITS,
  type Receivable,
  type ReceivableInput,
  type ReceivableKind,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  getTodayDateKey,
  parseCOPInput,
} from '../utils/format';

export interface ReceivableSplitPrefill {
  title: string;
  totalAmount: number;
  date: string;
  notes?: string;
}

interface ReceivableDrawerProps {
  open: boolean;
  editingReceivable: Receivable | null;
  prefillSplit?: ReceivableSplitPrefill | null;
  onClose: () => void;
  onSaveSingle: (
    input: ReceivableInput,
    editingReceivable: Receivable | null,
  ) => Promise<void>;
  onSaveSharedBatch: (items: ReceivableInput[]) => Promise<void>;
}

export function ReceivableDrawer({
  open,
  editingReceivable,
  prefillSplit = null,
  onClose,
  onSaveSingle,
  onSaveSharedBatch,
}: ReceivableDrawerProps) {
  const [kind, setKind] = useState<ReceivableKind>('loan');
  const [personName, setPersonName] = useState('');
  const [title, setTitle] = useState('');
  const [amountDisplay, setAmountDisplay] = useState('');
  const [date, setDate] = useState(getTodayDateKey());
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  // Multi-person split mode (only when creating a shared expense)
  const [splitMode, setSplitMode] = useState(false);
  const [billTotalDisplay, setBillTotalDisplay] = useState('');
  const [includeMeInSplit, setIncludeMeInSplit] = useState(true);
  const [splitPeople, setSplitPeople] = useState<string[]>(['', '']);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);

    if (editingReceivable) {
      setKind(editingReceivable.kind);
      setPersonName(editingReceivable.personName);
      setTitle(editingReceivable.title);
      setAmountDisplay(formatCOPDigits(String(editingReceivable.totalAmount)));
      setDate(editingReceivable.date);
      setDueDate(editingReceivable.dueDate);
      setNotes(editingReceivable.notes);
      setSplitMode(false);
    } else if (prefillSplit) {
      setKind('shared_expense');
      setPersonName('');
      setTitle(prefillSplit.title.slice(0, SCHEMA_LIMITS.RECEIVABLE_TITLE_MAX));
      setAmountDisplay('');
      setDate(prefillSplit.date || getTodayDateKey());
      setDueDate('');
      setNotes((prefillSplit.notes ?? '').slice(0, SCHEMA_LIMITS.NOTES_MAX));
      setSplitMode(true);
      setBillTotalDisplay(
        prefillSplit.totalAmount > 0
          ? formatCOPDigits(String(Math.round(prefillSplit.totalAmount)))
          : '',
      );
      setIncludeMeInSplit(true);
      setSplitPeople(['', '']);
    } else {
      setKind('loan');
      setPersonName('');
      setTitle('');
      setAmountDisplay('');
      setDate(getTodayDateKey());
      setDueDate('');
      setNotes('');
      setSplitMode(false);
      setBillTotalDisplay('');
      setIncludeMeInSplit(true);
      setSplitPeople(['', '']);
    }
  }, [open, editingReceivable, prefillSplit]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, saving, onClose]);

  if (!open) return null;

  const validSplitPeople = splitPeople
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const billTotal = parseCOPInput(billTotalDisplay);
  const divisor = validSplitPeople.length + (includeMeInSplit ? 1 : 0);
  const perPersonShare =
    billTotal > 0 && divisor > 0 ? Math.round(billTotal / divisor) : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (splitMode && !editingReceivable && kind === 'shared_expense') {
      if (!title.trim()) {
        setError('Escribe el concepto del gasto compartido (ej. Cena, Viaje).');
        return;
      }
      if (validSplitPeople.length === 0) {
        setError('Agrega el nombre de al menos una persona que te deba su parte.');
        return;
      }
      if (perPersonShare < SCHEMA_LIMITS.AMOUNT_MIN) {
        setError('Ingresa el valor total de la cuenta para calcular la división.');
        return;
      }

      const items: ReceivableInput[] = validSplitPeople.map((name) => ({
        personName: name,
        title: title.trim(),
        kind: 'shared_expense',
        totalAmount: perPersonShare,
        date,
        dueDate,
        notes:
          notes.trim() ||
          `División de cuenta por ${formatCOP(billTotal, { unmask: true })} entre ${divisor} personas.`,
      }));

      setSaving(true);
      try {
        await onSaveSharedBatch(items);
        onClose();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No pudimos guardar el gasto compartido.',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    const totalAmount = parseCOPInput(amountDisplay);
    if (!personName.trim()) {
      setError('Escribe el nombre de quien te debe el dinero.');
      return;
    }
    if (!title.trim()) {
      setError('Escribe el concepto del préstamo o gasto compartido.');
      return;
    }
    if (totalAmount < SCHEMA_LIMITS.AMOUNT_MIN) {
      setError('Ingresa un monto mayor a cero en COP.');
      return;
    }

    setSaving(true);
    try {
      await onSaveSingle(
        {
          personName: personName.trim(),
          title: title.trim(),
          kind,
          totalAmount,
          date,
          dueDate,
          notes: notes.trim(),
        },
        editingReceivable,
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar la cuenta por cobrar.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receivable-drawer-title"
    >
      <div
        className="fixed inset-0 bg-[#1C1917]/35 backdrop-blur-[1px]"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-[#FAF8F5] border-l border-[#E5DFD5] h-full flex flex-col shadow-xl">
        <div className="px-6 py-5 bg-white border-b border-[#E5DFD5] flex items-center justify-between gap-4 shrink-0">
          <div>
            <p className="text-xs font-medium text-[#6B645C]">Me deben</p>
            <h2
              id="receivable-drawer-title"
              className="font-editorial text-2xl font-medium text-[#1C1917]"
            >
              {editingReceivable
                ? 'Editar cuenta por cobrar'
                : 'Registrar dinero por cobrar'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar panel"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="flex-1 min-h-0 overflow-y-auto px-6 py-5 space-y-5"
        >
          {/* Kind Switch */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#6B645C]">
              Tipo de registro
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F3EFE8] border border-[#E5DFD5] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setKind('loan');
                  setSplitMode(false);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  kind === 'loan'
                    ? 'bg-white text-[#1B4D3E] shadow-2xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Préstamo personal
              </button>
              <button
                type="button"
                onClick={() => setKind('shared_expense')}
                className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  kind === 'shared_expense'
                    ? 'bg-white text-[#1B4D3E] shadow-2xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Gasto compartido
              </button>
            </div>
          </div>

          {/* Optional Multi-Person Split Toggle for Shared Expense */}
          {!editingReceivable && kind === 'shared_expense' && (
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white border border-[#E5DFD5] cursor-pointer select-none">
              <span className="flex items-center gap-2.5 text-xs">
                <Users className="w-4 h-4 text-[#1B4D3E] shrink-0" />
                <span>
                  <strong className="block text-[#1C1917] font-semibold">
                    Dividir cuenta entre varias personas
                  </strong>
                  <span className="text-[#6B645C]">
                    Calcula la cuota por persona y crea todos los cobros a la vez
                  </span>
                </span>
              </span>
              <input
                type="checkbox"
                checked={splitMode}
                onChange={(e) => setSplitMode(e.target.checked)}
                className="w-4 h-4 rounded accent-[#1B4D3E] cursor-pointer"
              />
            </label>
          )}

          {/* Concepto */}
          <div className="space-y-1.5">
            <label
              htmlFor="rec-title"
              className="text-xs font-medium text-[#1C1917]"
            >
              Concepto
            </label>
            <input
              id="rec-title"
              type="text"
              maxLength={SCHEMA_LIMITS.RECEIVABLE_TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'shared_expense'
                  ? 'Ej. Cena cumpleaños, Airbnb Cartagena, Mercado'
                  : 'Ej. Préstamo matrícula, Emergencia carro'
              }
              className="w-full px-3.5 py-2.5 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] placeholder:text-[#A39A8F] focus:outline-none focus:border-[#1B4D3E]"
            />
          </div>

          {splitMode && !editingReceivable && kind === 'shared_expense' ? (
            <div className="space-y-4 p-4 rounded-xl bg-white border border-[#E5DFD5]">
              <div className="space-y-1.5">
                <label
                  htmlFor="rec-bill-total"
                  className="text-xs font-medium text-[#1C1917]"
                >
                  Valor total de la cuenta (COP)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#6B645C]">
                    $
                  </span>
                  <input
                    id="rec-bill-total"
                    type="text"
                    inputMode="numeric"
                    value={billTotalDisplay}
                    onChange={(e) =>
                      setBillTotalDisplay(formatCOPDigits(e.target.value))
                    }
                    placeholder="240.000"
                    className="w-full pl-8 pr-3.5 py-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm num-tabular font-medium text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#1C1917] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeMeInSplit}
                  onChange={(e) => setIncludeMeInSplit(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#1B4D3E] cursor-pointer"
                />
                <span>Incluirme en la división (tú también pones una parte)</span>
              </label>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#1C1917]">
                    Personas que te deben
                  </span>
                  <button
                    type="button"
                    onClick={() => setSplitPeople((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar persona</span>
                  </button>
                </div>

                {splitPeople.map((name, idx) => (
                  <div key={`sp-${idx}`} className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={SCHEMA_LIMITS.RECEIVABLE_PERSON_MAX}
                      value={name}
                      onChange={(e) => {
                        const next = [...splitPeople];
                        next[idx] = e.target.value;
                        setSplitPeople(next);
                      }}
                      placeholder={`Persona ${idx + 1} (ej. Camilo, Laura)`}
                      className="flex-1 px-3 py-2 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                    />
                    {splitPeople.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSplitPeople((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        aria-label="Quitar persona"
                        className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#8C847A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {perPersonShare > 0 && validSplitPeople.length > 0 && (
                <div className="pt-3 border-t border-[#EFEAE1] flex items-center justify-between text-xs">
                  <span className="text-[#6B645C]">
                    Cuota por persona (÷ {divisor}):
                  </span>
                  <span className="num-tabular text-sm font-semibold text-[#1B4D3E]">
                    {formatCOP(perPersonShare, { unmask: true })} c/u
                  </span>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="rec-person"
                  className="text-xs font-medium text-[#1C1917]"
                >
                  ¿Quién te debe?
                </label>
                <input
                  id="rec-person"
                  type="text"
                  maxLength={SCHEMA_LIMITS.RECEIVABLE_PERSON_MAX}
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  placeholder="Ej. Juan Pérez, Hermano, Andrea"
                  className="w-full px-3.5 py-2.5 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] placeholder:text-[#A39A8F] focus:outline-none focus:border-[#1B4D3E]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rec-amount"
                  className="text-xs font-medium text-[#1C1917]"
                >
                  Monto por cobrar (COP)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[#6B645C]">
                    $
                  </span>
                  <input
                    id="rec-amount"
                    type="text"
                    inputMode="numeric"
                    value={amountDisplay}
                    onChange={(e) =>
                      setAmountDisplay(formatCOPDigits(e.target.value))
                    }
                    placeholder="150.000"
                    className="w-full pl-8 pr-3.5 py-2.5 bg-white border border-[#E5DFD5] rounded-lg text-sm num-tabular font-medium text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>
              </div>
            </>
          )}

          {/* Dates */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="rec-date"
                className="text-xs font-medium text-[#1C1917]"
              >
                Fecha del gasto / préstamo
              </label>
              <input
                id="rec-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="rec-due-date"
                className="text-xs font-medium text-[#1C1917]"
              >
                Fecha estimada de pago
              </label>
              <input
                id="rec-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label
              htmlFor="rec-notes"
              className="text-xs font-medium text-[#1C1917]"
            >
              Notas (opcional)
            </label>
            <textarea
              id="rec-notes"
              rows={2}
              maxLength={SCHEMA_LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Me dijo que me transfiere a Nequi el 15"
              className="w-full px-3.5 py-2 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] placeholder:text-[#A39A8F] focus:outline-none focus:border-[#1B4D3E] resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {editingReceivable
                  ? 'Guardar cambios'
                  : splitMode && validSplitPeople.length > 1
                    ? `Crear ${validSplitPeople.length} cobros`
                    : 'Registrar cobro'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
