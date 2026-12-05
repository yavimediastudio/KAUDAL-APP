import {
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentResponse,
} from '@google/genai';
import type { Request, Response } from 'express';
import type {
  ParsedBalanceUpdate,
  ParsedMultiMovementItem,
  ParsedScreenshotTransaction,
  ScreenshotAccountContext,
  ScreenshotCategoryContext,
  ScreenshotConfidence,
  ScreenshotIntent,
} from '../src/types/screenshot.ts';
import { verifyFirebaseRequestUser } from './analyst.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ATTEMPT_TIMEOUT_MS = 16_000;
const MAX_BASE64_LENGTH = 6_500_000; // ~4.8 MB binary image
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: GEMINI_ATTEMPT_TIMEOUT_MS,
    },
  });
}

function isRetryableGeminiError(err: unknown): boolean {
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  if (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('deadline') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('aborted') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentWithRetry(
  buildCall: (model: string) => Promise<GenerateContentResponse>,
): Promise<GenerateContentResponse> {
  // Alternate between primary and fast fallback so a spike on one model immediately fails over
  const attemptModels = [
    GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL,
    GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL,
  ];
  const retryDelaysMs = [650, 1100, 1600];
  let lastError: unknown;

  for (let i = 0; i < attemptModels.length; i += 1) {
    const model = attemptModels[i];
    try {
      return await buildCall(model);
    } catch (err) {
      lastError = err;
      const canRetry = i < attemptModels.length - 1 && isRetryableGeminiError(err);
      if (!canRetry) {
        throw err;
      }
      await sleep(retryDelaysMs[i] ?? 1200);
    }
  }

  throw lastError;
}

function extractResponseText(response: GenerateContentResponse): string {
  const direct = (response.text ?? '').trim();
  if (direct) return direct;

  const parts = response.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter(
      (p) =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as { text?: unknown }).text === 'string' &&
        !(p as { thought?: unknown }).thought,
    )
    .map((p) => String((p as { text: string }).text))
    .join('')
    .trim();
}

function safeStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function parseLooseNumeric(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN;
  }
  if (typeof value !== 'string') return NaN;
  const cleaned = value.replace(/[^0-9.,-]/g, '').trim();
  if (!cleaned) return NaN;

  // Colombian format "$ 485.200,00" or "485.200"
  if (/^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return Number(normalized);
  }
  // Format with comma decimal only "485200,50"
  if (/^-?\d+,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(',', '.'));
  }
  // US format "1,250.50"
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    return Number(cleaned.replace(/,/g, ''));
  }
  return Number(cleaned.replace(/,/g, ''));
}

function safePositiveInt(value: unknown, max = 999_999_999_999): number {
  const num = parseLooseNumeric(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(max, Math.round(num));
}

function safeNullablePositiveNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = parseLooseNumeric(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

function safeNonNegativeNum(value: unknown, decimals = 2): number {
  const num = parseLooseNumeric(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  const factor = Math.pow(10, decimals);
  return Math.min(999_999_999_999, Math.round(num * factor) / factor);
}

function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fuzzyMatchAccountId(
  accounts: ScreenshotAccountContext[],
  hints: {
    name?: string;
    entity?: string;
    cryptoSymbol?: string;
    currency?: 'COP' | 'USD';
  },
): string {
  if (accounts.length === 0) return '';

  const sym = (hints.cryptoSymbol ?? '').trim().toUpperCase();
  if (sym) {
    const bySym = accounts.find((a) => (a.cryptoSymbol ?? '').toUpperCase() === sym);
    if (bySym) return bySym.id;
  }

  const haystack = normalizeToken(`${hints.name ?? ''} ${hints.entity ?? ''}`);
  if (!haystack) return '';

  let bestId = '';
  let bestScore = 0;

  for (const acc of accounts) {
    const accName = normalizeToken(acc.name);
    const accInst = normalizeToken(acc.institution);
    let score = 0;

    if (accName && haystack.includes(accName)) score += 6;
    if (accInst && haystack.includes(accInst)) score += 4;

    const words = `${accName} ${accInst}`
      .split(' ')
      .filter((w) => w.length >= 3 && w !== 'cuenta' && w !== 'banco' && w !== 'ahorros');
    for (const w of words) {
      if (haystack.includes(w)) score += 2;
    }

    if (hints.currency && acc.currency === hints.currency && score > 0) {
      score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = acc.id;
    }
  }

  return bestScore >= 2 ? bestId : '';
}

function sanitizeAccounts(raw: unknown): ScreenshotAccountContext[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const rec = item as Record<string, unknown>;
    const id = safeStr(rec.id, 80);
    const name = safeStr(rec.name, 70);
    if (!id || !name) return [];
    const kindRaw = safeStr(rec.kind, 20);
    const kind =
      kindRaw === 'savings' ||
      kindRaw === 'savings_box' ||
      kindRaw === 'etf' ||
      kindRaw === 'crypto' ||
      kindRaw === 'credit_card' ||
      kindRaw === 'loan' ||
      kindRaw === 'cash'
        ? kindRaw
        : 'savings';
    const currency = safeStr(rec.currency, 5) === 'USD' ? 'USD' : 'COP';
    const balanceNum = Number(rec.balance);
    const cryptoSymbol = safeStr(rec.cryptoSymbol, 12).toUpperCase();
    return [
      {
        id,
        name,
        institution: safeStr(rec.institution, 65) || 'Entidad',
        kind,
        currency,
        balance: Number.isFinite(balanceNum) && balanceNum >= 0 ? balanceNum : undefined,
        cryptoSymbol: cryptoSymbol || undefined,
      },
    ];
  });
}

function sanitizeCategories(raw: unknown): ScreenshotCategoryContext[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const rec = item as Record<string, unknown>;
    const id = safeStr(rec.id, 80);
    const name = safeStr(rec.name, 55);
    if (!id || !name) return [];
    const type = safeStr(rec.type, 10) === 'income' ? 'income' : 'expense';
    return [{ id, name, type }];
  });
}

function buildUserContextText(params: {
  todayDate: string;
  usdToCopRate: number;
  accounts: ScreenshotAccountContext[];
  categories: ScreenshotCategoryContext[];
}): string {
  const { todayDate, usdToCopRate, accounts, categories } = params;
  const lines: string[] = [
    `CONTEXTO DEL USUARIO EN CAUDAL:`,
    `- Fecha actual (hoy): ${todayDate}`,
    `- Tasa USD/USDT → COP vigente: $${Math.round(usdToCopRate)} COP`,
  ];

  lines.push('\nCUENTAS Y PRODUCTOS REGISTRADOS DEL USUARIO:');
  if (accounts.length === 0) {
    lines.push('- Ninguna cuenta registrada.');
  } else {
    for (const acc of accounts) {
      const balText =
        acc.balance !== undefined ? ` | Saldo actual: ${acc.balance} ${acc.currency}` : '';
      const cryptoText = acc.cryptoSymbol ? ` | Cripto: ${acc.cryptoSymbol}` : '';
      lines.push(
        `- [id: ${acc.id}] ${acc.name} | Entidad: ${acc.institution} | Tipo: ${acc.kind} | Moneda: ${acc.currency}${cryptoText}${balText}`,
      );
    }
  }

  const expCats = categories.filter((c) => c.type === 'expense');
  const incCats = categories.filter((c) => c.type === 'income');
  lines.push('\nCATEGORÍAS DE GASTO DISPONIBLES:');
  if (expCats.length === 0) {
    lines.push('- Ninguna.');
  } else {
    for (const c of expCats) {
      lines.push(`- [id: ${c.id}] ${c.name}`);
    }
  }

  lines.push('\nCATEGORÍAS DE INGRESO DISPONIBLES:');
  if (incCats.length === 0) {
    lines.push('- Ninguna.');
  } else {
    for (const c of incCats) {
      lines.push(`- [id: ${c.id}] ${c.name}`);
    }
  }

  return lines.join('\n');
}

function normalizeParsedPayload(
  raw: unknown,
  context: {
    todayDate: string;
    usdToCopRate: number;
    accounts: ScreenshotAccountContext[];
    categories: ScreenshotCategoryContext[];
  },
): ParsedScreenshotTransaction {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const rawIntent = safeStr(obj.intent, 25).toLowerCase();
  const accountById = new Map(context.accounts.map((a) => [a.id, a]));
  const accountIds = new Set(context.accounts.map((a) => a.id));
  const categoryById = new Map(context.categories.map((c) => [c.id, c]));

  const detectedEntity = safeStr(obj.detectedEntity, 50);

  // Normalize optional balanceUpdates array
  const balanceUpdates: ParsedBalanceUpdate[] = Array.isArray(obj.balanceUpdates)
    ? obj.balanceUpdates.slice(0, 10).flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const rec = entry as Record<string, unknown>;
        const rawAccId = safeStr(rec.accountId, 80);
        const detectedAccountNameRaw = safeStr(rec.detectedAccountName, 70);
        const detectedEntityItem = safeStr(rec.detectedEntity, 50) || detectedEntity;
        const cryptoSymbol = safeStr(rec.cryptoSymbol, 12).toUpperCase();
        const rawCurrency = safeStr(rec.currency, 8).toUpperCase();
        const preliminaryCurrency: 'COP' | 'USD' =
          rawCurrency === 'USD' || rawCurrency === 'USDT' ? 'USD' : 'COP';

        let matchedAccountId = accountIds.has(rawAccId) ? rawAccId : '';
        if (!matchedAccountId) {
          matchedAccountId = fuzzyMatchAccountId(context.accounts, {
            name: detectedAccountNameRaw,
            entity: detectedEntityItem,
            cryptoSymbol,
            currency: preliminaryCurrency,
          });
        }

        const matchedAcc = matchedAccountId ? accountById.get(matchedAccountId) : undefined;
        const currency: 'COP' | 'USD' =
          matchedAcc?.currency === 'USD' || preliminaryCurrency === 'USD'
            ? 'USD'
            : 'COP';
        const balance = safeNonNegativeNum(rec.balance, currency === 'USD' ? 2 : 0);
        const cryptoQty = safeNonNegativeNum(rec.cryptoQuantity, 8);
        const yieldVal = safeNonNegativeNum(rec.yieldEarned, currency === 'USD' ? 2 : 0);
        const detectedAccountName =
          detectedAccountNameRaw || matchedAcc?.name || detectedEntityItem || 'Cuenta';
        const itemNotes = safeStr(rec.notes, 140);

        if (balance <= 0 && cryptoQty <= 0) {
          const explicitZero =
            matchedAccountId &&
            parseLooseNumeric(rec.balance) === 0;
          if (!explicitZero) return [];
        }

        return [
          {
            accountId: matchedAccountId,
            detectedAccountName,
            detectedEntity: detectedEntityItem || matchedAcc?.institution || '',
            balance,
            currency,
            cryptoQuantity: cryptoQty > 0 ? cryptoQty : undefined,
            cryptoSymbol: cryptoSymbol || undefined,
            yieldEarned: yieldVal > 0 ? yieldVal : undefined,
            notes: itemNotes,
          },
        ];
      })
    : [];

  // Defensive synthesis: if model flagged balance_update but put amount in top-level fields
  const topAmountCOP = safePositiveInt(obj.amountCOP);
  const topOriginalAmount = safeNullablePositiveNum(obj.originalAmount);
  const topOriginalCurrency = safeStr(obj.originalCurrency, 10).toUpperCase() || 'COP';
  if (
    rawIntent === 'balance_update' &&
    balanceUpdates.length === 0 &&
    (topAmountCOP > 0 || (topOriginalAmount !== null && topOriginalAmount > 0))
  ) {
    const rawTopAccId = safeStr(obj.accountId, 80);
    const matchedId = accountIds.has(rawTopAccId)
      ? rawTopAccId
      : fuzzyMatchAccountId(context.accounts, {
          name: safeStr(obj.description, 70),
          entity: detectedEntity,
          currency:
            topOriginalCurrency === 'USD' || topOriginalCurrency === 'USDT'
              ? 'USD'
              : 'COP',
        });
    const matchedAcc = matchedId ? accountById.get(matchedId) : undefined;
    const synthCurrency: 'COP' | 'USD' =
      matchedAcc?.currency === 'USD' ||
      topOriginalCurrency === 'USD' ||
      topOriginalCurrency === 'USDT'
        ? 'USD'
        : 'COP';
    const synthBalance =
      synthCurrency === 'USD' && topOriginalAmount !== null
        ? topOriginalAmount
        : topAmountCOP;

    if (synthBalance > 0) {
      balanceUpdates.push({
        accountId: matchedId,
        detectedAccountName:
          matchedAcc?.name ||
          safeStr(obj.description, 70) ||
          detectedEntity ||
          'Cuenta',
        detectedEntity: detectedEntity || matchedAcc?.institution || '',
        balance: synthBalance,
        currency: synthCurrency,
        notes: safeStr(obj.notes, 140),
      });
    }
  }

  // Normalize optional multipleMovements array
  const multipleMovements: ParsedMultiMovementItem[] = Array.isArray(obj.multipleMovements)
    ? obj.multipleMovements.slice(0, 15).flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const rec = entry as Record<string, unknown>;
        const rawItemType = safeStr(rec.type, 15).toLowerCase();
        let itemType: 'expense' | 'income' | 'transfer' =
          rawItemType === 'income' || rawItemType === 'transfer' ? rawItemType : 'expense';

        let itemAccountId = safeStr(rec.accountId, 80);
        if (!accountIds.has(itemAccountId)) {
          itemAccountId = fuzzyMatchAccountId(context.accounts, {
            entity: detectedEntity,
            name: safeStr(rec.description, 60),
          });
        }
        let itemToAccountId = safeStr(rec.toAccountId, 80);
        if (itemType !== 'transfer' || !accountIds.has(itemToAccountId)) {
          itemToAccountId = '';
        }
        if (
          itemType === 'transfer' &&
          (context.accounts.length < 2 || itemAccountId === itemToAccountId)
        ) {
          itemType = 'expense';
          itemToAccountId = '';
        }

        let itemCategoryId = safeStr(rec.categoryId, 80);
        if (itemType === 'transfer') {
          itemCategoryId = '';
        } else {
          const matchedCat = categoryById.get(itemCategoryId);
          if (!matchedCat || matchedCat.type !== itemType) {
            itemCategoryId = context.categories.find((c) => c.type === itemType)?.id ?? '';
          }
        }

        let itemAmountCOP = safePositiveInt(rec.amountCOP);
        const itemOrigAmt = safeNullablePositiveNum(rec.originalAmount);
        const itemOrigCur = safeStr(rec.originalCurrency, 10).toUpperCase() || 'COP';
        if (
          itemAmountCOP === 0 &&
          itemOrigAmt !== null &&
          (itemOrigCur === 'USD' || itemOrigCur === 'USDT')
        ) {
          itemAmountCOP = Math.round(itemOrigAmt * context.usdToCopRate);
        }
        if (itemAmountCOP <= 0) return [];

        const rawItemDate = safeStr(rec.date, 12);
        const itemDate = DATE_REGEX.test(rawItemDate) ? rawItemDate : context.todayDate;
        const itemDesc = safeStr(rec.description, 100) || 'Movimiento desde captura';
        const itemNotes = safeStr(rec.notes, 200);

        return [
          {
            type: itemType,
            amountCOP: itemAmountCOP,
            originalAmount: itemOrigCur === 'COP' ? null : itemOrigAmt,
            originalCurrency: itemOrigCur,
            date: itemDate,
            description: itemDesc,
            accountId: itemAccountId,
            toAccountId: itemToAccountId,
            categoryId: itemCategoryId,
            notes: itemNotes,
          },
        ];
      })
    : [];

  let intent: ScreenshotIntent = 'unknown';
  if (rawIntent === 'balance_update' && balanceUpdates.length > 0) {
    intent = 'balance_update';
  } else if (rawIntent === 'multiple_movements' && multipleMovements.length >= 2) {
    intent = 'multiple_movements';
  } else if (rawIntent === 'multiple_movements' && multipleMovements.length === 1) {
    intent = 'movement';
  } else if (rawIntent === 'movement' || Boolean(obj.isFinancialMovement)) {
    intent = multipleMovements.length >= 2 ? 'multiple_movements' : 'movement';
  } else if (balanceUpdates.length > 0) {
    intent = 'balance_update';
  } else if (multipleMovements.length >= 2) {
    intent = 'multiple_movements';
  } else if (multipleMovements.length === 1 || topAmountCOP > 0) {
    intent = 'movement';
  }

  const isBalanceUpdate = intent === 'balance_update';
  const isFinancialMovement = intent === 'movement' || intent === 'multiple_movements';

  // If intent promoted from a single entry in multipleMovements, adopt its fields
  const promotedSingle =
    intent === 'movement' && topAmountCOP === 0 && multipleMovements.length === 1
      ? multipleMovements[0]
      : null;

  const rawType = safeStr(promotedSingle?.type ?? obj.type, 15).toLowerCase();
  let type: 'expense' | 'income' | 'transfer' =
    rawType === 'income' || rawType === 'transfer' ? rawType : 'expense';

  let accountId = safeStr(promotedSingle?.accountId ?? obj.accountId, 80);
  if (!accountIds.has(accountId)) {
    accountId = fuzzyMatchAccountId(context.accounts, {
      entity: detectedEntity,
      name: safeStr(obj.description, 60),
    });
  }

  let toAccountId = safeStr(promotedSingle?.toAccountId ?? obj.toAccountId, 80);
  if (type !== 'transfer' || !accountIds.has(toAccountId)) {
    toAccountId = '';
  }

  const warnings: string[] = Array.isArray(obj.warnings)
    ? obj.warnings
        .slice(0, 4)
        .map((w) => safeStr(w, 180))
        .filter(Boolean)
    : [];

  // Prevent invalid identical origin/destination transfer
  if (intent === 'movement' && type === 'transfer') {
    if (context.accounts.length < 2) {
      type = 'expense';
      toAccountId = '';
      warnings.push(
        'Parece un traslado entre cuentas, pero necesitas al menos 2 cuentas creadas para registrarlo como Entre cuentas.',
      );
    } else if (accountId && toAccountId && accountId === toAccountId) {
      toAccountId = '';
      warnings.push(
        'Verifica la cuenta de origen y la cuenta de destino antes de guardar el traslado.',
      );
    } else if (!accountId || !toAccountId) {
      warnings.push(
        'Confirma las cuentas de origen y destino del traslado antes de guardar.',
      );
    }
  }

  let categoryId = safeStr(promotedSingle?.categoryId ?? obj.categoryId, 80);
  if (type === 'transfer') {
    categoryId = '';
  } else {
    const matchedCat = categoryById.get(categoryId);
    if (!matchedCat || matchedCat.type !== type) {
      const fallbackCat = context.categories.find((c) => c.type === type);
      categoryId = fallbackCat?.id ?? '';
    }
  }

  let amountCOP = promotedSingle?.amountCOP ?? topAmountCOP;
  const originalAmount = promotedSingle?.originalAmount ?? topOriginalAmount;
  const originalCurrency = promotedSingle?.originalCurrency ?? topOriginalCurrency;

  if (
    amountCOP === 0 &&
    originalAmount !== null &&
    (originalCurrency === 'USD' || originalCurrency === 'USDT')
  ) {
    amountCOP = Math.round(originalAmount * context.usdToCopRate);
  }

  let date = safeStr(promotedSingle?.date ?? obj.date, 12);
  if (!DATE_REGEX.test(date)) {
    date = context.todayDate;
    if (intent === 'movement') {
      warnings.push('No se distinguió la fecha exacta en la captura; se asignó la fecha de hoy.');
    }
  }

  const description =
    safeStr(promotedSingle?.description ?? obj.description, 100) ||
    (type === 'transfer'
      ? 'Traslado entre cuentas'
      : detectedEntity
        ? `Movimiento ${detectedEntity}`
        : 'Movimiento desde captura');

  let notes = safeStr(promotedSingle?.notes ?? obj.notes, 280);
  if (
    originalAmount !== null &&
    originalCurrency !== 'COP' &&
    !notes.includes(originalCurrency)
  ) {
    const currencyNote = `Monto original: ${originalAmount} ${originalCurrency}`;
    notes = notes ? `${notes} · ${currencyNote}`.slice(0, 280) : currencyNote;
  }

  const rawConf = safeStr(obj.confidence, 12).toLowerCase();
  const confidence: ScreenshotConfidence =
    rawConf === 'high' || rawConf === 'low' ? rawConf : 'medium';

  const detectedSummary =
    safeStr(obj.detectedSummary, 160) ||
    (isBalanceUpdate
      ? `Actualización de saldo detectada (${balanceUpdates.length} ${balanceUpdates.length === 1 ? 'cuenta' : 'cuentas'})`
      : intent === 'multiple_movements'
        ? `Se detectaron ${multipleMovements.length} movimientos en la captura`
        : isFinancialMovement
          ? `${description}${detectedEntity ? ` (${detectedEntity})` : ''}`
          : 'La imagen no parece mostrar un comprobante, lista de movimientos ni actualización de saldo.');

  // Deduplicate warnings cleanly
  const uniqueWarnings = Array.from(new Set(warnings)).slice(0, 3);

  const rawDocKind = safeStr(obj.documentKind, 25).toLowerCase();
  const documentKind: 'bank_screenshot' | 'physical_receipt' =
    rawDocKind === 'physical_receipt' ? 'physical_receipt' : 'bank_screenshot';
  const merchantName = safeStr(obj.merchantName, 60);
  const receiptItems = Array.isArray(obj.receiptItems)
    ? obj.receiptItems
        .slice(0, 8)
        .flatMap((entry) => {
          if (!entry || typeof entry !== 'object') return [];
          const rec = entry as Record<string, unknown>;
          const name = safeStr(rec.name, 60);
          const itemAmt = safePositiveInt(rec.amountCOP);
          if (!name || itemAmt <= 0) return [];
          return [{ name, amountCOP: itemAmt }];
        })
    : [];
  const tipCOP = safePositiveInt(obj.tipCOP);
  const suggestSplit = Boolean(obj.suggestSplit);

  return {
    intent,
    isFinancialMovement,
    isBalanceUpdate,
    documentKind,
    merchantName: merchantName || undefined,
    receiptItems: receiptItems.length > 0 ? receiptItems : undefined,
    tipCOP: tipCOP > 0 ? tipCOP : undefined,
    suggestSplit,
    type,
    amountCOP,
    originalAmount: originalCurrency === 'COP' ? null : originalAmount,
    originalCurrency,
    date,
    description,
    accountId,
    toAccountId,
    categoryId,
    notes,
    detectedEntity,
    detectedSummary,
    confidence,
    warnings: uniqueWarnings,
    balanceUpdates: balanceUpdates.length > 0 ? balanceUpdates : undefined,
    multipleMovements: multipleMovements.length > 0 ? multipleMovements : undefined,
  };
}

function extractErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes('api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      status: 503,
      message:
        'El servicio de lectura de capturas no está configurado correctamente en el servidor.',
    };
  }
  if (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('resource_exhausted')
  ) {
    return {
      status: 429,
      message:
        'Se alcanzó temporalmente el límite de lecturas IA. Intenta de nuevo en unos segundos.',
    };
  }
  if (
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('deadline') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('aborted') ||
    lower.includes('timeout')
  ) {
    return {
      status: 503,
      message:
        'El servicio de lectura IA está con alta demanda en este momento. Pulsa "Reintentar" en unos segundos.',
    };
  }
  return {
    status: 502,
    message:
      'No pudimos interpretar la captura en este momento. Pulsa "Reintentar" o registra los datos manualmente.',
  };
}

export async function handleParseTransactionScreenshot(
  req: Request,
  res: Response,
): Promise<void> {
  const user = await verifyFirebaseRequestUser(req);
  if (!user) {
    res.status(401).json({
      error: 'Debes iniciar sesión para analizar capturas de movimientos.',
    });
    return;
  }

  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'El lector de capturas aún no tiene configurada la clave de servicio en el servidor.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  const imageBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

  if (!imageBase64 || imageBase64.length < 100 || imageBase64.length > MAX_BASE64_LENGTH) {
    res.status(400).json({
      error: 'La imagen enviada no es válida o excede el tamaño permitido.',
    });
    return;
  }

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    res.status(400).json({
      error: 'Formato de imagen no soportado. Usa PNG, JPG o WEBP.',
    });
    return;
  }

  const todayDateRaw = safeStr(body?.todayDate, 12);
  const todayDate = DATE_REGEX.test(todayDateRaw)
    ? todayDateRaw
    : new Date().toISOString().slice(0, 10);

  const rawRate = Number(body?.usdToCopRate);
  const usdToCopRate =
    Number.isFinite(rawRate) && rawRate >= 100 && rawRate <= 100_000
      ? rawRate
      : 4200;

  const accounts = sanitizeAccounts(body?.accounts);
  const categories = sanitizeCategories(body?.categories);

  const userContext = buildUserContextText({
    todayDate,
    usdToCopRate,
    accounts,
    categories,
  });

  const systemInstruction = [
    'Eres un experto en lectura de capturas bancarias, actualizaciones de saldo, listados de movimientos y facturas físicas en Colombia (Nequi, Bancolombia, Nu / Cajitas Nu, Daviplata, Davivienda, Lulo Bank, Banco de Bogotá, BBVA, Colpatria, Falabella, RappiPay, Dale!, PSE, Bre-B, Bold, Wompi, Binance/cripto y tirillas POS).',
    'Responde ÚNICAMENTE con un objeto JSON válido (sin markdown ni texto adicional) con esta estructura exacta:',
    '{',
    '  "intent": "balance_update" | "multiple_movements" | "movement" | "unknown",',
    '  "isFinancialMovement": boolean,',
    '  "documentKind": "bank_screenshot" | "physical_receipt",',
    '  "type": "expense" | "income" | "transfer",',
    '  "amountCOP": number,',
    '  "originalAmount": number,',
    '  "originalCurrency": "COP" | "USD" | "USDT",',
    '  "date": "YYYY-MM-DD" o "",',
    '  "description": string,',
    '  "accountId": string,',
    '  "toAccountId": string,',
    '  "categoryId": string,',
    '  "notes": string,',
    '  "detectedEntity": string,',
    '  "detectedSummary": string,',
    '  "confidence": "high" | "medium" | "low",',
    '  "warnings": string[],',
    '  "merchantName": string,',
    '  "receiptItems": [{"name": string, "amountCOP": number}],',
    '  "tipCOP": number,',
    '  "suggestSplit": boolean,',
    '  "balanceUpdates": [{"accountId": string, "detectedAccountName": string, "detectedEntity": string, "balance": number, "currency": "COP"|"USD", "cryptoQuantity": number, "cryptoSymbol": string, "yieldEarned": number, "notes": string}],',
    '  "multipleMovements": [{"type": "expense"|"income"|"transfer", "amountCOP": number, "originalAmount": number, "originalCurrency": string, "date": "YYYY-MM-DD", "description": string, "accountId": string, "toAccountId": string, "categoryId": string, "notes": string}]',
    '}',
    '',
    'REGLAS DE CLASIFICACIÓN ("intent"):',
    '1. "balance_update": pantalla de saldo actual/disponible (inicio Nequi "Disponible $...", resumen Bancolombia, Cajita Nu/Lulo con saldo o rendimientos, deuda actual tarjeta de crédito, o portafolio cripto/Binance). Marca isFinancialMovement=false y llena balanceUpdates[] con cada cuenta visible (1 a 10). Para tarjeta de crédito usa la deuda/saldo utilizado (NO cupo disponible).',
    '2. "multiple_movements": historial o extracto con 2+ movimientos distintos visibles. Marca isFinancialMovement=true y llena multipleMovements[] (hasta 15 ítems).',
    '3. "movement": comprobante individual de transferencia, pago, compra, ingreso o foto de factura física. Marca isFinancialMovement=true. En facturas físicas marca documentKind="physical_receipt", merchantName, receiptItems (hasta 8), tipCOP y suggestSplit=true si es restaurante/bar/salida compartida.',
    '4. "unknown": solo si la imagen NO tiene ninguna relación con dinero, saldos, bancos ni facturas.',
    '',
    'REGLAS NUMÉRICAS Y DE COINCIDENCIA:',
    '- Montos en Colombia: "$ 120.000", "$120.000,00" o "120.000 COP" = 120000 (entero, sin multiplicar centavos). En USD/USDT convierte amountCOP = Math.round(originalAmount * usdToCopRate).',
    '- Usa ÚNICAMENTE los IDs exactos [id: ...] de las listas de CUENTAS y CATEGORÍAS suministradas, o "" si no coincide.',
    '- Usa "transfer" solo entre dos cuentas propias del usuario (con accountId y toAccountId y categoryId="").',
    '- Fechas en español ("02 dic", "Hoy", "Ayer") -> YYYY-MM-DD usando el año de hoy si falta.',
  ].join('\n');

  try {
    const response = await generateContentWithRetry((model) =>
      ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
              {
                text: `Analiza esta imagen financiera y devuelve el JSON estructurado.\n\n${userContext}`,
              },
            ],
          },
        ],
        config: {
          systemInstruction,
          ...(model === GEMINI_MODEL
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: 'application/json',
        },
      }),
    );

    const rawText = extractResponseText(response);
    if (!rawText) {
      res.status(502).json({
        error: 'No recibimos una interpretación válida de la imagen. Intenta de nuevo.',
      });
      return;
    }

    let rawParsed: unknown;
    try {
      rawParsed = JSON.parse(rawText);
    } catch {
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        res.status(502).json({
          error: 'No pudimos estructurar los datos leídos de la captura. Intenta nuevamente.',
        });
        return;
      }
      rawParsed = JSON.parse(jsonMatch[0]);
    }

    const parsed = normalizeParsedPayload(rawParsed, {
      todayDate,
      usdToCopRate,
      accounts,
      categories,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      parsed,
      analyzedAt: Date.now(),
    });
  } catch (err) {
    console.error('Screenshot parse error:', err);
    const { status, message } = extractErrorMessage(err);
    res.status(status).json({ error: message });
  }
}
