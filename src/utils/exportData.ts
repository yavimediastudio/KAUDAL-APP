import type jsPDF from 'jspdf';
import type { BinancePriceMap } from '../services/binanceService';
import {
  ACCOUNT_KIND_MAP,
  type Category,
  type Debt,
  type FinancialAccount,
  type Transaction,
  type TransactionType,
} from '../types/finance';
import {
  computePortfolioConsolidation,
  formatCOP,
  formatFullDate,
  formatUSD,
  getTodayDateKey,
  isLiabilityKind,
  resolveAccountLiveValuation,
} from './format';

export type CsvDelimiter = ';' | ',';

const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Ingreso',
  expense: 'Gasto',
  transfer: 'Entre cuentas',
};

function sanitizeCsvTextCell(raw: string, delimiter: CsvDelimiter): string {
  const cleaned = (raw ?? '').replace(/\r?\n/g, ' ').trim();
  // Guard against spreadsheet formula injection (CSV/Excel DDE)
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  const needsQuotes =
    neutralized.includes('"') ||
    neutralized.includes(delimiter) ||
    neutralized.includes(',') ||
    neutralized.includes(';');
  if (!needsQuotes) return neutralized;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(
  content: BlobPart,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Standard jsPDF Helvetica supports WinAnsi/Latin-1 (including Spanish accents
 * á, é, í, ó, ú, ñ, ü), but not extended Unicode glyphs like U+2212 (−) or U+2192 (→).
 */
function pdfSafe(text: string): string {
  return (text ?? '')
    .replace(/\u2212/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2022/g, '*')
    .replace(/\u00b7/g, '|')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCOPPdf(
  amount: number,
  options?: { showSign?: boolean; type?: TransactionType },
): string {
  return pdfSafe(formatCOP(amount, { ...options, unmask: true }));
}

function formatUSDPdf(amount: number): string {
  return pdfSafe(formatUSD(amount, { unmask: true }));
}

export interface ExportTransactionsCsvParams {
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  fileSlug: string;
  delimiter?: CsvDelimiter;
}

export function exportTransactionsToCSV({
  transactions,
  categories,
  accounts,
  fileSlug,
  delimiter = ';',
}: ExportTransactionsCsvParams): number {
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));

  const sorted = [...transactions].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  });

  const headers = [
    'Fecha',
    'Tipo',
    'Descripción',
    'Categoría',
    'Cuenta origen',
    'Cuenta destino',
    'Monto (COP)',
    'Flujo neto (COP)',
    'Etiquetas',
    'Notas',
  ];

  const lines: string[] = [
    headers.map((h) => sanitizeCsvTextCell(h, delimiter)).join(delimiter),
  ];

  for (const tx of sorted) {
    const categoryLabel =
      tx.type === 'transfer'
        ? 'Entre cuentas'
        : categoryMap.get(tx.categoryId) ?? tx.categoryName ?? '';
    const fromAccount =
      (tx.accountId ? accountMap.get(tx.accountId) : '') || tx.accountName || '';
    const toAccount =
      tx.type === 'transfer'
        ? (tx.toAccountId ? accountMap.get(tx.toAccountId) : '') ||
          tx.toAccountName ||
          ''
        : '';

    const netFlow =
      tx.type === 'income'
        ? tx.amount
        : tx.type === 'expense'
          ? -tx.amount
          : 0;

    const row = [
      sanitizeCsvTextCell(tx.date, delimiter),
      sanitizeCsvTextCell(TYPE_LABELS[tx.type] ?? tx.type, delimiter),
      sanitizeCsvTextCell(tx.description, delimiter),
      sanitizeCsvTextCell(categoryLabel, delimiter),
      sanitizeCsvTextCell(fromAccount, delimiter),
      sanitizeCsvTextCell(toAccount, delimiter),
      String(Math.round(tx.amount)),
      String(Math.round(netFlow)),
      sanitizeCsvTextCell(
        (tx.tags ?? []).map((t) => `#${t}`).join(' '),
        delimiter,
      ),
      sanitizeCsvTextCell(tx.notes ?? '', delimiter),
    ];
    lines.push(row.join(delimiter));
  }

  // UTF-8 BOM so Microsoft Excel on Windows/Mac renders Spanish accents properly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  triggerBlobDownload(
    csvContent,
    `caudal-movimientos-${fileSlug}.csv`,
    'text/csv;charset=utf-8;',
  );

  return sorted.length;
}

export interface ExportAccountsSnapshotParams {
  accounts: FinancialAccount[];
  debts: Debt[];
  usdToCopRate: number;
  binancePrices?: BinancePriceMap;
  delimiter?: CsvDelimiter;
}

export function exportAccountsSnapshotToCSV({
  accounts,
  debts,
  usdToCopRate,
  binancePrices,
  delimiter = ';',
}: ExportAccountsSnapshotParams): number {
  const headers = [
    'Sección',
    'Nombre',
    'Institución / Acreedor',
    'Tipo',
    'Moneda',
    'Saldo nativo',
    'Equivalente (COP)',
    'Cupo / Total deuda (COP)',
    'Notas',
  ];

  const lines: string[] = [
    headers.map((h) => sanitizeCsvTextCell(h, delimiter)).join(delimiter),
  ];

  let count = 0;
  for (const acc of accounts) {
    const valuation = resolveAccountLiveValuation(
      acc,
      usdToCopRate,
      binancePrices,
    );
    const isLiab = isLiabilityKind(acc.kind);
    const signedCOP = isLiab ? -valuation.valueCOP : valuation.valueCOP;
    const creditLimitCOP =
      acc.kind === 'credit_card' && acc.creditLimit > 0
        ? Math.round(
            acc.currency === 'USD'
              ? acc.creditLimit * usdToCopRate
              : acc.creditLimit,
          )
        : 0;

    lines.push(
      [
        sanitizeCsvTextCell(isLiab ? 'Pasivo' : 'Activo', delimiter),
        sanitizeCsvTextCell(acc.name, delimiter),
        sanitizeCsvTextCell(acc.institution || '', delimiter),
        sanitizeCsvTextCell(ACCOUNT_KIND_MAP[acc.kind]?.label ?? acc.kind, delimiter),
        sanitizeCsvTextCell(acc.currency, delimiter),
        String(acc.balance),
        String(Math.round(signedCOP)),
        String(creditLimitCOP),
        sanitizeCsvTextCell(acc.notes || '', delimiter),
      ].join(delimiter),
    );
    count += 1;
  }

  for (const debt of debts) {
    if (debt.status !== 'active') continue;
    const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
    lines.push(
      [
        sanitizeCsvTextCell('Deuda activa', delimiter),
        sanitizeCsvTextCell(debt.title, delimiter),
        sanitizeCsvTextCell(debt.creditor || '', delimiter),
        sanitizeCsvTextCell('Deuda', delimiter),
        sanitizeCsvTextCell('COP', delimiter),
        String(-Math.round(remaining)),
        String(-Math.round(remaining)),
        String(Math.round(debt.totalAmount)),
        sanitizeCsvTextCell(debt.notes || '', delimiter),
      ].join(delimiter),
    );
    count += 1;
  }

  const today = getTodayDateKey();
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  triggerBlobDownload(
    csvContent,
    `caudal-patrimonio-${today}.csv`,
    'text/csv;charset=utf-8;',
  );

  return count;
}

export interface ExportFinancialReportPDFParams {
  periodLabel: string;
  fileSlug: string;
  userDisplayName: string;
  transactions: Transaction[];
  categories: Category[];
  accounts: FinancialAccount[];
  debts: Debt[];
  usdToCopRate: number;
  binancePrices?: BinancePriceMap;
  includePatrimony?: boolean;
}

interface JsPDFWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

export async function exportFinancialReportPDF({
  periodLabel,
  fileSlug,
  userDisplayName,
  transactions,
  categories,
  accounts,
  debts,
  usdToCopRate,
  binancePrices,
  includePatrimony = true,
}: ExportFinancialReportPDFParams): Promise<void> {
  const [{ default: JsPDFCtor }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new JsPDFCtor({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPDFWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const FOREST: [number, number, number] = [27, 77, 62];
  const INK: [number, number, number] = [28, 25, 23];
  const MUTED: [number, number, number] = [107, 100, 92];
  const WARM_BG: [number, number, number] = [243, 239, 232];
  const SOFT_ROW: [number, number, number] = [250, 248, 245];
  const BORDER: [number, number, number] = [229, 223, 213];
  const INCOME_GREEN: [number, number, number] = [22, 101, 52];
  const EXPENSE_RED: [number, number, number] = [185, 28, 28];

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));

  const sortedTx = [...transactions].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0);
  });

  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  const expenseByCategory = new Map<string, { name: string; total: number; count: number }>();
  const incomeByCategory = new Map<string, { name: string; total: number; count: number }>();

  for (const tx of sortedTx) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      incomeCount += 1;
      const catName = categoryMap.get(tx.categoryId) ?? tx.categoryName ?? 'Sin categoría';
      const key = tx.categoryId || catName;
      const curr = incomeByCategory.get(key) ?? { name: catName, total: 0, count: 0 };
      curr.total += tx.amount;
      curr.count += 1;
      incomeByCategory.set(key, curr);
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount;
      expenseCount += 1;
      const catName = categoryMap.get(tx.categoryId) ?? tx.categoryName ?? 'Sin categoría';
      const key = tx.categoryId || catName;
      const curr = expenseByCategory.get(key) ?? { name: catName, total: 0, count: 0 };
      curr.total += tx.amount;
      curr.count += 1;
      expenseByCategory.set(key, curr);
    } else {
      totalTransfer += tx.amount;
    }
  }

  const netBalance = totalIncome - totalExpense;
  const savingsRate =
    totalIncome > 0 ? Math.round((netBalance / totalIncome) * 100) : null;

  const consolidation = computePortfolioConsolidation(
    accounts,
    debts,
    usdToCopRate,
    binancePrices,
  );

  // Top Header Strip
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageWidth, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...INK);
  doc.text('Kaudal', marginX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  doc.text(pdfSafe('Reporte financiero personal'), marginX + 25, 15);

  // Period + metadata box right-aligned
  const todayFormatted = pdfSafe(formatFullDate(getTodayDateKey()));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...FOREST);
  doc.text(pdfSafe(periodLabel), pageWidth - marginX, 13, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text(
    pdfSafe(`Titular: ${userDisplayName}  |  Generado: ${todayFormatted}`),
    pageWidth - marginX,
    18.5,
    { align: 'right' },
  );
  doc.text(
    pdfSafe(`Moneda base: COP  |  Referencia USD: ${formatCOPPdf(usdToCopRate)}`),
    pageWidth - marginX,
    23,
    { align: 'right' },
  );

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.line(marginX, 26.5, pageWidth - marginX, 26.5);

  let cursorY = 33;

  // Section 1: Executive Summary Cards (4 boxes)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text('1. Resumen ejecutivo del periodo', marginX, cursorY);
  cursorY += 4;

  const boxGap = 3;
  const boxWidth = (contentWidth - boxGap * 3) / 4;
  const boxHeight = 20;

  const kpiCards: Array<{
    label: string;
    value: string;
    sub: string;
    color: [number, number, number];
  }> = [
    {
      label: 'Ingresos',
      value: formatCOPPdf(totalIncome),
      sub: `${incomeCount} ${incomeCount === 1 ? 'movimiento' : 'movimientos'}`,
      color: INCOME_GREEN,
    },
    {
      label: 'Gastos',
      value: formatCOPPdf(totalExpense),
      sub: `${expenseCount} ${expenseCount === 1 ? 'movimiento' : 'movimientos'}`,
      color: EXPENSE_RED,
    },
    {
      label: 'Balance neto',
      value: formatCOPPdf(netBalance, { showSign: true }),
      sub:
        savingsRate !== null
          ? `Tasa de ahorro: ${savingsRate}%`
          : 'Sin ingresos en periodo',
      color: netBalance >= 0 ? INCOME_GREEN : EXPENSE_RED,
    },
    {
      label: includePatrimony ? 'Patrimonio neto' : 'Traslados internos',
      value: includePatrimony
        ? formatCOPPdf(consolidation.netWorthCOP)
        : formatCOPPdf(totalTransfer),
      sub: includePatrimony
        ? `Activos - Pasivos actuales`
        : 'No afectan el flujo neto',
      color: FOREST,
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (boxWidth + boxGap);
    doc.setFillColor(...SOFT_ROW);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, cursorY, boxWidth, boxHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(pdfSafe(card.label), x + 3, cursorY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...card.color);
    doc.text(card.value, x + 3, cursorY + 12.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(pdfSafe(card.sub), x + 3, cursorY + 17.2);
  });

  cursorY += boxHeight + 9;

  // Section 2: Category Breakdown (Expense & Income)
  const expenseRows = Array.from(expenseByCategory.values()).sort(
    (a, b) => b.total - a.total,
  );
  const incomeRows = Array.from(incomeByCategory.values()).sort(
    (a, b) => b.total - a.total,
  );

  if (expenseRows.length > 0 || incomeRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text('2. Desglose por categoria', marginX, cursorY);
    cursorY += 3;

    const categoryTableBody: string[][] = [];

    for (const row of expenseRows) {
      const pct =
        totalExpense > 0 ? ((row.total / totalExpense) * 100).toFixed(1) : '0.0';
      categoryTableBody.push([
        'Gasto',
        pdfSafe(row.name),
        String(row.count),
        `${pct}%`,
        formatCOPPdf(row.total),
      ]);
    }
    for (const row of incomeRows) {
      const pct =
        totalIncome > 0 ? ((row.total / totalIncome) * 100).toFixed(1) : '0.0';
      categoryTableBody.push([
        'Ingreso',
        pdfSafe(row.name),
        String(row.count),
        `${pct}%`,
        formatCOPPdf(row.total),
      ]);
    }

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Tipo', 'Categoria', 'Mov.', '% del tipo', 'Total (COP)']],
      body: categoryTableBody,
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: INK,
        cellPadding: 2.3,
        lineColor: BORDER,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: WARM_BG,
        textColor: INK,
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: SOFT_ROW,
      },
      columnStyles: {
        0: { cellWidth: 22 },
        2: { halign: 'right', cellWidth: 16 },
        3: { halign: 'right', cellWidth: 22 },
        4: { halign: 'right', fontStyle: 'bold', cellWidth: 36 },
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 9;
  }

  // Section 3: Accounts & Debts Snapshot
  let nextSectionNumber = 3;
  if (includePatrimony && (accounts.length > 0 || debts.some((d) => d.status === 'active'))) {
    if (cursorY > 240) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...INK);
    doc.text(
      `${nextSectionNumber}. Estado patrimonial actual (Activos y Pasivos)`,
      marginX,
      cursorY,
    );
    nextSectionNumber += 1;
    cursorY += 3;

    const patrimonyBody: string[][] = [];
    for (const acc of accounts) {
      const valuation = resolveAccountLiveValuation(
        acc,
        usdToCopRate,
        binancePrices,
      );
      const isLiab = isLiabilityKind(acc.kind);
      const nativeDisplay =
        acc.currency === 'USD'
          ? formatUSDPdf(acc.balance)
          : formatCOPPdf(acc.balance);
      patrimonyBody.push([
        isLiab ? 'Pasivo' : 'Activo',
        pdfSafe(acc.name),
        pdfSafe(acc.institution || ACCOUNT_KIND_MAP[acc.kind]?.label || ''),
        nativeDisplay,
        formatCOPPdf(isLiab ? -valuation.valueCOP : valuation.valueCOP, {
          showSign: isLiab,
        }),
      ]);
    }

    for (const debt of debts) {
      if (debt.status !== 'active') continue;
      const remaining = Math.max(0, debt.totalAmount - debt.paidAmount);
      patrimonyBody.push([
        'Deuda',
        pdfSafe(debt.title),
        pdfSafe(debt.creditor || 'Deuda personal'),
        formatCOPPdf(remaining),
        formatCOPPdf(-remaining, { showSign: true }),
      ]);
    }

    patrimonyBody.push([
      'Total',
      'Patrimonio neto consolidado',
      `Activos ${formatCOPPdf(consolidation.totalAssetsCOP)} | Pasivos ${formatCOPPdf(consolidation.totalLiabilitiesCOP)}`,
      '',
      formatCOPPdf(consolidation.netWorthCOP),
    ]);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX },
      head: [['Clase', 'Producto / Deuda', 'Entidad', 'Saldo nativo', 'Equiv. COP']],
      body: patrimonyBody,
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        textColor: INK,
        cellPadding: 2.2,
        lineColor: BORDER,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: WARM_BG,
        textColor: INK,
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: SOFT_ROW,
      },
      columnStyles: {
        0: { cellWidth: 18 },
        3: { halign: 'right', cellWidth: 32 },
        4: { halign: 'right', fontStyle: 'bold', cellWidth: 34 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.row.index === patrimonyBody.length - 1) {
          hookData.cell.styles.fillColor = WARM_BG;
          hookData.cell.styles.fontStyle = 'bold';
        }
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 9;
  }

  // Section 4: Detailed Ledger
  if (cursorY > 238) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text(
    `${nextSectionNumber}. Detalle de movimientos (${sortedTx.length})`,
    marginX,
    cursorY,
  );
  cursorY += 3;

  if (sortedTx.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text(
      'No se registraron movimientos en el periodo seleccionado.',
      marginX,
      cursorY + 5,
    );
  } else {
    const ledgerBody = sortedTx.map((tx) => {
      const catLabel =
        tx.type === 'transfer'
          ? 'Entre cuentas'
          : categoryMap.get(tx.categoryId) ?? tx.categoryName ?? '-';
      const fromAcc =
        (tx.accountId ? accountMap.get(tx.accountId) : '') || tx.accountName || '';
      const toAcc =
        tx.type === 'transfer'
          ? (tx.toAccountId ? accountMap.get(tx.toAccountId) : '') ||
            tx.toAccountName ||
            ''
          : '';
      const accountDisplay =
        tx.type === 'transfer'
          ? `${fromAcc} -> ${toAcc}`
          : fromAcc || '-';

      return [
        tx.date,
        TYPE_LABELS[tx.type] ?? tx.type,
        pdfSafe(tx.description),
        pdfSafe(catLabel),
        pdfSafe(accountDisplay),
        formatCOPPdf(tx.amount, {
          type: tx.type === 'transfer' ? undefined : tx.type,
        }),
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: [['Fecha', 'Tipo', 'Descripcion', 'Categoria', 'Cuenta', 'Monto COP']],
      body: ledgerBody,
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        textColor: INK,
        cellPadding: 2,
        lineColor: BORDER,
        lineWidth: 0.15,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: FOREST,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: SOFT_ROW,
      },
      columnStyles: {
        0: { cellWidth: 20 },
        1: { cellWidth: 20 },
        3: { cellWidth: 28 },
        4: { cellWidth: 30 },
        5: { halign: 'right', fontStyle: 'bold', cellWidth: 28 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === 'body' && hookData.column.index === 5) {
          const tx = sortedTx[hookData.row.index];
          if (tx?.type === 'income') {
            hookData.cell.styles.textColor = INCOME_GREEN;
          } else if (tx?.type === 'expense') {
            hookData.cell.styles.textColor = EXPENSE_RED;
          }
        }
      },
    });
  }

  // Page numbers & clean footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const pageHeight = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(
      'Generado con Kaudal | Documento informativo en pesos colombianos (COP)',
      marginX,
      pageHeight - 6.5,
    );
    doc.text(
      `Pagina ${i} de ${pageCount}`,
      pageWidth - marginX,
      pageHeight - 6.5,
      { align: 'right' },
    );
  }

  doc.save(`kaudal-reporte-${fileSlug}.pdf`);
}
