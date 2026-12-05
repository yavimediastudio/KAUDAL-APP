import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import {
  ACCOUNT_KIND_MAP,
  SCHEMA_LIMITS,
  type FinancialAccount,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  formatCryptoQuantity,
  formatCryptoQuantityInput,
  formatCryptoUnitPriceUSD,
  formatCurrencyAmount,
  formatPercentChange24h,
  formatUSD,
  isLiabilityKind,
  isLiveCryptoAccount,
  parseCOPInput,
  parseCryptoQuantityInput,
  parseUSDInput,
  resolveAccountLiveValuation,
  sanitizeCryptoQuantityInput,
  sanitizeUSDInput,
  toCOP,
} from '../utils/format';
import { EntityLogoBadge } from './EntityLogoBadge';

export interface BalanceAdjustOptions {
  recordAsMovement: boolean;
  notes: string;
}

interface BalanceAdjustModalProps {
  account: FinancialAccount | null;
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  onClose: () => void;
  onSaveBalance: (
    account: FinancialAccount,
    nextBalance: number,
    nextYieldEarned?: number,
    nextCryptoQuantity?: number,
    options?: BalanceAdjustOptions,
  ) => Promise<void>;
}

export function BalanceAdjustModal({
  account,
  usdToCopRate,
  binancePrices,
  onClose,
  onSaveBalance,
}: BalanceAdjustModalProps) {
  const [valueInput, setValueInput] = useState('');
  const [cryptoQtyInput, setCryptoQtyInput] = useState('');
  const [yieldInput, setYieldInput] = useState('');
  const [recordAsMovement, setRecordAsMovement] = useState(true);
  const [notesInput, setNotesInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!account) return;
    setError(null);
    setSaving(false);
    setRecordAsMovement(account.kind !== 'crypto');
    setNotesInput('');
    setValueInput(
      account.currency === 'USD'
        ? String(account.balance)
        : account.balance === 0
          ? '0'
          : formatCOPDigits(String(Math.round(account.balance))),
    );
    setCryptoQtyInput(
      isLiveCryptoAccount(account)
        ? formatCryptoQuantityInput(account.cryptoQuantity)
        : '',
    );
    setYieldInput(
      account.yieldEarned > 0
        ? account.currency === 'USD'
          ? String(account.yieldEarned)
          : formatCOPDigits(String(Math.round(account.yieldEarned)))
        : '',
    );
  }, [account]);

  useEffect(() => {
    if (!account) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [account, saving, onClose]);

  if (!account) return null;

  const isUSD = account.currency === 'USD';
  const isCard = account.kind === 'credit_card';
  const isLiability = isLiabilityKind(account.kind);
  const isLiveCrypto = isLiveCryptoAccount(account);
  const supportsYield =
    account.kind === 'savings' ||
    account.kind === 'savings_box' ||
    account.kind === 'crypto';

  const liveValuation = resolveAccountLiveValuation(
    account,
    usdToCopRate,
    binancePrices,
  );
  const parsedCryptoQty = isLiveCrypto
    ? parseCryptoQuantityInput(cryptoQtyInput)
    : undefined;
  const computedLiveCryptoUSD =
    isLiveCrypto && parsedCryptoQty !== undefined
      ? liveValuation.unitPriceUSD && liveValuation.unitPriceUSD > 0
        ? Math.round(parsedCryptoQty * liveValuation.unitPriceUSD * 100) / 100
        : account.balance
      : 0;

  const parsedValue = isLiveCrypto
    ? computedLiveCryptoUSD
    : isUSD
      ? parseUSDInput(valueInput)
      : parseCOPInput(valueInput);

  const parsedYield = supportsYield
    ? isUSD
      ? parseUSDInput(yieldInput)
      : parseCOPInput(yieldInput)
    : undefined;

  const prevValueCOP = isLiveCrypto
    ? Math.round(liveValuation.valueCOP)
    : toCOP(account.balance, account.currency, usdToCopRate);
  const nextValueCOP = isLiveCrypto
    ? toCOP(computedLiveCryptoUSD, 'USD', usdToCopRate)
    : toCOP(parsedValue, account.currency, usdToCopRate);
  const deltaCOP = Math.round(nextValueCOP - prevValueCOP);
  const hasBalanceChange = deltaCOP !== 0;
  const predictedMovementType =
    deltaCOP === 0
      ? null
      : isLiability
        ? deltaCOP > 0
          ? 'expense'
          : 'income'
        : deltaCOP > 0
          ? 'income'
          : 'expense';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (
      parsedCryptoQty !== undefined &&
      (parsedCryptoQty < 0 || parsedCryptoQty > SCHEMA_LIMITS.AMOUNT_MAX)
    ) {
      setError('Ingresa una cantidad cripto válida (mayor o igual a 0).');
      return;
    }
    if (parsedValue < 0 || parsedValue > SCHEMA_LIMITS.AMOUNT_MAX) {
      setError('Ingresa un saldo válido (mayor o igual a 0).');
      return;
    }
    if (
      parsedYield !== undefined &&
      (parsedYield < 0 || parsedYield > SCHEMA_LIMITS.AMOUNT_MAX)
    ) {
      setError('Ingresa un rendimiento generado válido (mayor o igual a 0).');
      return;
    }

    setSaving(true);
    try {
      await onSaveBalance(account, parsedValue, parsedYield, parsedCryptoQty, {
        recordAsMovement: account.kind === 'crypto' ? false : recordAsMovement,
        notes: notesInput.trim(),
      });
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo actualizar el saldo.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos actualizar el saldo en la nube. Intenta de nuevo.'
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
      aria-labelledby="adjust-balance-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-md w-full p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5DFD5]">
          <div className="flex items-center gap-3 min-w-0">
            <EntityLogoBadge
              brandKey={account.brandKey}
              colorHex={account.colorHex}
              institution={account.institution}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-xs text-[#6B645C] truncate">
                {account.institution} · {ACCOUNT_KIND_MAP[account.kind].label}
              </p>
              <h2
                id="adjust-balance-title"
                className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5 truncate"
              >
                {isLiveCrypto ? 'Ajustar cantidad' : 'Ajustar saldo'} ·{' '}
                {account.name}
              </h2>
            </div>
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

        <form onSubmit={handleSubmit} className="pt-5 space-y-4">
          {isLiveCrypto ? (
            <>
              <div className="flex items-center justify-between text-xs text-[#6B645C]">
                <span>Cantidad registrada</span>
                <span className="num-tabular font-medium text-[#1C1917]">
                  {formatCryptoQuantity(account.cryptoQuantity)}{' '}
                  {account.cryptoSymbol}
                </span>
              </div>

              {liveValuation.unitPriceUSD !== null && (
                <div className="flex items-center justify-between text-xs text-[#6B645C]">
                  <span>Precio Binance ({account.cryptoSymbol}/USDT)</span>
                  <span className="num-tabular font-medium text-[#1C1917]">
                    {formatCryptoUnitPriceUSD(liveValuation.unitPriceUSD)}
                    {liveValuation.change24hPct !== null && (
                      <span
                        className={`ml-1.5 ${
                          liveValuation.change24hPct > 0.005
                            ? 'text-[#166534]'
                            : liveValuation.change24hPct < -0.005
                              ? 'text-[#B91C1C]'
                              : 'text-[#6B645C]'
                        }`}
                      >
                        ({formatPercentChange24h(liveValuation.change24hPct)})
                      </span>
                    )}
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="adjust-crypto-qty"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Nueva cantidad ({account.cryptoSymbol})
                </label>
                <div className="relative flex items-center">
                  <input
                    id="adjust-crypto-qty"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={cryptoQtyInput}
                    onChange={(e) =>
                      setCryptoQtyInput(
                        sanitizeCryptoQuantityInput(e.target.value),
                      )
                    }
                    className="w-full h-12 pl-3.5 pr-16 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                  />
                  <span className="absolute right-3.5 text-xs font-semibold text-[#8C847A] select-none">
                    {account.cryptoSymbol}
                  </span>
                </div>

                <p className="text-xs text-[#6B645C] mt-1.5">
                  Valor en vivo:{' '}
                  <span className="num-tabular font-medium text-[#1C1917]">
                    {formatUSD(computedLiveCryptoUSD)}
                  </span>{' '}
                  ·{' '}
                  <span className="num-tabular text-[#6B645C]">
                    ≈ {formatCOP(toCOP(computedLiveCryptoUSD, 'USD', usdToCopRate))}
                  </span>
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-[#6B645C]">
                <span>
                  {isCard
                    ? 'Saldo usado actual'
                    : isLiability
                      ? 'Saldo pendiente actual'
                      : 'Saldo actual registrado'}
                </span>
                <span className="num-tabular font-medium text-[#1C1917]">
                  {formatCurrencyAmount(account.balance, account.currency)}
                </span>
              </div>

              <div>
                <label
                  htmlFor="adjust-balance-input"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  {isCard
                    ? 'Nuevo saldo usado (COP)'
                    : isLiability
                      ? 'Nuevo saldo pendiente (COP)'
                      : `Nuevo saldo actual (${account.currency})`}
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                    {isUSD ? 'US$' : '$'}
                  </span>
                  <input
                    id="adjust-balance-input"
                    type="text"
                    inputMode={isUSD ? 'decimal' : 'numeric'}
                    autoComplete="off"
                    value={valueInput}
                    onChange={(e) =>
                      setValueInput(
                        isUSD
                          ? sanitizeUSDInput(e.target.value)
                          : formatCOPDigits(e.target.value),
                      )
                    }
                    className={`w-full h-12 ${
                      isUSD ? 'pl-12' : 'pl-9'
                    } pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors`}
                  />
                  <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                    {account.currency}
                  </span>
                </div>
                {isUSD && (
                  <p className="text-xs text-[#6B645C] mt-1.5">
                    Equivalente:{' '}
                    <span className="num-tabular font-medium text-[#1C1917]">
                      {formatCOP(toCOP(parsedValue, 'USD', usdToCopRate))}
                    </span>
                  </p>
                )}
              </div>
            </>
          )}

          {supportsYield && (
            <div>
              <label
                htmlFor="adjust-yield-input"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                Rendimiento generado hasta la fecha ({account.currency})
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-sm font-medium num-tabular text-[#166534] select-none">
                  {isUSD ? '+ US$' : '+ $'}
                </span>
                <input
                  id="adjust-yield-input"
                  type="text"
                  inputMode={isUSD ? 'decimal' : 'numeric'}
                  autoComplete="off"
                  placeholder={isUSD ? '0.00' : '0'}
                  value={yieldInput}
                  onChange={(e) =>
                    setYieldInput(
                      isUSD
                        ? sanitizeUSDInput(e.target.value)
                        : formatCOPDigits(e.target.value),
                    )
                  }
                  className={`w-full h-11 ${
                    isUSD ? 'pl-14' : 'pl-11'
                  } pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base font-medium num-tabular text-[#166534] outline-none transition-colors`}
                />
                <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                  {account.currency}
                </span>
              </div>
              {isUSD && parsedYield !== undefined && parsedYield > 0 && (
                <p className="text-xs text-[#6B645C] mt-1.5">
                  Equivalente en consolidado:{' '}
                  <span className="num-tabular font-medium text-[#166534]">
                    + {formatCOP(toCOP(parsedYield, 'USD', usdToCopRate))}
                  </span>
                </p>
              )}
              <p className="text-xs text-[#8C847A] mt-1.5 leading-relaxed">
                Se suma automáticamente al total de rendimientos de tu consolidado general.
              </p>
            </div>
          )}

          {/* Difference & Automatic Movement Toggle */}
          {hasBalanceChange && predictedMovementType && (
            <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#6B645C]">Diferencia detectada</span>
                <span
                  className={`num-tabular font-semibold ${
                    predictedMovementType === 'income'
                      ? 'text-[#166534]'
                      : 'text-[#B91C1C]'
                  }`}
                >
                  {deltaCOP > 0 ? '+' : '−'}
                  {formatCOP(Math.abs(deltaCOP))}
                </span>
              </div>

              {account.kind === 'crypto' ? (
                <p className="text-[11px] text-[#6B645C] leading-relaxed">
                  En cuentas cripto la variación se refleja solo en el portafolio y en el historial de saldos; no se registra en Movimientos para mantener esa sección limpia.
                </p>
              ) : (
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordAsMovement}
                    disabled={saving}
                    onChange={(e) => setRecordAsMovement(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#1B4D3E] cursor-pointer shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#1C1917]">
                      Registrar como{' '}
                      <span
                        className={
                          predictedMovementType === 'income'
                            ? 'text-[#166534]'
                            : 'text-[#B91C1C]'
                        }
                      >
                        {predictedMovementType === 'income' ? 'ingreso' : 'gasto'}
                      </span>{' '}
                      automático ({formatCOP(Math.abs(deltaCOP))})
                    </p>
                    <p className="text-[11px] text-[#6B645C] mt-0.5 leading-relaxed">
                      Aparecerá en Movimientos con etiqueta #Ajuste-saldo y quedará guardado en tu historial de saldos.
                    </p>
                  </div>
                </label>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="adjust-balance-notes"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Nota de actualización (opcional)
            </label>
            <input
              id="adjust-balance-notes"
              type="text"
              maxLength={SCHEMA_LIMITS.BALANCE_UPDATE_NOTES_MAX}
              placeholder="Ej. Rendimientos del mes, ajuste de caja, extracto..."
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              className="w-full h-10 px-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] placeholder:text-[#8C847A] outline-none transition-colors"
            />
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
              {saving
                ? 'Guardando...'
                : isLiveCrypto
                  ? 'Actualizar cantidad'
                  : 'Actualizar saldo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
