import type { AccountCurrency, AccountKind, FlowType, TransactionType } from './finance';

export type ScreenshotConfidence = 'high' | 'medium' | 'low';

export type ScreenshotIntent =
  | 'movement'
  | 'multiple_movements'
  | 'balance_update'
  | 'unknown';

export interface ScreenshotAccountContext {
  id: string;
  name: string;
  institution: string;
  kind: AccountKind;
  currency: AccountCurrency;
  balance?: number;
  cryptoSymbol?: string;
}

export interface ScreenshotCategoryContext {
  id: string;
  name: string;
  type: FlowType;
}

export interface ParseScreenshotRequest {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  todayDate: string;
  usdToCopRate: number;
  accounts: ScreenshotAccountContext[];
  categories: ScreenshotCategoryContext[];
}

export interface ReceiptLineItem {
  name: string;
  amountCOP: number;
}

export interface ParsedBalanceUpdate {
  accountId: string;
  detectedAccountName: string;
  detectedEntity: string;
  balance: number;
  currency: AccountCurrency;
  cryptoQuantity?: number;
  cryptoSymbol?: string;
  yieldEarned?: number;
  notes: string;
}

export interface ParsedMultiMovementItem {
  type: TransactionType;
  amountCOP: number;
  originalAmount: number | null;
  originalCurrency: string;
  date: string;
  description: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  notes: string;
}

export interface ParsedScreenshotTransaction {
  intent: ScreenshotIntent;
  isFinancialMovement: boolean;
  isBalanceUpdate?: boolean;
  documentKind?: 'bank_screenshot' | 'physical_receipt';
  merchantName?: string;
  receiptItems?: ReceiptLineItem[];
  tipCOP?: number;
  suggestSplit?: boolean;
  type: TransactionType;
  amountCOP: number;
  originalAmount: number | null;
  originalCurrency: string;
  date: string;
  description: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  notes: string;
  detectedEntity: string;
  detectedSummary: string;
  confidence: ScreenshotConfidence;
  warnings: string[];
  balanceUpdates?: ParsedBalanceUpdate[];
  multipleMovements?: ParsedMultiMovementItem[];
}

export interface ParseScreenshotResponse {
  parsed: ParsedScreenshotTransaction;
  analyzedAt: number;
}
