import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  CheckCircle2,
  Hash,
  ImageUp,
  Layers,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCw,
  ScanLine,
  Users,
  Wand2,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import { parseTransactionScreenshot } from '../services/screenshotService';
import {
  ACCOUNT_KIND_MAP,
  SCHEMA_LIMITS,
  type AutoCategorizationRule,
  type Category,
  type FinancialAccount,
  type ReceiptCaptureInput,
  type Transaction,
  type TransactionInput,
  type TransactionType,
} from '../types/finance';
import type { ParsedScreenshotTransaction } from '../types/screenshot';
import { matchAutoRule } from '../utils/autoRules';
import {
  formatCOP,
  formatCOPDigits,
  formatCurrencyAmount,
  formatUSD,
  getTodayDateKey,
  isLiabilityKind,
  parseCOPInput,
} from '../utils/format';
import { optimizeScreenshotFile } from '../utils/imageOptimize';
import {
  BalanceUpdateCaptureCard,
  type BalanceUpdateApplicationItem,
} from './BalanceUpdateCaptureCard';
import type { ReceivableSplitPrefill } from './ReceivableDrawer';
import {
  TransactionBatchForm,
  createBatchRowId,
  createEmptyBatchRow,
  type BatchDraftRow,
} from './TransactionBatchForm';

export interface ArchivedCapturePayload {
  input: ReceiptCaptureInput;
  previewDataUrl: string;
  width: number;
  height: number;
}

interface TransactionDrawerProps {
  open: boolean;
  initialMode?: 'manual' | 'capture';
  categories: Category[];
  accounts: FinancialAccount[];
  autoRules?: AutoCategorizationRule[];
  existingTags?: string[];
  usdToCopRate: number;
  binancePrices?: BinancePriceMap;
  editingTransaction: Transaction | null;
  defaultMonthKey: string;
  onClose: () => void;
  onSave: (
    input: TransactionInput,
    editingTransaction: Transaction | null,
  ) => Promise<void>;
  onSaveBatch?: (items: TransactionInput[]) => Promise<void>;
  onApplyBalanceUpdates?: (
    items: BalanceUpdateApplicationItem[],
  ) => Promise<void>;
  onArchiveCapture?: (payload: ArchivedCapturePayload) => Promise<void>;
  onSplitScannedReceipt?: (payload: ReceivableSplitPrefill) => void;
  onNavigateCategories: () => void;
  onNavigateAccounts: () => void;
}

const DEFAULT_TAG_SUGGESTIONS = [
  'Viaje',
  'Impuestos',
  'Trabajo',
  'Hogar',
  'Reembolso',
];

function normalizeTagToken(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ_-]/g, '')
    .slice(0, SCHEMA_LIMITS.TAG_MAX_LENGTH);
}

export function TransactionDrawer({
  open,
  initialMode = 'manual',
  categories,
  accounts,
  autoRules = [],
  existingTags = [],
  usdToCopRate,
  binancePrices = {},
  editingTransaction,
  defaultMonthKey,
  onClose,
  onSave,
  onSaveBatch,
  onApplyBalanceUpdates,
  onArchiveCapture,
  onSplitScannedReceipt,
  onNavigateCategories,
  onNavigateAccounts,
}: TransactionDrawerProps) {
  const [entryMode, setEntryMode] = useState<'single' | 'batch'>('single');
  const [batchRows, setBatchRows] = useState<BatchDraftRow[]>([]);
  const [dismissedBalanceUpdate, setDismissedBalanceUpdate] = useState(false);

  const [type, setType] = useState<TransactionType>('expense');
  const [amountDisplay, setAmountDisplay] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayDateKey());
  const [notes, setNotes] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Screenshot capture & interpretation state
  const [captureExpanded, setCaptureExpanded] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewName, setPreviewName] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] =
    useState<ParsedScreenshotTransaction | null>(null);
  const [zoomPreviewOpen, setZoomPreviewOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const lastUploadedFileRef = useRef<File | null>(null);
  const previewMetaRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const parseSeqRef = useRef(0);
  const wasOpenRef = useRef(false);
  const lastEditIdRef = useRef<string | null>(null);

  const isTransfer = type === 'transfer';

  const matchingCategories = useMemo(
    () => (type === 'transfer' ? [] : categories.filter((c) => c.type === type)),
    [categories, type],
  );

  // Initialize form whenever drawer opens or target transaction changes
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      lastEditIdRef.current = null;
      parseSeqRef.current += 1;
      return;
    }

    const editId = editingTransaction?.id ?? null;
    if (wasOpenRef.current && lastEditIdRef.current === editId) {
      return;
    }
    wasOpenRef.current = true;
    lastEditIdRef.current = editId;

    setError(null);
    setSaving(false);
    setEntryMode('single');
    setDismissedBalanceUpdate(false);
    setDragActive(false);
    setPreviewUrl(null);
    setPreviewName('');
    setAnalyzing(false);
    setCaptureError(null);
    setParsedResult(null);
    setZoomPreviewOpen(false);

    if (editingTransaction) {
      setCaptureExpanded(false);
      setBatchRows([]);
      setType(editingTransaction.type);
      setAmountDisplay(formatCOPDigits(String(editingTransaction.amount)));
      setCategoryId(editingTransaction.categoryId);
      setAccountId(editingTransaction.accountId ?? '');
      setToAccountId(editingTransaction.toAccountId ?? '');
      setDescription(editingTransaction.description);
      setDate(editingTransaction.date);
      setNotes(editingTransaction.notes);
      setTags(editingTransaction.tags ?? []);
      setTagInput('');
    } else {
      setCaptureExpanded(initialMode === 'capture');
      const today = getTodayDateKey();
      const initialDate = today.startsWith(defaultMonthKey)
        ? today
        : `${defaultMonthKey}-01`;
      setType('expense');
      setAmountDisplay('');
      setDescription('');
      setDate(initialDate);
      setNotes('');
      setTags([]);
      setTagInput('');
      const firstExpense = categories.find((c) => c.type === 'expense');
      setCategoryId(firstExpense?.id ?? '');
      const defaultAcc =
        accounts.find((a) => !isLiabilityKind(a.kind) && a.currency === 'COP') ??
        accounts[0];
      const secondAcc = accounts.find((a) => a.id !== defaultAcc?.id);
      setAccountId(defaultAcc?.id ?? '');
      setToAccountId(secondAcc?.id ?? '');
      setBatchRows([
        createEmptyBatchRow({
          categories,
          defaultDate: initialDate,
          defaultAccountId: defaultAcc?.id ?? '',
        }),
        createEmptyBatchRow({
          categories,
          defaultDate: initialDate,
          defaultAccountId: defaultAcc?.id ?? '',
        }),
      ]);
    }
  }, [open, initialMode, editingTransaction, defaultMonthKey, categories, accounts]);

  // Keep selected category aligned when user switches between expense and income
  useEffect(() => {
    if (!open || type === 'transfer') return;
    const stillValid = matchingCategories.some((c) => c.id === categoryId);
    if (!stillValid) {
      if (
        editingTransaction &&
        editingTransaction.type === type &&
        editingTransaction.categoryId === categoryId
      ) {
        return;
      }
      setCategoryId(matchingCategories[0]?.id ?? '');
    }
  }, [open, matchingCategories, categoryId, editingTransaction, type]);

  // Ensure origin and destination accounts are pre-populated and distinct when switching to transfer
  useEffect(() => {
    if (!open || type !== 'transfer') return;
    if (accounts.length === 0) return;

    let resolvedFrom = accountId;
    if (!resolvedFrom) {
      const preferredFrom =
        accounts.find((a) => !isLiabilityKind(a.kind) && a.currency === 'COP') ??
        accounts[0];
      resolvedFrom = preferredFrom?.id ?? '';
      if (resolvedFrom) setAccountId(resolvedFrom);
    }

    if (!toAccountId || toAccountId === resolvedFrom) {
      const fallbackTo = accounts.find((a) => a.id !== resolvedFrom);
      setToAccountId(fallbackTo?.id ?? '');
    }
  }, [open, type, accounts, accountId, toAccountId]);

  const processScreenshotFile = useCallback(
    async (file: File) => {
      if (editingTransaction || saving) return;

      const seq = parseSeqRef.current + 1;
      parseSeqRef.current = seq;
      lastUploadedFileRef.current = file;
      setCaptureExpanded(true);
      setCaptureError(null);
      setError(null);
      setParsedResult(null);
      setAnalyzing(true);

      try {
        const optimized = await optimizeScreenshotFile(file);
        if (parseSeqRef.current !== seq) return;

        setPreviewUrl(optimized.previewDataUrl);
        setPreviewName(optimized.originalName);
        previewMetaRef.current = {
          width: optimized.width,
          height: optimized.height,
        };

        const parsed = await parseTransactionScreenshot({
          imageBase64: optimized.base64Data,
          mimeType: optimized.mimeType,
          usdToCopRate,
          accounts,
          categories,
        });

        if (parseSeqRef.current !== seq) return;
        setParsedResult(parsed);
        setDismissedBalanceUpdate(false);

        if (
          parsed.intent === 'balance_update' &&
          parsed.balanceUpdates &&
          parsed.balanceUpdates.length > 0
        ) {
          // Stay on balance update confirmation card
          setEntryMode('single');
        } else if (
          parsed.intent === 'multiple_movements' &&
          parsed.multipleMovements &&
          parsed.multipleMovements.length >= 2
        ) {
          const populatedRows: BatchDraftRow[] = parsed.multipleMovements.map(
            (item) => {
              let resolvedCategoryId = item.categoryId;
              let resolvedAccountId = item.accountId;
              let matchedRuleKeyword: string | undefined;

              if (item.type !== 'transfer') {
                const ruleHit = matchAutoRule(
                  `${item.description} ${parsed.detectedEntity}`,
                  item.type,
                  autoRules,
                  categories,
                  accounts,
                );
                if (ruleHit) {
                  resolvedCategoryId = ruleHit.categoryId;
                  if (!resolvedAccountId && ruleHit.accountId) {
                    resolvedAccountId = ruleHit.accountId;
                  }
                  matchedRuleKeyword = ruleHit.rule.keyword;
                } else if (!resolvedCategoryId) {
                  resolvedCategoryId =
                    categories.find((c) => c.type === item.type)?.id ?? '';
                }
              }

              return {
                id: createBatchRowId(),
                type: item.type,
                amountDisplay: formatCOPDigits(String(item.amountCOP)),
                description: item.description.slice(
                  0,
                  SCHEMA_LIMITS.DESCRIPTION_MAX,
                ),
                categoryId: resolvedCategoryId,
                accountId: resolvedAccountId,
                toAccountId: item.toAccountId,
                date: item.date,
                notes: item.notes.slice(0, SCHEMA_LIMITS.NOTES_MAX),
                matchedRuleKeyword,
              };
            },
          );
          setBatchRows(populatedRows);
          setEntryMode('batch');
        } else if (parsed.isFinancialMovement) {
          setEntryMode('single');
          setType(parsed.type);
          if (parsed.amountCOP > 0) {
            setAmountDisplay(formatCOPDigits(String(parsed.amountCOP)));
          }
          setDescription(parsed.description.slice(0, SCHEMA_LIMITS.DESCRIPTION_MAX));
          setDate(parsed.date);
          setNotes(parsed.notes.slice(0, SCHEMA_LIMITS.NOTES_MAX));

          if (parsed.type === 'transfer') {
            setCategoryId('');
            setAccountId(parsed.accountId);
            setToAccountId(parsed.toAccountId);
          } else {
            const ruleHit = matchAutoRule(
              `${parsed.description} ${parsed.merchantName ?? ''} ${parsed.detectedEntity}`,
              parsed.type,
              autoRules,
              categories,
              accounts,
            );
            setAccountId(parsed.accountId || ruleHit?.accountId || '');
            setToAccountId('');
            if (ruleHit) {
              setCategoryId(ruleHit.categoryId);
            } else if (parsed.categoryId) {
              setCategoryId(parsed.categoryId);
            } else {
              const fallback = categories.find((c) => c.type === parsed.type);
              setCategoryId(fallback?.id ?? '');
            }
          }
        }
      } catch (err: unknown) {
        if (parseSeqRef.current !== seq) return;
        setCaptureError(
          err instanceof Error
            ? err.message
            : 'No pudimos analizar esta captura. Intenta con otra imagen.',
        );
      } finally {
        if (parseSeqRef.current === seq) {
          setAnalyzing(false);
        }
      }
    },
    [editingTransaction, saving, usdToCopRate, accounts, categories, autoRules],
  );

  // Support Ctrl+V / Cmd+V screenshot paste while drawer is open for new movements
  useEffect(() => {
    if (!open || editingTransaction) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (items) {
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          if (item.kind === 'file' && (item.type.startsWith('image/') || !item.type)) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void processScreenshotFile(file);
              return;
            }
          }
        }
      }
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        const first = files[0];
        if (first && (first.type.startsWith('image/') || !first.type)) {
          e.preventDefault();
          void processScreenshotFile(first);
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, editingTransaction, processScreenshotFile]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (zoomPreviewOpen) {
        setZoomPreviewOpen(false);
        return;
      }
      if (!saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, zoomPreviewOpen, onClose]);

  const suggestedTags = useMemo(() => {
    const selectedLower = new Set(tags.map((t) => t.toLowerCase()));
    const combined: string[] = [];
    const seen = new Set<string>();
    for (const raw of [...existingTags, ...DEFAULT_TAG_SUGGESTIONS]) {
      const clean = normalizeTagToken(raw);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (selectedLower.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      combined.push(clean);
      if (combined.length >= 6) break;
    }
    return combined;
  }, [existingTags, tags]);

  const liveRuleSuggestion = useMemo(() => {
    if (isTransfer || !description.trim() || autoRules.length === 0) return null;
    const hit = matchAutoRule(description, type, autoRules, categories, accounts);
    if (!hit) return null;
    const changesCategory = hit.categoryId && hit.categoryId !== categoryId;
    const changesAccount = hit.accountId && hit.accountId !== accountId;
    if (!changesCategory && !changesAccount) return null;
    return hit;
  }, [isTransfer, description, type, autoRules, categories, accounts, categoryId, accountId]);

  if (!open) return null;

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void processScreenshotFile(file);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processScreenshotFile(file);
    }
  };

  const handleClearCapture = () => {
    parseSeqRef.current += 1;
    setPreviewUrl(null);
    setPreviewName('');
    setAnalyzing(false);
    setCaptureError(null);
    setParsedResult(null);
    setDismissedBalanceUpdate(false);
    setZoomPreviewOpen(false);
  };

  const isOrphanedHistoricCategory =
    !isTransfer &&
    Boolean(editingTransaction) &&
    editingTransaction!.type === type &&
    editingTransaction!.categoryId === categoryId &&
    !matchingCategories.some((c) => c.id === categoryId);

  const hasHistoricOrigin =
    Boolean(editingTransaction?.accountId) &&
    !accounts.some((a) => a.id === editingTransaction!.accountId);

  const hasHistoricDestination =
    Boolean(editingTransaction?.toAccountId) &&
    !accounts.some((a) => a.id === editingTransaction!.toAccountId);

  const hasEnoughAccountsForTransfer =
    accounts.length >= 2 ||
    (Boolean(editingTransaction) &&
      editingTransaction!.type === 'transfer' &&
      Boolean(accountId) &&
      Boolean(toAccountId) &&
      accountId !== toAccountId);

  const handleSwapTransferAccounts = () => {
    if (!accountId && !toAccountId) return;
    setAccountId(toAccountId);
    setToAccountId(accountId);
  };

  const handleOriginChange = (nextOriginId: string) => {
    setAccountId(nextOriginId);
    if (isTransfer && nextOriginId && nextOriginId === toAccountId) {
      // Automatically swap destination so the user never gets stuck on duplicate selection
      setToAccountId(accountId !== nextOriginId ? accountId : '');
    }
  };

  const handleDestinationChange = (nextDestId: string) => {
    setToAccountId(nextDestId);
    if (isTransfer && nextDestId && nextDestId === accountId) {
      setAccountId(toAccountId !== nextDestId ? toAccountId : '');
    }
  };

  const appendTagsFromRaw = (raw: string, baseList: string[] = tags): string[] => {
    const parts = raw.split(/[,;]+/);
    const next = [...baseList];
    const seen = new Set(next.map((t) => t.toLowerCase()));
    for (const part of parts) {
      if (next.length >= SCHEMA_LIMITS.TAG_MAX_COUNT) break;
      const clean = normalizeTagToken(part);
      if (!clean || !SCHEMA_LIMITS.TAG_REGEX.test(clean)) continue;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      next.push(clean);
    }
    return next;
  };

  const handleAddTag = (raw?: string) => {
    const source = raw !== undefined ? raw : tagInput;
    if (!source.trim()) return;
    setTags((prev) => appendTagsFromRaw(source, prev));
    if (raw === undefined) {
      setTagInput('');
    }
  };

  const handleRemoveTag = (target: string) => {
    setTags((prev) => prev.filter((t) => t !== target));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = parseCOPInput(amountDisplay);
    const trimmedDesc = description.trim();
    const trimmedNotes = notes.trim();
    const finalTags = tagInput.trim()
      ? appendTagsFromRaw(tagInput, tags)
      : tags;

    if (
      parsedAmount < SCHEMA_LIMITS.AMOUNT_MIN ||
      parsedAmount > SCHEMA_LIMITS.AMOUNT_MAX
    ) {
      setError('Ingresa un monto mayor a $ 0 en pesos colombianos.');
      return;
    }
    if (!SCHEMA_LIMITS.DATE_REGEX.test(date)) {
      setError('Selecciona una fecha válida.');
      return;
    }

    const chosenAccount = accounts.find((a) => a.id === accountId);
    const resolvedAccountName = chosenAccount
      ? chosenAccount.name
      : editingTransaction &&
          accountId &&
          accountId === editingTransaction.accountId
        ? editingTransaction.accountName
        : '';

    if (isTransfer) {
      if (!accountId || !resolvedAccountName) {
        setError('Selecciona la cuenta de origen.');
        return;
      }
      const chosenDest = accounts.find((a) => a.id === toAccountId);
      const resolvedDestName = chosenDest
        ? chosenDest.name
        : editingTransaction &&
            toAccountId &&
            toAccountId === editingTransaction.toAccountId
          ? editingTransaction.toAccountName
          : '';
      if (!toAccountId || !resolvedDestName) {
        setError('Selecciona la cuenta de destino.');
        return;
      }
      if (accountId === toAccountId) {
        setError('La cuenta de origen y la cuenta de destino deben ser distintas.');
        return;
      }

      const finalDescription =
        trimmedDesc ||
        `${resolvedAccountName} → ${resolvedDestName}`.slice(
          0,
          SCHEMA_LIMITS.DESCRIPTION_MAX,
        );

      setSaving(true);
      try {
        await onSave(
          {
            type: 'transfer',
            amount: parsedAmount,
            categoryId: '',
            categoryName: 'Entre cuentas',
            accountId,
            accountName: resolvedAccountName,
            toAccountId,
            toAccountName: resolvedDestName,
            description: finalDescription,
            date,
            notes: trimmedNotes,
            tags: finalTags,
          },
          editingTransaction,
        );
        if (previewUrl && onArchiveCapture) {
          try {
            await onArchiveCapture({
              input: {
                kind: 'movement',
                title: finalDescription,
                entity: parsedResult?.detectedEntity || resolvedAccountName,
                amountCOP: parsedAmount,
                date,
                accountName: `${resolvedAccountName} → ${resolvedDestName}`.slice(
                  0,
                  SCHEMA_LIMITS.ACCOUNT_NAME_MAX,
                ),
                summary: trimmedNotes || 'Transferencia entre cuentas',
                fileName: previewName || 'captura.jpg',
              },
              previewDataUrl: previewUrl,
              width: previewMetaRef.current.width,
              height: previewMetaRef.current.height,
            });
          } catch {
            // Archiving failure should never block transaction confirmation
          }
        }
        onClose();
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo guardar el movimiento entre cuentas.';
        setError(
          msg.startsWith('{')
            ? 'No pudimos guardar el movimiento en la nube. Verifica los datos e intenta de nuevo.'
            : msg,
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!trimmedDesc) {
      setError('Escribe una descripción breve del movimiento.');
      return;
    }

    const chosenCategory = matchingCategories.find((c) => c.id === categoryId);
    const resolvedCategoryName = chosenCategory
      ? chosenCategory.name
      : isOrphanedHistoricCategory && editingTransaction
        ? editingTransaction.categoryName
        : '';

    if (!categoryId || !resolvedCategoryName) {
      setError('Selecciona una categoría para este movimiento.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          type,
          amount: parsedAmount,
          categoryId,
          categoryName: resolvedCategoryName,
          accountId,
          accountName: resolvedAccountName,
          toAccountId: '',
          toAccountName: '',
          description: trimmedDesc,
          date,
          notes: trimmedNotes,
          tags: finalTags,
        },
        editingTransaction,
      );
      if (previewUrl && onArchiveCapture) {
        try {
          await onArchiveCapture({
            input: {
              kind: 'movement',
              title: trimmedDesc,
              entity: parsedResult?.detectedEntity || resolvedCategoryName,
              amountCOP: parsedAmount,
              date,
              accountName: resolvedAccountName,
              summary:
                trimmedNotes ||
                `${type === 'income' ? 'Ingreso' : 'Gasto'} · ${resolvedCategoryName}`,
              fileName: previewName || 'captura.jpg',
            },
            previewDataUrl: previewUrl,
            width: previewMetaRef.current.width,
            height: previewMetaRef.current.height,
          });
        } catch {
          // Non-blocking archive save
        }
      }
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo guardar el movimiento.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar el movimiento en la nube. Verifica los datos e intenta de nuevo.'
          : msg,
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedOriginAcc = accounts.find((a) => a.id === accountId);
  const selectedDestAcc = accounts.find((a) => a.id === toAccountId);
  const parsedPreviewAmount = parseCOPInput(amountDisplay);

  const isShowingBalanceUpdate =
    !editingTransaction &&
    !dismissedBalanceUpdate &&
    parsedResult?.intent === 'balance_update' &&
    Boolean(parsedResult.balanceUpdates && parsedResult.balanceUpdates.length > 0);

  const isBatchMode = !editingTransaction && !isShowingBalanceUpdate && entryMode === 'batch';

  const handleApplyBalanceUpdatesInternal = async (
    items: BalanceUpdateApplicationItem[],
  ) => {
    if (!onApplyBalanceUpdates) return;
    setSaving(true);
    try {
      await onApplyBalanceUpdates(items);
      if (previewUrl && onArchiveCapture && items.length > 0) {
        try {
          const first = items[0];
          const totalAmount = items.reduce((sum, item) => {
            const valCOP =
              item.account.currency === 'USD'
                ? Math.round(item.nextBalance * usdToCopRate)
                : Math.round(item.nextBalance);
            return sum + Math.max(0, valCOP);
          }, 0);
          const accountLabel =
            items.length === 1
              ? first.account.name
              : `${items.length} cuentas actualizadas`;
          await onArchiveCapture({
            input: {
              kind: 'balance_update',
              title:
                items.length === 1
                  ? `Actualización de saldo · ${first.account.name}`
                  : `Actualización de ${items.length} saldos`,
              entity: first.account.institution || parsedResult?.detectedEntity || '',
              amountCOP: totalAmount,
              date: getTodayDateKey(),
              accountName: accountLabel.slice(0, SCHEMA_LIMITS.ACCOUNT_NAME_MAX),
              summary: items
                .map((it) => `${it.account.name}: ${formatCurrencyAmount(it.nextBalance, it.account.currency)}`)
                .join(' · ')
                .slice(0, SCHEMA_LIMITS.CAPTURE_SUMMARY_MAX),
              fileName: previewName || 'captura-saldo.jpg',
            },
            previewDataUrl: previewUrl,
            width: previewMetaRef.current.width,
            height: previewMetaRef.current.height,
          });
        } catch {
          // Non-blocking archive save
        }
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitBatchInternal = async (items: TransactionInput[]) => {
    setSaving(true);
    try {
      if (onSaveBatch) {
        await onSaveBatch(items);
      } else {
        for (const item of items) {
          await onSave(item, null);
        }
      }
      if (previewUrl && onArchiveCapture && items.length > 0) {
        try {
          const totalCOP = items.reduce((sum, it) => sum + Math.max(0, it.amount), 0);
          const first = items[0];
          await onArchiveCapture({
            input: {
              kind: 'batch',
              title: `${items.length} movimientos desde captura`,
              entity: parsedResult?.detectedEntity || first.accountName || '',
              amountCOP: totalCOP,
              date: first.date || getTodayDateKey(),
              accountName: first.accountName || '',
              summary: items
                .slice(0, 4)
                .map((it) => it.description)
                .join(' · ')
                .slice(0, SCHEMA_LIMITS.CAPTURE_SUMMARY_MAX),
              fileName: previewName || 'captura-lote.jpg',
            },
            previewDataUrl: previewUrl,
            width: previewMetaRef.current.width,
            height: previewMetaRef.current.height,
          });
        } catch {
          // Non-blocking archive save
        }
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="transaction-drawer-title"
      className="fixed inset-0 z-40 flex justify-end bg-[#1C1917]/30"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div
        className={`relative z-10 w-full bg-white h-full border-l border-[#E5DFD5] flex flex-col transition-[max-width] duration-200 ${
          isBatchMode ? 'max-w-xl' : 'max-w-md'
        }`}
      >
        {/* Drawer header */}
        <div className="px-6 py-5 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-[#6B645C]">
              {editingTransaction
                ? 'Editar registro'
                : isShowingBalanceUpdate
                  ? 'Saldo detectado desde captura'
                  : isBatchMode
                    ? parsedResult?.intent === 'multiple_movements'
                      ? 'Varios movimientos detectados · Revisar antes de guardar'
                      : 'Registro múltiple'
                    : parsedResult?.isFinancialMovement
                      ? 'Detectado desde captura · Revisar antes de guardar'
                      : captureExpanded
                        ? 'Lectura de comprobante o saldo'
                        : 'Nuevo registro'}
            </p>
            <h2
              id="transaction-drawer-title"
              className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5"
            >
              {editingTransaction
                ? 'Actualizar movimiento'
                : isShowingBalanceUpdate
                  ? 'Actualizar saldo de cuenta'
                  : isBatchMode
                    ? 'Registrar varios movimientos'
                    : parsedResult?.isFinancialMovement
                      ? 'Confirmar movimiento'
                      : isTransfer
                        ? 'Mover entre cuentas'
                        : 'Registrar movimiento'}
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

        {/* Accessible file & rear-camera inputs shared by banner, dropzone and retry action */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/*"
          onChange={handleFileInputChange}
          className="sr-only"
          tabIndex={-1}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileInputChange}
          className="sr-only"
          tabIndex={-1}
        />

        {/* Form body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-6 flex flex-col gap-5"
        >
          {/* Single vs Batch mode selector (New entries only) */}
          {!editingTransaction && !isShowingBalanceUpdate && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EFE8] rounded-xl">
              <button
                type="button"
                onClick={() => setEntryMode('single')}
                className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  entryMode === 'single'
                    ? 'bg-white text-[#1C1917] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Un movimiento
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('batch')}
                className={`py-2 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  entryMode === 'batch'
                    ? 'bg-white text-[#1B4D3E] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Varios a la vez</span>
              </button>
            </div>
          )}

          {/* Screenshot & Physical Receipt Import Block (New transactions only) */}
          {!editingTransaction && (
            <div>
              {!captureExpanded && !previewUrl && !analyzing && !captureError ? (
                <div className="p-3.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-xl flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-white border border-[#E5DFD5] flex items-center justify-center text-[#1B4D3E] shrink-0">
                      <ScanLine className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#1C1917] leading-snug">
                        Escanear factura, lista o saldo
                      </p>
                      <p className="text-[11px] text-[#6B645C] leading-snug mt-0.5 truncate">
                        Movimientos, saldos de cuentas o Ctrl+V
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureExpanded(true);
                        cameraInputRef.current?.click();
                      }}
                      title="Tomar foto a factura física"
                      aria-label="Tomar foto a factura física"
                      className="h-8 w-8 inline-flex items-center justify-center text-[#1B4D3E] bg-white hover:bg-[#F3EFE8] border border-[#1B4D3E]/30 rounded-lg transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptureExpanded(true);
                        fileInputRef.current?.click();
                      }}
                      className="px-2.5 h-8 text-xs font-medium text-[#1B4D3E] bg-white hover:bg-[#F3EFE8] border border-[#1B4D3E]/30 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Subir
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[#E5DFD5] bg-[#FAF8F5] overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-[#E5DFD5]/80 flex items-center justify-between gap-2 bg-[#F7F4EE]">
                    <div className="flex items-center gap-2 min-w-0">
                      <ScanLine
                        className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-[#1C1917] truncate">
                        Lector de captura
                      </span>
                    </div>
                    {previewUrl || captureError ? (
                      <button
                        type="button"
                        onClick={handleClearCapture}
                        disabled={analyzing}
                        className="text-[11px] font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer whitespace-nowrap"
                      >
                        Quitar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCaptureExpanded(false)}
                        className="text-[11px] font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer whitespace-nowrap"
                      >
                        Ocultar
                      </button>
                    )}
                  </div>

                  {/* Empty Dropzone */}
                  {!previewUrl && !analyzing && (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      className={`m-3 p-5 rounded-lg border border-dashed text-center transition-colors cursor-pointer ${
                        dragActive
                          ? 'border-[#1B4D3E] bg-[#1B4D3E]/5'
                          : 'border-[#CFC6B9] bg-white hover:border-[#1B4D3E]/70'
                      }`}
                    >
                      <div className="mx-auto h-10 w-10 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] flex items-center justify-center text-[#1B4D3E] mb-2.5">
                        <ImageUp className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <p className="text-sm font-medium text-[#1C1917]">
                        Sube una factura, lista de movimientos o captura de saldo
                      </p>
                      <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                        Si subes una captura con tu saldo actual (Nequi, Bancolombia, Nu, Binance, etc.), actualizamos la cuenta directo. También lee listas con varios movimientos y facturas físicas. Pega con Ctrl+V.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            cameraInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Tomar foto</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                        >
                          <span>Elegir imagen</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Scanning State */}
                  {analyzing && (
                    <div className="p-3.5 flex items-center gap-3.5 bg-white">
                      {previewUrl && (
                        <img
                          src={previewUrl}
                          alt="Captura en análisis"
                          className="h-14 w-14 rounded-lg object-cover border border-[#E5DFD5] shrink-0 opacity-85"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium text-[#1C1917]">
                          <Loader2
                            className="w-4 h-4 text-[#1B4D3E] animate-spin shrink-0"
                            aria-hidden="true"
                          />
                          <span>Interpretando imagen...</span>
                        </div>
                        <p className="text-xs text-[#6B645C] mt-1 leading-snug">
                          Identificando si es actualización de saldo, factura o uno o varios movimientos.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Analyzed Result Summary */}
                  {!analyzing && previewUrl && parsedResult && (
                    <div className="p-3.5 bg-white space-y-3">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => setZoomPreviewOpen(true)}
                          className="group relative h-16 w-14 rounded-lg overflow-hidden border border-[#E5DFD5] shrink-0 cursor-pointer"
                          title="Ampliar captura"
                        >
                          <img
                            src={previewUrl}
                            alt={previewName || 'Comprobante cargado'}
                            className="h-full w-full object-cover"
                          />
                          <span className="absolute inset-0 bg-[#1C1917]/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <ZoomIn className="w-4 h-4" aria-hidden="true" />
                          </span>
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {parsedResult.isBalanceUpdate || parsedResult.isFinancialMovement ? (
                              <CheckCircle2
                                className="w-4 h-4 text-[#166534] shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <AlertTriangle
                                className="w-4 h-4 text-[#B45309] shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <p className="text-xs font-semibold text-[#1C1917]">
                              {parsedResult.isBalanceUpdate
                                ? 'Actualización de saldo detectada'
                                : parsedResult.intent === 'multiple_movements'
                                  ? `${parsedResult.multipleMovements?.length ?? 0} movimientos detectados`
                                  : parsedResult.isFinancialMovement
                                    ? parsedResult.documentKind === 'physical_receipt'
                                      ? `Factura física${parsedResult.merchantName ? ` · ${parsedResult.merchantName}` : ''}`
                                      : parsedResult.type === 'transfer'
                                        ? 'Traslado entre cuentas detectado'
                                        : parsedResult.type === 'income'
                                          ? 'Ingreso detectado'
                                          : 'Gasto detectado'
                                    : 'No parece una captura financiera'}
                            </p>
                          </div>

                          <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                            {parsedResult.detectedSummary}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" aria-hidden="true" />
                              <span>Probar otra imagen</span>
                            </button>
                            <span className="text-[#D6CEC2]" aria-hidden="true">
                              ·
                            </span>
                            <button
                              type="button"
                              onClick={() => setZoomPreviewOpen(true)}
                              className="text-[11px] font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                            >
                              Ver imagen
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Extracted Physical Receipt Line Items & Tip */}
                      {parsedResult.receiptItems &&
                        parsedResult.receiptItems.length > 0 && (
                          <div className="pt-2.5 border-t border-[#F0EAE0] space-y-1.5">
                            <p className="text-[11px] font-medium text-[#6B645C] inline-flex items-center gap-1">
                              <ReceiptText className="w-3.5 h-3.5 text-[#1B4D3E]" />
                              <span>Detalle leído de la factura</span>
                            </p>
                            <div className="space-y-1">
                              {parsedResult.receiptItems.slice(0, 6).map((line, i) => (
                                <div
                                  key={`${line.name}-${i}`}
                                  className="flex items-baseline justify-between gap-2 text-[11px]"
                                >
                                  <span className="text-[#1C1917] truncate">
                                    {line.name}
                                  </span>
                                  <span className="num-tabular text-[#6B645C] shrink-0">
                                    {formatCOP(line.amountCOP)}
                                  </span>
                                </div>
                              ))}
                              {parsedResult.tipCOP && parsedResult.tipCOP > 0 && (
                                <div className="flex items-baseline justify-between gap-2 text-[11px] text-[#6B645C] pt-1 border-t border-[#F5F1E9]">
                                  <span>Propina / servicio</span>
                                  <span className="num-tabular font-medium text-[#1C1917]">
                                    {formatCOP(parsedResult.tipCOP)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                      {/* 1-Click Split Handoff into "Me deben" */}
                      {parsedResult.isFinancialMovement &&
                        parsedResult.type === 'expense' &&
                        parsedResult.amountCOP > 0 &&
                        onSplitScannedReceipt && (
                          <div className="pt-2.5 border-t border-[#F0EAE0] flex items-center justify-between gap-2">
                            <span className="text-[11px] text-[#6B645C]">
                              {parsedResult.suggestSplit
                                ? '¿Compartiste esta cuenta?'
                                : '¿Te deben parte de esta factura?'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const billTotal =
                                  parseCOPInput(amountDisplay) ||
                                  parsedResult.amountCOP;
                                const billTitle =
                                  parsedResult.merchantName ||
                                  description.trim() ||
                                  parsedResult.description ||
                                  'Cuenta compartida';
                                const itemSummary = parsedResult.receiptItems
                                  ?.slice(0, 4)
                                  .map((it) => it.name)
                                  .join(', ');
                                onSplitScannedReceipt({
                                  title: billTitle,
                                  totalAmount: billTotal,
                                  date: date || parsedResult.date || getTodayDateKey(),
                                  notes: itemSummary
                                    ? `Factura escaneada (${itemSummary})`
                                    : parsedResult.notes || 'Factura escaneada',
                                });
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#1B4D3E] bg-[#1B4D3E]/10 hover:bg-[#1B4D3E]/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Users className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Dividir en Me deben</span>
                            </button>
                          </div>
                        )}

                      {parsedResult.warnings.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-[#FEF3C7]/60 border border-[#F59E0B]/30 space-y-1">
                          {parsedResult.warnings.map((warning, idx) => (
                            <p
                              key={idx}
                              className="text-[11px] text-[#92400E] leading-snug flex items-start gap-1.5"
                            >
                              <AlertTriangle
                                className="w-3.5 h-3.5 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>{warning}</span>
                            </p>
                          ))}
                        </div>
                      )}

                      {parsedResult.isFinancialMovement && (
                        <p className="text-[11px] text-[#6B645C] border-t border-[#F0EAE0] pt-2">
                          {parsedResult.intent === 'multiple_movements' ? (
                            <>
                              Revisa los movimientos cargados en las filas de abajo y pulsa{' '}
                              <span className="font-medium text-[#1C1917]">
                                Guardar movimientos
                              </span>
                              .
                            </>
                          ) : (
                            <>
                              Revisa los campos prellenados abajo y pulsa{' '}
                              <span className="font-medium text-[#1C1917]">
                                {isTransfer ? 'Registrar traslado' : 'Guardar movimiento'}
                              </span>{' '}
                              para aplicarlo a tus saldos.
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Capture Error */}
                  {!analyzing && captureError && (
                    <div className="px-3.5 pb-3.5 pt-2.5 bg-white space-y-2.5">
                      <p role="alert" className="text-xs text-[#B91C1C] leading-relaxed">
                        {captureError}
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        {lastUploadedFileRef.current && (
                          <button
                            type="button"
                            onClick={() => {
                              if (lastUploadedFileRef.current) {
                                void processScreenshotFile(lastUploadedFileRef.current);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B4D3E] hover:bg-[#143D31] text-white text-xs font-medium transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Reintentar esta imagen</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                        >
                          <span>Elegir otra imagen</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Mode A: Balance Update from Screenshot */}
          {isShowingBalanceUpdate && parsedResult?.balanceUpdates ? (
            <BalanceUpdateCaptureCard
              detectedUpdates={parsedResult.balanceUpdates}
              accounts={accounts}
              usdToCopRate={usdToCopRate}
              binancePrices={binancePrices}
              busy={saving}
              onApply={handleApplyBalanceUpdatesInternal}
              onSwitchToMovement={() => setDismissedBalanceUpdate(true)}
            />
          ) : isBatchMode ? (
            /* Mode B: Batch Multiple Movements */
            <TransactionBatchForm
              rows={batchRows}
              onChangeRows={setBatchRows}
              categories={categories}
              accounts={accounts}
              autoRules={autoRules}
              defaultDate={date}
              saving={saving}
              onSubmitBatch={handleSubmitBatchInternal}
              onCancel={onClose}
            />
          ) : (
            /* Mode C: Single Movement Form */
            <>
          {/* Movement Type Segmented Selector */}
          <div>
            <label className="block text-xs font-medium text-[#6B645C] mb-2">
              Tipo de movimiento
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F3EFE8] rounded-lg">
              <button
                type="button"
                onClick={() => setType('expense')}
                className={`py-2 px-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  type === 'expense'
                    ? 'bg-white text-[#B91C1C] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Gasto
              </button>
              <button
                type="button"
                onClick={() => setType('income')}
                className={`py-2 px-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  type === 'income'
                    ? 'bg-white text-[#166534] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Ingreso
              </button>
              <button
                type="button"
                onClick={() => setType('transfer')}
                className={`py-2 px-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  type === 'transfer'
                    ? 'bg-white text-[#1B4D3E] shadow-xs'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                Entre cuentas
              </button>
            </div>
            {isTransfer && (
              <p className="text-xs text-[#6B645C] mt-1.5 leading-relaxed">
                Mueve dinero entre tus propios productos (ej. cuenta Nu a Cajita Nu o viceversa) sin contarlo como ingreso ni gasto del mes.
              </p>
            )}
          </div>

          {/* Amount COP */}
          <div>
            <label
              htmlFor="tx-amount"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Monto (COP)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-base font-medium num-tabular text-[#6B645C] select-none">
                $
              </span>
              <input
                id="tx-amount"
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
          </div>

          {isTransfer ? (
            /* Transfer Accounts: Origin -> Destination with Quick Swap */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#6B645C]">
                  Cuentas involucradas
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateAccounts();
                  }}
                  className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                >
                  Gestionar cuentas
                </button>
              </div>

              {!hasEnoughAccountsForTransfer ? (
                <div className="p-3.5 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#6B645C] space-y-2">
                  <p>
                    Necesitas al menos dos cuentas registradas para hacer movimientos entre cuentas.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateAccounts();
                    }}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Ir a Cuentas y agregar producto
                  </button>
                </div>
              ) : (
                <>
                  {/* Origin Account */}
                  <div>
                    <label
                      htmlFor="tx-from-account"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Desde (cuenta de origen)
                    </label>
                    <select
                      id="tx-from-account"
                      value={accountId}
                      onChange={(e) => handleOriginChange(e.target.value)}
                      className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                      required
                    >
                      <option value="">Selecciona cuenta de origen</option>
                      {hasHistoricOrigin && editingTransaction && (
                        <option value={editingTransaction.accountId}>
                          {editingTransaction.accountName || 'Cuenta eliminada'} (archivada)
                        </option>
                      )}
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} · {acc.institution} (
                          {formatCurrencyAmount(acc.balance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Quick Invert Button */}
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={handleSwapTransferAccounts}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Invertir origen y destino</span>
                    </button>
                  </div>

                  {/* Destination Account */}
                  <div>
                    <label
                      htmlFor="tx-to-account"
                      className="block text-xs font-medium text-[#6B645C] mb-1.5"
                    >
                      Hacia (cuenta de destino)
                    </label>
                    <select
                      id="tx-to-account"
                      value={toAccountId}
                      onChange={(e) => handleDestinationChange(e.target.value)}
                      className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                      required
                    >
                      <option value="">Selecciona cuenta de destino</option>
                      {hasHistoricDestination && editingTransaction && (
                        <option value={editingTransaction.toAccountId}>
                          {editingTransaction.toAccountName || 'Cuenta eliminada'} (archivada)
                        </option>
                      )}
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} · {acc.institution} (
                          {formatCurrencyAmount(acc.balance, acc.currency)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Dual-Account Balance Impact Preview */}
                  {selectedOriginAcc && selectedDestAcc && (
                    <div className="p-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg space-y-1.5 text-xs text-[#6B645C]">
                      <p className="leading-snug">
                        <span className="font-medium text-[#1C1917]">
                          {selectedOriginAcc.name}:
                        </span>{' '}
                        {isLiabilityKind(selectedOriginAcc.kind)
                          ? `sumará al saldo usado (${ACCOUNT_KIND_MAP[selectedOriginAcc.kind].shortLabel})`
                          : 'se descontará de su saldo disponible'}
                        {selectedOriginAcc.currency === 'USD' && parsedPreviewAmount > 0
                          ? ` (≈ ${formatUSD(Math.round((parsedPreviewAmount / Math.max(usdToCopRate, 1)) * 100) / 100)})`
                          : ''}
                        .
                      </p>
                      <p className="leading-snug">
                        <span className="font-medium text-[#1C1917]">
                          {selectedDestAcc.name}:
                        </span>{' '}
                        {isLiabilityKind(selectedDestAcc.kind)
                          ? 'reducirá el saldo usado / deuda'
                          : 'sumará a su saldo disponible'}
                        {selectedDestAcc.currency === 'USD' && parsedPreviewAmount > 0
                          ? ` (≈ ${formatUSD(Math.round((parsedPreviewAmount / Math.max(usdToCopRate, 1)) * 100) / 100)})`
                          : ''}
                        .
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <>
              {/* Category */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="tx-category"
                    className="block text-xs font-medium text-[#6B645C]"
                  >
                    Categoría
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateCategories();
                    }}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Administrar categorías
                  </button>
                </div>

                {matchingCategories.length === 0 && !isOrphanedHistoricCategory ? (
                  <div className="p-3 bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg text-xs text-[#6B645C]">
                    No tienes categorías de{' '}
                    {type === 'expense' ? 'gasto' : 'ingreso'} activas. Crea una en la sección Categorías para continuar.
                  </div>
                ) : (
                  <select
                    id="tx-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                    required
                  >
                    {isOrphanedHistoricCategory && editingTransaction && (
                      <option value={editingTransaction.categoryId}>
                        {editingTransaction.categoryName} (archivada)
                      </option>
                    )}
                    {matchingCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Account / Financial Product */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="tx-account"
                    className="block text-xs font-medium text-[#6B645C]"
                  >
                    Cuenta o producto financiero
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateAccounts();
                    }}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                  >
                    Gestionar cuentas
                  </button>
                </div>
                <select
                  id="tx-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                >
                  <option value="">Sin cuenta asociada (solo libro mensual)</option>
                  {hasHistoricOrigin && editingTransaction && (
                    <option value={editingTransaction.accountId}>
                      {editingTransaction.accountName || 'Cuenta eliminada'} (archivada)
                    </option>
                  )}
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} · {acc.institution} (
                      {formatCurrencyAmount(acc.balance, acc.currency)})
                    </option>
                  ))}
                </select>

                {selectedOriginAcc && (
                  <p className="text-xs text-[#6B645C] mt-1.5">
                    {(() => {
                      const isLiab = isLiabilityKind(selectedOriginAcc.kind);
                      const usdPreview =
                        selectedOriginAcc.currency === 'USD' &&
                        parsedPreviewAmount > 0
                          ? ` (≈ ${formatUSD(Math.round((parsedPreviewAmount / Math.max(usdToCopRate, 1)) * 100) / 100)} a ${formatCOP(usdToCopRate)}/USD)`
                          : '';
                      return isLiab
                        ? type === 'expense'
                          ? `Sumará al saldo usado de ${selectedOriginAcc.name} (${ACCOUNT_KIND_MAP[selectedOriginAcc.kind].shortLabel}).`
                          : `Reducirá el saldo usado de ${selectedOriginAcc.name}.`
                        : type === 'income'
                          ? `Sumará al saldo disponible de ${selectedOriginAcc.name}${usdPreview}.`
                          : `Descontará del saldo disponible de ${selectedOriginAcc.name}${usdPreview}.`;
                    })()}
                  </p>
                )}
              </div>
            </>
          )}

          {/* Description */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="tx-description"
                className="block text-xs font-medium text-[#6B645C]"
              >
                {isTransfer ? 'Descripción (opcional)' : 'Descripción'}
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {description.length}/{SCHEMA_LIMITS.DESCRIPTION_MAX}
              </span>
            </div>
            <input
              id="tx-description"
              type="text"
              maxLength={SCHEMA_LIMITS.DESCRIPTION_MAX}
              placeholder={
                isTransfer
                  ? selectedOriginAcc && selectedDestAcc
                    ? `Ej. ${selectedOriginAcc.name} → ${selectedDestAcc.name}`
                    : 'Ej. Ahorro a Cajita Nu, paso a Nequi'
                  : type === 'expense'
                    ? 'Ej. Mercado semanal, recibo de energía'
                    : 'Ej. Pago de nómina, consultoría diseño'
              }
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
              required={!isTransfer}
            />
            {liveRuleSuggestion && (
              <div className="mt-1.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#1B4D3E]/8 border border-[#1B4D3E]/25 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[#1C1917] min-w-0 truncate">
                  <Wand2 className="w-3.5 h-3.5 text-[#1B4D3E] shrink-0" />
                  <span className="truncate">
                    Regla “{liveRuleSuggestion.rule.keyword}” →{' '}
                    <strong>{liveRuleSuggestion.categoryName}</strong>
                    {liveRuleSuggestion.accountName
                      ? ` · ${liveRuleSuggestion.accountName}`
                      : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryId(liveRuleSuggestion.categoryId);
                    if (liveRuleSuggestion.accountId) {
                      setAccountId(liveRuleSuggestion.accountId);
                    }
                  }}
                  className="font-semibold text-[#1B4D3E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Aplicar
                </button>
              </div>
            )}
          </div>

          {/* Date */}
          <div>
            <label
              htmlFor="tx-date"
              className="block text-xs font-medium text-[#6B645C] mb-1.5"
            >
              Fecha
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-11 px-3.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm num-tabular text-[#1C1917] outline-none transition-colors"
              required
            />
          </div>

          {/* Optional Notes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="tx-notes"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Nota adicional (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {notes.length}/{SCHEMA_LIMITS.NOTES_MAX}
              </span>
            </div>
            <textarea
              id="tx-notes"
              rows={3}
              maxLength={SCHEMA_LIMITS.NOTES_MAX}
              placeholder={
                isTransfer
                  ? 'Motivo del traslado, meta de ahorro o referencia...'
                  : 'Referencia, medio de pago o detalle adicional...'
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white rounded-lg text-sm text-[#1C1917] outline-none transition-colors resize-none"
            />
          </div>

          {/* Optional Project / Hashtag Tags */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="tx-tags"
                className="block text-xs font-medium text-[#6B645C]"
              >
                Etiquetas / proyecto (opcional)
              </label>
              <span className="text-[11px] num-tabular text-[#8C847A]">
                {tags.length}/{SCHEMA_LIMITS.TAG_MAX_COUNT}
              </span>
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-md bg-[#1B4D3E]/10 text-[#1B4D3E] text-xs font-medium"
                  >
                    <span>#{tag}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag)}
                      aria-label={`Quitar etiqueta ${tag}`}
                      className="h-4 w-4 inline-flex items-center justify-center rounded hover:bg-[#1B4D3E]/15 transition-colors cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Hash
                  className="w-3.5 h-3.5 text-[#8C847A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="tx-tags"
                  type="text"
                  maxLength={SCHEMA_LIMITS.TAG_MAX_LENGTH}
                  disabled={tags.length >= SCHEMA_LIMITS.TAG_MAX_COUNT}
                  placeholder={
                    tags.length >= SCHEMA_LIMITS.TAG_MAX_COUNT
                      ? 'Máximo 6 etiquetas por movimiento'
                      : 'Ej. ViajeCartagena, Impuestos, Trabajo'
                  }
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  className="w-full h-10 pl-8 pr-3 bg-[#FAF8F5] border border-[#E5DFD5] focus:border-[#1B4D3E] focus:bg-white disabled:opacity-60 rounded-lg text-sm text-[#1C1917] outline-none transition-colors"
                />
              </div>
              <button
                type="button"
                onClick={() => handleAddTag()}
                disabled={
                  !tagInput.trim() || tags.length >= SCHEMA_LIMITS.TAG_MAX_COUNT
                }
                aria-label="Agregar etiqueta"
                className="h-10 px-3 inline-flex items-center gap-1 text-xs font-medium text-[#1B4D3E] bg-[#FAF8F5] hover:bg-[#F3EFE8] disabled:opacity-40 border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Agregar</span>
              </button>
            </div>

            {suggestedTags.length > 0 &&
              tags.length < SCHEMA_LIMITS.TAG_MAX_COUNT && (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-2">
                  <span className="text-[11px] text-[#8C847A]">Sugeridas:</span>
                  {suggestedTags.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => handleAddTag(sug)}
                      className="text-xs font-medium text-[#1B4D3E] hover:underline underline-offset-2 cursor-pointer"
                    >
                      +#{sug}
                    </button>
                  ))}
                </div>
              )}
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
              disabled={
                saving ||
                analyzing ||
                (isTransfer
                  ? !hasEnoughAccountsForTransfer
                  : matchingCategories.length === 0 && !isOrphanedHistoricCategory)
              }
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving
                ? 'Guardando...'
                : analyzing
                  ? 'Leyendo captura...'
                  : editingTransaction
                    ? 'Guardar cambios'
                    : isTransfer
                      ? 'Registrar traslado'
                      : 'Guardar movimiento'}
            </button>
          </div>
            </>
          )}
        </form>
      </div>

      {/* Full-size Screenshot Inspection Lightbox */}
      {zoomPreviewOpen && previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/75 p-4 sm:p-8"
          onClick={() => setZoomPreviewOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Vista ampliada de la captura"
        >
          <div
            className="relative max-w-2xl max-h-[88vh] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomPreviewOpen(false)}
              aria-label="Cerrar vista ampliada"
              className="absolute -top-3 -right-3 h-9 w-9 rounded-full bg-white text-[#1C1917] shadow-md flex items-center justify-center hover:bg-[#FAF8F5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewUrl}
              alt={previewName || 'Captura ampliada'}
              className="max-h-[84vh] w-auto rounded-xl border border-white/20 shadow-2xl object-contain bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
