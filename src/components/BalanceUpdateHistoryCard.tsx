import {
  ArrowRight,
  Camera,
  ExternalLink,
  History,
  RefreshCw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BalanceUpdateLog, FinancialAccount } from '../types/finance';
import {
  formatCOP,
  formatCryptoQuantity,
  formatCurrencyAmount,
  formatShortDate,
  isLiabilityKind,
  type LiveCryptoVariationItem,
} from '../utils/format';

interface BalanceUpdateHistoryCardProps {
  logs: BalanceUpdateLog[];
  accounts: FinancialAccount[];
  liveCryptoVariations?: LiveCryptoVariationItem[];
  onDeleteLog: (item: BalanceUpdateLog) => Promise<void>;
  onInspectBalanceMovements?: () => void;
}

function formatEntryTime(date: Date | null | undefined): string {
  if (!date) return '';
  return date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function BalanceUpdateHistoryCard({
  logs,
  accounts,
  liveCryptoVariations = [],
  onDeleteLog,
  onInspectBalanceMovements,
}: BalanceUpdateHistoryCardProps) {
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [expanded, setExpanded] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Distinct accounts referenced in logs (plus active accounts) for filter dropdown
  const accountOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const log of logs) {
      if (!map.has(log.accountId)) {
        const live = accounts.find((a) => a.id === log.accountId);
        map.set(
          log.accountId,
          live ? `${live.name} (${live.institution})` : `${log.accountName} (${log.institution})`,
        );
      }
    }
    return Array.from(map.entries()).sort((a, b) =>
      a[1].localeCompare(b[1], 'es-CO'),
    );
  }, [logs, accounts]);

  const effectiveFilter =
    accountFilter === 'all' ||
    accountOptions.some(([id]) => id === accountFilter)
      ? accountFilter
      : 'all';

  const filteredLogs = useMemo(() => {
    if (effectiveFilter === 'all') return logs;
    return logs.filter((l) => l.accountId === effectiveFilter);
  }, [logs, effectiveFilter]);

  const stats = useMemo(() => {
    let netDeltaCOP = 0;
    let linkedMovements = 0;
    let fromScreenshot = 0;
    for (const item of filteredLogs) {
      // Net economic impact: for liabilities, lower debt is positive
      netDeltaCOP += isLiabilityKind(item.accountKind)
        ? -item.deltaCOP
        : item.deltaCOP;
      if (item.linkedTransactionId) linkedMovements += 1;
      if (item.source === 'screenshot') fromScreenshot += 1;
    }
    return {
      total: filteredLogs.length,
      netDeltaCOP,
      linkedMovements,
      fromScreenshot,
    };
  }, [filteredLogs]);

  const visibleLogs = expanded ? filteredLogs : filteredLogs.slice(0, 6);

  const handleDelete = async (item: BalanceUpdateLog) => {
    setDeletingId(item.id);
    try {
      await onDeleteLog(item);
    } catch {
      // Handled upstream via error toast
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      aria-label="Seguimiento de actualizaciones de saldo"
      className="surface-card rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-[#EFEAE1] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-[#6B645C]">
            <History className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
            <span>Historial de conciliación</span>
          </div>
          <h2 className="font-editorial text-xl font-medium text-[#1C1917]">
            Seguimiento de actualizaciones de saldo
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {accountOptions.length > 1 && (
            <select
              aria-label="Filtrar historial por cuenta"
              value={effectiveFilter}
              onChange={(e) => {
                setAccountFilter(e.target.value);
                setExpanded(false);
              }}
              className="h-9 px-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
            >
              <option value="all">Todas las cuentas ({logs.length})</option>
              {accountOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}

          {stats.linkedMovements > 0 && onInspectBalanceMovements && (
            <button
              type="button"
              onClick={onInspectBalanceMovements}
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#E5DFD5] bg-white hover:bg-[#FAF8F5] text-xs font-medium text-[#1B4D3E] transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Ver #Ajuste-saldo</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {liveCryptoVariations.length > 0 && (
        <div className="px-6 py-3.5 bg-[#FAF8F5] border-b border-[#EFEAE1] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1C1917]">
              Variación cripto en vivo (
              {liveCryptoVariations.map((v) => v.symbol).join(', ')})
            </p>
            <p className="text-xs text-[#6B645C] mt-0.5">
              Solo visual en Binance · no genera registros en Movimientos.
            </p>
          </div>
          <p
            className={`num-tabular text-sm font-semibold whitespace-nowrap shrink-0 ${
              liveCryptoVariations.reduce((s, v) => s + v.deltaCOP, 0) >= 0
                ? 'text-[#166534]'
                : 'text-[#B91C1C]'
            }`}
          >
            {formatCOP(
              liveCryptoVariations.reduce((s, v) => s + v.deltaCOP, 0),
              { showSign: true },
            )}
          </p>
        </div>
      )}

      {filteredLogs.length === 0 ? (
        <div className="px-6 py-8 text-center space-y-2">
          <p className="text-sm font-medium text-[#1C1917]">
            Aún no hay actualizaciones de saldo registradas
          </p>
          <p className="text-xs text-[#6B645C] max-w-md mx-auto leading-relaxed">
            Cada vez que actualices el saldo de una cuenta manualmente o subiendo una captura de pantalla, aquí quedará el seguimiento cronológico con el saldo anterior, el nuevo saldo y el movimiento generado.
          </p>
        </div>
      ) : (
        <>
          {/* Compact Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EFEAE1] bg-[#FAF8F5]/60 border-b border-[#EFEAE1]">
            <div className="px-6 py-3.5">
              <p className="text-[11px] text-[#6B645C]">Actualizaciones</p>
              <p className="num-tabular text-base font-semibold text-[#1C1917] mt-0.5">
                {stats.total}{' '}
                <span className="text-xs font-normal text-[#6B645C]">
                  ({stats.fromScreenshot} por captura)
                </span>
              </p>
            </div>
            <div className="px-6 py-3.5">
              <p className="text-[11px] text-[#6B645C]">
                Variación neta acumulada
              </p>
              <p
                className={`num-tabular text-base font-semibold mt-0.5 ${
                  stats.netDeltaCOP > 0
                    ? 'text-[#166534]'
                    : stats.netDeltaCOP < 0
                      ? 'text-[#B91C1C]'
                      : 'text-[#1C1917]'
                }`}
              >
                {formatCOP(stats.netDeltaCOP, {
                  showSign: stats.netDeltaCOP !== 0,
                })}
              </p>
            </div>
            <div className="px-6 py-3.5">
              <p className="text-[11px] text-[#6B645C]">
                Movimientos generados
              </p>
              <p className="num-tabular text-base font-semibold text-[#1C1917] mt-0.5">
                {stats.linkedMovements}{' '}
                <span className="text-xs font-normal text-[#6B645C]">
                  en Movimientos
                </span>
              </p>
            </div>
          </div>

          {/* Timeline List */}
          <ul className="divide-y divide-[#EFEAE1]">
            {visibleLogs.map((item) => {
              const isLiability = isLiabilityKind(item.accountKind);
              const isCryptoWithQty =
                Boolean(item.cryptoSymbol) &&
                (item.previousCryptoQuantity !== 0 ||
                  item.newCryptoQuantity !== 0);
              const isPositiveEconomic = isLiability
                ? item.deltaCOP < 0
                : item.deltaCOP > 0;
              const isNegativeEconomic = isLiability
                ? item.deltaCOP > 0
                : item.deltaCOP < 0;
              const timeStr = formatEntryTime(item.createdAt);

              return (
                <li
                  key={item.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF8F5]/60 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-sm font-medium text-[#1C1917]">
                        {item.accountName}
                      </span>
                      <span className="text-xs text-[#6B645C]">
                        · {item.institution}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#F3EFE8] text-[#57534E]">
                        {item.source === 'screenshot' ? (
                          <>
                            <Camera className="w-3 h-3" aria-hidden="true" />
                            <span>Captura</span>
                          </>
                        ) : item.source === 'interest' ? (
                          <>
                            <TrendingUp
                              className="w-3 h-3 text-[#166534]"
                              aria-hidden="true"
                            />
                            <span className="text-[#166534]">Interés E.A.</span>
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-3 h-3" aria-hidden="true" />
                            <span>Manual</span>
                          </>
                        )}
                      </span>
                      {item.linkedTransactionId && (
                        <button
                          type="button"
                          onClick={onInspectBalanceMovements}
                          disabled={!onInspectBalanceMovements}
                          className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md border transition-colors ${
                            isPositiveEconomic
                              ? 'bg-[#166534]/[0.06] border-[#166534]/20 text-[#166534]'
                              : 'bg-[#B91C1C]/[0.06] border-[#B91C1C]/20 text-[#B91C1C]'
                          } ${onInspectBalanceMovements ? 'cursor-pointer hover:opacity-80' : ''}`}
                        >
                          <span>
                            {isPositiveEconomic
                              ? 'Ingreso registrado'
                              : 'Gasto registrado'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6B645C]">
                      <span className="num-tabular">
                        {formatShortDate(item.date)}
                        {timeStr ? ` · ${timeStr}` : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5 num-tabular">
                        <span>
                          {isCryptoWithQty
                            ? `${formatCryptoQuantity(item.previousCryptoQuantity)} ${item.cryptoSymbol}`
                            : formatCurrencyAmount(
                                item.previousBalance,
                                item.currency,
                              )}
                        </span>
                        <ArrowRight
                          className="w-3 h-3 text-[#8C847A]"
                          aria-hidden="true"
                        />
                        <strong className="font-semibold text-[#1C1917]">
                          {isCryptoWithQty
                            ? `${formatCryptoQuantity(item.newCryptoQuantity)} ${item.cryptoSymbol}`
                            : formatCurrencyAmount(
                                item.newBalance,
                                item.currency,
                              )}
                        </strong>
                      </span>
                    </div>

                    {item.notes && (
                      <p className="text-xs text-[#6B645C] italic">
                        “{item.notes}”
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-left sm:text-right">
                      <p
                        className={`num-tabular text-sm font-semibold ${
                          isPositiveEconomic
                            ? 'text-[#166534]'
                            : isNegativeEconomic
                              ? 'text-[#B91C1C]'
                              : 'text-[#6B645C]'
                        }`}
                      >
                        {item.deltaCOP === 0
                          ? 'Sin cambio'
                          : `${item.deltaCOP > 0 ? '+' : '−'}${formatCOP(Math.abs(item.deltaCOP))}`}
                      </p>
                      {item.currency === 'USD' && item.delta !== 0 && (
                        <p className="num-tabular text-[11px] text-[#6B645C]">
                          {item.delta > 0 ? '+' : '−'}
                          {formatCurrencyAmount(Math.abs(item.delta), 'USD')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDelete(item)}
                      disabled={deletingId === item.id}
                      title="Quitar registro del historial"
                      aria-label={`Eliminar registro de historial de ${item.accountName}`}
                      className="h-8 w-8 inline-flex items-center justify-center rounded-md text-[#8C847A] hover:text-[#B91C1C] hover:bg-[#B91C1C]/8 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {filteredLogs.length > 6 && (
            <div className="px-6 py-3.5 border-t border-[#EFEAE1] text-center">
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
              >
                {expanded
                  ? 'Mostrar menos'
                  : `Ver historial completo (${filteredLogs.length} registros)`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
