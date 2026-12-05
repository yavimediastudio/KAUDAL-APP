import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ETF_BROKERS,
  ETF_CATALOG_MAP,
  type CryptoCatalogItem,
  type EtfCatalogItem,
} from '../data/assetCatalog';
import {
  CRYPTO_PRESET_MAP,
  fetchSingleBinanceTicker,
  type BinancePriceMap,
  type BinanceTicker,
} from '../services/binanceService';
import {
  ACCOUNT_BRAND_MAP,
  ACCOUNT_KINDS,
  ACCOUNT_KIND_MAP,
  SCHEMA_LIMITS,
  detectBrandKeyFromText,
  inferDefaultConsolidationGroup,
  type AccountBrandKey,
  type AccountCurrency,
  type AccountKind,
  type ConsolidationGroup,
  type FinancialAccount,
  type FinancialAccountInput,
} from '../types/finance';
import {
  formatCOP,
  formatCOPDigits,
  formatCryptoQuantity,
  formatCryptoQuantityInput,
  formatCryptoUnitPriceUSD,
  formatPercentChange24h,
  formatUSD,
  isLiabilityKind,
  parseCOPInput,
  parseCryptoQuantityInput,
  parseUSDInput,
  sanitizeCryptoQuantityInput,
  sanitizeUSDInput,
  toCOP,
} from '../utils/format';
import {
  calculateEstimatedDailyInterest,
  calculateEstimatedMonthlyInterest,
} from '../utils/interestAccrual';
import { AssetCatalogPicker } from './AssetCatalogPicker';
import {
  AccountBrandGrid,
  AccountColorPicker,
  EntityLogoBadge,
} from './EntityLogoBadge';

interface AccountDrawerProps {
  open: boolean;
  editingAccount: FinancialAccount | null;
  defaultKind?: AccountKind;
  defaultCryptoSymbol?: string;
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  onClose: () => void;
  onSave: (
    input: FinancialAccountInput,
    editingId: string | null,
  ) => Promise<void>;
}

export function AccountDrawer({
  open,
  editingAccount,
  defaultKind,
  defaultCryptoSymbol,
  usdToCopRate,
  binancePrices,
  onClose,
  onSave,
}: AccountDrawerProps) {
  const [kind, setKind] = useState<AccountKind>('savings');
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [brandKey, setBrandKey] = useState<AccountBrandKey>('custom');
  const [colorHex, setColorHex] = useState('#1B4D3E');
  const [manualAppearance, setManualAppearance] = useState(false);
  const [consolidationGroup, setConsolidationGroup] =
    useState<ConsolidationGroup>('savings');
  const [manualConsolidationGroup, setManualConsolidationGroup] =
    useState(false);
  const [currency, setCurrency] = useState<AccountCurrency>('COP');
  const [balanceInput, setBalanceInput] = useState('');
  const [creditLimitInput, setCreditLimitInput] = useState('');
  const [annualRateInput, setAnnualRateInput] = useState('');
  const [purchaseRateInput, setPurchaseRateInput] = useState('');
  const [cashAdvanceRateInput, setCashAdvanceRateInput] = useState('');
  const [latePaymentRateInput, setLatePaymentRateInput] = useState('');
  const [managementFeeInput, setManagementFeeInput] = useState('');
  const [statementDayInput, setStatementDayInput] = useState('');
  const [paymentDueDayInput, setPaymentDueDayInput] = useState('');
  const [yieldEarnedInput, setYieldEarnedInput] = useState('');
  const [notes, setNotes] = useState('');

  // Crypto live tracking fields & ETF catalog selection
  const [cryptoMode, setCryptoMode] = useState<'live' | 'manual'>('live');
  const [cryptoSymbol, setCryptoSymbol] = useState('BTC');
  const [cryptoQtyInput, setCryptoQtyInput] = useState('');
  const [selectedEtfTicker, setSelectedEtfTicker] = useState('');
  const [previewTicker, setPreviewTicker] = useState<BinanceTicker | null>(null);
  const [tickerLoading, setTickerLoading] = useState(false);
  const [tickerError, setTickerError] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaving(false);
    setTickerError(null);

    if (editingAccount) {
      setKind(editingAccount.kind);
      setName(editingAccount.name);
      setInstitution(editingAccount.institution);
      setBrandKey(editingAccount.brandKey);
      setColorHex(editingAccount.colorHex);
      setManualAppearance(true);
      setConsolidationGroup(
        editingAccount.consolidationGroup ||
          inferDefaultConsolidationGroup(
            editingAccount.kind,
            editingAccount.brandKey,
            editingAccount.institution,
            editingAccount.name,
          ),
      );
      setManualConsolidationGroup(true);
      setCurrency(editingAccount.currency);

      const hasCryptoSymbol =
        editingAccount.kind === 'crypto' &&
        editingAccount.cryptoSymbol.trim().length >= 2;
      setCryptoMode(hasCryptoSymbol ? 'live' : 'manual');
      setCryptoSymbol(hasCryptoSymbol ? editingAccount.cryptoSymbol : 'BTC');
      setCryptoQtyInput(
        hasCryptoSymbol
          ? formatCryptoQuantityInput(editingAccount.cryptoQuantity)
          : '',
      );
      if (editingAccount.kind === 'etf') {
        const parenMatch = editingAccount.name.match(/\(([A-Z0-9.\-]{2,12})\)/i);
        const matchedTicker = parenMatch?.[1]?.toUpperCase() ?? '';
        setSelectedEtfTicker(
          matchedTicker && ETF_CATALOG_MAP[matchedTicker] ? matchedTicker : '',
        );
      } else {
        setSelectedEtfTicker('');
      }

      setBalanceInput(
        editingAccount.currency === 'USD'
          ? String(editingAccount.balance)
          : editingAccount.balance === 0
            ? '0'
            : formatCOPDigits(String(Math.round(editingAccount.balance))),
      );
      setCreditLimitInput(
        editingAccount.creditLimit > 0
          ? editingAccount.currency === 'USD'
            ? String(editingAccount.creditLimit)
            : formatCOPDigits(String(Math.round(editingAccount.creditLimit)))
          : '',
      );
      setAnnualRateInput(
        editingAccount.annualRate > 0 ? String(editingAccount.annualRate) : '',
      );
      setPurchaseRateInput(
        editingAccount.purchaseRate > 0
          ? String(editingAccount.purchaseRate)
          : editingAccount.kind === 'credit_card' && editingAccount.annualRate > 0
            ? String(editingAccount.annualRate)
            : '',
      );
      setCashAdvanceRateInput(
        editingAccount.cashAdvanceRate > 0
          ? String(editingAccount.cashAdvanceRate)
          : '',
      );
      setLatePaymentRateInput(
        editingAccount.latePaymentRate > 0
          ? String(editingAccount.latePaymentRate)
          : '',
      );
      setManagementFeeInput(
        editingAccount.managementFee > 0
          ? formatCOPDigits(String(Math.round(editingAccount.managementFee)))
          : '',
      );
      setStatementDayInput(
        editingAccount.statementDay > 0
          ? String(editingAccount.statementDay)
          : '',
      );
      setPaymentDueDayInput(
        editingAccount.paymentDueDay > 0
          ? String(editingAccount.paymentDueDay)
          : '',
      );
      setYieldEarnedInput(
        editingAccount.yieldEarned > 0
          ? editingAccount.currency === 'USD'
            ? String(editingAccount.yieldEarned)
            : formatCOPDigits(String(Math.round(editingAccount.yieldEarned)))
          : '',
      );
      setNotes(editingAccount.notes);
    } else {
      const initialKind: AccountKind = defaultKind ?? 'savings';
      const initialMeta = ACCOUNT_KIND_MAP[initialKind];
      const initialSym = (defaultCryptoSymbol ?? 'PEPE').trim().toUpperCase();
      const initialPreset = CRYPTO_PRESET_MAP[initialSym];
      setKind(initialKind);
      setName(
        initialKind === 'crypto'
          ? initialPreset
            ? `${initialPreset.name} (${initialPreset.symbol})`
            : initialSym
          : '',
      );
      setInstitution(initialMeta.defaultInstitution);
      setBrandKey(initialKind === 'crypto' ? 'binance' : 'custom');
      setColorHex(
        initialKind === 'crypto'
          ? (initialPreset?.colorHex ?? ACCOUNT_BRAND_MAP.binance.defaultColorHex)
          : initialMeta.colorHex,
      );
      setManualAppearance(false);
      setConsolidationGroup(
        inferDefaultConsolidationGroup(
          initialKind,
          initialKind === 'crypto' ? 'binance' : 'custom',
          initialMeta.defaultInstitution,
          '',
        ),
      );
      setManualConsolidationGroup(false);
      setCurrency(initialMeta.defaultCurrency);
      setCryptoMode('live');
      setCryptoSymbol(initialSym);
      setCryptoQtyInput('');
      setSelectedEtfTicker('');
      setPreviewTicker(null);
      setBalanceInput('');
      setCreditLimitInput('');
      setAnnualRateInput('');
      setPurchaseRateInput('');
      setCashAdvanceRateInput('');
      setLatePaymentRateInput('');
      setManagementFeeInput('');
      setStatementDayInput('');
      setPaymentDueDayInput('');
      setYieldEarnedInput('');
      setNotes('');
    }
  }, [open, editingAccount, defaultKind, defaultCryptoSymbol]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  // Fetch live Binance price whenever user selects/types a crypto symbol
  useEffect(() => {
    if (!open || kind !== 'crypto' || cryptoMode !== 'live') {
      setTickerLoading(false);
      setTickerError(null);
      return;
    }

    const clean = cryptoSymbol.trim().toUpperCase();
    if (!SCHEMA_LIMITS.CRYPTO_SYMBOL_REGEX.test(clean)) {
      setPreviewTicker(null);
      setTickerLoading(false);
      setTickerError(
        clean.length > 0
          ? 'Ingresa un símbolo válido (2 a 12 letras/números, ej. BTC, ETH, SOL).'
          : null,
      );
      return;
    }

    const cached = binancePrices[clean];
    if (cached && cached.priceUSD > 0) {
      setPreviewTicker(cached);
      setTickerError(null);
      setTickerLoading(false);
      return;
    }

    let cancelled = false;
    setTickerLoading(true);
    setTickerError(null);

    const timer = window.setTimeout(() => {
      void fetchSingleBinanceTicker(clean).then((ticker) => {
        if (cancelled) return;
        setTickerLoading(false);
        if (ticker) {
          setPreviewTicker(ticker);
          setTickerError(null);
        } else {
          setPreviewTicker(null);
          setTickerError(
            `No encontramos el par ${clean}/USDT en Binance. Verifica el símbolo.`,
          );
        }
      });
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, kind, cryptoMode, cryptoSymbol, binancePrices]);

  if (!open) return null;

  const kindMeta = ACCOUNT_KIND_MAP[kind];
  const isCard = kind === 'credit_card';
  const isLoan = kind === 'loan';
  const isEtf = kind === 'etf';
  const isCrypto = kind === 'crypto';
  const isLiveCryptoMode = isCrypto && cryptoMode === 'live';
  const isLiability = isLiabilityKind(kind);
  const supportsYield =
    kind === 'savings' ||
    kind === 'savings_box' ||
    kind === 'etf' ||
    kind === 'crypto';

  const cleanCryptoSymbol = cryptoSymbol.trim().toUpperCase();
  const activeTicker =
    binancePrices[cleanCryptoSymbol] ??
    (previewTicker?.symbol === cleanCryptoSymbol ? previewTicker : null);

  const handleSelectKind = (nextKind: AccountKind) => {
    const prevMeta = ACCOUNT_KIND_MAP[kind];
    const nextMeta = ACCOUNT_KIND_MAP[nextKind];
    setKind(nextKind);

    if (!editingAccount) {
      setCurrency(nextMeta.defaultCurrency);
      const nextInst =
        !institution.trim() || institution === prevMeta.defaultInstitution
          ? nextMeta.defaultInstitution
          : institution;
      setInstitution(nextInst);

      if (nextKind === 'crypto') {
        setCryptoMode('live');
        if (!name.trim()) {
          const preset = CRYPTO_PRESET_MAP[cryptoSymbol] ?? CRYPTO_PRESET_MAP.BTC;
          setName(`${preset.name} (${preset.symbol})`);
        }
        if (!manualAppearance) {
          setBrandKey('binance');
          setColorHex(
            CRYPTO_PRESET_MAP[cryptoSymbol]?.colorHex ??
              ACCOUNT_BRAND_MAP.binance.defaultColorHex,
          );
        }
      } else if (!manualAppearance) {
        const detected = detectBrandKeyFromText(nextInst, name, nextKind);
        setBrandKey(detected);
        setColorHex(
          detected !== 'custom'
            ? ACCOUNT_BRAND_MAP[detected].defaultColorHex
            : nextMeta.colorHex,
        );
      }

      if (!manualConsolidationGroup) {
        const detected = detectBrandKeyFromText(nextInst, name, nextKind);
        setConsolidationGroup(
          inferDefaultConsolidationGroup(nextKind, detected, nextInst, name),
        );
      }

      setBalanceInput('');
      setCreditLimitInput('');
      setYieldEarnedInput('');
    } else if (isLiabilityKind(nextKind) && currency !== 'COP') {
      setCurrency('COP');
      setConsolidationGroup('');
    } else if (nextKind === 'crypto') {
      setCurrency('USD');
      setConsolidationGroup('crypto');
    } else if (
      !isLiabilityKind(nextKind) &&
      consolidationGroup !== 'savings' &&
      consolidationGroup !== 'liquidity' &&
      consolidationGroup !== 'investment'
    ) {
      setConsolidationGroup(
        inferDefaultConsolidationGroup(nextKind, brandKey, institution, name),
      );
    }
  };

  const formatCatalogAccountName = (label: string, ticker: string): string => {
    const suffix = ` (${ticker})`;
    const maxLen = SCHEMA_LIMITS.ACCOUNT_NAME_MAX;
    if (label.length + suffix.length <= maxLen) {
      return `${label}${suffix}`;
    }
    return `${label.slice(0, Math.max(1, maxLen - suffix.length - 1)).trim()}…${suffix}`;
  };

  const handleSelectCryptoItem = (item: CryptoCatalogItem) => {
    const prevPreset = CRYPTO_PRESET_MAP[cleanCryptoSymbol];
    const prevFormatted = prevPreset
      ? formatCatalogAccountName(prevPreset.name, prevPreset.symbol)
      : '';
    setCryptoSymbol(item.symbol);
    if (cryptoMode === 'live') {
      setCurrency('USD');
    }

    if (
      !name.trim() ||
      name === cleanCryptoSymbol ||
      (prevPreset &&
        (name === `${prevPreset.name} (${prevPreset.symbol})` ||
          name === prevFormatted))
    ) {
      setName(formatCatalogAccountName(item.name, item.symbol));
    }

    if (!manualAppearance) {
      setBrandKey('binance');
      setColorHex(item.colorHex);
    }
  };

  const handleSelectCustomCryptoSymbol = (symbol: string) => {
    const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!clean) return;
    const prevPreset = CRYPTO_PRESET_MAP[cleanCryptoSymbol];
    setCryptoSymbol(clean);
    if (cryptoMode === 'live') {
      setCurrency('USD');
    }
    if (
      !name.trim() ||
      name === cleanCryptoSymbol ||
      (prevPreset && name === `${prevPreset.name} (${prevPreset.symbol})`)
    ) {
      setName(clean);
    }
  };

  const handleSelectEtfItem = (item: EtfCatalogItem) => {
    const prevEtf = selectedEtfTicker
      ? ETF_CATALOG_MAP[selectedEtfTicker]
      : undefined;
    const prevFormatted = prevEtf
      ? formatCatalogAccountName(prevEtf.name, prevEtf.ticker)
      : '';
    const prevAutoNote = prevEtf
      ? `Ticker: ${prevEtf.ticker} · ${prevEtf.issuer}${prevEtf.accumulating ? ' · Acumulativo' : ''}`
      : '';

    setSelectedEtfTicker(item.ticker);

    if (
      !name.trim() ||
      name === selectedEtfTicker ||
      (prevEtf && (name === prevFormatted || name === `${prevEtf.name} (${prevEtf.ticker})`))
    ) {
      setName(formatCatalogAccountName(item.name, item.ticker));
    }

    if (!editingAccount || !balanceInput.trim()) {
      setCurrency(item.defaultCurrency);
    }

    if (!manualAppearance) {
      setColorHex(item.colorHex);
    }

    if (!notes.trim() || (prevAutoNote && notes.trim() === prevAutoNote)) {
      setNotes(
        `Ticker: ${item.ticker} · ${item.issuer}${item.accumulating ? ' · Acumulativo' : ''}`.slice(
          0,
          SCHEMA_LIMITS.ACCOUNT_NOTES_MAX,
        ),
      );
    }
  };

  const handleSelectCustomEtfTicker = (ticker: string) => {
    const clean = ticker.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
    if (!clean) return;
    const prevEtf = selectedEtfTicker
      ? ETF_CATALOG_MAP[selectedEtfTicker]
      : undefined;
    const prevFormatted = prevEtf
      ? formatCatalogAccountName(prevEtf.name, prevEtf.ticker)
      : '';
    setSelectedEtfTicker(clean);
    if (!name.trim() || name === selectedEtfTicker || (prevEtf && name === prevFormatted)) {
      setName(`ETF ${clean}`);
    }
    if (!notes.trim()) {
      setNotes(`Ticker: ${clean}`);
    }
  };

  const handleSelectBrand = (nextBrand: AccountBrandKey) => {
    const prevBrandMeta = ACCOUNT_BRAND_MAP[brandKey];
    const nextBrandMeta = ACCOUNT_BRAND_MAP[nextBrand];
    setBrandKey(nextBrand);
    setColorHex(nextBrandMeta.defaultColorHex);
    setManualAppearance(true);

    if (
      nextBrand !== 'custom' &&
      (!institution.trim() ||
        institution === prevBrandMeta.defaultInstitution ||
        institution === kindMeta.defaultInstitution)
    ) {
      setInstitution(nextBrandMeta.defaultInstitution);
    }
    if (!manualConsolidationGroup && !isLiability && !isCrypto) {
      setConsolidationGroup(
        inferDefaultConsolidationGroup(
          kind,
          nextBrand,
          nextBrandMeta.defaultInstitution,
          name,
        ),
      );
    }
  };

  const handleInstitutionChange = (nextInst: string) => {
    setInstitution(nextInst);
    const detected = detectBrandKeyFromText(nextInst, name, kind);
    if (!manualAppearance) {
      setBrandKey(detected);
      setColorHex(
        detected !== 'custom'
          ? ACCOUNT_BRAND_MAP[detected].defaultColorHex
          : kindMeta.colorHex,
      );
    }
    if (!manualConsolidationGroup && !isLiability && !isCrypto) {
      setConsolidationGroup(
        inferDefaultConsolidationGroup(kind, detected, nextInst, name),
      );
    }
  };

  const handleCurrencyChange = (nextCurrency: AccountCurrency) => {
    if (nextCurrency === currency) return;
    setCurrency(nextCurrency);
    setBalanceInput('');
    setCreditLimitInput('');
    setYieldEarnedInput('');
  };

  const parsedCryptoQty = parseCryptoQuantityInput(cryptoQtyInput);
  const liveCryptoUSD =
    isLiveCryptoMode && activeTicker && activeTicker.priceUSD > 0
      ? Math.round(parsedCryptoQty * activeTicker.priceUSD * 100) / 100
      : 0;

  const parsedBalance = isLiveCryptoMode
    ? liveCryptoUSD
    : currency === 'USD'
      ? parseUSDInput(balanceInput)
      : parseCOPInput(balanceInput);
  const parsedCreditLimit =
    currency === 'USD'
      ? parseUSDInput(creditLimitInput)
      : parseCOPInput(creditLimitInput);
  const parsedYieldEarned = supportsYield
    ? currency === 'USD'
      ? parseUSDInput(yieldEarnedInput)
      : parseCOPInput(yieldEarnedInput)
    : 0;

  const availableCredit = Math.max(0, parsedCreditLimit - parsedBalance);
  const usdEquivalentCOP =
    currency === 'USD' ? toCOP(parsedBalance, 'USD', usdToCopRate) : 0;
  const yieldUsdEquivalentCOP =
    currency === 'USD' && parsedYieldEarned > 0
      ? toCOP(parsedYieldEarned, 'USD', usdToCopRate)
      : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedInstitution = institution.trim();

    if (!trimmedName) {
      setError('Escribe un nombre para identificar esta cuenta o producto.');
      return;
    }
    if (!trimmedInstitution) {
      setError(
        'Indica la entidad o plataforma (ej. Nu, Bancolombia, Binance).',
      );
      return;
    }

    let finalBalance = parsedBalance;
    let finalCryptoSymbol = '';
    let finalCryptoQuantity = 0;

    if (isLiveCryptoMode) {
      if (!SCHEMA_LIMITS.CRYPTO_SYMBOL_REGEX.test(cleanCryptoSymbol)) {
        setError('Selecciona o escribe un símbolo cripto válido (ej. BTC, ETH, SOL, USDT).');
        return;
      }
      if (parsedCryptoQty < 0 || parsedCryptoQty > SCHEMA_LIMITS.AMOUNT_MAX) {
        setError('Ingresa una cantidad cripto válida (mayor o igual a 0).');
        return;
      }
      if (!activeTicker && !tickerError) {
        setError('Espera un momento mientras verificamos el precio en Binance.');
        return;
      }
      if (!activeTicker && tickerError) {
        setError(
          `El símbolo ${cleanCryptoSymbol} no está disponible en Binance. Corrígelo o usa saldo manual en USD.`,
        );
        return;
      }
      finalCryptoSymbol = cleanCryptoSymbol;
      finalCryptoQuantity = parsedCryptoQty;
      finalBalance = liveCryptoUSD;
    } else if (finalBalance < 0 || finalBalance > SCHEMA_LIMITS.AMOUNT_MAX) {
      setError('Ingresa un saldo válido (mayor o igual a 0).');
      return;
    }

    if (
      parsedYieldEarned < 0 ||
      parsedYieldEarned > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      setError(
        'Ingresa un rendimiento generado válido (mayor o igual a 0).',
      );
      return;
    }
    if (isCard && parsedCreditLimit <= 0) {
      setError('Ingresa el cupo total de la tarjeta de crédito.');
      return;
    }

    const parseRateField = (raw: string, label: string): number | null => {
      if (!raw.trim()) return 0;
      const val = Number(raw.replace(',', '.'));
      if (!Number.isFinite(val) || val < 0 || val > 100) {
        setError(`${label} debe estar entre 0 y 100 (% E.A.).`);
        return null;
      }
      return Math.round(val * 100) / 100;
    };

    let parsedAnnualRate = 0;
    let parsedPurchaseRate = 0;
    let parsedCashAdvanceRate = 0;
    let parsedLatePaymentRate = 0;
    let parsedManagementFee = 0;
    let parsedStatementDay = 0;
    let parsedPaymentDueDay = 0;

    if (isCard) {
      const pRate = parseRateField(
        purchaseRateInput,
        'El interés para compras',
      );
      if (pRate === null) return;
      const aRate = parseRateField(
        cashAdvanceRateInput,
        'El interés para avances',
      );
      if (aRate === null) return;
      const lRate = parseRateField(
        latePaymentRateInput,
        'El interés por mora',
      );
      if (lRate === null) return;

      parsedPurchaseRate = pRate;
      parsedCashAdvanceRate = aRate;
      parsedLatePaymentRate = lRate;
      parsedAnnualRate = pRate;
      parsedManagementFee = parseCOPInput(managementFeeInput);

      if (
        parsedManagementFee < 0 ||
        parsedManagementFee > SCHEMA_LIMITS.AMOUNT_MAX
      ) {
        setError('Ingresa una cuota de manejo válida (mayor o igual a 0).');
        return;
      }

      if (statementDayInput.trim()) {
        const sDay = Number(statementDayInput.trim());
        if (!Number.isInteger(sDay) || sDay < 1 || sDay > 31) {
          setError('El día de corte debe ser un número entero entre 1 y 31.');
          return;
        }
        parsedStatementDay = sDay;
      }

      if (paymentDueDayInput.trim()) {
        const pDay = Number(paymentDueDayInput.trim());
        if (!Number.isInteger(pDay) || pDay < 1 || pDay > 31) {
          setError('El día límite de pago debe ser un número entero entre 1 y 31.');
          return;
        }
        parsedPaymentDueDay = pDay;
      }
    } else {
      const rate = parseRateField(annualRateInput, 'La tasa anual');
      if (rate === null) return;
      parsedAnnualRate = rate;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: trimmedName,
          institution: trimmedInstitution,
          kind,
          currency: isLiveCryptoMode ? 'USD' : currency,
          consolidationGroup: isLiability
            ? ''
            : isCrypto
              ? 'crypto'
              : consolidationGroup === 'liquidity' ||
                  consolidationGroup === 'investment'
                ? consolidationGroup
                : 'savings',
          balance: finalBalance,
          creditLimit: isLiability ? parsedCreditLimit : 0,
          annualRate: parsedAnnualRate,
          purchaseRate: parsedPurchaseRate,
          cashAdvanceRate: parsedCashAdvanceRate,
          latePaymentRate: parsedLatePaymentRate,
          managementFee: parsedManagementFee,
          statementDay: parsedStatementDay,
          paymentDueDay: parsedPaymentDueDay,
          yieldEarned: supportsYield ? parsedYieldEarned : 0,
          cryptoSymbol: finalCryptoSymbol,
          cryptoQuantity: finalCryptoQuantity,
          brandKey,
          colorHex,
          notes: notes.trim(),
        },
        editingAccount?.id ?? null,
      );
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo guardar el producto.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar el producto en la nube. Verifica los datos e intenta de nuevo.'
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
      aria-labelledby="account-drawer-title"
      className="fixed inset-0 z-40 flex justify-end bg-[#1C1917]/30"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg bg-white h-full border-l border-[#E5DFD5] flex flex-col">
        <div className="px-6 py-5 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <EntityLogoBadge
              brandKey={brandKey}
              colorHex={colorHex}
              institution={institution || name || 'CU'}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-xs text-[#6B645C] truncate">
                {editingAccount
                  ? 'Editar producto financiero'
                  : 'Agregar cuenta o producto'}
              </p>
              <h2
                id="account-drawer-title"
                className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5 truncate"
              >
                {editingAccount ? 'Actualizar producto' : 'Agregar cuenta'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar panel"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5"
        >
          {/* Step 1: Kind Selection */}
          <div>
            <label className="block text-xs font-medium text-[#6B645C] mb-2">
              1. Tipo de producto financiero
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ACCOUNT_KINDS.map((item) => {
                const selected = kind === item.kind;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => handleSelectKind(item.kind)}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#1B4D3E] bg-[#1B4D3E]/[0.05]'
                        : 'border-[#E5DFD5] bg-white hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <p
                      className={`text-xs font-semibold leading-snug ${
                        selected ? 'text-[#1B4D3E]' : 'text-[#1C1917]'
                      }`}
                    >
                      {item.label}
                    </p>
                    <p className="text-[11px] text-[#6B645C] mt-0.5 line-clamp-2 leading-snug">
                      {item.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dedicated Real-Time Binance Crypto Selector & Quantity */}
          {isCrypto && (
            <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[#1C1917]">
                    Cotización en tiempo real (Binance)
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5">
                    Indica tu criptomoneda y cantidad; el valor en USD y COP se calcula en vivo.
                  </p>
                </div>
                <div className="inline-flex p-0.5 bg-[#EFEAE0] rounded-md">
                  <button
                    type="button"
                    onClick={() => {
                      setCryptoMode('live');
                      setCurrency('USD');
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      cryptoMode === 'live'
                        ? 'bg-white text-[#1C1917] shadow-xs'
                        : 'text-[#6B645C] hover:text-[#1C1917]'
                    }`}
                  >
                    Por cantidad (en vivo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCryptoMode('manual')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      cryptoMode === 'manual'
                        ? 'bg-white text-[#1C1917] shadow-xs'
                        : 'text-[#6B645C] hover:text-[#1C1917]'
                    }`}
                  >
                    Monto manual
                  </button>
                </div>
              </div>

              {/* Searchable Extensive Crypto Catalog (110+ Binance assets) */}
              <AssetCatalogPicker
                mode="crypto"
                selectedSymbol={cleanCryptoSymbol}
                binancePrices={binancePrices}
                onSelectCrypto={handleSelectCryptoItem}
                onSelectCustomSymbol={handleSelectCustomCryptoSymbol}
              />

              {isLiveCryptoMode && (
                <>
                  {/* Custom Symbol & Quantity Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="acc-crypto-symbol"
                        className="block text-xs font-medium text-[#6B645C] mb-1.5"
                      >
                        Símbolo en Binance
                      </label>
                      <input
                        id="acc-crypto-symbol"
                        type="text"
                        maxLength={SCHEMA_LIMITS.CRYPTO_SYMBOL_MAX}
                        placeholder="Ej. PEPE, NEAR, BTC"
                        value={cryptoSymbol}
                        onChange={(e) =>
                          setCryptoSymbol(
                            e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, ''),
                          )
                        }
                        className="w-full h-11 px-3 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm font-semibold uppercase tracking-wide text-[#1C1917] outline-none transition-colors"
                        required
                      />
                    </div>

                    <div className="sm:col-span-7">
                      <label
                        htmlFor="acc-crypto-qty"
                        className="block text-xs font-medium text-[#6B645C] mb-1.5"
                      >
                        Cantidad que tienes ({cleanCryptoSymbol || 'cripto'})
                      </label>
                      <div className="relative flex items-center">
                        <input
                          id="acc-crypto-qty"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="0.00000000"
                          value={cryptoQtyInput}
                          onChange={(e) =>
                            setCryptoQtyInput(
                              sanitizeCryptoQuantityInput(e.target.value),
                            )
                          }
                          className="w-full h-11 pl-3.5 pr-16 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-base font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                          required
                        />
                        <span className="absolute right-3 text-xs font-semibold text-[#8C847A] select-none">
                          {cleanCryptoSymbol || 'COIN'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Live Binance Price Preview Strip */}
                  <div className="pt-3 border-t border-[#E5DFD5] space-y-1.5">
                    {tickerLoading ? (
                      <p className="text-xs text-[#6B645C] flex items-center gap-2">
                        <RefreshCw
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Consultando precio en vivo de {cleanCryptoSymbol} en Binance...</span>
                      </p>
                    ) : tickerError ? (
                      <p className="text-xs text-[#B91C1C]">{tickerError}</p>
                    ) : activeTicker ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#6B645C]">
                            Precio Binance ({activeTicker.symbol}/USDT):{' '}
                            <strong className="num-tabular font-semibold text-[#1C1917]">
                              {formatCryptoUnitPriceUSD(activeTicker.priceUSD)}
                            </strong>
                          </span>
                          <span
                            className={`num-tabular font-medium ${
                              activeTicker.change24hPct > 0.005
                                ? 'text-[#166534]'
                                : activeTicker.change24hPct < -0.005
                                  ? 'text-[#B91C1C]'
                                  : 'text-[#6B645C]'
                            }`}
                          >
                            {formatPercentChange24h(activeTicker.change24hPct)} (24h)
                          </span>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <span className="text-[#6B645C]">
                            Valor estimado ({formatCryptoQuantity(parsedCryptoQty)}{' '}
                            {activeTicker.symbol}):
                          </span>
                          <span className="num-tabular font-semibold text-[#1C1917]">
                            {formatUSD(liveCryptoUSD)}{' '}
                            <span className="font-normal text-[#6B645C]">
                              ≈ {formatCOP(toCOP(liveCryptoUSD, 'USD', usdToCopRate))}
                            </span>
                          </span>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-[#8C847A]">
                        Selecciona una moneda para ver su cotización en tiempo real.
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Dedicated Extensive ETF Catalog Picker & Broker Shortcuts */}
          {isEtf && (
            <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">
                  Catálogo de ETFs (EE. UU., UCITS, Colombia y sectoriales)
                </p>
                <p className="text-[11px] text-[#6B645C] mt-0.5">
                  Busca por ticker, índice o tema para completar nombre, moneda y ticker automáticamente.
                </p>
              </div>

              <AssetCatalogPicker
                mode="etf"
                selectedTicker={selectedEtfTicker}
                onSelectEtf={handleSelectEtfItem}
                onSelectCustomTicker={handleSelectCustomEtfTicker}
              />

              <div className="pt-2 border-t border-[#E5DFD5] space-y-1.5">
                <p className="text-[11px] font-medium text-[#6B645C]">
                  Broker o plataforma frecuente
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ETF_BROKERS.map((broker) => {
                    const active =
                      institution.trim().toLowerCase() === broker.toLowerCase();
                    return (
                      <button
                        key={broker}
                        type="button"
                        onClick={() => handleInstitutionChange(broker)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-white text-[#3F4A73] border-[#3F4A73]'
                            : 'bg-white/75 text-[#6B645C] border-[#E5DFD5] hover:bg-white hover:text-[#1C1917]'
                        }`}
                      >
                        {broker}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Step 2: Name & Institution */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="acc-name"
                  className="block text-xs font-medium text-[#6B645C]"
                >
                  Nombre del producto
                </label>
                <span className="text-[11px] num-tabular text-[#8C847A]">
                  {name.length}/{SCHEMA_LIMITS.ACCOUNT_NAME_MAX}
                </span>
              </div>
              <input
                id="acc-name"
                type="text"
                maxLength={SCHEMA_LIMITS.ACCOUNT_NAME_MAX}
                placeholder={kindMeta.namePlaceholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="acc-institution"
                  className="block text-xs font-medium text-[#6B645C]"
                >
                  Entidad o plataforma
                </label>
                <span className="text-[11px] num-tabular text-[#8C847A]">
                  {institution.length}/{SCHEMA_LIMITS.ACCOUNT_INSTITUTION_MAX}
                </span>
              </div>
              <input
                id="acc-institution"
                type="text"
                maxLength={SCHEMA_LIMITS.ACCOUNT_INSTITUTION_MAX}
                placeholder={kindMeta.institutionPlaceholder}
                value={institution}
                onChange={(e) => handleInstitutionChange(e.target.value)}
                className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                required
              />
            </div>
          </div>

          {/* Consolidation Group Selector (Ahorro vs Liquidez vs Inversión for non-crypto assets) */}
          {!isLiability && !isCrypto && (
            <div>
              <label className="block text-xs font-medium text-[#6B645C] mb-1.5">
                Clasificación en el consolidado
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConsolidationGroup('savings');
                    setManualConsolidationGroup(true);
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    consolidationGroup === 'savings'
                      ? 'border-[#1B4D3E] bg-[#1B4D3E]/[0.05]'
                      : 'border-[#E5DFD5] bg-white hover:bg-[#FAF8F5]'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      consolidationGroup === 'savings'
                        ? 'text-[#1B4D3E]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    Ahorro
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5 leading-snug">
                    Ahorro reservado, cajitas y fondo de metas
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConsolidationGroup('liquidity');
                    setManualConsolidationGroup(true);
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    consolidationGroup === 'liquidity'
                      ? 'border-[#1B4D3E] bg-[#1B4D3E]/[0.05]'
                      : 'border-[#E5DFD5] bg-white hover:bg-[#FAF8F5]'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      consolidationGroup === 'liquidity'
                        ? 'text-[#1B4D3E]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    Liquidez
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5 leading-snug">
                    Gastos personales y dinero disponible
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConsolidationGroup('investment');
                    setManualConsolidationGroup(true);
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    consolidationGroup === 'investment'
                      ? 'border-[#3F4A73] bg-[#3F4A73]/[0.06]'
                      : 'border-[#E5DFD5] bg-white hover:bg-[#FAF8F5]'
                  }`}
                >
                  <p
                    className={`text-xs font-semibold ${
                      consolidationGroup === 'investment'
                        ? 'text-[#3F4A73]'
                        : 'text-[#1C1917]'
                    }`}
                  >
                    Inversión
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5 leading-snug">
                    ETFs, acciones, fondos y portafolio
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* Currency selector (Non-live assets can choose COP or USD) */}
          {!isLiability && !isLiveCryptoMode && (
            <div>
              <label className="block text-xs font-medium text-[#6B645C] mb-1.5">
                Moneda del saldo
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EFE8] rounded-lg">
                <button
                  type="button"
                  onClick={() => handleCurrencyChange('COP')}
                  className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    currency === 'COP'
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  Peso colombiano (COP)
                </button>
                <button
                  type="button"
                  onClick={() => handleCurrencyChange('USD')}
                  className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    currency === 'USD'
                      ? 'bg-white text-[#1C1917] shadow-xs'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  Dólar estadounidense (USD)
                </button>
              </div>
            </div>
          )}

          {/* Credit Card / Loan Limit Field */}
          {isLiability && (
            <div>
              <label
                htmlFor="acc-limit"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                {isCard
                  ? 'Cupo total de la tarjeta (COP)'
                  : 'Monto original del préstamo (opcional, COP)'}
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                  $
                </span>
                <input
                  id="acc-limit"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  value={creditLimitInput}
                  onChange={(e) =>
                    setCreditLimitInput(formatCOPDigits(e.target.value))
                  }
                  className="w-full h-11 pl-9 pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-base font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                  required={isCard}
                />
                <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                  COP
                </span>
              </div>
            </div>
          )}

          {/* Current Balance / Used Amount (Hidden when Live Crypto calculates it automatically) */}
          {!isLiveCryptoMode && (
            <div>
              <label
                htmlFor="acc-balance"
                className="block text-xs font-medium text-[#6B645C] mb-1.5"
              >
                {isCard
                  ? 'Saldo usado actual / deuda en tarjeta (COP)'
                  : isLoan
                    ? 'Saldo pendiente por pagar (COP)'
                    : `¿Cuánto tienes actualmente? (${currency})`}
              </label>
              <div className="relative flex items-center">
                <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                  {currency === 'USD' ? 'US$' : '$'}
                </span>
                <input
                  id="acc-balance"
                  type="text"
                  inputMode={currency === 'USD' ? 'decimal' : 'numeric'}
                  autoComplete="off"
                  placeholder={currency === 'USD' ? '0.00' : '0'}
                  value={balanceInput}
                  onChange={(e) =>
                    setBalanceInput(
                      currency === 'USD'
                        ? sanitizeUSDInput(e.target.value)
                        : formatCOPDigits(e.target.value),
                    )
                  }
                  className={`w-full h-12 ${
                    currency === 'USD' ? 'pl-12' : 'pl-9'
                  } pr-14 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-lg font-medium num-tabular text-[#1C1917] outline-none transition-colors`}
                />
                <span className="absolute right-3.5 text-xs font-medium text-[#8C847A] select-none">
                  {currency}
                </span>
              </div>

              {currency === 'USD' && (
                <p className="text-xs text-[#6B645C] mt-1.5">
                  Equivalente consolidado:{' '}
                  <span className="num-tabular font-medium text-[#1C1917]">
                    {formatCOP(usdEquivalentCOP)}
                  </span>{' '}
                  (tasa{' '}
                  <span className="num-tabular">
                    {formatCOP(usdToCopRate)}/USD
                  </span>
                  )
                </p>
              )}

              {isCard && parsedCreditLimit > 0 && (
                <p className="text-xs text-[#6B645C] mt-1.5">
                  Cupo disponible estimado:{' '}
                  <span className="num-tabular font-medium text-[#166534]">
                    {formatCOP(availableCredit)}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* Visual Identity (Entity Logo & Custom Color) */}
          <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">
                  Logo de entidad y color
                </p>
                <p className="text-[11px] text-[#6B645C] mt-0.5">
                  Personaliza la apariencia para identificar y filtrar tus productos
                </p>
              </div>
              <span className="num-tabular text-[11px] font-medium text-[#6B645C] shrink-0">
                {colorHex.toUpperCase()}
              </span>
            </div>

            <AccountBrandGrid
              selectedBrand={brandKey}
              institution={institution || name}
              onSelectBrand={handleSelectBrand}
              compact
            />

            <div>
              <p className="text-xs font-medium text-[#6B645C] mb-2">
                Color del producto
              </p>
              <AccountColorPicker
                value={colorHex}
                onChange={(nextHex) => {
                  setColorHex(nextHex);
                  setManualAppearance(true);
                }}
              />
            </div>
          </div>

          {/* Optional Yield & Annual Rate Section */}
          {supportsYield ? (
            <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">
                  Rendimiento del producto
                </p>
                <p className="text-[11px] text-[#6B645C] mt-0.5">
                  Si este producto genera intereses o rendimientos, regístralos aquí para sumarlos a tu consolidado general.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="acc-rate"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Tasa anual (% E.A. / APY)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="acc-rate"
                      type="text"
                      inputMode="decimal"
                      placeholder={
                        kind === 'savings_box'
                          ? 'Ej. 11.0'
                          : kind === 'etf'
                            ? 'Ej. 9.5'
                            : 'Ej. 0'
                      }
                      value={annualRateInput}
                      onChange={(e) =>
                        setAnnualRateInput(sanitizeUSDInput(e.target.value))
                      }
                      className="w-full h-11 pl-3.5 pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                    <span className="absolute right-3 text-xs text-[#8C847A] select-none">
                      % E.A.
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="acc-yield-earned"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Generado hasta la fecha ({isLiveCryptoMode ? 'USD' : currency})
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-sm font-medium num-tabular text-[#166534] select-none">
                      {isLiveCryptoMode || currency === 'USD' ? '+ US$' : '+ $'}
                    </span>
                    <input
                      id="acc-yield-earned"
                      type="text"
                      inputMode={
                        isLiveCryptoMode || currency === 'USD'
                          ? 'decimal'
                          : 'numeric'
                      }
                      autoComplete="off"
                      placeholder={
                        isLiveCryptoMode || currency === 'USD' ? '0.00' : '0'
                      }
                      value={yieldEarnedInput}
                      onChange={(e) =>
                        setYieldEarnedInput(
                          isLiveCryptoMode || currency === 'USD'
                            ? sanitizeUSDInput(e.target.value)
                            : formatCOPDigits(e.target.value),
                        )
                      }
                      className={`w-full h-11 ${
                        isLiveCryptoMode || currency === 'USD' ? 'pl-14' : 'pl-10'
                      } pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm font-medium num-tabular text-[#166534] outline-none transition-colors`}
                    />
                    <span className="absolute right-3 text-[11px] font-medium text-[#8C847A] select-none">
                      {isLiveCryptoMode ? 'USD' : currency}
                    </span>
                  </div>
                </div>
              </div>

              {(isLiveCryptoMode || currency === 'USD') &&
                yieldUsdEquivalentCOP > 0 && (
                  <p className="text-xs text-[#6B645C]">
                    Rendimiento equivalente en consolidado:{' '}
                    <span className="num-tabular font-medium text-[#166534]">
                      + {formatCOP(yieldUsdEquivalentCOP)}
                    </span>
                  </p>
                )}

              {(kind === 'savings_box' || kind === 'savings') &&
                (() => {
                  const previewRate = Number(annualRateInput.replace(',', '.'));
                  if (
                    !Number.isFinite(previewRate) ||
                    previewRate <= 0 ||
                    previewRate > 100
                  ) {
                    return null;
                  }
                  const dailyEst = calculateEstimatedDailyInterest(
                    parsedBalance,
                    previewRate,
                  );
                  const monthlyEst = calculateEstimatedMonthlyInterest(
                    parsedBalance,
                    previewRate,
                  );
                  const formatEst = (val: number) =>
                    currency === 'USD'
                      ? formatUSD(Math.round(val * 100) / 100)
                      : formatCOP(Math.round(val));
                  return (
                    <div className="rounded-lg bg-[#166534]/[0.06] border border-[#166534]/20 px-3.5 py-2.5 text-xs text-[#166534] space-y-1">
                      <p className="font-semibold">
                        Interés compuesto diario automático ({previewRate}% E.A.)
                      </p>
                      <p className="text-[#1C1917]/80 leading-relaxed">
                        {parsedBalance > 0 ? (
                          <>
                            Kaudal calculará y sumará automáticamente aprox.{' '}
                            <strong className="num-tabular font-semibold text-[#166534]">
                              +{formatEst(dailyEst)}/día
                            </strong>{' '}
                            (
                            <strong className="num-tabular font-semibold text-[#166534]">
                              +{formatEst(monthlyEst)}/mes
                            </strong>
                            ) a tu saldo, rendimiento acumulado y Movimientos cada día.
                          </>
                        ) : (
                          'Cuando ingreses un saldo mayor a 0, Kaudal calculará y abonará automáticamente los intereses diarios a esta tasa.'
                        )}
                      </p>
                    </div>
                  );
                })()}
            </div>
          ) : isCard ? (
            <div className="p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">
                  Tasas de interés y cuota de manejo
                </p>
                <p className="text-[11px] text-[#6B645C] mt-0.5">
                  Diferencia los intereses de tu tarjeta (% E.A.) y registra su cuota de manejo mensual.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="acc-purchase-rate"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Interés para compras
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="acc-purchase-rate"
                      type="text"
                      inputMode="decimal"
                      placeholder="Ej. 27.5"
                      value={purchaseRateInput}
                      onChange={(e) =>
                        setPurchaseRateInput(sanitizeUSDInput(e.target.value))
                      }
                      className="w-full h-11 pl-3.5 pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                    <span className="absolute right-3 text-xs text-[#8C847A] select-none">
                      % E.A.
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="acc-advance-rate"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Interés para avances
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="acc-advance-rate"
                      type="text"
                      inputMode="decimal"
                      placeholder="Ej. 29.0"
                      value={cashAdvanceRateInput}
                      onChange={(e) =>
                        setCashAdvanceRateInput(
                          sanitizeUSDInput(e.target.value),
                        )
                      }
                      className="w-full h-11 pl-3.5 pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                    <span className="absolute right-3 text-xs text-[#8C847A] select-none">
                      % E.A.
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="acc-late-rate"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Interés por mora
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="acc-late-rate"
                      type="text"
                      inputMode="decimal"
                      placeholder="Ej. 30.5"
                      value={latePaymentRateInput}
                      onChange={(e) =>
                        setLatePaymentRateInput(
                          sanitizeUSDInput(e.target.value),
                        )
                      }
                      className="w-full h-11 pl-3.5 pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                    <span className="absolute right-3 text-xs text-[#8C847A] select-none">
                      % E.A.
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="acc-management-fee"
                    className="block text-xs font-medium text-[#6B645C] mb-1.5"
                  >
                    Cuota de manejo mensual
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-sm font-medium num-tabular text-[#6B645C] select-none">
                      $
                    </span>
                    <input
                      id="acc-management-fee"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="0 (sin cuota)"
                      value={managementFeeInput}
                      onChange={(e) =>
                        setManagementFeeInput(formatCOPDigits(e.target.value))
                      }
                      className="w-full h-11 pl-7 pr-12 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm font-medium num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                    <span className="absolute right-3 text-[11px] text-[#8C847A] select-none">
                      /mes
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5DFD5] space-y-3">
                <div>
                  <p className="text-xs font-semibold text-[#1C1917]">
                    Fechas de corte y pago mensual
                  </p>
                  <p className="text-[11px] text-[#6B645C] mt-0.5">
                    Configúralas para ver esta tarjeta en tu calendario de pagos y evitar intereses de mora.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="acc-statement-day"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Día de corte (1 a 31)
                    </label>
                    <input
                      id="acc-statement-day"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      placeholder="Ej. 15"
                      value={statementDayInput}
                      onChange={(e) =>
                        setStatementDayInput(e.target.value.replace(/\D/g, '').slice(0, 2))
                      }
                      className="w-full h-11 px-3.5 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="acc-payment-due-day"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Día límite de pago (1 a 31)
                    </label>
                    <input
                      id="acc-payment-due-day"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      placeholder="Ej. 5"
                      value={paymentDueDayInput}
                      onChange={(e) =>
                        setPaymentDueDayInput(e.target.value.replace(/\D/g, '').slice(0, 2))
                      }
                      className="w-full h-11 px-3.5 bg-white border border-[#E5DFD5] focus:border-[#1B4D3E] rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            kind === 'loan' && (
              <div>
                <label
                  htmlFor="acc-rate"
                  className="block text-xs font-medium text-[#6B645C] mb-1.5"
                >
                  Tasa de interés anual opcional (% E.A.)
                </label>
                <div className="relative flex items-center max-w-[200px]">
                  <input
                    id="acc-rate"
                    type="text"
                    inputMode="decimal"
                    placeholder="Ej. 0"
                    value={annualRateInput}
                    onChange={(e) =>
                      setAnnualRateInput(sanitizeUSDInput(e.target.value))
                    }
                    className="w-full h-10 pl-3.5 pr-12 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
                  />
                  <span className="absolute right-3 text-xs text-[#8C847A] select-none">
                    % E.A.
                  </span>
                </div>
              </div>
            )
          )}

          {/* Optional Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="acc-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Notas (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.ACCOUNT_NOTES_MAX}
              </span>
            </div>
            <textarea
              id="acc-notes"
              rows={2}
              maxLength={SCHEMA_LIMITS.ACCOUNT_NOTES_MAX}
              placeholder={
                isCard
                  ? 'Día de corte, fecha límite de pago o últimos 4 dígitos...'
                  : kind === 'crypto'
                    ? 'Red, billetera (Spot / Earn / Funding) o estrategia...'
                    : kind === 'etf'
                      ? 'Ticker (VOO, QQQ, CSPX), broker o estrategia de inversión...'
                      : 'Detalle o propósito de esta cuenta...'
              }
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
                : editingAccount
                  ? 'Guardar cambios'
                  : 'Agregar cuenta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
