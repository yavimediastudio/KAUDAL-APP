import type {
  AutoCategorizationRule,
  Category,
  FlowType,
  Transaction,
} from '../types/finance';
import { matchAutoRule } from './autoRules';

export type BankPresetId = 'auto' | 'bancolombia' | 'nequi' | 'nu' | 'generic';

export interface CsvColumnMapping {
  dateCol: number;
  descriptionCol: number;
  amountCol: number; // Single signed amount column (-1 if using separate debit/credit)
  debitCol: number; // Optional separate expense/debit column
  creditCol: number; // Optional separate income/credit column
  typeCol: number; // Optional explicit type column (e.g., Caudal export: Ingreso / Gasto)
  notesCol: number; // Optional notes/reference column
}

export interface ParsedCsvDocument {
  headers: string[];
  dataRows: string[][];
  delimiter: string;
  detectedPreset: Exclude<BankPresetId, 'auto'>;
  mapping: CsvColumnMapping;
  headerRowIndex: number;
}

export interface ImportPreviewRow {
  id: string;
  lineNumber: number;
  date: string;
  description: string;
  amount: number;
  type: FlowType;
  categoryId: string;
  notes: string;
  isDuplicate: boolean;
  selected: boolean;
}

export const BANK_PRESET_INFO: Record<
  BankPresetId,
  { label: string; hint: string }
> = {
  auto: {
    label: 'Automático',
    hint: 'Detecta encabezados de Bancolombia, Nequi, Nu o CSV estándar.',
  },
  bancolombia: {
    label: 'Bancolombia',
    hint: 'Extracto CSV de Sucursal Virtual (Fecha, Descripción, Valor).',
  },
  nequi: {
    label: 'Nequi',
    hint: 'Movimientos CSV descargados desde Nequi (Fecha, Descripción, Valor / Débito-Crédito).',
  },
  nu: {
    label: 'Nu Colombia',
    hint: 'Extracto Cuenta Nu o Tarjeta Nu (usa "Invertir signos" si compras vienen positivas).',
  },
  generic: {
    label: 'Personalizado / Kaudal',
    hint: 'Cualquier archivo CSV de Excel o exportado desde Kaudal.',
  },
};

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function decodeCsvBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // Strip UTF-8 BOM if present
  const hasUtf8Bom =
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf;
  const slice = hasUtf8Bom ? bytes.subarray(3) : bytes;

  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    return decoder.decode(slice);
  } catch {
    // Colombian bank CSVs often use Windows-1252 / ISO-8859-1
    return new TextDecoder('windows-1252').decode(slice);
  }
}

function detectDelimiter(text: string): string {
  const sampleLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 15);

  const candidates = [';', ',', '\t'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    let totalCount = 0;
    let consistentLines = 0;
    let prevCount = -1;

    for (const line of sampleLines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count += 1;
      }
      totalCount += count;
      if (count >= 2 && count === prevCount) {
        consistentLines += 1;
      }
      if (count >= 2) prevCount = count;
    }

    const score = consistentLines * 10 + totalCount;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  return bestScore > 0 ? bestDelim : ',';
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }

  return rows;
}

const DATE_HEADER_KEYWORDS = ['fecha', 'date', 'dia', 'f. movimiento', 'f. trans'];
const DESC_HEADER_KEYWORDS = [
  'descripcion',
  'concepto',
  'detalle',
  'comercio',
  'establecimiento',
  'referencia',
  'title',
  'description',
  'movimiento',
  'nombre',
];
const AMOUNT_HEADER_KEYWORDS = [
  'flujo neto',
  'valor',
  'monto',
  'importe',
  'amount',
  'total',
  'valor transaccion',
  'valor movimiento',
];
const DEBIT_HEADER_KEYWORDS = ['debito', 'egreso', 'salida', 'cargo', 'retiro', 'gasto'];
const CREDIT_HEADER_KEYWORDS = ['credito', 'ingreso', 'entrada', 'abono', 'deposito'];
const TYPE_HEADER_KEYWORDS = ['tipo', 'naturaleza', 'type', 'clase'];
const NOTES_HEADER_KEYWORDS = ['nota', 'observacion', 'documento', 'sucursal', 'canal', 'category'];

function headerMatches(normHeader: string, keywords: string[]): boolean {
  return keywords.some((kw) => normHeader === kw || normHeader.includes(kw));
}

function findHeaderRowIndex(rows: string[][]): number {
  const maxScan = Math.min(rows.length, 15);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i += 1) {
    const row = rows[i];
    if (row.length < 2) continue;
    let score = 0;
    let hasDate = false;
    let hasMoney = false;
    let hasDesc = false;

    for (const cell of row) {
      const norm = stripAccents(cell);
      if (!norm) continue;
      if (headerMatches(norm, DATE_HEADER_KEYWORDS)) {
        hasDate = true;
        score += 4;
      }
      if (headerMatches(norm, DESC_HEADER_KEYWORDS)) {
        hasDesc = true;
        score += 3;
      }
      if (
        headerMatches(norm, AMOUNT_HEADER_KEYWORDS) ||
        headerMatches(norm, DEBIT_HEADER_KEYWORDS) ||
        headerMatches(norm, CREDIT_HEADER_KEYWORDS)
      ) {
        hasMoney = true;
        score += 4;
      }
    }

    if (hasDate && hasMoney) score += 5;
    if (hasDate && hasDesc) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestScore >= 4 ? bestIdx : 0;
}

function detectBankPresetFromHeaders(
  headers: string[],
): Exclude<BankPresetId, 'auto'> {
  const joined = headers.map(stripAccents).join(' | ');
  if (
    joined.includes('sucursal') ||
    (joined.includes('documento') && joined.includes('valor'))
  ) {
    return 'bancolombia';
  }
  if (
    joined.includes('nequi') ||
    joined.includes('bolsillo') ||
    (joined.includes('fecha') &&
      joined.includes('descripcion') &&
      joined.includes('saldo') &&
      !joined.includes('sucursal'))
  ) {
    return 'nequi';
  }
  if (
    (joined.includes('date') && joined.includes('title') && joined.includes('amount')) ||
    (joined.includes('fecha') && joined.includes('establecimiento'))
  ) {
    return 'nu';
  }
  return 'generic';
}

function inferColumnMapping(headers: string[]): CsvColumnMapping {
  const normHeaders = headers.map(stripAccents);

  const findCol = (keywords: string[], exclude: number[] = []): number => {
    for (const kw of keywords) {
      const exact = normHeaders.findIndex(
        (h, idx) => !exclude.includes(idx) && h === kw,
      );
      if (exact !== -1) return exact;
    }
    for (const kw of keywords) {
      const partial = normHeaders.findIndex(
        (h, idx) => !exclude.includes(idx) && h.includes(kw),
      );
      if (partial !== -1) return partial;
    }
    return -1;
  };

  const dateCol = findCol(DATE_HEADER_KEYWORDS);
  const descriptionCol = findCol(DESC_HEADER_KEYWORDS, [dateCol]);

  // Prefer "flujo neto (cop)" if present (Caudal export), otherwise "valor"/"monto"
  let amountCol = findCol(AMOUNT_HEADER_KEYWORDS, [dateCol, descriptionCol]);
  // Avoid accidentally picking "saldo" (running balance) as amount
  if (amountCol !== -1 && normHeaders[amountCol].includes('saldo')) {
    amountCol = -1;
  }

  const debitCol = findCol(DEBIT_HEADER_KEYWORDS, [dateCol, descriptionCol]);
  const creditCol = findCol(CREDIT_HEADER_KEYWORDS, [
    dateCol,
    descriptionCol,
    debitCol,
  ]);

  const typeCol = findCol(TYPE_HEADER_KEYWORDS, [
    dateCol,
    descriptionCol,
    amountCol,
    debitCol,
    creditCol,
  ]);
  const notesCol = findCol(NOTES_HEADER_KEYWORDS, [
    dateCol,
    descriptionCol,
    amountCol,
    debitCol,
    creditCol,
    typeCol,
  ]);

  return {
    dateCol: dateCol !== -1 ? dateCol : 0,
    descriptionCol: descriptionCol !== -1 ? descriptionCol : Math.min(1, headers.length - 1),
    amountCol:
      amountCol !== -1
        ? amountCol
        : debitCol !== -1 || creditCol !== -1
          ? -1
          : Math.min(2, headers.length - 1),
    debitCol,
    creditCol,
    typeCol,
    notesCol,
  };
}

export function parseCsvDocument(text: string): ParsedCsvDocument {
  const delimiter = detectDelimiter(text);
  const rows = parseCsvRows(text, delimiter);
  if (rows.length < 2) {
    return {
      headers: rows[0] ?? [],
      dataRows: [],
      delimiter,
      detectedPreset: 'generic',
      mapping: {
        dateCol: 0,
        descriptionCol: 1,
        amountCol: 2,
        debitCol: -1,
        creditCol: -1,
        typeCol: -1,
        notesCol: -1,
      },
      headerRowIndex: 0,
    };
  }

  const headerRowIndex = findHeaderRowIndex(rows);
  const headers = rows[headerRowIndex].map((h, i) => h || `Columna ${i + 1}`);
  const dataRows = rows.slice(headerRowIndex + 1);
  const detectedPreset = detectBankPresetFromHeaders(headers);
  const mapping = inferColumnMapping(headers);

  return {
    headers,
    dataRows,
    delimiter,
    detectedPreset,
    mapping,
    headerRowIndex,
  };
}

const SPANISH_MONTHS: Record<string, number> = {
  ene: 1,
  enero: 1,
  jan: 1,
  feb: 2,
  febrero: 2,
  mar: 3,
  marzo: 3,
  abr: 4,
  abril: 4,
  apr: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  jul: 7,
  julio: 7,
  ago: 8,
  agosto: 8,
  aug: 8,
  sep: 9,
  sept: 9,
  septiembre: 9,
  oct: 10,
  octubre: 10,
  nov: 11,
  noviembre: 11,
  dic: 12,
  diciembre: 12,
  dec: 12,
};

function formatValidYmd(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseColombianDate(raw: string): string | null {
  const cleaned = (raw ?? '').trim().replace(/^['"]|['"]$/g, '');
  if (!cleaned) return null;

  // Strip time suffix if present (e.g. "2026-03-14 10:25:00" or "2026-03-14T...")
  const datePart = cleaned.split(/[T\s]+/)[0];

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    return formatValidYmd(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  // 2. YYYYMMDD (Bancolombia classic export)
  const compactMatch = datePart.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactMatch) {
    return formatValidYmd(
      Number(compactMatch[1]),
      Number(compactMatch[2]),
      Number(compactMatch[3]),
    );
  }

  // 3. DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
  const dmyMatch = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    // In Colombia DD/MM/YYYY is standard; if second > 12, swap to MM/DD/YYYY
    if (second > 12 && first <= 12) {
      return formatValidYmd(year, first, second);
    }
    return formatValidYmd(year, second, first);
  }

  // 4. Textual Spanish date e.g. "15 mar 2026" or "15-mar-2026"
  const norm = stripAccents(cleaned).replace(/\bde\b/g, ' ');
  const textMatch = norm.match(/(\d{1,2})[\s/-]+([a-z]{3,10})[\s/-]+(\d{2,4})/);
  if (textMatch) {
    const day = Number(textMatch[1]);
    const month = SPANISH_MONTHS[textMatch[2]];
    let year = Number(textMatch[3]);
    if (year < 100) year += 2000;
    if (month) {
      return formatValidYmd(year, month, day);
    }
  }

  return null;
}

export function parseColombianAmount(raw: string): number | null {
  const original = (raw ?? '').trim();
  if (!original) return null;

  let isNegative = false;
  let s = original;

  // Accounting negative format "(45.000)"
  if (s.startsWith('(') && s.endsWith(')')) {
    isNegative = true;
    s = s.slice(1, -1).trim();
  }

  if (s.startsWith('-') || s.startsWith('−') || s.endsWith('-')) {
    isNegative = true;
  }

  // Keep only digits, dots, and commas
  const numeric = s.replace(/[^0-9.,]/g, '');
  if (!numeric || !/\d/.test(numeric)) return null;

  const hasDot = numeric.includes('.');
  const hasComma = numeric.includes(',');

  let normalized = numeric;
  if (hasDot && hasComma) {
    const lastDot = numeric.lastIndexOf('.');
    const lastComma = numeric.lastIndexOf(',');
    if (lastComma > lastDot) {
      // Colombian/EU format: 1.250.000,50
      normalized = numeric.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,250,000.50
      normalized = numeric.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = numeric.split(',');
    const lastLen = parts[parts.length - 1].length;
    if (parts.length === 2 && (lastLen === 1 || lastLen === 2)) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = numeric.replace(/,/g, '');
    }
  } else if (hasDot) {
    const parts = numeric.split('.');
    const lastLen = parts[parts.length - 1].length;
    if (parts.length === 2 && (lastLen === 1 || lastLen === 2)) {
      normalized = numeric;
    } else {
      normalized = numeric.replace(/\./g, '');
    }
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  const rounded = Math.round(parsed);
  if (rounded === 0) return 0;
  return isNegative ? -Math.abs(rounded) : Math.abs(rounded);
}

const EXPENSE_CATEGORY_HINTS: Array<{ keywords: string[]; categoryHints: string[] }> = [
  {
    keywords: [
      'exito',
      'carulla',
      'jumbo',
      'd1',
      'tiendas d1',
      'ara ',
      'jerónimo',
      'jeronimo',
      'olimpica',
      'alkosto',
      'makro',
      'priceSmart',
      'supermercado',
      'mercado',
      'fruver',
      'rappi',
      'restaurante',
      'crepes',
      'corral',
      'frisby',
      'kokoriko',
      'juan valdez',
      'starbucks',
      'tostao',
      'mcdonald',
      'burger',
      'pizza',
      'cafe',
      'almuerzo',
      'panaderia',
    ],
    categoryHints: ['alimentacion', 'comida', 'mercado', 'restaurante'],
  },
  {
    keywords: [
      'uber',
      'didi',
      'cabify',
      'indrive',
      'transmilenio',
      'tullave',
      'metro',
      'terpel',
      'primax',
      'texaco',
      'biomax',
      'gasolina',
      'peaje',
      'parqueadero',
      'avianca',
      'latam',
      'wingo',
    ],
    categoryHints: ['transporte', 'movilidad', 'viaje'],
  },
  {
    keywords: [
      'arriendo',
      'administracion',
      'hipoteca',
      'homecenter',
      'ikea',
      'tugo',
      'muebles',
    ],
    categoryHints: ['vivienda', 'hogar', 'arriendo'],
  },
  {
    keywords: [
      'epm',
      'enel',
      'codensa',
      'vanti',
      'acueducto',
      'eaab',
      'claro',
      'movistar',
      'tigo',
      'etb',
      'wom',
      'internet',
      'energia',
      'agua',
      'gas natural',
    ],
    categoryHints: ['servicios', 'hogar', 'telecom'],
  },
  {
    keywords: [
      'farmatodo',
      'cruz verde',
      'locatel',
      'colsubsidio',
      'cafam',
      'drogueria',
      'eps',
      'sura',
      'sanitas',
      'compensar',
      'clinica',
      'medico',
      'odontolog',
      'gimnasio',
      'smartfit',
      'bodytech',
    ],
    categoryHints: ['salud', 'bienestar'],
  },
  {
    keywords: [
      'netflix',
      'spotify',
      'disney',
      'hbo',
      'max',
      'prime video',
      'youtube',
      'cine',
      'cinecolombia',
      'procinal',
      'cinemark',
      'steam',
      'playstation',
      'xbox',
      'apple.com',
      'google play',
    ],
    categoryHints: ['entretenimiento', 'suscripciones', 'ocio'],
  },
  {
    keywords: [
      'universidad',
      'colegio',
      'curso',
      'udemy',
      'platzi',
      'coursera',
      'libreria',
      'panamericana',
    ],
    categoryHints: ['educacion'],
  },
  {
    keywords: ['zara', 'h&m', 'hm ', 'arturo calle', 'koaj', 'nike', 'adidas', 'falabella', 'amazon', 'mercadolibre'],
    categoryHints: ['compras', 'ropa', 'personal'],
  },
  {
    keywords: ['cuota', 'intereses', 'tarjeta', 'credito', 'prestamo', 'comision', 'cuota manejo', '4x1000', 'gmf'],
    categoryHints: ['deudas', 'financier', 'banco', 'otros'],
  },
];

const INCOME_CATEGORY_HINTS: Array<{ keywords: string[]; categoryHints: string[] }> = [
  {
    keywords: ['nomina', 'salario', 'sueldo', 'quincena', 'pago empresa', 'honorarios'],
    categoryHints: ['salario', 'nomina', 'trabajo'],
  },
  {
    keywords: ['freelance', 'proyecto', 'factura', 'cliente', 'consultoria', 'servicio'],
    categoryHints: ['freelance', 'independiente', 'negocio'],
  },
  {
    keywords: ['interes', 'rendimiento', 'dividendo', 'cdt', 'cajita', 'cashback'],
    categoryHints: ['inversion', 'rendimiento', 'interes'],
  },
];

export function inferCategoryId(
  description: string,
  type: FlowType,
  categories: Category[],
  autoRules: AutoCategorizationRule[] = [],
): string {
  const candidates = categories.filter((c) => c.type === type);
  if (candidates.length === 0) return '';

  // User-defined auto-categorization rules always take highest priority
  if (autoRules.length > 0) {
    const matchedRule = matchAutoRule(description, type, autoRules, categories, []);
    if (matchedRule) {
      return matchedRule.categoryId;
    }
  }

  const normDesc = stripAccents(description);
  const rules = type === 'income' ? INCOME_CATEGORY_HINTS : EXPENSE_CATEGORY_HINTS;

  for (const rule of rules) {
    if (rule.keywords.some((kw) => normDesc.includes(stripAccents(kw)))) {
      const matched = candidates.find((cat) => {
        const normCat = stripAccents(cat.name);
        return rule.categoryHints.some((hint) => normCat.includes(hint));
      });
      if (matched) return matched.id;
    }
  }

  // Fallback to "Otros gastos" / "Otros ingresos" or first category of the type
  const fallback = candidates.find((c) => {
    const norm = stripAccents(c.name);
    return norm.includes('otro') || norm.includes('general');
  });
  return (fallback ?? candidates[0]).id;
}

function buildDuplicateKey(date: string, amount: number, type: FlowType): string {
  return `${date}|${Math.round(amount)}|${type}`;
}

export function buildImportPreviewRows(params: {
  doc: ParsedCsvDocument;
  mapping: CsvColumnMapping;
  categories: Category[];
  existingTransactions: Transaction[];
  invertSigns: boolean;
  defaultNotesTag?: string;
  autoRules?: AutoCategorizationRule[];
}): {
  rows: ImportPreviewRow[];
  skippedCount: number;
} {
  const {
    doc,
    mapping,
    categories,
    existingTransactions,
    invertSigns,
    defaultNotesTag = '',
    autoRules = [],
  } = params;

  const existingBuckets = new Map<string, string[]>();
  for (const tx of existingTransactions) {
    if (tx.type === 'transfer') continue;
    const key = buildDuplicateKey(tx.date, tx.amount, tx.type);
    const list = existingBuckets.get(key) ?? [];
    list.push(stripAccents(tx.description));
    existingBuckets.set(key, list);
  }

  const rows: ImportPreviewRow[] = [];
  let skippedCount = 0;

  doc.dataRows.forEach((cells, idx) => {
    const rawDate = mapping.dateCol >= 0 ? (cells[mapping.dateCol] ?? '') : '';
    const parsedDate = parseColombianDate(rawDate);
    if (!parsedDate) {
      skippedCount += 1;
      return;
    }

    const rawDesc =
      mapping.descriptionCol >= 0 ? (cells[mapping.descriptionCol] ?? '') : '';
    const description = rawDesc.trim().slice(0, 120) || 'Movimiento importado';

    // Check explicit type column (e.g., Caudal exported CSV)
    const rawType =
      mapping.typeCol >= 0 ? stripAccents(cells[mapping.typeCol] ?? '') : '';
    if (rawType.includes('entre cuentas') || rawType === 'transfer') {
      // Skip internal transfers in generic CSV import to avoid double-counting
      skippedCount += 1;
      return;
    }

    let signedAmount: number | null = null;
    if (mapping.amountCol >= 0) {
      signedAmount = parseColombianAmount(cells[mapping.amountCol] ?? '');
    } else {
      const debitVal =
        mapping.debitCol >= 0
          ? parseColombianAmount(cells[mapping.debitCol] ?? '')
          : null;
      const creditVal =
        mapping.creditCol >= 0
          ? parseColombianAmount(cells[mapping.creditCol] ?? '')
          : null;

      if (debitVal && Math.abs(debitVal) > 0) {
        signedAmount = -Math.abs(debitVal);
      } else if (creditVal && Math.abs(creditVal) > 0) {
        signedAmount = Math.abs(creditVal);
      }
    }

    if (signedAmount === null || signedAmount === 0) {
      skippedCount += 1;
      return;
    }

    let flowType: FlowType;
    if (rawType.includes('ingreso') || rawType === 'income' || rawType === 'credito') {
      flowType = 'income';
    } else if (
      rawType.includes('gasto') ||
      rawType === 'expense' ||
      rawType === 'debito'
    ) {
      flowType = 'expense';
    } else {
      const effectiveSigned = invertSigns ? -signedAmount : signedAmount;
      flowType = effectiveSigned >= 0 ? 'income' : 'expense';
    }

    const amount = Math.abs(Math.round(signedAmount));
    if (amount < 1 || amount > 999_999_999_999) {
      skippedCount += 1;
      return;
    }

    const rawNotes =
      mapping.notesCol >= 0 ? (cells[mapping.notesCol] ?? '').trim() : '';
    const notes = [rawNotes, defaultNotesTag]
      .filter((part) => part.length > 0)
      .join(' · ')
      .slice(0, 280);

    const dupKey = buildDuplicateKey(parsedDate, amount, flowType);
    const existingDescs = existingBuckets.get(dupKey);
    const normDesc = stripAccents(description);
    const isDuplicate = Boolean(
      existingDescs &&
        existingDescs.some(
          (d) =>
            d === normDesc ||
            (d.length >= 5 && normDesc.includes(d)) ||
            (normDesc.length >= 5 && d.includes(normDesc)),
        ),
    );

    const categoryId = inferCategoryId(description, flowType, categories, autoRules);

    rows.push({
      id: `csv-row-${idx}`,
      lineNumber: doc.headerRowIndex + idx + 2,
      date: parsedDate,
      description,
      amount,
      type: flowType,
      categoryId,
      notes,
      isDuplicate,
      selected: !isDuplicate,
    });
  });

  // Sort newest first in preview
  rows.sort((a, b) => b.date.localeCompare(a.date));

  return { rows, skippedCount };
}

export function downloadSampleBankCSV(): void {
  const sampleLines = [
    'Fecha;Descripción;Valor;Notas',
    '2026-03-02;PAGO NOMINA EMPRESA;3850000;Quincena',
    '2026-03-03;TIENDAS D1 MERCADO;-148500;Mercado semanal',
    '2026-03-05;UBER TRIP BOGOTA;-24000;Transporte oficina',
    '2026-03-07;ENEL CODENSA ENERGIA;-112000;Servicio luz',
    '2026-03-09;CREPES Y WAFFLES;-68000;Almuerzo fin de semana',
  ];
  const blob = new Blob([`\uFEFF${sampleLines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ejemplo-extracto-caudal.csv';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
