import {
  ArrowLeftRight,
  Copy,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  SCHEMA_LIMITS,
  type AutoCategorizationRule,
  type Category,
  type FinancialAccount,
  type TransactionInput,
  type TransactionType,
} from '../types/finance';
import { matchAutoRule } from '../utils/autoRules';
import {
  formatCOP,
  formatCOPDigits,
  getTodayDateKey,
  parseCOPInput,
} from '../utils/format';

export interface BatchDraftRow {
  id: string;
  type: TransactionType;
  amountDisplay: string;
  description: string;
  categoryId: string;
  accountId: string;
  toAccountId: string;
  date: string;
  notes: string;
  matchedRuleKeyword?: string;
}

const MAX_BATCH_ROWS = 30;

export function createBatchRowId(): string {
  return `row-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyBatchRow(params: {
  categories: Category[];
  defaultDate: string;
  defaultAccountId?: string;
  type?: TransactionType;
}): BatchDraftRow {
  const rowType = params.type ?? 'expense';
  const defaultCat =
    rowType === 'transfer'
      ? ''
      : params.categories.find((c) => c.type === rowType)?.id ?? '';

  return {
    id: createBatchRowId(),
    type: rowType,
    amountDisplay: '',
    description: '',
    categoryId: defaultCat,
    accountId: params.defaultAccountId ?? '',
    toAccountId: '',
    date: params.defaultDate || getTodayDateKey(),
    notes: '',
  };
}

interface TransactionBatchFormProps {
  rows: BatchDraftRow[];
  onChangeRows: (next: BatchDraftRow[]) => void;
  categories: Category[];
  accounts: FinancialAccount[];
  autoRules: AutoCategorizationRule[];
  defaultDate: string;
  saving: boolean;
  onSubmitBatch: (items: TransactionInput[]) => Promise<void>;
  onCancel: () => void;
}

export function TransactionBatchForm({
  rows,
  onChangeRows,
  categories,
  accounts,
  autoRules,
  defaultDate,
  saving,
  onSubmitBatch,
  onCancel,
}: TransactionBatchFormProps) {
  const [sharedAccountId, setSharedAccountId] = useState('');
  const [sharedDate, setSharedDate] = useState(defaultDate || getTodayDateKey());
  const [error, setError] = useState<string | null>(null);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories],
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'income'),
    [categories],
  );
  const canTransfer = accounts.length >= 2;

  const isRowBlank = (r: BatchDraftRow) =>
    parseCOPInput(r.amountDisplay) === 0 && !r.description.trim();

  const summary = useMemo(() => {
    let validCount = 0;
    let totalExpenses = 0;
    let totalIncomes = 0;
    let totalTransfers = 0;

    for (const r of rows) {
      const amt = parseCOPInput(r.amountDisplay);
      if (amt <= 0) continue;
      const hasDesc = r.description.trim().length > 0;
      const validTransfer =
        r.type === 'transfer' &&
        Boolean(r.accountId) &&
        Boolean(r.toAccountId) &&
        r.accountId !== r.toAccountId;
      const validFlow = r.type !== 'transfer' && hasDesc && Boolean(r.categoryId);

      if (validTransfer || validFlow) {
        validCount += 1;
        if (r.type === 'expense') totalExpenses += amt;
        else if (r.type === 'income') totalIncomes += amt;
        else totalTransfers += amt;
      }
    }

    return { validCount, totalExpenses, totalIncomes, totalTransfers };
  }, [rows]);

  const updateRow = (id: string, patch: Partial<BatchDraftRow>) => {
    setError(null);
    onChangeRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleRowTypeChange = (row: BatchDraftRow, nextType: TransactionType) => {
    if (nextType === row.type) return;
    setError(null);
    if (nextType === 'transfer') {
      const fallbackOrigin = row.accountId || accounts[0]?.id || '';
      const fallbackDest =
        accounts.find((a) => a.id !== fallbackOrigin)?.id ?? '';
      updateRow(row.id, {
        type: 'transfer',
        categoryId: '',
        accountId: fallbackOrigin,
        toAccountId: fallbackDest,
        matchedRuleKeyword: undefined,
      });
    } else {
      const matchingCats =
        nextType === 'income' ? incomeCategories : expenseCategories;
      updateRow(row.id, {
        type: nextType,
        categoryId: matchingCats[0]?.id ?? '',
        toAccountId: '',
        matchedRuleKeyword: undefined,
      });
    }
  };

  const handleDescriptionChange = (row: BatchDraftRow, nextDesc: string) => {
    setError(null);
    const patch: Partial<BatchDraftRow> = { description: nextDesc };

    if (row.type !== 'transfer' && nextDesc.trim().length >= 3 && autoRules.length > 0) {
      const hit = matchAutoRule(
        nextDesc,
        row.type,
        autoRules,
        categories,
        accounts,
      );
      if (hit) {
        if (hit.categoryId) patch.categoryId = hit.categoryId;
        if (hit.accountId && !row.accountId) patch.accountId = hit.accountId;
        patch.matchedRuleKeyword = hit.rule.keyword;
      } else {
        patch.matchedRuleKeyword = undefined;
      }
    }

    onChangeRows(rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)));
  };

  const handleAddRow = () => {
    if (rows.length >= MAX_BATCH_ROWS) return;
    const lastRow = rows[rows.length - 1];
    const next = createEmptyBatchRow({
      categories,
      defaultDate: sharedDate || lastRow?.date || defaultDate || getTodayDateKey(),
      defaultAccountId: sharedAccountId || lastRow?.accountId || '',
      type: lastRow?.type === 'transfer' ? 'expense' : lastRow?.type ?? 'expense',
    });
    onChangeRows([...rows, next]);
  };

  const handleDuplicateRow = (row: BatchDraftRow) => {
    if (rows.length >= MAX_BATCH_ROWS) return;
    const idx = rows.findIndex((r) => r.id === row.id);
    const copy: BatchDraftRow = { ...row, id: createBatchRowId() };
    const next = [...rows];
    next.splice(idx + 1, 0, copy);
    onChangeRows(next);
  };

  const handleRemoveRow = (id: string) => {
    if (rows.length <= 1) return;
    onChangeRows(rows.filter((r) => r.id !== id));
  };

  const handleApplySharedDefaults = () => {
    setError(null);
    onChangeRows(
      rows.map((r) => ({
        ...r,
        ...(sharedDate ? { date: sharedDate } : {}),
        ...(sharedAccountId && r.type !== 'transfer'
          ? { accountId: sharedAccountId }
          : {}),
      })),
    );
  };

  const handleSubmit = async () => {
    setError(null);

    // Filter out completely untouched blank rows if user left an extra blank row at the end
    const nonBlankRows = rows.filter((r) => !isRowBlank(r));
    if (nonBlankRows.length === 0) {
      setError('Completa al menos un movimiento con monto y descripción.');
      return;
    }

    const inputs: TransactionInput[] = [];
    for (let idx = 0; idx < rows.length; idx += 1) {
      const row = rows[idx];
      if (isRowBlank(row)) continue;

      const label = `Movimiento #${idx + 1}`;
      const amount = parseCOPInput(row.amountDisplay);
      if (amount < SCHEMA_LIMITS.AMOUNT_MIN || amount > SCHEMA_LIMITS.AMOUNT_MAX) {
        setError(`${label}: ingresa un monto mayor a $ 0 COP.`);
        return;
      }
      if (!SCHEMA_LIMITS.DATE_REGEX.test(row.date)) {
        setError(`${label}: selecciona una fecha válida.`);
        return;
      }

      const originAcc = accounts.find((a) => a.id === row.accountId);
      if (row.type === 'transfer') {
        const destAcc = accounts.find((a) => a.id === row.toAccountId);
        if (!originAcc) {
          setError(`${label}: elige la cuenta de origen.`);
          return;
        }
        if (!destAcc) {
          setError(`${label}: elige la cuenta de destino.`);
          return;
        }
        if (originAcc.id === destAcc.id) {
          setError(`${label}: las cuentas de origen y destino deben ser diferentes.`);
          return;
        }
        inputs.push({
          type: 'transfer',
          amount,
          categoryId: '',
          categoryName: 'Entre cuentas',
          accountId: originAcc.id,
          accountName: originAcc.name,
          toAccountId: destAcc.id,
          toAccountName: destAcc.name,
          description:
            row.description.trim() || `${originAcc.name} → ${destAcc.name}`,
          date: row.date,
          notes: row.notes.trim(),
        });
      } else {
        const trimmedDesc = row.description.trim();
        if (trimmedDesc.length < SCHEMA_LIMITS.DESCRIPTION_MIN) {
          setError(`${label}: escribe una descripción breve.`);
          return;
        }
        const cat = categories.find(
          (c) => c.id === row.categoryId && c.type === row.type,
        );
        if (!cat) {
          setError(`${label}: selecciona una categoría.`);
          return;
        }
        inputs.push({
          type: row.type,
          amount,
          categoryId: cat.id,
          categoryName: cat.name,
          accountId: originAcc?.id ?? '',
          accountName: originAcc?.name ?? '',
          description: trimmedDesc,
          date: row.date,
          notes: row.notes.trim(),
        });
      }
    }

    try {
      await onSubmitBatch(inputs);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No pudimos guardar los movimientos. Verifica los datos e intenta nuevamente.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar los movimientos en la nube. Verifica los datos e intenta nuevamente.'
          : msg,
      );
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Shared quick defaults strip */}
      <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B645C]">
            Valores rápidos para todos
          </p>
          <button
            type="button"
            onClick={handleApplySharedDefaults}
            disabled={saving || (!sharedAccountId && !sharedDate)}
            className="text-[11px] font-medium text-[#1B4D3E] hover:underline underline-offset-2 disabled:opacity-40 cursor-pointer"
          >
            Aplicar a las {rows.length} filas
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <select
            value={sharedAccountId}
            onChange={(e) => setSharedAccountId(e.target.value)}
            aria-label="Cuenta predeterminada para filas nuevas"
            className="h-9 px-2.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
          >
            <option value="">Cuenta predeterminada (opcional)</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.institution})
              </option>
            ))}
          </select>
          <input
            type="date"
            value={sharedDate}
            onChange={(e) => setSharedDate(e.target.value)}
            aria-label="Fecha predeterminada para filas nuevas"
            className="h-9 px-2.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
          />
        </div>
      </div>

      {/* Rows list */}
      <div className="space-y-3">
        {rows.map((row, index) => {
          const matchingCats =
            row.type === 'income' ? incomeCategories : expenseCategories;

          return (
            <div
              key={row.id}
              className="p-3.5 rounded-xl bg-white border border-[#E5DFD5] space-y-3"
            >
              {/* Row top bar */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-semibold num-tabular text-[#6B645C] bg-[#FAF8F5] border border-[#E5DFD5] rounded-md px-2 py-0.5">
                    #{index + 1}
                  </span>
                  <div className="inline-flex rounded-lg bg-[#FAF8F5] p-0.5 border border-[#E5DFD5]">
                    <button
                      type="button"
                      onClick={() => handleRowTypeChange(row, 'expense')}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                        row.type === 'expense'
                          ? 'bg-white text-[#B91C1C] shadow-xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      Gasto
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRowTypeChange(row, 'income')}
                      className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                        row.type === 'income'
                          ? 'bg-white text-[#166534] shadow-xs'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      Ingreso
                    </button>
                    {canTransfer && (
                      <button
                        type="button"
                        onClick={() => handleRowTypeChange(row, 'transfer')}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1 ${
                          row.type === 'transfer'
                            ? 'bg-white text-[#1B4D3E] shadow-xs'
                            : 'text-[#6B645C] hover:text-[#1C1917]'
                        }`}
                      >
                        <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
                        <span>Traslado</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={saving || rows.length >= MAX_BATCH_ROWS}
                    onClick={() => handleDuplicateRow(row)}
                    title="Duplicar fila"
                    aria-label={`Duplicar movimiento ${index + 1}`}
                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] disabled:opacity-35 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={saving || rows.length <= 1}
                    onClick={() => handleRemoveRow(row.id)}
                    title="Quitar fila"
                    aria-label={`Quitar movimiento ${index + 1}`}
                    className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#6B645C] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/50 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Amount + Description */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                    Monto (COP)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#6B645C]">
                      $
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={row.amountDisplay}
                      onChange={(e) =>
                        updateRow(row.id, {
                          amountDisplay: formatCOPDigits(e.target.value),
                        })
                      }
                      placeholder="0"
                      className="w-full h-9 pl-7 pr-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm font-semibold num-tabular text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    />
                  </div>
                </div>

                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                    Descripción
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.DESCRIPTION_MAX}
                    value={row.description}
                    onChange={(e) =>
                      handleDescriptionChange(row, e.target.value)
                    }
                    placeholder={
                      row.type === 'transfer'
                        ? 'Opcional (ej. Ahorro mensual)'
                        : row.type === 'income'
                          ? 'Ej. Quincena, pago cliente...'
                          : 'Ej. Almuerzo, Uber, D1...'
                    }
                    className="w-full h-9 px-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                  />
                </div>
              </div>

              {/* Category / Accounts + Date */}
              {row.type === 'transfer' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Origen
                    </label>
                    <select
                      value={row.accountId}
                      onChange={(e) =>
                        updateRow(row.id, { accountId: e.target.value })
                      }
                      className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    >
                      <option value="">Elegir...</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Destino
                    </label>
                    <select
                      value={row.toAccountId}
                      onChange={(e) =>
                        updateRow(row.id, { toAccountId: e.target.value })
                      }
                      className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    >
                      <option value="">Elegir...</option>
                      {accounts
                        .filter((a) => a.id !== row.accountId)
                        .map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Fecha
                    </label>
                    <input
                      type="date"
                      value={row.date}
                      onChange={(e) =>
                        updateRow(row.id, { date: e.target.value })
                      }
                      className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Categoría
                    </label>
                    <select
                      value={row.categoryId}
                      onChange={(e) =>
                        updateRow(row.id, { categoryId: e.target.value })
                      }
                      className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    >
                      <option value="">Elegir...</option>
                      {matchingCats.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Cuenta
                    </label>
                    <select
                      value={row.accountId}
                      onChange={(e) =>
                        updateRow(row.id, { accountId: e.target.value })
                      }
                      className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    >
                      <option value="">Sin cuenta</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                      Fecha
                    </label>
                    <input
                      type="date"
                      value={row.date}
                      onChange={(e) =>
                        updateRow(row.id, { date: e.target.value })
                      }
                      className="w-full h-9 px-2.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:bg-white focus:outline-none focus:border-[#1B4D3E]"
                    />
                  </div>
                </div>
              )}

              {row.matchedRuleKeyword && (
                <p className="text-[11px] text-[#1B4D3E] inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>
                    Regla automática aplicada por “{row.matchedRuleKeyword}”
                  </span>
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Add row button */}
      {rows.length < MAX_BATCH_ROWS && (
        <button
          type="button"
          onClick={handleAddRow}
          disabled={saving}
          className="w-full h-10 rounded-xl border border-dashed border-[#CFC6B9] hover:border-[#1B4D3E] hover:bg-[#1B4D3E]/[0.03] text-xs font-medium text-[#1B4D3E] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Agregar otro movimiento ({rows.length}/{MAX_BATCH_ROWS})</span>
        </button>
      )}

      {/* Summary Strip */}
      <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#1C1917]">
          {summary.validCount}{' '}
          {summary.validCount === 1
            ? 'movimiento listo'
            : 'movimientos listos'}
        </span>
        <div className="flex flex-wrap items-center gap-3 num-tabular">
          {summary.totalExpenses > 0 && (
            <span className="text-[#B91C1C] font-medium">
              Gastos: {formatCOP(summary.totalExpenses)}
            </span>
          )}
          {summary.totalIncomes > 0 && (
            <span className="text-[#166534] font-medium">
              Ingresos: {formatCOP(summary.totalIncomes)}
            </span>
          )}
          {summary.totalTransfers > 0 && (
            <span className="text-[#1B4D3E] font-medium">
              Traslados: {formatCOP(summary.totalTransfers)}
            </span>
          )}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#FCA5A5]/60 rounded-lg px-3 py-2"
        >
          {error}
        </p>
      )}

      {/* Action footer */}
      <div className="flex items-center gap-2.5 pt-1">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className="h-11 px-4 rounded-xl border border-[#E5DFD5] text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] transition-colors cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={saving || summary.validCount === 0}
          onClick={() => void handleSubmit()}
          className="flex-1 h-11 px-4 rounded-xl bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Guardando movimientos...</span>
            </>
          ) : (
            <span>
              {summary.validCount <= 1
                ? 'Guardar movimiento'
                : `Guardar ${summary.validCount} movimientos`}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
