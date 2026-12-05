import {
  Check,
  Copy,
  HandCoins,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Receivable } from '../types/finance';
import {
  formatCOP,
  formatShortDate,
  getTodayDateKey,
} from '../utils/format';

type ReceivableFilter = 'pending' | 'settled' | 'all';

interface ReceivablesPanelProps {
  receivables: Receivable[];
  loading: boolean;
  onOpenNewReceivable: () => void;
  onEditReceivable: (item: Receivable) => void;
  onOpenCollectionModal: (item: Receivable) => void;
  onRequestDeleteReceivable: (item: Receivable) => void;
  onShowToast: (text: string, tone?: 'neutral' | 'error') => void;
}

export function ReceivablesPanel({
  receivables,
  loading,
  onOpenNewReceivable,
  onEditReceivable,
  onOpenCollectionModal,
  onRequestDeleteReceivable,
  onShowToast,
}: ReceivablesPanelProps) {
  const [filter, setFilter] = useState<ReceivableFilter>('pending');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const todayKey = getTodayDateKey();

  const metrics = useMemo(() => {
    let totalPendingCOP = 0;
    let totalCollectedCOP = 0;
    let pendingCount = 0;
    let settledCount = 0;
    const pendingPeople = new Map<string, number>();

    for (const item of receivables) {
      totalCollectedCOP += item.collectedAmount;
      const remaining = Math.max(0, item.totalAmount - item.collectedAmount);
      if (item.status === 'pending' && remaining > 0) {
        totalPendingCOP += remaining;
        pendingCount += 1;
        const key = item.personName.trim();
        pendingPeople.set(key, (pendingPeople.get(key) ?? 0) + remaining);
      } else {
        settledCount += 1;
      }
    }

    const byPerson = Array.from(pendingPeople.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount);

    return {
      totalPendingCOP,
      totalCollectedCOP,
      pendingCount,
      settledCount,
      byPerson,
    };
  }, [receivables]);

  const filteredList = useMemo(() => {
    if (filter === 'all') return receivables;
    return receivables.filter((r) => r.status === filter);
  }, [receivables, filter]);

  const handleCopyReminder = async (item: Receivable) => {
    const remaining = Math.max(0, item.totalAmount - item.collectedAmount);
    const amountStr = formatCOP(remaining, { unmask: true });
    const text = `Hola ${item.personName}, te recuerdo con cariño el saldo pendiente de ${amountStr} por "${item.title}". Cuando puedas me avisas, ¡gracias!`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      onShowToast('Mensaje de recordatorio copiado al portapapeles.');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onShowToast('No se pudo copiar el mensaje.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[0, 1, 2].map((s) => (
            <div key={s} className="surface-card rounded-xl p-5 h-24" />
          ))}
        </div>
        <div className="surface-card rounded-xl p-5 h-44" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B645C]">
            Pendiente por cobrar
          </p>
          <p className="num-tabular text-2xl font-semibold text-[#1B4D3E] mt-1.5">
            {formatCOP(metrics.totalPendingCOP)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1">
            {metrics.pendingCount}{' '}
            {metrics.pendingCount === 1 ? 'cobro activo' : 'cobros activos'} ·{' '}
            {metrics.byPerson.length}{' '}
            {metrics.byPerson.length === 1 ? 'persona' : 'personas'}
          </p>
        </div>

        <div className="surface-card rounded-xl p-5">
          <p className="text-xs font-medium text-[#6B645C]">Total recuperado</p>
          <p className="num-tabular text-2xl font-semibold text-[#166534] mt-1.5">
            {formatCOP(metrics.totalCollectedCOP)}
          </p>
          <p className="text-xs text-[#6B645C] mt-1">
            {metrics.settledCount}{' '}
            {metrics.settledCount === 1 ? 'cuenta saldada' : 'cuentas saldadas'}
          </p>
        </div>

        <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[#6B645C]">
              ¿Dividiste una salida o prestaste plata?
            </p>
            <p className="text-xs text-[#8C847A] mt-0.5">
              Divide cuentas entre amigos o lleva el control de préstamos sin olvidarlo.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewReceivable}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Registrar cobro / gasto compartido</span>
          </button>
        </div>
      </div>

      {/* Per-Person Balances Summary */}
      {metrics.byPerson.length > 0 && (
        <div className="surface-card rounded-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#1B4D3E]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Resumen por persona
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {metrics.byPerson.map((person) => (
              <div
                key={person.name}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#FAF8F5] border border-[#EFEAE1] text-xs"
              >
                <span className="font-medium text-[#1C1917] truncate pr-2">
                  {person.name}
                </span>
                <span className="num-tabular font-semibold text-[#1B4D3E] shrink-0">
                  {formatCOP(person.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg text-xs">
          {(
            [
              { id: 'pending', label: `Pendientes (${metrics.pendingCount})` },
              { id: 'settled', label: `Saldados (${metrics.settledCount})` },
              { id: 'all', label: `Todos (${receivables.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#1B4D3E] shadow-2xs'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Receivables List */}
      {filteredList.length === 0 ? (
        <div className="surface-card rounded-xl p-10 text-center space-y-3">
          <p className="font-editorial text-xl font-medium text-[#1C1917]">
            {receivables.length === 0
              ? 'Nadie te debe dinero registrado aún'
              : 'No hay registros en esta vista'}
          </p>
          <p className="text-sm text-[#6B645C] max-w-md mx-auto">
            Registra préstamos personales o divide una cuenta de restaurante, viaje o arriendo compartido para saber quién falta por pagarte.
          </p>
          {receivables.length === 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onOpenNewReceivable}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Registrar primer cobro</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredList.map((item) => {
            const remaining = Math.max(0, item.totalAmount - item.collectedAmount);
            const pct =
              item.totalAmount > 0
                ? Math.min(
                    100,
                    Math.round((item.collectedAmount / item.totalAmount) * 100),
                  )
                : 0;
            const isOverdue =
              item.status === 'pending' &&
              item.dueDate.length === 10 &&
              item.dueDate < todayKey;

            return (
              <div
                key={item.id}
                className="surface-card rounded-xl p-5 space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B645C] mb-1">
                      <span className="font-semibold text-[#1C1917]">
                        {item.personName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.kind === 'shared_expense'
                          ? 'Gasto compartido'
                          : 'Préstamo personal'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatShortDate(item.date)}</span>
                      {item.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isOverdue
                                ? 'text-[#B91C1C] font-medium'
                                : 'text-[#6B645C]'
                            }
                          >
                            {isOverdue ? 'Vencido ' : 'Acordado '}
                            {formatShortDate(item.dueDate)}
                          </span>
                        </>
                      )}
                    </div>

                    <h4 className="text-base font-semibold text-[#1C1917]">
                      {item.title}
                    </h4>
                    {item.notes && (
                      <p className="text-xs text-[#6B645C] mt-1">{item.notes}</p>
                    )}
                  </div>

                  <div className="sm:text-right shrink-0">
                    <p className="text-[11px] text-[#8C847A]">
                      {item.status === 'settled'
                        ? 'Cobrado en su totalidad'
                        : 'Pendiente por cobrar'}
                    </p>
                    <p
                      className={`num-tabular text-xl font-semibold ${
                        item.status === 'settled'
                          ? 'text-[#166534]'
                          : 'text-[#1B4D3E]'
                      }`}
                    >
                      {item.status === 'settled'
                        ? formatCOP(item.totalAmount)
                        : formatCOP(remaining)}
                    </p>
                    {item.collectedAmount > 0 && item.status === 'pending' && (
                      <p className="text-[11px] text-[#6B645C] num-tabular">
                        Abonado {formatCOP(item.collectedAmount)} de{' '}
                        {formatCOP(item.totalAmount)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-[#EFEAE1] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1B4D3E] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-[#6B645C] num-tabular">
                    {pct}% recuperado
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {item.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopyReminder(item);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#166534]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Recordar</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenCollectionModal(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
                        >
                          <HandCoins className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Registrar abono</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => onEditReceivable(item)}
                      aria-label={`Editar cobro de ${item.personName}`}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteReceivable(item)}
                      aria-label={`Eliminar cobro de ${item.personName}`}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-[#8C847A] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
