import { auth } from '../lib/firebase';
import type { Category, FinancialAccount } from '../types/finance';
import type {
  ParsedScreenshotTransaction,
  ParseScreenshotRequest,
  ParseScreenshotResponse,
} from '../types/screenshot';
import { apiUrl } from '../utils/apiBase';
import { extractApiResponseMessage } from '../utils/apiResponse';
import { getTodayDateKey } from '../utils/format';

const PARSE_TIMEOUT_MS = 65_000;

export async function parseTransactionScreenshot(params: {
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  usdToCopRate: number;
  accounts: FinancialAccount[];
  categories: Category[];
}): Promise<ParsedScreenshotTransaction> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Tu sesión ha expirado. Inicia sesión nuevamente.');
  }

  const idToken = await currentUser.getIdToken();

  const payload: ParseScreenshotRequest = {
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
    todayDate: getTodayDateKey(),
    usdToCopRate: params.usdToCopRate,
    accounts: params.accounts.slice(0, 40).map((acc) => ({
      id: acc.id,
      name: acc.name,
      institution: acc.institution,
      kind: acc.kind,
      currency: acc.currency,
      balance: acc.balance,
      cryptoSymbol: acc.cryptoSymbol,
    })),
    categories: params.categories.slice(0, 50).map((cat) => ({
      id: cat.id,
      name: cat.name,
      type: cat.type,
    })),
  };

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PARSE_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(apiUrl('/api/transactions/parse-screenshot'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'La lectura de la captura tardó demasiado. Intenta de nuevo en unos segundos.',
      );
    }
    throw new Error(
      'No pudimos conectar con el servidor para analizar la captura. Revisa tu conexión.',
    );
  } finally {
    window.clearTimeout(timer);
  }

  const body = (await res.json().catch(() => ({}))) as Partial<ParseScreenshotResponse> & {
    error?: unknown;
  };

  if (!res.ok || !body.parsed) {
    const fallback =
      res.status === 413
        ? 'La imagen es demasiado grande. Intenta con una captura más ligera.'
        : 'No pudimos leer esta captura. Intenta con otra imagen o ingresa los datos manualmente.';
    throw new Error(extractApiResponseMessage(body, res.status, fallback));
  }

  return body.parsed;
}
