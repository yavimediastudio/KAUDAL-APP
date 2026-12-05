import type { TransactionType } from './finance';
import type {
  ScreenshotAccountContext,
  ScreenshotCategoryContext,
  ScreenshotConfidence,
} from './screenshot';

export interface ParseVoiceRequest {
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  todayDate: string;
  usdToCopRate: number;
  accounts: ScreenshotAccountContext[];
  categories: ScreenshotCategoryContext[];
}

export interface ParsedVoiceTransaction {
  transcript: string;
  isFinancialMovement: boolean;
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
  detectedSummary: string;
  confidence: ScreenshotConfidence;
  warnings: string[];
}

export interface ParseVoiceResponse {
  parsed: ParsedVoiceTransaction;
  analyzedAt: number;
}
