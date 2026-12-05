import {
  ArrowRight,
  Check,
  Coins,
  Loader2,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import {
  DEFAULT_USD_TO_COP_RATE,
  SCHEMA_LIMITS,
  type FinancialAccount,
} from '../types/finance';
import type { ParsedBalanceUpdate } from '../types/screenshot';
import {
  formatCOP,
  formatCOPDigits,
  formatCryptoQuantity,
  formatCurrencyAmount,
  isLiabilityKind,
  isLiveCryptoAccount,
  parseCOPInput,
  resolveAccountLiveValuation,
  toCOP,
} from '../utils/format';

export interface BalanceUpdateApplicationItem {
  account: FinancialAccount;
  nextBalance: number;
  nextYieldEarned?: number;
  nextCryptoQuantity?: number;
  recordAsMovement: boolean;
  notes?: string;
}

interface EditableBalanceRow {
  rowKey: string;
  selected: boolean;
  accountId: string;
  detectedAccountName: string;
  detectedEntity: string;
  balanceInput: string;
  yieldInput: string;
  cryptoQtyInput: string;
  hasDetectedYield: boolean;
  notes: string;
}

interface BalanceUpdateCaptureCardProps {
  detectedUpdates: ParsedBalanceUpdate[];
  accounts: FinancialAccount[];
  usdToCopRate?: number;
  binancePrices?: BinancePriceMap;
  busy: boolean;
  onApply: (items: BalanceUpdateApplicationItem[]) => Promise<void>;
  onSwitchToMovement: () => void;
}

function parseFlexibleNumber(raw: string, isCOP: boolean): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (isCOP) {
    const digitsOnly = trimmed.replace(/\D/g, '');
    if (!digitsOnly) return null;
    return parseCOPInput(digitsOnly);
  }
  const normalized = trimmed.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  if (!normalized) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function formatInitialBalanceInput(
  update: ParsedBalanceUpdate,
  matchedAccount: FinancialAccount | undefined,
): string {
  const isCOP = (matchedAccount?.currency ?? update.currency) === 'COP';
  if (isCOP) {
    return formatCOPDigits(String(Math.round(update.balance)));
  }
  return String(Math.round(update.balance * 100) / 100);
}

export function BalanceUpdateCaptureCard({
  detectedUpdates,
  accounts,
  usdToCopRate = DEFAULT_USD_TO_COP_RATE,
  binancePrices = {},
  busy,
  onApply,
  onSwitchToMovement,
}: BalanceUpdateCaptureCardProps) {
  const [rows, setRows] = useState<EditableBalanceRow[]>([]);
  const [recordAsMovement, setRecordAsMovement] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const mapped: EditableBalanceRow[] = detectedUpdates.map((item, idx) => {
      const matched = accounts.find((a) => a.id === item.accountId);
      const isCOP = (matched?.currency ?? item.currency) === 'COP';
      return {
        rowKey: `${item.accountId || 'unmatched'}-${idx}`,
        selected: true,
        accountId: matched?.id ?? '',
        detectedAccountName: item.detectedAccountName,
        detectedEntity: item.detectedEntity,
        balanceInput: formatInitialBalanceInput(item, matched),
        yieldInput:
          item.yieldEarned !== undefined && item.yieldEarned > 0
            ? isCOP
              ? formatCOPDigits(String(Math.round(item.yieldEarned)))
              : String(item.yieldEarned)
            : '',
        cryptoQtyInput:
          item.cryptoQuantity !== undefined && item.cryptoQuantity > 0
            ? String(item.cryptoQuantity)
            : '',
        hasDetectedYield:
          item.yieldEarned !== undefined && item.yieldEarned > 0,
        notes: item.notes,
      };
    });
    setRows(mapped);
    setLocalError(null);
  }, [detectedUpdates, accounts]);

  const updateRow = (
    rowKey: string,
    patch: Partial<EditableBalanceRow>,
  ) => {
    setLocalError(null);
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r)),
    );
  };

  const handleAccountSelect = (rowKey: string, nextAccountId: string) => {
    const nextAcc = accounts.find((a) => a.id === nextAccountId);
    setLocalError(null);
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowKey !== rowKey) return r;
        const currentAcc = accounts.find((a) => a.id === r.accountId);
        // Reformat balance input if switching between COP and USD
        let nextBal = r.balanceInput;
        if (nextAcc && currentAcc && nextAcc.currency !== currentAcc.currency) {
          const parsed = parseFlexibleNumber(
            r.balanceInput,
            currentAcc.currency === 'COP',
          );
          if (parsed !== null) {
            nextBal =
              nextAcc.currency === 'COP'
                ? formatCOPDigits(String(Math.round(parsed)))
                : String(parsed);
          }
        }
        return {
          ...r,
          accountId: nextAccountId,
          balanceInput: nextBal,
        };
      }),
    );
  };

  const selectedRows = rows.filter((r) => r.selected);

  const handleApplyClick = async () => {
    setLocalError(null);
    if (selectedRows.length === 0) {
      setLocalError('Selecciona al menos una cuenta para actualizar.');
      return;
    }

    const payload: BalanceUpdateApplicationItem[] = [];
    const seenAccountIds = new Set<string>();

    for (let i = 0; i < selectedRows.length; i += 1) {
      const row = selectedRows[i];
      const account = accounts.find((a) => a.id === row.accountId);
      if (!account) {
        setLocalError(
          `Elige qué cuenta de Kaudal corresponde a "${row.detectedAccountName}".`,
        );
        return;
      }
      if (seenAccountIds.has(account.id)) {
        setLocalError(
          `La cuenta "${account.name}" está seleccionada dos veces. Deja solo una fila para esa cuenta.`,
        );
        return;
      }
      seenAccountIds.add(account.id);

      const isCryptoLive = isLiveCryptoAccount(account);
      const isCOP = account.currency === 'COP';

      const parsedBalance = parseFlexibleNumber(row.balanceInput, isCOP);
      const parsedCryptoQty = row.cryptoQtyInput.trim()
        ? parseFlexibleNumber(row.cryptoQtyInput, false)
        : undefined;

      if (isCryptoLive && parsedCryptoQty !== undefined && parsedCryptoQty !== null) {
        const liveVal = resolveAccountLiveValuation(
          account,
          usdToCopRate,
          binancePrices,
        );
        const computedUsd =
          liveVal.unitPriceUSD && liveVal.unitPriceUSD > 0
            ? Math.round(parsedCryptoQty * liveVal.unitPriceUSD * 100) / 100
            : (parsedBalance ?? account.balance);
        payload.push({
          account,
          nextBalance: computedUsd,
          nextCryptoQuantity: parsedCryptoQty,
          recordAsMovement: false,
          notes: row.notes || undefined,
        });
        continue;
      }

      if (parsedBalance === null || parsedBalance > SCHEMA_LIMITS.AMOUNT_MAX) {
        setLocalError(`Ingresa un saldo válido para "${account.name}".`);
        return;
      }

      let nextYieldEarned: number | undefined;
      if (row.yieldInput.trim()) {
        const parsedYield = parseFlexibleNumber(row.yieldInput, isCOP);
        if (parsedYield === null || parsedYield > SCHEMA_LIMITS.AMOUNT_MAX) {
          setLocalError(
            `Ingresa un valor de rendimientos válido para "${account.name}".`,
          );
          return;
        }
        nextYieldEarned = parsedYield;
      }

      payload.push({
        account,
        nextBalance: parsedBalance,
        ...(nextYieldEarned !== undefined ? { nextYieldEarned } : {}),
        recordAsMovement: account.kind === 'crypto' ? false : recordAsMovement,
        notes: row.notes || undefined,
      });
    }

    try {
      await onApply(payload);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No pudimos actualizar el saldo. Intenta nuevamente.';
      setLocalError(
        msg.startsWith('{')
          ? 'No pudimos actualizar el saldo en la nube. Verifica los datos e intenta nuevamente.'
          : msg,
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-[#1B4D3E]/[0.06] border border-[#1B4D3E]/25 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#1B4D3E]">
            <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold">
              Actualización de saldo lista para aplicar
            </h3>
          </div>
          <span className="text-[11px] font-medium text-[#1B4D3E] bg-white px-2 py-0.5 rounded-md border border-[#1B4D3E]/20">
            {rows.length} {rows.length === 1 ? 'cuenta' : 'cuentas'}
          </span>
        </div>
        <p className="text-xs text-[#6B645C] leading-relaxed">
          Detectamos una pantalla de saldo actual. Verifica la cuenta y el nuevo monto: si hay diferencia (+ o −), se registrará automáticamente como movimiento y quedará en tu historial de actualizaciones.
        </p>
      </div>

      {accounts.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] text-xs text-[#6B645C] leading-relaxed">
          Aún no tienes cuentas creadas en Kaudal. Crea primero tu cuenta en la sección{' '}
          <span className="font-medium text-[#1C1917]">Cuentas</span> para poder actualizar su saldo desde capturas.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const matchedAcc = accounts.find((a) => a.id === row.accountId);
            const isCOP = (matchedAcc?.currency ?? 'COP') === 'COP';
            const isCryptoLive = matchedAcc ? isLiveCryptoAccount(matchedAcc) : false;
            const parsedNext = parseFlexibleNumber(row.balanceInput, isCOP);
            const parsedCryptoNext = row.cryptoQtyInput.trim()
              ? parseFlexibleNumber(row.cryptoQtyInput, false)
              : null;

            const delta =
              matchedAcc && parsedNext !== null && !isCryptoLive
                ? parsedNext - matchedAcc.balance
                : null;
            const cryptoDelta =
              matchedAcc && isCryptoLive && parsedCryptoNext !== null
                ? parsedCryptoNext - (matchedAcc.cryptoQuantity ?? 0)
                : null;

            return (
              <div
                key={row.rowKey}
                className={`p-4 rounded-xl border transition-colors space-y-3 ${
                  row.selected
                    ? 'bg-[#FAF8F5] border-[#D8D0C4]'
                    : 'bg-[#FAF8F5]/40 border-[#E5DFD5] opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                    {rows.length > 1 && (
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          updateRow(row.rowKey, { selected: e.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 rounded accent-[#1B4D3E] cursor-pointer"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#1C1917] truncate">
                        {row.detectedAccountName}
                      </p>
                      {(row.detectedEntity || row.notes) && (
                        <p className="text-[11px] text-[#6B645C] truncate mt-0.5">
                          {[row.detectedEntity, row.notes].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </label>

                  {matchedAcc && delta !== null && (
                    <span
                      className={`text-[11px] font-medium num-tabular px-2 py-0.5 rounded-md shrink-0 ${
                        delta === 0
                          ? 'bg-white text-[#6B645C] border border-[#E5DFD5]'
                          : (isLiabilityKind(matchedAcc.kind) ? delta < 0 : delta > 0)
                            ? 'bg-[#166534]/10 text-[#166534]'
                            : 'bg-[#B45309]/10 text-[#B45309]'
                      }`}
                    >
                      {delta === 0
                        ? 'Sin cambio'
                        : `${delta > 0 ? '+' : '−'}${
                            isCOP
                              ? formatCOP(Math.abs(delta))
                              : formatCurrencyAmount(Math.abs(delta), matchedAcc.currency)
                          }`}
                    </span>
                  )}

                  {matchedAcc && cryptoDelta !== null && matchedAcc.cryptoSymbol && (
                    <span className="text-[11px] font-medium num-tabular px-2 py-0.5 rounded-md shrink-0 bg-[#1B4D3E]/10 text-[#1B4D3E]">
                      {cryptoDelta === 0
                        ? 'Sin cambio'
                        : `${cryptoDelta > 0 ? '+' : '−'}${formatCryptoQuantity(
                            Math.abs(cryptoDelta),
                          )} ${matchedAcc.cryptoSymbol}`}
                    </span>
                  )}
                </div>

                {/* Target account selector */}
                <div>
                  <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                    Cuenta en Kaudal
                  </label>
                  <select
                    value={row.accountId}
                    disabled={!row.selected || busy}
                    onChange={(e) =>
                      handleAccountSelect(row.rowKey, e.target.value)
                    }
                    className="w-full h-10 px-3 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                  >
                    <option value="">Selecciona una cuenta...</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.institution}) · Actual:{' '}
                        {isLiveCryptoAccount(acc) && acc.cryptoSymbol
                          ? `${formatCryptoQuantity(acc.cryptoQuantity ?? 0)} ${acc.cryptoSymbol}`
                          : formatCurrencyAmount(acc.balance, acc.currency)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Current -> New balance comparison */}
                {matchedAcc && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-[11px] text-[#6B645C] bg-white/80 border border-[#EAE4DA] rounded-lg px-3 py-2">
                      <Wallet className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" />
                      <span>
                        Actual:{' '}
                        <strong className="num-tabular text-[#1C1917]">
                          {isCryptoLive && matchedAcc.cryptoSymbol
                            ? `${formatCryptoQuantity(matchedAcc.cryptoQuantity ?? 0)} ${matchedAcc.cryptoSymbol}`
                            : formatCurrencyAmount(matchedAcc.balance, matchedAcc.currency)}
                        </strong>
                      </span>
                      <ArrowRight className="w-3 h-3 shrink-0" />
                      <span>
                        Nuevo:{' '}
                        <strong className="num-tabular text-[#1B4D3E]">
                          {isCryptoLive && matchedAcc.cryptoSymbol && parsedCryptoNext !== null
                            ? `${formatCryptoQuantity(parsedCryptoNext)} ${matchedAcc.cryptoSymbol}`
                            : parsedNext !== null
                              ? formatCurrencyAmount(parsedNext, matchedAcc.currency)
                              : '—'}
                        </strong>
                      </span>
                    </div>

                    {recordAsMovement && matchedAcc.kind !== 'crypto' && (() => {
                      let deltaCOP = 0;
                      if (isCryptoLive && parsedCryptoNext !== null) {
                        const liveVal = resolveAccountLiveValuation(
                          matchedAcc,
                          usdToCopRate,
                          binancePrices,
                        );
                        if (liveVal.unitPriceUSD && liveVal.unitPriceUSD > 0) {
                          const nextValCOP = toCOP(
                            parsedCryptoNext * liveVal.unitPriceUSD,
                            'USD',
                            usdToCopRate,
                          );
                          deltaCOP = Math.round(nextValCOP - liveVal.valueCOP);
                        }
                      } else if (delta !== null && delta !== 0) {
                        deltaCOP = Math.round(
                          toCOP(
                            parsedNext ?? matchedAcc.balance,
                            matchedAcc.currency,
                            usdToCopRate,
                          ) -
                            toCOP(
                              matchedAcc.balance,
                              matchedAcc.currency,
                              usdToCopRate,
                            ),
                        );
                      }
                      if (deltaCOP === 0) return null;
                      const isIncome = isLiabilityKind(matchedAcc.kind)
                        ? deltaCOP < 0
                        : deltaCOP > 0;
                      return (
                        <p
                          className={`text-[11px] font-medium px-2.5 py-1.5 rounded-lg border ${
                            isIncome
                              ? 'bg-[#166534]/[0.06] border-[#166534]/20 text-[#166534]'
                              : 'bg-[#B91C1C]/[0.06] border-[#B91C1C]/20 text-[#B91C1C]'
                          }`}
                        >
                          Creará un{' '}
                          <span className="font-semibold">
                            {isIncome ? 'ingreso' : 'gasto'}
                          </span>{' '}
                          automático por{' '}
                          <span className="num-tabular font-semibold">
                            {formatCOP(Math.abs(deltaCOP))}
                          </span>{' '}
                          en Movimientos.
                        </p>
                      );
                    })()}
                  </div>
                )}

                {/* Editable new balance (or crypto quantity) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {isCryptoLive && matchedAcc?.cryptoSymbol ? (
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        Nueva cantidad ({matchedAcc.cryptoSymbol})
                      </label>
                      <div className="relative">
                        <Coins className="w-4 h-4 text-[#6B645C] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!row.selected || busy}
                          value={row.cryptoQtyInput}
                          onChange={(e) =>
                            updateRow(row.rowKey, {
                              cryptoQtyInput: e.target.value,
                            })
                          }
                          placeholder="0.0000"
                          className="w-full h-10 pl-9 pr-3 bg-white border border-[#E5DFD5] rounded-lg text-sm font-medium num-tabular text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                        />
                      </div>
                    </div>
                  ) : (
                    <div
                      className={
                        matchedAcc?.kind === 'savings_box' || row.hasDetectedYield
                          ? ''
                          : 'sm:col-span-2'
                      }
                    >
                      <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                        {matchedAcc && isLiabilityKind(matchedAcc.kind)
                          ? `Nuevo saldo adeudado (${matchedAcc.currency})`
                          : `Nuevo saldo (${matchedAcc?.currency ?? 'COP'})`}
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#6B645C]">
                          {isCOP ? '$' : 'US$'}
                        </span>
                        <input
                          type="text"
                          inputMode={isCOP ? 'numeric' : 'decimal'}
                          disabled={!row.selected || busy}
                          value={row.balanceInput}
                          onChange={(e) =>
                            updateRow(row.rowKey, {
                              balanceInput: isCOP
                                ? formatCOPDigits(e.target.value)
                                : e.target.value,
                            })
                          }
                          placeholder="0"
                          className="w-full h-10 pl-10 pr-3 bg-white border border-[#E5DFD5] rounded-lg text-sm font-semibold num-tabular text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                        />
                      </div>
                    </div>
                  )}

                  {!isCryptoLive &&
                    (matchedAcc?.kind === 'savings_box' || row.hasDetectedYield) && (
                      <div>
                        <label className="block text-[11px] font-medium text-[#6B645C] mb-1">
                          Rendimientos ganados (opc.)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#6B645C]">
                            {isCOP ? '$' : 'US$'}
                          </span>
                          <input
                            type="text"
                            inputMode={isCOP ? 'numeric' : 'decimal'}
                            disabled={!row.selected || busy}
                            value={row.yieldInput}
                            onChange={(e) =>
                              updateRow(row.rowKey, {
                                yieldInput: isCOP
                                  ? formatCOPDigits(e.target.value)
                                  : e.target.value,
                              })
                            }
                            placeholder="Sin cambio"
                            className="w-full h-10 pl-10 pr-3 bg-white border border-[#E5DFD5] rounded-lg text-sm num-tabular text-[#1C1917] focus:outline-none focus:border-[#1B4D3E]"
                          />
                        </div>
                      </div>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {accounts.length > 0 && (
        <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] cursor-pointer">
          <input
            type="checkbox"
            checked={recordAsMovement}
            disabled={busy}
            onChange={(e) => setRecordAsMovement(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[#1B4D3E] cursor-pointer shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#1C1917]">
              Registrar la diferencia como movimiento automático
            </p>
            <p className="text-[11px] text-[#6B645C] mt-0.5 leading-relaxed">
              Aplica a cuentas bancarias, cajitas y CDTs (etiqueta #Ajuste-saldo). Las variaciones de cripto solo se ven en el portafolio y no se registran en Movimientos.
            </p>
          </div>
        </label>
      )}

      {localError && (
        <p
          role="alert"
          className="text-xs font-medium text-[#B91C1C] bg-[#FEE2E2]/60 border border-[#FCA5A5]/60 rounded-lg px-3 py-2"
        >
          {localError}
        </p>
      )}

      <div className="pt-2 space-y-2.5">
        {accounts.length > 0 && (
          <button
            type="button"
            disabled={busy || selectedRows.length === 0}
            onClick={() => void handleApplyClick()}
            className="w-full h-11 px-4 rounded-xl bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Actualizando saldo...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>
                  {selectedRows.length === 1
                    ? 'Actualizar saldo ahora'
                    : `Actualizar ${selectedRows.length} saldos ahora`}
                </span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={onSwitchToMovement}
          className="w-full py-2 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] transition-colors cursor-pointer"
        >
          No es actualización de saldo · Registrar como movimiento manual
        </button>
      </div>
    </div>
  );
}
