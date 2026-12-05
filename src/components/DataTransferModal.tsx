import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import type { BinancePriceMap } from '../services/binanceService';
import type { RestoreFullBackupResult } from '../services/financeService';
import type {
  AutoCategorizationRule,
  Category,
  CategoryBudget,
  Debt,
  FinancialAccount,
  FlowType,
  Receivable,
  RecurringExpense,
  SavingsGoal,
  Transaction,
  TransactionInput,
  UserProfile,
} from '../types/finance';
import {
  BANK_PRESET_INFO,
  buildImportPreviewRows,
  decodeCsvBuffer,
  downloadSampleBankCSV,
  inferCategoryId,
  parseCsvDocument,
  type BankPresetId,
  type CsvColumnMapping,
  type ImportPreviewRow,
  type ParsedCsvDocument,
} from '../utils/csvImport';
import {
  exportAccountsSnapshotToCSV,
  exportFinancialReportPDF,
  exportTransactionsToCSV,
  type CsvDelimiter,
} from '../utils/exportData';
import {
  KAUDAL_BACKUP_MAX_BYTES,
  downloadFullBackupJSON,
  parseAndValidateFullBackup,
  type KaudalFullBackupPayload,
  type ParsedBackupResult,
} from '../utils/fullBackup';
import { formatCOP, formatShortDate, getTodayDateKey } from '../utils/format';
import {
  isDateInPeriod,
  resolvePeriodBounds,
  type PeriodSelection,
} from '../utils/periodFilter';

export type DataTransferTab = 'export' | 'import' | 'backup';
type ExportScope = 'period' | 'year' | 'all';

interface DataTransferModalProps {
  open: boolean;
  initialTab?: DataTransferTab;
  period: PeriodSelection;
  userDisplayName: string;
  userProfile: UserProfile | null;
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  debts: Debt[];
  receivables: Receivable[];
  recurringExpenses: RecurringExpense[];
  budgets: CategoryBudget[];
  goals: SavingsGoal[];
  usdToCopRate: number;
  binancePrices: BinancePriceMap;
  autoRules?: AutoCategorizationRule[];
  onClose: () => void;
  onImportTransactions: (
    items: TransactionInput[],
    targetAccount: FinancialAccount | null,
    updateAccountBalance: boolean,
  ) => Promise<{ importedCount: number; skippedCount: number }>;
  onRestoreFullBackup: (
    payload: KaudalFullBackupPayload,
    options: { restorePreferences: boolean },
  ) => Promise<RestoreFullBackupResult>;
  onShowToast: (text: string, tone?: 'neutral' | 'error') => void;
}

export function DataTransferModal({
  open,
  initialTab = 'export',
  period,
  userDisplayName,
  userProfile,
  transactions,
  categories,
  accounts,
  debts,
  receivables,
  recurringExpenses,
  budgets,
  goals,
  usdToCopRate,
  binancePrices,
  autoRules = [],
  onClose,
  onImportTransactions,
  onRestoreFullBackup,
  onShowToast,
}: DataTransferModalProps) {
  const [activeTab, setActiveTab] = useState<DataTransferTab>(initialTab);

  // Export tab state
  const [exportScope, setExportScope] = useState<ExportScope>('period');
  const [csvDelimiter, setCsvDelimiter] = useState<CsvDelimiter>(';');
  const [includePatrimonyInPdf, setIncludePatrimonyInPdf] = useState(true);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Import tab state
  const [bankPreset, setBankPreset] = useState<BankPresetId>('auto');
  const [fileName, setFileName] = useState('');
  const [parsedDoc, setParsedDoc] = useState<ParsedCsvDocument | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [showMappingEditor, setShowMappingEditor] = useState(false);
  const [invertSigns, setInvertSigns] = useState(false);
  const [targetAccountId, setTargetAccountId] = useState('');
  const [updateAccountBalance, setUpdateAccountBalance] = useState(false);
  const [previewRows, setPreviewRows] = useState<ImportPreviewRow[]>([]);
  const [skippedOnParse, setSkippedOnParse] = useState(0);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);

  // Full JSON backup & restore tab state
  const [backupFileName, setBackupFileName] = useState('');
  const [parsedBackup, setParsedBackup] = useState<ParsedBackupResult | null>(
    null,
  );
  const [restorePreferences, setRestorePreferences] = useState(true);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [isDraggingBackup, setIsDraggingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setParseError(null);
      setBackupError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing && !exportingPdf && !restoringBackup) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, importing, exportingPdf, restoringBackup, onClose]);

  const periodBounds = useMemo(() => resolvePeriodBounds(period), [period]);
  const activeYear = period.anchorDate.slice(0, 4);

  const scopedExportData = useMemo(() => {
    let list: Transaction[];
    let label: string;
    let slug: string;

    if (exportScope === 'period') {
      list = transactions.filter((tx) => isDateInPeriod(tx.date, periodBounds));
      label = periodBounds.label;
      slug =
        period.mode === 'month'
          ? period.anchorDate.slice(0, 7)
          : `${periodBounds.startDate}_a_${periodBounds.endDate}`;
    } else if (exportScope === 'year') {
      list = transactions.filter((tx) => tx.date.startsWith(`${activeYear}-`));
      label = `Año ${activeYear}`;
      slug = activeYear;
    } else {
      list = transactions;
      label = 'Historial completo';
      slug = `completo-${getTodayDateKey()}`;
    }

    let income = 0;
    let expense = 0;
    for (const tx of list) {
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense') expense += tx.amount;
    }

    return {
      list,
      label,
      slug,
      income,
      expense,
      net: income - expense,
    };
  }, [transactions, exportScope, periodBounds, period.mode, period.anchorDate, activeYear]);

  // Rebuild preview rows whenever parsedDoc, mapping, or invertSigns changes
  const rebuildPreview = (
    doc: ParsedCsvDocument,
    nextMapping: CsvColumnMapping,
    nextInvert: boolean,
    presetLabel: string,
  ) => {
    const { rows, skippedCount } = buildImportPreviewRows({
      doc,
      mapping: nextMapping,
      categories,
      existingTransactions: transactions,
      invertSigns: nextInvert,
      defaultNotesTag: presetLabel ? `CSV ${presetLabel}` : 'Importado CSV',
      autoRules,
    });
    setPreviewRows(rows);
    setSkippedOnParse(skippedCount);
    if (rows.length === 0) {
      setParseError(
        'No encontramos filas válidas con fecha y monto. Revisa el ajuste de columnas abajo o prueba otro archivo.',
      );
      setShowMappingEditor(true);
    } else {
      setParseError(null);
    }
  };

  const handleProcessFile = async (file: File) => {
    setParseError(null);
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('text')) {
      setParseError('Selecciona un archivo en formato CSV (.csv).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setParseError('El archivo supera el tamaño máximo permitido (5 MB).');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const text = decodeCsvBuffer(buffer);
      const doc = parseCsvDocument(text);

      if (doc.headers.length < 2 || doc.dataRows.length === 0) {
        setParseError(
          'El archivo parece estar vacío o no tiene columnas reconocibles.',
        );
        return;
      }

      setFileName(file.name);
      setParsedDoc(doc);
      setMapping(doc.mapping);

      // Auto-select matching account if user has one with the detected bank name
      const detected = bankPreset === 'auto' ? doc.detectedPreset : bankPreset;
      if (!targetAccountId && detected !== 'generic') {
        const matchAcc = accounts.find((acc) => {
          const hay = `${acc.name} ${acc.institution} ${acc.brandKey}`.toLowerCase();
          return hay.includes(detected);
        });
        if (matchAcc) {
          setTargetAccountId(matchAcc.id);
        }
      }

      const label =
        detected !== 'generic' ? BANK_PRESET_INFO[detected].label : '';
      rebuildPreview(doc, doc.mapping, invertSigns, label);
    } catch {
      setParseError(
        'No pudimos leer este archivo CSV. Verifica que sea un extracto CSV válido.',
      );
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleProcessFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleProcessFile(file);
    }
  };

  const handleMappingChange = (patch: Partial<CsvColumnMapping>) => {
    if (!parsedDoc || !mapping) return;
    const nextMapping = { ...mapping, ...patch };
    setMapping(nextMapping);
    const effectivePreset =
      bankPreset === 'auto' ? parsedDoc.detectedPreset : bankPreset;
    const label =
      effectivePreset !== 'generic' ? BANK_PRESET_INFO[effectivePreset].label : '';
    rebuildPreview(parsedDoc, nextMapping, invertSigns, label);
  };

  const handleToggleInvertSigns = () => {
    const nextInvert = !invertSigns;
    setInvertSigns(nextInvert);
    if (parsedDoc && mapping) {
      const effectivePreset =
        bankPreset === 'auto' ? parsedDoc.detectedPreset : bankPreset;
      const label =
        effectivePreset !== 'generic' ? BANK_PRESET_INFO[effectivePreset].label : '';
      rebuildPreview(parsedDoc, mapping, nextInvert, label);
    }
  };

  const handleToggleRowSelected = (rowId: string) => {
    setPreviewRows((prev) =>
      prev.map((row) =>
        row.id === rowId ? { ...row, selected: !row.selected } : row,
      ),
    );
  };

  const handleToggleAllRows = (selectAll: boolean) => {
    setPreviewRows((prev) =>
      prev.map((row) => ({
        ...row,
        selected: selectAll ? true : false,
      })),
    );
  };

  const handleToggleRowType = (rowId: string) => {
    setPreviewRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const nextType: FlowType = row.type === 'expense' ? 'income' : 'expense';
        return {
          ...row,
          type: nextType,
          categoryId: inferCategoryId(row.description, nextType, categories, autoRules),
        };
      }),
    );
  };

  const handleChangeRowCategory = (rowId: string, categoryId: string) => {
    setPreviewRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, categoryId } : row)),
    );
  };

  const resetImportState = () => {
    setFileName('');
    setParsedDoc(null);
    setMapping(null);
    setPreviewRows([]);
    setSkippedOnParse(0);
    setParseError(null);
    setShowMappingEditor(false);
  };

  const importSummary = useMemo(() => {
    let selectedCount = 0;
    let duplicateCount = 0;
    let incomeTotal = 0;
    let expenseTotal = 0;
    for (const row of previewRows) {
      if (row.isDuplicate) duplicateCount += 1;
      if (row.selected) {
        selectedCount += 1;
        if (row.type === 'income') incomeTotal += row.amount;
        else expenseTotal += row.amount;
      }
    }
    return { selectedCount, duplicateCount, incomeTotal, expenseTotal };
  }, [previewRows]);

  const handleExportCsv = () => {
    if (scopedExportData.list.length === 0) {
      onShowToast('No hay movimientos en ese periodo para exportar.', 'error');
      return;
    }
    const count = exportTransactionsToCSV({
      transactions: scopedExportData.list,
      categories,
      accounts,
      fileSlug: scopedExportData.slug,
      delimiter: csvDelimiter,
    });
    onShowToast(
      `Excel/CSV descargado con ${count} ${count === 1 ? 'movimiento' : 'movimientos'}.`,
    );
  };

  const handleExportPatrimonyCsv = () => {
    if (accounts.length === 0 && debts.filter((d) => d.status === 'active').length === 0) {
      onShowToast('Aún no tienes cuentas o deudas activas para exportar.', 'error');
      return;
    }
    const count = exportAccountsSnapshotToCSV({
      accounts,
      debts,
      usdToCopRate,
      binancePrices,
      delimiter: csvDelimiter,
    });
    onShowToast(`Respaldo de cuentas y deudas descargado (${count} registros).`);
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await exportFinancialReportPDF({
        periodLabel: scopedExportData.label,
        fileSlug: scopedExportData.slug,
        userDisplayName,
        transactions: scopedExportData.list,
        categories,
        accounts,
        debts,
        usdToCopRate,
        binancePrices,
        includePatrimony: includePatrimonyInPdf,
      });
      onShowToast(`Reporte PDF de ${scopedExportData.label} descargado.`);
    } catch {
      onShowToast('No se pudo generar el reporte PDF.', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCommitImport = async () => {
    const selectedRows = previewRows.filter((r) => r.selected);
    if (selectedRows.length === 0) {
      setParseError('Selecciona al menos un movimiento para importar.');
      return;
    }

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    const targetAccount =
      accounts.find((a) => a.id === targetAccountId) ?? null;

    const payload: TransactionInput[] = [];
    for (const row of selectedRows) {
      const cat =
        categoryMap.get(row.categoryId) ??
        categories.find((c) => c.type === row.type);
      if (!cat) continue;
      payload.push({
        type: row.type,
        amount: row.amount,
        categoryId: cat.id,
        categoryName: cat.name,
        accountId: targetAccount?.id ?? '',
        accountName: targetAccount?.name ?? '',
        toAccountId: '',
        toAccountName: '',
        description: row.description,
        date: row.date,
        notes: row.notes,
      });
    }

    if (payload.length === 0) {
      setParseError(
        'Asegúrate de tener categorías creadas antes de importar movimientos.',
      );
      return;
    }

    setImporting(true);
    setParseError(null);
    try {
      const result = await onImportTransactions(
        payload,
        targetAccount,
        updateAccountBalance && Boolean(targetAccount),
      );
      resetImportState();
      onClose();
      onShowToast(
        result.skippedCount > 0
          ? `${result.importedCount} movimientos importados (${result.skippedCount} omitidos).`
          : `${result.importedCount} ${result.importedCount === 1 ? 'movimiento importado' : 'movimientos importados'} correctamente.`,
      );
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : 'No pudimos guardar los movimientos importados.',
      );
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadFullBackup = () => {
    const { totalRecords } = downloadFullBackupJSON({
      userDisplayName,
      userProfile,
      categories,
      accounts,
      transactions,
      debts,
      receivables,
      recurringExpenses,
      budgets,
      goals,
      autoRules,
    });
    onShowToast(
      `Respaldo completo JSON descargado (${totalRecords} ${totalRecords === 1 ? 'registro' : 'registros'}).`,
    );
  };

  const resetBackupState = () => {
    setBackupFileName('');
    setParsedBackup(null);
    setBackupError(null);
  };

  const handleProcessBackupFile = async (file: File) => {
    setBackupError(null);
    if (
      !file.name.toLowerCase().endsWith('.json') &&
      !file.type.includes('json')
    ) {
      setBackupError('Selecciona un archivo de respaldo en formato JSON (.json).');
      return;
    }
    if (file.size > KAUDAL_BACKUP_MAX_BYTES) {
      setBackupError(
        'El archivo supera el tamaño máximo permitido (10 MB).',
      );
      return;
    }

    try {
      const text = await file.text();
      const result = parseAndValidateFullBackup(text);
      setBackupFileName(file.name);
      setParsedBackup(result);
      setRestorePreferences(result.counts.hasPreferences);
    } catch (err) {
      setParsedBackup(null);
      setBackupFileName('');
      setBackupError(
        err instanceof Error
          ? err.message
          : 'No pudimos leer este archivo de respaldo JSON.',
      );
    }
  };

  const handleBackupFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleProcessBackupFile(file);
    }
    e.target.value = '';
  };

  const handleBackupDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingBackup(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleProcessBackupFile(file);
    }
  };

  const handleCommitRestoreBackup = async () => {
    if (!parsedBackup) return;
    setRestoringBackup(true);
    setBackupError(null);
    try {
      const result = await onRestoreFullBackup(parsedBackup.payload, {
        restorePreferences:
          restorePreferences && parsedBackup.counts.hasPreferences,
      });
      resetBackupState();
      onClose();
      if (result.totalRestored === 0 && !result.preferencesRestored) {
        onShowToast(
          `Todo estaba al día (${result.totalSkipped} registros ya existían y se omitieron).`,
        );
      } else {
        const parts: string[] = [];
        if (result.totalRestored > 0) {
          parts.push(
            `${result.totalRestored} ${result.totalRestored === 1 ? 'registro restaurado' : 'registros restaurados'}`,
          );
        }
        if (result.preferencesRestored) {
          parts.push('preferencias sincronizadas');
        }
        if (result.totalSkipped > 0) {
          parts.push(`${result.totalSkipped} duplicados omitidos`);
        }
        onShowToast(`Respaldo aplicado: ${parts.join(' · ')}.`);
      }
    } catch (err) {
      setBackupError(
        err instanceof Error
          ? err.message
          : 'No pudimos completar la restauración del respaldo.',
      );
    } finally {
      setRestoringBackup(false);
    }
  };

  if (!open) return null;

  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const incomeCategories = categories.filter((c) => c.type === 'income');

  const currentInventoryItems = [
    { label: 'Cuentas', count: accounts.length },
    { label: 'Movimientos', count: transactions.length },
    { label: 'Categorías', count: categories.length },
    { label: 'Deudas', count: debts.length },
    { label: 'Me deben', count: receivables.length },
    { label: 'Gastos fijos', count: recurringExpenses.length },
    { label: 'Presupuestos', count: budgets.length },
    { label: 'Metas', count: goals.length },
    { label: 'Reglas auto', count: autoRules.length },
  ];

  const isBusy = importing || exportingPdf || restoringBackup;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-transfer-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#1C1917]/40 backdrop-blur-[1px]"
        onClick={() => {
          if (!isBusy) onClose();
        }}
        aria-hidden="true"
      />

      {/* Modal Panel */}
      <div className="relative z-10 w-full sm:max-w-3xl max-h-[92vh] flex flex-col bg-[#FAF8F5] border border-[#E5DFD5] rounded-t-2xl sm:rounded-2xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-4 bg-white border-b border-[#E5DFD5] flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-xs font-medium text-[#6B645C] mb-0.5">
              Portabilidad, extractos y respaldo integral
            </p>
            <h2
              id="data-transfer-title"
              className="font-editorial text-2xl font-medium tracking-tight text-[#1C1917]"
            >
              Exportar, importar y respaldar
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Cerrar ventana"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-5 sm:px-6 py-3 bg-[#F3EFE8]/70 border-b border-[#E5DFD5] shrink-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-white border border-[#E5DFD5] rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              disabled={isBusy}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'export'
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5]'
              }`}
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Exportar</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              disabled={isBusy}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'import'
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5]'
              }`}
            >
              <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Importar CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backup')}
              disabled={isBusy}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                activeTab === 'backup'
                  ? 'bg-[#1B4D3E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5]'
              }`}
            >
              <Database className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Respaldo JSON</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {activeTab === 'export' ? (
            <>
              {/* Scope selector */}
              <div className="surface-card rounded-xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1917]">
                      1. Elige el periodo a exportar
                    </h3>
                    <p className="text-xs text-[#6B645C]">
                      Las cifras en el archivo descargado siempre salen completas, incluso si el modo privacidad está activo.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'period',
                        title: 'Periodo activo',
                        sub: periodBounds.label,
                      },
                      {
                        id: 'year',
                        title: `Año ${activeYear}`,
                        sub: 'Ideal para declaración de renta',
                      },
                      {
                        id: 'all',
                        title: 'Todo el historial',
                        sub: 'Respaldo completo',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = exportScope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExportScope(opt.id)}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#1B4D3E]/6 border-[#1B4D3E] text-[#1C1917]'
                            : 'bg-[#FAF8F5] border-[#E5DFD5] text-[#6B645C] hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1C1917]">
                            {opt.title}
                          </span>
                          {selected && (
                            <Check
                              className="w-4 h-4 text-[#1B4D3E] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="text-xs text-[#6B645C] mt-0.5 truncate">
                          {opt.sub}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* Live Scope Summary Strip */}
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#EFEAE1]">
                  <div>
                    <p className="text-[11px] text-[#8C847A]">Movimientos</p>
                    <p className="num-tabular text-sm font-semibold text-[#1C1917] mt-0.5">
                      {scopedExportData.list.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#8C847A]">Ingresos</p>
                    <p className="num-tabular text-sm font-semibold text-[#166534] mt-0.5">
                      {formatCOP(scopedExportData.income)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#8C847A]">Gastos</p>
                    <p className="num-tabular text-sm font-semibold text-[#B91C1C] mt-0.5">
                      {formatCOP(scopedExportData.expense)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Export Options Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* PDF Report Card */}
                <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#1C1917]">
                          Reporte financiero PDF
                        </h3>
                        <p className="text-xs text-[#6B645C] mt-0.5 leading-relaxed">
                          Resumen ejecutivo limpio con totales, desglose por categoría y libro detallado listo para contador o renta.
                        </p>
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 text-xs text-[#1C1917] pt-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includePatrimonyInPdf}
                        onChange={(e) =>
                          setIncludePatrimonyInPdf(e.target.checked)
                        }
                        className="w-4 h-4 rounded accent-[#1B4D3E] cursor-pointer"
                      />
                      <span>Incluir estado de cuentas, activos y pasivos</span>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportPdf}
                    disabled={exportingPdf}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {exportingPdf ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Descargar reporte PDF</span>
                  </button>
                </div>

                {/* Excel / CSV Card */}
                <div className="surface-card rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#F3EFE8] text-[#1B4D3E] border border-[#E5DFD5] flex items-center justify-center shrink-0">
                        <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#1C1917]">
                          Excel / CSV de movimientos
                        </h3>
                        <p className="text-xs text-[#6B645C] mt-0.5 leading-relaxed">
                          Incluye tildes en español (UTF-8) y columna de flujo neto lista para sumar en Excel o Google Sheets.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[11px] font-medium text-[#6B645C] shrink-0">
                        Separador:
                      </span>
                      <div className="inline-flex rounded-lg border border-[#E5DFD5] bg-[#FAF8F5] p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setCsvDelimiter(';')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                            csvDelimiter === ';'
                              ? 'bg-white text-[#1B4D3E] shadow-2xs'
                              : 'text-[#6B645C] hover:text-[#1C1917]'
                          }`}
                        >
                          Punto y coma (;)
                        </button>
                        <button
                          type="button"
                          onClick={() => setCsvDelimiter(',')}
                          className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                            csvDelimiter === ','
                              ? 'bg-white text-[#1B4D3E] shadow-2xs'
                              : 'text-[#6B645C] hover:text-[#1C1917]'
                          }`}
                        >
                          Coma (,)
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer"
                  >
                    <Download
                      className="w-4 h-4 text-[#1B4D3E]"
                      aria-hidden="true"
                    />
                    <span>Descargar Excel / CSV</span>
                  </button>
                </div>
              </div>

              {/* Secondary Patrimony Snapshot CSV */}
              <div className="surface-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[#F3EFE8] text-[#1B4D3E] flex items-center justify-center shrink-0">
                    <Landmark className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">
                      Respaldo de cuentas y deudas (CSV)
                    </p>
                    <p className="text-xs text-[#6B645C]">
                      Foto actual de tus {accounts.length} productos y{' '}
                      {debts.filter((d) => d.status === 'active').length} deudas activas en COP y USD.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportPatrimonyCsv}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#1B4D3E]" aria-hidden="true" />
                  <span>Descargar patrimonio</span>
                </button>
              </div>
            </>
          ) : activeTab === 'import' ? (
            <>
              {/* Bank Preset Selector */}
              <div className="surface-card rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1917]">
                      Banco o formato del extracto
                    </h3>
                    <p className="text-xs text-[#6B645C]">
                      {BANK_PRESET_INFO[bankPreset].hint}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={downloadSampleBankCSV}
                    className="text-xs font-medium text-[#1B4D3E] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Descargar CSV de ejemplo
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    ['auto', 'bancolombia', 'nequi', 'nu', 'generic'] as BankPresetId[]
                  ).map((presetId) => {
                    const active = bankPreset === presetId;
                    return (
                      <button
                        key={presetId}
                        type="button"
                        onClick={() => setBankPreset(presetId)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1B4D3E] text-white border-[#1B4D3E]'
                            : 'bg-[#FAF8F5] text-[#6B645C] border-[#E5DFD5] hover:text-[#1C1917] hover:bg-white'
                        }`}
                      >
                        {BANK_PRESET_INFO[presetId].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* File Dropzone or Loaded File Header */}
              {!parsedDoc ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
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
                  className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-[#1B4D3E] bg-[#1B4D3E]/5'
                      : 'border-[#D6CEC2] bg-white hover:border-[#1B4D3E]/60 hover:bg-[#FAF8F5]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="w-11 h-11 rounded-xl bg-[#F3EFE8] text-[#1B4D3E] flex items-center justify-center mx-auto mb-3">
                    <Upload className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-[#1C1917]">
                    Arrastra tu archivo CSV aquí o haz clic para seleccionarlo
                  </p>
                  <p className="text-xs text-[#6B645C] mt-1 max-w-md mx-auto">
                    Compatible con extractos de Bancolombia, Nequi, Nu Colombia y hojas exportadas desde Excel o Kaudal. Detectamos duplicados automáticamente.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Loaded File Banner & Import Settings */}
                  <div className="surface-card rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFEAE1]">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1C1917] truncate">
                          {fileName}
                        </p>
                        <p className="text-xs text-[#6B645C]">
                          Formato detectado:{' '}
                          <span className="font-medium text-[#1C1917]">
                            {BANK_PRESET_INFO[parsedDoc.detectedPreset].label}
                          </span>{' '}
                          · {previewRows.length} filas leídas
                          {skippedOnParse > 0
                            ? ` · ${skippedOnParse} filas omitidas`
                            : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowMappingEditor((v) => !v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer"
                        >
                          <span>Columnas</span>
                          {showMappingEditor ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={resetImportState}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Cambiar archivo</span>
                        </button>
                      </div>
                    </div>

                    {/* Optional Column Mapping Editor */}
                    {showMappingEditor && mapping && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5]">
                        <label className="space-y-1 text-xs">
                          <span className="font-medium text-[#6B645C]">
                            Columna Fecha
                          </span>
                          <select
                            value={mapping.dateCol}
                            onChange={(e) =>
                              handleMappingChange({
                                dateCol: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                          >
                            {parsedDoc.headers.map((h, i) => (
                              <option key={`d-${i}`} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1 text-xs">
                          <span className="font-medium text-[#6B645C]">
                            Columna Descripción
                          </span>
                          <select
                            value={mapping.descriptionCol}
                            onChange={(e) =>
                              handleMappingChange({
                                descriptionCol: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                          >
                            {parsedDoc.headers.map((h, i) => (
                              <option key={`desc-${i}`} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1 text-xs">
                          <span className="font-medium text-[#6B645C]">
                            Columna Valor / Monto
                          </span>
                          <select
                            value={mapping.amountCol}
                            onChange={(e) =>
                              handleMappingChange({
                                amountCol: Number(e.target.value),
                              })
                            }
                            className="w-full px-2.5 py-1.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                          >
                            <option value={-1}>
                              Usar columnas Débito / Crédito
                            </option>
                            {parsedDoc.headers.map((h, i) => (
                              <option key={`amt-${i}`} value={i}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </label>

                        {mapping.amountCol === -1 && (
                          <>
                            <label className="space-y-1 text-xs">
                              <span className="font-medium text-[#6B645C]">
                                Columna Débito (Gasto)
                              </span>
                              <select
                                value={mapping.debitCol}
                                onChange={(e) =>
                                  handleMappingChange({
                                    debitCol: Number(e.target.value),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                              >
                                <option value={-1}>Ninguna</option>
                                {parsedDoc.headers.map((h, i) => (
                                  <option key={`deb-${i}`} value={i}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="space-y-1 text-xs">
                              <span className="font-medium text-[#6B645C]">
                                Columna Crédito (Ingreso)
                              </span>
                              <select
                                value={mapping.creditCol}
                                onChange={(e) =>
                                  handleMappingChange({
                                    creditCol: Number(e.target.value),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 bg-white border border-[#E5DFD5] rounded-lg text-xs text-[#1C1917]"
                              >
                                <option value={-1}>Ninguna</option>
                                {parsedDoc.headers.map((h, i) => (
                                  <option key={`cred-${i}`} value={i}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </>
                        )}
                      </div>
                    )}

                    {/* Target Account & Options */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="space-y-1 text-xs">
                        <span className="font-medium text-[#1C1917]">
                          Asociar a cuenta (opcional)
                        </span>
                        <select
                          value={targetAccountId}
                          onChange={(e) => setTargetAccountId(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-[#E5DFD5] rounded-lg text-sm text-[#1C1917]"
                        >
                          <option value="">Sin cuenta asociada</option>
                          {accounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.name} ({acc.institution})
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="flex flex-col justify-end gap-2">
                        <label className="flex items-center gap-2 text-xs text-[#1C1917] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={invertSigns}
                            onChange={handleToggleInvertSigns}
                            className="w-4 h-4 rounded accent-[#1B4D3E] cursor-pointer"
                          />
                          <span>
                            Invertir signos (útil para extractos de tarjeta Nu)
                          </span>
                        </label>

                        <label
                          className={`flex items-center gap-2 text-xs select-none ${
                            targetAccountId
                              ? 'text-[#1C1917] cursor-pointer'
                              : 'text-[#8C847A] cursor-not-allowed'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={updateAccountBalance && Boolean(targetAccountId)}
                            disabled={!targetAccountId}
                            onChange={(e) =>
                              setUpdateAccountBalance(e.target.checked)
                            }
                            className="w-4 h-4 rounded accent-[#1B4D3E] cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span>
                            Ajustar saldo actual de la cuenta (desactívalo para historial pasado)
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Preview Table */}
                  {previewRows.length > 0 && (
                    <div className="surface-card rounded-xl overflow-hidden">
                      <div className="px-4 py-3 bg-[#F3EFE8]/60 border-b border-[#E5DFD5] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="font-semibold text-[#1C1917]">
                            {importSummary.selectedCount} de {previewRows.length}{' '}
                            seleccionados
                          </span>
                          {importSummary.duplicateCount > 0 && (
                            <span className="text-[#B45309] font-medium">
                              · {importSummary.duplicateCount} posibles duplicados desmarcados
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => handleToggleAllRows(true)}
                            className="font-medium text-[#1B4D3E] hover:underline cursor-pointer"
                          >
                            Marcar todos
                          </button>
                          <span className="text-[#D6CEC2]">|</span>
                          <button
                            type="button"
                            onClick={() => handleToggleAllRows(false)}
                            className="font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                          >
                            Ninguno
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[300px] overflow-y-auto divide-y divide-[#EFEAE1]">
                        {previewRows.map((row) => {
                          const catOptions =
                            row.type === 'income'
                              ? incomeCategories
                              : expenseCategories;
                          return (
                            <div
                              key={row.id}
                              className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center gap-2.5 text-xs transition-colors ${
                                row.selected ? 'bg-white' : 'bg-[#FAF8F5] opacity-60'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={row.selected}
                                  onChange={() =>
                                    handleToggleRowSelected(row.id)
                                  }
                                  aria-label={`Seleccionar ${row.description}`}
                                  className="w-4 h-4 rounded accent-[#1B4D3E] shrink-0 cursor-pointer"
                                />
                                <span className="num-tabular text-[#6B645C] w-14 shrink-0">
                                  {formatShortDate(row.date)}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="font-medium text-[#1C1917] truncate">
                                    {row.description}
                                  </p>
                                  {row.isDuplicate && (
                                    <p className="text-[11px] text-[#B45309]">
                                      Posible duplicado ya registrado
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleRowType(row.id)}
                                  title="Clic para cambiar entre Gasto e Ingreso"
                                  className={`px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                                    row.type === 'income'
                                      ? 'bg-[#166534]/8 text-[#166534] border-[#166534]/25'
                                      : 'bg-[#B91C1C]/8 text-[#B91C1C] border-[#B91C1C]/25'
                                  }`}
                                >
                                  {row.type === 'income' ? 'Ingreso' : 'Gasto'}
                                </button>

                                <select
                                  value={row.categoryId}
                                  onChange={(e) =>
                                    handleChangeRowCategory(
                                      row.id,
                                      e.target.value,
                                    )
                                  }
                                  aria-label={`Categoría para ${row.description}`}
                                  className="max-w-[140px] px-2 py-1 bg-[#FAF8F5] border border-[#E5DFD5] rounded-md text-[11px] text-[#1C1917]"
                                >
                                  {catOptions.map((cat) => (
                                    <option key={cat.id} value={cat.id}>
                                      {cat.name}
                                    </option>
                                  ))}
                                </select>

                                <span
                                  className={`num-tabular font-semibold text-right w-24 shrink-0 ${
                                    row.type === 'income'
                                      ? 'text-[#166534]'
                                      : 'text-[#1C1917]'
                                  }`}
                                >
                                  {formatCOP(row.amount, {
                                    type: row.type,
                                    unmask: true,
                                  })}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {parseError && (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}
            </>
          ) : (
            <>
              {/* 1. Export Full JSON Backup Card */}
              <div className="surface-card rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#1B4D3E]/10 text-[#1B4D3E] flex items-center justify-center shrink-0">
                      <FileJson className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#1C1917]">
                        1. Descargar respaldo completo (JSON)
                      </h3>
                      <p className="text-xs text-[#6B645C] mt-0.5 leading-relaxed">
                        Guarda en un solo archivo todos tus módulos y tus preferencias sincronizadas en la nube (tasas, tema, radar fiscal DIAN, orden del Resumen y alertas).
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDownloadFullBackup}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Descargar respaldo</span>
                  </button>
                </div>

                {/* Live Snapshot Counts */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-3 border-t border-[#EFEAE1]">
                  {currentInventoryItems.map((item) => (
                    <div
                      key={item.label}
                      className="px-2.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#EFEAE1]"
                    >
                      <p className="text-[11px] text-[#8C847A] truncate">
                        {item.label}
                      </p>
                      <p className="num-tabular text-sm font-semibold text-[#1C1917] mt-0.5">
                        {item.count}
                      </p>
                    </div>
                  ))}
                  <div className="px-2.5 py-2 rounded-lg bg-[#FAF8F5] border border-[#EFEAE1]">
                    <p className="text-[11px] text-[#8C847A] truncate">
                      Preferencias
                    </p>
                    <p className="text-sm font-semibold text-[#1B4D3E] mt-0.5">
                      Incluidas
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. Restore from JSON Backup Card */}
              <div className="surface-card rounded-xl p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#F3EFE8] text-[#1B4D3E] border border-[#E5DFD5] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C1917]">
                      2. Restaurar desde un archivo de respaldo
                    </h3>
                    <p className="text-xs text-[#6B645C] mt-0.5 leading-relaxed">
                      Usa fusión segura: agrega únicamente lo que falta en tu cuenta y omite duplicados automáticamente sin borrar tus registros actuales.
                    </p>
                  </div>
                </div>

                {!parsedBackup ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingBackup(true);
                    }}
                    onDragLeave={() => setIsDraggingBackup(false)}
                    onDrop={handleBackupDrop}
                    onClick={() => backupInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        backupInputRef.current?.click();
                      }
                    }}
                    className={`rounded-xl border-2 border-dashed p-7 text-center transition-colors cursor-pointer ${
                      isDraggingBackup
                        ? 'border-[#1B4D3E] bg-[#1B4D3E]/5'
                        : 'border-[#D6CEC2] bg-[#FAF8F5] hover:border-[#1B4D3E]/60 hover:bg-white'
                    }`}
                  >
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={handleBackupFileChange}
                      className="hidden"
                    />
                    <div className="w-10 h-10 rounded-xl bg-white border border-[#E5DFD5] text-[#1B4D3E] flex items-center justify-center mx-auto mb-2.5">
                      <Upload className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-[#1C1917]">
                      Arrastra tu respaldo JSON aquí o haz clic para seleccionarlo
                    </p>
                    <p className="text-xs text-[#6B645C] mt-1 max-w-md mx-auto">
                      Compatible con respaldos completos de Kaudal (hasta 10 MB). Revisarás el resumen antes de aplicar cambios.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFEAE1]">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1C1917] truncate">
                          {backupFileName}
                        </p>
                        <p className="text-xs text-[#6B645C]">
                          Respaldo de{' '}
                          <span className="font-medium text-[#1C1917]">
                            {parsedBackup.payload.userDisplayName}
                          </span>{' '}
                          ·{' '}
                          {parsedBackup.payload.exportedAt.slice(0, 10)} ·{' '}
                          <span className="num-tabular font-medium text-[#1C1917]">
                            {parsedBackup.counts.totalRecords}
                          </span>{' '}
                          registros detectados
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={resetBackupState}
                        disabled={restoringBackup}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] bg-white border border-[#E5DFD5] rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Cambiar archivo</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {[
                        { label: 'Cuentas', count: parsedBackup.counts.accounts },
                        {
                          label: 'Movimientos',
                          count: parsedBackup.counts.transactions,
                        },
                        {
                          label: 'Categorías',
                          count: parsedBackup.counts.categories,
                        },
                        { label: 'Deudas', count: parsedBackup.counts.debts },
                        {
                          label: 'Me deben',
                          count: parsedBackup.counts.receivables,
                        },
                        {
                          label: 'Gastos fijos',
                          count: parsedBackup.counts.recurringExpenses,
                        },
                        {
                          label: 'Presupuestos',
                          count: parsedBackup.counts.budgets,
                        },
                        { label: 'Metas', count: parsedBackup.counts.goals },
                        {
                          label: 'Reglas auto',
                          count: parsedBackup.counts.autoRules,
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="px-2.5 py-2 rounded-lg bg-white border border-[#EFEAE1]"
                        >
                          <p className="text-[11px] text-[#8C847A] truncate">
                            {item.label}
                          </p>
                          <p className="num-tabular text-sm font-semibold text-[#1C1917] mt-0.5">
                            {item.count}
                          </p>
                        </div>
                      ))}
                    </div>

                    {parsedBackup.counts.hasPreferences && (
                      <label className="flex items-start gap-2.5 text-xs text-[#1C1917] pt-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={restorePreferences}
                          onChange={(e) =>
                            setRestorePreferences(e.target.checked)
                          }
                          disabled={restoringBackup}
                          className="w-4 h-4 mt-0.5 rounded accent-[#1B4D3E] cursor-pointer"
                        />
                        <span>
                          Restaurar también preferencias sincronizadas (tasas USD/EUR, tema, configuración fiscal DIAN, orden del Resumen y alertas).
                        </span>
                      </label>
                    )}

                    {parsedBackup.warnings.length > 0 && (
                      <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-1">
                        {parsedBackup.warnings.map((w, idx) => (
                          <p key={idx}>{w}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {backupError && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{backupError}</span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-[#E5DFD5] flex items-center justify-between gap-3 shrink-0">
          {activeTab === 'import' && parsedDoc && previewRows.length > 0 ? (
            <>
              <div className="text-xs text-[#6B645C] hidden sm:block">
                <span>
                  Gastos:{' '}
                  <strong className="num-tabular text-[#1C1917]">
                    {formatCOP(importSummary.expenseTotal, { unmask: true })}
                  </strong>
                </span>
                <span className="mx-2 text-[#D6CEC2]">·</span>
                <span>
                  Ingresos:{' '}
                  <strong className="num-tabular text-[#166534]">
                    {formatCOP(importSummary.incomeTotal, { unmask: true })}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={importing}
                  className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCommitImport();
                  }}
                  disabled={importing || importSummary.selectedCount === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {importing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Importando...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>
                        Importar {importSummary.selectedCount}{' '}
                        {importSummary.selectedCount === 1
                          ? 'movimiento'
                          : 'movimientos'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : activeTab === 'backup' && parsedBackup ? (
            <>
              <p className="text-xs text-[#6B645C] hidden sm:block">
                Fusión segura · tus registros existentes no se eliminan
              </p>
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={restoringBackup}
                  className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCommitRestoreBackup();
                  }}
                  disabled={restoringBackup}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {restoringBackup ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Restaurando...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Restaurar respaldo</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-end w-full">
              <button
                type="button"
                onClick={onClose}
                disabled={isBusy}
                className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Cerrar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
